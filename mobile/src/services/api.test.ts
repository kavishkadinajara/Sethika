import { createServiceApi } from "./api";
import { serviceErrorKey } from "./errors";
import { mayOpenSchedule, SCHEDULE_VIEW } from "./schedule";
import { ANONYMOUS, DONOR, STAFF } from "@/test-utils/api-stub";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function harness(answer: () => Response) {
  const calls: { path: string; init?: RequestInit }[] = [];
  const api = createServiceApi(async (path, init) => {
    calls.push({ path, init });
    return answer();
  });
  return { api, calls, body: (i = 0) => JSON.parse(calls[i].init?.body as string) };
}

describe("createServiceApi", () => {
  it("asks for a service on the donor's session", async () => {
    const { api, calls, body } = harness(() => json(201, { appointmentNo: "SA-2026-00001", status: "Requested" }));
    const request = { serviceType: "t-1", date: "2026-12-01", startTime: "09:15", location: "AtInstitution" as const, address: null, occasion: null, note: null };

    expect(await api.request(request)).toEqual({ ok: true, value: { appointmentNo: "SA-2026-00001", status: "Requested" } });
    expect(calls[0].path).toBe("/api/appointments");
    expect(calls[0].init?.method).toBe("POST");
    expect(body()).toEqual(request);
  });

  it("lists, cancels, reads the schedule and answers, by public number only", async () => {
    const { api, calls, body } = harness(() => new Response(null, { status: 200 }));

    expect(await api.listMine()).toEqual({ ok: true, value: null });
    await api.cancelMine("SA/1", "Unwell");
    await api.getSchedule();
    await api.respond("SA-2", false, null);

    expect(calls.map((c) => [c.init?.method ?? "GET", c.path])).toEqual([
      ["GET", "/api/appointments/mine"],
      ["POST", "/api/appointments/SA%2F1/cancel"],
      ["GET", "/api/institution/schedule"],
      ["POST", "/api/institution/schedule/SA-2/respond"],
    ]);
    expect(body(1)).toEqual({ reason: "Unwell" });
    expect(body(3)).toEqual({ accept: false, reason: null });
  });

  it("turns refusals and a lost connection into failures", async () => {
    const refused = harness(() => json(400, { code: "address_required", fields: ["address"] }));
    expect(await refused.api.listMine()).toEqual({ ok: false, failure: { status: 400, code: "address_required", fields: ["address"] } });

    const offline = createServiceApi(async () => {
      throw new TypeError("Network request failed");
    });
    expect(await offline.getSchedule()).toEqual({ ok: false, failure: { status: 0, code: null, fields: [] } });
  });
});

describe("serviceErrorKey", () => {
  it("words a service code with its own sentence, anything else as a booking failure", () => {
    expect(serviceErrorKey({ status: 409, code: "too_soon", fields: [] })).toBe("Services.errors.too_soon");
    expect(serviceErrorKey({ status: 409, code: "cancel_window_closed", fields: [] })).toBe("Services.errors.cancel_window_closed");
    expect(serviceErrorKey({ status: 0, code: null, fields: [] })).not.toMatch(/^Services\./);
  });
});

describe("mayOpenSchedule", () => {
  const holds = (code: string) => code === SCHEDULE_VIEW;

  it("is for a session acting for an institution that may see its own schedule", () => {
    expect(mayOpenSchedule(STAFF, holds)).toBe(true);
    expect(mayOpenSchedule(STAFF, () => false)).toBe(false);
    expect(mayOpenSchedule(DONOR, holds)).toBe(false);
    expect(mayOpenSchedule(ANONYMOUS, holds)).toBe(false);
  });
});
