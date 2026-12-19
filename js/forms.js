// Typed fields shared by setup, payday and settings.
import { h, icon } from './ui.js';
import { parseAmount, money, digitsFor } from './format.js';
import { addDays } from './money.js';
import { newId } from './store.js';

let n = 0;
const fail = (input, box, text) => { box.textContent = text; input.setAttribute('aria-invalid', 'true'); input.focus(); return null; };
const clear = (input, box) => { box.textContent = ''; input.removeAttribute('aria-invalid'); };

/** An amount box that says back what it understood. read() gives the amount or null. */
export function moneyField(label, getCurrency, value) {
  const id = 'f' + ++n;
  const start = value === undefined ? '' : String(value / 10 ** digitsFor(getCurrency()));
  const error = h('span', { class: 'error', role: 'alert' });
  const heard = h('span', { class: 'muted small' });
  const input = h('input', { id, class: 'money', inputmode: 'decimal', autocomplete: 'off', value: start });
  const echo = () => {
    const v = parseAmount(input.value, digitsFor(getCurrency()));
    heard.textContent = v === null ? '' : money(v, getCurrency(), undefined, { exact: true });
  };
  input.addEventListener('input', () => { clear(input, error); echo(); });
  echo();
  return {
    el: h('div', { class: 'field' }, h('label', { for: id }, label), input, heard, error),
    refresh: echo,
    read() {
      const v = parseAmount(input.value, digitsFor(getCurrency()));
      return v ?? fail(input, error, 'Type an amount, like 500.');
    },
  };
}

export function dateField(label, today, value) {
  const id = 'f' + ++n;
  const error = h('span', { class: 'error', role: 'alert' });
  const input = h('input', { id, type: 'date', min: addDays(today, 1), max: addDays(today, 400), value: value ?? '' });
  input.addEventListener('input', () => clear(input, error));
  return {
    el: h('div', { class: 'field' }, h('label', { for: id }, label), input, error),
    read() {
      if (!input.value) return fail(input, error, 'Pick a date.');
      if (input.value <= today) return fail(input, error, 'Pick a date after today.');
      if (input.value > addDays(today, 400)) return fail(input, error, 'Pick a date within the next year.');
      return input.value;
    },
  };
}

export function selectField(label, options, value, onchange) {
  const id = 'f' + ++n;
  const select = h('select', { id, onchange: () => onchange?.(select.value) },
    options.map(([v, text]) => h('option', { value: v }, text)));
  select.value = value;
  return { el: h('div', { class: 'field' }, h('label', { for: id }, label), select), read: () => select.value };
}

export const PAY = [['week', 'Every week'], ['fortnight', 'Every two weeks'], ['month', 'Every month'], ['varies', 'It varies']];

let currencies;
export function currencyOptions() {
  if (currencies) return currencies;
  const names = new Intl.DisplayNames(undefined, { type: 'currency' });
  const codes = Intl.supportedValuesOf?.('currency') ?? ('USD EUR GBP INR NGN KES UGX TZS RWF GHS ZAR ZMW BWP MWK MZN ETB XOF XAF EGP MAD DZD TND CAD AUD NZD BRL MXN ARS CLP COP PEN JMD TTD DOP '
    + 'PHP IDR MYR SGD THB VND KRW JPY CNY HKD TWD PKR BDT LKR NPR AED SAR QAR KWD OMR BHD JOD ILS TRY CHF SEK NOK DKK PLN CZK HUF RON UAH RUB KZT').split(' '); // older phones
  currencies = codes.map(c => [c, `${names.of(c)} (${c})`]).sort((a, b) => a[1].localeCompare(b[1]));
  return currencies;
}

/** Rows of bill name and amount. read() skips empty rows and gives null if one is wrong. */
export function billsField(label, getCurrency, bills = []) {
  const rows = h('div', { class: 'list' });
  const error = h('span', { class: 'error', role: 'alert' });
  const add = (bill, focus) => {
    const start = bill ? String(bill.amount / 10 ** digitsFor(getCurrency())) : '';
    const name = h('input', { 'aria-label': 'Bill name', placeholder: 'Rent', maxlength: 60, value: bill?.name ?? '' });
    const amount = h('input', { 'aria-label': 'Bill amount', placeholder: 'Amount', inputmode: 'decimal', autocomplete: 'off', value: start });
    amount.addEventListener('input', () => clear(amount, error));
    const row = h('div', { class: 'bill' }, name, amount,
      h('button', { type: 'button', 'aria-label': 'Remove this bill', onclick: () => row.remove() }, icon('close')));
    row.read = () => ({ id: bill?.id ?? newId(), name: name.value.trim(), text: amount.value.trim(), input: amount });
    rows.append(row);
    if (focus) name.focus();
  };
  bills.forEach(b => add(b));
  return {
    el: h('fieldset', {}, h('legend', {}, label), rows, error,
      h('button', { type: 'button', class: 'btn', onclick: () => add(null, true) }, 'Add a bill')),
    read() {
      const out = [];
      for (const row of rows.children) {
        const { id, name, text, input } = row.read();
        if (!name && !text) continue;
        const amount = parseAmount(text, digitsFor(getCurrency()));
        if (amount === null) return fail(input, error, `How much is ${name || 'this bill'}?`);
        out.push({ id, name: name || 'Bill', amount });
      }
      return out;
    },
  };
}
