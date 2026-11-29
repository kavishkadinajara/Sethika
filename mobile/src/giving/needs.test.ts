import { formatQuantity, needBar, needLeft, needPromised, parseQuantity } from "./needs";

const need = (quantityNeeded: number, quantityPledged: number, quantityReceived: number) => ({ quantityNeeded, quantityPledged, quantityReceived });

describe("a need's figures", () => {
  it("leaves what nobody has spoken for, never below zero", () => {
    expect(needLeft(need(50, 20, 5))).toBe(30);
    expect(needLeft(need(10, 12, 0))).toBe(0);
    expect(needLeft(need(1, 0.7, 0))).toBe(0.3);
  });

  it("counts what open pledges still promise", () => {
    expect(needPromised(need(50, 20, 5))).toBe(15);
    expect(needPromised(need(50, 5, 5))).toBe(0);
  });

  it("splits the bar into arrived and promised, inside 100", () => {
    expect(needBar(need(50, 20, 5))).toEqual({ received: 10, promised: 30 });
    expect(needBar(need(10, 12, 8))).toEqual({ received: 80, promised: 20 });
    expect(needBar(need(0, 0, 0))).toEqual({ received: 0, promised: 0 });
  });
});

describe("the pledge form's number", () => {
  it.each([
    ["12", 12],
    [" 1,250 ", 1250],
    ["2.5", 2.5],
    ["0.25", 0.25],
  ])("reads %p", (text, value) => expect(parseQuantity(text)).toBe(value));

  it.each(["", "0", "0.00", "-3", "1.234", "abc", "1e3", "12 kg"])("refuses %p", (text) => expect(parseQuantity(text)).toBeNull());
});

describe("formatQuantity", () => {
  it.each([
    [5, "5"],
    [1250, "1,250"],
    [2.5, "2.5"],
    [0.25, "0.25"],
    [1000000.1, "1,000,000.1"],
  ])("writes %p as %p", (value, text) => expect(formatQuantity(value)).toBe(text));
});
