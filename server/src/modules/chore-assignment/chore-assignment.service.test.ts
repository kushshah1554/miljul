import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChoreStatus, GroupRole, Prisma } from "../../generated/prisma/client";
import { AppError } from "../../utils/AppError";
import { waiveAssignment } from "./chore-assignment.service";

const { tx } = vi.hoisted(() => ({
  tx: {
    groupMember: { findUnique: vi.fn() },
    chore: { findFirst: vi.fn(), findMany: vi.fn() },
    choreAssignment: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("../../utils/prisma", () => ({ prisma: {} }));
vi.mock("../../utils/transaction", () => ({
  runSerializable: (work: (client: typeof tx) => unknown) => work(tx),
}));

const CURRENT = "cassign_current";
const PREVIOUS = "cassign_previous";

beforeEach(() => {
  vi.resetAllMocks();
  tx.groupMember.findUnique.mockResolvedValue({
    role: GroupRole.OWNER,
    group: { isArchived: false, timezone: "UTC" },
  });
  // catchUpGroup finds nothing to do.
  tx.chore.findMany.mockResolvedValue([]);
  tx.choreAssignment.findMany.mockResolvedValue([]);
  tx.chore.findFirst.mockResolvedValue({
    id: "chore",
    name: "Dishes",
    status: ChoreStatus.ACTIVE,
    frozenAt: null,
    currentAssignmentId: CURRENT,
    intervalDays: 7,
    deadlineMinutes: 690,
    finePerMember: new Prisma.Decimal(20),
  });
  tx.choreAssignment.findUniqueOrThrow.mockResolvedValue({
    id: CURRENT,
    status: "WAIVED",
    deadlineAt: new Date(),
    firstSubmittedAt: null,
    chore: { name: "Dishes", frozenAt: null },
    replacedBy: null,
  });
});

const openTurn = (id: string) => ({ id, userId: "cuser1", status: "SUBMITTED", endsAt: new Date(), deadlineAt: new Date() });

describe("waiveAssignment", () => {
  it("waives the current turn", async () => {
    tx.choreAssignment.findFirst.mockResolvedValue(openTurn(CURRENT));

    await waiveAssignment("cowner", "cgroup", "chore", CURRENT, { reason: "Sick" });

    expect(tx.choreAssignment.update.mock.calls[0]![0].data).toMatchObject({ status: "WAIVED", closeReason: "Sick" });
  });

  it("refuses a turn that has already moved on to the next member (409)", async () => {
    tx.choreAssignment.findFirst.mockResolvedValue(openTurn(PREVIOUS));

    const err = await waiveAssignment("cowner", "cgroup", "chore", PREVIOUS, { reason: "Sick" }).catch((e) => e);

    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).statusCode).toBe(409);
    expect((err as AppError).message).toBe("Only the current turn can be waived");
    expect(tx.choreAssignment.update).not.toHaveBeenCalled();
  });
});
