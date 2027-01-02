/* Preload, afterload, contractility and the ventricular volumes they set.
   Preload fills the ventricle; Frank-Starling turns that stretch into stroke volume
   up to a plateau, then a short descending limb. Afterload is the pressure the
   ventricle must beat before the semilunar valves open, so it lengthens
   isovolumetric contraction, shortens ejection and leaves a larger end-systolic volume.
   The ejection-fraction slider sets baseline contractility at normal preload and
   afterload. Preload and afterload still raise or lower the EF of each beat. */
var HeartLoad = (function () {
  'use strict';

  var targetP = 0.5, targetA = 0.5, preload = 0.5, afterload = 0.5;
  var targetEF = 0.64, efBase = 0.64;
  var struct = { edvMul: 1, sysAdd: 0, diaAdd: 0, ppMul: 1, motion: 1 };
  var last = 0;
  var beat = { edv: 120, esv: 50, sv: 70, ef: 58, co: 4.9, sys: 120, dia: 80, ivc: 48, ejectMs: 260 };
  var live = { vol: 1, empty: 0, eject: 0, avOpen: 1, phase: 'fill' };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* Stroke volume against end-diastolic volume, normalised so a normal EDV of 120 mL
     ejects a normal stroke volume. The curve rises, flattens, then falls if the
     ventricle is stretched past its useful range. */
  function starling(edv) {
    var x = edv / 120;
    var rise = 1.16 * (1 - Math.exp(-2.5 * Math.max(0, x - 0.12)));
    var down = x > 1.22 ? Math.pow(x - 1.22, 1.15) * 1.2 : 0;
    return clamp(rise - down, 0.18, 1.18);
  }

  function kickOf(type) {
    if (type === 'afib' || type === 'aflut' || type === 'vtach' || type === 'vfib' || type === 'pea') return 0;
    if (type === 'svt') return 0.35;
    return 1;
  }

  function setPreload(v) { targetP = clamp(+v, 0, 1); }
  function setAfterload(v) { targetA = clamp(+v, 0, 1); }
  function setEF(v) { targetEF = clamp(+v, 0.15, 0.8); }
  function setStruct(next) {
    struct = next ? {
      edvMul: next.edvMul == null ? 1 : next.edvMul,
      sysAdd: next.sysAdd || 0,
      diaAdd: next.diaAdd || 0,
      ppMul: next.ppMul == null ? 1 : next.ppMul,
      motion: next.motion == null ? 1 : next.motion
    } : { edvMul: 1, sysAdd: 0, diaAdd: 0, ppMul: 1, motion: 1 };
  }

  function volumes(rr, qt, type, bpm) {
    var diastole = Math.max(80, rr - qt);
    var fillTime = clamp(diastole / 460, 0.28, 1.2);
    var kick = kickOf(type);
    /* Venous return sets the filling pressure. Diastole and the atrial kick decide
       how much of that filling the ventricle actually receives. */
    var venous = 0.5 + 1.02 * preload;
    var edv = 124 * venous * (0.7 + 0.3 * fillTime) * (0.84 + 0.16 * kick) * (struct.edvMul || 1);
    edv = clamp(edv, 46, 240);

    /* Baseline EF is the fraction ejected at normal preload and afterload.
       Starling and afterload then move the EF of this beat around that baseline. */
    var starlingGain = starling(edv) / starling(125);
    var afterGain = (1.12 - 0.5 * afterload) / (1.12 - 0.5 * 0.5);
    var ef = clamp(efBase * starlingGain * afterGain, 0.12, 0.82);
    var esv = edv * (1 - ef);
    var sv = edv - esv;
    var hr = Math.max(20, bpm || 70);
    var co = sv * hr / 1000;

    /* Aortic pressure. Afterload raises diastolic pressure; stroke volume sets pulse pressure.
       Very high preload with a falling stroke volume widens the ventricle without raising output. */
    var dia = 58 + 46 * afterload - 8 * (1 - preload) + (struct.diaAdd || 0);
    var pp = (18 + 34 * (sv / 70) * (1.08 - 0.28 * afterload)) * (struct.ppMul || 1);
    var sys = dia + pp + (struct.sysAdd || 0);

    /* A weaker ventricle takes longer to reach aortic pressure. */
    var inotrope = clamp(efBase / 0.64, 0.35, 1.25);
    var ivc = (26 + 78 * afterload) * (1.22 - 0.22 * inotrope);
    var ejectMs = (210 + 40 * (sv / 70)) * (1.14 - 0.38 * afterload);

    beat = {
      edv: edv, esv: esv, sv: sv, ef: ef * 100, co: co,
      sys: sys, dia: dia, ivc: ivc, ejectMs: ejectMs,
      preload: preload, afterload: afterload, efBase: efBase, kick: kick, fillTime: fillTime
    };
    return beat;
  }

  /* opt: tMs, rr, qt, pr, qrs, type, bpm, hasQRS, stall, now */
  function step(opt) {
    var now = opt.now || 0;
    /* Use the real frame gap so a slider change still settles when the renderer is slow. */
    var dt = last ? clamp(now - last, 0, 250) : 16;
    last = now;
    preload = lerp(preload, targetP, 1 - Math.exp(-dt / 140));
    afterload = lerp(afterload, targetA, 1 - Math.exp(-dt / 140));
    efBase = lerp(efBase, targetEF, 1 - Math.exp(-dt / 140));

    var rr = Math.max(220, opt.rr || 857);
    var qt = opt.qt || 400;
    var pr = opt.pr || 160;
    var qrs = opt.qrs || 80;
    var type = opt.type || 'sinus';
    /* Each beat fills for its own RR, so a short cycle after a long one starts smaller. */
    volumes(rr, qt, type, opt.bpm || 70);

    if (opt.stall > 0.5 || opt.hasQRS === false || type === 'vfib' || type === 'pea') {
      live.vol = beat.edv / 120 * 0.92;
      live.empty = 0;
      live.eject = 0;
      live.avOpen = type === 'vfib' ? 0.3 : 0.16;
      live.phase = 'stall';
      return snapshot();
    }

    var t = opt.tMs || 0;
    var qS = type === 'chb' ? 80 - qrs * 0.5 : pr - 15;
    var tE = type === 'chb' ? 80 + qt : pr + qt;
    var ejectS = qS + beat.ivc;
    var ejectE = Math.min(tE - 8, ejectS + beat.ejectMs);
    if (ejectE < ejectS + 40) ejectE = ejectS + 40;

    var edvN = beat.edv / 120, esvN = beat.esv / 120;
    var vol, empty = 0, eject = 0, avOpen = 0, phase = 'fill';

    if (t >= qS && t < ejectS) {
      /* Isovolumetric contraction: volume stays at EDV while pressure climbs to aortic pressure. */
      phase = 'ivc';
      vol = edvN;
      avOpen = 0;
    } else if (t >= ejectS && t <= ejectE) {
      phase = 'eject';
      var u = clamp((t - ejectS) / Math.max(1, ejectE - ejectS), 0, 1);
      /* Emptying is brisk early and slower against a high afterload. */
      var shape = 1 - Math.pow(1 - u, 1.15 + 0.7 * afterload);
      empty = shape;
      vol = lerp(edvN, esvN, shape);
      var up = clamp((t - ejectS) / 26, 0, 1);
      var dn = clamp((ejectE - t) / 32, 0, 1);
      eject = up * dn * (0.55 + 0.45 * (beat.sv / 70)) * (1.08 - 0.28 * afterload);
      avOpen = 0;
    } else if (t > ejectE && t <= tE) {
      phase = 'ivr';
      vol = esvN;
      empty = 1;
      avOpen = 0;
    } else {
      phase = 'fill';
      var fillStart = tE;
      var fillSpan = Math.max(60, rr - (tE - qS) - qS);
      var into = t > tE ? t - fillStart : t + (rr - fillStart);
      var uF = clamp(into / fillSpan, 0, 1);
      var early = 1 - Math.exp(-3.4 * uF);
      var late = beat.kick * smooth(0.7, 1, uF);
      var filled = clamp(0.8 * early + 0.2 * late, 0, 1);
      vol = lerp(esvN, edvN, filled);
      empty = 1 - filled;
      avOpen = filled < 0.98 ? 1 : 0.55;
      if (uF < 0.35) avOpen = 1;
    }

    live.vol = vol;
    live.empty = empty;
    live.eject = eject;
    live.avOpen = avOpen;
    live.phase = phase;
    live.ejectS = ejectS;
    live.ejectE = ejectE;
    return snapshot();
  }

  function snapshot() {
    return {
      edv: beat.edv, esv: beat.esv, sv: beat.sv, ef: beat.ef, co: beat.co,
      sys: beat.sys, dia: beat.dia, ivc: beat.ivc, ejectMs: beat.ejectMs,
      preload: preload, afterload: afterload, efBase: efBase, kick: beat.kick,
      vol: live.vol, empty: live.empty, eject: live.eject, avOpen: live.avOpen,
      phase: live.phase
    };
  }

  return {
    setPreload: setPreload,
    setAfterload: setAfterload,
    setEF: setEF,
    setStruct: setStruct,
    motion: function () { return struct.motion; },
    preload: function () { return targetP; },
    afterload: function () { return targetA; },
    ef: function () { return targetEF; },
    step: step,
    state: snapshot
  };
})();
