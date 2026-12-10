/* ============================================================================
   Date / time formatting: always in the wedding's time zone, with the zone
   shown. The zone and its label come from src/config/wedding.ts.
   ============================================================================ */

import { HTML_LANG, type Locale } from './config';
import { WEDDING } from '../config/wedding';

export const EVENT_TZ = WEDDING.timeZone;
export const EVENT_TZ_LABEL = WEDDING.timeZoneLabel;

/** Format a date in the event time zone using the locale's BCP-47 tag. */
export function formatDate(
  date: Date,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
): string {
  return new Intl.DateTimeFormat(HTML_LANG[locale], { timeZone: EVENT_TZ, ...options }).format(date);
}

/** Format a time in the event time zone and append the zone label (e.g. "3:30 PM ET"). */
export function formatTime(date: Date, locale: Locale): string {
  const time = new Intl.DateTimeFormat(HTML_LANG[locale], {
    timeZone: EVENT_TZ,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `${time} ${EVENT_TZ_LABEL}`;
}
