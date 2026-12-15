import { describe, expect, it } from "vitest";
import { ChoreAssignmentStatus, ChoreSkipMode } from "../../generated/prisma/client";
import { addLocalDays, localMidnight, nextLocalTime } from "../../utils/timezone";
import { lockedUsers, projectUpcoming, promote, turnEnd } from "./chore.schedule";

const TZ = "Asia/Kathmandu"; // UTC+5:45

describe("timezone helpers", () => {
  it("computes local midnight and the 11:30 deadline after a Monday turn", () => {
    const monday = localMidnight("2026-10-26", TZ);
    expect(monday.toISOString()).toBe("2026-10-25T18:15:00.000Z");
    const endsAt = addLocalDays(monday, 1, TZ);
    expect(endsAt.toISOString()).toBe("2026-10-26T18:15:00.000Z");
    // Tuesday 11:30 local = 05:45 UTC
    expect(nextLocalTime(endsAt, 690, TZ).toISOString()).toBe("2026-10-27T05:45:00.000Z");
  });

  it("keeps wall-clock time across a DST change", () => {
    const before = new Date("2026-03-07T05:00:00.000Z"); // 00:00 New York (EST)
    expect(addLocalDays(before, 2, "America/New_York").toISOString()).toBe(
      "2026-03-09T04:00:00.000Z", // 00:00 New York (EDT)
    );
  });
});

describe("rotation rules", () => {
  it("does not lock a member whose turn was deferred", () => {
    const locked = lockedUsers([
      { userId: "ram", status: ChoreAssignmentStatus.APPROVED, skipMode: null },
      { userId: "kush", status: ChoreAssignmentStatus.SKIPPED, skipMode: ChoreSkipMode.DEFER },
      { userId: "lav", status: ChoreAssignmentStatus.SKIPPED, skipMode: ChoreSkipMode.FORFEIT },
    ]);
    expect([...locked].sort()).toEqual(["lav", "ram"]);
  });

  it("promotes the picked member right after the locked prefix", () => {
    expect(promote(["ram", "kush", "lav", "sita"], new Set(["ram"]), "lav")).toEqual([
      "ram",
      "lav",
      "kush",
      "sita",
    ]);
  });

  it("projects upcoming turns, passing unavailable members and wrapping cycles", () => {
    const from = localMidnight("2026-10-27", TZ);
    const turns = projectUpcoming({
      from,
      rule: { intervalDays: 1, rotationWeekdays: [] },
      timezone: TZ,
      cycleNumber: 1,
      pending: ["kush", "lav"],
      originalQueue: ["ram", "kush", "lav"],
      // kush is away for the first slot only
      availability: new Map([
        ["ram", null],
        ["kush", addLocalDays(from, 1, TZ)],
        ["lav", null],
      ]),
      count: 4,
    });
    expect(turns.map((t) => [t.userId, t.cycleNumber])).toEqual([
      ["lav", 1],
      ["kush", 1],
      ["ram", 2],
      ["kush", 2],
    ]);
  });

  it("stops when nobody would be available", () => {
    const from = localMidnight("2026-10-27", TZ);
    expect(
      projectUpcoming({
        from,
        rule: { intervalDays: 1, rotationWeekdays: [] },
        timezone: TZ,
        cycleNumber: 1,
        pending: [],
        originalQueue: ["ram"],
        availability: new Map([["ram", new Date("2030-01-01")]]),
        count: 5,
      }),
    ).toEqual([]);
  });
});

describe("turnEnd", () => {
  const tz = "Asia/Kathmandu";
  const at = (local: string) => new Date(`${local}+05:45`);
  // 2026-12-15 is a Tuesday.
  const tuesday = at("2026-12-15T00:00:00");

  it("adds intervalDays when no weekdays are set", () => {
    expect(turnEnd(tuesday, { intervalDays: 3, rotationWeekdays: [] }, tz)).toEqual(at("2026-12-18T00:00:00"));
  });

  it("ends at midnight of the next chosen weekday (Mon + Thu from a Tuesday → Thursday)", () => {
    expect(turnEnd(tuesday, { intervalDays: 1, rotationWeekdays: [1, 4] }, tz)).toEqual(at("2026-12-17T00:00:00"));
    // From Thursday the next one is Monday.
    expect(turnEnd(at("2026-12-17T00:00:00"), { intervalDays: 1, rotationWeekdays: [1, 4] }, tz)).toEqual(
      at("2026-12-21T00:00:00"),
    );
  });

  it("a weekly chore started on its own weekday runs a full week; a mid-day start snaps to midnight", () => {
    const saturday = at("2026-12-19T00:00:00");
    expect(turnEnd(saturday, { intervalDays: 1, rotationWeekdays: [6] }, tz)).toEqual(at("2026-12-26T00:00:00"));
    expect(turnEnd(at("2026-12-15T14:20:00"), { intervalDays: 1, rotationWeekdays: [6] }, tz)).toEqual(saturday);
  });
});

describe("turnEnd realigns an off-midnight start (interval chores)", () => {
  const tz = "Asia/Kathmandu";
  const at = (local: string) => new Date(`${local}+05:45`);

  it("Lav starting Fri 20:00 on a 3-day chore ends Mon 00:00; Sudeep then gets Mon → Thu", () => {
    const rule = { intervalDays: 3, rotationWeekdays: [] };
    const lavEnd = turnEnd(at("2026-12-18T20:00:00"), rule, tz);
    expect(lavEnd).toEqual(at("2026-12-21T00:00:00"));
    expect(turnEnd(lavEnd, rule, tz)).toEqual(at("2026-12-24T00:00:00"));
  });
});

describe("turnEnd on a 1-day chore after a resume", () => {
  const tz = "Asia/Kathmandu";
  const at = (local: string) => new Date(`${local}+05:45`);
  const rule = { intervalDays: 1, rotationWeekdays: [] };

  it("gives the next member a full 24 h plus the time to midnight, then midnight-to-midnight", () => {
    const lavEnd = turnEnd(at("2026-12-18T20:00:00"), rule, tz); // Lav starts Fri 20:00
    expect(lavEnd).toEqual(at("2026-12-20T00:00:00")); // Sun 00:00 (28 h)
    const sudeepEnd = turnEnd(lavEnd, rule, tz);
    expect(sudeepEnd).toEqual(at("2026-12-21T00:00:00")); // Mon 00:00
    expect(turnEnd(sudeepEnd, rule, tz)).toEqual(at("2026-12-22T00:00:00")); // Tue 00:00
  });
});
