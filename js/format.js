// Reading and writing amounts of money in any currency.

const MAX = 1e13;

export const digitsFor = cur =>
  new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits;

// Arabic, Persian and Devanagari digits to 0-9.
const latin = text => text.replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F]/g, c => {
  const n = c.charCodeAt(0);
  return String(n - (n >= 0x0966 ? 0x0966 : n >= 0x06F0 ? 0x06F0 : 0x0660));
});

/** Turns typed text into smallest units, or null if it isn't a plain amount. */
export function parseAmount(text, digits) {
  let t = latin(String(text)).replace(/\u066B/g, '.').replace(/\u066C/g, ',');
  t = t.replace(/[\s'’\p{Sc}]/gu, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;

  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  let whole = t, part = '';
  if (last >= 0) {
    const mark = t[last], after = t.slice(last + 1), before = t.slice(0, last);
    const both = before.includes(mark === '.' ? ',' : '.');
    const repeated = before.includes(mark);
    const looksGrouped = after.length === 3 && !before.startsWith('0') && !(digits === 3 && mark === '.');
    if (both ? !repeated : !repeated && !looksGrouped) { whole = before; part = after; }
  }
  const value = Math.round(Number(`${whole.replace(/[.,]/g, '')}.${part || 0}`) * 10 ** digits);
  return Number.isSafeInteger(value) && value <= MAX ? value : null;
}

/** Shows an amount. Rounds down, and drops cents when they add nothing (unless exact). */
export function money(amount, cur, locale, { exact = false } = {}) {
  const scale = 10 ** digitsFor(cur);
  const whole = amount % scale === 0 || (!exact && amount >= 100 * scale);
  return new Intl.NumberFormat(locale, {
    style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol',
    ...(whole && { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
  }).format(whole ? Math.floor(amount / scale) : amount / scale);
}

// Where the phone is says more about its owner's money than its language does.
const ZONES = {
  'Africa/Kampala': 'UGX', 'Africa/Nairobi': 'KES', 'Africa/Dar_es_Salaam': 'TZS', 'Africa/Kigali': 'RWF',
  'Africa/Lagos': 'NGN', 'Africa/Accra': 'GHS', 'Africa/Johannesburg': 'ZAR', 'Africa/Cairo': 'EGP',
  'Africa/Addis_Ababa': 'ETB', 'Africa/Lusaka': 'ZMW', 'Africa/Casablanca': 'MAD', 'Africa/Algiers': 'DZD',
  'Africa/Tunis': 'TND', 'Africa/Abidjan': 'XOF', 'Africa/Dakar': 'XOF', 'Africa/Douala': 'XAF',
  'Africa/Kinshasa': 'CDF', 'Africa/Maputo': 'MZN', 'Africa/Gaborone': 'BWP', 'Africa/Windhoek': 'NAD',
  'Europe/London': 'GBP', 'Europe/Zurich': 'CHF', 'Europe/Stockholm': 'SEK', 'Europe/Oslo': 'NOK',
  'Europe/Copenhagen': 'DKK', 'Europe/Warsaw': 'PLN', 'Europe/Prague': 'CZK', 'Europe/Budapest': 'HUF',
  'Europe/Bucharest': 'RON', 'Europe/Istanbul': 'TRY', 'Europe/Kiev': 'UAH', 'Europe/Kyiv': 'UAH',
  'Europe/Belgrade': 'RSD', 'Asia/Kolkata': 'INR', 'Asia/Calcutta': 'INR', 'Asia/Karachi': 'PKR',
  'Asia/Dhaka': 'BDT', 'Asia/Colombo': 'LKR', 'Asia/Kathmandu': 'NPR', 'Asia/Manila': 'PHP',
  'Asia/Jakarta': 'IDR', 'Asia/Kuala_Lumpur': 'MYR', 'Asia/Singapore': 'SGD', 'Asia/Bangkok': 'THB',
  'Asia/Ho_Chi_Minh': 'VND', 'Asia/Saigon': 'VND', 'Asia/Tokyo': 'JPY', 'Asia/Seoul': 'KRW',
  'Asia/Shanghai': 'CNY', 'Asia/Hong_Kong': 'HKD', 'Asia/Taipei': 'TWD', 'Asia/Dubai': 'AED',
  'Asia/Riyadh': 'SAR', 'Asia/Qatar': 'QAR', 'Asia/Kuwait': 'KWD', 'Asia/Amman': 'JOD', 'Asia/Jerusalem': 'ILS',
  'America/Toronto': 'CAD', 'America/Vancouver': 'CAD', 'America/Edmonton': 'CAD', 'America/Halifax': 'CAD',
  'America/Winnipeg': 'CAD', 'America/Mexico_City': 'MXN', 'America/Sao_Paulo': 'BRL', 'America/Bogota': 'COP',
  'America/Lima': 'PEN', 'America/Santiago': 'CLP', 'America/Argentina/Buenos_Aires': 'ARS',
  'America/Buenos_Aires': 'ARS', 'America/Jamaica': 'JMD', 'America/Port_of_Spain': 'TTD',
  'Pacific/Auckland': 'NZD',
};
const EURO = /^Europe\/(Berlin|Paris|Madrid|Rome|Amsterdam|Brussels|Vienna|Dublin|Lisbon|Helsinki|Athens|Luxembourg|Malta|Bratislava|Ljubljana|Zagreb|Tallinn|Riga|Vilnius|Sofia)$/;
const REGIONS = { US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', IN: 'INR', ZA: 'ZAR', NG: 'NGN', KE: 'KES',
  UG: 'UGX', GH: 'GHS', BR: 'BRL', MX: 'MXN', JP: 'JPY', IE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR',
  NL: 'EUR', PT: 'EUR', PH: 'PHP', PK: 'PKR', TR: 'TRY', PL: 'PLN', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK' };

export function guessCurrency(timeZone, language) {
  if (ZONES[timeZone]) return ZONES[timeZone];
  if (EURO.test(timeZone)) return 'EUR';
  if (/^Australia\//.test(timeZone)) return 'AUD';
  return REGIONS[String(language).split('-')[1]] ?? 'USD';
}
