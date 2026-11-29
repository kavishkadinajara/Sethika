import type { SessionState } from "@/auth/session-client";
import type { DonorAppointment } from "@/services/types";
import { ANONYMOUS, createApiStub, DONOR, STAFF } from "@/test-utils/api-stub";
import { json, press, render, type } from "@/test-utils/render";

import { MyServices } from "./my-services";

/*  The donor's service requests under My bookings (Phase E, 8.9), against the API stubbed at
    the app's own client boundary. Today is 2026-11-29 in Colombo.                          */

const mockApi = createApiStub();
let mockSession: SessionState = DONOR;

jest.mock("@/api/http", () => ({ getJson: (path: string) => mockApi.getJson(path) }));
jest.mock("@/auth/session-provider", () => ({ useSession: () => mockSession, useSessionClient: () => mockApi.client }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

function appointment(overrides: Partial<DonorAppointment> = {}): DonorAppointment {
  return {
    appointmentNo: "SA-2026-00042",
    status: "Requested",
    startsAt: "2026-11-30T04:30:00Z",
    endsAt: "2026-11-30T06:00:00Z",
    institution: "test-elders-home",
    institutionName: "Test Elders' Home",
    institutionNameSi: null,
    institutionNameTa: null,
    serviceType: "t-1",
    serviceName: "Evening pirith",
    serviceNameSi: null,
    serviceNameTa: null,
    locationMode: "AtInstitution",
    address: null,
    occasion: null,
    note: null,
    createdAt: "2026-11-20T04:30:00Z",
    rejectReason: null,
    cancelReason: null,
    canCancel: true,
    ...overrides,
  };
}

beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true, now: new Date("2026-11-29T04:00:00Z") });
  mockApi.sent.length = 0;
  mockSession = DONOR;
  mockApi.serve({
    "GET /api/appointments/mine": () =>
      json(200, [
        appointment(),
        appointment({ appointmentNo: "SA-2026-00007", status: "Rejected", startsAt: "2026-12-05T04:30:00Z", endsAt: "2026-12-05T06:00:00Z", rejectReason: "No monks free", canCancel: false }),
      ]),
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("my service requests", () => {
  it("shows what is coming in Colombo time, and what did not go ahead with the reason", async () => {
    const screen = await render(<MyServices />);

    screen.getText("My service requests");
    screen.getText("Evening pirith · 10:00–11:30");
    screen.getText("Tomorrow · At the institution · SA-2026-00042");
    screen.getText("Waiting for their reply. We will text you.");
    screen.getText("Not accepted: No monks free");
    expect(screen.allMatching("Cancel request")).toHaveLength(1);
  });

  it("cancels with the reason given, then reads the list again", async () => {
    mockApi.also({ "POST /api/appointments/SA-2026-00042/cancel": () => json(200, { appointmentNo: "SA-2026-00042", status: "Cancelled" }) });
    const screen = await render(<MyServices />);

    await press(screen.getText("Cancel request"));
    await type(screen.getTestId("cancel-reason"), " Unwell ");
    await press(screen.allMatching("Cancel request").at(-1)!);

    expect(mockApi.sent.find((r) => r.method === "POST")).toEqual({
      method: "POST",
      path: "/api/appointments/SA-2026-00042/cancel",
      body: { reason: "Unwell" },
      signedIn: true,
    });
    screen.getText("SA-2026-00042 is cancelled.");
    expect(mockApi.sent.filter((r) => r.path === "/api/appointments/mine")).toHaveLength(2);
  });

  it("is quiet for a donor who never asked, a visitor and an institution session", async () => {
    mockApi.serve({ "GET /api/appointments/mine": () => json(200, []) });
    expect((await render(<MyServices />)).queryText("My service requests")).toBeNull();

    mockApi.sent.length = 0;
    for (const session of [ANONYMOUS, STAFF]) {
      mockSession = session;
      expect((await render(<MyServices />)).queryText("My service requests")).toBeNull();
    }
    expect(mockApi.sent).toHaveLength(0);
  });
});
