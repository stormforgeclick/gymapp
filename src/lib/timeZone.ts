import { getCalendars } from "expo-localization";

/**
 * The phone's time zone, as an IANA name ("Europe/Madrid"): the one its calendar
 * uses, or the JavaScript engine's when the phone gives none. The database uses
 * it to move a workout by whole days of the phone (move_finished_workout).
 *
 * It is expected to match the zone the JavaScript engine uses for local dates,
 * where the app counts those days (`daysBetween` in workoutDay.ts): both are the
 * phone's own zone. If they ever differed, the move would land on another day.
 */
export function deviceTimeZone(): string {
  return getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}
