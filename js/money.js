// The money rules. Pure functions: no screen, no storage, no clock.
// Amounts are integers in the currency's smallest unit; dates are 'YYYY-MM-DD'.

const DAY = 86400000;
const toUTC = d => Date.parse(d + 'T00:00:00Z');
const fromUTC = ms => new Date(ms).toISOString().slice(0, 10);
const sum = list => list.reduce((t, x) => t + x.amount, 0);

export const addDays = (date, n) => fromUTC(toUTC(date) + n * DAY);
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);

function addMonths(date, n, anchor) {
  const [y, m] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return fromUTC(Date.UTC(y, m - 1 + n, Math.min(anchor, lastDay)));
}

/** First expected payday after today, or null when pay varies. */
export function nextPayday(payday, payEvery, anchor, today) {
  if (payEvery === 'varies') return null;
  for (let i = 1; ; i++) {
    const next = payEvery === 'month' ? addMonths(payday, i, anchor)
      : addDays(payday, i * (payEvery === 'week' ? 7 : 14));
    if (next > today) return next;
  }
}

const owedOn = (loan, entries) =>
  Math.max(0, loan.amount - sum(entries.filter(e => e.kind === 'repaid' && e.loanId === loan.id)));

/** Loans that still have something owed, oldest first. */
export const loans = state => state.entries
  .filter(e => e.kind === 'lent')
  .map(e => ({ id: e.id, friend: e.friend, date: e.date, amount: e.amount, owed: owedOn(e, state.entries) }))
  .filter(l => l.owed > 0)
  .sort((a, b) => a.date.localeCompare(b.date));

export function summary(state, today) {
  const { period } = state;
  const mine = state.entries.filter(e => e.period === period.id);
  const of = (...kinds) => mine.filter(e => kinds.includes(e.kind));

  const bills = sum(state.bills);
  const planned = period.startMoney + sum(of('in')) - bills; // what the period is meant to run on
  const moneyOut = of('spent', 'bet', 'lent');
  const outBefore = sum(moneyOut.filter(e => e.date < today));
  const outToday = sum(moneyOut) - outBefore;

  const daysLeft = Math.max(0, daysBetween(today, period.payday));
  const pool = planned + sum(of('won', 'repaid')) - outBefore;
  const remaining = pool - outToday;
  const share = daysLeft ? Math.floor(pool / daysLeft) : pool;

  const normalDay = planned / Math.max(1, daysBetween(period.start, period.payday));
  const inDays = amount => (normalDay > 0 && amount > 0 ? amount / normalDay : null);

  const leaks = [];
  const tagged = new Map();
  for (const e of of('spent')) if (e.tag) tagged.set(e.tag, (tagged.get(e.tag) ?? 0) + e.amount);
  for (const [tag, amount] of tagged) leaks.push({ key: 'tag:' + tag, label: tag, amount, days: inDays(amount) });

  const staked = sum(of('bet')), won = sum(of('won'));
  if (staked || won) {
    const amount = Math.max(0, staked - won);
    leaks.push({ key: 'bet', label: 'Betting', amount, days: inDays(amount), staked, won });
  }
  const lentOut = of('lent').reduce((t, l) => t + owedOn(l, state.entries), 0);
  if (lentOut) leaks.push({ key: 'lent', label: 'Lent out', amount: lentOut, days: inDays(lentOut) });
  leaks.sort((a, b) => b.amount - a.amount);

  return {
    daysLeft,
    paydayDue: today >= period.payday,
    left: share - outToday,
    spentToday: outToday,
    tomorrow: daysLeft > 1 ? Math.floor(remaining / (daysLeft - 1)) : null,
    remaining,
    normalDay,
    billsShort: Math.max(0, -planned),
    level: planned > 0 ? Math.min(1, Math.max(0, remaining / planned)) : 0,
    leaks,
  };
}

/** What each day until payday looks like if nothing more is logged. Feeds the widget and reminders. */
export function forecast(state, today) {
  const days = [];
  for (let date = today; date < state.period.payday; date = addDays(date, 1)) days.push({ date, ...summary(state, date) });
  return days;
}

export function daysText(n) {
  if (n < 0.1) return 'under 0.1 days';
  const r = Math.round(n * 10) / 10;
  return r === 1 ? '1 day' : `${r} days`;
}
