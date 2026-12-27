/* 3D heart for the ECG teaching tool.
   HeartExt draws the intact heart, HeartSection the coronal section; this file
   switches between them and turns the cardiac cycle into valve and flow states. */
var Heart3D = (function () {
  'use strict';
  var K = HeartKit, model = null, viewCam = null;
  /* Anatomy labels on the coronal cut face; the settings toggle flips this.
     Off hides the label chips and their leader lines but leaves the heart,
     conduction markers and lead arrow untouched. */
  var labelsOn = true;
  /* The model is authored around the cardiac silhouette; shift it so the heart, not the arch, sits mid-view. */
  var BOX = { w: 2.48, h: 3.5, cx: 0.1, cy: 0.25, top: 2.0 }, fitDist = 6.55;

  function build(parent, meshes, nodes, initialPlane) {
    var root = new THREE.Group();
    parent.add(root);
    var H = { track: function (m) { meshes.push(m); return m; } };

    var ext = new THREE.Group(), sec = new THREE.Group();
    root.add(ext);
    root.add(sec);
    if (typeof HeartExt === 'object') HeartExt.build(ext, H);
    HeartSection.build(sec, H);

    /* Conduction system: the sinoatrial node at the SVC–right atrial junction, the AV node at the crest of the septum.
       They sit on the chamber walls and deform with the section. */
    function node(x, y, z, hex) {
      var mat = new THREE.MeshStandardMaterial({ color: K.lin(hex), emissive: K.lin(hex), emissiveIntensity: 0.3, roughness: 0.4 });
      var m = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), mat);
      m.position.set(x, y, z);
      var X = HeartSection.state().X;
      m.userData.rest = new THREE.Vector3(x, y, z);
      m.userData.w = HeartExt.pointWeights(x, y, z, X.axisT(x, y, z));
      sec.add(m);
      return m;
    }
    nodes.sa = node(-0.60, 0.80, 0.04, 0xffaa00);
    nodes.av = node(-0.08, 0.30, 0.05, 0x44aaff);

    var light = new THREE.PointLight(0xfff0e8, 0, 6, 2);
    light.position.set(0.1, 0, 1.3);
    root.add(light);

    var wrap = document.getElementById('hwrap'), labels = [];
    HeartSection.labels.forEach(function (d) {
      var o = new THREE.Object3D();
      o.position.set(d[1], d[2], d[5] == null ? 0.02 : d[5]);
      sec.add(o);
      var el = document.createElement('div');
      el.className = 'clab hb-lab';
      el.textContent = d[0];
      el.style.color = d[3];
      el.style.display = 'none';
      if (wrap) wrap.appendChild(el);
      labels.push({
        o: o, el: el, code: d[0], full: d[4] || d[0],
        name: (d[4] || d[0]).split(' — ')[0],
        side: d[6] || 0, dy: d[7] || 0, prio: d[8] || 3,
        x: 0, y: 0, mw: 0, mh: 0, placed: false
      });
    });
    /* Leader lines for labels the de-overlap pass has pushed away from their anchor. */
    var leader = null;
    if (wrap) {
      leader = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      leader.setAttribute('class', 'hb-leaders');
      labels.forEach(function (L) {
        var ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        ln.setAttribute('stroke', L.el.style.color || '#dde');
        ln.setAttribute('stroke-opacity', '0.55');
        ln.setAttribute('stroke-width', '1');
        ln.style.display = 'none';
        var dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('r', '2.2');
        dot.setAttribute('fill', L.el.style.color || '#dde');
        dot.style.display = 'none';
        leader.appendChild(ln);
        leader.appendChild(dot);
        L.ln = ln;
        L.dot = dot;
      });
      wrap.appendChild(leader);
    }

    model = {
      root: root, ext: ext, sec: sec, light: light, labels: labels, leader: leader, plane: 'ext', nodes: nodes,
      open: { mv: 1, tv: 1, ao: 0, pv: 0, aoGate: 1, pvGate: 1, early: 0 },
      shut: false, early: 1, labelItems: [], labelSorted: [],
      tmp: new THREE.Vector3(), tmp2: new THREE.Vector3(), tmp3: new THREE.Vector3(), last: performance.now()
    };
    /* A saved Coronal view starts there, without replaying the dissection. */
    setPlane(initialPlane || 'ext');
    fit();
    return model;
  }

  /* Size the model to the pane at the un-zoomed camera distance: limited by width in the tall
     desktop pane, by height on phones, leaving room below for the lead chip and above for the lead arrow.
     Wide, short panes (phone landscape) get a taller fill and a higher centre, since the arrow and
     chip reserves matter less there and the heart otherwise floats small in dead space. */
  function fit() {
    if (!model || !viewCam) return;
    var visH = 2 * Math.tan(viewCam.fov * Math.PI / 360) * fitDist, k = visH / 4.77;
    var wide = K.clamp((viewCam.aspect - 0.85) / 0.55, 0, 1);
    var fracH = K.lerp(0.639, 0.75, wide);
    var s = Math.min(visH * viewCam.aspect * K.lerp(0.92, 0.97, wide) / BOX.w, fracH * visH / BOX.h);
    if (model.fitS != null && Math.abs(model.fitS - s) < 0.0005 &&
        Math.abs(model.fitK - k) < 0.0005 && Math.abs(model.fitWide - wide) < 0.005) return;
    model.fitS = s; model.fitK = k; model.fitWide = wide;
    model.k = k;
    model.root.scale.setScalar(s);
    model.root.position.set(-BOX.cx * s, K.lerp(-0.2, 0.05, wide) * k - BOX.cy * s, 0);
    model.top = model.root.position.y + BOX.top * s + 0.26 * k;
  }

  /* Moving between views: a clip plane sweeps along the section normal, opening the
     intact heart onto the coronal cut while the section fades in. The envelopes match,
     so the heart appears to be dissected in place. */
  var clipPlane = new THREE.Plane(), localPlane = new THREE.Plane();
  function collectMats(group) {
    var seen = [], out = [];
    group.traverse(function (o) {
      if (o.material && seen.indexOf(o.material) === -1) { seen.push(o.material); out.push(o.material); }
    });
    return out;
  }
  function updateClipPlane() {
    var PL = HeartSection.plane();
    if (!PL) return;
    localPlane.normal.copy(PL.n).negate();
    localPlane.constant = PL.n.dot(PL.p0) + (model.clipOffset || 0);
    clipPlane.copy(localPlane).applyMatrix4(model.root.matrixWorld);
  }
  function hideLabels() {
    model.labels.forEach(function (L) {
      L.el.style.display = 'none'; L._disp = 'none';
      if (L.ln) { L.ln.style.display = 'none'; L._lnDisp = 'none'; }
      if (L.dot) { L.dot.style.display = 'none'; L._dotDisp = 'none'; }
      L.placed = false;
      L.rescuedAt = null;
    });
  }
  function setDisp(el, val, owner, prop) {
    if (owner[prop] !== val) { owner[prop] = val; el.style.display = val; }
  }
  function setLabels(on) {
    labelsOn = !!on;
    if (!labelsOn && model) hideLabels();
  }
  function startTransition(toCor) {
    if (!model.extMats) { model.extMats = collectMats(model.ext); model.secMats = collectMats(model.sec); }
    var fromOff = model.clipOffset == null ? (toCor ? 2.2 : 0) : model.clipOffset;
    var fromOp = model.secOpacity == null ? (toCor ? 0 : 1) : model.secOpacity;
    model.trans = { toCor: toCor, t: 0, dur: 480, fromOff: fromOff, toOff: toCor ? 0 : 2.2, fromOp: fromOp, toOp: toCor ? 1 : 0 };
    model.ext.visible = true;
    model.sec.visible = true;
    model.extMats.forEach(function (m) { m.clippingPlanes = [clipPlane]; m.clipShadows = true; m.needsUpdate = true; });
    model.secMats.forEach(function (m) { m.transparent = true; m.opacity = fromOp; });
    var key = document.getElementById('flowKey');
    if (key) key.hidden = true;
    hideLabels();
  }
  function finishTransition() {
    var toCor = model.trans.toCor;
    model.trans = null;
    model.extMats.forEach(function (m) { m.clippingPlanes = []; m.needsUpdate = true; });
    model.secMats.forEach(function (m) { m.transparent = false; m.opacity = 1; });
    model.ext.visible = !toCor;
    model.sec.visible = toCor;
    model.light.intensity = toCor ? 0.25 : 0;
    var key = document.getElementById('flowKey');
    if (key) key.hidden = !toCor;
    if (!toCor) hideLabels();
  }
  function advanceTransition(dt) {
    var tr = model.trans;
    tr.t += dt / tr.dur;
    var e = K.sm(0, 1, K.clamp(tr.t, 0, 1));
    model.clipOffset = K.lerp(tr.fromOff, tr.toOff, e);
    model.secOpacity = K.lerp(tr.fromOp, tr.toOp, e);
    model.secMats.forEach(function (m) { m.opacity = model.secOpacity; });
    model.light.intensity = 0.25 * model.secOpacity;
    model.root.updateMatrixWorld(true);
    updateClipPlane();
    if (tr.t >= 1) finishTransition();
  }

  function setPlane(plane) {
    if (!model) return;
    if (plane !== 'cor') plane = 'ext';
    var cut = plane === 'cor';
    var first = !model.ready;
    model.ready = true;
    if (model.plane === plane && !model.trans && !first) return;
    model.plane = plane;
    if (first) {
      model.ext.visible = !cut;
      model.sec.visible = cut;
      model.light.intensity = cut ? 0.25 : 0;
      var key = document.getElementById('flowKey');
      if (key) key.hidden = !cut;
      if (!cut) hideLabels();
      return;
    }
    startTransition(cut);
  }

  /* Label placement: project each anchor, prefer a spot beside it on the label's
     own side, then relax overlaps away with a few separation passes. Labels that
     still collide lose to higher-priority ones; displaced labels get a leader line.
     Text shortens with the pane: full sentence → name → code. */
  var labelRectCache = null;
  var RESCUE_RADII = [52, 78, 110, 150, 200, 260];
  function placeLabels() {
    var wrap = document.getElementById('hwrap'), cv = document.getElementById('hc');
    if (!wrap || !cv || !viewCam) return;
    /* Pane and obstacle rects change rarely; measuring them forces layout, so
       cache briefly instead of paying for it every frame. */
    var nowMs = performance.now();
    if (!labelRectCache || nowMs - labelRectCache.t > 250) {
      var wr0 = wrap.getBoundingClientRect(), cr0 = cv.getBoundingClientRect();
      /* Fixed UI the labels must not cover: the flow legend and the lead chip. */
      var obs0 = [];
      ['flowKey', 'viewLead', 'haemoRead'].forEach(function (id) {
        var e = document.getElementById(id);
        if (!e || e.hidden) return;
        var r = e.getBoundingClientRect();
        if (r.width > 0) obs0.push({ x0: r.left - wr0.left - 3, y0: r.top - wr0.top - 3, x1: r.right - wr0.left + 3, y1: r.bottom - wr0.top + 3 });
      });
      labelRectCache = { t: nowMs, wr: wr0, cr: cr0, obs: obs0 };
    }
    var wr = labelRectCache.wr, cr = labelRectCache.cr, obs = labelRectCache.obs;
    var w = cr.width || 1, h = cr.height || 1, ox = cr.left - wr.left, oy = cr.top - wr.top;
    /* Labels name what is on the cut face, so drop them once it is turned away. */
    var facing = model.sec.getWorldDirection(model.tmp).dot(model.tmp2.copy(viewCam.position).sub(model.root.getWorldPosition(model.tmp3)).normalize());
    var tier = (w >= 560 && h >= 300) ? 2 : ((w >= 300 && h >= 200) ? 1 : 0);
    if (facing < 0.25 || w < 200 || h < 110) { hideLabels(); return; }
    if (model.leader && (model.leaderW !== wr.width || model.leaderH !== wr.height)) {
      model.leaderW = wr.width; model.leaderH = wr.height;
      model.leader.setAttribute('width', wr.width);
      model.leader.setAttribute('height', wr.height);
      model.leader.setAttribute('viewBox', '0 0 ' + wr.width + ' ' + wr.height);
    }
    var maxW = tier === 2 ? 190 : (tier === 1 ? 124 : 64);
    var items = model.labelItems;
    items.length = 0;
    model.labels.forEach(function (L) {
      var p = model.tmp.setFromMatrixPosition(L.o.matrixWorld).project(viewCam);
      var ax = (p.x * 0.5 + 0.5) * w + ox;
      var ay = (-p.y * 0.5 + 0.5) * h + oy;
      var text = tier === 2 ? L.full : (tier === 1 ? L.name : L.code);
      if (L.el.textContent !== text || L.tier !== tier) {
        L.el.textContent = text;
        L.el.style.maxWidth = maxW + 'px';
        L.tier = tier;
        L.mw = 0;
        L.rescuedAt = null;
      }
      if (!L.mw) {
        L.el.style.display = 'block'; L._disp = 'block';
        L.el.style.visibility = 'hidden';
        L.mw = L.el.offsetWidth || 40;
        L.mh = L.el.offsetHeight || 16;
        L.el.style.visibility = '';
      }
      var onScreen = p.z <= 1 && ax > -30 && ay > -30 && ax < wr.width + 30 && ay < wr.height + 30;
      var dyS = Math.min(1, h / 320);
      var px = ax + (L.side ? L.side * (L.mw / 2 + 15) : 0);
      var py = ay + L.dy * dyS + (L.side ? 0 : (L.dy >= 0 ? L.mh / 2 + 8 : -(L.mh / 2 + 8)));
      /* A rescued label (see below) keeps its found spot while its anchor stays put,
         instead of being pulled back into the crush every frame. */
      if (L.rescuedAt && Math.abs(ax - L.rescuedAt.ax) < 8 && Math.abs(ay - L.rescuedAt.ay) < 8) {
        px = L.rescuedAt.x; py = L.rescuedAt.y;
      } else if (L.rescuedAt) L.rescuedAt = null;
      if (!L.placed) { L.x = px; L.y = py; L.placed = true; }
      var it = L.item || (L.item = { L: L });
      it.ax = ax; it.ay = ay; it.px = px; it.py = py;
      it.show = onScreen; it.onScreen = onScreen; it.wgt = 1 / L.prio;
      items.push(it);
    });
    function clampBox(it) {
      var hw = it.L.mw / 2 + 3, hh = it.L.mh / 2 + 3;
      it.L.x = K.clamp(it.L.x, hw, Math.max(hw, wr.width - hw));
      it.L.y = K.clamp(it.L.y, hh, Math.max(hh, wr.height - hh));
    }
    function separate(a, b) {
      var dx = b.L.x - a.L.x, dy = b.L.y - a.L.y;
      var oxv = (a.L.mw + b.L.mw) / 2 + 4 - Math.abs(dx);
      var oyv = (a.L.mh + b.L.mh) / 2 + 4 - Math.abs(dy);
      if (oxv <= 0 || oyv <= 0) return 0;
      var wa = a.wgt / (a.wgt + b.wgt), wb = 1 - wa;
      if (oxv < oyv) {
        var sx = dx >= 0 ? 1 : -1;
        a.L.x -= sx * oxv * wa;
        b.L.x += sx * oxv * wb;
      } else {
        var sy = dy >= 0 ? 1 : -1;
        a.L.y -= sy * oyv * wa;
        b.L.y += sy * oyv * wb;
      }
      return Math.min(oxv, oyv);
    }
    items.forEach(function (it) {
      if (!it.show) return;
      it.L.x += (it.px - it.L.x) * 0.4;
      it.L.y += (it.py - it.L.y) * 0.4;
      clampBox(it);
    });
    function evict(it) {
      var L = it.L, moved = 0;
      obs.forEach(function (o) {
        var penX = Math.min(L.x + L.mw / 2, o.x1) - Math.max(L.x - L.mw / 2, o.x0);
        var penY = Math.min(L.y + L.mh / 2, o.y1) - Math.max(L.y - L.mh / 2, o.y0);
        if (penX <= 0 || penY <= 0) return;
        if (penX < penY) L.x = (L.x < (o.x0 + o.x1) / 2) ? o.x0 - L.mw / 2 - 2 : o.x1 + L.mw / 2 + 2;
        else L.y = (L.y < (o.y0 + o.y1) / 2) ? o.y0 - L.mh / 2 - 2 : o.y1 + L.mh / 2 + 2;
        moved = Math.max(moved, Math.min(penX, penY));
      });
      clampBox(it);
      return moved;
    }
    for (var pass = 0; pass < 22; pass++) {
      var moved = 0;
      for (var i = 0; i < items.length; i++) {
        if (!items[i].show) continue;
        for (var j = i + 1; j < items.length; j++) {
          if (items[j].show) moved = Math.max(moved, separate(items[i], items[j]));
        }
        moved = Math.max(moved, evict(items[i]));
      }
      if (moved < 0.1) break;
    }
    /* Final eviction: obstacles (legend, lead chip) win outright. */
    for (var ep = 0; ep < 3; ep++) {
      items.forEach(function (it) { if (it.show) evict(it); });
      for (var i2 = 0; i2 < items.length; i2++) {
        if (!items[i2].show) continue;
        for (var j2 = i2 + 1; j2 < items.length; j2++) {
          if (items[j2].show) separate(items[i2], items[j2]);
        }
      }
    }
    items.forEach(function (it) { if (it.show) evict(it); });
    /* Priority hiding: a label still buried under a more important one (or the
       legend) steps aside rather than printing over it. */
    var sorted = model.labelSorted;
    sorted.length = 0;
    items.forEach(function (it) { sorted.push(it); });
    sorted.sort(function (a, b) { return a.L.prio - b.L.prio; });
    sorted.forEach(function (it, idx) {
      if (!it.show) return;
      for (var j = 0; j < idx; j++) {
        var o = sorted[j];
        if (!o.show) continue;
        var oxv = (it.L.mw + o.L.mw) / 2 - Math.abs(it.L.x - o.L.x);
        var oyv = (it.L.mh + o.L.mh) / 2 - Math.abs(it.L.y - o.L.y);
        if (oxv > it.L.mw * 0.35 && oyv > it.L.mh * 0.35) { it.show = false; return; }
      }
      obs.forEach(function (ob) {
        if (!it.show) return;
        var penX = Math.min(it.L.x + it.L.mw / 2, ob.x1) - Math.max(it.L.x - it.L.mw / 2, ob.x0);
        var penY = Math.min(it.L.y + it.L.mh / 2, ob.y1) - Math.max(it.L.y - it.L.mh / 2, ob.y0);
        if (penX > it.L.mw * 0.35 && penY > it.L.mh * 0.35) it.show = false;
      });
    });
    /* Rescue pass: a label hidden by priority gets a second chance further from its
       anchor. Wide, short panes (phone landscape) have dead space either side of
       the heart, and the leader line makes a distant label unambiguous — better
       than dropping LV and the septum altogether. */
    items.forEach(function (it) {
      if (it.show || !it.onScreen) return;
      var L = it.L, best = null, bestScore = Infinity;
      var sx = L.side || (it.ax < wr.width / 2 ? -1 : 1);
      var dirs = [[sx, 0], [sx, -0.55], [sx, 0.55], [0, -1], [0, 1], [-sx, 0], [sx, -1], [sx, 1]];
      RESCUE_RADII.forEach(function (r) {
        dirs.forEach(function (d) {
          var hw = L.mw / 2 + 3, hh = L.mh / 2 + 3;
          var cx = K.clamp(it.ax + d[0] * r, hw, Math.max(hw, wr.width - hw));
          var cy = K.clamp(it.ay + d[1] * r * 0.62, hh, Math.max(hh, wr.height - hh));
          var bad = 0;
          items.forEach(function (o) {
            if (!o.show || o === it) return;
            var oxv = (L.mw + o.L.mw) / 2 + 4 - Math.abs(cx - o.L.x);
            var oyv = (L.mh + o.L.mh) / 2 + 4 - Math.abs(cy - o.L.y);
            if (oxv > 0 && oyv > 0) bad = Math.max(bad, Math.min(oxv / L.mw, oyv / L.mh));
          });
          obs.forEach(function (ob) {
            var penX = Math.min(cx + L.mw / 2, ob.x1) - Math.max(cx - L.mw / 2, ob.x0);
            var penY = Math.min(cy + L.mh / 2, ob.y1) - Math.max(cy - L.mh / 2, ob.y0);
            if (penX > 0 && penY > 0) bad = Math.max(bad, Math.min(penX / L.mw, penY / L.mh));
          });
          var score = r * 0.01 + bad * 10;
          if (score < bestScore) { bestScore = score; best = { x: cx, y: cy, bad: bad }; }
        });
      });
      if (best && best.bad < 0.2) {
        L.x = best.x; L.y = best.y;
        L.rescuedAt = { x: best.x, y: best.y, ax: it.ax, ay: it.ay };
        it.show = true;
      }
    });
    items.forEach(function (it) {
      var L = it.L;
      setDisp(L.el, it.show ? 'block' : 'none', L, '_disp');
      if (!it.show) {
        if (L.ln) setDisp(L.ln, 'none', L, '_lnDisp');
        if (L.dot) setDisp(L.dot, 'none', L, '_dotDisp');
        return;
      }
      var lx = Math.round(L.x * 2) / 2, ly = Math.round(L.y * 2) / 2;
      if (L._lx !== lx) { L._lx = lx; L.el.style.left = lx + 'px'; }
      if (L._ly !== ly) { L._ly = ly; L.el.style.top = ly + 'px'; }
      if (L.ln) {
        var dx = L.x - it.ax, dy = L.y - it.ay, dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 30) {
          var ex = Math.round(K.clamp(it.ax, L.x - L.mw / 2, L.x + L.mw / 2) * 2) / 2;
          var ey = Math.round(K.clamp(it.ay, L.y - L.mh / 2, L.y + L.mh / 2) * 2) / 2;
          var ax2 = Math.round(it.ax * 2) / 2, ay2 = Math.round(it.ay * 2) / 2;
          var key = ex + ',' + ey + ',' + ax2 + ',' + ay2;
          if (L._lnKey !== key) {
            L._lnKey = key;
            L.ln.setAttribute('x1', ex); L.ln.setAttribute('y1', ey);
            L.ln.setAttribute('x2', ax2); L.ln.setAttribute('y2', ay2);
            L.dot.setAttribute('cx', ax2); L.dot.setAttribute('cy', ay2);
          }
          setDisp(L.ln, '', L, '_lnDisp');
          setDisp(L.dot, '', L, '_dotDisp');
        } else {
          setDisp(L.ln, 'none', L, '_lnDisp');
          setDisp(L.dot, 'none', L, '_dotDisp');
        }
      }
    });
  }

  /* How far each valve can close and open: stenosis limits opening, regurgitation prevents closure. */
  var limitScratch = { mv: [0, 1], tv: [0, 1], ao: [0, 1], pv: [0, 1] };
  function valveLimits(mur) {
    var L = limitScratch;
    L.mv[0] = 0; L.mv[1] = 1; L.tv[0] = 0; L.tv[1] = 1;
    L.ao[0] = 0; L.ao[1] = 1; L.pv[0] = 0; L.pv[1] = 1;
    if (mur === 'ms') L.mv[1] = 0.26;
    if (mur === 'mr') L.mv[0] = 0.4;
    if (mur === 'as') L.ao[1] = 0.3;
    if (mur === 'hocm') L.ao[1] = 0.6;
    if (mur === 'ar') L.ao[0] = 0.36;
    if (mur === 'ps') L.pv[1] = 0.3;
    if (mur === 'pr') L.pv[0] = 0.36;
    if (mur === 'tr') L.tv[0] = 0.4;
    return L;
  }

  function update(mech) {
    if (!model || !mech) return;
    fit();
    var now = performance.now();
    /* Mechanics stay capped so a slow frame cannot make valves/flows jump;
       the view transition uses wall-clock time (with a generous cap for a
       backgrounded tab) so it still finishes in about 480ms on slow GPUs
       instead of stretching to several seconds at low frame rates. */
    var realDt = K.clamp(now - model.last, 0, 50);
    var transDt = K.clamp(now - model.last, 0, 250);
    /* Capture freezes valve, flow and conduction motion with the trace;
       a view transition still runs so the user can inspect either side. */
    var dt = mech.paused ? 0 : realDt;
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
    av = av * (0.85 + 0.15 * Math.max(model.early, K.clamp((mech.kick || 0) * 1.5, 0, 1)));
    if (mech.pea) { av = 0.3; ej = 0.06; o.early = 0; }
    if (mech.vfib) { av = 0.32 + 0.05 * Math.sin((mech.simMs || 0) * 0.021); ej = 0.1; o.early = 0; }
    if (mech.cpr) { av = Math.min(av, 1 - mech.cpr); ej = Math.max(ej, mech.cpr * 0.8); }
    var lim = valveLimits(mech.mur), k = 1 - Math.exp(-dt / 38);
    o.mv = K.lerp(o.mv, K.lerp(lim.mv[0], lim.mv[1], av), k);
    o.tv = K.lerp(o.tv, K.lerp(lim.tv[0], lim.tv[1], av), k);
    o.ao = K.lerp(o.ao, K.lerp(lim.ao[0], lim.ao[1], ej), k);
    o.pv = K.lerp(o.pv, K.lerp(lim.pv[0], lim.pv[1], ej), k);
    o.aoGate = mech.mur === 'as' ? 0.4 : mech.mur === 'hocm' ? 0.75 : 1;
    o.pvGate = mech.mur === 'ps' ? 0.4 : 1;

    var inCor = model.plane === 'cor';
    if (model.trans) advanceTransition(transDt);
    if (inCor || model.trans) {
      HeartSection.update(mech, o, dt);
      if (model.nodes.sa && model.nodes.sa.userData.rest)
        HeartExt.deformPoint(model.nodes.sa.userData.rest, model.nodes.sa.userData.w, mech, model.nodes.sa.position);
      if (model.nodes.av && model.nodes.av.userData.rest)
        HeartExt.deformPoint(model.nodes.av.userData.rest, model.nodes.av.userData.w, mech, model.nodes.av.position);
    }
    if ((!inCor || model.trans) && typeof HeartExt === 'object') HeartExt.update(mech);
    if (inCor && !model.trans && labelsOn) {
      model.root.updateMatrixWorld(true);
      placeLabels();
    }
  }

  /* Compile both views (and the clipped-external variant used during the
     dissection transition) ahead of first use. */
  function prewarm(renderer, scene, camera) {
    if (!model || model.trans || !renderer || !renderer.compile || !scene || !camera) return;
    if (!model.extMats) { model.extMats = collectMats(model.ext); model.secMats = collectMats(model.sec); }
    var extVis = model.ext.visible, secVis = model.sec.visible;
    model.ext.visible = true;
    model.sec.visible = true;
    try {
      renderer.compile(scene, camera);
      model.extMats.forEach(function (m) { m.clippingPlanes = [clipPlane]; m.clipShadows = true; m.needsUpdate = true; });
      renderer.compile(scene, camera);
    } catch (e) { /* pre-warming is an optimisation, never a requirement */ }
    model.extMats.forEach(function (m) { m.clippingPlanes = []; m.needsUpdate = true; });
    model.ext.visible = extVis;
    model.sec.visible = secVis;
  }

  function stats() {
    function count(group) {
      var tris = 0, verts = 0, meshes = 0;
      group.traverse(function (o) {
        if (!o.geometry) return;
        meshes++;
        var g = o.geometry, n = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
        var inst = o.isInstancedMesh ? o.count : 1;
        tris += n * inst;
        verts += g.attributes.position.count * inst;
      });
      return { tris: Math.round(tris), verts: verts, meshes: meshes };
    }
    if (!model) return null;
    return { ext: count(model.ext), sec: count(model.sec) };
  }

  return {
    build: build,
    update: update,
    setPlane: setPlane,
    setLabels: setLabels,
    labelsOn: function () { return labelsOn; },
    plane: function () { return model ? model.plane : 'ext'; },
    transitioning: function () { return !!(model && model.trans); },
    prewarm: prewarm,
    setCamera: function (cam) { viewCam = cam; },
    setFitDistance: function (z) { fitDist = z; },
    top: function () { return model && model.top ? model.top : 1.5; },
    viewScale: function () { return model && model.k ? model.k : 1; },
    stats: stats
  };
})();
