// Screens and navigation.
import { h, icon, confirmSheet, sheet, toast, calm, blocks } from './ui.js';
import * as app from './state.js';
import * as store from './store.js';
import { summary, forecast, loans, daysText, nextPayday, daysBetween } from './money.js';
import { native } from './native.js';
import { guessCurrency } from './format.js';
import { moneyField, dateField, selectField, billsField, currencyOptions, PAY } from './forms.js';
import { entrySheet, leakCard } from './sheets.js';

// Where the anonymous count goes. Empty means nothing is ever sent.
const COUNT_URL = '';

const root = document.getElementById('app');
let tab = 'today', drawnOn = '', shown = { left: null, level: 1 }, historyLimit = 100, installPrompt = null;
const { get, set, today, show, exact, dateText } = app;

const btn = (text, onclick, cls = '') => h('button', { type: 'button', class: ('btn ' + cls).trim(), onclick }, text);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- setup ----------
function setupView() {
  const now = today();
  let cur = guessCurrency(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language);
  const getCur = () => cur;
  const have = moneyField('How much money do you have right now?', getCur);
  const currency = selectField('Currency', currencyOptions(), cur, v => { cur = v; have.refresh(); });
  const payday = dateField('When do you next expect money?', now);
  const pay = selectField('How often does it come?', PAY, 'month');
  const bills = billsField('Any bills before then?', getCur);
  return h('form', {
    class: 'view page', novalidate: true, onsubmit: e => {
      e.preventDefault();
      const money = have.read(); if (money === null) return;
      const date = payday.read(); if (date === null) return;
      const list = bills.read(); if (list === null) return;
      set(store.newState({ currency: cur, money, payday: date, payEvery: pay.read(), bills: list }, now));
      navigator.storage?.persist?.();
    },
  },
    h('header', { class: 'welcome' }, h('h1', {}, 'Find out where your money leaks'),
      h('p', {}, 'See what you can spend today, and how many days each leak costs you. Everything stays on your phone.')),
    app.status.damaged && h('p', { class: 'notice' }, "Your saved records couldn't be read, so they've been set aside on this phone. If you have a backup file, restore it below."),
    have.el, currency.el, payday.el, pay.el, bills.el,
    h('button', { class: 'btn main' }, 'Show my number'),
    h('button', { type: 'button', class: 'link muted', onclick: restore }, 'I have a backup file'));
}

// ---------- payday ----------
function paydayView(late) {
  const s = get(), now = today(), getCur = () => s.currency;
  if (late) {
    const date = dateField('When do you expect it now?', now);
    return h('div', { class: 'view page' }, h('h1', {}, 'No problem'), h('p', {}, 'Your number will stretch to the new date.'), date.el,
      btn('Update payday', () => {
        const d = date.read();
        if (d) set({ ...s, payAnchor: Number(d.slice(8)), period: { ...s.period, payday: d } });
      }, 'main'),
      btn('Back', () => draw()));
  }
  const have = moneyField('How much money do you have now?', getCur);
  const date = dateField('When do you next expect money?', now, nextPayday(s.period.payday, s.payEvery, s.payAnchor, now));
  const bills = billsField('Bills before then', getCur, s.bills);
  return h('div', { class: 'view page' },
    h('h1', {}, 'Did your money come?'),
    h('p', { class: 'muted' }, `You expected it on ${dateText(s.period.payday)}.`),
    btn('Not yet', () => root.replaceChildren(paydayView(true))),
    have.el, date.el, bills.el,
    btn('Fill the tank', () => {
      const money = have.read(); if (money === null) return;
      const d = date.read(); if (d === null) return;
      const list = bills.read(); if (list === null) return;
      shown = { left: null, level: 0, rest: 0 };
      tab = 'today';
      set(store.startPeriod(s, { money, payday: d, bills: list }, now));
    }, 'main'));
}

// ---------- today ----------
function words(s) {
  if (s.billsShort) return { big: 0, label: 'You can spend today', note: [`Your bills are ${exact(s.billsShort)} more than your money.`] };
  if (s.remaining < 0) return { big: 0, label: 'You can spend today', note: [`You're ${exact(-s.remaining)} short until payday.`] };
  const next = s.tomorrow === null ? 'Payday is tomorrow.' : `Tomorrow: ${show(s.tomorrow)}.`;
  if (s.left < 0) return { big: 0, label: 'You can spend today', note: [`You're ${exact(-s.left)} over today.`, next] };
  return { big: s.left, label: 'You can spend today', note: s.spentToday ? [`${exact(s.spentToday)} gone today.`, next] : [next] };
}

function tank(s) {
  const w = words(s);
  const bigs = [];
  const face = () => {
    const big = h('p', { class: 'big', vars: { '--chars': Math.max(3, show(w.big).length) } }, show(shown.left ?? w.big));
    bigs.push(big);
    return h('div', { class: 'face' },
      h('p', { class: 'until' }, `${plural(s.daysLeft, 'day')} until payday`),
      h('div', {}, h('p', { class: 'until' }, w.label), big, h('p', { class: 'note' }, w.note.map(t => h('span', {}, t)))),
      h('div', { class: 'gauge', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')));
  };
  const level = s.level > 0 ? Math.max(.05, s.level) : 0;
  const moved = shown.left !== w.big || shown.level !== level;
  const el = h('section', { class: level ? 'tank' : 'tank dry', vars: { '--level': shown.rest ?? shown.level } }, 
    h('div', { class: 'glow' }), face(), h('div', { class: 'liquid', 'aria-hidden': 'true' }, face()), h('div', { class: 'wire' }));
  if (moved) {
    const from = shown.left ?? 0, t0 = performance.now();
    const step = t => {
      const k = Math.min(1, (t - t0) / 800), v = k === 1 ? w.big : Math.round(from + (w.big - from) * (1 - (1 - k) ** 3));
      bigs.forEach(b => { b.textContent = show(v); });
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    if (calm() || document.hidden) bigs.forEach(b => { b.textContent = show(w.big); });
    else requestAnimationFrame(step);
    setTimeout(() => { el.style.setProperty('--level', restingLevel(el, level)); el.classList.add('moving'); }, 30);
  }
  shown = { left: w.big, level, rest: shown.rest };
  return el;
}

/** The surface may cross the big number, but settles clear of small text so it stays readable. */
function restingLevel(el, level) {
  const box = el.getBoundingClientRect();
  const lines = [...el.querySelectorAll(':scope > .face .until, :scope > .face .note span')].map(x => x.getBoundingClientRect())
    .map(r => [r.top - box.top - 12, r.bottom - box.top]).sort((a, b) => a[0] - b[0]);
  const bands = [];
  for (const [top, bottom] of lines) {
    const last = bands[bands.length - 1];
    if (last && top <= last[1]) last[1] = Math.max(last[1], bottom); else bands.push([top, bottom]);
  }
  let y = (1 - level) * box.height;
  const band = bands.find(([top, bottom]) => y > top && y < bottom);
  if (band) y = band[0] < 0 || band[1] - y < y - band[0] ? band[1] : band[0];
  shown.rest = 1 - y / box.height;
  return shown.rest;
}

function leakRow(l, hit) {
  const betNote = l.key === 'bet' && l.won ? `${exact(l.staked)} bet, ${exact(l.won)} back` : exact(l.amount);
  const inside = [h('b', {}, l.label), h('span', { class: 'days' }, l.days === null ? '' : `${daysText(l.days)} gone`),
    h('span', { class: 'muted' }, betNote), l.days === null ? null : blocks(l.days)];
  return l.days === null ? h('div', { class: 'leak' }, inside)
    : h('button', { type: 'button', class: 'leak' + (hit === l.key ? ' hit' : ''), onclick: () => leakCard(l) }, inside);
}

function todayView(hit) {
  const state = get(), s = summary(state, today());
  const days = s.leaks.reduce((t, l) => t + (l.days ?? 0), 0);
  const standalone = native || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const reminder = native && JSON.parse(native.reminder());
  return [
    h('main', { class: 'view' }, tank(s), h('div', { class: 'below' },
      !app.status.saved && h('p', { class: 'notice', role: 'alert' }, "This phone isn't letting the app save. Turn off private browsing or free up some space, or you'll lose what you add."),
      h('div', { class: 'heading' }, h('h2', {}, 'Leaks so far'), days ? h('span', { class: 'muted' }, `${daysText(days)} in all`) : null),
      s.leaks.length ? s.leaks.map(l => leakRow(l, hit))
        : h('p', { class: 'empty' }, 'Nothing has leaked yet. Log a bet, a night out or money you lend, and you’ll see what it costs in days.'),
      reminder && !reminder.asked && h('div', { class: 'hint' },
        h('p', {}, h('b', {}, 'Get your number every morning. '), 'A reminder at 8:00 with what you can spend that day, and a nudge on payday.'),
        h('div', { class: 'row' }, btn('Turn on', () => native.setReminder(true, reminder.time), 'main'), btn('Not now', () => { native.setReminder(false, reminder.time); draw(); }))),
      !state.hintDone && state.entries.length >= 3 && h('div', { class: 'hint' },
        h('p', {}, h('b', {}, 'Keep your records safe. '), standalone ? 'Save a backup file now and then, in case you lose your phone.'
          : 'Browsers sometimes clear old data. Add this app to your home screen and save a backup file.'),
        h('div', { class: 'row' },
          installPrompt && btn('Add to home screen', async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; draw(); }, 'main'),
          btn('Save a backup', backup), btn('Got it', () => set({ ...get(), hintDone: true })))),
      h('div', { class: 'row' }, btn('I got money', () => entrySheet('in')), btn('Bills and payday', planSheet)))),
    h('div', { class: 'actions' }, [['spent', 'Spent'], ['bet', 'Bet'], ['lent', 'Lent']].map(([kind, text]) =>
      h('button', { type: 'button', onclick: () => entrySheet(kind) }, icon(kind), text))),
  ];
}

// ---------- friends ----------
function friendsView() {
  const list = loans(get()), total = list.reduce((t, l) => t + l.owed, 0);
  const remind = l => `https://wa.me/?text=${encodeURIComponent(
    `Hey ${l.friend}, hope you're good. Quick reminder about the ${exact(l.owed)} from ${dateText(l.date, { day: 'numeric', month: 'long' })}, whenever you can. Thanks!`)}`;
  return h('main', { class: 'view page' },
    list.length ? h('div', {}, h('h1', {}, 'Friends owe you'), h('p', { class: 'total' }, exact(total))) : h('h1', {}, 'Nobody owes you'),
    list.length ? list.map(l => h('section', { class: 'loan' },
      h('div', { class: 'heading' }, h('h2', {}, l.friend), h('h2', {}, exact(l.owed))),
      h('p', { class: 'muted' }, l.owed < l.amount ? `${exact(l.amount)} lent on ${dateText(l.date)}, part paid back` : `Lent on ${dateText(l.date)}`),
      h('div', { class: 'row' },
        h('a', { class: 'btn main', href: remind(l), target: '_blank', rel: 'noopener noreferrer', vars: { color: 'var(--on-money)', 'text-decoration': 'none' } }, 'Remind on WhatsApp'),
        btn('Paid back', () => entrySheet('repaid', null, l)))))
      : h('p', { class: 'empty' }, 'When you lend a friend money, log it here. You’ll get a polite reminder ready to send.'),
    btn('Log money you lent', () => entrySheet('lent')));
}

// ---------- history ----------
const NAMES = { spent: 'Spending', bet: 'Bet', won: 'Won a bet', lent: 'Lent to ', repaid: 'Paid back by ', in: 'Money in' };
function historyView() {
  const s = get();
  const friendOf = e => e.friend ?? s.entries.find(x => x.id === e.loanId)?.friend ?? 'a friend';
  const name = e => e.tag ?? NAMES[e.kind] + (e.kind === 'lent' || e.kind === 'repaid' ? friendOf(e) : '');
  const all = s.entries.map((e, i) => [e, i]).sort((a, b) => b[0].date.localeCompare(a[0].date) || b[1] - a[1]).map(x => x[0]);
  const days = Map.groupBy ? Map.groupBy(all.slice(0, historyLimit), e => e.date)
    : all.slice(0, historyLimit).reduce((m, e) => m.set(e.date, [...(m.get(e.date) ?? []), e]), new Map());
  const now = today();
  return h('main', { class: 'view page' }, h('h1', {}, 'History'),
    all.length ? [...days].map(([date, list]) => h('section', { class: 'group' },
      h('h2', {}, daysBetween(date, now) === 0 ? 'Today' : daysBetween(date, now) === 1 ? 'Yesterday' : dateText(date)),
      h('div', { class: 'list' }, list.map(e => h('button', { type: 'button', class: 'item', onclick: () => entrySheet(e.kind, e) },
        h('span', {}, name(e)), h('strong', {}, (['won', 'repaid', 'in'].includes(e.kind) ? '+' : '−') + exact(e.amount)))))))
      : h('p', { class: 'empty' }, 'Everything you add shows up here. Tap an entry to fix or delete it.'),
    all.length > historyLimit && btn('Show older', () => { historyLimit += 100; draw(); }));
}

// ---------- settings ----------
function planSheet() {
  const s = get(), now = today();
  sheet('Bills and payday', close => {
    const bills = billsField('Bills before payday', () => s.currency, s.bills);
    const date = dateField('Next payday', now, s.period.payday);
    const pay = selectField('How often does money come?', PAY, s.payEvery);
    return [bills.el, date.el, pay.el, btn('Save', () => {
      const list = bills.read(); if (list === null) return;
      const d = date.read(); if (d === null) return;
      close();
      set({ ...s, bills: list, payEvery: pay.read(), payAnchor: d === s.period.payday ? s.payAnchor : Number(d.slice(8)), period: { ...s.period, payday: d } });
      toast('Saved', () => set(s));
    }, 'main')];
  });
}

async function backup() {
  const name = `money-leaks-backup-${today()}.json`;
  if (native) { native.saveBackup(name, store.toBackup(get())); return; }
  const file = new File([store.toBackup(get())], name, { type: 'application/json' });
  try {
    if (navigator.maxTouchPoints && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = h('a', { href: URL.createObjectURL(file), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('Backup saved');
}

function restore() {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const state = store.fromBackup(await input.files[0].text());
    if (!state) { toast("That isn't a Money Leaks backup. Nothing was changed."); return; }
    const use = () => { const old = get(); tab = 'today'; set(state); toast('Backup restored', old ? () => set(old) : undefined); };
    if (get()) confirmSheet('Restore this backup?', 'It replaces everything in the app now.', 'Replace my records', use);
    else use();
  });
  input.click();
}

function settingsView() {
  const s = get();
  const currency = selectField('Currency', currencyOptions(), s.currency, v => {
    set(store.changeCurrency(s, v));
    toast('Currency changed. Figures stay the same.', () => set(s));
  });
  const reminder = native && JSON.parse(native.reminder());
  return h('main', { class: 'view page' }, h('h1', {}, 'Settings'),
    h('section', { class: 'group' }, currency.el, btn('Bills and payday', planSheet)),
    reminder && h('section', { class: 'group' }, h('h2', {}, 'Morning reminder'),
      h('p', { class: 'muted' }, 'What you can spend that day, and a nudge on payday. Android may deliver it a little late.'),
      h('label', { class: 'switch' }, 'Remind me every morning',
        h('input', { type: 'checkbox', role: 'switch', checked: reminder.on, onchange: e => native.setReminder(e.target.checked, reminder.time) })),
      reminder.on && h('label', { class: 'switch' }, 'Time',
        h('input', { type: 'time', class: 'time', value: reminder.time, onchange: e => { if (e.target.value) native.setReminder(true, e.target.value); } }))),
    h('section', { class: 'group' }, h('h2', {}, 'Your records'),
      h('p', { class: 'muted' }, 'They live only on this phone. ' + (native ? 'If you lose it or remove the app, a backup file brings them back.' : 'If you lose it or clear your browser, a backup file brings them back.')),
      btn('Save a backup', backup), btn('Restore a backup', restore),
      btn('Delete everything', () => confirmSheet('Delete everything?', 'All your records on this phone will be gone for good. A backup file you saved will still work.', 'Delete everything', () => {
        tab = 'today'; shown = { left: null, level: 1 }; app.wipe();
      }), 'danger')),
    h('section', { class: 'group' }, h('h2', {}, 'Privacy'),
      h('p', { class: 'muted' }, COUNT_URL
        ? 'Your amounts and names never leave this phone unless you share them. Once a day the app sends one number, the days since you started, with nothing that says who you are.'
        : 'There is no account. Your amounts and names never leave this phone unless you share them, and the app sends nothing about you.'),
      COUNT_URL && h('label', { class: 'switch' }, 'Send the daily count',
        h('input', { type: 'checkbox', role: 'switch', checked: s.count, onchange: e => app.setQuietly({ ...get(), count: e.target.checked }) }))));
}

// ---------- drawing ----------
const TABS = [['today', 'Today', todayView], ['friends', 'Friends', friendsView], ['history', 'History', historyView], ['settings', 'Settings', settingsView]];

function draw(hit) {
  const state = get(), old = root.querySelector('.view'), scroll = old?.dataset.tab === tab ? old.scrollTop : 0;
  drawnOn = today();
  shareForecast();
  if (!state) { root.replaceChildren(setupView()); return; }
  if (today() >= state.period.payday) { root.replaceChildren(paydayView()); return; }
  const view = TABS.find(t => t[0] === tab)[2];
  root.replaceChildren(...[view(hit)].flat(), h('nav', { class: 'tabs', 'aria-label': 'Main' }, TABS.map(([id, text]) =>
    h('button', { type: 'button', 'aria-current': id === tab ? 'page' : undefined, onclick: () => { if (tab !== id) { tab = id; draw(); root.querySelector('nav [aria-current]').focus({ preventScroll: true }); } } }, icon(id), text))));
  const now = root.querySelector('.view');
  now.dataset.tab = tab;
  now.scrollTop = scroll;
}

/** Gives the Android widget and reminders the numbers for the days ahead, already worked out. */
function shareForecast() {
  if (!native) return;
  const state = get();
  native.saveForecast(JSON.stringify(state ? {
    payday: state.period.payday,
    days: forecast(state, today()).map(s => {
      const w = words(s);
      return { date: s.date, big: show(w.big), note: w.note[w.note.length - 1], level: Math.round(s.level * 100) };
    }),
  } : {}));
}

// Called by the Android app.
globalThis.nativeToast = text => toast(text);
globalThis.nativeRefresh = () => { if (!document.querySelector('dialog[open]')) draw(); };
/** The phone's back button. Gives false when there is nothing left to go back from. */
globalThis.nativeBack = () => {
  const open = document.querySelector('dialog[open]');
  if (open) { open.close(); return true; }
  if (get() && tab !== 'today') { tab = 'today'; draw(); return true; }
  return false;
};
globalThis.nativeOpen = kind => {
  const state = get();
  if (!state || today() >= state.period.payday || document.querySelector('dialog[open]')) return;
  tab = 'today';
  draw();
  entrySheet(kind);
};

function sendCount() {
  const state = get();
  if (!COUNT_URL || !state) return;
  const days = store.countDue(state, today());
  if (days !== null && navigator.sendBeacon(COUNT_URL, String(days))) app.setQuietly({ ...state, lastCount: today() });
}

// The date may have changed while the app was in the background or left open.
const wake = () => { if (!document.hidden) { if (drawnOn !== today() && !document.querySelector('dialog[open]')) draw(); sendCount(); } };
document.addEventListener('visibilitychange', wake);
setInterval(wake, 60000);
addEventListener('storage', e => { if (e.key === store.KEY) { app.read(); draw(); } });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });

app.onChange(draw);
app.read();
draw();
sendCount();
if (!native) navigator.serviceWorker?.register('sw.js').catch(() => { /* the app still works, just not offline */ });
