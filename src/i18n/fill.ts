/* Fill the config placeholders used across the string dictionaries, so no
   string names the couple or venue directly. Pure module. */
import { WEDDING, COUPLE_NAMES } from '../config/wedding';

const VARS: Record<string, string> = {
  couple: COUPLE_NAMES,
  first: WEDDING.couple.first,
  second: WEDDING.couple.second,
  venue: WEDDING.venue.name,
  area: WEDDING.venue.area,
  city: WEDDING.venue.city,
  weddingDate: WEDDING.date.short,
  email: WEDDING.contact.email,
};

export function fillConfigVars(s: string): string {
  return s.replace(/\{(couple|first|second|venue|area|city|weddingDate|email)\}/g, (_, k: string) => VARS[k]);
}
