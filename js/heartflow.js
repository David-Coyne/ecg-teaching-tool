/* Cycle-timed blood flow for the coronal heart.
   Particles follow the right-heart and left-heart pathways, wait at shut valves,
   and stay inside the chamber corridors. Regurgitant and stenotic jets use a
   faster, turbulent stream. A Doppler overlay colours those jets by velocity. */
var HeartFlow = (function () {
  'use strict';

  var DEOXY = [0.18, 0.42, 0.98];
  var OXY = [1.0, 0.16, 0.2];
  var Z = -0.08;

  /* Rest-space corridors. valve is the path fraction where the leaflet plane sits.
     vessel paths stay on the great vessels instead of being pulled into a chamber. */
  var PATHS = [
    { id: 'svc', side: 'r', kind: 'venous', vessel: true, rad: 0.05, z: -0.06, pts: [[-0.65, 1.92], [-0.65, 1.25], [-0.64, 0.78], [-0.62, 0.46]] },
    { id: 'ivc', side: 'r', kind: 'venous', vessel: true, rad: 0.06, z: -0.28, pts: [[-0.98, -1.46], [-0.97, -0.82], [-0.9, -0.28], [-0.78, 0.16], [-0.66, 0.36]] },
    { id: 'tv', side: 'r', kind: 'av', valve: 'tv', gate: 0.42, rad: 0.07, pts: [[-0.62, 0.4], [-0.6, 0.12], [-0.52, -0.28], [-0.38, -0.7]] },
    { id: 'rvOut', side: 'r', kind: 'vent', rad: 0.075, pts: [[-0.4, -0.68], [-0.28, -0.28], [-0.16, 0.16], [-0.13, 0.52]] },
    { id: 'pv', side: 'r', kind: 'art', vessel: true, valve: 'pv', gate: 0.18, rad: 0.05, z: -0.05, pts: [[-0.13, 0.5], [-0.12, 0.72], [-0.02, 0.98], [0.22, 1.12], [0.7, 1.24], [1.05, 1.3]] },
    { id: 'pvIn', side: 'l', kind: 'venous', vessel: true, rad: 0.045, z: -0.16, pts: [[1.28, 0.62], [1.02, 0.54], [0.78, 0.46], [0.66, 0.4]] },
    { id: 'pvIn2', side: 'l', kind: 'venous', vessel: true, rad: 0.045, z: -0.16, pts: [[1.28, 0.32], [1.02, 0.36], [0.78, 0.4], [0.66, 0.4]] },
    { id: 'pvL', side: 'l', kind: 'venous', vessel: true, rad: 0.04, z: -0.28, pts: [[-1.08, 0.82], [-0.4, 0.64], [0.42, 0.54], [0.62, 0.42]] },
    { id: 'pvL2', side: 'l', kind: 'venous', vessel: true, rad: 0.04, z: -0.28, pts: [[-1.08, 0.5], [-0.4, 0.44], [0.42, 0.4], [0.62, 0.38]] },
    { id: 'mv', side: 'l', kind: 'av', valve: 'mv', gate: 0.4, rad: 0.07, pts: [[0.66, 0.4], [0.64, 0.12], [0.66, -0.32], [0.62, -0.78]] },
    { id: 'lvOut', side: 'l', kind: 'vent', rad: 0.075, pts: [[0.58, -0.74], [0.42, -0.36], [0.26, 0.04], [0.18, 0.4]] },
    { id: 'ao', side: 'l', kind: 'art', vessel: true, valve: 'ao', gate: 0.16, rad: 0.05, z: -0.08, pts: [[0.17, 0.46], [0.16, 0.66], [0.04, 0.96], [-0.16, 1.22], [-0.12, 1.5], [0.16, 1.6], [0.42, 1.42], [0.48, 0.7]] }
  ];

  /* External view: flow rides the visible great vessels. Particles draw on top of the opaque tubes. */
  var EXT = [
    { id: 'svc', side: 'r', kind: 'venous', vessel: true, rad: 0.055, pts: [[-0.7, 1.96, -0.08], [-0.72, 1.5, -0.08], [-0.72, 1.0, -0.1], [-0.7, 0.52, -0.12]] },
    { id: 'ivc', side: 'r', kind: 'venous', vessel: true, rad: 0.06, pts: [[-0.98, -1.46, -0.46], [-0.97, -1.0, -0.46], [-0.9, -0.5, -0.44], [-0.76, 0.08, -0.38]] },
    { id: 'pv', side: 'r', kind: 'art', vessel: true, valve: 'pv', rad: 0.055, pts: [[-0.12, 0.2, 0.16], [-0.06, 0.5, 0.26], [0.02, 0.78, 0.26], [0.16, 1.02, 0.16], [0.32, 1.16, 0.02], [0.7, 1.24, -0.12], [1.12, 1.3, -0.2]] },
    { id: 'ao', side: 'l', kind: 'art', vessel: true, valve: 'ao', rad: 0.055, pts: [[0.16, 0.42, 0.02], [0.1, 0.78, -0.02], [-0.02, 1.12, -0.08], [-0.16, 1.42, -0.16], [0.08, 1.58, -0.28], [0.34, 1.46, -0.42], [0.46, 1.05, -0.52], [0.46, 0.42, -0.56]] },
    { id: 'pvIn', side: 'l', kind: 'venous', vessel: true, rad: 0.04, pts: [[1.3, 0.68, -0.42], [1.02, 0.62, -0.38], [0.76, 0.56, -0.34]] },
    { id: 'pvIn2', side: 'l', kind: 'venous', vessel: true, rad: 0.04, pts: [[1.3, 0.3, -0.44], [1.02, 0.32, -0.4], [0.76, 0.34, -0.38]] },
    { id: 'pvL', side: 'l', kind: 'venous', vessel: true, rad: 0.04, pts: [[-1.08, 0.82, -0.48], [-0.68, 0.72, -0.48], [-0.32, 0.62, -0.46]] },
    { id: 'pvL2', side: 'l', kind: 'venous', vessel: true, rad: 0.04, pts: [[-1.08, 0.5, -0.5], [-0.68, 0.46, -0.5], [-0.32, 0.42, -0.48]] }
  ];

  var CAVITY = {
    lv: [0.56, -0.42, 0.34, 0.72],
    rv: [-0.47, -0.3, 0.42, 0.62],
    la: [0.65, 0.4, 0.24, 0.27],
    ra: [-0.63, 0.42, 0.29, 0.3]
  };

  var JETS = [
    { id: 'mr', mur: 'mr', side: 'l', when: 'sys', rad: 0.11, swirl: 1.25, chamber: 'la', pts: [[0.58, -0.12], [0.62, 0.06], [0.68, 0.24], [0.72, 0.42], [0.6, 0.54]] },
    { id: 'tr', mur: 'tr', side: 'r', when: 'sys', rad: 0.085, swirl: 1.05, chamber: 'ra', pts: [[-0.5, -0.06], [-0.55, 0.1], [-0.62, 0.3], [-0.68, 0.5]] },
    { id: 'ar', mur: 'ar', side: 'l', when: 'dia', rad: 0.085, swirl: 1.0, chamber: 'lv', pts: [[0.16, 0.7], [0.18, 0.46], [0.24, 0.16], [0.36, -0.18], [0.5, -0.5]] },
    { id: 'pr', mur: 'pr', side: 'r', when: 'dia', rad: 0.065, swirl: 0.8, chamber: 'rv', pts: [[-0.13, 0.62], [-0.14, 0.36], [-0.18, 0.02], [-0.28, -0.32]] },
    { id: 'as', mur: 'as', side: 'l', when: 'sys', rad: 0.07, swirl: 1.3, pts: [[0.18, 0.36], [0.17, 0.52], [0.1, 0.74], [-0.02, 0.98], [-0.12, 1.16]] },
    { id: 'ms', mur: 'ms', side: 'l', when: 'dia', rad: 0.06, swirl: 1.1, chamber: 'lv', pts: [[0.64, 0.3], [0.62, 0.12], [0.6, -0.1], [0.58, -0.36], [0.64, -0.58]] },
    { id: 'hocm', mur: 'hocm', side: 'l', when: 'sys', rad: 0.055, swirl: 1.25, pts: [[0.38, -0.08], [0.28, 0.12], [0.18, 0.32], [0.16, 0.52], [0.08, 0.72]] },
    { id: 'ps', mur: 'ps', side: 'r', when: 'sys', rad: 0.05, swirl: 1.05, pts: [[-0.13, 0.4], [-0.13, 0.6], [-0.06, 0.84], [0.06, 1.04]] },
    { id: 'vsd', mur: 'vsd', side: 'l', when: 'sys', rad: 0.05, swirl: 1.1, chamber: 'rv', pts: [[0.34, -0.28], [0.18, -0.3], [0.02, -0.32], [-0.16, -0.38]] },
    { id: 'pda', mur: 'pda', side: 'l', when: 'cont', rad: 0.045, swirl: 0.8, pts: [[0.42, 1.38], [0.46, 1.28], [0.7, 1.24], [0.98, 1.28]] }
  ];

  var CAV = {
    lv: [0.56, -0.42, 0.3, 0.64],
    rv: [-0.46, -0.28, 0.36, 0.54],
    la: [0.65, 0.4, 0.22, 0.24],
    ra: [-0.63, 0.42, 0.26, 0.26]
  };

  var S = null;
  var X = null;
  var doppler = false;
  var clock = { last: null, held: false };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function budget() {
    var phone = false;
    try {
      phone = !!(window.matchMedia && window.matchMedia('(orientation:landscape) and (max-height:500px) and (max-width:960px)').matches);
    } catch (e) {}
    var mem = navigator.deviceMemory || 4;
    var cores = navigator.hardwareConcurrency || 4;
    if (phone || mem <= 2 || cores <= 2) return 140;
    if (mem <= 4 || cores <= 4) return 260;
    return 420;
  }

  function pathLen(pts) {
    var len = [0], i;
    for (i = 1; i < pts.length; i++) {
      var dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
      len.push(len[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    return len;
  }

  function sample(path, u, out) {
    var pts = path.pts, len = path.len, total = len[len.length - 1] || 1;
    var d = clamp(u, 0, 1) * total, i = 1;
    while (i < len.length - 1 && len[i] < d) i++;
    var span = len[i] - len[i - 1] || 1;
    var t = (d - len[i - 1]) / span;
    var ax = pts[i - 1][0], ay = pts[i - 1][1], bx = pts[i][0], by = pts[i][1];
    var az = pts[i - 1][2] == null ? (path.z == null ? Z : path.z) : pts[i - 1][2];
    var bz = pts[i][2] == null ? (path.z == null ? Z : path.z) : pts[i][2];
    out.x = lerp(ax, bx, t);
    out.y = lerp(ay, by, t);
    out.z = lerp(az, bz, t);
    out.tx = (bx - ax) / span;
    out.ty = (by - ay) / span;
    return out;
  }

  function inCavity(x, y) {
    var id, c, ex, ey;
    for (id in CAVITY) {
      c = CAVITY[id];
      ex = (x - c[0]) / c[2];
      ey = (y - c[1]) / c[3];
      if (ex * ex + ey * ey < 1.2) return true;
    }
    return false;
  }

  function jetOn(jet, m, open) {
    var mur = m.mur;
    var hcm = m.struct === 'hcm';
    if (jet.mur === 'mr' && (mur === 'mr' || hcm)) return (m.eject || 0) > 0.04 || m.phase === 'eject' || m.phase === 'ivc';
    if (jet.mur === 'hocm' && (mur === 'hocm' || hcm)) return (m.eject || 0) > 0.05;
    if (jet.mur !== mur) return false;
    if (jet.when === 'cont') return (m.stall || 0) < 0.5;
    if (jet.when === 'sys') return (m.eject || 0) > 0.04 || (m.phase === 'ivc' && (jet.mur === 'mr' || jet.mur === 'tr' || jet.mur === 'vsd'));
    if (jet.mur === 'ms') return (open.mv || 0) > 0.05 && m.phase !== 'eject' && m.phase !== 'ivc';
    return (m.eject || 0) < 0.35 && m.phase !== 'eject';
  }

  function pathSpeed(path, m, open) {
    var hr = clamp((m.bpm || 70) / 70, 0.4, 2.2);
    var pre = m.preload == null ? 0.5 : m.preload;
    var sv = (m.sv == null ? 70 : m.sv) / 70;
    var stall = m.stall || 0;
    var s = 0;
    if (stall > 0.5) return 0.02;
    if (path.kind === 'venous') {
      /* Caval and pulmonary venous return is continuous, faster while the atria relax in
         ventricular systole, and briefly reversed by atrial contraction. */
      var kick = m.kick || 0;
      if (kick > 0.28) return -0.22 * kick * hr;
      var atrialRelax = (m.phase === 'eject' || m.phase === 'ivc' || m.phase === 'ivr') ? 0.72 : 0.3;
      s = (0.26 + 0.42 * pre) * (0.5 + atrialRelax + 0.28 * (open.early || 0));
    } else if (path.kind === 'av') {
      var opened = open[path.valve] || 0;
      var kick = m.kick || 0;
      s = opened * (0.28 + 1.05 * (open.early || 0) + 1.15 * kick) * (0.55 + 0.7 * pre);
      if (m.phase === 'ivc' || m.phase === 'eject' || m.phase === 'ivr') s *= 0.04;
    } else if (path.kind === 'vent') {
      s = m.phase === 'eject' ? 0.85 * (m.eject || 0) * sv : 0.05;
    } else if (path.kind === 'art') {
      var gate = path.valve === 'ao' ? (open.aoGate == null ? 1 : open.aoGate) : (open.pvGate == null ? 1 : open.pvGate);
      var vo = open[path.valve] || 0;
      s = (m.eject || 0) * sv * gate * (0.45 + 1.05 * vo);
      if (m.mur === 'as' && path.valve === 'ao') s *= 1.45;
      if ((m.mur === 'hocm' || m.struct === 'hcm') && path.valve === 'ao') s *= 1.25;
    }
    return s * hr;
  }

  function jetSpeed(jet, m, open) {
    var hr = clamp((m.bpm || 70) / 70, 0.4, 2.2);
    if (!jetOn(jet, m, open)) return 0;
    if (jet.when === 'cont') return 1.05 * hr;
    if (jet.when === 'sys') return (1.35 + 1.05 * (m.eject || 0)) * hr;
    if (jet.mur === 'ms') return (0.95 + 0.7 * (open.early || 0) + 0.55 * (m.kick || 0)) * hr;
    return (1.05 + 0.45 * (1 - (m.eject || 0))) * hr;
  }

  function mosaic(speed, phase, out) {
    var k = Math.abs(Math.sin(speed * 14 + phase * 3.1));
    if (k > 0.62) { out[0] = 1; out[1] = 0.92; out[2] = 0.15; }
    else if (k > 0.38) { out[0] = 0.25; out[1] = 0.95; out[2] = 0.35; }
    else if (k > 0.18) { out[0] = 0.15; out[1] = 0.85; out[2] = 1; }
    else { out[0] = 0.95; out[1] = 0.35; out[2] = 0.85; }
  }

  function dopplerColour(speed, dirY, turbulent, phase, out) {
    var nyquist = 0.72;
    var v = speed * (dirY >= 0 ? 1 : -1);
    var alias = Math.abs(v) > nyquist || turbulent;
    if (!alias) {
      if (v >= 0) { out[0] = 0.98; out[1] = 0.22 + 0.45 * clamp(v / nyquist, 0, 1); out[2] = 0.08; }
      else { out[0] = 0.1; out[1] = 0.42; out[2] = 0.98; }
      return;
    }
    mosaic(speed, phase, out);
  }

  function spawn(p, path, jet) {
    p.path = path;
    p.jet = jet || null;
    p.pool = null;
    p.u = Math.random() * 0.06;
    p.lat = (Math.random() - 0.5) * (jet ? path.rad * 0.35 : path.rad);
    p.phase = Math.random() * Math.PI * 2;
  }

  function spawnPool(p, id) {
    var c = CAV[id];
    p.pool = id;
    p.jet = null;
    p.path = null;
    p.u = Math.random();
    p.lat = (Math.random() - 0.5) * c[2] * 0.7;
    p.phase = Math.random() * Math.PI * 2;
    p.speed = 0.08;
    p.cx = c[0];
    p.cy = c[1];
  }

  function sprite() {
    if (typeof document === 'undefined') return null;
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function fillParts(n, paths, withPools) {
    var parts = [], pools = ['ra', 'rv', 'la', 'lv'];
    var poolN = withPools ? Math.floor(n * 0.16) : 0;
    var i, p;
    for (i = 0; i < n; i++) {
      p = {};
      if (i < poolN) spawnPool(p, pools[i % 4]);
      else {
        spawn(p, paths[(i - poolN) % paths.length], null);
        p.u = Math.random();
        p.keep = !!(p.path && (p.path.id === 'svc' || p.path.id === 'ivc'));
      }
      parts.push(p);
    }
    return parts;
  }

  function build(group) {
    var n = budget();
    PATHS.forEach(function (p) { p.len = pathLen(p.pts); });
    JETS.forEach(function (p) { p.len = pathLen(p.pts); });

    var parts = fillParts(n, PATHS, true);

    var map = sprite();
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(n * 3);
    var col = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var mat = new THREE.PointsMaterial({
      size: 0.078, map: map, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, sizeAttenuation: true, alphaTest: 0.08
    });
    var points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    group.add(points);

    var jetGeo = new THREE.BufferGeometry();
    var jPos = new Float32Array(n * 3);
    var jCol = new Float32Array(n * 3);
    jetGeo.setAttribute('position', new THREE.BufferAttribute(jPos, 3));
    jetGeo.setAttribute('color', new THREE.BufferAttribute(jCol, 3));
    var jetPoints = new THREE.Points(jetGeo, new THREE.PointsMaterial({
      size: 0.16, map: map, vertexColors: true, transparent: true, opacity: 1,
      depthWrite: false, depthTest: false, sizeAttenuation: true, alphaTest: 0.04
    }));
    jetPoints.frustumCulled = false;
    jetPoints.renderOrder = 5;
    group.add(jetPoints);

    var vPos = new Float32Array(n * 3);
    var vCol = new Float32Array(n * 3);
    var vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
    vGeo.setAttribute('color', new THREE.BufferAttribute(vCol, 3));
    var vesselPoints = new THREE.Points(vGeo, new THREE.PointsMaterial({
      size: 0.11, map: map, vertexColors: true, transparent: true, opacity: 1,
      depthWrite: false, depthTest: false, sizeAttenuation: true, alphaTest: 0.05
    }));
    vesselPoints.frustumCulled = false;
    vesselPoints.renderOrder = 5;
    group.add(vesselPoints);

    var trailN = n * 3;
    var tGeo = new THREE.BufferGeometry();
    var tPos = new Float32Array(trailN * 3);
    var tCol = new Float32Array(trailN * 3);
    tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
    tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
    var trails = new THREE.Points(tGeo, new THREE.PointsMaterial({
      size: 0.055, map: map, vertexColors: true, transparent: true, opacity: 0.55,
      depthWrite: false, sizeAttenuation: true, alphaTest: 0.05
    }));
    trails.frustumCulled = false;
    trails.renderOrder = 4;
    group.add(trails);

    S = { group: group, parts: parts, points: points, jetPoints: jetPoints, vesselPoints: vesselPoints, trails: trails, pos: pos, col: col, jPos: jPos, jCol: jCol, vPos: vPos, vCol: vCol, tPos: tPos, tCol: tCol, n: n };
    return S;
  }

  function assignJets(m, open) {
    if (!S) return;
    var active = [];
    JETS.forEach(function (j) { if (jetOn(j, m, open)) active.push(j); });
    var want = active.length ? Math.min(Math.floor(S.n * 0.5), 48 + active.length * 28) : 0;
    var i, p, given = 0;
    for (i = 0; i < S.parts.length; i++) {
      p = S.parts[i];
      if (p.jet && active.indexOf(p.jet) < 0) {
        if (p.pool || i < Math.floor(S.n * 0.16)) spawnPool(p, ['ra', 'rv', 'la', 'lv'][i % 4]);
        else {
          spawn(p, PATHS[i % PATHS.length], null);
          p.u = Math.random();
          p.keep = !!(p.path && (p.path.id === 'svc' || p.path.id === 'ivc'));
        }
      }
    }
    if (!want) return;
    for (i = 0; i < S.parts.length && given < want; i++) {
      p = S.parts[i];
      if (p.jet) { given++; continue; }
      if (p.keep) continue;
      spawn(p, active[given % active.length], active[given % active.length]);
      p.u = Math.random();
      p.keep = false;
      given++;
    }
  }

  function contain(x, y, id) {
    var c = CAV[id];
    if (!c) return [x, y];
    var ex = (x - c[0]) / c[2], ey = (y - c[1]) / c[3];
    var d = Math.sqrt(ex * ex + ey * ey);
    if (d <= 1) return [x, y];
    return [c[0] + (x - c[0]) / d, c[1] + (y - c[1]) / d];
  }

  function stepParticle(p, m, open, dt, t) {
    if (p.pool) {
      p.phase += dt * 1.4;
      p.speed = (m.stall || 0) > 0.5 ? 0.01 : 0.12 + 0.08 * Math.abs(Math.sin(t * 3));
      return;
    }
    var path = p.path;
    var speed = p.jet ? jetSpeed(p.jet, m, open) : pathSpeed(path, m, open);
    p.speed = speed;
    var du = speed * dt * (p.jet ? 0.72 : 0.62);
    var next = p.u + du;
    if (!p.jet && path.valve && path.gate != null) {
      var opened = open[path.valve] || 0;
      if (p.u < path.gate && next >= path.gate && opened < 0.18) next = path.gate - 0.012;
    }
    if (next >= 1) {
      spawn(p, path, p.jet);
      next = p.u;
    } else if (next < 0) {
      next = 0;
    }
    p.u = next;
    p.speed = speed;
    if (p.jet) {
      p.phase += dt * (10 + speed * 8);
      var spread = path.rad * (0.25 + 0.9 * p.u) * p.jet.swirl;
      p.lat = Math.sin(p.phase) * spread;
    } else {
      if (dt > 0) p.lat += Math.sin(t * 1.7 + p.phase) * 0.0006 * (dt * 60);
      var lim = path.rad * (path.kind === 'vent' || path.kind === 'av' ? 1.05 : 0.8);
      if (p.lat > lim) p.lat = lim;
      if (p.lat < -lim) p.lat = -lim;
    }
  }

  function smpZ(p) {
    if (!p.path) return Z;
    if (writeParticle.z != null) return writeParticle.z;
    return p.path.z == null ? Z : p.path.z;
  }

  function place(x, y, hold) {
    /* Vessel blood outside the chambers stays on the vessel. Chamber warp was
       dragging the IVC stream into the right ventricle. */
    if (hold && !inCavity(x, y)) return [x, y];
    if (window.HeartSection && HeartSection.warp) {
      HeartSection.warp(x, y);
      return [HeartSection.P.x, HeartSection.P.y];
    }
    return [x, y];
  }

  function colourOf(p, dirY, out) {
    var rgb = (p.jet ? p.jet.side : (p.pool === 'ra' || p.pool === 'rv' ? 'r' : (p.pool ? 'l' : p.path.side))) === 'r' ? DEOXY : OXY;
    if (p.path && p.path.vessel && !p.jet) rgb = rgb === DEOXY ? [0.55, 0.78, 1] : [1, 0.42, 0.38];
    out[0] = rgb[0]; out[1] = rgb[1]; out[2] = rgb[2];
    if (p.jet) {
      mosaic(p.speed, p.phase, out);
    } else if (doppler && p.speed > 0.28) {
      dopplerColour(p.speed * 0.5, dirY, false, p.phase, out);
    }
  }

  function writeParticle(i, p, t) {
    var x, y, dirY = 0, col = writeParticle.c || (writeParticle.c = [0, 0, 0]);
    if (p.pool) {
      var c = CAV[p.pool];
      x = c[0] + Math.cos(p.phase + p.u * 6) * c[2] * 0.45 + p.lat * 0.15;
      y = c[1] + Math.sin(p.phase * 0.8 + p.u * 4) * c[3] * 0.42;
      var held = contain(x, y, p.pool);
      x = held[0]; y = held[1];
      dirY = Math.cos(p.phase);
    } else {
      var smp = sample(p.path, p.u, writeParticle.s || (writeParticle.s = {}));
      x = smp.x + (-smp.ty) * p.lat;
      y = smp.y + smp.tx * p.lat;
      dirY = smp.ty;
      writeParticle.z = smp.z;
      if (p.jet && p.jet.chamber && p.u > 0.45) {
        var box = contain(x, y, p.jet.chamber);
        x = box[0]; y = box[1];
      }
    }
    var hold = !!(p.path && p.path.vessel);
    var w = place(x, y, hold);
    var z = p.pool ? Z : (smpZ(p, w));
    colourOf(p, dirY, col);
    var i3 = i * 3;
    if (p.jet) {
      S.jPos[i3] = w[0]; S.jPos[i3 + 1] = w[1]; S.jPos[i3 + 2] = 0.02;
      S.jCol[i3] = col[0]; S.jCol[i3 + 1] = col[1]; S.jCol[i3 + 2] = col[2];
      S.pos[i3] = 0; S.pos[i3 + 1] = 30; S.pos[i3 + 2] = -4;
      S.col[i3] = 0; S.col[i3 + 1] = 0; S.col[i3 + 2] = 0;
      S.vPos[i3] = 0; S.vPos[i3 + 1] = 30; S.vPos[i3 + 2] = -4;
    } else {
      S.pos[i3] = w[0]; S.pos[i3 + 1] = w[1]; S.pos[i3 + 2] = z;
      S.col[i3] = col[0]; S.col[i3 + 1] = col[1]; S.col[i3 + 2] = col[2];
      S.jPos[i3] = 0; S.jPos[i3 + 1] = 30; S.jPos[i3 + 2] = -4;
      S.jCol[i3] = 0; S.jCol[i3 + 1] = 0; S.jCol[i3 + 2] = 0;
      if (p.path && p.path.vessel) {
        S.vPos[i3] = w[0]; S.vPos[i3 + 1] = w[1]; S.vPos[i3 + 2] = z;
        S.vCol[i3] = Math.min(1, col[0] + 0.12); S.vCol[i3 + 1] = Math.min(1, col[1] + 0.12); S.vCol[i3 + 2] = Math.min(1, col[2] + 0.08);
      } else {
        S.vPos[i3] = 0; S.vPos[i3 + 1] = 30; S.vPos[i3 + 2] = -4;
      }
    }

    var k;
    for (k = 0; k < 3; k++) {
      var bx = w[0], by = w[1];
      if (!p.pool) {
        var back = Math.max(0, p.u - (0.035 + 0.02 * k) * (0.45 + p.speed));
        var prev = sample(p.path, back, writeParticle.p || (writeParticle.p = {}));
        var px = prev.x + (-prev.ty) * p.lat * (1 - k * 0.15);
        var py = prev.y + prev.tx * p.lat * (1 - k * 0.15);
        var pw = place(px, py, !!(p.path && p.path.vessel));
        bx = pw[0]; by = pw[1];
      } else {
        bx = w[0] - Math.cos(p.phase) * 0.02 * (k + 1);
        by = w[1] - Math.sin(p.phase) * 0.02 * (k + 1);
      }
      var t3 = (i * 3 + k) * 3;
      var fade = (p.speed < 0.04 ? 0.12 : 0.7) * (1 - k * 0.28);
      S.tPos[t3] = bx; S.tPos[t3 + 1] = by; S.tPos[t3 + 2] = p.pool ? Z : smpZ(p);
      S.tCol[t3] = col[0] * fade; S.tCol[t3 + 1] = col[1] * fade; S.tCol[t3 + 2] = col[2] * fade;
    }
  }

  /* Advance only with the cardiac clock. A pause holds the last sample, and the
     first frame after resume contributes no catch-up, so particles do not jump. */
  function clockDt(simMs, paused) {
    var t = simMs || 0;
    if (paused) {
      clock.last = t;
      clock.held = true;
      return 0;
    }
    if (clock.last == null || clock.held) {
      clock.last = t;
      clock.held = false;
      return 0;
    }
    var dt = t - clock.last;
    clock.last = t;
    if (dt < 0) return 0;
    /* Match the monitor catch-up after a hidden tab, and never spend more than that. */
    return clamp(dt, 0, 80);
  }

  function resetClock() {
    clock.last = null;
    clock.held = false;
  }

  function update(m, open, dtMs) {
    if (!S) return;
    var dt = clamp(dtMs == null ? 16 : dtMs, 0, 80) / 1000;
    var t = (m.simMs || 0) * 0.001;
    assignJets(m, open);
    var i;
    for (i = 0; i < S.parts.length; i++) {
      stepParticle(S.parts[i], m, open, dt, t);
      writeParticle(i, S.parts[i], t);
    }
    S.points.geometry.attributes.position.needsUpdate = true;
    S.points.geometry.attributes.color.needsUpdate = true;
    S.jetPoints.geometry.attributes.position.needsUpdate = true;
    S.jetPoints.geometry.attributes.color.needsUpdate = true;
    S.vesselPoints.geometry.attributes.position.needsUpdate = true;
    S.vesselPoints.geometry.attributes.color.needsUpdate = true;
    S.trails.geometry.attributes.position.needsUpdate = true;
    S.trails.geometry.attributes.color.needsUpdate = true;
    var show = !(m.stall > 0.85 && !m.cpr);
    S.points.visible = show;
    S.jetPoints.visible = show;
    S.vesselPoints.visible = show;
    S.trails.visible = show;
    if (X) stepExternal(m, open, dt, t, show);
  }

  function buildExt(group) {
    EXT.forEach(function (p) { p.len = pathLen(p.pts); });
    var n = Math.max(64, Math.round(budget() * 0.42));
    var parts = fillParts(n, EXT, false);
    var map = sprite();
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(n * 3);
    var col = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.09, map: map, vertexColors: true, transparent: true, opacity: 1,
      depthWrite: false, depthTest: false, sizeAttenuation: true, alphaTest: 0.08
    }));
    points.frustumCulled = false;
    points.renderOrder = 6;
    group.add(points);
    X = { parts: parts, points: points, pos: pos, col: col, n: n };
    return X;
  }

  function stepExternal(m, open, dt, t, show) {
    var i, p, smp, col = stepExternal.c || (stepExternal.c = [0, 0, 0]);
    for (i = 0; i < X.parts.length; i++) {
      p = X.parts[i];
      stepParticle(p, m, open, dt, t);
      smp = sample(p.path, p.u, stepExternal.s || (stepExternal.s = {}));
      X.pos[i * 3] = smp.x + (-smp.ty) * p.lat;
      X.pos[i * 3 + 1] = smp.y + smp.tx * p.lat;
      X.pos[i * 3 + 2] = smp.z;
      colourOf(p, smp.ty, col);
      X.col[i * 3] = col[0]; X.col[i * 3 + 1] = col[1]; X.col[i * 3 + 2] = col[2];
    }
    X.points.geometry.attributes.position.needsUpdate = true;
    X.points.geometry.attributes.color.needsUpdate = true;
    X.points.visible = show;
  }

  function setDoppler(on) { doppler = !!on; }
  function isDoppler() { return doppler; }
  function fingerprint() {
    if (!S) return 0;
    var sum = 0, i;
    for (i = 0; i < S.pos.length; i++) sum += S.pos[i] + S.jPos[i] + S.col[i] + S.jCol[i] + S.tPos[i];
    for (i = 0; i < S.parts.length; i++) sum += S.parts[i].u + S.parts[i].lat + S.parts[i].phase;
    return sum;
  }

  function stats() {
    if (!S) return null;
    var jets = 0, i;
    for (i = 0; i < S.parts.length; i++) if (S.parts[i].jet) jets++;
    var sample = null;
    for (i = 0; i < S.parts.length; i++) {
      if (!S.parts[i].jet) continue;
      sample = { u: S.parts[i].u, x: S.jPos[i * 3], y: S.jPos[i * 3 + 1], z: S.jPos[i * 3 + 2], r: S.jCol[i * 3], g: S.jCol[i * 3 + 1], b: S.jCol[i * 3 + 2], id: S.parts[i].jet.id };
      break;
    }
    var vessels = {};
    for (i = 0; i < S.parts.length; i++) {
      if (!S.parts[i].path || S.parts[i].jet) continue;
      var id = S.parts[i].path.id;
      if (!vessels[id]) vessels[id] = { n: 0, yMin: 99, yMax: -99, uMin: 1, uMax: 0, speed: 0 };
      vessels[id].n++;
      vessels[id].yMin = Math.min(vessels[id].yMin, S.pos[i * 3 + 1]);
      vessels[id].yMax = Math.max(vessels[id].yMax, S.pos[i * 3 + 1]);
      vessels[id].uMin = Math.min(vessels[id].uMin, S.parts[i].u);
      vessels[id].uMax = Math.max(vessels[id].uMax, S.parts[i].u);
      vessels[id].speed += S.parts[i].speed;
      vessels[id].xMin = Math.min(vessels[id].xMin == null ? 99 : vessels[id].xMin, S.pos[i * 3]);
    }
    Object.keys(vessels).forEach(function (id) { vessels[id].speed /= vessels[id].n; });
    return {
      n: S.n, jets: jets, doppler: doppler, sample: sample, vessels: vessels,
      visible: !!(S.jetPoints && S.jetPoints.visible),
      parent: !!(S.jetPoints && S.jetPoints.parent),
      size: S.jetPoints ? S.jetPoints.material.size : 0,
      count: S.jetPoints ? S.jetPoints.geometry.attributes.position.count : 0,
      mark: fingerprint()
    };
  }

  return {
    build: build,
    buildExt: buildExt,
    update: update,
    setDoppler: setDoppler,
    doppler: isDoppler,
    budget: budget,
    clockDt: clockDt,
    resetClock: resetClock,
    paths: PATHS,
    jets: JETS,
    pathSpeed: pathSpeed,
    jetOn: jetOn,
    jetSpeed: jetSpeed,
    stats: stats
  };
})();
