import { router } from "expo-router";

import type { SessionState } from "@/auth/session-client";
import type { PublicServiceType } from "@/services/types";
import { ANONYMOUS, createApiStub, DONOR, STAFF } from "@/test-utils/api-stub";
import { institution } from "@/test-utils/fixtures";
import { isDisabled, json, press, render, type } from "@/test-utils/render";

import { ServicesOffered } from "./services-offered";

/*  Asking for a religious service from the phone (Phase E, flow 1) against the API, stubbed at
    the app's own client boundary. Today is 2026-11-29 in Colombo; the service is asked for 2 to
    60 days ahead. The names are made up for tests.                                          */

const mockApi = createApiStub();
let mockSession: SessionState = DONOR;

jest.mock("@/api/http", () => ({ getJson: (path: string) => mockApi.getJson(path) }));
jest.mock("@/auth/session-provider", () => ({ useSession: () => mockSession, useSessionClient: () => mockApi.client }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const PIRITH = "0193f0c2-0000-7000-8000-0000000000b1";

function service(overrides: Partial<PublicServiceType> = {}): PublicServiceType {
  return {
    publicId: PIRITH,
    name: "Evening pirith",
    nameSi: null,
    nameTa: null,
    description: null,
    durationMinutes: 90,
    locationMode: "Either",
    minAdvanceDays: 2,
    maxAdvanceDays: 60,
    ...overrides,
  };
}

const TOO_SOON = "That day is too soon to ask for. Please choose a later day.";

const place = (s: PublicServiceType = service()) => institution({ services: [s] });

beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true, now: new Date("2026-11-29T04:00:00Z") });
  jest.mocked(router.navigate).mockClear();
  mockApi.sent.length = 0;
  mockSession = DONOR;
  mockApi.serve({ "POST /api/appointments": () => json(201, { appointmentNo: "SA-2026-00042", status: "Requested" }) });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("the services on an institution's page", () => {
  it("says what each is, how long it takes and how far ahead to ask", async () => {
    const screen = await render(<ServicesOffered institution={place()} onSignIn={jest.fn()} />);

    screen.getText("Religious services");
    screen.getText("Evening pirith");
    screen.getText("About 1 hour 30 min · At the institution or at your home");
    screen.getText("Ask at least 2 days ahead");
  });

  it("shows nothing when the institution offers none", async () => {
    const screen = await render(<ServicesOffered institution={institution()} onSignIn={jest.fn()} />);
    expect(screen.queryText("Religious services")).toBeNull();
  });
});

describe("asking", () => {
  it("sends the day, the time on the grid, the place and the words, then gives the request's number", async () => {
    const screen = await render(<ServicesOffered institution={place()} onSignIn={jest.fn()} />);

    await press(screen.getText("Ask for this service"));
    await press(screen.getTestId("day-2026-12-03"));
    await press(screen.getLabel("15 minutes later"));
    await press(screen.getLabel("15 minutes later"));
    screen.getText("It would end at about 11:00.");
    await press(screen.getText("At my home"));
    await type(screen.getTestId("service-address"), " 7 Lake Road, Kandy ");
    await type(screen.getTestId("service-occasion"), "House-warming");
    await press(screen.getText("Send request"));

    expect(mockApi.sent).toEqual([
      {
        method: "POST",
        path: "/api/appointments",
        body: {
          serviceType: PIRITH,
          date: "2026-12-03",
          startTime: "09:30",
          location: "AtDonorPlace",
          address: "7 Lake Road, Kandy",
          occasion: "House-warming",
          note: null,
        },
        signedIn: true,
      },
    ]);
    screen.getText("Request sent");
    screen.getText("SA-2026-00042");

    await press(screen.getText("See my service requests"));
    expect(router.navigate).toHaveBeenCalledWith("/bookings");
  });

  it("will not take a day outside the window, and asks for a day before sending", async () => {
    const screen = await render(<ServicesOffered institution={place(service({ maxAdvanceDays: 5 }))} onSignIn={jest.fn()} />);

    await press(screen.getText("Ask for this service"));
    expect(isDisabled(screen.getLabel("Previous month"))).toBe(true);
    expect(screen.getLabel(/^Thursday, 10 December 2026/).props.accessibilityLabel).toBe("Thursday, 10 December 2026. Not open for requests");
    await press(screen.getTestId("day-2026-12-10"));
    await press(screen.getText("Send request"));

    screen.getText("Please choose a day.");
    expect(mockApi.sent).toHaveLength(0);
  });

  it("sends no address once the donor moves it back to the institution, and stops the time at 05:00", async () => {
    const screen = await render(<ServicesOffered institution={place()} onSignIn={jest.fn()} />);

    await press(screen.getText("Ask for this service"));
    await press(screen.getTestId("day-2026-12-03"));
    for (let step = 0; step < 16; step++) await press(screen.getLabel("15 minutes earlier"));
    expect(screen.getTestId("service-time").props.children).toBe("05:00");
    expect(isDisabled(screen.getLabel("15 minutes earlier"))).toBe(true);
    await press(screen.getText("At my home"));
    await type(screen.getTestId("service-address"), "7 Lake Road");
    await press(screen.getText("At Test Elders' Home"));
    await press(screen.getText("Send request"));

    expect(mockApi.sent[0].body).toMatchObject({ startTime: "05:00", location: "AtInstitution", address: null });
  });

  it("asks for the address when it is held at the donor's home", async () => {
    const screen = await render(<ServicesOffered institution={place(service({ locationMode: "AtDonorPlace" }))} onSignIn={jest.fn()} />);

    await press(screen.getText("Ask for this service"));
    screen.getText("Held at your home");
    await press(screen.getTestId("day-2026-12-03"));
    await press(screen.getText("Send request"));

    screen.getText("Please give the address.");
    expect(mockApi.sent).toHaveLength(0);
  });

  it("puts the API's refusal into words", async () => {
    mockApi.serve({ "POST /api/appointments": () => json(409, { code: "too_soon" }) });
    const screen = await render(<ServicesOffered institution={place(service({ locationMode: "AtInstitution" }))} onSignIn={jest.fn()} />);

    await press(screen.getText("Ask for this service"));
    await press(screen.getTestId("day-2026-12-03"));
    await press(screen.getText("Send request"));

    screen.getText(TOO_SOON);
    expect(screen.queryText("Request sent")).toBeNull();
  });

  it("asks a visitor to sign in, and names the service to come back to", async () => {
    mockSession = ANONYMOUS;
    const onSignIn = jest.fn();
    const screen = await render(<ServicesOffered institution={place()} onSignIn={onSignIn} />);

    await press(screen.getText("Ask for this service"));
    await press(screen.getText("Sign in"));
    expect(onSignIn).toHaveBeenCalledWith("/sign-in", PIRITH);
  });

  it("opens the sheet again on the service the route names", async () => {
    const screen = await render(<ServicesOffered institution={place()} askFor={PIRITH} onSignIn={jest.fn()} />);
    screen.getText("Send request");
  });

  it("keeps an institution's own session from asking", async () => {
    mockSession = STAFF;
    const screen = await render(<ServicesOffered institution={place()} onSignIn={jest.fn()} />);

    await press(screen.getText("Ask for this service"));
    expect(screen.queryText("Send request")).toBeNull();
  });
});
