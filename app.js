/* Phase: in-gym logbook */
(function () {
  'use strict';
  const P = window.Plan;
  const M = window.Meals;
  const KEY = 'phase.v2';
  const WEEKS = P.WEEKS;

  /* ---------- state ---------- */
  const DEFAULT = {
    v: 2,
    settings: { start: '2026-12-28', squat1rm: null, bench1rm: null, ant: null, maxHR: null, kcal: 2225, kcalRun: 2425, protein: 175, fat: 65, sound: true, awake: true },
    food: { plan: M.defaultPlan(), log: {}, shop: {} },
    logs: {}, drafts: {}, notes: {},
    ui: { view: 'train', w: null, d: null, metric: 'squat' },
    garmin: { url: '', key: '', acts: {}, days: {}, zones: null, laps: {}, syncedTo: null, last: null, err: null },
  };
  let S = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        return {
          ...DEFAULT, ...s,
          settings: { ...DEFAULT.settings, ...(s.settings || {}) },
          ui: { ...DEFAULT.ui, ...(s.ui || {}) },
          logs: s.logs || {}, drafts: s.drafts || {}, notes: s.notes || {},
          garmin: { ...DEFAULT.garmin, ...(s.garmin || {}) },
          food: { ...JSON.parse(JSON.stringify(DEFAULT.food)), ...(s.food || {}) },
        };
      }
      const fresh = JSON.parse(JSON.stringify(DEFAULT));
      const old = JSON.parse(localStorage.getItem('phase24.v1') || 'null');
      if (old) {
        // new program, same athlete: keep measured numbers and the watch connection, not the logs
        for (const k of ['squat1rm', 'ant', 'maxHR', 'sound', 'awake']) if (old.settings && old.settings[k] != null) fresh.settings[k] = old.settings[k];
        if (old.garmin) { fresh.garmin.url = old.garmin.url || ''; fresh.garmin.key = old.garmin.key || ''; }
      }
      return fresh;
    } catch (e) { /* fall through */ }
    return JSON.parse(JSON.stringify(DEFAULT));
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage full or blocked */ }
  }

  /* ---------- dates ---------- */
  function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function iso(dt) { return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0'); }
  function addDays(dt, n) { const x = new Date(dt); x.setDate(x.getDate() + n); return x; }
  function sessionDate(w, d) { return addDays(parseDate(S.settings.start), (w - 1) * 7 + d); }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDay = (dt) => MON[dt.getMonth()] + ' ' + dt.getDate();
  function todayPos() {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const diff = Math.round((t - parseDate(S.settings.start)) / 86400000);
    if (diff < 0) return { w: 1, d: 0, before: true };
    if (diff >= WEEKS * 7) return { w: WEEKS, d: 6, after: true };
    return { w: Math.floor(diff / 7) + 1, d: diff % 7 };
  }
  function snapMonday(dt) { const wd = (dt.getDay() + 6) % 7; return addDays(dt, -wd); }

  /* ---------- helpers ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const svgNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs, ...kids) {
    const el = document.createElementNS(svgNS, tag);
    for (const k in attrs || {}) if (attrs[k] != null) el.setAttribute(k, attrs[k]);
    for (const c of kids.flat()) if (c) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
  const fmt = (v) => (v == null ? '' : String(Math.round(v * 10) / 10));
  const fmtF = (f, v) => (v == null ? '' : f === 'mi' ? String(Math.round(v * 100) / 100) : fmt(v));
  const key = (w, d) => iso(sessionDate(w, d)); // logs are filed by date, so they carry across cycles
  const phaseCls = (ph) => (P.PHASES[ph] || P.PHASES.test).cls;

  const sessionFor = (w, d) => P.session(w, d, S.settings);

  /* ---------- history lookups ---------- */
  function history(id, before) {
    return Object.keys(S.logs).filter((k) => k < before).sort().reverse()
      .map((k) => ({ date: k, e: S.logs[k][id] }))
      .filter((x) => x.e && x.e.sets && x.e.sets.some(Boolean));
  }
  function context(it, w, d) {
    const all = history(it.id, key(w, d));
    const prev = all[0] ? { date: all[0].date, sets: all[0].e.sets } : null;
    if (it.kind !== 'lift') return { prev, plan: null, slide: false };
    const work = all.filter((x) => !x.e.light).map((x) => x.e.sets);
    return { prev, plan: P.suggest(it, work), slide: P.sliding(it, work) };
  }
  function defaults(it, ctx, i) {
    if (ctx.plan) return { w: ctx.plan.w, r: ctx.plan.reps[Math.min(i, ctx.plan.reps.length - 1)] };
    if (it.fields === 'wr') return { w: null, r: it.lo };
    if (it.fields === 'run') return { min: it.target || null };
    return {};
  }

  const FIELD = {
    w: { u: 'lb', dec: true }, r: { u: 'reps', step: 1 },
    min: { u: 'min', step: 5 }, mi: { u: 'mi', step: 0.1, dec: true }, bpm: { u: 'bpm', step: 1 },
  };
  const FIELDSETS = { wr: ['w', 'r'], r: ['r'], run: ['min', 'mi', 'bpm'], mibpm: ['mi', 'bpm'], bpm: ['bpm'], tick: [] };
  function fieldLabel(it, f) {
    if (f === 'w' && it.wLabel) return it.wLabel;
    if (f === 'bpm' && it.bpmLabel) return it.bpmLabel;
    if (f === 'bpm' && it.fields === 'run') return 'avg bpm';
    if (f === 'bpm') return 'avg bpm';
    return FIELD[f].u;
  }

  function setText(it, x) {
    switch (it.fields) {
      case 'wr': return (x.w ? fmt(x.w) + '×' : '') + (x.r != null ? x.r : '✓');
      case 'r': return x.r != null ? String(x.r) : '✓';
      case 'run': return x.min != null ? x.min + '′' : '✓';
      case 'bpm': return x.bpm != null ? String(x.bpm) : '✓';
      case 'mibpm': return x.mi != null ? fmtF('mi', x.mi) + ' mi' : x.bpm != null ? x.bpm + ' bpm' : '✓';
      default: return '✓';
    }
  }

  function rxText(it) {
    let reps;
    if (it.repTxt) reps = it.repTxt;
    else if (it.lo == null) reps = '';
    else if (it.lo === it.hi) reps = String(it.lo);
    else reps = it.lo + '-' + it.hi;
    if (it.fields === 'run' || (it.sets === 1 && it.repTxt)) return reps;
    return (it.sets > 1 || it.fields !== 'tick' ? it.sets + ' × ' : '') + reps + (it.unit || '');
  }

  /* ---------- logging ---------- */
  function logSet(it, w, d, i, values) {
    const k = key(w, d);
    S.logs[k] = S.logs[k] || {};
    const e = S.logs[k][it.id] = S.logs[k][it.id] || { sets: [] };
    if (it.light) e.light = 1;
    if (it.repMin) e.repMin = it.repMin;
    const entry = { t: Date.now() };
    for (const f of FIELDSETS[it.fields]) entry[f] = num(values[f]);
    e.sets[i] = entry;
    applyTests(it, e);
    save();
  }
  function clearSet(it, w, d, i) {
    const e = S.logs[key(w, d)] && S.logs[key(w, d)][it.id];
    if (!e) return;
    e.sets[i] = null;
    while (e.sets.length && !e.sets[e.sets.length - 1]) e.sets.pop();
    if (!e.sets.length) delete S.logs[key(w, d)][it.id];
    applyTests(it, e);
    save();
  }
  function applyTests(it, e) {
    const sets = (e.sets || []).filter(Boolean);
    if (!it.test || !sets.length) return;
    if (it.test === 'squat') {
      const best = Math.max(...sets.map((x) => P.e1rm(x.w, x.r) || 0));
      if (best > 0) S.settings.squat1rm = Math.round(best);
    } else if (it.test === 'bench') {
      const best = Math.max(...sets.map((x) => P.e1rm(x.w, x.r) || 0));
      if (best > 0) S.settings.bench1rm = Math.round(best);
    } else if (it.test === 'ant') {
      const v = sets.map((x) => x.bpm).filter((x) => x != null);
      if (v.length) S.settings.ant = Math.round(v.reduce((a, b) => a + b, 0) / v.length);
    }
  }
  function dayProgress(w, d) {
    const sess = P.session(w, d, S.settings);
    if (sess.kind === 'off') return null;
    const L = S.logs[key(w, d)] || {};
    let total = 0, done = 0;
    for (const it of sess.items) {
      total += it.sets;
      const e = L[it.id];
      if (e) done += Math.min(it.sets, e.sets.filter(Boolean).length);
    }
    return { total, done, frac: total ? done / total : 0 };
  }

  /* ---------- rest timer ---------- */
  let timer = null, timerTick = null, audioCtx = null;
  function unlockAudio() {
    if (!S.settings.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { /* no audio */ }
  }
  function beep() {
    if (!S.settings.sound || !audioCtx) return;
    try {
      [0, 0.22].forEach((t) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.frequency.value = 880; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, audioCtx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.35, audioCtx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + t + 0.18);
        o.connect(g).connect(audioCtx.destination);
        o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.2);
      });
    } catch (e) { /* ignore */ }
  }
  function startTimer(sec, label) {
    if (!sec) return;
    timer = { end: Date.now() + sec * 1000, total: sec, label, done: false };
    runTimer();
  }
  function runTimer() {
    clearInterval(timerTick);
    paintTimer();
    timerTick = setInterval(paintTimer, 250);
  }
  function stopTimer() { timer = null; clearInterval(timerTick); paintTimer(); }
  function paintTimer() {
    const bar = document.getElementById('timer');
    if (!bar) return;
    if (!timer) { bar.hidden = true; return; }
    const left = Math.ceil((timer.end - Date.now()) / 1000);
    if (left <= 0 && !timer.done) {
      timer.done = true;
      beep();
      try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { /* ignore */ }
      setTimeout(() => { if (timer && timer.done) stopTimer(); }, 4000);
    }
    bar.hidden = false;
    bar.classList.toggle('go', left <= 0);
    const t = Math.max(0, left);
    bar.querySelector('.t-time').textContent = left <= 0 ? 'Go' : Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    bar.querySelector('.t-label').textContent = timer.label;
    bar.querySelector('.t-fill').style.transform = 'scaleX(' + Math.max(0, Math.min(1, 1 - (timer.end - Date.now()) / (timer.total * 1000))) + ')';
  }

  /* ---------- wake lock ---------- */
  let wakeLock = null;
  async function keepAwake() {
    if (!S.settings.awake || S.ui.view !== 'train' || document.visibilityState !== 'visible') {
      if (wakeLock) { try { await wakeLock.release(); } catch (e) { /* ignore */ } wakeLock = null; }
      return;
    }
    if (wakeLock || !('wakeLock' in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => { keepAwake(); if (timer) paintTimer(); });

  /* ---------- block glyph: where this week sits ---------- */
  function blockGlyph(wi) {
    const hs = wi.test ? [18] : [8, 13, 18, 5];
    return s('svg', { class: 'glyph ' + phaseCls(wi.ph), viewBox: '0 0 34 20', width: 34, height: 20, 'aria-hidden': 'true' },
      hs.map((y, i) => s('rect', { x: i * 9, y: 20 - y, width: 6, height: y, rx: 2, class: wi.test || i === wi.wib - 1 ? 'g-on' : 'g-off' })));
  }

  /* ---------- views ---------- */
  const app = document.getElementById('app');

  function render() {
    const y = window.scrollY;
    app.replaceChildren();
    if (S.ui.view === 'train') app.append(trainHeader(), trainView());
    else if (S.ui.view === 'meals') app.append(mealsView());
    else if (S.ui.view === 'progress') app.append(progressView());
    else app.append(settingsView());
    app.append(timerBar(), tabBar());
    paintTimer();
    keepAwake();
    if (renderKeepScroll) window.scrollTo(0, y);
    renderKeepScroll = true;
  }
  let renderKeepScroll = true;
  function go(view) { S.ui.view = view; save(); renderKeepScroll = false; render(); window.scrollTo(0, 0); }

  function ensurePos() {
    if (S.ui.w == null || S.ui.d == null) { const t = todayPos(); S.ui.w = t.w; S.ui.d = t.d; }
  }
  function goSession(w, d) {
    S.ui.w = Math.min(WEEKS, Math.max(1, w)); S.ui.d = d; S.ui.view = 'train';
    save(); renderKeepScroll = false; render(); window.scrollTo(0, 0);
  }

  function trainHeader() {
    ensurePos();
    const w = S.ui.w, wi = P.weekInfo(w);
    const t = todayPos();
    const monday = sessionDate(w, 0), sunday = sessionDate(w, 6);
    const range = fmtDay(monday) + ' to ' + (monday.getMonth() === sunday.getMonth() ? sunday.getDate() : fmtDay(sunday));
    const isToday = (dd) => !t.before && !t.after && t.w === w && t.d === dd;
    const onToday = !t.before && !t.after && t.w === w && t.d === S.ui.d;

    const days = P.DAYS.map((name, dd) => {
      const pr = dayProgress(w, dd);
      const frac = pr ? pr.frac : 0;
      return h('button', {
        class: 'day' + (dd === S.ui.d ? ' on' : '') + (isToday(dd) ? ' today' : '') + (pr ? '' : ' rest') + (frac >= 1 ? ' full' : ''),
        style: '--p:' + Math.round(frac * 100),
        onclick: () => { S.ui.d = dd; save(); renderKeepScroll = false; render(); window.scrollTo(0, 0); },
        'aria-label': name + ' ' + fmtDay(sessionDate(w, dd)),
      }, h('span', { class: 'day-n' }, name.slice(0, 1)), h('span', { class: 'day-ring' }, h('span', null, sessionDate(w, dd).getDate())));
    });

    return h('header', { class: 'top ' + phaseCls(wi.ph) },
      h('div', { class: 'wk-row' },
        h('button', { class: 'nav', 'aria-label': 'Previous week', disabled: w <= 1, onclick: () => goSession(w - 1, S.ui.d) }, chevron(-1)),
        h('div', { class: 'wk' },
          h('div', { class: 'wk-title' }, h('span', { class: 'wk-num' }, 'Week ' + w), blockGlyph(wi)),
          h('div', { class: 'wk-sub' },
            h('span', { class: 'ph-name' }, P.PHASES[wi.ph].name),
            !wi.test ? h('span', { class: 'wk-range' }, 'Block ' + wi.b) : null,
            h('span', { class: 'wk-range' }, range))),
        !onToday && !t.after && !t.before ? h('button', { class: 'today-btn', onclick: () => goSession(t.w, t.d) }, 'Today') : null,
        h('button', { class: 'nav', 'aria-label': 'Next week', disabled: w >= WEEKS, onclick: () => goSession(w + 1, S.ui.d) }, chevron(1))),
      h('nav', { class: 'days' }, days));
  }
  function chevron(dir) {
    return s('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true' },
      s('path', { d: dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }

  /* ---------- Garmin ---------- */
  const G = window.Garmin;
  const gcfg = () => ({ url: S.garmin.url, key: S.garmin.key });
  const gReady = () => !!(S.garmin.url && S.garmin.key);
  let syncing = false;

  async function garminSync(manual) {
    if (!gReady() || syncing) return;
    syncing = true;
    if (manual) render();
    try {
      const floor = iso(addDays(parseDate(S.settings.start), -10));
      const today = iso(new Date());
      const r = await G.sync(gcfg(), S.garmin, { today, floor });
      S.garmin.err = r.errors.length ? 'Some data failed: ' + r.errors.join(', ') : null;
      if (manual) flash(r.errors.length ? S.garmin.err : 'Synced');
    } catch (e) {
      S.garmin.err = e.message || 'Sync failed';
      if (manual) flash(S.garmin.err);
    }
    syncing = false;
    save();
    render();
  }
  function maybeSync() {
    if (gReady() && (!S.garmin.last || Date.now() - S.garmin.last > 20 * 60 * 1000)) garminSync(false);
  }

  function garminCard(sess, w, d) {
    if (!sess.run || !gReady()) return null;
    const date = iso(sessionDate(w, d));
    const act = G.activityFor(S.garmin, date);
    if (!act) return null;
    const parts = [act.name || act.type.replace(/_/g, ' ')];
    if (act.dur) parts.push(Math.round(act.dur / 60) + ' min');
    if (act.dist) parts.push((act.dist / 1609.344).toFixed(2) + ' mi');
    if (act.avgHR) parts.push(Math.round(act.avgHR) + ' bpm avg');
    if (act.maxHR) parts.push(act.maxHR + ' max');
    const btn = h('button', { class: 'primary-btn g-fill' }, 'Fill from Garmin');
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = 'Filling…';
      try {
        let ls = null;
        if (G.needsLaps(sess.items)) {
          ls = S.garmin.laps[act.id];
          if (!ls) { ls = await G.laps(gcfg(), act.id); S.garmin.laps[act.id] = ls; }
        }
        const fill = G.fillFor(sess.items, act, ls);
        let n = 0;
        for (const it of sess.items) {
          const rows = fill[it.id];
          if (!rows) continue;
          const L = (S.logs[key(w, d)] || {})[it.id];
          rows.slice(0, it.sets).forEach((v, i) => { if (!(L && L.sets[i])) { logSet(it, w, d, i, v); n++; } });
        }
        const missing = sess.items.filter((it) => it.kind !== 'lift' && !fill[it.id]).map((it) => it.name);
        flash(n ? (missing.length ? 'Filled. No laps found for ' + missing.join(', ') : 'Filled from Garmin') : missing.length ? 'No matching laps in this activity' : 'Already filled');
      } catch (e) {
        flash(e.message || 'Garmin download failed');
      }
      render();
    });
    return h('section', { class: 'garmin' },
      h('div', { class: 'g-head' }, h('span', { class: 'g-src' }, 'Garmin'), h('span', { class: 'g-when' }, act.time || '')),
      h('p', { class: 'g-line' }, parts.join(', ')),
      act.aTE ? h('p', { class: 'g-sub' }, 'Training effect ' + act.aTE.toFixed(1) + ' aerobic, ' + (act.anTE || 0).toFixed(1) + ' anaerobic') : null,
      btn);
  }

  function readinessStrip(sess, w, d) {
    if (!gReady()) return null;
    const hard = (sess.kind === 'lift') || (d === 1);
    if (!hard) return null;
    const date = iso(sessionDate(w, d));
    const r = G.readiness(S.garmin.days, date);
    if (!r) return null;
    const x = r.d;
    const cell = (label, val, flag) => h('div', { class: 'rd-cell' + (flag ? ' flag' : '') }, h('span', { class: 'rd-label' }, label), h('span', { class: 'rd-val' }, val));
    const status = x.hrvStatus ? x.hrvStatus.charAt(0) + x.hrvStatus.slice(1).toLowerCase() : '';
    const cells = [
      cell('HRV', x.hrv != null ? x.hrv + (status ? ' ' + status.toLowerCase() : '') : '–', r.flags.includes('hrv')),
      cell('Resting HR', x.rhr != null ? x.rhr + (r.rhrAvg ? ' (avg ' + r.rhrAvg + ')' : '') : '–', r.flags.includes('rhr')),
      cell('Sleep', x.sleepS != null ? Math.floor(x.sleepS / 3600) + ':' + String(Math.round((x.sleepS % 3600) / 60)).padStart(2, '0') : '–', r.flags.includes('sleep')),
    ];
    let advice = null;
    if (r.flags.length) {
      advice = d === 1
        ? 'Run easy for 30 min instead, and drop one set from each lift.'
        : 'Drop one set from each lift today.';
    }
    return h('section', { class: 'readiness' + (r.flags.length ? ' warn' : '') },
      h('div', { class: 'rd-row' }, cells),
      advice ? h('p', { class: 'rd-advice' }, advice) : null);
  }

  function trainView() {
    const w = S.ui.w, d = S.ui.d;
    const sess = sessionFor(w, d);
    const main = h('main', { class: 'train ' + phaseCls(sess.wi.ph) });
    if (todayPos().after) main.append(h('section', { class: 'next-cycle' }, h('button', { class: 'primary-btn', onclick: nextCycle }, 'Start next cycle')));

    if (sess.kind === 'off') {
      const hasNext = w < WEEKS || d < 6;
      const nw = d === 6 ? w + 1 : w, nd = d === 6 ? 0 : d + 1;
      main.append(h('section', { class: 'rest-day' },
        h('h1', null, 'Rest'),
        hasNext ? h('button', { class: 'ghost', onclick: () => goSession(nw, nd) }, 'Next: ' + sessionFor(nw, nd).title) : null));
      return main;
    }

    main.append(h('section', { class: 'sess-head' },
      h('div', null,
        h('h1', null, sess.title),
        h('p', { class: 'sess-meta' }, fmtDay(sessionDate(w, d)) + ', about ' + sess.est + ' min'))));


    const rd = readinessStrip(sess, w, d);
    if (rd) main.append(rd);
    const gc = garminCard(sess, w, d);
    if (gc) main.append(gc);

    if (sess.pre) main.append(h('p', { class: 'pre' }, sess.pre));
    else if (sess.kind === 'lift') {
      main.append(h('details', { class: 'warm' },
        h('summary', null, 'Warm-up, 8 min'),
        h('p', null, 'CARs for shoulders, hips, spine and ankles. World\'s greatest stretch ×2 per side. Deep squat hold with T-spine rotation, 45-60 s.')));
    }

    // group supersets
    const groups = [];
    for (const it of sess.items) {
      const g = groups[groups.length - 1];
      if (it.ss && g && g.ss === it.ss) g.items.push(it);
      else groups.push({ ss: it.ss || null, items: [it] });
    }
    const list = h('div', { class: 'list' });
    for (const g of groups) {
      if (g.items.length > 1) {
        list.append(h('section', { class: 'ss' }, g.items.map((it, j) => exRow(it, w, d, j < g.items.length - 1))));
      } else list.append(exRow(g.items[0], w, d, false));
    }
    main.append(list);

    if (sess.kind === 'lift') main.append(h('p', { class: 'cool' }, 'Cool-down: nasal-breathing walk until HR is under 100.'));

    const k = key(w, d);
    const note = h('textarea', { class: 'note', rows: 2, placeholder: 'Notes', 'aria-label': 'Session notes' });
    note.value = S.notes[k] || '';
    let nt;
    note.addEventListener('input', () => { clearTimeout(nt); nt = setTimeout(() => { if (note.value) S.notes[k] = note.value; else delete S.notes[k]; save(); }, 300); });
    main.append(note);
    return main;
  }

  function exRow(it, w, d, holdRest) {
    const ctx = context(it, w, d);
    const k = key(w, d);
    const saved = S.drafts[k] && S.drafts[k][it.id];
    const dr = saved && saved.rows ? saved : { rows: {}, touched: {} };
    const commit = () => { S.drafts[k] = S.drafts[k] || {}; S.drafts[k][it.id] = dr; save(); };
    const L = S.logs[k] || {};
    const logged = (L[it.id] && L[it.id].sets) || [];
    const fields = FIELDSETS[it.fields];

    const head = h('div', { class: 'ex-head' },
      h('span', { class: 'ex-no' }, it.no),
      h('div', { class: 'ex-title' },
        h('h2', null, it.name),
        h('div', { class: 'rx' },
          h('span', { class: 'rx-main' }, rxText(it)),
          ctx.plan && ctx.plan.txt ? h('span', { class: 'cue ' + ctx.plan.dir }, ctx.plan.txt) : null)));

    const row = h('article', { class: 'ex' + (it.tier === 'main' ? ' primary' : '') }, head);
    if (it.cue) row.append(h('p', { class: 'ex-cue' }, it.cue));
    if (ctx.slide) row.append(h('p', { class: 'ex-warn' }, 'Down two sessions in a row. Raise daily calories by 75'));
    const peaks = ['cooper', 'vo2', 'ron'].includes(it.id) ? logged.filter(Boolean).map((x) => x.bpm || 0) : [];
    const peak = peaks.length ? Math.max(...peaks) : 0;
    if (peak > 0 && peak !== S.settings.maxHR && (!S.settings.maxHR || peak > S.settings.maxHR)) {
      row.append(h('button', { class: 'suggest', onclick: () => { S.settings.maxHR = peak; save(); flash('Max HR set to ' + peak); render(); } }, 'Set max HR to ' + peak));
    }
    if (it.id === 'easy' && logged[0] && logged[0].bpm > 150) {
      row.append(h('p', { class: 'ex-warn' }, 'Averaged ' + logged[0].bpm + ' bpm, above the 150 ceiling'));
    }

    // set table: every set visible with its own values
    const showLast = !!ctx.prev && fields.length < 3;
    const cols = '24px' + ' minmax(0,1fr)'.repeat(fields.length) + (showLast ? ' 64px' : '') + ' 44px';
    const table = h('div', { class: 'sets-table', style: 'grid-template-columns:' + cols });
    if (fields.length) {
      table.append(h('span', { class: 'st-h' }, 'Set'));
      fields.forEach((f) => table.append(h('span', { class: 'st-h' }, fieldLabel(it, f))));
      if (showLast) table.append(h('span', { class: 'st-h' }, fmtDay(parseDate(ctx.prev.date))));
      table.append(h('span'));
    }
    const count = Math.max(it.sets, logged.length);
    const firstEmpty = Array.from({ length: count }, (_, i) => i).find((i) => !logged[i]);
    const refs = [];
    const valuesFor = (i) => (logged[i] ? logged[i] : Object.assign({}, defaults(it, ctx, i), dr.rows[i] || {}));

    for (let i = 0; i < count; i++) {
      const done = !!logged[i];
      const v = valuesFor(i);
      refs[i] = {};
      const cls = 'st-cell' + (done ? ' done' : '');
      table.append(h('span', { class: cls + ' st-no' }, String(i + 1)));
      for (const f of fields) {
        const input = h('input', {
          type: 'text', inputmode: FIELD[f].dec ? 'decimal' : 'numeric', class: 'st-in',
          autocomplete: 'off', 'aria-label': 'Set ' + (i + 1) + ' ' + fieldLabel(it, f), placeholder: '–',
        });
        input.value = fmtF(f, v[f]);
        input.addEventListener('focus', () => input.select());
        input.addEventListener('input', () => {
          const val = num(input.value.replace(',', '.'));
          const e = S.logs[k] && S.logs[k][it.id];
          if (e && e.sets[i]) { e.sets[i][f] = val; applyTests(it, e); save(); return; }
          dr.rows[i] = dr.rows[i] || {}; dr.rows[i][f] = val;
          dr.touched[i] = dr.touched[i] || {}; dr.touched[i][f] = 1;
          // carry the new value forward to later sets you haven't touched
          for (let j = i + 1; f === 'w' && j < count; j++) {
            if ((e && e.sets[j]) || (dr.touched[j] && dr.touched[j][f])) continue;
            dr.rows[j] = dr.rows[j] || {}; dr.rows[j][f] = val;
            if (refs[j] && refs[j][f]) refs[j][f].value = fmtF(f, val);
          }
          commit();
        });
        refs[i][f] = input;
        table.append(h('span', { class: cls }, input));
      }
      if (showLast) {
        const px = ctx.prev.sets[i];
        table.append(h('span', { class: cls + ' st-last' }, px ? setText(it, px) : ''));
      }
      table.append(h('span', { class: cls + ' st-chk' },
        h('button', {
          class: 'chk' + (done ? ' on' : i === firstEmpty ? ' next' : ''),
          'aria-label': (done ? 'Undo set ' : 'Log set ') + (i + 1),
          'aria-pressed': String(done),
          onclick: () => {
            if (done) { clearSet(it, w, d, i); render(); return; }
            unlockAudio();
            logSet(it, w, d, i, valuesFor(i));
            if (!holdRest && it.rest) startTimer(it.rest, it.name);
            render();
          },
        }, s('svg', { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true' },
          s('path', { d: 'M5 12.5l4.5 4.5L19 7.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })))));
    }
    if (ctx.prev && !showLast) {
      row.append(h('p', { class: 'ex-last' }, h('span', null, 'Last, ' + fmtDay(parseDate(ctx.prev.date))), ' ' + ctx.prev.sets.filter(Boolean).map((x) => setText(it, x)).join('  ')));
    }
    row.append(table);
    return row;
  }

  /* ---------- timer + tabs ---------- */
  function timerBar() {
    return h('div', { id: 'timer', class: 'timer', hidden: true },
      h('div', { class: 't-fill' }),
      h('div', { class: 't-body' },
        h('span', { class: 't-time' }, ''),
        h('span', { class: 't-label' }, ''),
        h('button', { onclick: () => { if (timer) { timer.end += 30000; timer.total += 30; timer.done = false; paintTimer(); } } }, '+30 s'),
        h('button', { onclick: stopTimer }, 'Skip')));
  }
  function tabBar() {
    const tab = (v, label, path) => h('button', { class: 'tab' + (S.ui.view === v ? ' on' : ''), onclick: () => go(v), 'aria-current': S.ui.view === v ? 'page' : null },
      s('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' }, s('path', { d: path, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })),
      h('span', null, label));
    return h('nav', { class: 'tabs' },
      tab('train', 'Train', 'M3 10v4M6.5 7v10M17.5 7v10M21 10v4M6.5 12h11'),
      tab('meals', 'Meals', 'M7 3v7M4 3v4a3 3 0 0 0 6 0V3M7 10v11M17 21v-7M17 14c-2.5 0-3-2-3-5 0-3.500 1.500-6 3-6z'),
      tab('progress', 'Progress', 'M4 19V5M4 19h16M8 15l4-4 3 3 5-6'),
      tab('settings', 'Settings', 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4'));
  }

  /* ---------- meals ---------- */
  let mealDate = iso(new Date());
  let extraDraft = {};
  const mealDay = (date) => (parseDate(date).getDay() + 6) % 7;
  function foodLog(date) { return S.food.log[date] || { eat: {}, extra: [] }; }
  function editLog(date, fn) {
    const L = S.food.log[date] = S.food.log[date] || { eat: {}, extra: [] };
    fn(L); save(); render();
  }
  function isRunDay(date) {
    const L = foodLog(date);
    if (L.run != null) return L.run;
    const diff = Math.round((parseDate(date) - parseDate(S.settings.start)) / 86400000);
    if (diff < 0 || diff >= WEEKS * 7) return false;
    return P.session(Math.floor(diff / 7) + 1, diff % 7, S.settings).items.some((it) => it.id === 'qtotal');
  }
  // A ticked meal keeps the plate it was ticked with, so later plan changes don't rewrite the log.
  const plateFor = (date, k) => { const e = foodLog(date).eat[k]; return e && e.p ? e : S.food.plan[mealDay(date)][k]; };
  const mealKeys = (date) => (isRunDay(date) ? ['b', 'r', 'l', 'd'] : ['b', 'l', 'd']);
  const mealItems = (date, k) => M.items(k, k === 'l' || k === 'd' ? plateFor(date, k) : null);
  function editPlate(date, k, fn) {
    const m = plateFor(date, k); fn(m); save(); render();
  }
  function foodDay(date) {
    const L = foodLog(date);
    let plan = M.zero(), ate = M.zero();
    for (const k of mealKeys(date)) { const t = M.total(mealItems(date, k)); plan = M.add(plan, t); if (L.eat[k]) ate = M.add(ate, t); }
    for (const x of L.extra) { const t = [x.k, x.p, x.c, x.f]; plan = M.add(plan, t); ate = M.add(ate, t); }
    return { plan, ate, target: M.targets(S.settings, isRunDay(date)) };
  }
  const n0 = (v) => Math.round(v).toLocaleString('en-US');
  const pc = (v, t) => Math.min(100, t ? (v / t) * 100 : 0).toFixed(1) + '%';
  const check = () => s('svg', { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true' },
    s('path', { d: 'M5 12.5l4.5 4.5L19 7.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const macroLine = (t) => n0(t[0]) + ' kcal, ' + n0(t[1]) + ' P, ' + n0(t[2]) + ' C, ' + n0(t[3]) + ' F';

  function mealsView() {
    const date = mealDate, L = foodLog(date), day = foodDay(date), today = iso(new Date());
    const monday = snapMonday(parseDate(date));
    const week = Array.from({ length: 7 }, (_, i) => iso(addDays(monday, i)));
    const shift = (n) => { mealDate = iso(addDays(parseDate(date), n)); render(); };
    const main = h('main', { class: 'meals build' });

    main.append(h('div', { class: 'meal-top' },
      h('h1', { class: 'page-title' }, 'Meals'),
      date !== today ? h('button', { class: 'today-btn', onclick: () => { mealDate = today; render(); } }, 'Today') : null,
      h('button', { class: 'nav', 'aria-label': 'Previous week', onclick: () => shift(-7) }, chevron(-1)),
      h('button', { class: 'nav', 'aria-label': 'Next week', onclick: () => shift(7) }, chevron(1))));
    main.append(h('nav', { class: 'days meal-days' }, week.map((dt, i) => {
      const x = foodDay(dt), fr = x.target[0] ? Math.min(1, x.ate[0] / x.target[0]) : 0;
      return h('button', { class: 'day' + (dt === date ? ' on' : '') + (dt === today ? ' today' : '') + (fr >= 0.95 ? ' full' : ''), style: '--p:' + Math.round(fr * 100), 'aria-label': P.DAYS[i] + ' ' + fmtDay(parseDate(dt)), 'aria-pressed': String(dt === date), onclick: () => { mealDate = dt; render(); } },
        h('span', { class: 'day-n' }, P.DAYS[i].slice(0, 1)), h('span', { class: 'day-ring' }, h('span', null, parseDate(dt).getDate())));
    })));

    // totals
    const segs = [];
    for (const k of mealKeys(date)) for (const [i, n] of mealItems(date, k)) {
      const c = M.FOODS[i][3][0] * n;
      if (c > 0) segs.push(h('i', { class: L.eat[k] ? '' : 'off', style: 'flex:' + c.toFixed(1) + ' 0 0;background:' + M.FOODS[i][2] }));
    }
    L.extra.forEach((x) => { if (x.k > 0) segs.push(h('i', { style: 'flex:' + x.k + ' 0 0;background:var(--ink2)' })); });
    main.append(h('section', { class: 'panel' },
      h('div', { class: 'kcal' }, h('b', null, n0(day.ate[0])), h('span', null, 'of ' + n0(day.target[0]) + ' kcal'), h('span', { class: 'kcal-plan' }, 'Plan ' + n0(day.plan[0]))),
      h('div', { class: 'kbar', role: 'img', 'aria-label': 'Planned calories by food' }, segs),
      h('div', { class: 'macros' }, ['Protein', 'Carbs', 'Fat'].map((nm, j) => h('div', null,
        h('span', { class: 'mac-n' }, nm),
        h('span', { class: 'mac-v' }, h('b', null, n0(day.ate[j + 1])), ' / ' + day.target[j + 1] + ' g'),
        h('span', { class: 'mbar' }, h('u', { style: 'width:' + pc(day.ate[j + 1], day.target[j + 1]) })),
        h('span', { class: 'mac-p' }, 'Plan ' + n0(day.plan[j + 1]))))),
      h('label', { class: 'row' }, h('span', { class: 'row-label' }, 'Quality run day'),
        h('input', { type: 'checkbox', class: 'switch', checked: isRunDay(date) ? true : null, onchange: (e) => editLog(date, (x) => { x.run = e.target.checked; if (!x.run) delete x.eat.r; }) }))));

    // meals
    for (const k of mealKeys(date)) {
      const list = mealItems(date, k), on = !!L.eat[k], plated = k === 'l' || k === 'd', m = plated ? plateFor(date, k) : null;
      const stepper = (f, unit, st) => h('span', { class: 'stepper' },
        h('button', { 'aria-label': 'Less ' + unit, onclick: () => editPlate(date, k, (x) => { x[f] = Math.max(0, x[f] - st); }) }, '−'),
        h('b', null, M.qty(m[f]) + ' ' + unit),
        h('button', { 'aria-label': 'More ' + unit, onclick: () => editPlate(date, k, (x) => { x[f] = Math.min(16, x[f] + st); }) }, '+'));
      const card = h('section', { class: 'panel meal' + (on ? ' ate' : '') },
        h('div', { class: 'meal-h' }, h('div', null, h('h2', null, M.NAMES[k]), h('p', null, macroLine(M.total(list)))),
          h('button', { class: 'chk next' + (on ? ' on' : ''), 'aria-label': M.NAMES[k] + ' eaten', 'aria-pressed': String(on), onclick: () => editLog(date, (x) => { if (x.eat[k]) delete x.eat[k]; else x.eat[k] = plated ? { ...m } : true; }) }, check())));
      if (plated) {
        const sel = h('select', { class: 'pick', 'aria-label': M.NAMES[k] + ' protein', onchange: (e) => editPlate(date, k, (x) => { Object.assign(x, M.plate(e.target.value), { crab: x.crab }); }) },
          Object.entries(M.PROTEINS).map(([id, p]) => h('option', { value: id, selected: id === m.p ? true : null }, p.name)));
        card.append(sel);
      }
      card.append(h('ul', { class: 'foods' }, list.map(([i, n]) => h('li', null,
        h('i', { style: M.FOODS[i][2] ? 'background:' + M.FOODS[i][2] : 'border:2px solid var(--ink3)' }), h('span', null, M.FOODS[i][0]),
        plated && i === m.p ? stepper('oz', 'oz', 0.5) : plated && i === 'oil' ? stepper('oil', 'tsp', 1) : h('b', null, M.amount(i, n))))));
      if (plated) card.append(h('label', { class: 'row' }, h('span', { class: 'row-label' }, 'Imitation crab'),
        h('input', { type: 'checkbox', class: 'switch', checked: m.crab ? true : null, onchange: (e) => editPlate(date, k, (x) => { x.crab = e.target.checked; }) })));
      main.append(card);
    }

    // other food
    const field = (f, label, text) => {
      const inp = h('input', { type: 'text', inputmode: text ? 'text' : 'decimal', class: 'txt', 'aria-label': label, placeholder: label, autocomplete: 'off' });
      inp.value = extraDraft[f] || '';
      inp.addEventListener('input', () => { extraDraft[f] = inp.value; });
      return inp;
    };
    const form = h('form', { class: 'extra-form' }, field('n', 'Food', true), field('k', 'kcal'), field('p', 'Protein'), field('c', 'Carbs'), field('f', 'Fat'), h('button', { class: 'ghost' }, 'Add'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = (f) => Math.max(0, num(String(extraDraft[f] || '').replace(',', '.')) || 0);
      if (!v('k')) { flash('Enter calories'); return; }
      const x = { n: (extraDraft.n || '').trim() || 'Other', k: v('k'), p: v('p'), c: v('c'), f: v('f') };
      extraDraft = {};
      editLog(date, (l) => { l.extra.push(x); });
    });
    main.append(h('section', { class: 'panel' }, h('h2', null, 'Other food'),
      L.extra.length ? h('ul', { class: 'foods' }, L.extra.map((x, i) => h('li', null, h('span', null, x.n, h('small', null, macroLine([x.k, x.p, x.c, x.f]))),
        h('button', { class: 'ghost small', 'aria-label': 'Remove ' + x.n, onclick: () => editLog(date, (l) => { l.extra.splice(i, 1); }) }, 'Remove')))) : null, form));

    main.append(h('section', { class: 'panel' }, h('h2', null, 'Minerals and fiber'), h('div', { class: 'mins' }, M.MINERALS.map(([nm, t, u, j]) => {
      const v = day.plan[j], low = j !== 10 && v < t * 0.95;
      return h('div', { class: low ? 'low' : '' }, h('span', null, nm), h('b', null, (j === 8 || j === 9 ? fmt(v) : n0(v)) + ' / ' + n0(t) + ' ' + u), h('span', { class: 'mbar' }, h('u', { style: 'width:' + pc(v, t) })));
    }))));

    // groceries
    const wk = week[0], ticks = S.food.shop[wk] || {};
    const buy = M.groceries(week.flatMap((dt) => mealKeys(dt).map((k) => mealItems(dt, k))));
    main.append(h('section', { class: 'panel' }, h('h2', { class: 'split' }, 'Groceries, ' + fmtDay(monday) + ' to ' + fmtDay(addDays(monday, 6)),
      h('button', { class: 'ghost small', onclick: async () => { try { await navigator.clipboard.writeText(buy.map((b) => b.name + ': ' + b.amt).join('\n')); flash('Copied'); } catch (e) { flash('Copy was blocked'); } } }, 'Copy')),
      h('ul', { class: 'foods shop' }, buy.map((b) => h('li', { class: ticks[b.id] ? 'got' : '' }, h('label', null,
        h('input', { type: 'checkbox', checked: ticks[b.id] ? true : null, onchange: (e) => { (S.food.shop[wk] = S.food.shop[wk] || {})[b.id] = e.target.checked; save(); render(); } }), h('span', null, b.name), h('b', null, b.amt)))))));
    return main;
  }

  /* ---------- progress ---------- */
  const METRICS = [
    ...[['squat', 'Back Squat', ['squat', 'squat3']], ['bench', 'Bench Press', ['bench', 'bench3']], ['rdl', 'RDL', ['rdl']], ['pulld', 'Lat Pulldown', ['pulld']],
      ['idb', 'Incline DB Press', ['idb']], ['csrow', 'Chest-Supported Row', ['csrow']]].map(([id, name, ids]) => ({ id, name, unit: 'lb e1RM', ids, mode: 'e1rm' })),
    { id: 'vo2', name: 'VO2max est.', unit: 'ml/kg/min', ids: ['cooper'], mode: 'cooper' },
    { id: 'thrpace', name: 'Threshold Pace', unit: 'min/mi', ids: ['thr'], mode: 'thrpace', lowerBetter: true },
    { id: 'pace', name: 'Easy Pace', unit: 'min/mi', ids: ['easy'], mode: 'pace', lowerBetter: true },
    { id: 'hrv', name: 'HRV', unit: 'ms, Garmin', mode: 'gday', field: 'hrv' },
    { id: 'rhr', name: 'Resting HR', unit: 'bpm, Garmin', mode: 'gday', field: 'rhr', lowerBetter: true },
  ];
  function series(m) {
    const out = [];
    if (m.mode === 'gday') {
      const first = Object.keys(S.logs).sort()[0] || S.settings.start;
      for (const [date, x] of Object.entries(S.garmin.days || {})) {
        if (x[m.field] == null || date < first) continue;
        out.push({ date, v: x[m.field], detail: m.field === 'hrv' && x.hrvStatus ? x.hrvStatus.toLowerCase() : '' });
      }
      return out.sort((a, b) => (a.date < b.date ? -1 : 1));
    }
    for (const date of Object.keys(S.logs).sort()) {
      const L = S.logs[date];
      for (const id of m.ids) {
        const e = L[id];
        if (!e) continue;
        const sets = e.sets.filter(Boolean);
        if (!sets.length) continue;
        let v = null, detail = '';
        if (m.mode === 'e1rm') {
          let best = null;
          for (const x of sets) { const v1 = P.e1rm(x.w, x.r); if (v1 && (!best || v1 > best.v)) best = { v: v1, x }; }
          if (best) { v = Math.round(best.v); detail = fmt(best.x.w) + ' × ' + best.x.r; }
        } else if (m.mode === 'cooper') {
          const x = sets[0];
          if (x.mi) { v = P.cooperVO2(x.mi); detail = fmt(x.mi) + ' mi' + (x.bpm ? ', peak ' + x.bpm + ' bpm' : ''); }
        } else if (m.mode === 'thrpace') {
          const it = e;
          const withMi = sets.filter((x) => x.mi);
          if (it && it.repMin && withMi.length) {
            v = withMi.reduce((a, x) => a + it.repMin / x.mi, 0) / withMi.length;
            const hr = withMi.map((x) => x.bpm).filter((b) => b != null);
            detail = withMi.length + ' × ' + it.repMin + ' min' + (hr.length ? ', ' + Math.round(hr.reduce((a, b) => a + b, 0) / hr.length) + ' bpm' : '');
          }
        } else if (m.mode === 'pace') {
          const x = sets[0];
          if (x.min && x.mi) { v = x.min / x.mi; detail = x.mi + ' mi in ' + x.min + ' min' + (x.bpm ? ', ' + x.bpm + ' bpm' : ''); }
        }
        if (v != null) out.push({ date, v, light: !!e.light, detail });
      }
    }
    return out;
  }
  const paceTxt = (v) => Math.floor(v) + ':' + String(Math.round((v % 1) * 60)).padStart(2, '0');
  const isPace = (m) => m.mode === 'pace' || m.mode === 'thrpace';
  const valTxt = (m, v) => (isPace(m) ? paceTxt(v) : m.mode === 'cooper' ? fmt(v) : String(Math.round(v)));

  function progressView() {
    ensurePos();
    const main = h('main', { class: 'progress' });
    main.append(h('h1', { class: 'page-title' }, 'Progress'));

    // season grid
    const t = todayPos();
    const grid = h('div', { class: 'season', role: 'grid', 'aria-label': 'Cycle' });
    const phaseRow = h('div', { class: 'season-phases' }, h('span'));
    for (let w = 1; w <= WEEKS; w++) {
      const wi = P.weekInfo(w);
      phaseRow.append(h('span', { class: 'ph-cell ' + phaseCls(wi.ph) , title: 'Week ' + w + ', ' + P.PHASES[wi.ph].name }));
    }
    grid.append(phaseRow);
    for (let d = 0; d < 6; d++) {
      const r = h('div', { class: 'season-row' }, h('span', { class: 'season-day' }, P.DAYS[d].slice(0, 1)));
      for (let w = 1; w <= WEEKS; w++) {
        const pr = dayProgress(w, d);
        const wi = P.weekInfo(w);
        const lvl = !pr || pr.done === 0 ? 0 : pr.frac >= 1 ? 2 : 1;
        r.append(h('button', {
          class: 'cell ' + phaseCls(wi.ph) + ' l' + lvl + (!t.before && !t.after && t.w === w && t.d === d ? ' now' : ''),
          'aria-label': 'Week ' + w + ' ' + P.DAYS[d] + (lvl === 2 ? ', done' : lvl === 1 ? ', partial' : ''),
          onclick: () => goSession(w, d),
        }));
      }
      grid.append(r);
    }
    grid.append(h('div', { class: 'season-axis' }, h('span'), Array.from({ length: WEEKS }, (_, i) => h('span', null, String(i + 1)))));
    main.append(h('section', { class: 'panel' }, h('h2', null, 'Cycle'), grid,
      h('div', { class: 'legend' }, Object.values(P.PHASES).map((p) => h('span', { class: 'lg ' + p.cls }, h('i'), p.name)))));

    // metric chips
    const m = METRICS.find((x) => x.id === S.ui.metric) || METRICS[0];
    const chips = h('div', { class: 'chips', role: 'tablist' }, METRICS.map((mm) => {
      const sr = series(mm);
      const last = sr.length ? valTxt(mm, sr[sr.length - 1].v) : '–';
      return h('button', { class: 'chip' + (mm.id === m.id ? ' on' : ''), role: 'tab', 'aria-selected': String(mm.id === m.id), onclick: () => { S.ui.metric = mm.id; save(); render(); } },
        h('span', { class: 'chip-name' }, mm.name), h('span', { class: 'chip-val' }, last));
    }));
    main.append(chips);

    const sr = series(m);
    const panel = h('section', { class: 'panel' }, h('h2', null, m.name, h('span', { class: 'unit-note' }, m.unit)));
    if (!sr.length) {
      panel.append(h('p', { class: 'empty' }, 'Nothing logged yet.'));
    } else {
      panel.append(chart(m, sr));
      const hist = h('ol', { class: 'hist' });
      sr.slice().reverse().slice(0, 12).forEach((p) => {
        hist.append(h('li', null,
          h('span', { class: 'h-when' }, fmtDay(parseDate(p.date))),
          h('span', { class: 'h-ph ' + (p.light ? 'deload' : 'build') }, p.light ? 'Light' : ''),
          h('span', { class: 'h-val' }, valTxt(m, p.v)),
          h('span', { class: 'h-detail' }, p.detail || '')));
      });
      panel.append(hist);
    }
    main.append(panel);
    return main;
  }

  function chart(m, sr) {
    const W = 340, H = 170, L = 34, R = 10, T = 12, B = 24;
    let lo = Math.min(...sr.map((p) => p.v)), hi = Math.max(...sr.map((p) => p.v));
    if (lo === hi) { const pad = isPace(m) ? 0.5 : Math.max(2, Math.abs(lo) * 0.05); lo -= pad; hi += pad; }
    const padY = (hi - lo) * 0.15; lo -= padY; hi += padY;
    const t0 = parseDate(sr[0].date).getTime(), t1 = parseDate(sr[sr.length - 1].date).getTime();
    const xs = (date) => (t1 === t0 ? (L + W - R) / 2 : L + 6 + ((parseDate(date).getTime() - t0) / (t1 - t0)) * (W - L - R - 12));
    const ys = (v) => (m.lowerBetter ? T + ((v - lo) / (hi - lo)) * (H - T - B) : H - B - ((v - lo) / (hi - lo)) * (H - T - B));
    const svg = s('svg', { class: 'chart', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': m.name + ' over time' });
    for (let i = 0; i <= 2; i++) {
      const v = lo + ((hi - lo) * i) / 2;
      svg.append(s('line', { x1: L, x2: W - R, y1: ys(v), y2: ys(v), class: 'grid' }));
      svg.append(s('text', { x: L - 6, y: ys(v) + 4, class: 'ax', 'text-anchor': 'end' }, valTxt(m, v)));
    }
    (t1 === t0 ? [sr[0]] : [sr[0], sr[sr.length - 1]]).forEach((p, i, a) => svg.append(s('text', { x: xs(p.date), y: H - 6, class: 'ax', 'text-anchor': a.length === 1 ? 'middle' : i ? 'end' : 'start' }, fmtDay(parseDate(p.date)))));
    const px = (p) => xs(p.date);
    svg.append(s('path', { class: 'line', d: sr.map((p, i) => (i ? 'L' : 'M') + px(p).toFixed(1) + ' ' + ys(p.v).toFixed(1)).join(' ') }));
    const readout = h('p', { class: 'readout' });
    const show = (p) => { readout.textContent = fmtDay(parseDate(p.date)) + ': ' + valTxt(m, p.v) + ' ' + m.unit + (p.detail ? ' (' + p.detail + ')' : ''); };
    sr.forEach((p) => {
      const g = s('g', { class: 'pt ' + (p.light ? 'deload' : 'build') });
      g.append(s('circle', { cx: px(p), cy: ys(p.v), r: 4.5, class: 'dot' }));
      g.append(s('rect', { x: px(p) - 7, y: T, width: 14, height: H - T - B, class: 'hit' }));
      g.addEventListener('pointerenter', () => show(p));
      g.addEventListener('click', () => show(p));
      svg.append(g);
    });
    show(sr[sr.length - 1]);
    return h('div', null, svg, readout);
  }

  /* ---------- next cycle ---------- */
  let cycleArmed = 0;
  function nextCycle() {
    const t = todayPos();
    if (!t.after && Date.now() - cycleArmed > 4000) { cycleArmed = Date.now(); flash('Tap again to restart at week 1'); return; }
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const wd = (today.getDay() + 6) % 7;
    S.settings.start = iso(wd === 0 ? today : addDays(today, 7 - wd));
    const n = todayPos(); S.ui.w = n.w; S.ui.d = n.d; S.ui.view = 'train';
    save(); render(); flash('Week 1 starts ' + fmtDay(parseDate(S.settings.start)));
  }

  /* ---------- settings ---------- */
  function settingsView() {
    const st = S.settings;
    const main = h('main', { class: 'settings' });
    main.append(h('h1', { class: 'page-title' }, 'Settings'));

    const numRow = (label, k, unit) => {
      const inp = h('input', { type: 'text', inputmode: 'numeric', class: 'num', placeholder: '–', 'aria-label': label });
      inp.value = st[k] == null ? '' : st[k];
      inp.addEventListener('input', () => { st[k] = num(inp.value); save(); });
      return h('label', { class: 'row' }, h('span', { class: 'row-label' }, label), h('span', { class: 'row-val' }, inp, h('span', { class: 'unit' }, unit)));
    };
    const toggle = (label, k) => h('label', { class: 'row' }, h('span', { class: 'row-label' }, label),
      h('input', { type: 'checkbox', class: 'switch', checked: st[k] ? true : null, onchange: (e) => { st[k] = e.target.checked; save(); keepAwake(); } }));

    const start = h('input', { type: 'date', class: 'date', 'aria-label': 'Plan start' });
    start.value = st.start;
    start.addEventListener('change', () => {
      if (!start.value) return;
      st.start = iso(snapMonday(parseDate(start.value)));
      start.value = st.start; S.ui.w = null; S.ui.d = null; save(); render();
    });
    const end = addDays(parseDate(st.start), WEEKS * 7 - 1);

    main.append(h('section', { class: 'panel' }, h('h2', null, 'Plan'),
      h('label', { class: 'row' }, h('span', { class: 'row-label' }, 'Start (Monday)'), start),
      h('p', { class: 'row-note' }, 'Ends ' + fmtDay(end) + ', ' + end.getFullYear()),
      h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'Next cycle, same weights'), h('button', { class: 'ghost small', onclick: nextCycle }, 'Start'))));

    main.append(h('section', { class: 'panel' }, h('h2', null, 'Maxes'),
      numRow('Squat e1RM', 'squat1rm', 'lb'),
      numRow('Bench e1RM', 'bench1rm', 'lb'),
      numRow('Threshold HR', 'ant', 'bpm'),
      numRow('Max HR', 'maxHR', 'bpm')));

    main.append(h('section', { class: 'panel' }, h('h2', null, 'Daily targets'),
      numRow('Calories', 'kcal', 'kcal'),
      numRow('Calories, quality run day', 'kcalRun', 'kcal'),
      numRow('Protein', 'protein', 'g'),
      numRow('Fat', 'fat', 'g')));

    const gIn = (label, k, type) => {
      const inp = h('input', { type, class: 'txt', 'aria-label': label, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: label === 'Relay URL' ? 'https://…workers.dev' : '' });
      inp.value = S.garmin[k] || '';
      inp.addEventListener('change', () => { S.garmin[k] = inp.value.trim(); S.garmin.last = null; save(); render(); });
      return h('label', { class: 'row col' }, h('span', { class: 'row-label' }, label), inp);
    };
    const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
    const z = S.garmin.zones;
    main.append(h('section', { class: 'panel' }, h('h2', null, 'Garmin'),
      gIn('Relay URL', 'url', 'url'),
      gIn('Relay key', 'key', 'password'),
      z && z.maxHR ? h('div', { class: 'row' + (S.settings.maxHR && Math.abs(z.maxHR - S.settings.maxHR) > 2 ? ' mismatch' : '') },
        h('span', { class: 'row-label' }, 'Watch max HR'), h('span', { class: 'row-static' }, z.maxHR + ' bpm')) : null,
      h('div', { class: 'row' },
        h('span', { class: 'row-label g-status' + (S.garmin.err ? ' err' : '') }, syncing ? 'Syncing…' : S.garmin.err ? S.garmin.err : S.garmin.last ? 'Synced ' + ago(S.garmin.last) : 'Not synced'),
        h('button', { class: 'ghost small', disabled: !gReady() || syncing, onclick: () => garminSync(true) }, 'Sync now'))));

    main.append(h('section', { class: 'panel' }, h('h2', null, 'Gym'),
      toggle('Sound when rest ends', 'sound'),
      toggle('Keep screen on while training', 'awake')));

    const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    file.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!data || data.v !== 2 || typeof data.logs !== 'object') throw new Error('bad');
        S = { ...DEFAULT, ...data, settings: { ...DEFAULT.settings, ...data.settings }, ui: { ...DEFAULT.ui, ...data.ui, view: 'settings' }, drafts: data.drafts || {}, notes: data.notes || {}, food: { ...JSON.parse(JSON.stringify(DEFAULT.food)), ...(data.food || {}) }, garmin: { ...DEFAULT.garmin, ...(data.garmin || {}), url: S.garmin.url, key: S.garmin.key } };
        save(); flash('Backup restored'); render();
      } catch (e) { flash('That file is not a backup from this program'); }
      file.value = '';
    });
    let armed = false;
    const erase = h('button', { class: 'danger wide', onclick: () => {
      if (!armed) { armed = true; erase.textContent = 'Tap again to erase everything'; setTimeout(() => { armed = false; erase.textContent = 'Erase all data'; }, 4000); return; }
      S = JSON.parse(JSON.stringify(DEFAULT)); S.ui.view = 'settings'; save(); flash('All data erased'); render();
    } }, 'Erase all data');

    main.append(h('section', { class: 'panel' }, h('h2', null, 'Backup'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'ghost', onclick: exportData }, 'Export backup'),
        h('button', { class: 'ghost', onclick: () => file.click() }, 'Import backup')), file),
      h('section', { class: 'panel plain' }, erase));
    return main;
  }

  async function exportData() {
    const name = 'phase-backup-' + iso(new Date()) + '.json';
    const blob = new Blob([JSON.stringify({ ...S, garmin: { ...S.garmin, key: '' } }, null, 1)], { type: 'application/json' });
    try {
      const f = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
  }

  function flash(msg) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const el = h('div', { class: 'toast', role: 'status' }, msg);
    document.body.append(el);
    setTimeout(() => el.remove(), 2200);
  }

  /* ---------- boot ---------- */
  ensurePos();
  // reopen on today's session each launch
  { const t = todayPos(); S.ui.w = t.w; S.ui.d = t.d; S.ui.view = 'train'; }
  render();
  maybeSync();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') maybeSync(); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  window.__phase = { get state() { return S; }, render, sync: () => garminSync(true) };
})();
