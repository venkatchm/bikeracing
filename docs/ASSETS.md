# Asset inventory

No paid assets, no real brands, no rider likenesses. Brand lettering found on source models (tyres, calipers) was painted out. The in-game Credits screen carries the attributions that CC BY requires; keep it.

| Asset | Source | Licence | State |
|---|---|---|---|
| `asphalt.jpg`, `asphalt_n.jpg` | Poly Haven, asphalt_track | CC0 | Final |
| `gravel.jpg`, `gravel_n.jpg` | Poly Haven, gravel_floor_02 | CC0 | Final |
| `grass.jpg` | Poly Haven, aerial_grass_rock | CC0 | Usable; ground lacks 3D grass |
| `sky_hi.jpg`, `sky_lo.jpg`, `env.hdr` | Poly Haven, kloofendal_48d_partly_cloudy_puresky | CC0 | Final |
| `tree_a/b/c.png` | Rendered here from Poly Haven island_tree_01 and _02 | CC0 | Billboards; look flat up close |
| Motorcycle | "SPY-HYPERSPORT" by Amvall.Vall, Sketchfab; stand and plate removed, straightened, re-textured, exhaust added (`tools/assets/bike*.py`) | CC BY 4.0, credit required | Final |
| Rider's leathers | Original, modelled and painted in code (`tools/assets/suitmodel.py`, built by `rider2.py`). Replaced a downloaded jumpsuit | Original | Final |
| Podium heads | Five Microsoft Rocketbox avatars, from the collar up. Generic people, not likenesses of racers | MIT | Fixed expression |
| Helmet | "Motor Helmet" by VerbeeckTom, Sketchfab | CC BY 4.0, credit required | Final |
| Boots | "Moto GP Rider Shoe" by shyamdr, Sketchfab | CC BY 4.0, credit required | Final. The title is the author's; nothing branded is used |
| Hands, body proportions, spectators | Microsoft Rocketbox avatars; spectators rendered to `crowd_*.webp` (`tools/assets/crowd*.py`) | MIT | Spectators are animated flat cut-outs, 16 types |
| Circuit, kerbs, barriers, stands, pits | Original, built in code (`world.ts`) | Original | Pit interiors are flat images |
| Livery, boards, signs | Original, drawn in code (`canvasTex.ts`) | Original | Final |
| Engine loops `e25`–`e133`, `off` | Freesound 49326 "hayabusa1" and 428191 "Kawasaki Ninja Burnout"; cut into seamless loops (`tools/assets/loops.py`) | CC0 | Real inline-four road bikes, not a race prototype |
| `crowd`, `cheer` | Freesound 130568 "RoaringCrowd", 397434 "Crowd Cheer" | CC0 | Final |
| Wind, tyre slip, kerb rumble | Filtered noise in code (`audio.ts`) | Original | Provisional |
| Sofia Sans Extra Condensed | Fontsource | SIL OFL 1.1 | Final |

## Rider movement and race detail (added later)
- Rider movement is procedural (`src/game/riderMotion.ts`): separate springs for hips, torso, head, tuck, braking, inside leg, gear foot and throttle hand, driven by the bike's state and the corner ahead. No motion capture. It is display only and never changes the physics.
- Wings, brake covers, lever guards and tyre hugger are original shapes (`src/game/parts.ts`). Sponsor and team graphics (`src/game/decals.ts`) use names invented for this game; they were not checked against trademark registers.
- The user's reference photos were used for posture and general layout only. No logo, rider number, likeness or livery was copied, and the photos are not stored in the project.
- The reference video (a race broadcast) was used the same way: posture, spacing, pit board and pacing only. No footage, sound, name or graphic from it is in the game.

## Broadcast assets
| Asset | Source | Licence | State |
|---|---|---|---|
| `voice.bin`, `voice.json` | Original script (`tools/assets/voice/lines.py`), spoken on this computer by Chatterbox (Resemble AI). Its two sample voices were made with Kokoro-82M, so no real person's voice was copied | Chatterbox: MIT. Kokoro: Apache 2.0 | Synthetic voices, not actors |
| `crew.webp`, `tv_crash.webp`, `tv_joy.webp` | Rendered here from Microsoft Rocketbox people and animations; leaning, hands on head, hand to headset and other reactions posed in code (`tools/assets/crew.py`) | MIT | Shirts are tinted to each team in the game |
| Pit boards, launch limiter, exhaust pops | Original, made in code | Original | Final |
| Marshal flags, podium, bottles, confetti, rain, broken parts, podium music | Original, made in code | Original | Final |
