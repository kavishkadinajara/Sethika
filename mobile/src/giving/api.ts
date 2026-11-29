import { useMemo } from "react";

import { getJson } from "@/api/http";
import { useSessionClient } from "@/auth/session-provider";
import type { BookingResult } from "@/bookings/api";
import type { BookingFailure } from "@/bookings/errors";

import type { CheckoutForm, GiveInput, MyDonation, MyPayment, MyPledge, NeedLookups, PublicNeed, Receipt } from "./types";

/*  The donor's giving calls (PaymentEndpoints.cs, NeedEndpoints.cs), the twin of web/lib/giving/api.ts.
    The needs board and its lookups are anonymous (M12) and go through http.ts's getJson. Giving and
    pledging need the donor's own session: they go through the session client's fetch, which adds
    the Bearer token and refreshes it once on a 401. Every call resolves.                      */

type Fetch = (path: string, init?: RequestInit) => Promise<Response>;

export function createGivingApi(signedIn: Fetch, anonymous: Fetch = (path) => getJson(path)) {
  return {
    /** One institution's open needs, as its page shows them (M12). */
    listNeeds: (slug: string): Promise<BookingResult<PublicNeed[]>> =>
      read(() => anonymous(`/api/needs?institution=${encodeURIComponent(slug)}`)),

    /** Every institution's open needs (the board, M12); `category` narrows it to one category's code. */
    listBoard: (category: string | null = null): Promise<BookingResult<PublicNeed[]>> =>
      read(() => anonymous(category ? `/api/needs?category=${encodeURIComponent(category)}` : "/api/needs")),

    /** The names of the needs' categories and units. */
    getNeedLookups: (): Promise<BookingResult<NeedLookups>> => read(() => anonymous("/api/needs/lookups")),

    /** Pledges part of a need (M13). The server decides what is left: two donors can reach for the last units at once. */
    pledge: (need: string, quantity: number, expectedDate: string | null): Promise<BookingResult<{ publicId: string }>> =>
      read(() =>
        signedIn(`/api/needs/${encodeURIComponent(need)}/pledges`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quantity, expectedDate }),
        }),
      ),

    listMyPledges: (): Promise<BookingResult<MyPledge[]>> => read(() => signedIn("/api/me/pledges")),

    /** Cancels one of the donor's own open pledges (M14). */
    cancelMyPledge: (pledge: string): Promise<BookingResult<{ publicId: string }>> =>
      read(() => signedIn(`/api/me/pledges/${encodeURIComponent(pledge)}/cancel`, { method: "POST" })),

    /** Every gift an institution recorded for the donor, newest first (M18). */
    listMyDonations: (): Promise<BookingResult<MyDonation[]>> => read(() => signedIn("/api/me/donations")),

    /** One of the donor's receipts; anyone else's answers 404. */
    getMyReceipt: (publicId: string): Promise<BookingResult<Receipt>> =>
      read(() => signedIn(`/api/me/donations/${encodeURIComponent(publicId)}`)),

    /** Writes the order and answers PayHere's signed checkout form (M8). */
    startGift: (slug: string, input: GiveInput): Promise<BookingResult<CheckoutForm>> =>
      read(() =>
        signedIn(`/api/institutions/${encodeURIComponent(slug)}/give`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }),
      ),

    /** One of the donor's own orders, as PayHere's notification left it (M9). */
    getMyPayment: (orderId: string): Promise<BookingResult<MyPayment>> =>
      read(() => signedIn(`/api/me/payments/${encodeURIComponent(orderId)}`)),
  };
}

export type GivingApi = ReturnType<typeof createGivingApi>;

export function useGivingApi(): GivingApi {
  const client = useSessionClient();
  return useMemo(() => createGivingApi((path, init) => client.fetch(path, init)), [client]);
}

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
      return { ok: true, value: (await response.json()) as T };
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
