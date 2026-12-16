// CPU driver used to set medal times for the built-in tracks and to check they can be finished.
var SS = require('../src/physics.js');
function Bot(track, opt) {
  opt = opt || {};
  this.pts = SS.pathPoints(track);
  var P = this.pts, n = P.length, A = opt.lat || 26, B = opt.brake || 20;
  // distance along path
  var dist = [0];
  for (var i = 1; i < n; i++) dist.push(dist[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  this.dist = dist;
  var lim = [];
  for (var i = 0; i < n; i++) {
    var a = P[Math.max(0, i - 3)], b = P[i], c = P[Math.min(n - 1, i + 3)];
    var h1 = Math.atan2(b.x - a.x, b.z - a.z), h2 = Math.atan2(c.x - b.x, c.z - b.z);
    var dh = Math.abs(((h2 - h1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    var ds = Math.max(0.1, dist[Math.min(n - 1, i + 3)] - dist[Math.max(0, i - 3)]) / 2;
    var k = dh / ds;
    lim.push(k > 1e-3 ? Math.sqrt(A / k) : 999);
  }
  for (var i = n - 2; i >= 0; i--) lim[i] = Math.min(lim[i], Math.sqrt(lim[i + 1] * lim[i + 1] + 2 * B * (dist[i + 1] - dist[i])));
  this.lim = lim;
  this.idx = 0;
}
Bot.prototype.input = function (car) {
  var P = this.pts, n = P.length, best = this.idx, bd = 1e9;
  for (var i = this.idx; i < Math.min(n, this.idx + 40); i++) {
    var d = Math.hypot(P[i].x - car.p[0], P[i].z - car.p[2], (P[i].y - car.p[1]) * 0.3);
    if (d < bd) { bd = d; best = i; }
  }
  this.idx = best;
  var spd = car.speed, L = 5 + spd * 0.32, j = best;
  while (j < n - 1 && this.dist[j] - this.dist[best] < L) j++;
  var tg = P[j];
  var fwd = SS.rot(car.q, [0, 0, 1]), rt = SS.rot(car.q, [-1, 0, 0]);
  var rx = tg.x - car.p[0], rz = tg.z - car.p[2];
  var ang = Math.atan2(rx * rt[0] + rz * rt[2], rx * fwd[0] + rz * fwd[2]);
  var maxS = SS.TUNE.steerMax / (1 + spd / SS.TUNE.steerFall);
  var steer = Math.max(-1, Math.min(1, ang / maxS * 1.3));
  var lim = this.lim[best];
  if (!car.grounded) return { steer: 0 };
  return { up: spd < lim, down: spd > lim + 2, steer: steer };
};
module.exports = Bot;
