/* Procedural surface detail for the 3D heart, drawn once into canvases at start-up:
   the fibre grain of the epicardium and the trabeculae carneae lining the ventricles. */
var HeartTex = (function () {
  'use strict';
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function canvas(size, fill) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    g.fillStyle = fill;
    g.fillRect(0, 0, size, size);
    return { c: c, g: g };
  }
  function texture(c, colour) {
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (colour) t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function grey(v, a) { v = Math.round(v); return 'rgba(' + v + ',' + v + ',' + v + ',' + a + ')'; }

  /* Ventricular lining: a meshwork of muscular ridges, coarser in the right ventricle and towards the apex.
     box = [x0, y0, x1, y1] of the section in model units; zones = [{ poly, coarse }] in the same units. */
  function trabeculae(box, zones) {
    var N = 512, R = rng(19), bump = canvas(N, '#606060'), g = bump.g;
    function px(p) { return [(p[0] - box[0]) / (box[2] - box[0]) * N, (1 - (p[1] - box[1]) / (box[3] - box[1])) * N]; }
    zones.forEach(function (z) {
      g.save();
      g.beginPath();
      z.poly.forEach(function (p, i) { var q = px(p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
      g.closePath();
      g.clip();
      g.lineCap = 'round';
      var a = px(z.apex), b = px(z.base), ax = b[0] - a[0], ay = b[1] - a[1], len = Math.sqrt(ax * ax + ay * ay);
      ax /= len; ay /= len;
      for (var i = 0; i < z.count; i++) {
        /* Ridges run mostly base-to-apex and branch into one another. */
        var t = Math.pow(R(), 0.8), off = (R() - 0.5) * z.width * N;
        var x = a[0] + ax * len * t - ay * off, y = a[1] + ay * len * t + ax * off;
        var ang = Math.atan2(ay, ax) + (R() - 0.5) * (1.1 + 0.8 * (1 - t)), L = (0.05 + R() * 0.09) * N;
        var w = (z.coarse ? 5 : 3.2) * (0.6 + R() * 0.8) * (1.25 - 0.5 * t), fade = 1 - Math.pow(t, 3);
        var mx = x + Math.cos(ang) * L * 0.5 + (R() - 0.5) * 14, my = y + Math.sin(ang) * L * 0.5 + (R() - 0.5) * 14;
        var ex = x + Math.cos(ang) * L, ey = y + Math.sin(ang) * L;
        /* A soft-shouldered ridge: wide faint base, narrower bright crest. */
        for (var pass = 0; pass < 3; pass++) {
          g.strokeStyle = grey(150 + pass * 40, 0.4 * fade); g.lineWidth = w * (1.9 - pass * 0.6);
          g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
        }
      }
      g.restore();
    });
    return texture(bump.c);
  }

  /* Cut myocardium: pale fibrous grain running across the wall, drawn once and mapped by position. */
  function cutFace() {
    var N = 512, R = rng(3), tint = canvas(N, '#f2e4e0'), bump = canvas(N, '#808080'), i;
    for (i = 0; i < 1400; i++) {
      var x = R() * N, y = R() * N, len = 18 + R() * 50, ang = -0.7 + (R() - 0.5) * 0.5;
      var dark = R() < 0.55;
      tint.g.strokeStyle = dark ? 'rgba(120,40,46,' + (0.08 + R() * 0.12) + ')' : 'rgba(255,236,230,' + (0.1 + R() * 0.12) + ')';
      tint.g.lineWidth = 1 + R() * 2.2;
      tint.g.beginPath(); tint.g.moveTo(x, y); tint.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); tint.g.stroke();
      bump.g.strokeStyle = grey(dark ? 70 : 190, 0.25);
      bump.g.lineWidth = 1 + R() * 1.6;
      bump.g.beginPath(); bump.g.moveTo(x, y); bump.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); bump.g.stroke();
    }
    return { tint: texture(tint.c, true), bump: texture(bump.c) };
  }

  return { trabeculae: trabeculae, cutFace: cutFace, rng: rng, canvas: canvas, texture: texture, grey: grey };
})();
