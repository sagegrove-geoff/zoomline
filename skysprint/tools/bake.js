// Drives the CPU racer on every built-in track and writes medal times to src/medals.js
var SS = require('../src/physics.js'), Bot = require('./bot.js'), fs = require('fs');
var out = {};
SS.BUILTIN.forEach(function (b) {
  var tr = SS.builtinTrack(b), race = new SS.Race(tr), bot = new Bot(tr);
  for (var s = 0; s < 120 * 300 && !race.finished; s++) {
    race.step(bot.input(race.car));
    if (race.events.indexOf('respawn') >= 0) throw new Error(b.id + ': CPU driver fell off');
    race.events = [];
  }
  if (!race.finished) throw new Error(b.id + ': CPU driver did not finish');
  var t = race.time();
  function r(x) { return Math.ceil(x * 10) / 10; }
  out[b.id] = { author: r(t * 0.97), gold: r(t * 1.05), silver: r(t * 1.2), bronze: r(t * 1.45) };
  console.log(b.id, b.name, t.toFixed(2), JSON.stringify(out[b.id]));
});
fs.writeFileSync(__dirname + '/../src/medals.js', '// made by tools/bake.js\nSS.MEDALS = ' + JSON.stringify(out) + ';\n');
