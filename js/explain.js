/* Live spotlight tour: heart, ECG, then the haemodynamic readout.
   Copy is rebuilt from the rhythm, ischaemia, electrolytes, loads and EF on screen. */
(function () {
  'use strict';

  var STEPS = ['heart', 'ecg', 'haemo'];
  var open = false, idx = 0, auto = false, autoTimer = 0, liveTimer = 0, paintedStep = '';
  var saved = null;
  var spot = { x: 0, y: 0, r: 40, tx: 80, ty: 80, tr: 40, raf: 0, last: 0 };
  var root, spotEl, card;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function live() { return window.EcgLive ? EcgLive.snapshot() : null; }

  function loadWord(v) { return v < 0.34 ? 'low' : v > 0.66 ? 'high' : 'normal'; }
  function efWord(ef) {
    if (ef < 40) return 'severely reduced';
    if (ef < 50) return 'reduced';
    if (ef <= 70) return 'normal';
    return 'hyperdynamic';
  }
  function n(v, d) { return (Math.round(v * (d || 1)) / (d || 1)); }

  function phaseLine(phase, type) {
    if (type === 'vfib' || type === 'pea' || phase === 'stall') {
      return 'Right now the ventricles are not ejecting usefully. The walls quiver or sit still, and forward flow has stopped.';
    }
    if (phase === 'fill') return 'Right now the ventricles are filling. The mitral and tricuspid valves are open, and the chambers are taking venous blood.';
    if (phase === 'ivc') return 'Right now the ventricles are in isovolumetric contraction. Both valve sets are shut, pressure is rising, and volume has not yet left.';
    if (phase === 'eject') return 'Right now the ventricles are ejecting. The aortic and pulmonary valves are open, and blood is leaving into the great arteries.';
    if (phase === 'ivr') return 'Right now the ventricles are in isovolumetric relaxation. Ejection has ended, the valves are shut, and the chambers sit at end-systolic volume.';
    return 'Watch the walls thicken in systole and the chambers fill again in diastole.';
  }

  function rhythmHallmark(r) {
    var type = r.type;
    if (type === 'afib') return 'Watch for a fibrillatory baseline, no P waves, and irregularly irregular QRS complexes.';
    if (type === 'aflut') return 'Watch for sawtooth flutter waves, usually clearest in the inferior leads, with a regular ventricular response.';
    if (type === 'vtach') return 'Watch for a fast, wide, regular QRS. This is ventricular tachycardia until proved otherwise.';
    if (type === 'vfib') return 'Watch for a chaotic tracing with no organised QRS. There is no cardiac output.';
    if (type === 'pea') return 'Watch for organised electrical activity on the ECG while the arterial trace and pulse are absent.';
    if (type === 'chb') return 'Watch for P waves and QRS complexes that march independently. The PR interval is not constant.';
    if (type === 'mobitz1') return 'Watch the PR interval lengthen from beat to beat until one P wave fails to conduct.';
    if (type === 'mobitz2') return 'Watch for a fixed PR interval and a sudden dropped QRS.';
    if (type === 'svt') return 'Watch for a regular narrow-complex tachycardia. P waves are often buried in the QRS or retrograde.';
    if (type === 'lbbb') return 'Watch for a wide QRS, a QS or rS in V1, and a broad notched R in the lateral leads.';
    if (type === 'rbbb') return 'Watch for a wide QRS with an RSR′ pattern in V1 and a slurred S in the lateral leads.';
    if (r.id === 'avb1') return 'Watch for a PR interval longer than 200 ms, with every P wave still conducting.';
    if (type === 'brady') return 'Watch for sinus P waves at a rate below 60, with a normal PR and a narrow QRS.';
    if (type === 'tachy') return 'Watch for sinus P waves at a rate above 100, with a normal PR and a narrow QRS.';
    return 'Watch for a P wave before every QRS, a PR of 120–200 ms, a narrow QRS, and an upright T wave in lead II.';
  }

  function rhythmWatch(r, s) {
    var bits = [rhythmHallmark(r)];
    if (s.elyte && window.ELYTE && ELYTE[s.elyte]) bits.push(String(ELYTE[s.elyte].desc || '').split('. ')[0] + '.');
    if (s.isch && s.isch.terr && s.isch.terr !== 'off' && window.ISCH_TERR && ISCH_TERR[s.isch.terr]) {
      bits.push(String(ISCH_TERR[s.isch.terr].desc || '').replace(/<[^>]+>/g, '').split('. ')[0] + '.');
    }
    return bits.join(' ');
  }

  function heartCopy(s) {
    var r = s.rhythm, load = s.load || {}, ef = load.ef != null ? load.ef : s.efBase;
    var type = r.type;
    var body = phaseLine(load.phase, type);
    if (type === 'afib' || type === 'aflut') body += ' The atria are not giving a coordinated kick, so late diastolic filling is weaker.';
    if (s.plane !== 'cor') body += ' The Coronal cutaway is open so the chambers, valves and blood pool are visible.';
    else body += ' In this Coronal view the residual blood pool at end-systole is the visual counterpart of ejection fraction.';
    if (ef < 40) body += ' The squeeze is weak and a large pool remains when systole ends.';
    else if (ef > 70) body += ' Emptying is brisk and only a small residual pool is left.';
    if (s.murmur) body += ' A murmur is selected, so watch the valve that fails to open or close cleanly and the jet that follows.';
    var take = 'Electrical activation comes first; the walls, valves and jets follow that timing.';
    if (type === 'vfib' || type === 'pea') take = 'An ECG tracing is not the same as a pulse. Output depends on organised mechanical ejection.';
    else if (ef < 40) take = 'Low EF leaves too much blood behind, so stroke volume and pulse pressure fall.';
    return {
      kicker: 'Heart · ' + r.name,
      title: 'What the chambers are doing',
      watch: 'Watch for valve opening, wall thickening, and how completely the ventricles empty.',
      body: body,
      take: take
    };
  }

  function ecgCopy(s) {
    var r = s.rhythm;
    var bits = [];
    bits.push(r.name + ' at ' + Math.round(s.bpm) + '/min.');
    bits.push('PR ' + Math.round(s.pr) + ' ms, QRS ' + Math.round(s.qrs) + ' ms, QT ' + Math.round(s.qt) + ' ms.');
    if (r.irr) bits.push('The RR intervals are irregular, so judge rate over several beats.');
    else bits.push('The rhythm is regular, so neighbouring RR intervals should match.');
    if (s.st) bits.push('ST offset is dialled to ' + (s.st > 0 ? '+' : '') + s.st.toFixed(1) + ' mV.');
    if (s.elyte && window.ELYTE && ELYTE[s.elyte]) bits.push(ELYTE[s.elyte].title + ' is on, so ST, T or QRS may no longer match the plain rhythm.');
    if (s.isch && s.isch.terr && s.isch.terr !== 'off') bits.push('Ischaemia is set to ' + s.isch.terr.toUpperCase() + ' ' + (s.isch.pat || '') + '. Use 12-lead view to see the territory.');
    var take = r.desc;
    if (s.elyte && window.ELYTE && ELYTE[s.elyte] && ELYTE[s.elyte].tags) take = ELYTE[s.elyte].tags.join(' · ') + '. Read the electrolyte change on top of the rhythm.';
    return {
      kicker: 'ECG · ' + r.name,
      title: 'What to read on the trace',
      watch: rhythmWatch(r, s),
      body: bits.join(' '),
      take: take
    };
  }

  function screenBP(s) {
    var el = (s.show12 && $('vBPv12')) ? $('vBPv12') : $('vBPv');
    var t = el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '';
    if (t) return t;
    var load = s.load || {};
    return Math.round(load.sys || 0) + '/' + Math.round(load.dia || 0);
  }

  function haemoCopy(s) {
    var load = s.load || {};
    var ef = load.ef != null ? load.ef : s.efBase;
    var pre = loadWord(s.preload), aft = loadWord(s.afterload);
    var body = 'Live figures: EDV ' + Math.round(load.edv || 0) + ' mL, ESV ' + Math.round(load.esv || 0) +
      ' mL, stroke volume ' + Math.round(load.sv || 0) + ' mL, EF ' + Math.round(ef) + '%, cardiac output ' +
      (load.co != null ? load.co.toFixed(1) : '—') + ' L/min, monitor BP ' + screenBP(s) + '.';
    body += ' Preload is ' + pre + ' and afterload is ' + aft + '. Settings EF is ' + Math.round(s.efBase) + '% at normal loads.';
    if (Math.abs(ef - s.efBase) >= 3) body += ' This beat’s EF is ' + Math.round(ef) + '% because filling and arterial resistance moved it off that baseline.';
    if (s.rhythm.type === 'afib' || s.rhythm.type === 'aflut') body += ' Loss of atrial kick lowers filling, so EDV and stroke volume fall.';
    if (s.bpm > 120) body += ' The fast rate shortens diastole, so each beat fills less.';
    if (s.rhythm.type === 'vfib' || s.rhythm.type === 'pea') body = 'The monitor may still show a number, but this rhythm is not producing effective forward flow. Treat the patient, not the tracing.';
    var take = 'Blood pressure is the arterial result of stroke volume and vascular tone. Cardiac output is stroke volume times heart rate.';
    if (pre !== 'normal' || aft !== 'normal') take = 'Preload sets filling, afterload sets the pressure the ventricle must beat, and both change stroke volume.';
    if (ef < 40) take = 'A ' + efWord(ef) + ' EF leaves a large end-systolic volume, so stroke volume and pulse pressure fall.';
    if (s.rhythm.type === 'vfib' || s.rhythm.type === 'pea') take = 'No organised ejection means no reliable blood pressure, whatever the ECG looks like.';
    return {
      kicker: 'Haemodynamics · ' + s.rhythm.name,
      title: 'How this beat becomes a blood pressure',
      watch: 'Watch for the arterial pulse, the systolic peak, and whether the numbers match the squeeze you just saw.',
      body: body,
      take: take
    };
  }

  function copyFor(step, s) {
    if (step === 'heart') return heartCopy(s);
    if (step === 'ecg') return ecgCopy(s);
    return haemoCopy(s);
  }

  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    var st = getComputedStyle(el);
    return r.width > 8 && r.height > 8 && st.display !== 'none' && st.visibility !== 'hidden';
  }

  function rectOf(el) {
    if (!visible(el)) return null;
    return el.getBoundingClientRect();
  }

  function unionRect(els) {
    var boxes = els.map(rectOf).filter(Boolean);
    if (!boxes.length) return null;
    var l = boxes[0].left, t = boxes[0].top, r = boxes[0].right, b = boxes[0].bottom;
    for (var i = 1; i < boxes.length; i++) {
      l = Math.min(l, boxes[i].left); t = Math.min(t, boxes[i].top);
      r = Math.max(r, boxes[i].right); b = Math.max(b, boxes[i].bottom);
    }
    return { left: l, top: t, width: r - l, height: b - t };
  }

  function targetBox(step) {
    if (step === 'heart') return rectOf($('hwrap')) || rectOf($('lp'));
    if (step === 'ecg') {
      if (live() && live().show12 && visible($('panel12'))) {
        var leadII = rectOf($('p12w_II'));
        if (leadII && leadII.height > 28) return leadII;
        return rectOf($('p12w_IIr')) || leadII || rectOf($('panel12'));
      }
      return rectOf($('w2')) || rectOf($('c2')) || rectOf($('traces3'));
    }
    var read = rectOf($('loadRead'));
    if (read) return read;
    var bar = rectOf($('loadBar'));
    if (bar && bar.height > 18) return bar;
    return rectOf($('vBP')) || rectOf($('vBP12')) || rectOf($('mBPv')) || rectOf($('w3'));
  }

  function aimSpot() {
    var step = STEPS[idx];
    var b = targetBox(step);
    if (!b) return;
    var cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    var maxR = Math.min(window.innerWidth, window.innerHeight) * 0.38;
    var rad;
    if (step === 'heart') rad = Math.max(52, Math.min(b.width * 0.48, b.height * 0.5));
    else if (step === 'ecg') rad = Math.max(b.height * 0.72, 52);
    else rad = Math.max(b.height * 2.4, Math.min(Math.max(b.width, 80) * 0.34, 168));
    spot.tx = cx; spot.ty = cy; spot.tr = clamp(rad, 44, maxR);
  }

  function cardHitsSpot(left, top, cw, ch) {
    var px = clamp(spot.x, left, left + cw);
    var py = clamp(spot.y, top, top + ch);
    var dx = spot.x - px, dy = spot.y - py;
    var rr = spot.r + 10;
    return dx * dx + dy * dy < rr * rr;
  }

  function placeCard() {
    if (!card) return;
    var pad = 8;
    var cw = card.offsetWidth, ch = card.offsetHeight;
    var vw = window.innerWidth, vh = window.innerHeight;
    var cands = [
      [spot.x + spot.r + 14, spot.y - ch / 2],
      [spot.x - spot.r - 14 - cw, spot.y - ch / 2],
      [spot.x - cw / 2, spot.y + spot.r + 12],
      [spot.x - cw / 2, spot.y - spot.r - 12 - ch],
      [vw - cw - pad, pad],
      [pad, pad],
      [vw - cw - pad, vh - ch - pad],
      [pad, vh - ch - pad]
    ];
    var best = null, bestScore = 1e9;
    for (var i = 0; i < cands.length; i++) {
      var left = clamp(cands[i][0], pad, Math.max(pad, vw - cw - pad));
      var top = clamp(cands[i][1], pad, Math.max(pad, vh - ch - pad));
      var hit = cardHitsSpot(left, top, cw, ch);
      var score = (hit ? 1000 : 0) + Math.abs(left - cands[i][0]) + Math.abs(top - cands[i][1]);
      if (score < bestScore) { bestScore = score; best = [left, top]; }
      if (!hit && score < 2) break;
    }
    card.style.left = Math.round(best[0]) + 'px';
    card.style.top = Math.round(best[1]) + 'px';
  }

  function drawSpot(ts) {
    if (!open) return;
    var now = ts || performance.now();
    var dt = spot.last ? Math.min(80, now - spot.last) : 16;
    spot.last = now;
    var k = 1 - Math.exp(-dt / 90);
    spot.x += (spot.tx - spot.x) * k;
    spot.y += (spot.ty - spot.y) * k;
    spot.r += (spot.tr - spot.r) * k;
    spotEl.style.left = (spot.x - spot.r) + 'px';
    spotEl.style.top = (spot.y - spot.r) + 'px';
    spotEl.style.width = (spot.r * 2) + 'px';
    spotEl.style.height = (spot.r * 2) + 'px';
    placeCard();
    spot.raf = requestAnimationFrame(drawSpot);
  }

  function paintCopy() {
    var s = live();
    if (!s || !open) return;
    var c = copyFor(STEPS[idx], s);
    $('explainKicker').textContent = c.kicker;
    $('explainTitle').textContent = c.title;
    $('explainWatch').textContent = c.watch;
    $('explainBody').textContent = c.body;
    $('explainTake').textContent = c.take;
    $('explainStep').textContent = (idx + 1) + ' / ' + STEPS.length;
    $('explainBack').disabled = idx === 0;
    $('explainNext').textContent = idx === STEPS.length - 1 ? 'Done' : 'Next';
    var copy = card && card.querySelector('.explain-copy');
    if (copy && paintedStep !== STEPS[idx]) copy.scrollTop = 0;
    paintedStep = STEPS[idx];
  }

  function applyStep() {
    var s = live();
    if (!s) return;
    if (STEPS[idx] === 'heart' && window.EcgLive) EcgLive.setPlane('cor');
    if (STEPS[idx] === 'haemo' && window.EcgLive && !EcgLive.loadOpen()) EcgLive.setLoadOpen(true);
    paintCopy();
    aimSpot();
    requestAnimationFrame(function () { if (open) { aimSpot(); placeCard(); } });
    setTimeout(function () { if (open) { aimSpot(); placeCard(); } }, 340);
  }

  function scheduleAuto() {
    clearTimeout(autoTimer);
    if (!open || !auto) return;
    autoTimer = setTimeout(function () {
      if (idx >= STEPS.length - 1) { close(); return; }
      idx += 1;
      applyStep();
      scheduleAuto();
    }, 8000);
  }

  function setAuto(on) {
    auto = !!on;
    var b = $('explainAuto');
    if (b) {
      b.classList.toggle('on', auto);
      b.setAttribute('aria-pressed', auto ? 'true' : 'false');
    }
    scheduleAuto();
  }

  function setSlow(on) {
    if (window.EcgLive) EcgLive.setSlow(on);
    var b = $('explainSlow');
    if (b) {
      b.classList.toggle('on', !!on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function start() {
    var s = live();
    if (!s || s.quiz) return;
    if (window.EcgLive) EcgLive.closeSettings();
    saved = {
      plane: s.plane,
      slow: s.slow,
      loads: window.EcgLive ? EcgLive.loadOpen() : false
    };
    open = true;
    idx = 0;
    paintedStep = '';
    root.hidden = false;
    var btn = $('btnExplain');
    if (btn) { btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); }
    setSlow(true);
    applyStep();
    spot.x = spot.tx; spot.y = spot.ty; spot.r = spot.tr;
    if (!spot.raf) spot.raf = requestAnimationFrame(drawSpot);
    clearInterval(liveTimer);
    liveTimer = setInterval(function () { paintCopy(); aimSpot(); }, 400);
    $('explainNext').focus({ preventScroll: true });
  }

  function close() {
    if (!open) return;
    open = false;
    setAuto(false);
    clearTimeout(autoTimer);
    clearInterval(liveTimer);
    if (spot.raf) { cancelAnimationFrame(spot.raf); spot.raf = 0; }
    spot.last = 0;
    root.hidden = true;
    var btn = $('btnExplain');
    if (btn) { btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); btn.focus({ preventScroll: true }); }
    if (saved && window.EcgLive) {
      EcgLive.setPlane(saved.plane || 'ext');
      EcgLive.setSlow(!!saved.slow);
      EcgLive.setLoadOpen(!!saved.loads);
    }
    saved = null;
    paintedStep = '';
  }

  function go(delta) {
    if (!open) return;
    var next = idx + delta;
    if (next < 0) return;
    if (next >= STEPS.length) { close(); return; }
    idx = next;
    applyStep();
    scheduleAuto();
  }

  window.initExplain = function () {
    root = $('explainRoot');
    spotEl = $('explainSpot');
    card = $('explainCard');
    var btn = $('btnExplain');
    if (!root || !btn) return;
    btn.addEventListener('click', function () { if (open) close(); else start(); });
    $('explainClose').addEventListener('click', close);
    $('explainBack').addEventListener('click', function () { go(-1); });
    $('explainNext').addEventListener('click', function () { go(1); });
    $('explainAuto').addEventListener('click', function () { setAuto(!auto); });
    $('explainSlow').addEventListener('click', function () { setSlow(!(window.EcgLive && EcgLive.snapshot().slow)); });
    document.addEventListener('keydown', function (e) {
      if (!open) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });
    window.addEventListener('resize', function () { if (open) aimSpot(); });
  };

  window.ExplainTour = {
    isOpen: function () { return open; },
    close: close,
    start: start,
    step: function () { return STEPS[idx]; }
  };
})();
