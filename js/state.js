// The one copy of the app's state, and who needs to know when it changes.
import * as store from './store.js';
import { money } from './format.js';
import { storage } from './native.js';

let state = null, listener = () => {};
export const status = { damaged: false, saved: true };

export const get = () => state;
export const onChange = fn => { listener = fn; };

export function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function read() {
  const got = store.load(storage);
  state = got.state;
  status.damaged = got.damaged;
}

/** Saves and redraws. `hit` names the leak that just changed, so it can move. */
export function set(next, hit) {
  state = next;
  status.damaged = false;
  status.saved = store.save(storage, next);
  listener(hit);
}
/** Saves without redrawing. */
export function setQuietly(next) {
  state = next;
  status.saved = store.save(storage, next);
}

export function wipe() {
  storage.removeItem(store.KEY);
  storage.removeItem(store.DAMAGED_KEY);
  state = null;
  listener();
}

export const show = amount => money(amount, state.currency);
export const exact = amount => money(amount, state.currency, undefined, { exact: true });
export const dateText = (date, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
