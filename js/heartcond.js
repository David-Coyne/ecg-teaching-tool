/* The conduction system in 3D, on the chamber walls of the coronal section:
   SA node spread across the atria, AV node, bundle of His, left bundle fan over
   the LV septal surface, right bundle cord to the moderator band, and the
   Purkinje network. A pulse runs along it with every beat. */
HeartSection.conduction = function (g, S, H) {
  'use strict';
  var K = HeartKit, X = S.X, PI = Math.PI;
  var SA = [-0.60, 0.80, 0.02], AV = [-0.08, 0.30, 0.04], CREST = [0.06, 0.06, 0.02];

  function wall(L, s, th, amt) {
    var p = X.loftPoint(L, s, th);
    var rings = L.rings, bi = 0, bd = Infinity;
    for (var i = 0; i < rings.length; i++) {
      var d = Math.abs(rings[i].s - s);
      if (d < bd) { bd = d; bi = i; }
    }
    var C = rings[bi].C;
    var dx = C.x - p.x, dy = C.y - p.y, dz = C.z - p.z;
    var l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    amt = amt == null ? 0.008 : amt;
    return [p.x + dx / l * amt, p.y + dy / l * amt, p.z + dz / l * amt];
  }

  var PATHS = [];
  function addPath(id, kind, pts, r, from) {
    PATHS.push({ id: id, kind: kind, pts: pts, r: r, from: from || null });
  }
  /* Atrial spread from the SA node. */
  addPath('sa1', 'atrial', [SA, wall(S.cav.ra, 0.88, 2.9), wall(S.cav.ra, 0.6, 2.9), wall(S.cav.ra, 0.35, 2.95), wall(S.cav.ra, 0.18, 3.0)], 0.006);
  addPath('sa2', 'atrial', [SA, wall(S.cav.ra, 0.85, 0.6), wall(S.cav.ra, 0.6, 0.3), wall(S.cav.ra, 0.38, 0.2)], 0.006);
  addPath('bachmann', 'atrial', [SA, [-0.35, 0.88, -0.08], [-0.05, 0.86, -0.16], wall(S.cav.la, 0.88, 1.6), wall(S.cav.la, 0.65, 1.3), wall(S.cav.la, 0.42, 1.1)], 0.006);
  addPath('internodal', 'atrial', [SA, [-0.52, 0.62, 0.06], [-0.38, 0.45, 0.05], [-0.20, 0.34, 0.04], AV], 0.007);
  /* His bundle to the septal crest. */
  addPath('his', 'vent', [AV, [0.00, 0.24, 0.03], [0.04, 0.14, 0.02], CREST], 0.012);
  /* Left bundle fan over the LV septal surface. */
  var k;
  for (k = 0; k < 5; k++) {
    var th = PI + (k - 2) * 0.45;
    addPath('lbb' + k, 'lbb', [CREST, wall(S.cav.lv, 0.80, th), wall(S.cav.lv, 0.58, th), wall(S.cav.lv, 0.34, th), wall(S.cav.lv, 0.14, th)], 0.008, 'his');
  }
  /* Right bundle cord down the RV septum, across the moderator band. */
  addPath('rbb', 'rbb', [CREST, wall(S.cav.rv, 0.10, 0.3), wall(S.cav.rv, 0.28, 0.15), wall(S.cav.rv, 0.46, 0.0), [-0.25, -0.56, 0.24], [-0.50, -0.50, 0.29]], 0.009, 'his');
  addPath('rbbB1', 'rbb', [[-0.50, -0.50, 0.29], wall(S.cav.rv, 0.30, 3.6), wall(S.cav.rv, 0.16, 3.9)], 0.006, 'rbb');
  addPath('rbbB2', 'rbb', [[-0.50, -0.50, 0.29], wall(S.cav.rv, 0.38, 4.3), wall(S.cav.rv, 0.22, 4.5)], 0.006, 'rbb');
  addPath('rbbB3', 'rbb', [[-0.50, -0.50, 0.29], wall(S.cav.rv, 0.44, 3.0), wall(S.cav.rv, 0.30, 2.8)], 0.006, 'rbb');
  /* Purkinje network: fine paths continuing onto the free walls. */
  for (k = 0; k < 6; k++) {
    th = PI + (k - 2.5) * 0.55;
    addPath('plv' + k, 'lbb', [wall(S.cav.lv, 0.30, th), wall(S.cav.lv, 0.55, th + 0.7), wall(S.cav.lv, 0.80, th + 1.1)], 0.004, 'lbb2');
  }
  for (k = 0; k < 4; k++) {
    th = 2.6 + k * 0.55;
    addPath('prv' + k, 'rbb', [wall(S.cav.rv, 0.35, th), wall(S.cav.rv, 0.22, th + 0.3), wall(S.cav.rv, 0.10, th + 0.5)], 0.004, 'rbb');
  }

  var dim = K.lin(0x6e683a), hot = K.lin(0xfff9a8), dead = K.lin(0x3a2226), late = K.lin(0xff9a3c), c = new THREE.Color();
  var byId = {}, longestV = 0, longestA = 0;
  PATHS.forEach(function (p) {
    var curve = new THREE.CatmullRomCurve3(p.pts.map(K.v3));
    p.len = curve.getLength();
    p.start = p.from ? byId[p.from].start + byId[p.from].len : 0;
    byId[p.id] = p;
    if (p.kind === 'atrial') longestA = Math.max(longestA, p.start + p.len);
    else longestV = Math.max(longestV, p.start + p.len);
  });
  PATHS.forEach(function (p) {
    p.rings = Math.max(8, p.pts.length * 7);
    p.segs = 6;
    var r = p.r;
    var geo = X.tubeGeo(p.pts, p.rings, p.segs, function () { return r; });
    var colAttr = new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('color', colAttr);
    var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    mesh.frustumCulled = false;
    g.add(mesh);
    X.soft(mesh, { normals: false });
    p.mesh = mesh;
    p.glow = new Float32Array(p.rings + 1);
    p.longest = p.kind === 'atrial' ? longestA : longestV;
  });

  /* m.cond = { prog: 0..1 through the QRS (or -1), lb, rb: bundle branch block,
     retro: impulse arises in the ventricles, chaos: fibrillation, show }
     m.aPhase = 0..1 across the P wave (or -1): the atrial wavefront position. */
  return function (m, dt) {
    var cd = m.cond || { prog: -1 }, show = cd.show !== false;
    var decay = Math.exp(-dt / 170), t = (m.simMs || 0) * 0.001;
    var aSweep = (m.aPhase == null || m.aPhase < 0) ? -1 : m.aPhase * 1.25;
    PATHS.forEach(function (p) {
      p.mesh.visible = show;
      if (!show) {
        /* Let the last pulse fade while hidden, so switching the paths back
           on does not resurrect a stale glow. */
        var mg = 0;
        for (var gi = 0; gi < p.glow.length; gi++) { p.glow[gi] *= decay; if (p.glow[gi] > mg) mg = p.glow[gi]; }
        p.maxGlow = mg;
        p.lastBlocked = null;
        return;
      }
      var blocked = (p.kind === 'lbb' && cd.lb) || (p.kind === 'rbb' && cd.rb);
      /* Nothing travelling and the last pulse has faded: leave the colours alone
         rather than re-uploading the buffer every frame of diastole. */
      var active = cd.chaos || (p.kind === 'atrial'
        ? ((m.quiverA || 0) > 0.3 || aSweep >= 0)
        : cd.prog >= 0);
      if (!active && (p.maxGlow || 0) < 0.004 && p.lastBlocked === blocked) return;
      p.lastBlocked = blocked;
      var col = p.mesh.geometry.attributes.color, base = blocked ? dead : dim;
      var hotC = blocked ? late : hot, maxGlow = 0;
      for (var i = 0; i <= p.rings; i++) {
        var u = (p.start + p.len * i / p.rings) / p.longest, pulse = 0;
        if (cd.chaos) {
          pulse = 0.5 * Math.max(0, Math.sin(t * 31 + u * 40 + i) * Math.sin(t * 17 + i * 1.7));
        } else if (p.kind === 'atrial') {
          if ((m.quiverA || 0) > 0.3) pulse = 0.4 * Math.max(0, Math.sin(t * 23 + u * 30 + i * 1.3) * Math.sin(t * 13 + i));
          else if (aSweep >= 0) {
            var ha = u - aSweep;
            pulse = Math.exp(-ha * ha / 0.03) * K.clamp((m.a || 0) * 2, 0, 1);
          }
        } else if (cd.prog >= 0 && blocked) {
          /* A blocked bundle does not leave its ventricle dark forever: the impulse
             creeps across cell to cell from the other side, late and slow — the
             reason the QRS is wide and that ventricle contracts late. Amber and
             broad, arriving well behind the healthy side's bright sweep. */
          var hb = u - (cd.prog * 1.15 - 0.5);
          pulse = 0.8 * Math.exp(-hb * hb / 0.08);
        } else if (cd.prog >= 0) {
          var head = (cd.retro ? 1 - u : u) - cd.prog * 1.3;
          pulse = Math.exp(-head * head / 0.02);
        }
        p.glow[i] = Math.max(p.glow[i] * decay, pulse);
        if (p.glow[i] > maxGlow) maxGlow = p.glow[i];
        c.copy(base).lerp(hotC, p.glow[i] * (0.35 + 0.65 * p.glow[i]));
        for (var j = 0; j < p.segs; j++) col.setXYZ(i * p.segs + j, c.r, c.g, c.b);
      }
      p.maxGlow = maxGlow;
      col.needsUpdate = true;
    });
  };
};
