// Native 3D Theatre hall (expo-gl + three via @react-three/fiber/native).
// Same geometry as the web hall (26 x 40 room, screen 21 x 11.8 at z -16.4, 12 curved tiered rows of 18),
// restyled in the app palette. Seats are coloured from the live seat map; tap a free seat to sit.
// The YouTube player is a native view laid over the screen: we project the screen's corners every frame
// and report the on-screen rectangle through onScreenRect.
import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { Look, PER_ROW, ROWS, seatKey } from '@/services/theatre/protocol';

export type CameraView = 'hall' | 'seat' | 'front' | 'balcony';
export type ScreenRect = { x: number; y: number; w: number; h: number; visible: boolean };

const HALL_W = 26, HALL_D = 40, SW = 21, SH = 11.8125, SCREEN_Y = 7.3, SCREEN_Z = -16.38;
const PAL = {
  bg: '#EEF3F7', floor: '#D7ECE9', wall: '#F4F7FA', wallLine: '#DCE4EC', ceil: '#FFFFFF', stage: '#E2E8F0', front: '#E9EEF3',
  led: '#14B8A6', frame: '#FFFFFF',
  seatFree: '#14B8A6', seatVip: '#64748B', seatTaken: '#CBD5E1', seatPro: '#E0AC3C', seatFriend: '#3B82F6', seatMe: '#F59E0B',
};
const PRO_ROWS = new Set(['A', 'B']);   // front rows render gold-tinted (server decides who may sit there)

type SeatDef = { key: string; row: string; n: number; pos: THREE.Vector3; rotY: number; eye: THREE.Vector3 };
function buildSeats(): SeatDef[] {
  const out: SeatDef[] = [];
  ROWS.forEach((row, r) => {
    const y = 1.0 + r * 0.55, z = -8 + r * 1.55, radius = 34 + r * 1.55;
    for (let i = 0; i < PER_ROW; i++) {
      const aisle = i >= 4 ? (i >= 14 ? 2 : 1) : 0;
      const a = ((i - (PER_ROW - 1) / 2) * 0.95 + (aisle - 1) * 1.1) / radius;
      const x = Math.sin(a) * radius, zz = z + (radius - Math.cos(a) * radius);
      out.push({ key: seatKey(row, i + 1), row, n: i + 1, pos: new THREE.Vector3(x, y, zz), rotY: -a, eye: new THREE.Vector3(x, y + 1.5, zz + 0.6) });
    }
  });
  return out;
}

const VIEWS: Record<Exclude<CameraView, 'seat'>, [THREE.Vector3, THREE.Vector3]> = {
  hall: [new THREE.Vector3(0, 9.8, 4), new THREE.Vector3(0, 6.5, -16)],
  balcony: [new THREE.Vector3(0, 13.2, 11), new THREE.Vector3(0, 5.5, -16)],
  front: [new THREE.Vector3(0, 3.2, -10.6), new THREE.Vector3(0, 7.3, -16.4)],
};

function Room() {
  const wallTex = useMemo(() => {
    // light acoustic panels drawn in code (no image assets)
    const data = new Uint8Array(64 * 4 * 4);
    for (let x = 0; x < 64; x++) for (let y = 0; y < 4; y++) {
      const edge = x % 16 === 0;
      const c = new THREE.Color(edge ? PAL.wallLine : PAL.wall);
      const i = (y * 64 + x) * 4; data[i] = c.r * 255; data[i + 1] = c.g * 255; data[i + 2] = c.b * 255; data[i + 3] = 255;
    }
    const t = new THREE.DataTexture(data, 64, 4); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 1); t.needsUpdate = true; return t;
  }, []);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 4]}><planeGeometry args={[HALL_W, HALL_D]} /><meshStandardMaterial color={PAL.floor} roughness={0.95} /></mesh>
      <mesh rotation-x={Math.PI / 2} position={[0, 14, 4]}><planeGeometry args={[HALL_W, HALL_D]} /><meshStandardMaterial color={PAL.ceil} roughness={0.95} /></mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * HALL_W / 2, 7, 4]} rotation-y={-s * Math.PI / 2}><planeGeometry args={[HALL_D, 14]} /><meshStandardMaterial map={wallTex} roughness={0.9} /></mesh>
          {[1.6, 12.4].map((y) => (
            <mesh key={y} position={[s * (HALL_W / 2 - 0.06), y, 5]}><boxGeometry args={[0.05, 0.05, HALL_D - 6]} /><meshBasicMaterial color={PAL.led} /></mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, 7, 24]} rotation-y={Math.PI}><planeGeometry args={[HALL_W, 14]} /><meshStandardMaterial color={PAL.wall} roughness={0.9} /></mesh>
      <mesh position={[0, 0.25, -14.8]}><boxGeometry args={[HALL_W, 0.5, 3.2]} /><meshStandardMaterial color={PAL.stage} roughness={0.8} /></mesh>
      <mesh position={[0, 0.5, -13.2]}><boxGeometry args={[HALL_W, 0.04, 0.04]} /><meshBasicMaterial color={PAL.led} /></mesh>
      <mesh position={[0, 7, -16.7]}><planeGeometry args={[HALL_W, 14]} /><meshStandardMaterial color={PAL.front} roughness={1} /></mesh>
      {/* screen frame + the screen surface (video is a native overlay on top of this plane) */}
      <mesh position={[0, SCREEN_Y, SCREEN_Z - 0.05]}><planeGeometry args={[SW + 0.8, SH + 0.8]} /><meshStandardMaterial color={PAL.frame} roughness={0.4} /></mesh>
      <mesh position={[0, SCREEN_Y, SCREEN_Z]}><planeGeometry args={[SW, SH]} /><meshBasicMaterial color="#0F172A" /></mesh>
      {[SCREEN_Y + SH / 2 + 0.45, SCREEN_Y - SH / 2 - 0.45].map((y) => (
        <mesh key={y} position={[0, y, SCREEN_Z + 0.05]}><boxGeometry args={[SW + 2, 0.06, 0.06]} /><meshBasicMaterial color={PAL.led} /></mesh>
      ))}
    </group>
  );
}

// a seated person's look: [avatar, colour 0-8, gender, style] where style = 1 + skin + 6*hair + 36*outfit
const LOOK_COLORS = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#00ACC1', '#1E88E5', '#8E24AA', '#EC407A', '#14B8A6'];
const SKIN = ['#FCE3CC', '#F5CBA7', '#E8B48A', '#D49A6A', '#B07A4F', '#8A5A3B'];
const lookParts = (l?: Look) => { if (!l) return null; const st = Math.max(0, (l[3] | 0) - 1); return { body: LOOK_COLORS[(l[1] | 0) % LOOK_COLORS.length], skin: SKIN[st % 6] }; };

function Seats({ defs, seats, pros, looks, mySeat, friends, onSit, onTapTaken }: {
  defs: SeatDef[]; seats: Record<string, string>; pros: string[]; looks: Record<string, Look>; mySeat: string | null; friends: Set<string>; onSit: (k: string) => void; onTapTaken: (k: string) => void;
}) {
  const geo = useMemo(() => {
    const base = new THREE.BoxGeometry(0.86, 0.5, 0.8); base.translate(0, 0.25, 0);
    const back = new THREE.BoxGeometry(0.86, 0.9, 0.16); back.translate(0, 0.7, 0.36);
    return { base, back };
  }, []);
  const proSet = useMemo(() => new Set(pros), [pros]);
  return (
    <group>
      {defs.map((d) => {
        const taken = !!seats[d.key] && d.key !== mySeat;
        const color = d.key === mySeat ? PAL.seatMe : friends.has(d.key) ? PAL.seatFriend : taken ? (proSet.has(d.key) ? PAL.seatPro : PAL.seatTaken)
          : PRO_ROWS.has(d.row) ? PAL.seatPro : d.row < 'E' ? PAL.seatVip : PAL.seatFree;
        return (
          <group key={d.key} position={d.pos} rotation-y={d.rotY}
            onPointerDown={(e) => { e.stopPropagation(); if (!taken) onSit(d.key); else onTapTaken(d.key); }}>
            <mesh geometry={geo.base}><meshStandardMaterial color={color} roughness={0.55} emissive={color} emissiveIntensity={d.key === mySeat ? 0.35 : 0.08} /></mesh>
            <mesh geometry={geo.back}><meshStandardMaterial color={color} roughness={0.55} emissive={color} emissiveIntensity={d.key === mySeat ? 0.35 : 0.08} /></mesh>
            {(() => { const lp = seats[d.key] ? lookParts(looks[d.key]) : null; if (!lp) return null; return (
              <group position={[0, 0.5, 0.05]}>
                <mesh position={[0, 0.32, 0]}><capsuleGeometry args={[0.2, 0.28, 4, 10]} /><meshStandardMaterial color={lp.body} roughness={0.5} /></mesh>
                <mesh position={[0, 0.78, 0]}><sphereGeometry args={[0.19, 14, 12]} /><meshStandardMaterial color={lp.skin} roughness={0.6} /></mesh>
              </group>
            ); })()}
          </group>
        );
      })}
    </group>
  );
}

// Smooth camera flights between views; reports the projected screen rectangle for the video overlay.
function CameraRig({ view, mySeatEye, onScreenRect }: { view: CameraView; mySeatEye: THREE.Vector3 | null; onScreenRect: (r: ScreenRect) => void }) {
  const { camera, size } = useThree();
  const target = useRef(new THREE.Vector3(0, 6.5, -16));
  const pos = useRef(new THREE.Vector3(0, 11.8, 11.5));
  const look = useRef(new THREE.Vector3(0, 6, -16));
  const last = useRef('');
  const corners = useMemo(() => [
    new THREE.Vector3(-SW / 2, SCREEN_Y + SH / 2, SCREEN_Z), new THREE.Vector3(SW / 2, SCREEN_Y + SH / 2, SCREEN_Z),
    new THREE.Vector3(-SW / 2, SCREEN_Y - SH / 2, SCREEN_Z), new THREE.Vector3(SW / 2, SCREEN_Y - SH / 2, SCREEN_Z),
  ], []);
  useEffect(() => {
    if (view === 'seat' && mySeatEye) { pos.current.copy(mySeatEye); target.current.set(0, 7, -16); }
    else { const v = VIEWS[view === 'seat' ? 'hall' : view]; pos.current.copy(v[0]); target.current.copy(v[1]); }
    // tall phones: aim a bit lower so the screen sits near the top and seats fill the rest
    if (size.height > size.width) target.current.y -= view === 'front' ? 0 : 1.2;
  }, [view, mySeatEye, size.width, size.height]);
  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.0025, dt);   // frame-rate independent easing
    camera.position.lerp(pos.current, k);
    look.current.lerp(target.current, k);
    camera.lookAt(look.current);
    // project the screen corners to view pixels
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, behind = false;
    for (const c of corners) {
      const p = c.clone().project(camera);
      if (p.z > 1) behind = true;
      const x = (p.x * 0.5 + 0.5) * size.width, y = (-p.y * 0.5 + 0.5) * size.height;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    const r = { x: Math.round(minX), y: Math.round(minY), w: Math.round(maxX - minX), h: Math.round(maxY - minY), visible: !behind };
    const sig = `${r.x},${r.y},${r.w},${r.h},${r.visible}`;
    if (sig !== last.current) { last.current = sig; onScreenRect(r); }
  });
  return null;
}

export default function Hall3D({ view, seats, pros, looks = {}, mySeat, friends, onSit, onTapTaken = () => {}, onScreenRect }: {
  view: CameraView; seats: Record<string, string>; pros: string[]; looks?: Record<string, Look>; mySeat: string | null; friends?: Set<string>;
  onSit: (seat: string) => void; onTapTaken?: (seat: string) => void; onScreenRect: (r: ScreenRect) => void;
}) {
  const defs = useMemo(buildSeats, []);
  const mySeatEye = useMemo(() => defs.find((d) => d.key === mySeat)?.eye ?? null, [defs, mySeat]);
  const fr = useMemo(() => friends ?? new Set<string>(), [friends]);
  return (
    <Canvas camera={{ fov: 62, near: 0.1, far: 200, position: [0, 11.8, 11.5] }} style={{ flex: 1 }}
      onCreated={({ scene, gl }) => { scene.background = new THREE.Color(PAL.bg); scene.fog = new THREE.Fog(PAL.bg, 60, 130); gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; }}>
      <hemisphereLight args={['#ffffff', '#dfe7ee', 2.1]} />
      <pointLight position={[0, 12.5, 6]} intensity={40} distance={40} decay={1.4} />
      <spotLight position={[0, 12, -8]} intensity={40} distance={30} angle={0.5} penumbra={0.5} decay={1.2} />
      <Room />
      <Seats defs={defs} seats={seats} pros={pros} looks={looks} mySeat={mySeat} friends={fr} onSit={onSit} onTapTaken={onTapTaken} />
      <CameraRig view={view} mySeatEye={mySeatEye} onScreenRect={onScreenRect} />
    </Canvas>
  );
}
