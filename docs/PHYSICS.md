# Physics and its approximations

This is a purpose-built motorcycle model for a game. It is **not** equivalent to a professional simulator and has not been fitted to telemetry from a real bike. Parameters are plausible values for a 1000 cc race bike (245 kg with rider).

## Modelled
- **Balance.** The bike is an inverted pendulum. It stays up only while the tyres push sideways hard enough. Lose that force and it falls; there is no hidden stabiliser when grip is gone.
- **Steering.** The player asks for lean, not bar angle. A virtual rider turns that into front-tyre force, so the front first steers the wrong way (countersteer) and lean builds progressively. Roll rate falls with speed.
- **Tyres.** Separate front and rear, combined slip: braking, drive and cornering share one grip budget. Force peaks, then drops when sliding. Grip depends on surface and temperature.
- **Load transfer.** Heave and pitch on separate springs and dampers. Wheelies, stoppies and fork dive come from this, not from animation. Over a crest the road falls away, the front goes light, and under power it lifts.
- **Drive.** Torque curve, six gears, clutch at launch, slipper clutch, engine braking, rev limiter, wheel inertia.
- **Ride-height device.** Lowers the centre of mass by 35 mm on the grid and when driving out of a corner; releases at 187 km/h or on the brakes. It raises the wheelie limit from 1.16 to 1.23 g. It works by itself, in every class.
- **Brakes.** Separate front and rear; the front lever is progressive.
- **Road.** Hills with 45 m between lowest and highest point and slopes up to about 9%, camber, kerbs, runoff, grass, gravel.
- **Falls.** Lowside, highside, over the bars, loop-out, barrier. A falling bike topples like a hinged pole, slowly from upright and quickly from a deep lean, and a blow tips it away from the side it was struck. The rider stays on until its side is down, unless the fall throws them off first.
- **Contact.** Each bike has an outline seen from above: 0.6 m wide across the bars and knees, a tyre's width at the ends, moved over with lean. Nothing happens until two outlines meet. Then both bikes are pushed apart at the point of contact, and a hard enough blow puts one or both down. Parts break at that point, or when the bike lands on its side. Riders on the road are solid too: bikes push them, and hitting one can bring a rider down.

## Approximated
| Real thing | Here |
|---|---|
| Rider moving their body | A limited roll torque (about 230 N m), larger when the front wheel is light |
| Gyroscopic effects | Folded into that same term; no separate gyroscope |
| Tyre carcass, profile, camber thrust | One normalised slip curve and a small camber term; lean does not move the contact patch |
| Tyre temperature | One temperature per tyre. In Pro races tyres wear with distance and sliding, up to 17% less grip |
| Rain | One wetness for the whole track. Asphalt keeps 78% of its grip, painted kerbs 62%; ABS brakes more gently. No puddles, no drying line, no tyre choice |
| Crash damage | Speed and force of the blow decide which parts break and whether the race is over. Parts are thrown in a short arc, bounce once or twice, then slide in a straight line to rest. Running over one gives a small sideways kick. Missing parts do not change handling; in Pro each fall costs 5% engine power, up to three times |
| Fallen rider | The simulation treats the rider as one round body, 0.56 m across, that flies, slides, hits walls and is hit by bikes. The jointed figure you see follows that body. Its joints stop where a person's do and it has a little muscle tone, but its limbs do not affect the race |
| Chain pull, anti-squat, frame flex, weave and wobble | Not modelled |
| Aerodynamics | Drag (tucked or upright) and small winglet downforce; slipstream in races (up to 32% less drag within 26 m); no wind |
| Sliding after a fall | Bike and rider each slide with friction. The bike topples, turns and rests on its side; it cannot cartwheel. Bikes touch in plan view only, so one cannot ride up over another |
| Barriers | Tyres and foam slow the bike over the last 1.1 m and 0.8 m with a simple force that grows with speed. Above 5 m/s the rider falls, and a bike dug in among the tyres is held back lengthways as well, so it stops within a few metres. The tyres and foam you see moving are display only and do not push back |
| Knee slider | Touches the road and throws sparks on screen; adds no friction or support |

## Aids are aids
These help the rider and never add tyre grip.
- **Lean limit** keeps commanded lean within available grip, stops the bike being rolled in faster than the front can catch, and adds a knee-down "save" torque near the limit. That torque is not realistic for most riders; turn the aid off to remove it.
- **Traction control** is lean-sensitive and holds drive back until the front carries enough load to steer.
- **ABS** also controls rear lift and allows for lean. With the lever pulled hard and the bike upright it lets the rear wheel rise and balances it at about 8 to 10° nose down, then sets it down as speed drops, for a corner, or in the rain. Pro has no such help: a full grab goes over the bars.
- **Gear helper** only gives advice. It never shifts.
- **Easy** steers and brakes by itself at 88% of the racing line's speed; left and right only move the bike across the road. It does not steer round other bikes.
- **Steering and braking help** blend an autopilot into the player's input.
- **Keys.** Short taps give small corrections; holding builds. The brake key stops at 85% (62% in Pro) and Shift gives all of it. In Pro, Shift also adds the last 20% of lean.
- **Automatic gears** give way to the rider: after a shift by hand the gearbox leaves the gear alone for five seconds, unless the engine hits the limiter or would bog down.

## Compared with published figures
Measured in the simulation: 0–200 km/h in about 6.9 s, about 332 km/h top speed, 200–0 km/h in about 145 m, sustained lean about 52° at up to 1.47 g sideways; 300 to 100 km/h takes 4.6 s and 244 m, averaging 1.24 g with a 1.75 g peak (`tools/physics-check.ts`). Published MotoGP braking averages are around 1.1–1.2 g with higher peaks ([Motor Sport](https://www.motorsportmagazine.com/articles/motorcycles/motogp/why-a-motogp-bike-rider-weighs-half-a-tonne-under-braking), [Cycle World](https://cycleworld.com/blogs/ask-kevin/motorcycle-wheelie-limit-explained)). A MotoGP bike leans further, past 60°.
