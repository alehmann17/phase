/* Meals: foods, recipes and daily targets. Pure functions, no DOM. */
(function (root) {
  'use strict';

  /* Per unit: kcal, protein, carbs, fat, fiber g, Ca, Mg, K, Fe, Zn, Na mg, vitamin D IU */
  const FOODS = {
    yog: ['Nonfat Greek yogurt', 'cup', '#c9b8d6', [133, 23.3, 8, 0.9, 0, 250, 25, 320, 0.1, 1.2, 81, 0]],
    oat: ['Dry oats', 'cup', '#cfa873', [304, 10.6, 54, 5.2, 8.2, 42, 110, 290, 3.4, 3, 4, 0]],
    blu: ['Blueberries', 'cup', '#6f6bd8', [84, 1, 21, 0.5, 3.6, 9, 9, 114, 0.4, 0.2, 1, 0]],
    flx: ['Ground flax', 'tbsp', '#a86f3c', [37, 1.3, 2, 3, 1.9, 18, 27, 57, 0.4, 0.3, 2, 0]],
    chi: ['Chia seeds', 'tbsp', '#8f8898', [58, 2, 5, 3.7, 4.1, 76, 40, 49, 0.9, 0.5, 2, 0]],
    wal: ['Walnuts', 'oz', '#9a6b45', [186, 4.4, 3.8, 18.4, 2, 28, 44, 124, 0.8, 0.8, 0, 0]],
    egg: ['Eggs', '', '#f2c230', [71.5, 6.3, 0.4, 4.8, 0, 28, 6, 69, 0.9, 0.65, 71, 41]],
    swe: ['Sweet potato', 'medium', '#f0813a', [112, 2, 26, 0.1, 3.9, 39, 33, 438, 0.8, 0.4, 72, 0]],
    pot: ['Potato', 'medium', '#dfb74f', [164, 4.4, 37, 0.2, 4.5, 26, 49, 897, 1.7, 0.6, 13, 0]],
    gar: ['Garbanzo beans, cooked', 'cup', '#cf9c45', [268, 14.4, 44, 4.4, 12.4, 80, 80, 476, 4.8, 2.4, 12, 0]],
    veg: ['Frozen mixed vegetables', 'g', '#5aa84a', [0.588, 0.0294, 0.118, 0.0035, 0.035, 0.235, 0.22, 1.65, 0.008, 0.004, 0.41, 0]],
    tof: ['Fava bean tofu', 'package', '#b9ad72', [280, 64, 0, 0, 0, 44, 0, 764, 0, 0, 200, 0]],
    chx: ['Chicken breast, raw', 'oz', '#e8a883', [34, 6.4, 0, 0.74, 0, 1.4, 8, 95, 0.1, 0.16, 13, 0]],
    bee: ['90/10 ground beef, raw', 'oz', '#b8503f', [50, 5.7, 0, 2.84, 0, 2.6, 5.6, 91, 0.64, 1.36, 19, 0]],
    sal: ['Farmed Atlantic salmon, raw', 'oz', '#f58070', [59, 5.8, 0, 3.8, 0, 2.6, 7.7, 103, 0.1, 0.1, 17, 125]],
    soc: ['Wild sockeye, raw', 'oz', '#e2543c', [37, 6.3, 0, 1.34, 0, 2.6, 8.6, 104, 0.12, 0.13, 22, 160]],
    oil: ['Olive oil', 'tsp', '#a3a93a', [40, 0, 0, 4.5, 0, 0, 0, 0, 0, 0, 0, 0]],
    cra: ['Imitation crab', 'oz', '#f09a8c', [23.3, 2.7, 3, 0, 0, 0, 0, 100, 0, 0, 137, 0]],
    ban: ['Bananas', '', '#ecd04a', [105, 1.3, 27, 0.4, 3.1, 6, 32, 422, 0.3, 0.18, 1, 0]],
    mul: ['Thorne Basic Nutrients', 'capsules', '', [0, 0, 0, 0, 0, 26, 10, 0, 0, 7.5, 0, 1000]],
    cit: ['Calcium citrate, elemental', 'mg', '', [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]],
  };
  const PROTEINS = {
    chx: { name: 'Chicken breast', oz: 5, oil: 2 },
    bee: { name: '90/10 ground beef', oz: 5, oil: 0 },
    sal: { name: 'Farmed Atlantic salmon', oz: 4.5, oil: 0 },
    soc: { name: 'Wild sockeye', oz: 5, oil: 1 },
  };
  const NAMES = { b: 'Breakfast', r: 'Before and after the run', l: 'Lunch', d: 'Dinner' };
  const MINERALS = [['Fiber', 38, 'g', 4], ['Calcium', 1000, 'mg', 5], ['Magnesium', 400, 'mg', 6], ['Potassium', 3400, 'mg', 7],
    ['Iron', 8, 'mg', 8], ['Zinc', 11, 'mg', 9], ['Vitamin D', 600, 'IU', 11], ['Sodium before salt', 2300, 'mg max', 10]];

  const BREAKFAST = [['yog', 1.5], ['oat', 0.5], ['blu', 1], ['flx', 1], ['chi', 1], ['wal', 0.5], ['egg', 2], ['mul', 2]];
  const BASE = [['swe', 1], ['pot', 1], ['gar', 0.25], ['veg', 85], ['tof', 0.25]];

  const plate = (p) => ({ p, oz: PROTEINS[p].oz, oil: PROTEINS[p].oil, crab: false });
  const defaultPlan = () => ['sal', 'bee', 'sal', 'bee', 'sal', 'bee', 'chx'].map((p) => ({ l: plate('chx'), d: plate(p) }));

  /* k: b breakfast, r run fuel, l lunch, d dinner. m: the plate for lunch or dinner. */
  function items(k, m) {
    if (k === 'b') return BREAKFAST;
    if (k === 'r') return [['ban', 2]];
    const out = [[m.p, m.oz], ['oil', m.oil]].concat(BASE.map(([i, n]) => [i, i === 'pot' && m.crab ? 0.5 : n]));
    if (m.crab) out.push(['cra', 3]);
    if (k === 'd') out.push(['cit', 250]);
    return out;
  }
  const zero = () => Array(12).fill(0);
  const add = (a, b) => a.map((x, j) => x + (b[j] || 0));
  const total = (list) => list.reduce((a, [i, n]) => a.map((x, j) => x + FOODS[i][3][j] * n), zero());
  function targets(st, run) {
    const kcal = run ? st.kcalRun : st.kcal;
    return [kcal, st.protein, Math.max(0, Math.round((kcal - st.protein * 4 - st.fat * 9) / 4)), st.fat];
  }

  const FR = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
  function qty(n) {
    const w = Math.floor(n), f = FR[+(n - w).toFixed(2)];
    return f ? (w || '') + f : String(+n.toFixed(1));
  }
  function amount(i, n) {
    const u = FOODS[i][1];
    return qty(n) + (u ? ' ' + u + (u === 'cup' && n > 1 ? 's' : '') : '');
  }

  const up = Math.ceil;
  const lb = (oz) => up(oz / 4) / 4 + ' lb';
  const BUY = [
    ['chx', lb], ['bee', lb], ['sal', lb], ['soc', lb], ['cra', (n) => n + ' oz'], ['tof', (n) => up(n) + ' packages'], ['egg', (n) => n],
    ['yog', (n) => up(n / 4) + ' tubs, 32 oz'], ['swe', (n) => up(n) + ' medium'], ['pot', (n) => up(n) + ' medium'],
    ['veg', (n) => lb(n / 28.35)], ['blu', (n) => qty(n) + ' cups'], ['ban', (n) => n], ['gar', (n) => up(n / 1.5) + ' cans'],
    ['oat', (n) => qty(n) + ' cups'], ['flx', (n) => n + ' tbsp'], ['chi', (n) => n + ' tbsp'], ['wal', (n) => n + ' oz'], ['oil', (n) => qty(n / 3) + ' tbsp'],
  ];
  function groceries(lists) {
    const s = {};
    for (const list of lists) for (const [i, n] of list) s[i] = (s[i] || 0) + n;
    return BUY.filter(([i]) => s[i]).map(([i, f]) => ({ id: i, name: FOODS[i][0].split(',')[0], amt: String(f(+s[i].toFixed(2))) }));
  }

  const api = { FOODS, PROTEINS, NAMES, MINERALS, plate, defaultPlan, items, total, add, zero, targets, qty, amount, groceries };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Meals = api;
})(typeof window !== 'undefined' ? window : globalThis);
