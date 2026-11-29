import { useMemo } from "react";

import { useSessionClient } from "@/auth/session-provider";
import type { BookingResult } from "@/bookings/api";
import type { BookingFailure } from "@/bookings/errors";

import type { AppointmentStatus, DonorAppointment, ScheduleItem, ServiceRequest } from "./types";

/*  The religious-service calls the phone makes (Phase E), the twin of web/lib/services/api.ts.
    An institution's services come with its public page (getInstitution, V25). Everything here
    needs a session: the donor's own for asking and cancelling, an institution's for a leader's
    schedule. Every call resolves.                                                            */

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function createServiceApi(signedIn: Fetch) {
  const no = (appointmentNo: string) => encodeURIComponent(appointmentNo);
  return {
    request: (request: ServiceRequest): Promise<BookingResult<{ appointmentNo: string; status: AppointmentStatus }>> =>
      read(() => signedIn("/api/appointments", post(request))),

    listMine: (): Promise<BookingResult<DonorAppointment[]>> => read(() => signedIn("/api/appointments/mine")),

    cancelMine: (appointmentNo: string, reason: string | null): Promise<BookingResult<unknown>> =>
      read(() => signedIn(`/api/appointments/${no(appointmentNo)}/cancel`, post({ reason }))),

    /** The signed-in leader's own assignments still to come (V33). */
    getSchedule: (): Promise<BookingResult<ScheduleItem[]>> => read(() => signedIn("/api/institution/schedule")),

    /** The leader's answer; declining frees their time and tells the institution (V6). */
    respond: (appointmentNo: string, accept: boolean, reason: string | null): Promise<BookingResult<unknown>> =>
      read(() => signedIn(`/api/institution/schedule/${no(appointmentNo)}/respond`, post({ accept, reason }))),
  };
}

export type ServiceApi = ReturnType<typeof createServiceApi>;

export function useServiceApi(): ServiceApi {
  const client = useSessionClient();
  return useMemo(() => createServiceApi((path, init) => client.fetch(path, init)), [client]);
}

/** An empty 200 (some answers carry no body) reads as null. */
async function read<T>(call: () => Promise<Response>): Promise<BookingResult<T>> {
  const failed = (failure: BookingFailure): BookingResult<T> => ({ ok: false, failure });
  let response: Response;
  try {
    response = await call();
  } catch {
    return failed({ status: 0, code: null, fields: [] });
  }

  if (response.ok) {
    try {
      const text = await response.text();
      return { ok: true, value: (text ? JSON.parse(text) : null) as T };
    } catch {
      return failed({ status: response.status, code: null, fields: [] });
    }
  }

  let body: { code?: unknown; fields?: unknown } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // Not JSON: a proxy's page, a rate limiter's empty 429.
  }
  return failed({
    status: response.status,
    code: typeof body.code === "string" ? body.code : null,
    fields: Array.isArray(body.fields) ? body.fields.filter((field): field is string => typeof field === "string") : [],
  });
}
