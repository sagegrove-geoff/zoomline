# Zoomline

A low-poly 3D time-trial racing game with 5 tracks, ghost cars, records and a car garage.

**Play:** https://sagegrove-geoff.github.io/zoomline/

- `index.html` is the whole game in one file (works offline once saved).
- `src/` holds the source. Run `python3 build.py` to rebuild `index.html` after editing it.

## How the car works (v5)

- The car is a real physics body on four sprung wheels, using the cannon-es physics engine
  (`src/cannon.cjs.js`, MIT licence in `src/cannon-LICENSE.txt`), which is a port of the
  Bullet "raycast vehicle". It can bounce, tip, flip and be tilted in the air.
- Tuning numbers are in `TUNE` at the top of the car physics section of `src/sim.js`.
- `python3 build.py` first runs `node tools/bake.js`, which drives the CPU records on every
  track and stores their times and replay lines in `src/bots.js`, so the game loads fast.
  Node.js is needed to build.
