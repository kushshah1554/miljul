import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { AppError } from "../../utils/AppError";
import * as settlementService from "./settlement.service";

const GROUP_ID = "cgroup0000000000000001";
const RAM = "cuser00000000000000001";
const SITA = "cuser00000000000000002";
const HARI = "cuser00000000000000003";
const SETTLEMENT_ID = "csettle00000000000000001";

const { prismaMock, debtsMock, assertGroupActiveMock } = vi.hoisted(() => ({
  prismaMock: {
    $transaction: vi.fn(),
    groupMember: { findUnique: vi.fn() },
    settlement: {
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
  debtsMock: vi.fn(),
  assertGroupActiveMock: vi.fn(),
}));

vi.mock("../../utils/prisma", () => ({ prisma: prismaMock }));
vi.mock("../group/group.lifecycle", () => ({ assertGroupActive: assertGroupActiveMock }));
vi.mock("../balance/balance.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../balance/balance.service")>()),
  computeDirectDebts: debtsMock,
}));

async function catchError(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    return error as AppError;
  }
  throw new Error("Expected promise to reject, but it resolved");
}

/** Ram directly owes Sita 500; Hari owes nobody. */
function ramOwesSita500(pending = "0") {
  debtsMock.mockResolvedValue([{ fromUserId: RAM, toUserId: SITA, amount: new Prisma.Decimal("500.00") }]);
  prismaMock.settlement.aggregate.mockResolvedValue({ _sum: { amount: new Prisma.Decimal(pending) } });
}

const body = (amount: string, from = RAM, to = SITA) => ({ fromUserId: from, toUserId: to, amount });

beforeEach(() => {
  vi.resetAllMocks();
  prismaMock.$transaction.mockImplementation((work: (tx: typeof prismaMock) => unknown) => work(prismaMock));
  prismaMock.groupMember.findUnique.mockResolvedValue({ role: "MEMBER", id: "m" });
  prismaMock.settlement.create.mockImplementation(({ data }) => Promise.resolve(data));
  prismaMock.settlement.update.mockImplementation(({ data }) => Promise.resolve(data));
});

describe("createSettlement", () => {
  it("payer recording a partial payment → PENDING", async () => {
    ramOwesSita500();
    const s = await settlementService.createSettlement(RAM, GROUP_ID, body("200"));
    expect(s.status).toBe("PENDING");
    expect(s.respondedAt).toBeNull();
  });

  it("receiver recording it → CONFIRMED immediately", async () => {
    ramOwesSita500();
    const s = await settlementService.createSettlement(SITA, GROUP_ID, body("500"));
    expect(s.status).toBe("CONFIRMED");
  });

  it("rejects paying more than owed", async () => {
    ramOwesSita500();
    const err = await catchError(settlementService.createSettlement(RAM, GROUP_ID, body("500.01")));
    expect(err.statusCode).toBe(400);
    expect(err.message).toContain("500.00");
  });

  it("counts payments still awaiting confirmation against the limit", async () => {
    ramOwesSita500("400");
    const err = await catchError(settlementService.createSettlement(RAM, GROUP_ID, body("101")));
    expect(err.statusCode).toBe(400);
    expect(err.message).toContain("at most 100.00");
    await expect(settlementService.createSettlement(RAM, GROUP_ID, body("100"))).resolves.toBeTruthy();
  });

  it("rejects when nothing is owed in that direction", async () => {
    ramOwesSita500();
    const err = await catchError(settlementService.createSettlement(SITA, GROUP_ID, body("10", SITA, RAM)));
    expect(err.statusCode).toBe(400);
  });

  it("rejects paying a member you have no direct debt with", async () => {
    ramOwesSita500();
    const err = await catchError(settlementService.createSettlement(RAM, GROUP_ID, body("10", RAM, HARI)));
    expect(err.statusCode).toBe(400);
    expect(err.message).toBe("Nothing is owed between these members");
  });

  it("a third member can't record someone else's payment", async () => {
    ramOwesSita500();
    const err = await catchError(settlementService.createSettlement(HARI, GROUP_ID, body("10")));
    expect(err.statusCode).toBe(403);
  });

  it("rejects a counterpart who isn't a member", async () => {
    ramOwesSita500();
    prismaMock.groupMember.findUnique
      .mockResolvedValueOnce({ role: "MEMBER" })
      .mockResolvedValueOnce(null);
    const err = await catchError(settlementService.createSettlement(RAM, GROUP_ID, body("10")));
    expect(err.statusCode).toBe(400);
  });

  it("blocks archived groups", async () => {
    assertGroupActiveMock.mockRejectedValue(new AppError(409, "archived"));
    const err = await catchError(settlementService.createSettlement(RAM, GROUP_ID, body("10")));
    expect(err.statusCode).toBe(409);
    expect(prismaMock.settlement.create).not.toHaveBeenCalled();
  });
});

describe("confirm / reject", () => {
  const pending = (amount = "200") => ({
    id: SETTLEMENT_ID,
    fromUserId: RAM,
    toUserId: SITA,
    amount: new Prisma.Decimal(amount),
    status: "PENDING",
  });

  it("receiver confirms", async () => {
    ramOwesSita500();
    prismaMock.settlement.findFirst.mockResolvedValue(pending());
    const s = await settlementService.confirmSettlement(SITA, GROUP_ID, SETTLEMENT_ID);
    expect(s.status).toBe("CONFIRMED");
  });

  it("payer can't confirm their own payment", async () => {
    prismaMock.settlement.findFirst.mockResolvedValue(pending());
    const err = await catchError(settlementService.confirmSettlement(RAM, GROUP_ID, SETTLEMENT_ID));
    expect(err.statusCode).toBe(403);
  });

  it("can't confirm twice", async () => {
    prismaMock.settlement.findFirst.mockResolvedValue({ ...pending(), status: "CONFIRMED" });
    const err = await catchError(settlementService.confirmSettlement(SITA, GROUP_ID, SETTLEMENT_ID));
    expect(err.statusCode).toBe(409);
  });

  it("refuses to confirm when balances shrank below the amount", async () => {
    ramOwesSita500();
    prismaMock.settlement.findFirst.mockResolvedValue(pending("600"));
    const err = await catchError(settlementService.confirmSettlement(SITA, GROUP_ID, SETTLEMENT_ID));
    expect(err.statusCode).toBe(409);
    expect(prismaMock.settlement.update).not.toHaveBeenCalled();
  });

  it("receiver rejects", async () => {
    prismaMock.settlement.findFirst.mockResolvedValue(pending());
    const s = await settlementService.rejectSettlement(SITA, GROUP_ID, SETTLEMENT_ID);
    expect(s.status).toBe("REJECTED");
  });

  it("404 for a settlement from another group", async () => {
    prismaMock.settlement.findFirst.mockResolvedValue(null);
    const err = await catchError(settlementService.rejectSettlement(SITA, GROUP_ID, SETTLEMENT_ID));
    expect(err.statusCode).toBe(404);
  });
});

describe("deleteSettlement", () => {
  it("recorder can delete; it is soft-deleted, not removed", async () => {
    prismaMock.settlement.findFirst.mockResolvedValue({ id: SETTLEMENT_ID, createdById: RAM });
    await settlementService.deleteSettlement(RAM, GROUP_ID, SETTLEMENT_ID);
    const { data } = prismaMock.settlement.update.mock.calls[0]![0];
    expect(data.deletedById).toBe(RAM);
    expect(data.deletedAt).toBeInstanceOf(Date);
    expect(data.status).toBeUndefined(); // status frozen as it was
  });

  it("already-deleted settlements are not found again", async () => {
    prismaMock.settlement.findFirst.mockResolvedValue(null);
    const err = await catchError(settlementService.deleteSettlement(RAM, GROUP_ID, SETTLEMENT_ID));
    expect(err.statusCode).toBe(404);
    expect(prismaMock.settlement.findFirst.mock.calls[0]![0].where.deletedAt).toBeNull();
  });

  it("owner can delete anyone's", async () => {
    prismaMock.groupMember.findUnique.mockResolvedValue({ role: "OWNER" });
    prismaMock.settlement.findFirst.mockResolvedValue({ id: SETTLEMENT_ID, createdById: RAM });
    await settlementService.deleteSettlement(HARI, GROUP_ID, SETTLEMENT_ID);
    expect(prismaMock.settlement.update).toHaveBeenCalled();
  });

  it("other members can't", async () => {
    prismaMock.settlement.findFirst.mockResolvedValue({ id: SETTLEMENT_ID, createdById: RAM });
    const err = await catchError(settlementService.deleteSettlement(SITA, GROUP_ID, SETTLEMENT_ID));
    expect(err.statusCode).toBe(403);
    expect(prismaMock.settlement.update).not.toHaveBeenCalled();
  });
});

describe("listSettlements", () => {
  it("filters to settlements the chosen member paid or received", async () => {
    prismaMock.settlement.findMany.mockResolvedValue([]);
    prismaMock.settlement.count.mockResolvedValue(0);
    await settlementService.listSettlements(RAM, GROUP_ID, { page: 1, limit: 8, deleted: false, userId: SITA });
    expect(prismaMock.settlement.findMany.mock.calls[0]![0].where).toMatchObject({
      groupId: GROUP_ID,
      OR: [{ fromUserId: SITA }, { toUserId: SITA }],
    });
  });
});
