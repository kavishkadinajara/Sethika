import type { SessionState } from "@/auth/session-client";
import type { ScheduleItem } from "@/services/types";
import { createApiStub, DONOR, STAFF } from "@/test-utils/api-stub";
import { json, press, render, type } from "@/test-utils/render";

import { ScheduleView } from "./schedule-view";

/*  A religious leader's own schedule on the phone (Phase E, promise 4), against the API stubbed
    at the app's own client boundary. The names and numbers are made up for tests.          */

const mockApi = createApiStub();
let mockSession: SessionState = STAFF;
let mockHeld: string[] = [];

jest.mock("@/api/http", () => ({ getJson: (path: string) => mockApi.getJson(path) }));
jest.mock("@/auth/session-provider", () => ({ useSession: () => mockSession, useSessionClient: () => mockApi.client }));
jest.mock("@/auth/permission-provider", () => ({
  usePermissions: () => ({ ready: true, can: (code: string) => mockHeld.includes(code) }),
}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const SCHEDULE = "/api/institution/schedule";

function item(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    appointmentNo: "SA-2026-00042",
    startsAt: "2026-12-03T12:30:00Z",
    endsAt: "2026-12-03T14:00:00Z",
    serviceType: "t-1",
    serviceName: "Evening pirith",
    serviceNameSi: null,
    serviceNameTa: null,
    locationMode: "AtDonorPlace",
    address: "7 Lake Road, Kandy",
    occasion: "House-warming",
    donorName: "A. Donor",
    donorPhone: "+94770000000",
    response: "Pending",
    ...overrides,
  };
}

beforeEach(() => {
  mockApi.sent.length = 0;
  mockSession = STAFF;
  mockHeld = ["SERVICES.MYSCHEDULE.VIEW", "SERVICES.MYSCHEDULE.EDIT"];
  mockApi.serve({
    [`GET ${SCHEDULE}`]: () => json(200, [item(), item({ appointmentNo: "SA-2026-00050", response: "Accepted", locationMode: "AtInstitution", address: null })]),
  });
});

describe("a leader's schedule", () => {
  it("shows each assignment in Colombo time, where, who asked, and the leader's answer", async () => {
    const screen = await render(<ScheduleView />);

    screen.getText("Thursday, 3 December 2026 · 18:00–19:30");
    screen.getText("At the donor's home: 7 Lake Road, Kandy");
    screen.getText("+94770000000");
    screen.getText("Please answer");
    screen.getText("You accepted");
    expect(screen.allMatching("Accept")).toHaveLength(1);
    expect(screen.allMatching("I cannot come")).toHaveLength(2);
  });

  it("accepts with one tap and reads the schedule again", async () => {
    mockApi.also({ [`POST ${SCHEDULE}/SA-2026-00042/respond`]: () => new Response(null, { status: 200 }) });
    const screen = await render(<ScheduleView />);

    await press(screen.getText("Accept"));

    expect(mockApi.sent.find((r) => r.method === "POST")).toEqual({
      method: "POST",
      path: `${SCHEDULE}/SA-2026-00042/respond`,
      body: { accept: true, reason: null },
      signedIn: true,
    });
    screen.getText("You accepted SA-2026-00042.");
    expect(mockApi.sent.filter((r) => r.path === SCHEDULE)).toHaveLength(2);
  });

  it("declines with the reason given, and says the institution is told", async () => {
    mockApi.also({ [`POST ${SCHEDULE}/SA-2026-00050/respond`]: () => new Response(null, { status: 200 }) });
    const screen = await render(<ScheduleView />);

    await press(screen.allMatching("I cannot come")[1]);
    await type(screen.getTestId("decline-reason"), " Away that week ");
    await press(screen.allMatching("I cannot come").at(-1)!);

    expect(mockApi.sent.find((r) => r.method === "POST")?.body).toEqual({ accept: false, reason: "Away that week" });
    screen.getText("The institution is told you cannot come to SA-2026-00050.");
  });

  it("says why when the API refuses the answer", async () => {
    mockApi.also({ [`POST ${SCHEDULE}/SA-2026-00042/respond`]: () => json(409, { code: "already_over" }) });
    const screen = await render(<ScheduleView />);

    await press(screen.getText("Accept"));
    screen.getText("This appointment has already ended.");
    expect(screen.queryText("You accepted SA-2026-00042.")).toBeNull();
  });

  it("offers no answers without the edit permission", async () => {
    mockHeld = ["SERVICES.MYSCHEDULE.VIEW"];
    const screen = await render(<ScheduleView />);

    screen.getText("Please answer");
    expect(screen.queryText("Accept")).toBeNull();
    expect(screen.queryText("I cannot come")).toBeNull();
  });

  it("asks nothing of the API for a donor or a session without the permission", async () => {
    for (const [session, held] of [
      [DONOR, ["SERVICES.MYSCHEDULE.VIEW"]],
      [STAFF, []],
    ] as const) {
      mockSession = session;
      mockHeld = [...held];
      await render(<ScheduleView />);
    }
    expect(mockApi.sent).toHaveLength(0);
  });

  it("says when nothing is assigned", async () => {
    mockApi.serve({ [`GET ${SCHEDULE}`]: () => json(200, []) });
    const screen = await render(<ScheduleView />);
    screen.getText("Nothing assigned to you yet.");
  });
});
