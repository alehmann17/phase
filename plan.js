/* Phase: 13-week plan and progression engine. Pure functions, no DOM.
   Three 4-week blocks (three building weeks, one deload), then a test week. */
(function (root) {
  'use strict';

  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const WEEKS = 13;
  const PHASES = {
    build: { name: 'Build', cls: 'build' },
    deload: { name: 'Deload', cls: 'deload' },
    test: { name: 'Test', cls: 'test' },
  };

  function weekInfo(w) {
    const test = w === WEEKS;
    const wib = ((w - 1) % 4) + 1;
    const deload = !test && wib === 4;
    return { w, b: Math.ceil(w / 4), wib, ph: test ? 'test' : deload ? 'deload' : 'build', deload, test, light: test || deload };
  }

  /* Quality run by week. One variable moves at a time.
     th: reps, minutes. vo2: reps, minutes. ron: sets, 30/15 reps per set. */
  const QUALITY = [
    ['th', 4, 5], ['th', 4, 6], ['th', 5, 6], ['th', 3, 6],
    ['vo2', 4, 4], ['vo2', 5, 4], ['vo2', 5, 4], ['th', 3, 6],
    ['ron', 3, 10], ['ron', 3, 12], ['ron', 3, 13], ['th', 3, 6],
    ['test'],
  ];
  const EASY = [45, 50, 55, 40, 55, 60, 65, 45, 65, 70, 75, 45, 40];

  const EFFORT = { main: '2 RIR', comp: '1-2 RIR', iso: '0-1 RIR' };
  const round5 = (x) => Math.round(x / 5) * 5;
  const e1rm = (w, r) => (!w || !r ? null : r <= 1 ? w : w * (1 + r / 30));
  const cooperVO2 = (mi) => (mi ? (mi * 1609.34 - 504.9) / 44.73 : null);

  function run(o) { return Object.assign({ kind: 'run', step: 0, rest: 0 }, o); }

  function qualityRun(wi, st) {
    const t = QUALITY[wi.w - 1];
    const ant = st.ant ? (st.ant - 5) + '-' + (st.ant + 5) + ' bpm' : 'Threshold HR ±5';
    const vo2 = st.maxHR ? Math.round(st.maxHR * 0.9) + '-' + Math.round(st.maxHR * 0.95) + ' bpm' : '90-95% of max HR';
    let title, min, it;
    if (t[0] === 'test') {
      title = 'Threshold Test'; min = 45;
      it = { id: 'anttest', name: 'Threshold Test', kind: 'test', test: 'ant', fields: 'bpm', sets: 3, repTxt: '5 min hard', rest: 60, cue: 'Average bpm for each round' };
    } else if (t[0] === 'th') {
      title = 'Threshold Run'; min = Math.round((t[1] * (t[2] + 2.5) + 17) / 5) * 5;
      it = { id: 'thr', name: 'Threshold Reps', fields: 'mibpm', sets: t[1], repMin: t[2], repTxt: t[2] + ' min', rest: 150, cue: ant + ', 2-3 min easy jog between' };
    } else if (t[0] === 'vo2') {
      title = 'VO2max Intervals'; min = Math.round((t[1] * (t[2] + 3) + 17) / 5) * 5;
      it = { id: 'vo2', name: 'Intervals', fields: 'bpm', bpmLabel: 'peak bpm', sets: t[1], repTxt: t[2] + ' min', rest: 180, cue: vo2 + ', 3 min easy between' };
    } else {
      title = 'VO2max Intervals'; min = 50;
      it = { id: 'ron', name: '30/15 Intervals', fields: 'bpm', bpmLabel: 'peak bpm', sets: t[1], repTxt: t[2] + ' reps', rest: 180, cue: '30 s hard, 15 s easy. ' + vo2 + ' by the end of each set' };
    }
    return {
      title, min, pre: '10 min easy jog at 130-150 bpm first, 5-10 min easy after',
      items: [run(it), run({ id: 'qtotal', name: 'Session Total', fields: 'run', sets: 1, target: min, repTxt: '~' + min + ' min' })],
    };
  }

  function session(w, d, st) {
    st = st || {};
    const wi = weekInfo(w);
    const down = (n) => (wi.light ? Math.max(1, Math.floor(n * 0.67)) : n);
    const lift = (tier, id, name, sets, lo, hi, o) => {
      o = o || {};
      const effort = wi.light ? '3-4 RIR' : w === 1 && tier !== 'main' ? '2 RIR' : EFFORT[tier];
      return Object.assign({ id, name, kind: 'lift', tier, fields: 'wr', lo, hi, step: 5, rest: tier === 'main' ? 180 : tier === 'comp' ? 120 : 75, light: wi.light }, o,
        { sets: down(sets), cue: effort + (o.cue ? '. ' + o.cue : '') });
    };
    const max = (id, name, test) => ({ id, name, kind: 'test', test, fields: 'wr', sets: 1, lo: 3, hi: 3, step: 5, rest: 180, cue: 'Work up to a 3RM. Safeties set' });
    const pair = (ss, a, b) => [Object.assign(a, { ss, rest: 0 }), Object.assign(b, { ss })];
    const day = (title, est, items, o) => Object.assign({ title, kind: 'lift', est, wi, items: number(items) }, o || {});

    switch (d) {
      case 0: return day('Push', wi.light ? 35 : 45, [
        lift('main', 'idb', 'Incline DB Press', 3, 6, 10, { rest: 150, cue: 'Bench at 30° or lower' }),
        lift('comp', 'mcp', 'Machine Chest Press', 3, 8, 12),
        ...pair('a', lift('iso', 'lat', 'Lateral Raise', 3, 12, 20, { cue: 'Stop at shoulder height' }), lift('iso', 'push', 'Tricep Pushdown', 3, 10, 15)),
      ]);
      case 1: {
        const q = qualityRun(wi, st);
        return day(q.title + ' + Pull', q.min + (wi.light ? 35 : 45), [
          ...q.items,
          lift('comp', 'pulld', 'Lat Pulldown', 4, 6, 10, { cue: 'Full stretch at the top' }),
          lift('comp', 'csrow', 'Chest-Supported Row', 3, 8, 12, { cue: 'Elbows tucked, pull to the hips' }),
          lift('iso', 'sapd', 'Straight-Arm Pulldown', 3, 12, 15),
          ...pair('b', lift('iso', 'rdfly', 'Rear Delt Fly', 3, 12, 20), lift('iso', 'curl', 'Bicep Curl', 3, 8, 12)),
        ], { run: true, pre: q.pre });
      }
      case 2: return day('Easy Run', EASY[w - 1], [
        run({ id: 'easy', name: 'Easy Run', fields: 'run', sets: 1, target: EASY[w - 1], repTxt: EASY[w - 1] + ' min', cue: '130-150 bpm' }),
      ], { kind: 'run', run: true });
      case 3: return day('Lower', wi.light ? 40 : 55, [
        wi.test ? max('squat3', 'Squat 3RM', 'squat')
          : lift('main', 'squat', 'Back Squat', 4, 4, 6, { step: 10, start: st.squat1rm ? round5(st.squat1rm * 0.8) : 225, cue: 'Safeties set' }),
        lift('main', 'rdl', 'Romanian Deadlift', 3, 6, 8, { step: 10, rest: 150 }),
        lift('comp', 'bss', 'Bulgarian Split Squat', w < 3 ? 2 : 3, 8, 10, { unit: '/side', rest: 90 }),
        lift('iso', 'lcurl', 'Leg Curl', 3, 10, 15, { cue: 'Seated if the gym has it' }),
      ]);
      case 4: return day('Upper, Lat Focus', wi.light ? 40 : 55, [
        wi.test ? max('bench3', 'Bench 3RM', 'bench')
          : lift('main', 'bench', 'Bench Press', 4, 4, 6, { start: st.bench1rm ? round5(st.bench1rm * 0.8) : 160, cue: 'Safeties set' }),
        lift('comp', 'ngpd', 'Neutral-Grip Pulldown', 3, 8, 12),
        lift('comp', 'msp', 'Machine Shoulder Press', 2, 10, 12, { rest: 90, cue: 'Shoulder pain: lateral raises instead' }),
        lift('iso', 'pullo', 'Machine or Cable Pullover', 3, 10, 15, { cue: 'Stop short of any pinch' }),
        lift('iso', 'oapd', 'Half-Kneeling One-Arm Pulldown', 2, 10, 12, { unit: '/side', rest: 60, cue: 'Elbow to hip' }),
      ]);
      case 5: {
        const arms = [
          ...pair('c', lift('iso', 'idc', 'Incline DB Curl', 3, 8, 12), lift('iso', 'ohext', 'Overhead Cable Extension', 3, 10, 15, { cue: 'Shoulder pain: cross-body extensions' })),
          ...pair('d', lift('iso', 'hcurl', 'Hammer Curl', 3, 8, 12), lift('iso', 'rope', 'Rope Pushdown', 3, 10, 15)),
          lift('iso', 'abw', 'Ab Wheel', 3, 8, 12, { fields: 'r' }),
          ...pair('e', lift('iso', 'vup', 'V-Ups', 3, 10, 15, { wLabel: 'added lb', start: 0 }), lift('iso', 'pallof', 'Pallof Press', 3, 8, 10, { unit: '/side', rest: 60 })),
        ];
        if (!wi.test) return day('Arms + Abs', wi.light ? 30 : 45, arms);
        return day('12-Minute Test + Arms', 65, [
          run({ id: 'cooper', name: '12-Minute Run', kind: 'test', test: 'cooper', fields: 'mibpm', bpmLabel: 'peak bpm', sets: 1, repTxt: '12 min, max distance', cue: 'Hard and steady for 10 min, all-out for the last 2' }),
          ...arms,
        ], { run: true, pre: '10 min easy jog first, 10 min easy after the test' });
      }
      default: return { title: 'Rest', kind: 'off', est: 0, wi, items: [] };
    }
  }

  function number(items) {
    let n = 0, last = null, sub = 0;
    for (const it of items) {
      if (it.ss && it.ss === last) sub++; else { n++; sub = 0; }
      last = it.ss || null;
      it.no = n + (it.ss ? 'ab'[sub] : '');
    }
    return items;
  }

  /* Progression. hist: past working entries for this lift, newest first, deloads left out.
     Each entry is a list of { w, r }. Returns the weight and per-set reps to aim for. */
  function suggest(it, hist) {
    const past = hist.map((s) => s.filter((x) => x && x.r != null)).filter((s) => s.length);
    const fill = (r) => Array.from({ length: it.sets }, (_, i) => (typeof r === 'function' ? r(i) : r));
    const mid = Math.floor((it.lo + it.hi) / 2);
    if (!past.length) return { w: it.start != null ? it.start : null, reps: fill(it.tier === 'main' ? it.lo : mid), dir: 'start', txt: it.start ? 'Start ' + it.start + ' lb' : it.fields === 'r' || it.start === 0 ? null : 'Find your weight' };
    const last = past[0];
    const w = last[last.length - 1].w || 0;
    if (it.light) return { w, reps: fill(it.lo), dir: 'light', txt: null };
    const loaded = it.fields === 'wr';
    const topped = last.length >= Math.min(2, it.sets) && last.every((x) => x.r >= it.hi);
    if (topped) return loaded ? { w: w + it.step, reps: fill(it.lo), dir: 'up', txt: '+' + it.step + ' lb' } : { w, reps: fill(it.hi), dir: 'up', txt: 'Add a 2 s pause' };
    if (loaded && w > it.step && last.filter((x) => x.r < it.lo).length >= 2) return { w: w - it.step, reps: fill(mid), dir: 'down', txt: '−' + it.step + ' lb' };
    const avg = (s) => s.reduce((a, x) => a + x.r, 0) / s.length;
    const top = (s) => Math.max(...s.map((x) => x.w || 0));
    // Main lifts never reset on a plateau: holding strength in a deficit is the goal.
    if (loaded && it.tier !== 'main' && past.length >= 3 && w > it.step && top(past[0]) === top(past[1]) && top(past[1]) === top(past[2]) && avg(past[0]) <= avg(past[1]) && avg(past[1]) <= avg(past[2])) {
      return { w: Math.min(w - it.step, round5(w * 0.9)), reps: fill(mid), dir: 'down', txt: 'Reset 10%' };
    }
    const reps = fill((i) => Math.min(it.hi, Math.max(it.lo, (last[i] || last[last.length - 1]).r + 1)));
    return { w, reps, dir: 'rep', txt: '+1 rep a set' };
  }

  /* Squat or bench down two sessions in a row. */
  function sliding(it, hist) {
    if (it.id !== 'squat' && it.id !== 'bench') return false;
    const best = hist.slice(0, 3).map((s) => Math.max(0, ...s.filter(Boolean).map((x) => e1rm(x.w, x.r) || 0)));
    return best.length === 3 && best[2] > 0 && best[0] < best[1] * 0.99 && best[1] < best[2] * 0.99;
  }

  const api = { DAYS, WEEKS, PHASES, weekInfo, session, suggest, sliding, e1rm, cooperVO2, round5 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Plan = api;
})(typeof window !== 'undefined' ? window : globalThis);
