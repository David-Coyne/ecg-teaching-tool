/* Epicardial surface of the intact heart, painted once into a colour map and a relief map.
   u runs once round the heart (0 = left border, 0.25 = anterior), v from apex to base.
   sample(u, v) returns { fat, rel } for that point: how much sulcal fat lies there and
   how far it is above (+) or below (-) the atrioventricular groove. */
HeartTex.epicardium = function (sample) {
  'use strict';
  var K = HeartKit, T = HeartTex, R = T.rng(7);
  var small = Math.min(window.innerWidth || 1024, window.innerHeight || 1024) < 520;
  var W = small ? 1024 : 2048, H = W / 2, w = W / 4, h = H / 4, px = W / 2048;
  var tint = T.canvas(W, '#6e2428'), bump = T.canvas(W, '#808080'), rough = T.canvas(W, '#6a6a6a');
  tint.c.height = bump.c.height = rough.c.height = H;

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
  var fatAt = new Float32Array(w * h), relAt = new Float32Array(w * h);
  var ti = tint.g.createImageData(w, h), bi = bump.g.createImageData(w, h), ri = rough.g.createImageData(w, h), i, j, k;
  for (j = 0; j < h; j++) {
    for (i = 0; i < w; i++) {
      var u = (i + 0.5) / w, v = 1 - (j + 0.5) / h, q = sample(u, v);
      var n = fbm(u * 28, v * 14, 28), fine = fbm(u * 120, v * 60, 120);
      /* Fat also creeps along the acute margin of the right ventricle. */
      var margin = 0.42 * Math.exp(-Math.pow((u - 0.5) / 0.06, 2)) * K.sm(0.05, -0.1, q.rel) * K.sm(0.1, 0.45, v) * K.sm(0.35, 0.7, n);
      /* A wide ramp, broken by noise, so the fat ends in lobes rather than a ruled line. */
      var fat = K.sm(0.06, 0.78, Math.max(q.fat, margin) * (0.42 + 1.25 * n));
      var atr = K.sm(-0.02, 0.08, q.rel), shade = 0.78 + 0.38 * n;
      /* Contact shade where the fat pad meets the muscle, so the groove reads as a recess. */
      var contact = 4 * fat * (1 - fat);
      shade *= 1 - 0.22 * contact;
      var r = K.lerp(118, 112, atr) * shade, g = K.lerp(38, 50, atr) * shade, b = K.lerp(40, 54, atr) * shade;
      /* Epicardial fat is cream, not poster yellow; the thin edge is stained by the muscle. */
      var fr = 214 - 18 * (1 - fat), fg = K.lerp(168, 198, fat) * (0.94 + 0.12 * fine), fb = K.lerp(122, 150, fat);
      k = (j * w + i) * 4;
      ti.data[k] = K.lerp(r, fr, fat); ti.data[k + 1] = K.lerp(g, fg, fat); ti.data[k + 2] = K.lerp(b, fb, fat); ti.data[k + 3] = 255;
      var lift = 128 + 48 * fat * (0.5 + 0.5 * fine) + 16 * (n - 0.5) - 18 * contact;
      bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = lift; bi.data[k + 3] = 255;
      /* Wet muscle is smoother; fat and the stained groove edge are more matte. */
      var rv = K.lerp(128 + 24 * fine, 168 + 18 * n, fat) + 14 * contact;
      ri.data[k] = ri.data[k + 1] = ri.data[k + 2] = rv; ri.data[k + 3] = 255;
      fatAt[j * w + i] = fat; relAt[j * w + i] = q.rel;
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
  blow(tint, ti); blow(bump, bi); blow(rough, ri);
  function at(A, x, y) {
    var ix = ((Math.floor(x / 4) % w) + w) % w, iy = K.clamp(Math.floor(y / 4), 0, h - 1);
    return A[iy * w + ix];
  }

  /* One stroke, repeated across the wrap seam when it comes near it. */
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
  /* Superficial fibres: oblique on the ventricles, sweeping down to the patient's left and winding
     into the apex as the map narrows; nearly circumferential on the atria. Fat hides them. */
  function fibres(count, draw) {
    for (i = 0; i < count; i++) {
      var x = R() * W, y = R() * H, fat = at(fatAt, x, y);
      if (fat > 0.4 + R() * 0.3) continue;
      var len = (40 + R() * 110) * px, atrial = at(relAt, x, y) > 0.04;
      var dx = atrial ? len * (R() < 0.5 ? 1 : -1) : -len * (0.5 + R() * 0.25), dy = atrial ? len * (R() - 0.5) * 0.5 : len;
      draw(x, y, dx, dy, 1 - fat);
    }
  }
  fibres(9000, function (x, y, dx, dy, a) {
    stroke(bump.g, x, y, dx, dy, 2 * px, T.grey(R() < 0.5 ? 186 : 72, (0.1 + R() * 0.12) * a), 1 + R() * 2);
    stroke(rough.g, x, y, dx, dy, 2 * px, T.grey(R() < 0.5 ? 70 : 150, (0.08 + R() * 0.1) * a), 1 + R() * 2);
  });
  fibres(3600, function (x, y, dx, dy, a) {
    var dark = R() < 0.58;
    stroke(tint.g, x, y, dx, dy, 2.5 * px, dark ? 'rgba(92,14,20,' + (0.07 + R() * 0.1) * a + ')' : 'rgba(255,196,186,' + (0.04 + R() * 0.07) * a + ')', 1.2 + R() * 3);
  });

  /* Fat lobules: small glistening globules packed over the pads. */
  for (i = 0; i < 22000; i++) {
    var lx = R() * W, ly = R() * H, f = at(fatAt, lx, ly);
    if (f < 0.22 + R() * 0.4) continue;
    var rad = (2.4 + R() * 8.5) * px;
    var lg = tint.g.createRadialGradient(lx - rad * 0.3, ly - rad * 0.3, 0, lx, ly, rad);
    lg.addColorStop(0, 'rgba(255,240,178,0.6)'); lg.addColorStop(0.7, 'rgba(236,196,116,0.25)'); lg.addColorStop(1, 'rgba(160,92,50,0.22)');
    tint.g.fillStyle = lg;
    tint.g.beginPath(); tint.g.arc(lx, ly, rad, 0, 6.3); tint.g.fill();
    var bg = bump.g.createRadialGradient(lx, ly, 0, lx, ly, rad);
    bg.addColorStop(0, T.grey(235, 0.55)); bg.addColorStop(1, T.grey(90, 0.3));
    bump.g.fillStyle = bg;
    bump.g.beginPath(); bump.g.arc(lx, ly, rad, 0, 6.3); bump.g.fill();
    var rg = rough.g.createRadialGradient(lx, ly, 0, lx, ly, rad);
    rg.addColorStop(0, T.grey(120, 0.4)); rg.addColorStop(1, T.grey(190, 0.25));
    rough.g.fillStyle = rg;
    rough.g.beginPath(); rough.g.arc(lx, ly, rad, 0, 6.3); rough.g.fill();
  }

  /* Small epicardial vessels wandering off the main trunks. */
  for (i = 0; i < 260; i++) {
    var vx = R() * W, vy = R() * H, ang = R() * 6.3, steps = 14 + Math.floor(R() * 26), vein = R() < 0.3;
    tint.g.strokeStyle = vein ? 'rgba(52,64,128,' + (0.22 + R() * 0.2) + ')' : 'rgba(168,22,30,' + (0.3 + R() * 0.3) + ')';
    tint.g.lineWidth = (0.8 + R() * 1.4) * px;
    tint.g.beginPath(); tint.g.moveTo(vx, vy);
    for (k = 0; k < steps; k++) {
      ang += (R() - 0.5) * 0.9;
      vx += Math.cos(ang) * 7 * px; vy += Math.sin(ang) * 7 * px;
      tint.g.lineTo(vx, vy);
    }
    tint.g.stroke();
  }
  return { bump: T.texture(bump.c), tint: T.texture(tint.c, true), rough: T.texture(rough.c), normal: T.normalFrom(bump.c, 2.1) };
};
