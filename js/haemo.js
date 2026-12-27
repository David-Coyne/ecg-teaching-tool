/* Haemodynamics for the ECG teaching tool: preload and afterload as real,
   visible physics rather than scripted motion.

   A lumped-parameter circulation stepped alongside the ECG generator:
   four chambers with time-varying elastance, valves that open only when the
   upstream pressure exceeds the downstream pressure, Windkessel aorta and
   pulmonary artery, and venous return driven by mean systemic filling
   pressure. Preload (end-diastolic volume and stretch), Frank-Starling
   behaviour, isovolumetric contraction/relaxation, ejection against
   arterial pressure, and rhythm effects (lost atrial kick in AF, short
   filling at fast rates, the big beat after a dropped QRS) all fall out of
   the equations instead of being choreographed.

   Units: mL, mmHg, seconds. No DOM, no THREE: the same file is exercised
   headlessly in Node (tools/haemo-check.js) to sanity-check the numbers. */
var Haemo = (function () {
  'use strict';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* Double-Hill activation: fast rise, slower fall. t and the time constants
     are in seconds; the peak is normalised to about 1. */
  function activation(t, tauRise, tauFall) {
    if (t <= 0) return 0;
    var r = Math.pow(t / tauRise, 1.9);
    var f = Math.pow(t / tauFall, 7.0);
    return (r / (1 + r)) * (1 / (1 + f)) * 1.18;
  }

  /* Per-rhythm haemodynamic presets. Contractility scales ventricular Emax;
     rsys/pmsf trim afterload and venous return so each rhythm sits near the
     blood pressure the monitor has always shown for it. The physics then
     moves those numbers beat by beat. */
  var PRESETS = {
    sinus:   { contract: 1.00, rsys: 1.00, pmsf: 1.00 },
    brady:   { contract: 1.02, rsys: 1.07, pmsf: 1.04 },
    tachy:   { contract: 1.06, rsys: 0.82, pmsf: 1.02 },
    svt:     { contract: 0.98, rsys: 0.78, pmsf: 0.98 },
    afib:    { contract: 0.97, rsys: 1.00, pmsf: 1.00 },
    aflut:   { contract: 0.97, rsys: 0.82, pmsf: 0.99 },
    mobitz1: { contract: 1.00, rsys: 1.00, pmsf: 1.00 },
    mobitz2: { contract: 1.00, rsys: 1.00, pmsf: 1.00 },
    chb:     { contract: 1.04, rsys: 1.22, pmsf: 1.08 },
    lbbb:    { contract: 0.90, rsys: 1.00, pmsf: 1.01 },
    rbbb:    { contract: 0.95, rsys: 1.00, pmsf: 1.00 },
    vtach:   { contract: 0.42, rsys: 0.84, pmsf: 0.96 },
    vfib:    { contract: 0.00, rsys: 0.80, pmsf: 0.92 },
    pea:     { contract: 0.015, rsys: 0.80, pmsf: 0.92 }
  };

  function create() {
    var H = {
      /* Chamber volumes (mL) */
      vLv: 105, vRv: 118, vLa: 42, vRa: 44,
      /* Arterial / venous reservoir pressures (mmHg) */
      pAo: 92, pPa: 16, pPv: 9,
      /* Pressures and flows from the latest step, for display */
      pLv: 8, pRv: 5, pLa: 8, pRa: 4,
      qMv: 0, qTv: 0, qAo: 0, qPv: 0, qVr: 80,
      eVent: 0, eAtr: 0,
      phase: 'Diastasis',
      /* Beat statistics, refreshed each ventricular beat */
      edv: 120, esv: 50, sv: 70, ef: 58, sys: 120, dia: 80, map: 93,
      co: 4.9, kickMl: 12,
      /* User/teaching controls, 1 = normal */
      preload: 1, afterload: 1,
      /* Internal state */
      _tQrs: 9, _tP: 9, _sysDur: 0.34, _atrDur: 0.13,
      _contract: 1, _rsysMul: 1, _pmsfMul: 1, _presetKey: '',
      _targetMap: 0, _ctrlR: 1, _ctrlP: 1,
      _beatPeakAo: 0, _beatTroughAo: 999, _beatMinLv: 999, _beatEdv: 120,
      _lastQrsAt: -9, _now: 0, _potent: 1, _kickStartV: 0, _kickArmed: false,
      _aoHist: new Float32Array(64), _aoHistI: 0,
      _mur: null, _ischLv: 1, _ischRv: 1, _vigor: 1, _cpr: 0, _still: false
    };

    /* Chamber elastance parameters: P = E(t) * (V - V0). */
    var LV = { emin: 0.055, emax: 3.15, v0: 8 };
    var RV = { emin: 0.046, emax: 0.58, v0: 12 };
    var LA = { emin: 0.16, emax: 0.34, v0: 4 };
    var RA = { emin: 0.11, emax: 0.25, v0: 6 };

    /* Valve resistances (mmHg per mL/s). Stenosis raises them; regurgitation
       adds a reverse leak path. */
    function valveR(mur) {
      var r = { mv: 0.0026, tv: 0.0026, ao: 0.007, pv: 0.005,
                mvLeak: 0, tvLeak: 0, aoLeak: 0, pvLeak: 0 };
      if (mur === 'ms') r.mv = 0.055;
      if (mur === 'mr') r.mvLeak = 0.30;
      if (mur === 'as') r.ao = 0.11;
      if (mur === 'hocm') r.ao = 0.038;
      if (mur === 'ar') r.aoLeak = 0.50;
      if (mur === 'ps') r.pv = 0.075;
      if (mur === 'pr') r.pvLeak = 0.16;
      if (mur === 'tr') r.tvLeak = 0.09;
      return r;
    }

    /* Electrical events from the ECG generator. */
    H.onP = function () {
      H._tP = 0;
      H._kickFlow = 0;
      H._kickArmed = true;
    };
    H.onQRS = function (sysDur) {
      /* Close out the previous beat's statistics. */
      if (H._beatPeakAo > 20) {
        H.sys = H._beatPeakAo;
        H.dia = Math.min(H._beatTroughAo, H.sys - 5);
        H.map = (H.sys + 2 * H.dia) / 3;
        H.edv = H._beatEdv;
        H.esv = Math.min(H._beatMinLv, H.edv - 2);
        H.sv = Math.max(0, H.edv - H.esv);
        H.ef = H.edv > 0 ? 100 * H.sv / H.edv : 0;
        var rr = H._now - H._lastQrsAt;
        if (rr > 0.25 && rr < 3) H.co = H.sv * 60 / rr / 1000;
      }
      if (H._kickArmed) {
        H.kickMl = clamp(H._kickFlow || 0, 0, 40);
        H._kickArmed = false;
      } else {
        /* No atrial contraction this beat (AF, flutter, VT): the kick
           contribution decays to nothing rather than reporting stale. */
        H.kickMl *= 0.4;
      }
      /* Post-pause potentiation: a long preceding diastole not only fills
         more, the next contraction is genuinely stronger. */
      var gap = H._now - H._lastQrsAt;
      H._potent = gap > 1.25 ? 1.16 : gap > 1.05 ? 1.08 : 1;
      H._lastQrsAt = H._now;
      H._tQrs = 0;
      if (sysDur) H._sysDur = clamp(sysDur, 0.20, 0.55);
      H._beatEdv = H.vLv;
      H._ejected = false;
      H._beatPeakAo = H.pAo;
      H._beatTroughAo = H.pAo;
      H._beatMinLv = H.vLv;
    };

    /* Per-frame context from the app: rhythm preset, murmur, ischaemia,
       treatment vigor, CPR, arrest, and an optional MAP target (quiz cases
       and treatment plans specify a blood pressure; a slow controller trims
       resistance and filling pressure toward it, as the body would). */
    H.configure = function (cfg) {
      var key = cfg.type || 'sinus';
      if (key !== H._presetKey) {
        H._presetKey = key;
        var p = PRESETS[key] || PRESETS.sinus;
        H._contract = p.contract; H._rsysMul = p.rsys; H._pmsfMul = p.pmsf;
        H._ctrlR = 1; H._ctrlP = 1;
      }
      H._mur = cfg.mur || null;
      H._ischLv = cfg.ischLv == null ? 1 : cfg.ischLv;
      H._ischRv = cfg.ischRv == null ? 1 : cfg.ischRv;
      H._vigor = cfg.vigor || 1;
      H._cpr = cfg.cpr || 0;
      H._still = !!cfg.still;
      H._targetMap = cfg.targetMap || 0;
      H._targetSys = cfg.targetSys || 0;
      if (cfg.preload) H.preload = cfg.preload;
      if (cfg.afterload) H.afterload = cfg.afterload;
      if (cfg.atrDur) H._atrDur = cfg.atrDur;
      H._atrScale = cfg.atrScale == null ? 1 : cfg.atrScale;
    };

    /* Advance the circulation by dt seconds. Sub-stepped at 1 ms so valve
       switching stays stable at the app's 5 ms generator step. */
    H.step = function (dt) {
      var n = Math.max(1, Math.round(dt / 0.001));
      var h = dt / n;
      for (var i = 0; i < n; i++) stepOnce(h);
      if (H._now - H._lastQrsAt > 1.6) {
        H.sys = H.pAo; H.dia = H.pAo; H.map = H.pAo; H.sv = 0; H.ef = 0; H.co = 0;
      }
      /* Delayed aortic pressure for the ART trace (pulse transit). */
      H._aoHist[H._aoHistI & 63] = H.pAo;
      H._aoHistI++;
    };
    H.artPressure = function () {
      /* About 70 ms behind the aortic root at the 5 ms sample rate. */
      return H._aoHist[(H._aoHistI - 14) & 63] || H.pAo;
    };

    /* Pericardial constraint: beyond a volume the sac, not the muscle,
       sets diastolic pressure, so a non-ejecting or volume-overloaded
       chamber distends to a limit instead of without bound. */
    function peri(v, knee) {
      var d = v - knee;
      return d > 0 ? 0.0016 * d * d : 0;
    }

    function stepOnce(h) {
      H._now += h;
      H._tQrs += h;
      H._tP += h;

      /* Slow MAP controller for quiz/treatment blood-pressure targets. */
      if (H._targetMap > 0 && H.map > 15) {
        var err = (H._targetMap - H.map) / H._targetMap;
        H._ctrlR = clamp(H._ctrlR * (1 + err * h * 0.55), 0.45, 2.4);
        H._ctrlP = clamp(H._ctrlP * (1 + err * h * 0.30), 0.55, 1.9);
      }
      if (H._targetSys > 0 && H.sys > 25) {
        var errS = (H._targetSys - H.sys) / H._targetSys;
        H._ctrlC = clamp((H._ctrlC || 1) * (1 + errS * h * 0.45), 0.35, 2.2);
      } else if (!H._targetSys) H._ctrlC = 1;

      var sd = H._sysDur;
      var eV = activation(H._tQrs, sd * 0.30, sd * 0.62);
      var eA = activation(H._tP, H._atrDur * 0.42, H._atrDur * 0.95);
      if (H._still) { eV = 0; eA = 0; }
      H.eVent = eV; H.eAtr = eA;

      /* Frank-Starling: length-dependent activation. A fuller ventricle at
         end-diastole contracts harder, on top of the elastance geometry. */
      var starling = clamp(0.72 + 0.28 * (H._beatEdv / 120), 0.68, 1.22);
      var cLv = H._contract * H._vigor * H._ischLv * starling * H._potent * (H._ctrlC || 1);
      var cRv = H._contract * H._vigor * H._ischRv * (H._ctrlC || 1) * clamp(0.78 + 0.22 * (H.vRv / 130), 0.7, 1.15);

      /* CPR: external compression squeezes every intrathoracic chamber;
         the aorta sees most of it, the veins about half, so blood is driven
         forward and the ART trace shows compression pulses. */
      var pExt = 58 * (H._cpr || 0);

      var eLv = LV.emin + (LV.emax * cLv - LV.emin) * eV;
      var eRv = RV.emin + (RV.emax * cRv - RV.emin) * eV;
      var eLa = LA.emin + (LA.emax - LA.emin) * eA * (H._atrScale == null ? 1 : H._atrScale);
      var eRa = RA.emin + (RA.emax - RA.emin) * eA * (H._atrScale == null ? 1 : H._atrScale);
      var pLvT = eLv * (H.vLv - LV.v0) + pExt + peri(H.vLv, 132);
      var pRvT = eRv * (H.vRv - RV.v0) + pExt + peri(H.vRv, 142);
      var pLaT = eLa * (H.vLa - LA.v0) + pExt * 0.9 + peri(H.vLa, 78);
      var pRaT = eRa * (H.vRa - RA.v0) + pExt * 0.9 + peri(H.vRa, 82);
      H.pLv = pLvT - pExt; H.pRv = pRvT - pExt;
      H.pLa = pLaT - pExt * 0.9; H.pRa = pRaT - pExt * 0.9;
      var pAoEff = H.pAo + pExt * 0.82;
      var pPaEff = H.pPa + pExt * 0.82;

      var R = valveR(H._mur);
      function valveFlow(dp, rFwd, rLeak) {
        if (dp > 0) return dp / rFwd;
        if (rLeak > 0) return dp / rLeak;
        return 0;
      }
      var qMv = valveFlow(pLaT - pLvT, R.mv, R.mvLeak);
      var qTv = valveFlow(pRaT - pRvT, R.tv, R.tvLeak);
      var qAo = valveFlow(pLvT - pAoEff, R.ao, R.aoLeak);
      var qPv = valveFlow(pRvT - pPaEff, R.pv, R.pvLeak);

      /* Afterload: systemic and pulmonary vascular resistance. The user's
         afterload control scales systemic resistance (and pulmonary a
         little, as a real vasoconstrictor would). */
      var rSys = 1.18 * H._rsysMul * Math.pow(H.afterload, 0.75) * H._ctrlR;
      var rPulm = 0.088 * (0.7 + 0.3 * H.afterload);
      /* Preload: mean systemic filling pressure drives venous return. */
      var central = H.vLv + H.vRv + H.vLa + H.vRa + 0.94 * H.pAo + 3.6 * H.pPa + 7.0 * H.pPv;
      var pmsf = 10.5 * H._pmsfMul * Math.pow(H.preload, 0.65) * H._ctrlP
        - 0.010 * (central - 545) + pExt * 0.55;
      var qSys = (pAoEff - pRaT) / rSys;
      var qVr = (pmsf - pRaT) / 0.082;
      var qPulm = (pPaEff - H.pPv) / rPulm;
      var qPvIn = (H.pPv + pExt * 0.85 - pLaT) / 0.02;

      H.vLv += (qMv - qAo) * h;
      H.vRv += (qTv - qPv) * h;
      H.vLa += (qPvIn - qMv) * h;
      H.vRa += (qVr - qTv) * h;
      H.pAo += (qAo - qSys) / 1.00 * h;
      H.pPa += (qPv - qPulm) / 3.6 * h;
      H.pPv += (qPulm - qPvIn) / 7.0 * h;

      H.vLv = clamp(H.vLv, 12, 260);
      H.vRv = clamp(H.vRv, 14, 300);
      H.vLa = clamp(H.vLa, 6, 160);
      H.vRa = clamp(H.vRa, 6, 180);
      H.pAo = clamp(H.pAo, 4, 260);
      H.pPa = clamp(H.pPa, 2, 120);
      H.pPv = clamp(H.pPv, 1, 60);

      H.qMv = qMv; H.qTv = qTv; H.qAo = qAo; H.qPv = qPv; H.qVr = qVr;
      if (H._kickArmed && eA > 0.22 && qMv > 0) H._kickFlow = (H._kickFlow || 0) + qMv * h;

      if (H.pAo > H._beatPeakAo) H._beatPeakAo = H.pAo;
      if (H.pAo < H._beatTroughAo) H._beatTroughAo = H.pAo;
      if (H.vLv < H._beatMinLv) H._beatMinLv = H.vLv;

      /* Mechanical phase, for the readout. Valve states come from the
         pressure crossovers themselves. */
      var mvOpen = H.pLa > H.pLv, aoOpen = qAo > 4;
      if (aoOpen) H._ejected = true;
      if (H._cpr > 0.25) H.phase = 'CPR compression';
      else if (aoOpen) H.phase = 'Ejection';
      else if (eV > 0.04 && !mvOpen && !H._ejected) H.phase = 'Isovolumetric contraction';
      else if (eV > 0.04 && !mvOpen) H.phase = 'Isovolumetric relaxation';
      else if (eA > 0.28 && qMv > 15) H.phase = 'Atrial kick';
      else if (mvOpen && qMv > 130) H.phase = 'Rapid filling';
      else if (mvOpen) H.phase = 'Diastasis';
      else H.phase = 'Diastole';
      if (H.phase !== H._phaseLast) {
        H._phaseLast = H.phase;
        (H.phaseLog = H.phaseLog || []).push(H.phase);
        if (H.phaseLog.length > 24) H.phaseLog.shift();
      }
    }

    /* Normalised drives for the 3D heart. Contraction depth follows actual
       volume change: a well-filled ventricle empties further, a starved one
       barely dents; negative values stretch the chamber beyond its rest
       shape when preload is high. */
    H.drives = function (out) {
      out = out || {};
      out.lv = clamp((124 - H.vLv) / 76, -0.20, 1.12);
      out.rv = clamp((136 - H.vRv) / 74, -0.20, 1.12);
      out.a = clamp(H.eAtr * 0.95 - clamp((H.vLa - 46) / 90, -0.06, 0.22), -0.22, 1);
      out.eject = clamp(H.qAo / 330, 0, 1);
      out.ejectRv = clamp(H.qPv / 300, 0, 1);
      out.avOpen = clamp((H.pLa - H.pLv + 1.2) / 3.2, 0, 1);
      out.avOpenRv = clamp((H.pRa - H.pRv + 1.0) / 2.8, 0, 1);
      out.fill = clamp(H.qMv / 260, 0, 1);
      out.kick = clamp(H.eAtr * out.avOpen, 0, 1);
      out.press = clamp((H.pAo - H.dia) / Math.max(8, H.sys - H.dia), 0, 1);
      out.paPress = clamp((H.pPa - 9) / 17, 0, 1);
      return out;
    };

    return H;
  }

  return { create: create, PRESETS: PRESETS };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Haemo;
