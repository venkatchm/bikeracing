# Apex Line

A motorcycle racing game for desktop and mobile browsers. **Race** five to nine rivals from a grid start, or **ride alone** against the clock and your own ghost. One invented circuit, ten invented teams, four riding classes. Pro races add changeable weather, tyre wear and damage. Pick your own race number in the menu; rivals' numbers are not offered.

**[Play it now](https://venkatchm.github.io/bikeracing/)** · **[Watch the video](https://venkatchm.github.io/bikeracing/watch.html)**

[![Champagne on the podium](docs/media/podium.jpg)](https://venkatchm.github.io/bikeracing/watch.html)

| | |
|---|---|
| ![Knee down in a corner](docs/media/corner.jpg) | ![Racing in the rain](docs/media/rain.jpg) |
| ![A crash with broken parts](docs/media/crash.jpg) | ![On a phone](docs/media/phone.jpg) |

## Run it yourself
```
npm install
npm run dev          # http://localhost:5199
npm run build && npm run preview      # http://localhost:4180
npm run preview:lan  # also reachable from a phone on the same network
```

**Controls.** Arrow keys or WASD to lean, drive and brake; Space rear brake; Q and E shift; C camera; R reset; Esc pause. Gamepad: left stick, triggers, bumpers. Touch: on-screen pads. Use a gamepad for Pro.

## Checks
```
npm test               # everything below
npm run test:unit      # units, engine-independent maths, human-limited rider
npm run sim:scenarios  # 205 headless scenarios, 15 of them races; failures saved to reports/failures
npm run test:e2e       # real browser: Chromium and WebKit
npm run sim:human      # falls and lap times for a rider with human reactions
npm run playtest       # plays in real time with key presses
node tools/race-falls.ts quick 10   # contacts, falls and passes over many races
node tools/physics-check.ts   # launch, braking, lean and top speed against published figures
node tools/crash-study.ts club quick dry 1 5   # falls, takedowns and broken parts in full races
node tools/perf.ts     # frame times (dev server must be running)
```
Watch a recorded failure: `npm run dev`, then open
`http://localhost:5199/?dev=1&run=/verification/replays/pro-keys-fall.json`

## Documents
[Design](docs/DESIGN.md) · [Architecture](docs/ARCHITECTURE.md) · [Physics and approximations](docs/PHYSICS.md) · [Assets](docs/ASSETS.md) · [Plan](docs/PLAN.md) · [Verification report](docs/VERIFICATION.md)

## Credits
The motorcycle, helmet and boots are built from models shared under CC BY 4.0: “SPY-HYPERSPORT” by Amvall.Vall, “Motor Helmet” by VerbeeckTom and “Moto GP Rider Shoe” by shyamdr, all on Sketchfab, changed and repainted. Everything else is listed in [Assets](docs/ASSETS.md). Riders, teams, sponsors and the circuit are invented.

Licence texts for the character models and the font are in `public/licences`.
