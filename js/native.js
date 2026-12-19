// The link to the Android app. In a web browser there is none, and the app uses the browser's own storage.

export const native = globalThis.MoneyLeaksNative ?? null;

/** Where records are kept. Methods throw if saving is impossible; store.js turns that into a warning. */
export const makeStorage = app => app ? {
  getItem: key => app.get(key) ?? null,
  setItem: (key, value) => { if (!app.set(key, value)) throw new Error('not saved'); },
  removeItem: key => { app.remove(key); },
} : {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
};
export const storage = makeStorage(native);
