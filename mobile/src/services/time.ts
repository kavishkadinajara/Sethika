import { addDays, colomboToday, daysBetween } from "@/bookings/calendar";

import type { AppointmentStatus } from "./types";

/*  Service times (Phase E, V7, V11, V28), the web's rules (web/lib/services/time.ts). The API
    stores UTC instants; a donor picks a Colombo date and a start time on the 15-minute grid.
    Colombo is UTC+05:30 all year, with no summer time, so the phone adds 330 minutes rather
    than asking Hermes's Intl for a time zone it may not carry.                              */

/** The grid, in minutes (TimeBlocks.Minutes). */
export const STEP_MINUTES = 15;

/** The first and last start times offered (V11: a default, not a rule). */
export const FIRST_START = "05:00";
export const LAST_START = "21:00";

const COLOMBO_OFFSET_MINUTES = 330;

/** "HH:mm" moved by `steps` of the grid, held between the first and last start times. */
export function stepTime(time: string, steps: number): string {
  const moved = toMinutes(time) + steps * STEP_MINUTES;
  return fromMinutes(Math.min(toMinutes(LAST_START), Math.max(toMinutes(FIRST_START), moved)));
}

/** "HH:mm" plus a duration, for showing when a service would end ("10:00" + 180 = "13:00"). */
export function endTime(start: string, durationMinutes: number): string {
  return fromMinutes((toMinutes(start) + durationMinutes) % (24 * 60));
}

/** A UTC instant as Colombo wall time: the date and "HH:mm". */
export function colomboParts(utc: string): { date: string; time: string } {
  const shifted = new Date(new Date(utc).getTime() + COLOMBO_OFFSET_MINUTES * 60_000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** The first and last Colombo dates a service with this advance window may be asked for. */
export function requestWindow(today: string, minAdvanceDays: number, maxAdvanceDays: number): { first: string; last: string } {
  return { first: addDays(today, minAdvanceDays), last: addDays(today, maxAdvanceDays) };
}

/** Whole hours and the minutes left over, for "3 hours" or "1 hour 30 min". */
export function hoursAndMinutes(durationMinutes: number): { hours: number; minutes: number } {
  return { hours: Math.floor(durationMinutes / 60), minutes: durationMinutes % 60 };
}

/** A request as the list shows it: its Colombo day and times, and how many days away it is. */
export type ShownAppointment<T> = T & { date: string; startTime: string; endTime: string; away: number };

/**
 * The donor's requests split as the web splits them: what is still coming (asked for or confirmed,
 * today or later), soonest first, and everything else in the API's order, latest first.
 */
export function splitAppointments<T extends { startsAt: string; endsAt: string; status: AppointmentStatus }>(
  appointments: T[],
  today: string = colomboToday(),
): { upcoming: ShownAppointment<T>[]; past: ShownAppointment<T>[] } {
  const shown = appointments.map((a) => {
    const start = colomboParts(a.startsAt);
    return { ...a, date: start.date, startTime: start.time, endTime: colomboParts(a.endsAt).time, away: daysBetween(today, start.date) };
  });
  const coming = (a: ShownAppointment<T>) => a.date >= today && (a.status === "Requested" || a.status === "Approved");
  return {
    upcoming: shown.filter(coming).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    past: shown.filter((a) => !coming(a)),
  };
}

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function fromMinutes(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
