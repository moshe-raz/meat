// Shared by index.html and hours.html: hours worked and sold kg per hour for the whole team.
const HOURS = (() => {
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const span = e => { const s = mins(e.in); let t = mins(e.out); if (t <= s) t += 1440; return [s, t]; }; // past midnight
  const stale = (e, now) => (now || Date.now()) - new Date(e.date + 'T' + e.in) > 16 * 3600000; // forgot to clock out
  const active = (e, now) => e.kind === 'work' && !e.out && !stale(e, now);
  const worked = e => { if (e.kind !== 'work' || !e.out) return 0; const [s, t] = span(e); return Math.max(0, t - s - (e.brk || 0)); };
  // an open shift counts up to this moment
  const live = (e, now) => active(e, now) ? Math.max(0, Math.floor(((now || Date.now()) - new Date(e.date + 'T' + e.in)) / 60000)) : worked(e);
  // sold on one day: the full sales report if that day is in it, otherwise only the "sold" weighings
  function sold(date, history, weeks) {
    const [y, m, d] = date.split('-').map(Number), u = new Date(Date.UTC(y, m - 1, d)), k = u.getUTCDay();
    u.setUTCDate(u.getUTCDate() - k);
    const wk = (weeks || {})[u.toISOString().slice(0, 10)], vals = ((wk && wk.items) || []).map(i => (i.d || [])[k]).filter(v => v != null);
    if (vals.length) return { kg: vals.reduce((a, v) => a + (Number(v) || 0), 0), full: true };
    const h = (history || []).filter(x => x.date === date && x.type === 'נמכר');
    return h.length ? { kg: h.reduce((a, x) => a + (Number(x.weight) || 0), 0), full: false } : null;
  }
  // newest day first; r (kg per hour) only on days whose shifts are all closed and whose sales are known
  function days(list, history, weeks, month, now) {
    const by = {};
    list.forEach(e => { if (e.kind === 'work' && (!month || e.date.startsWith(month))) (by[e.date] = by[e.date] || []).push(e); });
    return Object.keys(by).sort().reverse().map(date => {
      const m = by[date].reduce((a, e) => a + live(e, now), 0), open = by[date].some(e => !e.out), s = sold(date, history, weeks);
      return { date, m, open, people: new Set(by[date].map(e => e.w)).size, kg: s ? s.kg : null, full: !!(s && s.full), r: s && !open && m ? s.kg / (m / 60) : null };
    });
  }
  // report days and partial days are never mixed in one average
  function total(ds) {
    const ok = ds.filter(d => d.r != null), use = ok.some(d => d.full) ? ok.filter(d => d.full) : ok;
    const m = use.reduce((a, d) => a + d.m, 0), kg = use.reduce((a, d) => a + d.kg, 0);
    return use.length ? { n: use.length, m, kg, r: kg / (m / 60), full: use[0].full } : null;
  }
  return { span, stale, active, worked, live, days, total };
})();
