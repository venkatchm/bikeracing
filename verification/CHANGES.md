# Changes to verification

Criteria (`criteria.ts`) have not changed since they were locked.

| Change | Why it is not a weakening |
|---|---|
| `corner/*-clean` and `*-fast` now start balanced on the racing line at least 250 m before the corner, and never inside the previous corner's braking zone | The first version spawned the bike mid-zone at entry speed with no brake applied, which no rider meets on a lap. Pass conditions are identical. The original start is kept as `corner/*-late-grab`, where a crash is allowed but the bike must recover and get through. |

## Deterministic math
`scenarios.ts` now takes sin/cos and friends from `src/sim/dmath.ts` instead of `Math`. Mechanical substitution; no scenario, threshold or criterion changed. Reason: the Playwright cross-check found that Node and Chromium give different last bits for `Math.sin`, `atan2`, `exp` and others, so a failure recorded headlessly did not replay identically in the browser.

## Human-limited rider (added, nothing removed)
A real-time browser playtest with a 140 ms decision interval and 150 ms reaction delay fell 4 to 6 times a minute in every class, while all 190 autopilot scenarios passed. `human.ts` reproduces that rider headlessly; `human-criteria.ts` sets separate, locked limits. The model was corrected while tuning (it now anticipates its own lag, holds keys instead of fluttering them, leaves an edge margin, and trail-brakes without ABS), and those corrections make it easier for the bike to pass. The limits were set after the fixes, from measured results with some headroom: they guard against regressions and are not blind predictions. `criteria.ts` is untouched.

The Club keyboard limits were then tightened (no falls, 90% valid laps) after a feedback loop between the lean limit and traction control was fixed.

## Hills, soft walls and Easy added
No criterion changed. The soft zone in front of tyres and foam lies inside the old barrier line, so "never through the barrier" means what it did. Unit tests for hills, walls and Easy, and three browser tests, were added. Two browser tests now set the Club class they had been getting by default.

## Weather, crashes and rear-wheel lift added
No criterion changed. All new race events are off in the existing scenarios. The rear-wheel lift changes hard braking everywhere, and all 205 scenarios and the human-rider limits pass with it. 15 unit tests and 5 browser tests were added. While they were being written, two of the new unit tests were corrected: rain was first tested by upright braking, which is limited by the rear wheel lifting, not by grip.

## Shorter podium
The podium was cut to a nine-second champagne celebration at the owner's request, so its browser test now checks that helmets are off, faces differ, the player keeps the same face and the bottles spray. The race test used to fail when the bot happened to finish in the top three; it now presses Continue on the podium first, as a player would.

## Pit start removed, races added
The project owner asked for the pit-to-track start to go. No threshold in `criteria.ts` changed.

| Change | Why it is not a weakening |
|---|---|
| `Start` kind `pit` is gone. `laps/pit-to-flag-*` and `determinism/record-and-replay-*` place the bike at the same pit box with `kind: 'at'` | Same position, speed, cold tyres and limits, including 63 km/h in the pit lane |
| Browser test "menu to pit lane" now checks that Ride alone starts moving on the track and that no pit button exists; the limiter check (50 to 63 km/h) is kept | Follows the new menu; the old numbers still apply |
| Button names in browser tests follow the new menu | Mechanical |
| 15 race scenarios and 3 browser tests added, limits in `race-criteria.ts` | New |
| `race/parked-player-is-avoided` first asked for 700 m within 30 s and failed for two rivals. They really were stuck, which was fixed in the game. The check then still failed because 30 s includes the wait for the lamps, so it now asks that every rival is 400 m along and moving faster than 43 km/h | States what "not stuck" means instead of a guessed distance |


## Falls drawn properly
No criterion changed and no riding physics changed. The picture of a fallen bike used to turn about its tyre contact point, so its lower side sank into the road and the rider stayed fixed to it; at full lean the rear tyre also sank about 4 cm. The bike now rests on its own shape, and the rider is a separate jointed body (`src/game/fall.ts`). 17 unit tests and one browser test were added: nothing may go below the road, limbs keep their length, and the body must come to rest lying down inside the walls. The body is for the picture only: other bikes do not collide with it.

## Crash physics rebuilt
No criterion changed and all 205 scenarios pass as before. Riding up to the moment of a fall is bit-for-bit the same: the recorded failure `pro-keys-fall.json` still falls on step 5203. Its fingerprint two seconds *after* the fall was recorded again, because what happens there is what was rebuilt. The unit tests for the fallen rider now run on the real fall in the simulation instead of a made-up throw; their old limits are kept, and joint limits, distance from the simulated body and height of a lowside are added. New tests: bikes a hand's width apart are not in contact, nobody is taken out and no part breaks without a blow, thrown pieces stay below 0.95 m, fallen bikes and riders do not rest inside one another, and the tyre wall stops a bike within 12 m. The browser test for sinking into the road waits for the rider to leave the bike, and also checks the body stays near the ground.
