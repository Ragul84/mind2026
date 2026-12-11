# Native Theatre tab: build plan

Decision (2026-11-24): rebuild the Theatre tab natively, keep a real 3D hall, ship everything in one switch.
The web Theatre (`app/(tabs)/theatre.tsx` → WebView of mindgains.ai/play/theatre) stays live until the switch.

## What stays the same (server)
Cloudflare worker `C:\mindgains-waitlist\worker\theatre.js` (Durable Object `TheatreHall`), unchanged.
- WebSocket `wss://mindgains.ai/api/theatre/<main|tnpsc>/ws`
- client → `hello {name, token, pid, look, ref}`, `tick` (every 30 s while watching), `sit {seat}`, `ans {qid,i}`, `react {e}`, `chat {text, re?}`
- server → `state`, `seats`, `pro`, `free`, `wall`, `taken`, `quiz`, `answered`, `reveal`, `me`, `next`, `board`, `chat`, `react`, `slow`, `refok`
- Quiz every 4 min, 15 s to answer; 30 free minutes/day for non-Pro (FREE_SECS on the server).
- Timetable: `mindgains.ai/play/theatre/timetable.json` + `chapters.json` + `/api/theatre/news`; profile: `/api/theatre/profile`.

## App architecture
| Layer | File(s) |
|---|---|
| Protocol types | `services/theatre/protocol.ts` |
| Live connection | `services/theatre/useTheatreLive.ts` (reconnect, hello with Supabase token, 30 s tick while focused) |
| Schedule / now playing | `services/theatre/schedule.ts` (port of the page's timetable maths) |
| 3D hall | `components/theatre/Hall3D.tsx` (expo-gl + three via @react-three/fiber/native): hall, curved tiered seats coloured by live seat map, screen, camera views (hall / my seat / front row / balcony), tap-to-sit |
| Video | `components/theatre/ScreenPlayer.tsx` (react-native-youtube-iframe) overlaid on the projected screen rect; synced to the timetable clock |
| UI shell | app design system: white header card, live pill, bottom dock (Chat · Quiz · Rooms · Progress · Invite) |
| Sheets | Chat, Live quiz card, Top 5, Weak chapters, Receipt, Rooms, Duo, Invite, Profile/character, Free-time / Pro |

## Native dependencies (need a new app build)
`expo-gl`, `three`, `@react-three/fiber`, `react-native-youtube-iframe` (+ existing `react-native-webview`).

## Switch
When every sheet works on a device: `app/(tabs)/theatre.tsx` renders the native Theatre; WebView version kept behind a flag for one release.

## Status (2026-11-24)
Done (typechecked, not yet run on a device — needs a new build):
- [x] `services/theatre/protocol.ts` — typed live protocol
- [x] `services/theatre/useTheatreLive.ts` — connection, hello+token, 30 s tick, seats/chat/quiz/reveal/top/free/wall state
- [x] `services/theatre/schedule.ts` — now-playing port (IST clock, season episodes, news, filler)
- [x] `components/theatre/Hall3D.tsx` — 3D hall, 216 curved tiered seats from the live map, 4 camera views, tap-to-sit, screen projection
- [x] `components/theatre/ScreenPlayer.tsx` — YouTube overlay on the projected screen, 5 s drift re-sync
- [x] `components/theatre/NativeTheatre.tsx` — header, now-showing, dock, chat sheet, reactions, live quiz card, top 5, sign-in / free-time / Pro sheet

Still to build before the switch:
- [x] Timetable sheet with Pro replays of past blocks
- [x] Profile / character editor (`/api/theatre/profile`) and each person's look (skin + outfit colour) on their 3D seat
- [x] Weak-chapters report (`/api/pro/report`), Batch rooms list/create/share (`/api/room/mine|create`)
- [x] Entering a batch room live (`/api/room/<code>/ws`): shared video, host put-on-screen + play/pause, quiz lock
- [x] Study receipt (session minutes, answers, accuracy, rank; share)
- [x] Duo streak: status, invite code, tap a seated person to ask, accept/decline prompt, heartbeat
- [x] Rank Mock pause banner, first-visit intro
- [ ] Device pass: performance on mid-range Android, keyboard, back button, background/foreground
- [x] Test switch: `EXPO_PUBLIC_NATIVE_THEATRE=1` renders `<NativeTheatre />`; default is still the WebView
- [ ] Make native the default (after the device pass)
