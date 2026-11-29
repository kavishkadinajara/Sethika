import type { SessionState } from "@/auth/session-client";
import type { PublicNeed } from "@/giving/types";
import { ANONYMOUS, createApiStub, DONOR, STAFF } from "@/test-utils/api-stub";
import { json, press, render, type } from "@/test-utils/render";

import { InstitutionNeeds } from "./institution-needs";

/*  An institution's needs and pledging from the phone (plan 09, M12, M13), against the API
    stubbed at the app's own client boundary. The names are made up for tests.            */

const mockApi = createApiStub();
let mockSession: SessionState = DONOR;

jest.mock("@/api/http", () => ({ getJson: (path: string) => mockApi.getJson(path) }));
jest.mock("@/auth/session-provider", () => ({ useSession: () => mockSession, useSessionClient: () => mockApi.client }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => jest.requireActual("react-native-safe-area-context/jest/mock").default);

const SLUG = "test-elders-home";
const RICE = "0193f0c2-0000-7000-8000-0000000000a1";
const BOOKS = "0193f0c2-0000-7000-8000-0000000000a2";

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
    institutionSlug: SLUG,
    city: "Peradeniya",
    district: "Kandy",
    districtSi: null,
    districtTa: null,
    ...overrides,
  };
}

const LOOKUPS = {
  categories: [{ code: "DRY_RATIONS", name: "Dry rations", nameSi: null, nameTa: null }],
  units: [{ code: "KG", name: "kg", nameSi: null, nameTa: null }],
};

function serve(needs: PublicNeed[]) {
  mockApi.serve({
    [`GET /api/needs?institution=${SLUG}`]: () => json(200, needs),
    "GET /api/needs/lookups": () => json(200, LOOKUPS),
  });
}

beforeEach(() => {
  mockApi.sent.length = 0;
  mockSession = DONOR;
  serve([need(), need({ publicId: BOOKS, title: "Exercise books", unit: "KG", priority: "Urgent", quantityNeeded: 10, quantityPledged: 10 })]);
});

describe("the needs on an institution's page", () => {
  it("shows each open need with its figures, and says when all of one is pledged", async () => {
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} />);

    screen.getText("What we need");
    screen.getText("Rice for the kitchen");
    screen.getText("Dry rations");
    screen.getText("5 received, 20 spoken for, of 50 kg");
    screen.getText("Urgent");
    screen.getText("All of this is pledged. Thank you.");
    expect(mockApi.sent.every((request) => !request.signedIn)).toBe(true);
  });

  it("shows nothing at all when the institution has no open need", async () => {
    serve([]);
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} />);
    expect(screen.queryText("What we need")).toBeNull();
  });
});

describe("pledging", () => {
  it("sends the quantity on the donor's session, then thanks them and reads the needs again", async () => {
    mockApi.also({ [`POST /api/needs/${RICE}/pledges`]: () => json(201, { publicId: "p-1" }) });
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} />);

    await press(screen.getText("Pledge"));
    screen.getText("30 kg still needed.");
    await type(screen.getTestId("pledge-quantity"), " 2.5 ");
    await press(screen.allMatching("Pledge").at(-1)!);

    const pledge = mockApi.sent.find((request) => request.method === "POST");
    expect(pledge).toEqual({ method: "POST", path: `/api/needs/${RICE}/pledges`, body: { quantity: 2.5, expectedDate: null }, signedIn: true });
    screen.getText("Your pledge is recorded. Thank you.");
    expect(mockApi.sent.filter((request) => request.path === `/api/needs?institution=${SLUG}`)).toHaveLength(2);
  });

  it("refuses a quantity that is not a number above zero, without asking the API", async () => {
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} />);

    await press(screen.getText("Pledge"));
    await type(screen.getTestId("pledge-quantity"), "0");
    await press(screen.allMatching("Pledge").at(-1)!);

    screen.getText("Enter a number above zero, with at most two decimals.");
    expect(mockApi.sent.some((request) => request.method === "POST")).toBe(false);
  });

  it("says so when others pledged the rest first", async () => {
    mockApi.also({ [`POST /api/needs/${RICE}/pledges`]: () => json(409, { code: "need_full" }) });
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} />);

    await press(screen.getText("Pledge"));
    await type(screen.getTestId("pledge-quantity"), "30");
    await press(screen.allMatching("Pledge").at(-1)!);

    screen.getText("There is not that much left of this need: others pledged first. Look again and pledge what is left.");
  });

  it("asks a visitor to sign in, and names the need to come back to", async () => {
    mockSession = ANONYMOUS;
    const onSignIn = jest.fn();
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={onSignIn} />);

    await press(screen.getText("Pledge"));
    screen.getText("Sign in to pledge, so the institution knows who is coming. You will come back to this need.");
    await press(screen.getText("Sign in"));

    expect(onSignIn).toHaveBeenCalledWith("/sign-in", RICE);
  });

  it("opens the sheet again on the need the route names, once the needs have loaded", async () => {
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} pledgeTo={RICE} />);
    screen.getText("Pledge to Rice for the kitchen");
  });

  it("does not open the sheet on a need the route names once all of it is pledged", async () => {
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} pledgeTo={BOOKS} />);
    screen.getText("Exercise books");
    expect(screen.queryText("Pledge to Exercise books")).toBeNull();
  });

  it("keeps an institution's own session from pledging", async () => {
    mockSession = STAFF;
    const screen = await render(<InstitutionNeeds slug={SLUG} onSignIn={jest.fn()} />);

    await press(screen.getText("Pledge"));
    screen.getText("You are working in an institution. Pledges are made from your own account.");
  });
});
