// Keeping records on the phone, and backups. Every change returns a new state.
import { daysBetween } from './money.js';
import { digitsFor } from './format.js';

export const KEY = 'money-leaks';
export const DAMAGED_KEY = 'money-leaks-damaged';
const APP = 'money-leaks';

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const withIds = bills => bills.map(b => ({ id: b.id ?? newId(), name: b.name, amount: b.amount }));

export const newState = ({ currency, money, payday, payEvery, bills }, today) => ({
  v: 1, currency, setupDate: today, payEvery, payAnchor: Number(payday.slice(8)),
  period: { id: 1, start: today, payday, startMoney: money },
  bills: withIds(bills), entries: [], leakNames: ['Nights out', 'Food delivery'],
  count: true, lastCount: null, hintDone: false,
});

// --- checking ---
const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)
  && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().startsWith(d);
const isAmount = n => Number.isSafeInteger(n) && n >= 0;
const isText = t => typeof t === 'string' && t.length > 0 && t.length <= 200;
const isCurrency = c => { try { return /^[A-Z]{3}$/.test(c) && digitsFor(c) >= 0; } catch { return false; } };
const KINDS = ['spent', 'bet', 'won', 'lent', 'repaid', 'in'];

const isEntry = e => e && isText(e.id) && Number.isInteger(e.period) && isDate(e.date)
  && KINDS.includes(e.kind) && isAmount(e.amount)
  && (e.tag === undefined || isText(e.tag))
  && (e.kind !== 'lent' || isText(e.friend))
  && (e.kind !== 'repaid' || isText(e.loanId));

/** The state if every part of it is sound, otherwise null. */
export function check(s) {
  const p = s?.period;
  const ok = s && s.v === 1 && isCurrency(s.currency) && isDate(s.setupDate)
    && ['week', 'fortnight', 'month', 'varies'].includes(s.payEvery)
    && Number.isInteger(s.payAnchor) && s.payAnchor >= 1 && s.payAnchor <= 31
    && p && Number.isInteger(p.id) && isDate(p.start) && isDate(p.payday) && p.payday > p.start && isAmount(p.startMoney)
    && Array.isArray(s.bills) && s.bills.every(b => b && isText(b.id) && isText(b.name) && isAmount(b.amount))
    && Array.isArray(s.entries) && s.entries.every(isEntry)
    && Array.isArray(s.leakNames) && s.leakNames.every(isText)
    && typeof s.count === 'boolean' && typeof s.hintDone === 'boolean'
    && (s.lastCount === null || isDate(s.lastCount));
  return ok ? s : null;
}

const read = text => { try { return JSON.parse(text); } catch { return null; } };

// --- phone storage ---
export function load(storage) {
  let text = null;
  try { text = storage.getItem(KEY); } catch { /* storage blocked: start fresh, save() will report it */ }
  if (text === null) return { state: null, damaged: false };
  const state = check(read(text));
  if (state) return { state, damaged: false };
  try { storage.setItem(DAMAGED_KEY, text); } catch { /* nothing more we can do */ }
  return { state: null, damaged: true };
}

export function save(storage, state) {
  try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}

// --- backups ---
export const toBackup = state => JSON.stringify({ app: APP, state }, null, 1);
export function fromBackup(text) {
  const file = read(text);
  return file?.app === APP ? check(file.state) : null;
}

// --- changes ---
export const startPeriod = (state, { money, payday, bills }, today) => ({
  ...state,
  payAnchor: state.payEvery === 'month' && keepsAnchor(payday, state.payAnchor) ? state.payAnchor : Number(payday.slice(8)),
  period: { id: state.period.id + 1, start: today, payday, startMoney: money },
  bills: withIds(bills),
});

// A payday on the 28th still "means" the 31st if February simply ran out of days.
function keepsAnchor(payday, anchor) {
  const [y, m, d] = payday.split('-').map(Number);
  return d === Math.min(anchor, new Date(Date.UTC(y, m, 0)).getUTCDate());
}

export const removeEntry = (state, id) => ({
  ...state, entries: state.entries.filter(e => e.id !== id && e.loanId !== id),
});

/** Keeps the figures people see (500 stays 500); this is not an exchange rate. */
export function changeCurrency(state, currency) {
  const shift = 10 ** (digitsFor(currency) - digitsFor(state.currency));
  const move = x => ({ ...x, amount: Math.round(x.amount * shift) });
  return {
    ...state, currency,
    period: { ...state.period, startMoney: Math.round(state.period.startMoney * shift) },
    bills: state.bills.map(move), entries: state.entries.map(move),
  };
}

/** Days since setup if today's anonymous count hasn't been sent, otherwise null. */
export const countDue = (state, today) =>
  state.count && state.lastCount !== today ? daysBetween(state.setupDate, today) : null;
