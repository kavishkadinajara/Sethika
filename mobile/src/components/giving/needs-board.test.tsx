import { router } from "expo-router";

import type { SessionState } from "@/auth/session-client";
import type { PublicNeed } from "@/giving/types";
import { ANONYMOUS, createApiStub, DONOR } from "@/test-utils/api-stub";
import { json, press, render } from "@/test-utils/render";

import { NeedsBoard } from "./needs-board";

/*  The needs board on the phone (plan 09, M12), against the API stubbed at the app's own client
    boundary. The names are made up for tests.                                               */

const mockApi = createApiStub();
let mockSession: SessionState = DONOR;

jest.mock("@/api/http", () => ({ getJson: (path: string) => mockApi.getJson(path) }));
jest.mock("@/auth/session-provider", () => ({ useSession: () => mockSession, useSessionClient: () => mockApi.client }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const RICE = "0193f0c2-0000-7000-8000-0000000000a1";

function need(overrides: Partial<PublicNeed> = {}): PublicNeed {
  return {
    publicId: RICE,
    title: "Rice for the kitchen",
    description: null,
    category: "DRY_RATIONS",
    unit: "KG",
    priority: "Normal",
    deadline: null,
    quantityNeeded: 50,
    quantityPledged: 20,
    quantityReceived: 5,
    institutionName: "Test Elders' Home",
    institutionNameSi: null,
    institutionNameTa: null,
    institutionSlug: "test-elders-home",
    city: "Peradeniya",
    district: "Kandy",
    districtSi: null,
    districtTa: null,
    ...overrides,
  };
}

const LOOKUPS = {
  categories: [
    { code: "DRY_RATIONS", name: "Dry rations", nameSi: null, nameTa: null },
    { code: "STATIONERY", name: "Stationery", nameSi: null, nameTa: null },
  ],
  units: [{ code: "KG", name: "kg", nameSi: null, nameTa: null }],
};

beforeEach(() => {
  jest.mocked(router.push).mockClear();
  mockApi.sent.length = 0;
  mockSession = DONOR;
  mockApi.serve({
    "GET /api/needs": () => json(200, [need()]),
    "GET /api/needs?category=STATIONERY": () => json(200, []),
    "GET /api/needs/lookups": () => json(200, LOOKUPS),
  });
});

describe("the needs board", () => {
  it("shows every institution's open needs, each naming its place, without a session", async () => {
    const screen = await render(<NeedsBoard />);

    screen.getText("Rice for the kitchen");
    screen.getText(/^Test Elders' Home/);
    expect(mockApi.sent.every((r) => !r.signedIn)).toBe(true);

    await press(screen.getText(/^Test Elders' Home/));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/i/[slug]", params: { slug: "test-elders-home" } });
  });

  it("narrows to one category, and says when nothing matches", async () => {
    const screen = await render(<NeedsBoard />);

    await press(screen.getText("Stationery"));

    expect(mockApi.sent.some((r) => r.path === "/api/needs?category=STATIONERY")).toBe(true);
    screen.getText("No open need matches what you chose.");
  });

  it("says when no institution has an open need", async () => {
    mockApi.also({ "GET /api/needs": () => json(200, []) });
    const screen = await render(<NeedsBoard />);
    screen.getText("No institution has an open need right now.");
  });

  it("pledges from the board on the donor's session", async () => {
    mockApi.also({ [`POST /api/needs/${RICE}/pledges`]: () => json(201, { publicId: "p-1" }) });
    const screen = await render(<NeedsBoard />);

    await press(screen.getText("Pledge"));
    screen.getText("30 kg still needed.");
  });

  it("sends a visitor to sign in and back to the need on its institution's page", async () => {
    mockSession = ANONYMOUS;
    const screen = await render(<NeedsBoard />);

    await press(screen.getText("Pledge"));
    await press(screen.getText("Sign in"));

    expect(router.push).toHaveBeenCalledWith({ pathname: "/sign-in", params: { next: `/i/test-elders-home?need=${RICE}` } });
  });
});
