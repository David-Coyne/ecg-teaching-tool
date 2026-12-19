/* Ventricular conduction system drawn on the cut face of the coronal section:
   bundle of His, left and right bundle branches and their Purkinje continuation
   up the free walls. A pulse runs along it with every QRS. */
HeartSection.conduction = function (g, S) {
  'use strict';
  var K = HeartKit, Z = 0.006;
  var PATHS = [
    { id: 'his', from: null, pts: [[-0.005, 0.2], [0.012, 0.06], [0.035, -0.08]] },
    /* Left bundle: down the left side of the septum, round the apex, up the free wall. */
    { id: 'lbb', from: 'his', pts: [[0.035, -0.08], [0.1, -0.2], [0.25, -0.55], [0.43, -0.9], [0.6, -1.15], [0.76, -1.13], [0.875, -0.78], [0.935, -0.3], [0.9, -0.02]] },
    /* Right bundle: down the right side of the septum, then along the inferior and free walls. */
    { id: 'rbb', from: 'his', pts: [[0.035, -0.08], [-0.02, -0.16], [0.13, -0.55], [0.29, -0.89], [0.27, -1.02], [0.0, -1.125], [-0.43, -0.895], [-0.79, -0.515], [-0.915, -0.1], [-0.9, 0.04]] }
  ];
  var dim = K.lin(0x8a8446), hot = K.lin(0xfff9a8), dead = K.lin(0x3a2226), c = new THREE.Color();
  var byId = {}, longest = 0;

  PATHS.forEach(function (p) {
    var curve = new THREE.CatmullRomCurve3(p.pts.map(function (q) { return new THREE.Vector3(q[0], q[1], Z); }));
    var segs = p.pts.length * 8, rad = 6;
    var geo = new THREE.TubeGeometry(curve, segs, p.id === 'his' ? 0.02 : 0.013, rad, false);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    var mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
    mesh.userData.rest = new Float32Array(geo.attributes.position.array);
    g.add(mesh);
    S.warped.push(mesh);
    p.start = p.from ? byId[p.from].start + byId[p.from].len : 0;
    p.len = curve.getLength();
    p.mesh = mesh; p.segs = segs; p.rad = rad;
    p.glow = new Float32Array(segs + 1);
    byId[p.id] = p;
    longest = Math.max(longest, p.start + p.len);
  });

  /* m.cond = { prog: 0..1 through the QRS (or -1), lb, rb: bundle branch block,
     retro: impulse arises in the ventricles, chaos: fibrillation, show } */
  return function (m, dt) {
    var cd = m.cond || { prog: -1 }, show = cd.show !== false;
    var decay = Math.exp(-dt / 170), t = (m.simMs || 0) * 0.001;
    PATHS.forEach(function (p) {
      p.mesh.visible = show;
      if (!show) return;
      var blocked = (p.id === 'lbb' && cd.lb) || (p.id === 'rbb' && cd.rb);
      var col = p.mesh.geometry.attributes.color, base = blocked ? dead : dim;
      for (var i = 0; i <= p.segs; i++) {
        var u = (p.start + p.len * i / p.segs) / longest, pulse = 0;
        if (cd.chaos) pulse = 0.5 * Math.max(0, Math.sin(t * 31 + u * 40 + i) * Math.sin(t * 17 + i * 1.7));
        else if (cd.prog >= 0 && !blocked) {
          var head = (cd.retro ? 1 - u : u) - cd.prog * 1.3;
          pulse = Math.exp(-head * head / 0.02);
        }
        p.glow[i] = Math.max(p.glow[i] * decay, pulse);
        c.copy(base).lerp(hot, p.glow[i]);
        for (var j = 0; j <= p.rad; j++) col.setXYZ(i * (p.rad + 1) + j, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
    });
  };
};
