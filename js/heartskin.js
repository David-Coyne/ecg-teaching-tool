/* Epicardial surface of the intact heart, painted once into colour, relief,
   roughness and clearcoat maps. u runs once round the heart (0 = left border,
   0.25 = anterior), v from apex (0) to atrial roof (1).
   sample(u, v) returns { fat, rel, fib, atr }: how much sulcal fat lies there,
   how far it is above (+) or below (-) the atrioventricular groove, the
   superficial fibre direction in texture space, and the atrial weight. */
HeartTex.epicardium = (function () {
  'use strict';
  /* The external heart and the coronal shell sample the same surface with
     equivalent callbacks, so paint the four maps once and share them. */
  var cache = null;
  return function (sample) {
    if (cache) return cache;
  var K = HeartKit, T = HeartTex, R = T.rng(7);
  var small = Math.min(window.innerWidth || 1024, window.innerHeight || 1024) < 560;
  var W = small ? 1024 : 2048, H = W / 2, w = W / 4, h = H / 4, px = W / 2048;
  var tint = T.canvas(W, '#6d1a20', H), bump = T.canvas(W, '#808080', H);
  var rough = T.canvas(W, '#606060', H), coat = T.canvas(W, '#383838', H);

  function hash(i, j) {
    var n = Math.imul(i, 374761393) + Math.imul(j, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  /* Value noise that repeats every `period` cells in x, so the map wraps round the heart. */
  function noise(x, y, period) {
    var i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var i0 = ((i % period) + period) % period, i1 = (i0 + 1) % period;
    return K.lerp(K.lerp(hash(i0, j), hash(i1, j), fx), K.lerp(hash(i0, j + 1), hash(i1, j + 1), fx), fy);
  }
  function fbm(x, y, period) {
    return 0.5 * noise(x, y, period) + 0.3 * noise(x * 2, y * 2, period * 2) + 0.2 * noise(x * 4, y * 4, period * 4);
  }

  /* Coarse field: muscle, atrial wall and fat, with the lobulated edge of the fat pads. */
  var fatAt = new Float32Array(w * h), relAt = new Float32Array(w * h), fibAt = new Float32Array(w * h);
  var ti = tint.g.createImageData(w, h), bi = bump.g.createImageData(w, h);
  var ri = rough.g.createImageData(w, h), ci = coat.g.createImageData(w, h), i, j, k;
  for (j = 0; j < h; j++) {
    for (i = 0; i < w; i++) {
      var u = (i + 0.5) / w, v = 1 - (j + 0.5) / h, q = sample(u, v);
      var n = fbm(u * 28, v * 14, 28), fine = fbm(u * 120, v * 60, 120);
      /* A wide ramp, broken by noise, so the fat ends in lobes rather than a ruled line. */
      var fat = K.sm(0.10, 0.80, q.fat * (0.35 + 1.45 * n));
      var atr = q.atr, shade = 0.76 + 0.42 * n + 0.10 * (fine - 0.5);
      /* Grooves sit in shadow: darken the muscle a touch where the surface dips. */
      var ao = 1 - 0.26 * Math.exp(-Math.pow(q.rel / 0.035, 2));
      /* Living myocardium is burgundy-brown, not pillar-box red; atria paler. */
      var r = K.lerp(96, 116, atr) * shade * ao, g = K.lerp(20, 36, atr) * shade * ao, b = K.lerp(24, 38, atr) * shade * ao;
      /* Epicardial fat is ivory-amber; its thin edge is stained by muscle beneath. */
      var fr = 190 - 36 * (1 - fat), fg = K.lerp(118, 148, fat) * (0.92 + 0.16 * fine), fb = K.lerp(72, 96, fat);
      k = (j * w + i) * 4;
      ti.data[k] = K.lerp(r, fr, fat); ti.data[k + 1] = K.lerp(g, fg, fat); ti.data[k + 2] = K.lerp(b, fb, fat); ti.data[k + 3] = 255;
      var lift = 128 + 40 * fat * (0.55 + 0.45 * fine) + 16 * (n - 0.5) - 14 * (1 - ao) * 6;
      bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = lift; bi.data[k + 3] = 255;
      /* Fat is matte; bare epicardium is wet, with patchy serous gloss. */
      var wet = 0.72 + 0.55 * fbm(u * 46 + 9, v * 23 + 4, 46);
      var rv = K.lerp(82 * wet, 205, fat) * (0.92 + 0.16 * fine);
      ri.data[k] = ri.data[k + 1] = ri.data[k + 2] = rv; ri.data[k + 3] = 255;
      var cv = K.lerp(54, 142, fat) * (0.9 + 0.2 * fine);
      ci.data[k] = ci.data[k + 1] = ci.data[k + 2] = cv; ci.data[k + 3] = 255;
      fatAt[j * w + i] = fat; relAt[j * w + i] = q.rel; fibAt[j * w + i] = q.fib;
    }
  }
  /* Upscale the coarse field. The source is tiled sideways first so the blur at u = 0
     meets the blur at u = 1 and the wrap seam does not show. */
  function blow(cv, img) {
    var s = T.canvas(w, '#000');
    s.c.height = h;
    s.g.putImageData(img, 0, 0);
    var tile = document.createElement('canvas');
    tile.width = w * 3; tile.height = h;
    var tg = tile.getContext('2d');
    tg.drawImage(s.c, 0, 0); tg.drawImage(s.c, w, 0); tg.drawImage(s.c, w * 2, 0);
    var big = document.createElement('canvas');
    big.width = W * 3; big.height = H;
    var bg = big.getContext('2d');
    bg.imageSmoothingEnabled = true;
    bg.drawImage(tile, 0, 0, W * 3, H);
    cv.g.drawImage(big, W, 0, W, H, 0, 0, W, H);
  }
  blow(tint, ti); blow(bump, bi); blow(rough, ri); blow(coat, ci);
  function at(A, x, y) {
    var ix = ((Math.floor(x / 4) % w) + w) % w, iy = K.clamp(Math.floor(y / 4), 0, h - 1);
    return A[iy * w + ix];
  }

  /* One stroke, repeated across the wrap seam when it comes near it.
     (dx, dy) are in canvas pixels; texture v runs upward, canvas y downward. */
  function stroke(g, x, y, dx, dy, wob, style, width) {
    g.strokeStyle = style; g.lineWidth = width * px;
    for (var c = -1; c <= 1; c++) {
      if (c && (c < 0 ? x + Math.max(0, dx) < W - 40 : x + Math.min(0, dx) > 40)) continue;
      g.beginPath();
      for (var s = 0; s <= 8; s++) {
        var t = s / 8, sx = x + c * W + dx * t + wob * Math.sin(t * 6 + x), sy = y + dy * t;
        if (s) g.lineTo(sx, sy); else g.moveTo(sx, sy);
      }
      g.stroke();
    }
  }
  /* Superficial fibres follow the sampled direction: helical on the ventricles,
     winding into the apex, near-circumferential on the atria. Fat hides them. */
  function fibres(count, draw) {
    for (i = 0; i < count; i++) {
      var x = R() * W, y = R() * H, fat = at(fatAt, x, y);
      if (fat > 0.4 + R() * 0.3) continue;
      var ang = at(fibAt, x, y), len = (36 + R() * 110) * px;
      var dx = Math.cos(ang) * len, dy = -Math.sin(ang) * len * 0.5;
      draw(x, y, dx, dy, 1 - fat);
    }
  }
  fibres(13000, function (x, y, dx, dy, a) {
    stroke(bump.g, x, y, dx, dy, 2 * px, T.grey(R() < 0.5 ? 188 : 70, (0.10 + R() * 0.13) * a), 1 + R() * 2);
  });
  fibres(5600, function (x, y, dx, dy, a) {
    var dark = R() < 0.58;
    stroke(tint.g, x, y, dx, dy, 2.5 * px, dark ? 'rgba(70,10,16,' + (0.08 + R() * 0.13) * a + ')' : 'rgba(244,178,164,' + (0.035 + R() * 0.065) * a + ')', 1.2 + R() * 3);
  });
  fibres(3400, function (x, y, dx, dy, a) {
    stroke(rough.g, x, y, dx, dy, 2 * px, T.grey(R() < 0.5 ? 120 : 78, 0.10 * a), 1.4 + R() * 2);
  });

  /* Fat lobules: small glistening globules packed over the pads. */
  for (i = 0; i < 17000; i++) {
    var lx = R() * W, ly = R() * H, f = at(fatAt, lx, ly);
    if (f < 0.28 + R() * 0.45) continue;
    var rad = (3 + R() * 6.5) * px;
    var lg = tint.g.createRadialGradient(lx - rad * 0.3, ly - rad * 0.3, 0, lx, ly, rad);
    lg.addColorStop(0, 'rgba(240,218,170,0.44)'); lg.addColorStop(0.7, 'rgba(214,176,108,0.22)'); lg.addColorStop(1, 'rgba(150,88,48,0.24)');
    tint.g.fillStyle = lg;
    tint.g.beginPath(); tint.g.arc(lx, ly, rad, 0, 6.3); tint.g.fill();
    var bg = bump.g.createRadialGradient(lx, ly, 0, lx, ly, rad);
    bg.addColorStop(0, T.grey(238, 0.55)); bg.addColorStop(1, T.grey(88, 0.3));
    bump.g.fillStyle = bg;
    bump.g.beginPath(); bump.g.arc(lx, ly, rad, 0, 6.3); bump.g.fill();
  }

  /* Small epicardial vessels wandering off the main trunks. */
  for (i = 0; i < 520; i++) {
    var vx = R() * W, vy = R() * H, ang = R() * 6.3, steps = 14 + Math.floor(R() * 26), vein = R() < 0.3;
    if (at(fatAt, vx, vy) > 0.75) continue;
    tint.g.strokeStyle = vein ? 'rgba(58,70,112,' + (0.16 + R() * 0.18) + ')' : 'rgba(146,30,36,' + (0.20 + R() * 0.26) + ')';
    tint.g.lineWidth = (0.8 + R() * 1.4) * px;
    tint.g.beginPath(); tint.g.moveTo(vx, vy);
    for (k = 0; k < steps; k++) {
      ang += (R() - 0.5) * 0.9;
      vx += Math.cos(ang) * 7 * px; vy += Math.sin(ang) * 7 * px;
      tint.g.lineTo(vx, vy);
    }
    tint.g.stroke();
  }
  /* Capillary blush and micro-speckle: the last scale that stops the surface
     reading as airbrushed. Kept off the fat pads. */
  for (i = 0; i < 9000; i++) {
    var sx = R() * W, sy = R() * H;
    if (at(fatAt, sx, sy) > 0.35 + R() * 0.4) continue;
    var sr = (0.6 + R() * 1.8) * px;
    tint.g.fillStyle = R() < 0.58 ? 'rgba(64,10,18,' + (0.10 + R() * 0.20) + ')'
                                  : 'rgba(238,170,156,' + (0.06 + R() * 0.12) + ')';
    tint.g.beginPath(); tint.g.arc(sx, sy, sr, 0, 6.3); tint.g.fill();
    if (R() < 0.35) {
      rough.g.fillStyle = T.grey(52 + R() * 46, 0.35);
      rough.g.beginPath(); rough.g.arc(sx, sy, sr * 1.7, 0, 6.3); rough.g.fill();
    }
  }
    cache = { bump: T.texture(bump.c), tint: T.texture(tint.c, true), rough: T.texture(rough.c), coat: T.texture(coat.c) };
    return cache;
  };
})();
