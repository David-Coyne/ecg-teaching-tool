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

  /* Cut myocardium: moist fibrous grain, circumferential bundles and fine radial streaks. */
  function cutFace() {
    var N = 512, R = rng(3), tint = canvas(N, '#e7d2cc'), bump = canvas(N, '#808080'), rough = canvas(N, '#8a8a8a'), i;
    for (i = 0; i < 2200; i++) {
      var x = R() * N, y = R() * N, len = 14 + R() * 62, ang = -0.72 + (R() - 0.5) * 0.42;
      var dark = R() < 0.58;
      tint.g.strokeStyle = dark ? 'rgba(96,28,34,' + (0.1 + R() * 0.16) + ')' : 'rgba(255,228,220,' + (0.08 + R() * 0.14) + ')';
      tint.g.lineWidth = 0.8 + R() * 2.4;
      tint.g.beginPath(); tint.g.moveTo(x, y); tint.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); tint.g.stroke();
      bump.g.strokeStyle = grey(dark ? 62 : 198, 0.28);
      bump.g.lineWidth = 0.8 + R() * 1.8;
      bump.g.beginPath(); bump.g.moveTo(x, y); bump.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); bump.g.stroke();
      rough.g.strokeStyle = grey(dark ? 150 : 90, 0.18);
      rough.g.lineWidth = 1 + R() * 2;
      rough.g.beginPath(); rough.g.moveTo(x, y); rough.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); rough.g.stroke();
    }
    /* Broader fibre bundles, so the cut face is not a uniform hatch. */
    for (i = 0; i < 180; i++) {
      var bx = R() * N, by = R() * N, bang = -0.55 + (R() - 0.5) * 0.3, bl = 40 + R() * 90;
      tint.g.strokeStyle = 'rgba(140,52,56,' + (0.06 + R() * 0.08) + ')';
      tint.g.lineWidth = 4 + R() * 7;
      tint.g.beginPath(); tint.g.moveTo(bx, by); tint.g.lineTo(bx + Math.cos(bang) * bl, by + Math.sin(bang) * bl); tint.g.stroke();
    }
    return { tint: texture(tint.c, true), bump: texture(bump.c), rough: texture(rough.c), normal: normalFrom(bump.c, 1.8) };
  }

  /* Vessel wall: longitudinal elastic fibres, faint and wrapping in u. */
  function vessel(kind) {
    var N = 256, R = rng(kind === 'aorta' ? 11 : kind === 'pulm' ? 13 : kind === 'vein' ? 17 : 19);
    var tint = canvas(N, kind === 'aorta' ? '#f6ebe4' : kind === 'pulm' ? '#eef0f6' : kind === 'vein' ? '#e4e6ee' : '#f4e8e4');
    var bump = canvas(N, '#808080'), i;
    for (i = 0; i < 90; i++) {
      var x = R() * N, wob = 2 + R() * 5;
      tint.g.strokeStyle = 'rgba(90,50,46,' + (0.05 + R() * 0.08) + ')';
      tint.g.lineWidth = 0.7 + R() * 1.4;
      tint.g.beginPath();
      for (var y = 0; y <= N; y += 8) {
        var sx = x + Math.sin(y * 0.07 + i) * wob;
        if (y) tint.g.lineTo(sx, y); else tint.g.moveTo(sx, y);
      }
      tint.g.stroke();
      bump.g.strokeStyle = grey(R() < 0.5 ? 150 : 100, 0.35);
      bump.g.lineWidth = 1;
      bump.g.beginPath(); bump.g.moveTo(x, 0); bump.g.lineTo(x + 2, N); bump.g.stroke();
    }
    /* Circumferential rings, stronger on the elastic arteries. */
    var rings = kind === 'vein' ? 8 : 18;
    for (i = 0; i < rings; i++) {
      var yy = (i + 0.5) / rings * N;
      tint.g.strokeStyle = 'rgba(70,40,40,0.06)';
      tint.g.lineWidth = 1.2;
      tint.g.beginPath(); tint.g.moveTo(0, yy); tint.g.lineTo(N, yy + (R() - 0.5) * 3); tint.g.stroke();
    }
    return { tint: texture(tint.c, true), bump: texture(bump.c) };
  }

  /* Fibrous valve leaflet: pale collagen bundles fanning from the hinge. */
  function leaflet() {
    var N = 256, R = rng(23), tint = canvas(N, '#f4e6d4'), i;
    for (i = 0; i < 220; i++) {
      var x = R() * N, y = R() * N;
      tint.g.strokeStyle = R() < 0.5 ? 'rgba(180,140,110,0.18)' : 'rgba(255,250,240,0.22)';
      tint.g.lineWidth = 0.6 + R() * 1.2;
      tint.g.beginPath(); tint.g.moveTo(x, y); tint.g.lineTo(x + (R() - 0.5) * 8, y + 18 + R() * 40); tint.g.stroke();
    }
    return texture(tint.c, true);
  }

  /* Turn a height canvas into a tangent-space normal map. The height field wraps in x. */
  function normalFrom(src, strength) {
    var w = src.width, h = src.height, g = src.getContext('2d');
    var pix = g.getImageData(0, 0, w, h).data;
    var out = canvas(w, '#8080ff');
    out.c.height = h;
    var img = out.g.createImageData(w, h), s = strength || 2.4;
    function hgt(x, y) {
      x = (x + w) % w;
      y = Math.max(0, Math.min(h - 1, y));
      return pix[(y * w + x) * 4] / 255;
    }
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var dx = (hgt(x + 1, y) - hgt(x - 1, y)) * s;
        var dy = (hgt(x, y + 1) - hgt(x, y - 1)) * s;
        var len = Math.sqrt(dx * dx + dy * dy + 1);
        var i = (y * w + x) * 4;
        img.data[i] = Math.round((-dx / len * 0.5 + 0.5) * 255);
        img.data[i + 1] = Math.round((dy / len * 0.5 + 0.5) * 255);
        img.data[i + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
        img.data[i + 3] = 255;
      }
    }
    out.g.putImageData(img, 0, 0);
    return texture(out.c);
  }

  return { trabeculae: trabeculae, cutFace: cutFace, vessel: vessel, leaflet: leaflet, normalFrom: normalFrom, rng: rng, canvas: canvas, texture: texture, grey: grey };
})();
