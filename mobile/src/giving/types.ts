/*  Online giving as the API answers it (PaymentEndpoints.cs, plan 09), the twin of
    web/lib/giving/types.ts. The merchant's secret never reaches the app: the API signs the form.  */

/** A gift as the give sheet sends it (M8). Email, address and city are PayHere's; Sethika does not keep them (M33). */
export type GiveInput = { amount: number; need: string | null; email: string; address: string; city: string };

/** PayHere's checkout form, signed by the API (M8): posted to `action` with `fields`. */
export type CheckoutForm = { orderId: string; action: string; fields: Record<string, string> };

export type PaymentStatus = "Pending" | "Paid" | "Failed" | "Cancelled";

/** One of the donor's own orders, as PayHere's signed notification left it (M9). */
export type MyPayment = {
  orderId: string;
  amount: number;
  currencyCode: string;
  status: PaymentStatus;
  institutionName: string;
  institutionNameSi: string | null;
  institutionNameTa: string | null;
  institutionSlug: string;
  receiptPublicId: string | null;
  receiptNo: string | null;
};

/*  The needs board (plan 09, D.2), as NeedEndpoints.cs sends it: the twin of the web's types. */

export type NeedPriority = "Low" | "Normal" | "Urgent";

/** The two counters: `quantityPledged` is everything spoken for, so what arrived plus what open pledges promise (M29). */
export type NeedCounts = { quantityNeeded: number; quantityPledged: number; quantityReceived: number };

/** An open need on the public board (M12). */
export type PublicNeed = NeedCounts & {
  publicId: string;
  title: string;
  description: string | null;
  category: string;
  unit: string;
  priority: NeedPriority;
  deadline: string | null;
  institutionName: string;
  institutionNameSi: string | null;
  institutionNameTa: string | null;
  institutionSlug: string;
  city: string;
  district: string;
  districtSi: string | null;
  districtTa: string | null;
};

export type LookupItem = { code: string; name: string; nameSi: string | null; nameTa: string | null };

/** The category and unit names a need's codes stand for. */
export type NeedLookups = { categories: LookupItem[]; units: LookupItem[] };

/*  The donor's own giving (plan 09, M18), as GivingEndpoints.cs and NeedEndpoints.cs send it. */

export type DonationKind = "Money" | "InKind";
export type PledgeStatus = "Pledged" | "Delivered" | "Cancelled";

/** A pledge in the donor's My giving. */
export type MyPledge = {
  publicId: string;
  needTitle: string;
  unit: string;
  institutionName: string;
  institutionNameSi: string | null;
  institutionNameTa: string | null;
  institutionSlug: string;
  quantity: number;
  expectedDate: string | null;
  status: PledgeStatus;
  receivedQuantity: number | null;
  cancelReason: string | null;
  createdAt: string;
  receiptPublicId: string | null;
  receiptNo: string | null;
};

/** A gift an institution recorded for the donor. */
export type MyDonation = {
  publicId: string;
  receiptNo: string;
  institutionName: string;
  institutionNameSi: string | null;
  institutionNameTa: string | null;
  institutionSlug: string;
  kind: DonationKind;
  amount: number | null;
  items: string | null;
  quantity: number | null;
  donatedAt: string;
  isVoided: boolean;
};

/** One receipt (M4): it acknowledges a gift; it is not a tax receipt. */
export type Receipt = {
  publicId: string;
  receiptNo: string;
  kind: DonationKind;
  amount: number | null;
  currencyCode: string;
  method: string | null;
  items: string | null;
  quantity: number | null;
  estimatedValue: number | null;
  note: string | null;
  donatedAt: string;
  recordedAt: string;
  donorName: string;
  recordedByName: string;
  institution: {
    name: string;
    nameSi: string | null;
    nameTa: string | null;
    slug: string;
    addressLine1: string;
    addressLine2: string | null;
    city: string;
    phone: string;
  };
  isVoided: boolean;
  voidReason: string | null;
  voidedAt: string | null;
  voidedByName: string | null;
};
