import type { NeedCounts } from "./types";

/*  A need's figures and the pledge form's number (plan 09, D.2, M13, M29), the web's rules
    (web/lib/giving/needs.ts). Pure, so unit-tested in node; the API has the last word.     */

/** What may still be pledged: everything not yet spoken for (M29). */
export function needLeft(need: NeedCounts): number {
  return Math.max(0, round(need.quantityNeeded - need.quantityPledged));
}

/** What open pledges still promise, beyond what has arrived. */
export function needPromised(need: NeedCounts): number {
  return Math.max(0, round(need.quantityPledged - need.quantityReceived));
}

/** The progress bar's two parts, as percentages of what is needed: arrived, and promised on top of it. */
export function needBar(need: NeedCounts): { received: number; promised: number } {
  if (need.quantityNeeded <= 0) return { received: 0, promised: 0 };
  const received = Math.min(100, (need.quantityReceived / need.quantityNeeded) * 100);
  const promised = Math.min(100 - received, (needPromised(need) / need.quantityNeeded) * 100);
  return { received, promised };
}

/** What the donor typed as a quantity, or null: above zero, at most two decimals (`DECIMAL(12,2)`). */
export function parseQuantity(text: string): number | null {
  const tidy = text.trim().replaceAll(",", "");
  if (!/^\d+(\.\d{1,2})?$/.test(tidy)) return null;
  const value = Number(tidy);
  return value > 0 && value < 10_000_000_000 ? value : null;
}

/**
 * A count of items: whole numbers as they are, parts with up to two decimals, digits grouped the
 * English way. Written out rather than through Intl, which Hermes takes from the phone's ICU.
 */
export function formatQuantity(quantity: number): string {
  const hundredths = Math.round(quantity * 100);
  const whole = Math.trunc(hundredths / 100);
  const part = Math.abs(hundredths % 100);
  const grouped = String(Math.abs(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = part === 0 ? "" : `.${String(part).padStart(2, "0").replace(/0$/, "")}`;
  return `${hundredths < 0 ? "-" : ""}${grouped}${fraction}`;
}

/** "5,000.00": always two decimals, as a receipt shows money. */
export function formatAmount(amount: number): string {
  const cents = Math.round(amount * 100);
  const grouped = String(Math.trunc(Math.abs(cents) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${cents < 0 ? "-" : ""}${grouped}.${String(Math.abs(cents) % 100).padStart(2, "0")}`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
