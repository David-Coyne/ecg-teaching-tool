/* 3D heart for the ECG teaching tool.
   HeartExt draws the intact heart, HeartSection the coronal section; this file
   switches between them and turns the cardiac cycle into valve and flow states. */
var Heart3D = (function () {
  'use strict';
  var K = HeartKit, model = null, viewCam = null;
  /* The model is authored around the cardiac silhouette; shift it so the heart, not the arch, sits mid-view. */
  var BOX = { w: 2.48, h: 3.5, cx: 0.1, cy: 0.25, top: 2.0 }, fitDist = 6.55;

  function build(parent, meshes, nodes) {
    var root = new THREE.Group();
    parent.add(root);
    var H = { track: function (m) { meshes.push(m); return m; } };

    var ext = new THREE.Group(), sec = new THREE.Group();
    root.add(ext);
    root.add(sec);
    if (typeof HeartExt === 'object') HeartExt.build(ext, H);
    HeartSection.build(sec, H);
    if (typeof HeartFlow === 'object' && HeartFlow.buildExt) HeartFlow.buildExt(ext);

    /* Conduction system: the sinoatrial node at the SVC–right atrial junction, the AV node at the crest of the septum. */
    function node(x, y, hex) {
      var mat = new THREE.MeshStandardMaterial({ color: K.lin(hex), emissive: K.lin(hex), emissiveIntensity: 0.3, roughness: 0.4 });
      var m = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 10), mat);
      m.position.set(x, y, 0.012);
      m.scale.z = 0.5;
      sec.add(m);
      return m;
    }
    nodes.sa = node(-0.775, 0.8, 0xffaa00);
    nodes.av = node(-0.005, 0.2, 0x44aaff);

    var light = new THREE.PointLight(0xfff0e8, 0, 6, 2);
    light.position.set(0.1, 0, 1.3);
    root.add(light);

    var wrap = document.getElementById('hwrap'), labels = [];
    HeartSection.labels.forEach(function (d) {
      var o = new THREE.Object3D();
      o.position.set(d[1], d[2], 0.02);
      sec.add(o);
      var el = document.createElement('div');
      el.className = 'clab hb-lab';
      el.textContent = d[0];
      el.style.color = d[3];
      el.style.display = 'none';
      if (wrap) wrap.appendChild(el);
      labels.push({ o: o, el: el, full: d[0], brief: d[4] || d[0] });
    });

    model = {
      root: root, ext: ext, sec: sec, light: light, labels: labels, plane: 'ext', nodes: nodes,
      open: { mv: 1, tv: 1, ao: 0, pv: 0, aoGate: 1, pvGate: 1, early: 0 },
      tmp: new THREE.Vector3(), tmp2: new THREE.Vector3(), tmp3: new THREE.Vector3(), last: performance.now()
    };
    setPlane('ext');
    if (typeof HeartStruct === 'object' && HeartStruct.attach) HeartStruct.attach(model);
    fit();
    return model;
  }

  /* Size the model to the pane at the un-zoomed camera distance: limited by width in the tall
     desktop pane, by height on phones, leaving room below for the lead chip and above for the lead arrow. */
  function fit() {
    if (!model || !viewCam) return;
    var visH = 2 * Math.tan(viewCam.fov * Math.PI / 360) * fitDist, k = visH / 4.77;
    var s = Math.min(visH * viewCam.aspect * 0.92 / BOX.w, 3.05 * k / BOX.h);
    var key = s.toFixed(3) + k.toFixed(3);
    if (model.fitKey === key) return;
    model.fitKey = key;
    model.k = k;
    model.root.scale.setScalar(s);
    model.root.position.set(-BOX.cx * s, -0.2 * k - BOX.cy * s, 0);
    model.top = model.root.position.y + BOX.top * s + 0.26 * k;
  }

  function setPlane(plane) {
    if (!model) return;
    if (plane !== 'cor') plane = 'ext';
    var cut = plane === 'cor';
    model.plane = plane;
    model.ext.visible = !cut;
    model.sec.visible = cut;
    model.light.intensity = cut ? 0.25 : 0;
    var key = document.getElementById('flowKey');
    if (key) key.hidden = false;
    if (!cut) model.labels.forEach(function (L) { L.el.style.display = 'none'; });
  }

  function placeLabels() {
    var wrap = document.getElementById('hwrap'), cv = document.getElementById('hc');
    if (!wrap || !cv || !viewCam) return;
    var wr = wrap.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    var w = cr.width || 1, h = cr.height || 1, tiny = w < 230 || h < 230, brief = w < 440;
    /* Labels name what is on the cut face, so drop them once it is turned away. */
    var facing = model.sec.getWorldDirection(model.tmp).dot(model.tmp2.copy(viewCam.position).sub(model.root.getWorldPosition(model.tmp3)).normalize());
    if (facing < 0.25) tiny = true;
    model.labels.forEach(function (L) {
      var p = model.tmp.setFromMatrixPosition(L.o.matrixWorld).project(viewCam);
      var x = (p.x * 0.5 + 0.5) * w + (cr.left - wr.left);
      var y = (-p.y * 0.5 + 0.5) * h + (cr.top - wr.top);
      var show = !tiny && p.z <= 1 && x > 16 && y > 10 && x < wr.width - 16 && y < wr.height - 10;
      var text = brief ? L.brief : L.full;
      if (L.el.textContent !== text) L.el.textContent = text;
      L.el.style.display = show ? 'block' : 'none';
      if (show) { L.el.style.left = x + 'px'; L.el.style.top = y + 'px'; }
    });
  }

  /* How far each valve can close and open: stenosis limits opening, regurgitation prevents closure. */
  function valveLimits(mur) {
    var L = { mv: [0, 1], tv: [0, 1], ao: [0, 1], pv: [0, 1] };
    if (mur === 'ms') L.mv[1] = 0.26;
    if (mur === 'mr') L.mv[0] = 0.58;
    if (mur === 'as') L.ao[1] = 0.3;
    if (mur === 'hocm') L.ao[1] = 0.6;
    if (mur === 'ar') L.ao[0] = 0.5;
    if (mur === 'ps') L.pv[1] = 0.3;
    if (mur === 'pr') L.pv[0] = 0.36;
    if (mur === 'tr') L.tv[0] = 0.55;
    return L;
  }

  function update(mech) {
    if (!model || !mech) return;
    fit();
    var now = performance.now();
    /* Flow, valves and the section follow the cardiac clock passed in by the monitor.
       Pause sends a zero step, so leaflets and particles stay where the beat stopped. */
    var dt = mech.flowDt == null ? K.clamp(now - model.last, 0, 50) : K.clamp(mech.flowDt, 0, 80);
    if (mech.paused) dt = 0;
    model.last = now;

    /* AV valves follow ventricular filling; semilunar valves open only while the ventricles eject.
       Without a pressure gradient (VF, PEA, asystole) the leaflets drift half open. */
    var o = model.open;
    var av = K.clamp(mech.avOpen == null ? 1 : mech.avOpen, 0, 1);
    var ej = K.clamp(mech.eject || 0, 0, 1);
    /* The leaflets fly open with early rapid filling, drift half shut in diastasis and
       are flicked open again by the atrial kick. */
    if (av < 0.2) model.shut = true;
    else if (av > 0.5 && model.shut) { model.shut = false; model.early = 1; }
    model.early = (model.early || 0) * Math.exp(-dt / 190);
    o.early = model.early;
    av = av * (0.52 + 0.48 * Math.max(model.early, K.clamp((mech.kick || 0) * 1.5, 0, 1)));
    if (mech.pea) { av = 0.3; ej = 0.06; o.early = 0; }
    if (mech.vfib) { av = 0.32 + 0.05 * Math.sin((mech.simMs || 0) * 0.021); ej = 0.1; o.early = 0; }
    if (mech.cpr) { av = Math.min(av, 1 - mech.cpr); ej = Math.max(ej, mech.cpr * 0.8); }
    var lim = valveLimits(mech.mur);
    function follow(cur, target) {
      /* Leaflets snap shut faster than they open, matching S1 and S2. */
      var tau = target < cur ? 14 : 36;
      return K.lerp(cur, target, 1 - Math.exp(-dt / tau));
    }
    o.mv = follow(o.mv, K.lerp(lim.mv[0], lim.mv[1], av));
    o.tv = follow(o.tv, K.lerp(lim.tv[0], lim.tv[1], av));
    o.ao = follow(o.ao, K.lerp(lim.ao[0], lim.ao[1], ej));
    o.pv = follow(o.pv, K.lerp(lim.pv[0], lim.pv[1], ej));
    o.aoGate = mech.mur === 'as' ? 0.4 : mech.mur === 'hocm' ? 0.75 : 1;
    o.pvGate = mech.mur === 'ps' ? 0.4 : 1;

    /* The scene's activation lights would stain the great vessels red; the tissue's own glow is enough. */
    if (model.nodes.gl1) model.nodes.gl1.intensity = 0;
    if (model.nodes.gl2) model.nodes.gl2.intensity = 0;

    if (model.plane === 'cor') {
      HeartSection.update(mech, o, dt);
      model.root.updateMatrixWorld(true);
      placeLabels();
    } else if (typeof HeartExt === 'object') {
      HeartExt.update(mech);
      if (typeof HeartFlow === 'object' && HeartFlow.update) HeartFlow.update(mech, o, dt);
    }
  }

  return {
    build: build,
    update: update,
    setPlane: setPlane,
    setCutaway: function (on) { setPlane(on ? 'cor' : 'ext'); },
    plane: function () { return model ? model.plane : 'ext'; },
    isCutaway: function () { return !!model && model.plane === 'cor'; },
    setCamera: function (cam) { viewCam = cam; },
    setFitDistance: function (z) { fitDist = z; },
    top: function () { return model && model.top ? model.top : 1.5; },
    viewScale: function () { return model && model.k ? model.k : 1; }
  };
})();
