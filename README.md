# VICE HORIZON

**Neon palms. Fast cars. A city with a price on your head.**

Vice Horizon is an original, GTA-inspired open-world mini game that runs entirely in your browser. Steal cars, run courier jobs, collect cash, and shake the police across a hand-built neon city.

**Play now → [renat1k.github.io/vice-horizon](https://renat1k.github.io/vice-horizon/)**

![Vice Horizon gameplay](assets/img/gameplay.jpg)

## The game

- **A full mini city** — 4,200 × 2,800 px of blocks, boulevards, parks, a beachfront promenade and an ocean.
- **On foot or behind the wheel** — sprint, shoot, carjack traffic, steal parked cars, grab a police cruiser if you are feeling brave.
- **A real wanted system** — crimes raise your heat from one to five stars. Police cars path through the street grid, ram you and return fire. Break line of sight for 18 seconds to cool down.
- **Courier jobs** — accept jobs at glowing markers, beat the clock to the drop zone, and earn more for the time you have left. Clean drops drop your heat by one star.
- **Pickups** — cash stashes, health and armor are scattered around the city and respawn over time.
- **Living streets** — traffic, pedestrians, beach umbrellas, streetlights, palm trees and a full day/night cycle.
- **Keyboard + touch** — playable on desktop and mobile, with an on-screen joystick and action buttons.
- **Local records** — your best haul is saved in `localStorage`.
- **Synthesized audio** — engine, sirens, gunshots and a tiny synth soundtrack, all generated with WebAudio. No external audio files.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrows | Move on foot, steer and accelerate in a vehicle |
| `F` | Enter / exit the nearest vehicle |
| `E` | Accept a courier job at a glowing marker |
| `Shift` | Sprint on foot |
| `Space` | Handbrake |
| `Left mouse` | Fire (works from a car too) |
| `M` | Mute / unmute audio |
| `Esc` | Pause |

On touch devices, use the left joystick and the **FIRE / USE / CAR** buttons.

## Run locally

No build step, no dependencies:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Any static file server works. The game is plain HTML, CSS and Canvas 2D.

## Project structure

```
index.html            landing page + game shell
css/style.css         site styling
js/game.js            city generation, simulation, rendering, audio
assets/fonts/         self-hosted Bebas Neue + Chakra Petch
assets/img/           gameplay + social preview images
```

## Deployment

The live site is published with **GitHub Pages** at
[https://renat1k.github.io/vice-horizon/](https://renat1k.github.io/vice-horizon/).

`main` holds the source and the `gh-pages` branch holds the deployed static site. To publish changes after committing them:

```bash
git push origin main
git push origin main:gh-pages
```

`.nojekyll` keeps the folder structure untouched.

This is a **single-player browser game**. GitHub Pages provides the public static hosting; there is no multiplayer backend or game server. The only persistence is your best haul in `localStorage`.

## Fan project disclaimer

Vice Horizon is an original, non-commercial fan project inspired by the open-world crime genre. It contains no assets, code, brands or characters from Grand Theft Auto. Not affiliated with or endorsed by Rockstar Games or Take-Two Interactive.

## License

MIT — see [LICENSE](LICENSE). The fonts are used under the SIL Open Font License via Google Fonts.
