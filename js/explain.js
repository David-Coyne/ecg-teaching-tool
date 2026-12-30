/* Timed sinus-rhythm explainer: a short live video over the monitor. */
(function () {
  'use strict';

  var DUR = 36;
  var CHAPTERS = [
    { t: 0, name: 'Overview' },
    { t: 6, name: 'P wave and atrial kick' },
    { t: 13, name: 'QRS and ejection' },
    { t: 21, name: 'T wave and refilling' },
    { t: 28, name: 'Blood pressure and output' }
  ];
  var LINES = [
    { t: 0, chapter: 'Overview', target: 'heart', text: 'This is sinus rhythm, the heart\'s normal pacemaker beat.' },
    { t: 3.1, chapter: 'Overview', target: 'heart', text: 'The SA node fires, and every chamber answers in order.' },
    { t: 6, chapter: 'P wave and atrial kick', target: 'p', text: 'The P wave is the atria depolarising.' },
    { t: 9.4, chapter: 'P wave and atrial kick', target: 'atria', text: 'The atria squeeze and top up the ventricles.' },
    { t: 13, chapter: 'QRS and ejection', target: 'qrs', text: 'The QRS is the ventricles depolarising.' },
    { t: 16.8, chapter: 'QRS and ejection', target: 'ventricles', text: 'AV valves snap shut. Semilunar valves open. Blood ejects.' },
    { t: 21, chapter: 'T wave and refilling', target: 't', text: 'The T wave is the ventricles resetting electrically.' },
    { t: 24.4, chapter: 'T wave and refilling', target: 'refill', text: 'The ventricles relax and refill through open AV valves.' },
    { t: 28, chapter: 'Blood pressure and output', target: 'haemo', text: 'Each coordinated beat becomes stroke volume.' },
    { t: 32.2, chapter: 'Blood pressure and output', target: 'haemo', text: 'About 64% leaves the ventricle. Blood pressure stays steady.' },
    { t: 35.2, chapter: 'Blood pressure and output', target: 'haemo', text: 'One pacemaker. One coordinated beat. One steady output.' }
  ];

  var open = false, playing = false, muted = false, ended = false;
  var t = 0, lastTs = 0, raf = 0, spoken = '', settleTimer = 0;
  var saved = null;
  var spot = { x: 0, y: 0, r: 40, tx: 80, ty: 80, tr: 40, last: 0 };
  var holdAim = false, sceneKey = '', frozen = null;
  var root, spotEl, waveEl;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function live() { return window.EcgLive ? EcgLive.snapshot() : null; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clock(sec) {
    sec = Math.max(0, Math.min(DUR, sec));
    var s = Math.floor(sec);
    return Math.floor(s / 60) + ':' + pad(s % 60);
  }

  function lineAt(time) {
    var cur = LINES[0];
    for (var i = 0; i < LINES.length; i++) if (time + 0.001 >= LINES[i].t) cur = LINES[i];
    return cur;
  }

  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    var st = getComputedStyle(el);
    return r.width > 8 && r.height > 8 && st.display !== 'none' && st.visibility !== 'hidden';
  }
  function rectOf(el) { return visible(el) ? el.getBoundingClientRect() : null; }

  function labelBox(names) {
    var labs = document.querySelectorAll('#hwrap .hb-lab');
    var boxes = [];
    for (var i = 0; i < labs.length; i++) {
      if (names.indexOf(labs[i].textContent) < 0) continue;
      if (getComputedStyle(labs[i]).display === 'none') continue;
      var r = labs[i].getBoundingClientRect();
      if (r.width > 2) boxes.push(r);
    }
    if (!boxes.length) return null;
    var x = 0, y = 0;
    for (var j = 0; j < boxes.length; j++) {
      x += boxes[j].left + boxes[j].width / 2;
      y += boxes[j].top + boxes[j].height / 2;
    }
    return { cx: x / boxes.length, cy: y / boxes.length };
  }

  function heartAim(kind) {
    var b = rectOf($('hwrap')) || rectOf($('lp'));
    if (!b) return null;
    var maxR = Math.min(window.innerWidth, window.innerHeight) * 0.36;
    if (kind === 'heart') {
      return {
        x: b.left + b.width / 2,
        y: b.top + b.height / 2,
        r: clamp(Math.min(b.width * 0.48, b.height * 0.5), 48, maxR)
      };
    }
    var names = kind === 'atria' ? ['RA', 'LA'] : ['RV', 'LV', 'MV', 'TV'];
    var pt = labelBox(names);
    var cy = pt ? pt.cy : b.top + b.height * (kind === 'atria' ? 0.34 : 0.68);
    var cx = pt ? pt.cx : b.left + b.width / 2;
    var rad = kind === 'atria' ? Math.min(b.width, b.height) * 0.18 : Math.min(b.width, b.height) * 0.22;
    return { x: cx, y: cy, r: clamp(rad, 28, Math.min(64, maxR)) };
  }

  function traceGeom(tr) {
    var beat = window.EcgLive && EcgLive.beat ? EcgLive.beat() : { speed: 25 };
    var spp = Math.max(1, Math.round(50 / Math.max(1, beat.speed || 25)));
    var w = tr.w || 1;
    var curX = Math.floor((tr.wh / spp) % w);
    return { spp: spp, w: w, curX: curX, eraseW: Math.min(34, w) };
  }
  function sampleAt(tr, age) {
    var si = tr.wh - 1 - age;
    if (si < 0) return 0;
    return tr.buf[si & (tr.BUF - 1)];
  }
  function xFromAge(tr, age, g) {
    var x = g.curX - age / g.spp;
    while (x < 0) x += g.w;
    while (x >= g.w) x -= g.w;
    return x;
  }
  function inErase(x, g) {
    if (x >= g.curX && x <= g.curX + g.eraseW) return true;
    if (g.curX + g.eraseW > g.w && x <= (g.curX + g.eraseW) % g.w) return true;
    return false;
  }
  function newestPeak(tr, g, minV, maxV, fromAge, toAge) {
    var bestAge = -1, bestV = minV;
    var a0 = Math.max(0, fromAge || 0);
    var a1 = Math.min(tr.wh - 2, toAge == null ? Math.floor(g.w * g.spp) : toAge);
    for (var age = a0; age <= a1; age++) {
      var v = sampleAt(tr, age);
      if (v < bestV || (maxV != null && v > maxV)) continue;
      if (v < sampleAt(tr, age - 1) || v < sampleAt(tr, age + 1)) continue;
      var x = xFromAge(tr, age, g);
      if (inErase(x, g) || x < 8 || x > g.w - 8) continue;
      bestV = v;
      bestAge = age;
      if (minV > 0.55) break;
    }
    return bestAge;
  }
  function samplesPerMs(tr, g, qrsAge) {
    var beat = window.EcgLive && EcgLive.beat ? EcgLive.beat() : { rr: 857 };
    var rr = Math.max(300, beat.rr || 857);
    var prev = newestPeak(tr, g, 0.62, null, qrsAge + 24, null);
    if (prev > qrsAge + 24) return clamp((prev - qrsAge) / rr, 0.08, 0.4);
    return 0.2;
  }
  function waveAim(kind) {
    var tr = window.EcgLive && EcgLive.leadTrace ? EcgLive.leadTrace() : null;
    var wrap = tr && tr.ww ? tr.ww : ($('w2') || $('p12w_IIr') || $('p12w_II'));
    var box = rectOf(wrap);
    if (!box) return heartAim('heart');
    var h = (tr && tr.h) || box.height;
    var cx = box.left + box.width * 0.62;
    var cy = box.top + box.height * 0.46;
    if (tr && tr.wh > 40 && tr.w > 8) {
      var g = traceGeom(tr);
      var qrsAge = newestPeak(tr, g, 0.62, null, 0, null);
      if (qrsAge >= 0) {
        var age = qrsAge;
        var spm = samplesPerMs(tr, g, qrsAge);
        var beat = window.EcgLive && EcgLive.beat ? EcgLive.beat() : { pr: 160, qt: 400 };
        if (kind === 'p') {
          var pFrom = qrsAge + Math.round((beat.pr || 160) * 0.35 * spm);
          var pTo = qrsAge + Math.round(((beat.pr || 160) + 40) * spm);
          var pAge = newestPeak(tr, g, 0.08, 0.55, pFrom, pTo);
          age = pAge >= 0 ? pAge : qrsAge + Math.round((beat.pr || 160) * 0.7 * spm);
        } else if (kind === 't') {
          var tFrom = Math.max(0, qrsAge - Math.round((beat.qt || 400) * 0.95 * spm));
          var tTo = Math.max(0, qrsAge - Math.round((beat.qrs || 80) * 1.4 * spm));
          var tAge = newestPeak(tr, g, 0.08, 0.62, tFrom, tTo);
          if (tAge < 0) {
            var prev = newestPeak(tr, g, 0.62, null, qrsAge + Math.round(180 * spm), null);
            if (prev >= 0) {
              tAge = newestPeak(tr, g, 0.08, 0.62, Math.max(0, prev - Math.round((beat.qt || 400) * 0.95 * spm)), Math.max(0, prev - Math.round((beat.qrs || 80) * 1.4 * spm)));
            }
          }
          age = tAge >= 0 ? tAge : Math.max(0, qrsAge - Math.round((beat.qt || 400) * 0.45 * spm));
        }
        cx = box.left + xFromAge(tr, age, g) * (box.width / Math.max(1, tr.w || box.width));
        var v = sampleAt(tr, age);
        var scaleY = box.height / Math.max(1, tr.h || box.height);
        cy = box.top + (tr.h * 0.5 - v * tr.h * 0.38) * scaleY;
      }
    }
    var r = clamp(Math.max(h * 0.16, 16), 16, Math.min(24, Math.min(window.innerWidth, window.innerHeight) * 0.07));
    return { x: cx, y: cy, r: r, tag: kind === 'p' ? 'P' : kind === 'qrs' ? 'QRS' : 'T' };
  }

  function haemoAim() {
    var read = rectOf($('loadRead'));
    var bar = rectOf($('loadBar'));
    var bp = rectOf($('vBP')) || rectOf($('vBP12')) || rectOf($('mBPv'));
    var b = (read && read.width > 40) ? read : ((bar && bar.height > 18 && bar.width > 40) ? bar : bp);
    if (!b) return heartAim('heart');
    var short = window.innerHeight < 520;
    var maxR = short ? 46 : Math.min(72, Math.min(window.innerWidth, window.innerHeight) * 0.16);
    return {
      x: b.left + b.width * (b.width > 220 ? 0.62 : 0.5),
      y: b.top + b.height / 2,
      r: clamp(Math.max(b.height * 0.85, 34), 32, maxR)
    };
  }

  function aimFor(target) {
    if (target === 'p' || target === 'qrs' || target === 't') return waveAim(target);
    if (target === 'atria') return heartAim('atria');
    if (target === 'ventricles' || target === 'refill') return heartAim('ventricles');
    if (target === 'haemo') return haemoAim();
    return heartAim('heart');
  }

  function paintWave(a) {
    if (!waveEl) return;
    if (!a || !a.tag) { waveEl.hidden = true; return; }
    waveEl.hidden = false;
    waveEl.textContent = a.tag;
    waveEl.style.left = a.x + 'px';
    waveEl.style.top = (a.y - a.r) + 'px';
  }

  function aimSpot(force) {
    var line = lineAt(t);
    var wave = line.target === 'p' || line.target === 'qrs' || line.target === 't';
    if (holdAim && !force && wave && frozen) {
      spot.tx = frozen.x; spot.ty = frozen.y; spot.tr = frozen.r;
      paintWave(frozen);
      return;
    }
    var a = aimFor(line.target);
    if (!a) return;
    spot.tx = a.x; spot.ty = a.y; spot.tr = a.r;
    if (wave) frozen = a;
    else frozen = null;
    paintWave(wave ? a : null);
  }

  function snapSpot() {
    spot.x = spot.tx; spot.y = spot.ty; spot.r = spot.tr;
    if (spotEl) {
      spotEl.style.left = (spot.x - spot.r) + 'px';
      spotEl.style.top = (spot.y - spot.r) + 'px';
      spotEl.style.width = (spot.r * 2) + 'px';
      spotEl.style.height = (spot.r * 2) + 'px';
    }
  }

  function settleAim() {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(function () {
      settleTimer = 0;
      if (!open) return;
      aimSpot(true);
      snapSpot();
    }, 340);
  }

  function speak(text) {
    if (muted || !text || !window.speechSynthesis) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      u.pitch = 1;
      u.lang = 'en-GB';
      window.speechSynthesis.speak(u);
      spoken = text;
    } catch (e) { spoken = text; }
  }
  function hush() {
    if (!window.speechSynthesis) return;
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }

  function paintChrome() {
    var line = lineAt(t);
    $('explainKicker').textContent = line.chapter;
    $('explainLine').textContent = line.text;
    $('explainTime').textContent = clock(t) + ' / ' + clock(DUR);
    var seek = $('explainSeek');
    if (seek && document.activeElement !== seek) seek.value = String(Math.round(t * 100));
    var play = $('explainPlay');
    if (play) {
      play.textContent = playing ? '❚❚' : '▶';
      play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    }
    var replay = $('explainReplay');
    if (replay) replay.hidden = !ended;
    var mute = $('explainMute');
    if (mute) {
      mute.textContent = muted ? '🔇' : '🔊';
      mute.setAttribute('aria-pressed', muted ? 'true' : 'false');
      mute.setAttribute('aria-label', muted ? 'Unmute narration' : 'Mute narration');
    }
  }

  function applyScene() {
    var line = lineAt(t);
    var key = (t >= 28 ? 'haemo' : 'live') + ':' + line.target;
    if (window.EcgLive && key !== sceneKey) {
      EcgLive.setPlane('cor');
      EcgLive.setSlow(true);
      EcgLive.setLoadOpen(t >= 28);
      sceneKey = key;
    }
    document.body.classList.toggle('explain-haemo', t >= 28);
    paintChrome();
    if (playing && line.text !== spoken) speak(line.text);
    aimSpot(true);
  }

  function draw(ts) {
    if (!open) return;
    var now = ts || performance.now();
    var dt = lastTs ? Math.min(80, now - lastTs) : 16;
    lastTs = now;
    if (playing) {
      t += dt / 1000;
      if (t >= DUR) {
        t = DUR;
        playing = false;
        ended = true;
        hush();
      }
      applyScene();
    } else {
      paintChrome();
      aimSpot(false);
    }
    var k = 1 - Math.exp(-dt / 90);
    spot.x += (spot.tx - spot.x) * k;
    spot.y += (spot.ty - spot.y) * k;
    spot.r += (spot.tr - spot.r) * k;
    spotEl.style.left = (spot.x - spot.r) + 'px';
    spotEl.style.top = (spot.y - spot.r) + 'px';
    spotEl.style.width = (spot.r * 2) + 'px';
    spotEl.style.height = (spot.r * 2) + 'px';
    raf = requestAnimationFrame(draw);
  }

  function setPlaying(on) {
    playing = !!on && t < DUR;
    holdAim = !playing;
    if (window.EcgLive && EcgLive.setPaused) EcgLive.setPaused(!playing);
    if (playing) {
      ended = false;
      spoken = '';
      frozen = null;
      applyScene();
    } else {
      hush();
      holdAim = true;
      frozen = null;
      aimSpot(true);
      paintChrome();
      settleAim();
    }
  }

  function seek(time, snap) {
    t = clamp(time, 0, DUR);
    ended = t >= DUR;
    if (ended) playing = false;
    spoken = '';
    holdAim = !playing;
    if (window.EcgLive && EcgLive.setPaused) EcgLive.setPaused(!playing);
    applyScene();
    if (snap) snapSpot();
    settleAim();
    if (playing) speak(lineAt(t).text);
  }

  function start() {
    var s = live();
    if (!s || s.quiz) return;
    if (window.EcgLive) EcgLive.closeSettings();
    saved = {
      plane: s.plane,
      slow: s.slow,
      paused: !!s.paused,
      loads: window.EcgLive ? EcgLive.loadOpen() : false,
      rhythm: s.rhythm
    };
    if (s.rhythm && s.rhythm.id !== 'nsr' && window.EcgLive) EcgLive.setRhythmId('nsr');
    if (window.EcgLive && EcgLive.closePhoneSheet) EcgLive.closePhoneSheet();
    else if (document.body.classList.contains('phone-sheet')) document.body.classList.remove('phone-sheet');
    if (window.EcgLive && EcgLive.setPaused) EcgLive.setPaused(false);
    open = true;
    ended = false;
    t = 0;
    muted = false;
    sceneKey = '';
    root.hidden = false;
    document.body.classList.add('explain-on');
    var btn = $('btnExplain');
    if (btn) { btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); }
    applyScene();
    spot.x = spot.tx; spot.y = spot.ty; spot.r = spot.tr;
    lastTs = 0;
    setPlaying(true);
    if (!raf) raf = requestAnimationFrame(draw);
    $('explainPlay').focus({ preventScroll: true });
  }

  function close() {
    if (!open) return;
    open = false;
    playing = false;
    ended = false;
    hush();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    lastTs = 0;
    if (settleTimer) { clearTimeout(settleTimer); settleTimer = 0; }
    root.hidden = true;
    if (waveEl) waveEl.hidden = true;
    frozen = null;
    document.body.classList.remove('explain-on');
    document.body.classList.remove('explain-haemo');
    var btn = $('btnExplain');
    if (btn) { btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); btn.focus({ preventScroll: true }); }
    if (saved && window.EcgLive) {
      if (saved.rhythm && saved.rhythm.id) EcgLive.setRhythmId(saved.rhythm.id);
      EcgLive.setPlane(saved.plane || 'ext');
      EcgLive.setSlow(!!saved.slow);
      if (EcgLive.setPaused) EcgLive.setPaused(!!saved.paused);
      EcgLive.setLoadOpen(!!saved.loads);
    }
    saved = null;
    sceneKey = '';
  }

  function buildTicks() {
    var host = $('explainTicks');
    if (!host) return;
    host.innerHTML = '';
    CHAPTERS.forEach(function (ch) {
      var i = document.createElement('i');
      i.style.left = (ch.t / DUR * 100) + '%';
      i.title = ch.name;
      host.appendChild(i);
    });
  }

  window.initExplain = function () {
    root = $('explainRoot');
    spotEl = $('explainSpot');
    waveEl = $('explainWave');
    var btn = $('btnExplain');
    if (!root || !btn) return;
    buildTicks();
    btn.addEventListener('click', function () { if (open) close(); else start(); });
    $('explainClose').addEventListener('click', close);
    $('explainPlay').addEventListener('click', function () {
      if (ended) { seek(0, true); setPlaying(true); return; }
      setPlaying(!playing);
    });
    $('explainReplay').addEventListener('click', function () { seek(0, true); setPlaying(true); });
    $('explainMute').addEventListener('click', function () {
      muted = !muted;
      if (muted) hush();
      else if (playing) { spoken = ''; speak(lineAt(t).text); }
      paintChrome();
    });
    $('explainSeek').addEventListener('input', function () {
      seek((+$('explainSeek').value) / 100, true);
    });
    document.addEventListener('keydown', function (e) {
      if (!open) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (ended) { seek(0, true); setPlaying(true); }
        else setPlaying(!playing);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seek(t + 2, true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seek(t - 2, true);
      }
    });
    window.addEventListener('resize', function () { if (open) aimSpot(true); });
  };

  window.ExplainTour = {
    isOpen: function () { return open; },
    close: close,
    start: start,
    time: function () { return t; },
    seek: function (sec) { seek(sec, true); },
    pause: function () { setPlaying(false); },
    play: function () { setPlaying(true); },
    playing: function () { return playing; },
    caption: function () { return lineAt(t).text; },
    target: function () { return lineAt(t).target; },
    chapter: function () { return lineAt(t).chapter; }
  };
})();
