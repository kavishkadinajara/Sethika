import { isIsoDate } from "./calendar";

/*  Where a donor comes back to after signing in from the booking sheet (plan 03, E33): the same
    institution, meal and day, as a route the institution screen reads again. Only the public ids
    travel (the slug, the slot's publicId, the date), never a database id.                     */

/** The institution screen opened on `slot` and `date`, with the booking sheet for that day. */
export function bookingReturnPath(slug: string, slot: string, date: string): string {
  const query = `slot=${encodeURIComponent(slot)}&date=${encodeURIComponent(date)}`;
  return `/i/${encodeURIComponent(slug)}?${query}`;
}

/** The institution screen with the give sheet open again (plan 09, M8): the donor back from signing in. */
export function giveReturnPath(slug: string): string {
  return `/i/${encodeURIComponent(slug)}?give=1`;
}

/** The institution screen with the pledge sheet open again on `need` (plan 09, M13). */
export function pledgeReturnPath(slug: string, need: string): string {
  return `/i/${encodeURIComponent(slug)}?need=${encodeURIComponent(need)}`;
}

/** The need a return path names, if it is a well-formed public id. */
export function chosenNeed(params: { need?: unknown }): string | null {
  return typeof params.need === "string" && /^[0-9a-fA-F-]{36}$/.test(params.need) ? params.need : null;
}

/** The institution screen with the service request sheet open again on `service` (Phase E). */
export function serviceReturnPath(slug: string, service: string): string {
  return `/i/${encodeURIComponent(slug)}?service=${encodeURIComponent(service)}`;
}

/** The service a return path names, if it is a well-formed public id. */
export function chosenService(params: { service?: unknown }): string | null {
  return typeof params.service === "string" && /^[0-9a-fA-F-]{36}$/.test(params.service) ? params.service : null;
}

/**
 * `next` if it is a route inside this app that sign-in may send the donor to, else null. Only
 * an institution screen qualifies; anything else (another scheme, "//host", a path outside /i/)
 * is dropped, so a crafted link cannot use sign-in to send someone elsewhere.
 */
export function safeReturnPath(next: unknown): string | null {
  if (typeof next !== "string") return null;
  return /^\/i\/[A-Za-z0-9-]{1,150}(\?[A-Za-z0-9=&%._-]*)?$/.test(next) ? next : null;
}

/** The slot and date a return path (or a shared link) names, if both are well formed. */
export function chosenDay(params: { slot?: unknown; date?: unknown }): { slot: string; date: string } | null {
  const slot = typeof params.slot === "string" ? params.slot : null;
  const date = typeof params.date === "string" ? params.date : null;
  return slot && /^[0-9a-fA-F-]{36}$/.test(slot) && isIsoDate(date) ? { slot, date } : null;
}
