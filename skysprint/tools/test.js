var SS = require('../src/physics.js'), Bot = require('./bot.js');
var only = process.argv[2];
SS.BUILTIN.forEach(function (b) {
  if (only && b.id !== only) return;
  var tr = SS.builtinTrack(b);
  // overlap check
  var bad = [];
  Object.keys(tr.grid).forEach(function (k) {
    var l = tr.grid[k];
    for (var i = 0; i < l.length; i++) for (var j = i + 1; j < l.length; j++)
      if (Math.abs(l[i].oy - l[j].oy) < 10) bad.push(k + ' ' + l[i].t + '/' + l[j].t);
  });
  var race = new SS.Race(tr), bot = new Bot(tr), vmax = 0, resp = 0, log = [];
  for (var s = 0; s < 120 * 240 && !race.finished; s++) {
    var inp = bot.input(race.car); if (process.env.BIN) inp = {up:inp.up,down:inp.down,left:inp.steer<-0.25,right:inp.steer>0.25};
    race.step(inp);
    vmax = Math.max(vmax, race.car.speed);
    if (race.events.length) { race.events.forEach(function (e) { if (e === 'respawn') { resp++; bot.idx = Math.max(0, bot.idx - 30); } log.push(e + '@' + race.time().toFixed(1)); }); race.events = []; }
    if (resp > 20) break;
  }
  var c = race.car;
  console.log(b.id, b.name, 'pieces', tr.pieces.length, 'cps', tr.cpCount, 'overlaps', bad.join(';') || '-', '\n  finished', race.finished, 'time', race.time().toFixed(2), 'vmax km/h', (vmax * 3.6).toFixed(0), 'respawns', resp, 'botIdx', bot.idx + '/' + bot.pts.length, 'pos', c.p.map(function (x) { return x.toFixed(1); }).join(','), '\n  ', log.join(' '));
});
