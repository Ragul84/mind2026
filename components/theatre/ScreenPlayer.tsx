// The hall's screen: a YouTube player laid exactly over the 3D screen rectangle.
// Starts at the shared timetable position and re-syncs if it drifts more than 5 s from the hall clock.
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import YoutubePlayer, { YoutubeIframeRef } from 'react-native-youtube-iframe';
import type { ScreenRect } from './Hall3D';

export default function ScreenPlayer({ rect, videoId, startAt, startedAtMs, muted, playing = true, onReady }: {
  rect: ScreenRect; videoId: string; startAt: number; startedAtMs: number; muted: boolean; playing?: boolean; onReady?: () => void;
}) {
  const ref = useRef<YoutubeIframeRef>(null);
  const [ready, setReady] = useState(false);
  // where the hall is "now" in this video (seconds)
  const expected = () => startAt + (playing ? (Date.now() - startedAtMs) / 1000 : 0);

  useEffect(() => { setReady(false); }, [videoId]);

  useEffect(() => {
    if (!ready) return;
    const id = setInterval(async () => {
      try {
        const t = await ref.current?.getCurrentTime();
        if (typeof t === 'number' && Math.abs(t - expected()) > 5) ref.current?.seekTo(expected(), true);
      } catch {}
    }, 10000);
    return () => clearInterval(id);
  }, [ready, videoId, startAt, startedAtMs, playing]);
  // room host paused / resumed: jump to the shared position
  useEffect(() => { if (ready) ref.current?.seekTo(expected(), true); }, [playing, startAt]);

  if (!rect.visible || rect.w < 40 || rect.h < 24) return null;
  return (
    <View pointerEvents="none" style={[styles.box, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}>
      <YoutubePlayer
        ref={ref}
        key={videoId}
        width={rect.w}
        height={rect.h}
        videoId={videoId}
        play={playing}
        mute={muted}
        initialPlayerParams={{ start: Math.floor(startAt + (Date.now() - startedAtMs) / 1000), controls: false, modestbranding: true, rel: false, iv_load_policy: 3, preventFullScreen: true }}
        webViewProps={{ allowsInlineMediaPlayback: true, mediaPlaybackRequiresUserAction: false, androidLayerType: 'hardware' }}
        onReady={() => { setReady(true); ref.current?.seekTo(expected(), true); onReady?.(); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ box: { position: 'absolute', overflow: 'hidden', borderRadius: 4, backgroundColor: '#0F172A' } });
