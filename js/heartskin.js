/* Epicardial surface of the intact heart, painted once into colour, relief,
   roughness and clearcoat maps. u runs once round the heart (0 = left border,
   0.25 = anterior), v from apex (0) to atrial roof (1).
   sample(u, v) returns { fat, rel, fib, atr }: how much sulcal fat lies there,
   how far it is above (+) or below (-) the atrioventricular groove, the
   superficial fibre direction in texture space, and the atrial weight. */
HeartTex.epicardium = function (sample) {
  'use strict';
  var K = HeartKit, T = HeartTex, R = T.rng(7);
  var small = Math.min(window.innerWidth || 1024, window.innerHeight || 1024) < 520;
  var W = small ? 1024 : 2048, H = W / 2, w = W / 4, h = H / 4, px = W / 2048;
  var tint = T.canvas(W, '#7c1d23'), bump = T.canvas(W, '#808080');
  var rough = T.canvas(W, '#606060'), coat = T.canvas(W, '#383838');
  tint.c.height = bump.c.height = rough.c.height = coat.c.height = H;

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
      var atr = q.atr, shade = 0.82 + 0.36 * n;
      /* Grooves sit in shadow: darken the muscle a touch where the surface dips. */
      var ao = 1 - 0.22 * Math.exp(-Math.pow(q.rel / 0.035, 2));
      var r = K.lerp(106, 124, atr) * shade * ao, g = K.lerp(21, 40, atr) * shade * ao, b = K.lerp(25, 43, atr) * shade * ao;
      /* Deeper fat is pale yellow; its thin edge is stained by the muscle beneath. */
      var fr = 214 - 30 * (1 - fat), fg = K.lerp(132, 168, fat) * (0.92 + 0.16 * fine), fb = K.lerp(74, 92, fat);
      k = (j * w + i) * 4;
      ti.data[k] = K.lerp(r, fr, fat); ti.data[k + 1] = K.lerp(g, fg, fat); ti.data[k + 2] = K.lerp(b, fb, fat); ti.data[k + 3] = 255;
      var lift = 128 + 40 * fat * (0.55 + 0.45 * fine) + 16 * (n - 0.5) - 14 * (1 - ao) * 6;
      bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = lift; bi.data[k + 3] = 255;
      /* Fat is matte and barely clearcoated; bare epicardium is wet and glossy. */
      var rv = K.lerp(94, 218, fat) * (0.92 + 0.16 * fine);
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
  fibres(10000, function (x, y, dx, dy, a) {
    stroke(bump.g, x, y, dx, dy, 2 * px, T.grey(R() < 0.5 ? 188 : 70, (0.10 + R() * 0.13) * a), 1 + R() * 2);
  });
  fibres(4200, function (x, y, dx, dy, a) {
    var dark = R() < 0.58;
    stroke(tint.g, x, y, dx, dy, 2.5 * px, dark ? 'rgba(88,12,18,' + (0.07 + R() * 0.11) * a + ')' : 'rgba(255,198,188,' + (0.04 + R() * 0.07) * a + ')', 1.2 + R() * 3);
  });
  fibres(2600, function (x, y, dx, dy, a) {
    stroke(rough.g, x, y, dx, dy, 2 * px, T.grey(R() < 0.5 ? 120 : 78, 0.10 * a), 1.4 + R() * 2);
  });

  /* Fat lobules: small glistening globules packed over the pads. */
  for (i = 0; i < 17000; i++) {
    var lx = R() * W, ly = R() * H, f = at(fatAt, lx, ly);
    if (f < 0.28 + R() * 0.45) continue;
    var rad = (3 + R() * 6.5) * px;
    var lg = tint.g.createRadialGradient(lx - rad * 0.3, ly - rad * 0.3, 0, lx, ly, rad);
    lg.addColorStop(0, 'rgba(255,242,182,0.6)'); lg.addColorStop(0.7, 'rgba(238,198,118,0.25)'); lg.addColorStop(1, 'rgba(162,94,50,0.22)');
    tint.g.fillStyle = lg;
    tint.g.beginPath(); tint.g.arc(lx, ly, rad, 0, 6.3); tint.g.fill();
    var bg = bump.g.createRadialGradient(lx, ly, 0, lx, ly, rad);
    bg.addColorStop(0, T.grey(238, 0.55)); bg.addColorStop(1, T.grey(88, 0.3));
    bump.g.fillStyle = bg;
    bump.g.beginPath(); bump.g.arc(lx, ly, rad, 0, 6.3); bump.g.fill();
  }

  /* Small epicardial vessels wandering off the main trunks. */
  for (i = 0; i < 280; i++) {
    var vx = R() * W, vy = R() * H, ang = R() * 6.3, steps = 14 + Math.floor(R() * 26), vein = R() < 0.3;
    if (at(fatAt, vx, vy) > 0.75) continue;
    tint.g.strokeStyle = vein ? 'rgba(52,64,128,' + (0.20 + R() * 0.2) + ')' : 'rgba(170,24,32,' + (0.28 + R() * 0.3) + ')';
    tint.g.lineWidth = (0.8 + R() * 1.4) * px;
    tint.g.beginPath(); tint.g.moveTo(vx, vy);
    for (k = 0; k < steps; k++) {
      ang += (R() - 0.5) * 0.9;
      vx += Math.cos(ang) * 7 * px; vy += Math.sin(ang) * 7 * px;
      tint.g.lineTo(vx, vy);
    }
    tint.g.stroke();
  }
  return { bump: T.texture(bump.c), tint: T.texture(tint.c, true), rough: T.texture(rough.c), coat: T.texture(coat.c) };
};
