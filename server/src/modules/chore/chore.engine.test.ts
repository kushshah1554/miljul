import { describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { AUTO_SUBMIT_NOTE, catchUpGroup, OPEN_END, slotFrom, unfreeze } from "./chore.engine";

const GROUP = "cgroup0000000000000001";
const NOW = new Date("2026-12-14T12:00:00Z");
const DEADLINE = new Date("2026-12-14T10:00:00Z");

/** A transaction mock: no running chores to rotate, and the given overdue turns. */
function txWith(overdue: unknown[]) {
  return {
    chore: { findMany: vi.fn().mockResolvedValue([]) },
    choreAssignment: { findMany: vi.fn().mockResolvedValue(overdue), update: vi.fn() },
    groupMember: { findMany: vi.fn().mockResolvedValue([{ userId: "cuser_other" }]) },
    choreFine: { create: vi.fn() },
  };
}

const turn = (over: Record<string, unknown> = {}) => ({
  id: "cassign1",
  userId: "cuser_assignee",
  deadlineAt: DEADLINE,
  firstSubmittedAt: null,
  fine: null,
  chore: { finePerMember: new Prisma.Decimal(20), frozenAt: null },
  ...over,
});

describe("overdue turns (catchUpGroup)", () => {
  it("fines and automatically submits a turn left PENDING past its deadline", async () => {
    const tx = txWith([turn()]);

    await catchUpGroup(tx as never, GROUP, "Asia/Kathmandu", NOW);

    expect(tx.choreFine.create.mock.calls[0]![0].data).toMatchObject({ payerId: "cuser_assignee", reasons: ["OVERDUE"] });
    expect(tx.choreAssignment.update).toHaveBeenCalledWith({
      where: { id: "cassign1" },
      data: {
        status: "SUBMITTED",
        firstSubmittedAt: NOW,
        submittedAt: NOW,
        submissionNote: AUTO_SUBMIT_NOTE,
        autoSubmitted: true,
        submittedById: null,
      },
    });
    // Only PENDING turns past their deadline are picked up.
    expect(tx.choreAssignment.findMany.mock.calls[0]![0].where).toMatchObject({
      status: "PENDING",
      deadlineAt: { lt: NOW },
    });
  });

  it("does not fine twice when the turn already has a fine, but still submits it", async () => {
    const tx = txWith([turn({ fine: { id: "cfine1" } })]);

    await catchUpGroup(tx as never, GROUP, "Asia/Kathmandu", NOW);

    expect(tx.choreFine.create).not.toHaveBeenCalled();
    expect(tx.choreAssignment.update).toHaveBeenCalledTimes(1);
  });

  it("leaves a turn alone when the chore was paused before its deadline", async () => {
    const tx = txWith([turn({ chore: { finePerMember: new Prisma.Decimal(20), frozenAt: new Date("2026-12-14T09:00:00Z") } })]);

    await catchUpGroup(tx as never, GROUP, "Asia/Kathmandu", NOW);

    expect(tx.choreFine.create).not.toHaveBeenCalled();
    expect(tx.choreAssignment.update).not.toHaveBeenCalled();
  });
});

describe("slotFrom", () => {
  it("gives an approval-only chore a turn with no end or deadline", () => {
    const start = new Date("2026-12-15T00:00:00Z");
    const chore = { intervalDays: 1, rotationWeekdays: [], deadlineMinutes: 690, rotateOnApproval: true };
    expect(slotFrom(start, chore, "UTC")).toEqual({ startsAt: start, endsAt: OPEN_END, deadlineAt: OPEN_END });
  });
});

describe("unfreeze (resume)", () => {
  const tz = "Asia/Kathmandu";
  const at = (local: string) => new Date(`${local}+05:45`);
  const chore = (frozenAt: Date) => ({
    id: "chore",
    frozenAt,
    currentAssignmentId: "kush",
    intervalDays: 3,
    rotationWeekdays: [],
    rotateOnApproval: false,
  });
  const txWithTurn = (endsAt: Date, deadlineAt: Date) => ({
    choreAssignment: {
      findMany: vi.fn().mockResolvedValue([{ id: "kush", endsAt, deadlineAt }]),
      update: vi.fn(),
    },
    chore: { update: vi.fn() },
  });

  it("gives back only the time left when paused, however long the pause", async () => {
    // Kush: Mon 00:00 → Thu 00:00. Paused Tue 00:00 (2 days left), resumed 10 days later.
    const tx = txWithTurn(at("2026-12-17T00:00:00"), at("2026-12-17T11:30:00"));
    const resumed = at("2026-12-25T00:00:00");

    await unfreeze(tx as never, chore(at("2026-12-15T00:00:00")), tz, resumed);

    expect(tx.choreAssignment.update.mock.calls[0]![0].data).toEqual({
      endsAt: at("2026-12-27T00:00:00"),
      deadlineAt: at("2026-12-27T11:30:00"),
    });
  });

  it("never leaves more than one interval to go", async () => {
    // A turn with 5 days still ahead when paused (e.g. a future start) gets 3 at most.
    const tx = txWithTurn(at("2026-12-20T00:00:00"), at("2026-12-20T11:30:00"));
    const resumed = at("2026-12-16T08:00:00");

    await unfreeze(tx as never, chore(at("2026-12-15T00:00:00")), tz, resumed);

    expect(tx.choreAssignment.update.mock.calls[0]![0].data).toEqual({
      endsAt: at("2026-12-19T08:00:00"),
      deadlineAt: at("2026-12-19T19:30:00"),
    });
  });
});

describe("unfreeze (resume) on a weekday chore", () => {
  const tz = "Asia/Kathmandu";
  const at = (local: string) => new Date(`${local}+05:45`);

  it("ends the turn at the next chosen weekday after the resume, restoring no time", async () => {
    // Mon + Thu. Kush: Mon 00:00 → Thu 00:00, due Thu 11:30. Paused Tue 00:00, resumed Sat 10:00.
    const tx = {
      choreAssignment: {
        findMany: vi.fn().mockResolvedValue([
          { id: "kush", endsAt: at("2026-12-17T00:00:00"), deadlineAt: at("2026-12-17T11:30:00") },
        ]),
        update: vi.fn(),
      },
      chore: { update: vi.fn() },
    };
    const chore = {
      id: "chore",
      frozenAt: at("2026-12-15T00:00:00"),
      currentAssignmentId: "kush",
      intervalDays: 1,
      rotationWeekdays: [1, 4],
      rotateOnApproval: false,
    };

    await unfreeze(tx as never, chore, tz, at("2026-12-19T10:00:00"));

    expect(tx.choreAssignment.update.mock.calls[0]![0].data).toEqual({
      endsAt: at("2026-12-21T00:00:00"), // Monday 00:00
      deadlineAt: at("2026-12-21T11:30:00"),
    });
  });
});
