# Sky Sprint

A low-poly time-trial racer on floating tile tracks, with checkpoints, medal times,
a ghost of your best run, a garage and a track editor.

**Play:** https://sagegrove-geoff.github.io/zoomline/skysprint/

- `index.html` is the whole game in one file (about 0.75 MB, works offline once saved).
- `src/` holds the source. Run `python3 build.py` (needs Node.js) to rebuild `index.html`.
  It first drives a CPU racer round every built-in track (`tools/bake.js`) to set the medal times.
- `node tools/test.js` checks every built-in track can be finished.

## Source files
- `src/tracks.js` - tile pieces (straight, turns, 2-tile slope, jump ramp, booster, checkpoint...),
  road height and wall lookups, and the built-in tracks written as short codes.
- `src/physics.js` - the car: a rigid body on four sprung raycast wheels with arcade tyre grip
  (tuning numbers in `TUNE`), plus the race rules (timer, checkpoints, finish, respawn, ghost recording).
- `src/render.js` - three.js scene, track meshes, car models, chase camera.
- `src/game.js` - menus, HUD, input, sound, medals, ghosts, garage.
- `src/editor.js` - the top-down track editor and share codes.
