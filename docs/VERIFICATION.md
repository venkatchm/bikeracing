# Verification report

25 December 2026. Apple M5 Pro, macOS. Raw results are in `reports/`.

## Results
| Check | Result |
|---|---|
| Headless scenarios | 205 of 205 passed, 15 of them ten-bike races |
| Unit tests, including 9 human-limited rider tests | 75 of 75 passed |
| Browser tests (Chromium and WebKit) | 31 of 31 passed |
| Same run in Node, Chromium and WebKit | Identical to the last bit after 14,400 steps |
| Real-time lap, bot pressing keys at human pace, Club | 1:57.301, valid, no falls |

Covered: braking, cornering, lap validation, cut laps, repeated restarts, crash recovery, ghost, replay, saved bests across a reload, touch controls.

## Rider with human reactions
Decides 7 times a second on what it saw 150 ms earlier. 12 laps per row (`reports/human-rider.txt`).

| Class | Device | Falls | Valid laps |
|---|---|---|---|
| Easy | random key-mashing, throttle mostly held (32 laps) | 0 | 24 of 32 |
| Rookie | keys, gamepad | 0 | 48 of 48 |
| Club | gamepad | 0 | 36 of 36 |
| Club | keys | 0 | 36 of 36 |
| Pro | gamepad | 0 | 24 of 24 |
| Pro | keys | **about 13 a lap** | none |

This is a model of a person, not a person. Its limits were set after the fixes, so they guard against regressions; they do not predict how someone will do.

## Racing with human reactions
The same delayed rider, in six two-lap races per row against nine rivals (`tools/human-race.ts`). Starts seventh.

| Class | Device | Rivals | Falls per race | Finishes |
|---|---|---|---|---|
| Easy | throttle only, five three-lap races | Quick | 0.2 | 2nd to 4th |
| Easy | the same, with crashes and debris on, as in the game | Quick | 0.6 | 1st to 4th |
| Easy | throttle only, five races, with and without crashes and debris | Relaxed | 0 | 1st |
| Rookie | keys | Relaxed | 0 | 7th or 8th |
| Club | keys | Relaxed | 0 | 4th or 5th |
| Club | gamepad | Quick | 0 | 5th to 7th |
| Pro | gamepad | Quick | 0.8 | 6th to 10th |

In Easy the bike does not avoid others: it touched a rival 2 times a race against the relaxed field and 22 against the quick one. Automatic avoidance was tried and removed, because it finished lower, touched no less, and caused a fall.

## Frame times on this Mac, vsync off
Ten bikes, full grandstands, from the start into turn one.

| Quality | Rendered | Median | 99th percentile |
|---|---|---|---|
| High | 1920×1080 | 2.5 ms | 3.5 ms |
| High | 3024×1964 | 4.4 ms | 5.7 ms |
| Medium | 1920×1080 | 2.0 ms | 2.7 ms |
| Low | 1632×918 | 1.6 ms | 2.5 ms |

Measured in the dry. In rain at 1280×720 with vsync on, the game held 60 FPS (99th percentile 17.4 ms). 60 FPS needs 16.7 ms. No other computer was measured.

**No phone was measured, and the race adds load, so the 30 FPS mobile target is unproven.** In Safari on the iPhone 17 Pro Simulator the game ran, but frame times were erratic: 180 to 350 ms on a newly created device, later 17 to 30 ms at medium quality, and slower at low quality than at medium. That pattern reflects the Simulator, not a phone.

## Defects found by testing and fixed
1. **Replays differed between Node and browsers**, because `Math.sin` and others are not identical across engines. The simulation now has its own.
2. **A rider with human reactions fell 4 to 6 times a minute in every class**, while every autopilot scenario passed. Causes: rolling in faster than the front could catch; the lean limit flickering with each throttle tap; traction control ignoring lean; no engine-brake control; steering help adding to input instead of blending.
3. **Two aids fed each other** and ran the bike wide on fast exits.
4. **Resolution stayed low for good** after a slow start. It now recovers.
5. **The loading screen was blank.**
6. **The rider's head and body copied every twitch of the bike.** Over most of a lap with key-press steering the head went from 44 to 15 sideways moves and from 32 to 10 turns, while the bike moved as much as before. A unit test guards it.
7. **The inside leg came off the peg only at the fastest pace**, because the brake threshold was too high.
8. **The shift keys did not work.** With automatic gears the gearbox undid a press 0.08 s later; with manual gears one press jumped three gears. The tests had only pressed the key for one simulation step, never for as long as a finger does.
9. **The brake key went to full in 0.3 s and Shift did nothing outside Pro.** It now builds to 85%, with Shift for the rest. In 48 human-reaction runs in Club that gave 92 of 96 valid laps and no falls, against 89 and four.
10. **Every start took 10 seconds longer** while the pit boards were being added: a texture nobody had drawn on never counts as loaded.

## Commentary
The voice was replaced because the first one sounded robotic. The new one varies its pitch more: a median spread of 8.9 semitones a line, against 6.3 before. A speech recogniser matched the 135 lines to the script at 99% on average. Three garbled lines were redone, two with new wording. Both figures measure liveliness and clarity, not how human it sounds; nobody has judged that by ear.

## Overtaking
Two-lap autopilot races, ten bikes. Before: 11 passes a race against quick rivals and 20 against expert ones (5 races each). Now: 22 and 23, with 0.4 and 0.3 falls a race (8 races each). Light touches rose from 8 to 24 a race against quick rivals.

## Changed test data
The ride-height device, and later the hills, change the forces on the bike, so the recorded fall in `verification/replays` was recorded again. Two browser tests now name the Club class, because new players start in Easy. No pass limit was changed.

## Race-day events
Full bot races of three laps with weather, crashes and wear on (`tools/crash-study.ts`, 20 races across Easy, Club and Pro). Every race finished. Each had 2 to 7 falls and 0 to 5 retirements; 16 of 20 had at least one rider brought down by another. The races with human reactions above have these events off unless stated.

Found and fixed while testing: broken parts stopped dead because one wall's side was reversed; a rider knocked down by contact did not bring out the yellow flag; a very hard shunt could leave the front rider standing; the raised rear wheel first lengthened stops by 10% and caused a fall, so it now comes down earlier.

## Known limitations
- Not ridden by a person since the hills and Easy were added, and never tried with a physical gamepad or phone.
- Engine sound is recorded, measured for pitch, level and clipping, but not judged by ear. The recordings are road bikes; above about 13,000 rpm they are played faster than recorded.
- Pro is not realistically playable on a keyboard.
- Spectators, trees and garages are flat images; rivals beyond about 36 m use simpler models. The rider has no finger movement and the leathers do not wrinkle as they bend.
- Rivals touch each other often. Flags are shown and rivals obey yellow, but passing under yellow only brings a warning: there are no penalties or jump starts.
- A hard-edged dark patch appeared on the road once, in the iPhone Simulator. Not reproduced in Chromium or WebKit; check on a real iPhone.
- The voices are synthetic. They call the player "the Halvorn" or "number twenty seven".
- Rider movement and the foot on the ground are visual only and do not change grip or lap time.
- The pit crew on the wall are flat cut-outs, and the crew camera plays two pre-rendered clips.
- Tyres can overlap when they come to rest, and only the bikes move them. The front wheel lifts by a few degrees over crests, not into a showpiece wheelie.
- No WebGPU. Solo rides are always dry. Broken wings and wheels change how a bike looks, not how it handles; only Pro falls cost engine power.
- Faces on the podium do not change expression, and five faces are shared among ten riders.
- Rain has no puddles or drying line: the whole circuit is equally wet. Everyone keeps the same tyres.

## About the harness approach
The brief refers to Addy Osmani's approach. I found no article by him on a game-verification harness, so this follows the points written in the brief, not a source I could check.

