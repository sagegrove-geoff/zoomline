# Zoomline

A low-poly 3D time-trial racing game with 5 tracks, ghost cars, records and a car garage.

**Play:** https://sagegrove-geoff.github.io/zoomline/

- `index.html` is the whole game in one file (works offline once saved).
- `src/` holds the source. Run `python3 build.py` to rebuild `index.html` after editing it.

## How it plays (v6)

- You roll a ball down curved half-pipe tracks (like a marble race): arrow keys or WASD push
  the ball, Space jumps, R or Enter goes back to the last checkpoint, T restarts.
- The ball physics is our own code in `src/sim.js` (tuning numbers in `TUNE`). Tracks are
  built from the commands in `TRACKS`; `open: 1` parts have no side walls.
- `python3 build.py` first runs `node tools/bake.js`, which rolls the CPU records on every
  track and stores their times and replay lines in `src/bots.js`. Node.js is needed to build.
- The older car version (v5) is kept at `car/index.html`.
