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
  function canvas(size, fill, height) {
    var c = document.createElement('canvas');
    c.width = size;
    c.height = height || size;
    var g = c.getContext('2d');
    g.fillStyle = fill;
    g.fillRect(0, 0, size, size);
    return { c: c, g: g };
  }
  function texture(c, colour) {
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = colour ? 8 : 4;
    if (colour) t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function grey(v, a) { v = Math.round(v); return 'rgba(' + v + ',' + v + ',' + v + ',' + a + ')'; }

  /* Cut myocardium: fascicles of deep red muscle separated by pale connective
     tissue, with tiny vessels and fat flecks. Mapped by position on the cut. */
  function cutFace() {
    var N = 512, R = rng(3), tint = canvas(N, '#c98d84'), bump = canvas(N, '#808080');
    var rough = canvas(N, '#6a6a6a'), i;
    /* Broad mottling first, so the cut never reads as flat pink card. */
    for (i = 0; i < 260; i++) {
      var mx = R() * N, my = R() * N, mr = 18 + R() * 70;
      var mg = tint.g.createRadialGradient(mx, my, 0, mx, my, mr);
      var darkM = R() < 0.58;
      mg.addColorStop(0, darkM ? 'rgba(105,28,34,0.20)' : 'rgba(238,190,174,0.18)');
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      tint.g.fillStyle = mg;
      tint.g.beginPath(); tint.g.arc(mx, my, mr, 0, 6.3); tint.g.fill();
    }
    for (i = 0; i < 3200; i++) {
      var x = R() * N, y = R() * N, len = 14 + R() * 58, ang = -0.7 + (R() - 0.5) * 0.62;
      var dark = R() < 0.62;
      tint.g.strokeStyle = dark ? 'rgba(92,24,30,' + (0.10 + R() * 0.20) + ')'
        : (R() < 0.22 ? 'rgba(226,205,178,' + (0.10 + R() * 0.16) + ')'
                      : 'rgba(255,224,210,' + (0.07 + R() * 0.13) + ')');
      tint.g.lineWidth = 0.7 + R() * 2.4;
      tint.g.lineCap = 'round';
      tint.g.beginPath(); tint.g.moveTo(x, y);
      tint.g.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + (R() - 0.5) * 7,
        y + Math.sin(ang) * len * 0.5 + (R() - 0.5) * 7,
        x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      tint.g.stroke();
      bump.g.strokeStyle = grey(dark ? 62 : 198, 0.28);
      bump.g.lineWidth = 0.7 + R() * 1.8;
      bump.g.beginPath(); bump.g.moveTo(x, y); bump.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); bump.g.stroke();
      rough.g.strokeStyle = grey(72 + R() * 70, 0.20);
      rough.g.lineWidth = 1 + R() * 2;
      rough.g.beginPath(); rough.g.moveTo(x, y); rough.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); rough.g.stroke();
    }
    /* Pinpoint vessels and pale fat flecks in the cut surface. */
    for (i = 0; i < 420; i++) {
      var px = R() * N, py = R() * N, pr = 0.7 + R() * 2.4;
      tint.g.fillStyle = R() < 0.72 ? 'rgba(70,16,24,' + (0.25 + R() * 0.35) + ')'
                                    : 'rgba(238,214,164,' + (0.20 + R() * 0.30) + ')';
      tint.g.beginPath(); tint.g.arc(px, py, pr, 0, 6.3); tint.g.fill();
    }
    return { tint: texture(tint.c, true), bump: texture(bump.c), rough: texture(rough.c) };
  }

  /* Endocardium: glistening rose-brown lining with fine trabecular ridges,
     capillary blush and wet specular variation. */
  function endocardium() {
    var N = 512, R = rng(41), tint = canvas(N, '#b98a84'), bump = canvas(N, '#808080');
    var rough = canvas(N, '#585858'), i;
    for (i = 0; i < 220; i++) {
      var mx = R() * N, my = R() * N, mr = 16 + R() * 64;
      var mg = tint.g.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, R() < 0.55 ? 'rgba(116,42,48,0.20)' : 'rgba(238,196,182,0.16)');
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      tint.g.fillStyle = mg;
      tint.g.beginPath(); tint.g.arc(mx, my, mr, 0, 6.3); tint.g.fill();
    }
    for (i = 0; i < 1500; i++) {
      var x = R() * N, y = R() * N, len = 12 + R() * 46, ang = (R() - 0.5) * 1.1 + 0.35;
      var dark = R() < 0.5;
      tint.g.strokeStyle = dark ? 'rgba(110,38,44,' + (0.08 + R() * 0.14) + ')'
                                : 'rgba(255,226,214,' + (0.07 + R() * 0.12) + ')';
      tint.g.lineWidth = 0.8 + R() * 2.6;
      tint.g.lineCap = 'round';
      tint.g.beginPath(); tint.g.moveTo(x, y);
      tint.g.quadraticCurveTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5 + (R() - 0.5) * 10,
        x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      tint.g.stroke();
      bump.g.strokeStyle = grey(dark ? 70 : 190, 0.30);
      bump.g.lineWidth = 1 + R() * 2.4;
      bump.g.beginPath(); bump.g.moveTo(x, y); bump.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); bump.g.stroke();
      rough.g.strokeStyle = grey(58 + R() * 76, 0.22);
      rough.g.lineWidth = 1.4 + R() * 3;
      rough.g.beginPath(); rough.g.moveTo(x, y); rough.g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); rough.g.stroke();
    }
    var out = { tint: texture(tint.c, true), bump: texture(bump.c), rough: texture(rough.c) };
    [out.tint, out.bump, out.rough].forEach(function (t) { t.repeat.set(3, 2); });
    return out;
  }

  /* Great-vessel wall: longitudinal elastic fibres, faint circumferential
     banding and mottled adventitia; used as bump/roughness over the base tint. */
  var vesselWallCache = null;
  function vesselWall() {
    if (vesselWallCache) return vesselWallCache;
    var N = 256, R = rng(31), bump = canvas(N, '#808080'), rough = canvas(N, '#5c5c5c'), i;
    for (i = 0; i < 1100; i++) {
      var x = R() * N, y = R() * N, len = 18 + R() * 70;
      bump.g.strokeStyle = grey(R() < 0.5 ? 172 : 88, 0.10 + R() * 0.14);
      bump.g.lineWidth = 0.7 + R() * 1.7;
      bump.g.beginPath(); bump.g.moveTo(x, y);
      bump.g.quadraticCurveTo(x + (R() - 0.5) * 7, y + len * 0.5, x + (R() - 0.5) * 5, y + len);
      bump.g.stroke();
      rough.g.strokeStyle = grey(66 + R() * 72, 0.16);
      rough.g.lineWidth = 1 + R() * 2.4;
      rough.g.beginPath(); rough.g.moveTo(x, y); rough.g.lineTo(x + (R() - 0.5) * 5, y + len); rough.g.stroke();
    }
    for (i = 0; i < 90; i++) {
      var by = R() * N;
      bump.g.strokeStyle = grey(R() < 0.5 ? 150 : 104, 0.10);
      bump.g.lineWidth = 0.8 + R() * 1.6;
      bump.g.beginPath(); bump.g.moveTo(0, by);
      bump.g.bezierCurveTo(N * 0.3, by + (R() - 0.5) * 8, N * 0.7, by + (R() - 0.5) * 8, N, by);
      bump.g.stroke();
    }
    var out = { bump: texture(bump.c), rough: texture(rough.c) };
    out.bump.repeat.set(3, 1); out.rough.repeat.set(3, 1);
    vesselWallCache = out;
    return out;
  }

  return { cutFace: cutFace, endocardium: endocardium,
           vesselWall: vesselWall, rng: rng, canvas: canvas, texture: texture, grey: grey };
})();
