import type { SessionState } from "@/auth/session-client";
import { waitingRequests } from "@/bookings/today";
import { createApiStub, STAFF } from "@/test-utils/api-stub";
import { calendarBooking, slotDay, tableSlot } from "@/test-utils/fixtures";
import { json, press, render, type } from "@/test-utils/render";

import { TodayView } from "./today-view";

/*  Answering requests from Today (F83), against the API stubbed at the app's own client
    boundary. Today is 2026-11-10 in Colombo. The names are made up for tests.          */

const mockApi = createApiStub();
let mockSession: SessionState = STAFF;
let mockHeld: string[] = [];

jest.mock("@/api/http", () => ({ getJson: (path: string) => mockApi.getJson(path) }));
jest.mock("@/auth/session-provider", () => ({ useSession: () => mockSession, useSessionClient: () => mockApi.client }));
jest.mock("@/auth/permission-provider", () => ({
  usePermissions: () => ({ ready: true, can: (code: string) => mockHeld.includes(code) }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const VIEW = "BOOKINGS.CALENDAR.VIEW";
const APPROVE = "BOOKINGS.CALENDAR.APPROVE";
const REJECT = "BOOKINGS.CALENDAR.REJECT";
const DATE = "2026-11-10";
const SOON = "BK-2026-000010";
const LATER = "BK-2026-000011";

const TODAY_PATH = "GET /api/institution/today";
const DAY_PATH = `GET /api/institution/bookings?from=${DATE}&to=${DATE}`;
const WAITING_PATH = `GET /api/institution/bookings?from=${DATE}&to=2027-01-10&status=Requested`;

const REQUESTS = [
  slotDay({ date: "2026-11-20", startTime: "18:00", slotName: "Dinner", bookings: [calendarBooking({ bookingNo: LATER, status: "Requested", donorName: "Kamal Silva" })] }),
  slotDay({ date: "2026-11-12", bookings: [calendarBooking({ bookingNo: SOON, status: "Requested", donorName: "Nimali Perera", headcount: 30 })] }),
];

const posts = () => mockApi.sent.filter((request) => request.method === "POST");

beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true, now: new Date("2026-11-10T04:00:00Z") });
  mockApi.sent.length = 0;
  mockSession = STAFF;
  mockHeld = [VIEW, APPROVE, REJECT];
  mockApi.serve({
    [TODAY_PATH]: () => json(200, { date: DATE, slots: [tableSlot()] }),
    [DAY_PATH]: () => json(200, []),
    [WAITING_PATH]: () => json(200, REQUESTS),
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("waitingRequests", () => {
  it("lists every request, soonest first, with its day and meal, and leaves the rest out", () => {
    const days = [...REQUESTS, slotDay({ date: "2026-11-11", bookings: [calendarBooking({ bookingNo: "BK-X", status: "Approved" })] })];
    expect(waitingRequests(days).map((r) => [r.date, r.startTime, r.booking.bookingNo])).toEqual([
      ["2026-11-12", "11:30", SOON],
      ["2026-11-20", "18:00", LATER],
    ]);
  });
});

describe("answering requests on Today", () => {
  it("lists what is waiting, soonest first, with who asked and for how many", async () => {
    const screen = await render(<TodayView />);

    screen.getText("Waiting for you");
    screen.getText("Thursday, 12 November 2026 · 11:30 · Lunch");
    screen.getText("Friday, 20 November 2026 · 18:00 · Dinner");
    const lines = screen.allText();
    expect(lines.indexOf("Nimali Perera")).toBeLessThan(lines.indexOf("Kamal Silva"));
    screen.getText(`30 people · The institution prepares it · ${SOON}`);
  });

  it("accepts with one tap, says the donor was texted, and reads the day again", async () => {
    mockApi.also({ [`POST /api/institution/bookings/${SOON}/approve`]: () => json(200, { bookingNo: SOON, status: "Approved" }) });
    const screen = await render(<TodayView />);
    const reads = mockApi.sent.length;

    await press(screen.allMatching("Accept")[0]);

    expect(posts()).toEqual([{ method: "POST", path: `/api/institution/bookings/${SOON}/approve`, body: null, signedIn: true }]);
    screen.getText(`${SOON} accepted. The donor has been texted.`);
    expect(mockApi.sent.length).toBeGreaterThan(reads + 1);
  });

  it("turns one down only with a reason, which goes to the API", async () => {
    mockApi.also({ [`POST /api/institution/bookings/${LATER}/reject`]: () => json(200, { bookingNo: LATER, status: "Rejected" }) });
    const screen = await render(<TodayView />);

    await press(screen.allMatching("Do not accept")[1]);
    await press(screen.allMatching("Do not accept")[1]);
    screen.getText("Please give a reason.");
    expect(posts()).toHaveLength(0);

    await type(screen.getTestId(`reject-reason-${LATER}`), "  The hall is closed that week. ");
    await press(screen.allMatching("Do not accept")[1]);

    expect(posts()).toEqual([
      { method: "POST", path: `/api/institution/bookings/${LATER}/reject`, body: { reason: "The hall is closed that week." }, signedIn: true },
    ]);
    screen.getText(`${LATER} not accepted. The donor has been texted.`);
  });

  it("offers only what the role may do", async () => {
    mockHeld = [VIEW, REJECT];
    const screen = await render(<TodayView />);

    expect(screen.queryText("Accept")).toBeNull();
    expect(screen.allMatching("Do not accept")).toHaveLength(2);
  });

  it("does not read or show requests for a role that cannot answer them", async () => {
    mockHeld = [VIEW];
    const screen = await render(<TodayView />);

    expect(screen.queryText("Waiting for you")).toBeNull();
    expect(mockApi.sent.some((request) => request.path.includes("status=Requested"))).toBe(false);
  });
});
