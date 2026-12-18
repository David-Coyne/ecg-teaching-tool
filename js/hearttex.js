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

  /* Epicardium: u runs round the heart, v from apex to base. Superficial fibres spiral obliquely
     down to the apex, where the converging grid winds them into the vortex. */
  function epicardium() {
    var N = 512, R = rng(7), bump = canvas(N, '#808080'), tint = canvas(N, '#ffffff'), i, k;
    function stroke(g, x, y, len, slope, wob, style, width) {
      g.strokeStyle = style; g.lineWidth = width;
      for (k = -1; k <= 1; k++) {
        g.beginPath();
        for (var s = 0; s <= 8; s++) {
          var t = s / 8, px = x + k * N + slope * len * t + wob * Math.sin(t * 6 + x), py = y + len * t;
          if (s) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.stroke();
      }
    }
    for (i = 0; i < 60; i++) {
      var r = 20 + R() * 60, x = R() * N, y = R() * N, v = R() < 0.5 ? 96 : 160;
      for (k = -1; k <= 1; k++) {
        var gr = bump.g.createRadialGradient(x + k * N, y, 0, x + k * N, y, r);
        gr.addColorStop(0, grey(v, 0.22)); gr.addColorStop(1, grey(v, 0));
        bump.g.fillStyle = gr;
        bump.g.fillRect(x + k * N - r, y - r, 2 * r, 2 * r);
      }
    }
    for (i = 0; i < 2600; i++) {
      var light = R() < 0.5;
      stroke(bump.g, R() * N, R() * N - 40, 30 + R() * 70, 0.32 + R() * 0.12, 1.5, grey(light ? 190 : 70, 0.16 + R() * 0.14), 0.8 + R() * 1.4);
    }
    for (i = 0; i < 900; i++) {
      stroke(tint.g, R() * N, R() * N - 40, 40 + R() * 90, 0.32 + R() * 0.12, 2, R() < 0.6 ? 'rgba(150,60,60,' + (0.05 + R() * 0.08) + ')' : 'rgba(255,225,215,' + (0.05 + R() * 0.07) + ')', 1 + R() * 2.5);
    }
    return { bump: texture(bump.c), tint: texture(tint.c, true) };
  }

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

  return { epicardium: epicardium, trabeculae: trabeculae };
})();
