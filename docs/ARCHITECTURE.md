# Architecture

```
src/sim/     physics, track, timing, autopilot, recording. No DOM, no Babylon, no clock, no Math.random
src/game/    rendering, cameras, HUD, audio, input devices, storage, screens, developer harness
verification/  acceptance criteria (hash-locked), scenarios, human-limited rider
tools/       headless runners, traces, screenshots, playtests, tree bake
tests/       unit (Vitest) and browser (Playwright)
```

- **Fixed step.** The simulation runs at 240 Hz. The renderer draws at display rate and interpolates the last two states.
- **Determinism.** Inputs are quantised before use. Trigonometry comes from `src/sim/dmath.ts`, because `Math.sin` and others differ in the last bits between Node, Chrome and Safari. One recorded run gives an identical state in Node, Chromium and WebKit; tests check this.
- **Session** (`session.ts`) joins bike, aids, timing and recording, and behaves the same with or without a screen.
- **Run files** hold aids, start and inputs, so any run can be exported, replayed headlessly, or watched.
- **Ghosts and replays** store poses at 30 Hz, not inputs, so an old personal best survives later physics changes.
- **Storage** is `localStorage`: settings, and one personal best per class. Bests from before the hills are kept under their old key but no longer shown. Nothing leaves the device.
- **Graphics tiers** low, medium and high. A governor lowers render scale if frames run long.

## Developer harness
Press the backquote key or open `?dev=1`: teleport to a corner, freeze, step, autopilot, live state, save and load runs. `?run=<url>` replays a run file. The same functions are on `window.__apex`.

Renderer: Babylon.js on WebGL 2. **WebGPU is not implemented**; it was optional in the brief, and WebGL 2 meets the desktop target.

## Races
- `src/sim/race.ts`: every rival is a full `Session` with the player's physics, tyres and crash rules. `RaceRider` extends the autopilot with passing, following and giving room. No rubber-banding: rivals never speed up or slow down because of the player's position.
- Contact treats each bike as a capsule and pushes along the line between nearest points; above 5.5 m/s a rider falls. A recovering bike cannot be hit for 2.5 s. Slipstream cuts drag by up to 32%.
- A recorded race stores only options, seed and the player's inputs; the rivals recompute themselves identically.
- Weather, wear, mistakes and wreckage are options, off unless asked for, and use their own random streams, so a race with them still repeats exactly. `wreck.ts` fixes a broken part's whole path when it breaks off; simulation, picture and replay read the same path.
- `gearhelp.ts` gives the gear advice. `flags.ts` draws marshals and decides each post's flag from the race. `weather.ts` draws rain, spray and grey light. `debris.ts` draws loose parts. `podium.ts` runs the nine-second champagne celebration with the race's own rider models, helmets off. `story.ts` holds the invented rider histories and the race's story.
- The player's number comes from settings. `numberProblem` refuses any rival's number, in the menu and again when settings load.

## Models, crowd, sound
- `models.ts` loads `bike.bin` and `rider.bin` (made by `tools/assets`) and paints them per team. `bikeModel.ts` moves wheels, fork and swingarm and poses a 16-bone rider by inverse kinematics. Three levels of detail.
- `crowd.ts` draws about 18,700 spectators at high quality in one shader, more excited at the start and finish.
- `fans.ts` makes each rider's flags, banners and gallery colours. `walls.ts` draws about 37,000 tyres and the foam blocks, moves the ones a bike hits, and rebuilds them for the next ride. The race suit comes from `tools/assets/suitmodel.py`: smooth body shapes turned into a mesh, unwrapped, and painted with panels, seams and ribs; both halves share one texture.
- `audio.ts` cross-fades recorded loops by engine speed and throttle, and places the three nearest rivals in stereo with Doppler shift.

