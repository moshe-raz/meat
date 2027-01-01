// Shared by index.html, hours.html and productivity.html: the clock and the weekly hours per ton.
const HOURS = (() => {
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const span = e => { const s = mins(e.in); let t = mins(e.out); if (t <= s) t += 1440; return [s, t]; }; // past midnight
  const stale = (e, now) => (now || Date.now()) - new Date(e.date + 'T' + e.in) > 16 * 3600000; // forgot to clock out
  const active = (e, now) => e.kind === 'work' && !e.out && !stale(e, now);
  // the break: what was typed, otherwise 30 minutes from 6 hours at work and 15 more from 10 hours
  const autoBreak = m => m >= 600 ? 45 : m >= 360 ? 30 : 0;
  const brk = e => { if (e.brk) return e.brk; if (e.kind !== 'work' || !e.out) return 0; const [s, t] = span(e); return autoBreak(t - s); };
  const worked = e => { if (e.kind !== 'work' || !e.out) return 0; const [s, t] = span(e); return Math.max(0, t - s - brk(e)); };
  // one day's minutes by rate: 8 hours at 100%, the next 2 at 125%, the next 2 at 150%, and after 12 hours 125% again
  const rates = m => { const part = (a, b) => Math.max(0, Math.min(m, b) - a), r = { r100: part(0, 480), r125: part(480, 600) + part(720, Infinity), r150: part(600, 720) }; r.pay = r.r100 + r.r125 * 1.25 + r.r150 * 1.5; return r; };
  // one worker's month. A day off and a holiday are paid as 8 hours; overtime is counted per day
  const PAID_DAY = 480;
  function month(list, w, mon) {
    const mine = list.filter(e => e.w === w && e.date.startsWith(mon)), n = k => mine.filter(e => e.kind === k).length, by = {};
    mine.forEach(e => { if (e.kind === 'work') by[e.date] = (by[e.date] || 0) + worked(e); });
    const s = { m: 0, r100: 0, r125: 0, r150: 0, pay: 0, days: Object.keys(by).length, off: n('off'), holiday: n('holiday'), unpaid: mine.reduce((a, e) => a + (e.unpaid ? worked(e) : 0), 0) };
    Object.values(by).forEach(m => { const r = rates(m); s.m += m; for (const k in r) s[k] += r[k]; });
    s.free = (s.off + s.holiday) * PAID_DAY; s.r100 += s.free; s.pay += s.free; s.total = s.m + s.free;
    return s;
  }
  // ---------- an estimate of one month's net pay ----------
  // monthly income-tax brackets, a credit point, and national insurance (two bands). 2027: the tax is frozen at 2026's; the insurance amounts were not published yet
  const TAX = {
    2025: { br: [[7010, .10], [10060, .14], [16150, .20], [22440, .31], [46690, .35], [60130, .47], [Infinity, .50]], pt: 242, low: 7522, max: 50695 },
    2026: { br: [[7010, .10], [10060, .14], [19000, .20], [25100, .31], [46690, .35], [60130, .47], [Infinity, .50]], pt: 242, low: 7703, max: 51910 },
  };
  // a resident pays national and health insurance; a foreign worker (not a caregiver) only national insurance
  const NI = { il: [.0427, .1217], fw: [.001, .0087] };
  const points = (kind, sex) => (kind === 'fw' ? 1 : 2.25) + (sex === 'f' ? .5 : 0);
  // p: { kind, sex, pts, pens } · v: { type, rate, extra, rent, ins, other } · h: a month() result
  function salary(mon, p, v, h) {
    const y = TAX[Math.max(2025, Math.min(2026, Number(mon.slice(0, 4))))], R = Math.round, n = x => Number(x) || 0;
    const base = R(v.type === 'month' ? n(v.rate) : n(v.rate) * h.r100 / 60), over = v.type === 'month' ? 0 : R(n(v.rate) * (h.r125 * 1.25 + h.r150 * 1.5) / 60), extra = R(n(v.extra)), gross = base + over + extra;
    const pens = p.kind === 'fw' ? 0 : R(base * n(p.pens ?? 6) / 100), credit = Math.min(pens, .07 * Math.min(base, 9700)) * .35; // the tax credit for the pension
    let tax = 0, from = 0; y.br.forEach(([to, r]) => { tax += Math.max(0, Math.min(gross, to) - from) * r; from = to; });
    tax = R(Math.max(0, tax - y.pt * (p.pts ?? points(p.kind, p.sex)) - credit));
    const [a, b] = NI[p.kind === 'fw' ? 'fw' : 'il'], ni = R(Math.min(gross, y.low) * a + Math.max(0, Math.min(gross, y.max) - y.low) * b);
    const rent = R(n(v.rent)), ins = R(n(v.ins)), other = R(n(v.other)), taxes = tax + ni + pens;
    return { base, over, extra, gross, tax, ni, pens, rent, ins, other, taxes, net: gross - taxes - rent - ins - other };
  }
  // an open shift counts up to this moment
  const live = (e, now) => active(e, now) ? (m => m - autoBreak(m))(Math.max(0, Math.floor(((now || Date.now()) - new Date(e.date + 'T' + e.in)) / 60000))) : worked(e);
  // sold on one day: the full sales report if that day is in it, otherwise only the "sold" weighings
  function sold(date, history, weeks) {
    const [y, m, d] = date.split('-').map(Number), u = new Date(Date.UTC(y, m - 1, d)), k = u.getUTCDay();
    u.setUTCDate(u.getUTCDate() - k);
    const wk = (weeks || {})[u.toISOString().slice(0, 10)], vals = ((wk && wk.items) || []).map(i => (i.d || [])[k]).filter(v => v != null);
    if (vals.length) return { kg: vals.reduce((a, v) => a + (Number(v) || 0), 0), full: true };
    const h = (history || []).filter(x => x.date === date && x.type === 'נמכר');
    return h.length ? { kg: h.reduce((a, x) => a + (Number(x.weight) || 0), 0), full: false } : null;
  }
  // newest day first; hpt = hours per ton sold, less is better; only on days whose shifts are all closed and whose sales are known
  function days(list, history, weeks, month, now) {
    const by = {};
    list.forEach(e => { if (e.kind === 'work' && (!month || e.date.startsWith(month))) (by[e.date] = by[e.date] || []).push(e); });
    return Object.keys(by).sort().reverse().map(date => {
      const m = by[date].reduce((a, e) => a + live(e, now), 0), open = by[date].some(e => !e.out), s = sold(date, history, weeks);
      return { date, m, open, people: new Set(by[date].map(e => e.w)).size, kg: s ? s.kg : null, full: !!(s && s.full), hpt: s && s.kg > 0 && !open && m ? (m / 60) / (s.kg / 1000) : null };
    });
  }
  const sum = ds => { const m = ds.reduce((a, d) => a + d.m, 0), kg = ds.reduce((a, d) => a + d.kg, 0); return { m, kg, hpt: (m / 60) / (kg / 1000) }; };
  // report days and partial days are never mixed in one average
  function pick(ds) { const ok = ds.filter(d => d.hpt != null); return ok.some(d => d.full) ? ok.filter(d => d.full) : ok; }
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
  const weekStart = d => { const x = d ? new Date(d) : new Date(); return addDays(iso(x), -x.getDay()); }; // Sunday
  // one week, Sunday to Saturday. The trend compares only weekdays that both weeks have
  function week(list, history, weeks, start, now) {
    const range = s => list.filter(e => e.kind === 'work' && e.date >= s && e.date <= addDays(s, 6));
    const mine = range(start), ds = days(mine, history, weeks, '', now), use = pick(ds), old = days(range(addDays(start, -7)), history, weeks, '', now);
    const pairs = use.map(d => [d, old.find(o => o.date === addDays(d.date, -7) && o.hpt != null && o.full === d.full)]).filter(p => p[1]);
    // each weekday against the same weekday a week earlier
    const byDay = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = ds.find(x => x.date === addDays(start, i)), o = old.find(x => x.date === addDays(start, i - 7)), c = d && d.hpt != null ? d : null, p = o && o.hpt != null ? o : null;
      return { i, cur: c && c.hpt, prev: p && p.hpt, pct: c && p && c.full === p.full ? (p.hpt - c.hpt) / p.hpt * 100 : null }; });
    const a = pairs.length && sum(pairs.map(p => p[0])), b = pairs.length && sum(pairs.map(p => p[1]));
    const by = {}; mine.forEach(e => { const p = by[e.w] = by[e.w] || { w: e.w, m: 0, d: new Set(), now: false }; p.m += live(e, now); p.d.add(e.date); if (active(e, now)) p.now = true; });
    return { byDay, days: ds, total: use.length ? { ...sum(use), full: use[0].full } : null, trend: a ? { n: pairs.length, cur: a.hpt, prev: b.hpt, pct: (b.hpt - a.hpt) / b.hpt * 100 } : null,
      people: Object.values(by).map(p => ({ w: p.w, m: p.m, days: p.d.size, now: p.now })).sort((x, y) => y.m - x.m) };
  }
  // ---------- one branch, several phones ----------
  // hoursLink = { u: address, k: key, b: branch }. Without it everything stays on this phone, as before.
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const link = () => get('hoursLink', null), waiting = () => get('hoursQueue', []);
  const queue = ops => { const l = link(); if (l && l.b) set('hoursQueue', waiting().concat(ops.map(o => ({ ...o, b: l.b, o: Date.now().toString(36) + Math.random().toString(36).slice(2) })))); };
  // ---------- the weekly schedule ----------
  // hoursPlan = { weeks: { sunday: { worker: [7 cells] } }, by: { sunday: who } }; a cell is '07:00-15:30', 'חופש', 'חג' or ''.
  // A week that was not written yet continues the last one before it.
  const plans = () => { const p = get('hoursPlan', null) || {}; return { weeks: p.weeks || {}, by: p.by || {} }; };
  // The row QUOTA holds the hours the department may work that week: a number, or NO_LIMIT for that week only.
  const QUOTA = '#מכסה', NO_LIMIT = 'ללא';
  function plan(week, all) {
    const p = all || plans(), old = Object.keys(p.weeks).filter(w => w <= week).sort().reverse(), from = old[0] || '', rows = {};
    // a day off or a holiday belongs to its own week only: later weeks go back to the usual hours of that day
    const usual = (w, i) => { for (const k of old) { const c = (p.weeks[k][w] || [])[i] || ''; if (c !== 'חופש' && c !== 'חג' && c !== NO_LIMIT) return c; } return ''; };
    Object.keys(from ? p.weeks[from] : {}).forEach(w => { rows[w] = p.weeks[from][w].map((c, i) => from === week ? c : usual(w, i)); });
    return { from, rows, by: p.by[from] || '' };
  }
  const planOps = (week, rows) => Object.keys(rows).map(w => ({ op: 'plan', week, w, d: rows[w] }));
  // ---------- the stopwatch: { id, w, date, at, p: product, a: action, q: quantity, u: kg | box, s: seconds } ----------
  const clockText = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), z = n => String(n).padStart(2, '0'); return (h ? h + ':' + z(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + z(s % 60); };
  // seconds for 10 kg, or for one box
  // People who worked together: the time keeps one person's share of the quantity, and its id ends with _n and how many they were. So the pace is always per person
  const men = e => Number((/_n([2-9])$/.exec(e.id || '') || [])[1]) || 1, whole = e => Math.round(e.q * men(e) * 10) / 10;
  const pace = l => l.length ? l.reduce((a, e) => a + e.s * men(e), 0) / l.reduce((a, e) => a + e.q * men(e), 0) * (l[0].u === 'kg' ? 10 : 1) : 0;
  // the last 14 days against the 14 before them; below 0 is faster. null: fewer than 2 times on one of the sides
  function trend(l, today) {
    const a = addDays(today, -13), b = addDays(today, -27), now = l.filter(e => e.date >= a), was = l.filter(e => e.date >= b && e.date < a);
    return { now: pace(now), was: pace(was), n: now.length, change: now.length > 1 && was.length > 1 ? Math.round((pace(now) / pace(was) - 1) * 100) : null };
  }
  // ---------- the time the manager expects for a job ----------
  // A target is kept with the stopwatch's times, under the name GOAL: s seconds for q (10 kg or one box), from its date on. One second means: no target from that date
  const GOAL = '#יעד', sameJob = (a, b) => a.p === b.p && a.a === b.a && a.u === b.u;
  const goals = (all, job) => (all || []).filter(e => e.w === GOAL && e.q > 0 && e.s > 0 && sameJob(e, job)).sort((a, z) => (a.date + a.at).localeCompare(z.date + z.at)).map(e => ({ id: e.id, date: e.date, v: e.s <= 1 ? 0 : pace([e]) }));
  // the target on a day, in seconds for 10 kg or for one box (0: none). Days before the first target are measured against the first
  const goalOn = (gs, date) => { const g = gs.filter(x => x.date <= date).pop() || gs[0]; return g ? g.v : 0; };
  // each time against the target of its own day. change below 0: faster than expected
  function versus(l, gs) {
    const ok = l.filter(e => goalOn(gs, e.date) > 0); if (!ok.length) return { n: 0, met: 0, change: null };
    const want = e => goalOn(gs, e.date) * e.q / (e.u === 'kg' ? 10 : 1), a = ok.reduce((x, e) => x + e.s * men(e), 0), b = ok.reduce((x, e) => x + want(e) * men(e), 0);
    return { n: ok.length, met: ok.filter(e => e.s <= want(e) + .5).length, change: Math.round((a / b - 1) * 100) };
  }
  // ---------- the products that matter, and how a whole day went ----------
  // a product the manager marked is kept with the times too, under the name STAR. Every name that begins with # is not a person
  const STAR = '#חשוב', PRODUCTS = ['פרגית עם עצם', 'חזה עוף', 'כנפיים', 'שוקיים', 'עוף שלם', 'הודו', 'צלי כתף', 'אנטריקוט', 'שייטל', 'סינטה', 'אסאדו', 'כבש'];
  const real = all => (all || []).filter(e => e.q > 0 && e.s > 0 && !String(e.w).startsWith('#')), starred = all => [...new Set((all || []).filter(e => e.w === STAR).map(e => e.p))];
  const jobKey = e => [e.p, e.a, e.u].join('|'), groupBy = (l, f) => { const g = {}; l.forEach(e => { (g[f(e)] = g[f(e)] || []).push(e); }); return g; };
  // every job of one day: the working time of all the people on it, against the target of that day. Without a target: against its own average in the 60 days before
  function daySum(all, date, only) {
    const l = real(all).filter(e => !only || only.includes(e.p)), time = x => x.reduce((a, e) => a + e.s * men(e), 0), g = groupBy(l.filter(e => e.date === date), jobKey);
    const jobs = Object.values(g).map(x => {
      const e = x[0], goal = goalOn(goals(all, e), date), old = l.filter(o => jobKey(o) === jobKey(e) && o.date < date && o.date >= addDays(date, -60)), base = goal || (old.length > 1 ? pace(old) : 0), q = x.reduce((a, o) => a + o.q * men(o), 0), s = time(x);
      return { p: e.p, a: e.a, u: e.u, n: x.length, q: Math.round(q * 10) / 10, s, v: pace(x), goal: goal > 0, want: base ? base * q / (e.u === 'kg' ? 10 : 1) : 0 };
    }).sort((a, z) => z.s - a.s), ok = jobs.filter(j => j.want), s = time(Object.values(g).flat()), got = ok.reduce((a, j) => a + j.s, 0), want = ok.reduce((a, j) => a + j.want, 0);
    return { jobs, s, want, got, change: want ? Math.round((got / want - 1) * 100) : null };
  }
  // what goes with faster work: each time against the average of its own job, so different jobs can be put together
  function ways(all, today, only) {
    const l = real(all).filter(e => e.date >= addDays(today, -41) && (!only || only.includes(e.p))), r = [];
    Object.values(groupBy(l, jobKey)).forEach(x => { if (x.length < 3) return; const v = pace(x), big = x.map(e => e.q * men(e)).sort((a, b) => a - b)[Math.floor(x.length / 2)], mixed = x.some(e => e.q * men(e) < big); x.forEach(e => r.push({ k: pace([e]) / v, men: men(e) > 1, hour: Number(e.at.slice(0, 2)), big: mixed ? e.q * men(e) >= big : null })); });
    const mean = x => x.reduce((a, e) => a + e.k, 0) / x.length;
    const cmp = (id, parts) => { const p = parts.map(([t, x]) => ({ t, n: x.length, v: x.length ? mean(x) : 0 })).filter(x => x.n >= 4).sort((a, b) => a.v - b.v); return p.length < 2 ? { id, n: 0 } : { id, n: p.length, best: p[0], worst: p[p.length - 1], diff: Math.round((1 - p[0].v / p[p.length - 1].v) * 100) }; };
    return [cmp('men', [['one', r.filter(e => !e.men)], ['more', r.filter(e => e.men)]]), cmp('hour', [['early', r.filter(e => e.hour < 10)], ['mid', r.filter(e => e.hour >= 10 && e.hour < 13)], ['late', r.filter(e => e.hour >= 13)]]), cmp('big', [['big', r.filter(e => e.big === true)], ['small', r.filter(e => e.big === false)]])];
  }
  let run = null;
  const sync = () => run || (run = pull().catch(() => ({ ok: false, error: 'offline' })).finally(() => { run = null; }));
  async function pull() {
    for (;;) {
      const l = link(); if (!l) return { ok: false, error: 'no link' };
      const ready = !l.wk || (l.w && l.pin); // a worker's phone sends and gets hours only with his name and code
      const ops = ready ? waiting().slice(0, 200) : [], stop = new AbortController(), t = setTimeout(() => stop.abort(), 25000);
      let d;
      try { d = JSON.parse(await (await fetch(l.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(l.wk ? { wk: l.wk, branch: l.b || '', w: ready ? l.w : '', pin: l.pin, ops } : { k: l.k, branch: l.b || '', ops }), signal: stop.signal })).text()); } finally { clearTimeout(t); }
      if (!d.ok || !ready) return d;
      const sent = new Set(ops.map(o => o.o)), left = waiting().filter(o => !sent.has(o.o)); set('hoursQueue', left);
      const now = link(); if (!now || (now.b || '') !== (l.b || '') || now.w !== l.w) continue; // the branch was changed meanwhile
      if (l.wk) set('hoursPlanUp', true);
      else if (l.b && !d.plans) set('hoursPlanUp', false); // the sheet's script doesn't know schedules yet: they stay on this phone
      else if (l.b && !get('hoursPlanUp', false)) { // it does now: send what was written here before
        set('hoursPlanUp', true); const p = plans(), ops = Object.keys(p.weeks).filter(w => !d.plans[w]).flatMap(w => planOps(w, p.weeks[w]));
        if (ops.length) { queue(ops); continue; }
      }
      if (l.b && !d.tasks) set('hoursTasksUp', false); // the same for the stopwatch
      else if (l.b && !get('hoursTasksUp', false)) {
        set('hoursTasksUp', true); const has = new Set(d.tasks.map(e => e.id)), ops = (get('hoursTasks', null) || []).filter(e => !has.has(e.id)).map(e => ({ op: 'task', e }));
        if (ops.length) { queue(ops); continue; }
      }
      if (l.b && !left.length) {
        const old = get('hoursData', null) || {};
        const next = { workers: d.workers, list: (old.list || []).filter(e => e.date < d.since).concat(d.list), guests: d.guests };
        if (!set('hoursData', next)) return { ok: false, error: 'full' };
        if (d.wk) { set('hoursInvite', d.wk); set('hoursPins', d.pins || {}); }
        if (d.tasks) { set('hoursTasks', d.tasks); set('hoursTaskNames', d.taskNames || {}); }
        if (d.plans) set('hoursPlan', { weeks: d.plans, by: d.planBy || {} });
      }
      if (!left.length) return d;
    }
  }
  return { STAR, PRODUCTS, real, starred, daySum, ways, men, whole, GOAL, goals, goalOn, versus, salary, points, GONE: '2000-01-01', clockText, pace, trend, QUOTA, NO_LIMIT, PAID_DAY, month, plans, plan, planOps, span, stale, active, brk, rates, worked, live, days, week, weekStart, addDays, link, waiting, queue, sync, set };
})();
