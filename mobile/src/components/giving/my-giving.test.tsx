import { router } from "expo-router";

import type { SessionState } from "@/auth/session-client";
import type { MyDonation, MyPledge, Receipt } from "@/giving/types";
import { ANONYMOUS, createApiStub, DONOR, STAFF } from "@/test-utils/api-stub";
import { json, press, render } from "@/test-utils/render";

import { MyGiving } from "./my-giving";
import { ReceiptView } from "./receipt-view";

/*  The donor's own giving and receipts on the phone (plan 09, M4, M18, §5), against the API
    stubbed at the app's own client boundary. The names and numbers are made up for tests. */

const mockApi = createApiStub();
let mockSession: SessionState = DONOR;
let mockHeld: string[] = ["MYGIVING.DONATIONS.VIEW", "MYGIVING.DONATIONS.EDIT"];

jest.mock("@/api/http", () => ({ getJson: (path: string) => mockApi.getJson(path) }));
jest.mock("@/auth/session-provider", () => ({ useSession: () => mockSession, useSessionClient: () => mockApi.client }));
jest.mock("@/auth/permission-provider", () => ({
  usePermissions: () => ({ ready: true, can: (code: string) => mockHeld.includes(code) }),
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const RECEIPT_ID = "0193f0c2-0000-7000-8000-0000000000c1";
const PLEDGE = "0193f0c2-0000-7000-8000-0000000000d1";

const place = { institutionName: "Test Elders' Home", institutionNameSi: null, institutionNameTa: null, institutionSlug: "test-elders-home" };

function donation(overrides: Partial<MyDonation> = {}): MyDonation {
  return { publicId: RECEIPT_ID, receiptNo: "RC-2026-000123", ...place, kind: "Money", amount: 5000, items: null, quantity: null, donatedAt: "2026-11-20T04:30:00Z", isVoided: false, ...overrides };
}

function pledge(overrides: Partial<MyPledge> = {}): MyPledge {
  return {
    publicId: PLEDGE,
    needTitle: "Rice for the kitchen",
    unit: "KG",
    ...place,
    quantity: 10,
    expectedDate: null,
    status: "Pledged",
    receivedQuantity: null,
    cancelReason: null,
    createdAt: "2026-11-20T04:30:00Z",
    receiptPublicId: null,
    receiptNo: null,
    ...overrides,
  };
}

const LOOKUPS = { categories: [], units: [{ code: "KG", name: "kg", nameSi: null, nameTa: null }] };

beforeEach(() => {
  jest.mocked(router.push).mockClear();
  mockApi.sent.length = 0;
  mockSession = DONOR;
  mockHeld = ["MYGIVING.DONATIONS.VIEW", "MYGIVING.DONATIONS.EDIT"];
  mockApi.serve({
    "GET /api/me/donations": () =>
      json(200, [donation(), donation({ publicId: "r-2", receiptNo: "RC-2026-000099", kind: "InKind", amount: null, items: "School books", quantity: 40, isVoided: true })]),
    "GET /api/me/pledges": () =>
      json(200, [
        pledge(),
        pledge({ publicId: "p-2", status: "Delivered", receivedQuantity: 8, receiptPublicId: "r-3", receiptNo: "RC-2026-000140" }),
        pledge({ publicId: "p-3", status: "Cancelled", cancelReason: "Need closed" }),
      ]),
    "GET /api/needs/lookups": () => json(200, LOOKUPS),
  });
});

describe("my giving", () => {
  it("lists the gifts in words, a voided one marked, and opens a receipt by its public id", async () => {
    const screen = await render(<MyGiving />);

    screen.getText("LKR 5,000.00");
    screen.getText("School books (40)");
    screen.getText("VOID");
    await press(screen.allMatching("Receipt")[0]);
    expect(router.push).toHaveBeenCalledWith({ pathname: "/receipts/[id]", params: { id: RECEIPT_ID } });
  });

  it("lists the pledges with what was promised and what came, and links a delivered one's receipt", async () => {
    const screen = await render(<MyGiving />);

    screen.getText("Waiting for delivery");
    screen.getText("Delivered");
    screen.getText("8 kg received");
    screen.getText("Reason: Need closed");
    expect(screen.allMatching("Promised 10 kg")).toHaveLength(3);
    expect(screen.allMatching("Cancel my pledge")).toHaveLength(1);
  });

  it("cancels an open pledge and reads them again", async () => {
    mockApi.also({ [`POST /api/me/pledges/${PLEDGE}/cancel`]: () => json(200, { publicId: PLEDGE }) });
    const screen = await render(<MyGiving />);

    await press(screen.getText("Cancel my pledge"));

    expect(mockApi.sent.find((r) => r.method === "POST")).toEqual({ method: "POST", path: `/api/me/pledges/${PLEDGE}/cancel`, body: null, signedIn: true });
    screen.getText("Your pledge is cancelled.");
    expect(mockApi.sent.filter((r) => r.path === "/api/me/pledges")).toHaveLength(2);
  });

  it("says why when the pledge was already delivered", async () => {
    mockApi.also({ [`POST /api/me/pledges/${PLEDGE}/cancel`]: () => json(409, { code: "pledge_not_open" }) });
    const screen = await render(<MyGiving />);

    await press(screen.getText("Cancel my pledge"));
    screen.getText("This pledge is already delivered or cancelled.");
  });

  it("offers no cancel without the permission", async () => {
    mockHeld = ["MYGIVING.DONATIONS.VIEW"];
    const screen = await render(<MyGiving />);

    screen.getText("Waiting for delivery");
    expect(screen.queryText("Cancel my pledge")).toBeNull();
  });

  it("points to the board when there are no pledges", async () => {
    mockApi.also({ "GET /api/me/pledges": () => json(200, []) });
    const screen = await render(<MyGiving />);

    screen.getText("You have not pledged to any need yet.");
    await press(screen.getText("See the needs board"));
    expect(router.push).toHaveBeenCalledWith("/needs");
  });

  it("asks nothing of the API for a visitor or an institution session", async () => {
    for (const session of [ANONYMOUS, STAFF]) {
      mockSession = session;
      await render(<MyGiving />);
    }
    expect(mockApi.sent).toHaveLength(0);
  });
});

describe("a receipt", () => {
  const receipt = (overrides: Partial<Receipt> = {}): Receipt => ({
    publicId: RECEIPT_ID,
    receiptNo: "RC-2026-000123",
    kind: "Money",
    amount: 5000,
    currencyCode: "LKR",
    method: "CASH",
    items: null,
    quantity: null,
    estimatedValue: null,
    note: null,
    donatedAt: "2026-11-20T04:30:00Z",
    recordedAt: "2026-11-20T05:15:00Z",
    donorName: "A. Donor",
    recordedByName: "B. Staff",
    institution: { name: "Test Elders' Home", nameSi: null, nameTa: null, slug: "test-elders-home", addressLine1: "12 Temple Road", addressLine2: null, city: "Peradeniya", phone: "+94812000000" },
    isVoided: false,
    voidReason: null,
    voidedAt: null,
    voidedByName: null,
    ...overrides,
  });

  it("shows who gave what, how, and who recorded it, on the donor's own session", async () => {
    mockApi.serve({ [`GET /api/me/donations/${RECEIPT_ID}`]: () => json(200, receipt()) });
    const screen = await render(<ReceiptView publicId={RECEIPT_ID} />);

    screen.getText("RC-2026-000123");
    screen.getText("A. Donor");
    screen.getText("LKR 5,000.00");
    screen.getText("Cash");
    screen.getText("B. Staff, Friday, 20 November 2026 at 10:45");
    screen.getText("An acknowledgement of a gift received, issued through Sethika. It is not a tax receipt.");
    expect(mockApi.sent).toEqual([{ method: "GET", path: `/api/me/donations/${RECEIPT_ID}`, body: null, signedIn: true }]);
  });

  it("says VOID, when and why", async () => {
    mockApi.serve({
      [`GET /api/me/donations/${RECEIPT_ID}`]: () => json(200, receipt({ isVoided: true, voidReason: "Recorded twice", voidedAt: "2026-11-21T04:30:00Z", voidedByName: "C. Checker" })),
    });
    const screen = await render(<ReceiptView publicId={RECEIPT_ID} />);

    screen.getText("VOID");
    screen.getText("Voided on Saturday, 21 November 2026 by C. Checker.");
    screen.getText("Reason: Recorded twice");
  });

  it("says when there is no such receipt for this donor", async () => {
    mockApi.serve({ [`GET /api/me/donations/${RECEIPT_ID}`]: () => json(404, { code: "donation_not_found" }) });
    const screen = await render(<ReceiptView publicId={RECEIPT_ID} />);
    screen.getText("There is no such receipt here. It may belong to another institution, or the link is wrong.");
  });

  it("asks a visitor to sign in, and reads nothing", async () => {
    mockSession = ANONYMOUS;
    const screen = await render(<ReceiptView publicId={RECEIPT_ID} />);
    screen.getText("Sign in to see this receipt.");
    expect(mockApi.sent).toHaveLength(0);
  });
});
