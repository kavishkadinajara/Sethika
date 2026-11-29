import { LUNCH } from "@/test-utils/fixtures";

import { bookingReturnPath, chosenDay, chosenNeed, pledgeReturnPath, safeReturnPath } from "./return-path";

/*  The way back to the same meal and day after signing in (plan 03, E33). */

describe("bookingReturnPath", () => {
  it("names the institution by slug and the day by the slot's public id and date", () => {
    expect(bookingReturnPath("test-elders-home", LUNCH, "2026-11-20")).toBe(`/i/test-elders-home?slot=${LUNCH}&date=2026-11-20`);
  });

  it("reads back as the same meal and day", () => {
    const path = bookingReturnPath("test-elders-home", LUNCH, "2026-11-20");
    const query = new URLSearchParams(path.split("?")[1]);
    expect(chosenDay({ slot: query.get("slot"), date: query.get("date") })).toEqual({ slot: LUNCH, date: "2026-11-20" });
    expect(safeReturnPath(path)).toBe(path);
  });
});

describe("safeReturnPath", () => {
  it("accepts only an institution page of this app", () => {
    expect(safeReturnPath("/i/test-elders-home")).toBe("/i/test-elders-home");
    expect(safeReturnPath("//evil.example/i/x")).toBeNull();
    expect(safeReturnPath("https://evil.example/i/x")).toBeNull();
    expect(safeReturnPath("/profile")).toBeNull();
    expect(safeReturnPath("/i/../profile")).toBeNull();
    expect(safeReturnPath(["/i/a"])).toBeNull();
    expect(safeReturnPath(undefined)).toBeNull();
  });
});

describe("chosenDay", () => {
  it("needs both a slot id and a real date", () => {
    expect(chosenDay({ slot: LUNCH, date: "2026-02-30" })).toBeNull();
    expect(chosenDay({ slot: "42", date: "2026-11-20" })).toBeNull();
    expect(chosenDay({ slot: LUNCH })).toBeNull();
    expect(chosenDay({})).toBeNull();
  });
});

describe("pledgeReturnPath", () => {
  const NEED = "0193f0c2-0000-7000-8000-0000000000aa";

  it("comes back to the same need, and sign-in accepts it", () => {
    const path = pledgeReturnPath("test-elders-home", NEED);
    expect(path).toBe(`/i/test-elders-home?need=${NEED}`);
    expect(safeReturnPath(path)).toBe(path);
    expect(chosenNeed({ need: new URLSearchParams(path.split("?")[1]).get("need") })).toBe(NEED);
  });

  it("reads only a public id", () => {
    expect(chosenNeed({ need: "1" })).toBeNull();
    expect(chosenNeed({ need: undefined })).toBeNull();
    expect(chosenNeed({ need: [NEED] })).toBeNull();
  });
});
