import { getCalendars } from "expo-localization";

/**
 * The phone's time zone, as an IANA name ("Europe/Madrid"): the one its calendar
 * uses, or the JavaScript engine's when the phone gives none. The database uses
 * it to move a workout by whole days of the phone (move_finished_workout).
 */
export function deviceTimeZone(): string {
  return getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}
