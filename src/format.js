const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** @param {number} value */
export const formatNumber = (value) => number.format(value);

/** Keeps small numbers exact and shortens large ones (12.3K) so they fit a tile. @param {number} value */
export const formatCompact = (value) => (value >= 10_000 ? compact.format(value) : number.format(value));

/** @param {string} date `YYYY-MM-DD` */
export function formatDay(date) {
  const [, month, day] = date.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

/** @param {number} hour 0 to 23 */
export const formatHour = (hour) => `${String(hour).padStart(2, '0')}:00`;

/** @param {number} share 0 to 1 */
export function formatPercent(share) {
  const value = share * 100;
  if (value > 0 && value < 1) return '<1%';
  return `${Math.round(value)}%`;
}

/** @param {number} count @param {string} one @param {string} [many] */
export const plural = (count, one, many = `${one}s`) => (count === 1 ? one : many);
