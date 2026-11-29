import { colomboParts, endTime, hoursAndMinutes, requestWindow, splitAppointments, stepTime } from "./time";
import type { AppointmentStatus } from "./types";

describe("service times", () => {
  it("steps the start time on the 15-minute grid, held between 05:00 and 21:00", () => {
    expect(stepTime("09:00", 1)).toBe("09:15");
    expect(stepTime("09:00", -1)).toBe("08:45");
    expect(stepTime("05:00", -1)).toBe("05:00");
    expect(stepTime("21:00", 1)).toBe("21:00");
    expect(stepTime("20:45", 4)).toBe("21:00");
  });

  it("says when a service would end, past midnight too", () => {
    expect(endTime("10:00", 180)).toBe("13:00");
    expect(endTime("09:15", 45)).toBe("10:00");
    expect(endTime("23:00", 90)).toBe("00:30");
  });

  it("turns a UTC instant into Colombo wall time, across the date line", () => {
    expect(colomboParts("2026-11-20T04:30:00Z")).toEqual({ date: "2026-11-20", time: "10:00" });
    expect(colomboParts("2026-11-20T19:00:00Z")).toEqual({ date: "2026-11-21", time: "00:30" });
    expect(colomboParts("2026-11-20T04:30:00.000+00:00")).toEqual({ date: "2026-11-20", time: "10:00" });
  });

  it("opens the advance window from today", () => {
    expect(requestWindow("2026-11-29", 2, 60)).toEqual({ first: "2026-12-01", last: "2027-01-28" });
  });

  it("splits a duration into hours and minutes", () => {
    expect(hoursAndMinutes(90)).toEqual({ hours: 1, minutes: 30 });
    expect(hoursAndMinutes(45)).toEqual({ hours: 0, minutes: 45 });
  });
});

describe("splitAppointments", () => {
  const at = (appointmentNo: string, startsAt: string, status: AppointmentStatus) => ({ appointmentNo, startsAt, endsAt: startsAt, status });

  it("keeps what is still coming, soonest first, and puts the rest after, in the API's order", () => {
    const { upcoming, past } = splitAppointments(
      [
        at("SA-3", "2026-12-05T04:30:00Z", "Approved"),
        at("SA-2", "2026-12-01T04:30:00Z", "Requested"),
        at("SA-4", "2026-12-02T04:30:00Z", "Cancelled"),
        at("SA-1", "2026-11-20T04:30:00Z", "Completed"),
        at("SA-5", "2026-11-28T04:30:00Z", "Approved"),
      ],
      "2026-11-29",
    );

    expect(upcoming.map((a) => a.appointmentNo)).toEqual(["SA-2", "SA-3"]);
    expect(past.map((a) => a.appointmentNo)).toEqual(["SA-4", "SA-1", "SA-5"]);
    expect(upcoming[0]).toMatchObject({ date: "2026-12-01", startTime: "10:00", away: 2 });
  });

  it("counts today, in Colombo, as still coming", () => {
    const { upcoming } = splitAppointments([at("SA-1", "2026-11-28T19:00:00Z", "Approved")], "2026-11-29");
    expect(upcoming.map((a) => a.away)).toEqual([0]);
  });
});
