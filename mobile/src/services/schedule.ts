import type { SessionState } from "@/auth/session-client";

/*  A religious leader's own schedule on the phone (Phase E, promise 4; PHASE-F-MOBILE F79). */

export const SCHEDULE_VIEW = "SERVICES.MYSCHEDULE.VIEW";
export const SCHEDULE_EDIT = "SERVICES.MYSCHEDULE.EDIT";

/**
 * Whether this session has a Schedule tab. As with Today, the session must act for an institution:
 * `/api/institution/schedule` answers `no_institution` without one. Hiding the tab is UX; the API decides.
 */
export function mayOpenSchedule(session: SessionState, can: (code: string) => boolean): boolean {
  return session.status === "authenticated" && session.activeInstitution !== null && can(SCHEDULE_VIEW);
}
