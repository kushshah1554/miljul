import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { AppError } from "../../utils/AppError";
import * as balanceService from "./balance.service";
import { netDirectDebts } from "./balance.service";

// ─── Constants ────────────────────────────────────────────────────────────────

const GROUP_ID = "cgroup0000000000000001";
const OTHER_GROUP_ID = "cgroup0000000000000002";
const RAM_ID = "cuser00000000000000001";
const SITA_ID = "cuser00000000000000002";
const HARI_ID = "cuser00000000000000003";
const GITA_ID = "cuser00000000000000004";
const SAM_ID = "cuser00000000000000005";

// ─── Prisma mock ──────────────────────────────────────────────────────────────

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    group: {
      findFirst: vi.fn(),
    },
    groupMember: {
      findMany: vi.fn(),
    },
    expense: {
      groupBy: vi.fn(),
    },
    expenseSplit: {
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
    settlement: {
      groupBy: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("../../utils/prisma", () => ({ prisma: prismaMock }));

// ─── Test helpers ─────────────────────────────────────────────────────────────

async function catchError(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    return error as AppError;
  }
  throw new Error("Expected promise to reject, but it resolved");
}

/**
 * Stubs the membership check (findFirst) and all three aggregation calls.
 *
 * @param members  - array of { userId, name, email }
 * @param paid     - array of { paidById, amount } — matches Expense.groupBy rows
 * @param shares   - array of { userId, amount }  — matches ExpenseSplit.groupBy rows
 */
function stubBalanceQueries(
  members: Array<{ userId: string; name: string; email: string }>,
  paid: Array<{ paidById: string; amount: string }>,
  shares: Array<{ userId: string; amount: string }>,
) {
  // No settlements or split rows unless a test adds some.
  prismaMock.settlement.groupBy.mockResolvedValue([]);
  prismaMock.settlement.findMany.mockResolvedValue([]);
  prismaMock.expenseSplit.findMany.mockResolvedValue([]);

  // Membership check for the caller.
  prismaMock.group.findFirst.mockResolvedValue({ id: GROUP_ID });

  // Current group members.
  prismaMock.groupMember.findMany.mockResolvedValue(
    members.map((m) => ({
      userId: m.userId,
      user: { id: m.userId, name: m.name, email: m.email },
    })),
  );

  // Aggregated totals.
  prismaMock.expense.groupBy.mockResolvedValue(
    paid.map((p) => ({
      paidById: p.paidById,
      _sum: { amount: new Prisma.Decimal(p.amount) },
    })),
  );

  prismaMock.expenseSplit.groupBy.mockResolvedValue(
    shares.map((s) => ({
      userId: s.userId,
      _sum: { amount: new Prisma.Decimal(s.amount) },
    })),
  );
}

/** One ExpenseSplit.findMany row: `userId` has a share of an expense `payer` paid. */
const split = (userId: string, payer: string, amount: string) => ({
  userId,
  amount: new Prisma.Decimal(amount),
  expense: { paidById: payer },
});

const fiveMembers = [
  { userId: RAM_ID, name: "Ram", email: "ram@test.com" },
  { userId: SITA_ID, name: "Sita", email: "sita@test.com" },
  { userId: HARI_ID, name: "Hari", email: "hari@test.com" },
  { userId: GITA_ID, name: "Gita", email: "gita@test.com" },
  { userId: SAM_ID, name: "Sam", email: "sam@test.com" },
];

beforeEach(() => {
  vi.resetAllMocks();
});

// ─── getGroupBalances ──────────────────────────────────────────────────────────

describe("getGroupBalances", () => {
  it("returns a positive balance for the member who paid more than their share", async () => {
    // Ram pays Rs 500 for a five-way split of Rs 100 each.
    stubBalanceQueries(
      fiveMembers,
      [{ paidById: RAM_ID, amount: "500.00" }],
      [
        { userId: RAM_ID, amount: "100.00" },
        { userId: SITA_ID, amount: "100.00" },
        { userId: HARI_ID, amount: "100.00" },
        { userId: GITA_ID, amount: "100.00" },
        { userId: SAM_ID, amount: "100.00" },
      ],
    );

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    const ram = balances.find((b) => b.userId === RAM_ID)!;
    expect(ram.totalPaid).toBe("500.00");
    expect(ram.totalShares).toBe("100.00");
    expect(ram.netBalance).toBe("400.00"); // positive — owed money
  });

  it("returns a negative balance for members whose shares exceed their payments", async () => {
    stubBalanceQueries(
      fiveMembers,
      [{ paidById: RAM_ID, amount: "500.00" }],
      [
        { userId: RAM_ID, amount: "100.00" },
        { userId: SITA_ID, amount: "100.00" },
        { userId: HARI_ID, amount: "100.00" },
        { userId: GITA_ID, amount: "100.00" },
        { userId: SAM_ID, amount: "100.00" },
      ],
    );

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    for (const name of [SITA_ID, HARI_ID, GITA_ID, SAM_ID]) {
      const b = balances.find((b) => b.userId === name)!;
      expect(b.totalPaid).toBe("0.00");
      expect(b.totalShares).toBe("100.00");
      expect(b.netBalance).toBe("-100.00"); // owes money
    }
  });

  it("returns zero balance for a member with no expenses or shares", async () => {
    // Only Ram has any activity; Sam has none.
    stubBalanceQueries(
      [
        { userId: RAM_ID, name: "Ram", email: "ram@test.com" },
        { userId: SAM_ID, name: "Sam", email: "sam@test.com" },
      ],
      [{ paidById: RAM_ID, amount: "100.00" }],
      [{ userId: RAM_ID, amount: "100.00" }],
    );

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    const sam = balances.find((b) => b.userId === SAM_ID)!;
    expect(sam.totalPaid).toBe("0.00");
    expect(sam.totalShares).toBe("0.00");
    expect(sam.netBalance).toBe("0.00");
  });

  it("returns zero balances for all members when the group has no expenses", async () => {
    stubBalanceQueries(fiveMembers, [], []);

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    expect(balances).toHaveLength(5);
    for (const b of balances) {
      expect(b.totalPaid).toBe("0.00");
      expect(b.totalShares).toBe("0.00");
      expect(b.netBalance).toBe("0.00");
    }
  });

  it("all member balances sum to zero for valid fully-included expenses", async () => {
    stubBalanceQueries(
      fiveMembers,
      [{ paidById: RAM_ID, amount: "500.00" }],
      [
        { userId: RAM_ID, amount: "100.00" },
        { userId: SITA_ID, amount: "100.00" },
        { userId: HARI_ID, amount: "100.00" },
        { userId: GITA_ID, amount: "100.00" },
        { userId: SAM_ID, amount: "100.00" },
      ],
    );

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    const sum = balances.reduce(
      (acc, b) => acc.add(new Prisma.Decimal(b.netBalance)),
      new Prisma.Decimal(0),
    );
    expect(sum.toFixed(2)).toBe("0.00");
  });

  it("accounts for the payer's own split correctly", async () => {
    // Ram pays Rs 300; the split is Ram Rs 200, Sita Rs 100.
    // Ram's net = 300 - 200 = +100; Sita's net = 0 - 100 = -100.
    stubBalanceQueries(
      [
        { userId: RAM_ID, name: "Ram", email: "ram@test.com" },
        { userId: SITA_ID, name: "Sita", email: "sita@test.com" },
      ],
      [{ paidById: RAM_ID, amount: "300.00" }],
      [
        { userId: RAM_ID, amount: "200.00" },
        { userId: SITA_ID, amount: "100.00" },
      ],
    );

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    const ram = balances.find((b) => b.userId === RAM_ID)!;
    const sita = balances.find((b) => b.userId === SITA_ID)!;
    expect(ram.netBalance).toBe("100.00");
    expect(sita.netBalance).toBe("-100.00");
  });

  it("does not include expenses from another group (scoped queries)", async () => {
    // We verify the service calls Prisma with the correct groupId filter.
    stubBalanceQueries(
      [{ userId: RAM_ID, name: "Ram", email: "ram@test.com" }],
      [{ paidById: RAM_ID, amount: "500.00" }],
      [{ userId: RAM_ID, amount: "500.00" }],
    );

    await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    // groupBy on Expense must include { groupId } — not OTHER_GROUP_ID.
    const expenseGroupByCall = prismaMock.expense.groupBy.mock.calls[0][0] as {
      where: { groupId: string };
    };
    expect(expenseGroupByCall.where.groupId).toBe(GROUP_ID);
    expect(expenseGroupByCall.where.groupId).not.toBe(OTHER_GROUP_ID);

    // groupBy on ExpenseSplit must scope to the same group via the relation.
    const splitGroupByCall = prismaMock.expenseSplit.groupBy.mock.calls[0][0] as {
      where: { expense: { groupId: string } };
    };
    expect(splitGroupByCall.where.expense.groupId).toBe(GROUP_ID);
  });

  it("returns 404 for a non-member caller", async () => {
    prismaMock.group.findFirst.mockResolvedValue(null);

    const error = await catchError(
      balanceService.getGroupBalances("cuser_outsider_0000001", GROUP_ID),
    );

    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(404);
    expect(prismaMock.groupMember.findMany).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown group id", async () => {
    prismaMock.group.findFirst.mockResolvedValue(null);

    const error = await catchError(
      balanceService.getGroupBalances(RAM_ID, "cgroup_unknown_0000001"),
    );

    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(404);
  });

  it("handles decimal amounts without floating-point errors", async () => {
    // Rs 10.10 split three ways: 3.37 + 3.37 + 3.36 = 10.10 exactly.
    stubBalanceQueries(
      [
        { userId: RAM_ID, name: "Ram", email: "ram@test.com" },
        { userId: SITA_ID, name: "Sita", email: "sita@test.com" },
        { userId: HARI_ID, name: "Hari", email: "hari@test.com" },
      ],
      [{ paidById: RAM_ID, amount: "10.10" }],
      [
        { userId: RAM_ID, amount: "3.37" },
        { userId: SITA_ID, amount: "3.37" },
        { userId: HARI_ID, amount: "3.36" },
      ],
    );

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    const ram = balances.find((b) => b.userId === RAM_ID)!;
    // 10.10 - 3.37 = 6.73 exactly (not a floating-point approximation)
    expect(ram.netBalance).toBe("6.73");
  });

  it("handles a member with many expenses (amounts aggregate correctly)", async () => {
    // Ram paid three separate expenses.
    stubBalanceQueries(
      [
        { userId: RAM_ID, name: "Ram", email: "ram@test.com" },
        { userId: SITA_ID, name: "Sita", email: "sita@test.com" },
      ],
      // groupBy returns one aggregated row per payer.
      [{ paidById: RAM_ID, amount: "750.00" }],
      [
        { userId: RAM_ID, amount: "375.00" },
        { userId: SITA_ID, amount: "375.00" },
      ],
    );

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    const ram = balances.find((b) => b.userId === RAM_ID)!;
    expect(ram.totalPaid).toBe("750.00");
    expect(ram.totalShares).toBe("375.00");
    expect(ram.netBalance).toBe("375.00");
  });

  it("includes all current group members even those with no activity", async () => {
    stubBalanceQueries(fiveMembers, [], []);

    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    expect(balances).toHaveLength(5);
    const ids = balances.map((b) => b.userId);
    expect(ids).toContain(RAM_ID);
    expect(ids).toContain(SAM_ID);
  });
});

describe("confirmed settlements", () => {
  it("moves the payer up and the receiver down by the settled amount", async () => {
    // Sita paid 1000 split with Ram; Ram owes 500 and has paid back 200.
    stubBalanceQueries(
      fiveMembers.slice(0, 2),
      [{ paidById: SITA_ID, amount: "1000.00" }],
      [
        { userId: RAM_ID, amount: "500.00" },
        { userId: SITA_ID, amount: "500.00" },
      ],
    );
    prismaMock.settlement.groupBy
      .mockResolvedValueOnce([{ fromUserId: RAM_ID, _sum: { amount: new Prisma.Decimal("200") } }])
      .mockResolvedValueOnce([{ toUserId: SITA_ID, _sum: { amount: new Prisma.Decimal("200") } }]);
    prismaMock.expenseSplit.findMany.mockResolvedValue([
      split(RAM_ID, SITA_ID, "500.00"),
      split(SITA_ID, SITA_ID, "500.00"),
    ]);
    prismaMock.settlement.findMany.mockResolvedValue([
      { fromUserId: RAM_ID, toUserId: SITA_ID, amount: new Prisma.Decimal("200") },
    ]);

    const { balances, suggestedSettlements } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    expect(balances.find((b) => b.userId === RAM_ID)!.netBalance).toBe("-300.00");
    expect(balances.find((b) => b.userId === SITA_ID)!.netBalance).toBe("300.00");
    expect(suggestedSettlements).toEqual([
      expect.objectContaining({ fromUserId: RAM_ID, toUserId: SITA_ID, amount: "300.00" }),
    ]);
    // Only confirmed, non-deleted settlements count
    expect(prismaMock.settlement.groupBy.mock.calls[0]![0].where.status).toBe("CONFIRMED");
    expect(prismaMock.settlement.findMany.mock.calls[0]![0].where).toMatchObject({ status: "CONFIRMED", deletedAt: null });
  });
});

// ─── getMyGroupBalance ─────────────────────────────────────────────────────────

describe("getMyGroupBalance", () => {
  it("returns only the authenticated user's balance", async () => {
    stubBalanceQueries(
      fiveMembers,
      [{ paidById: RAM_ID, amount: "500.00" }],
      [
        { userId: RAM_ID, amount: "100.00" },
        { userId: SITA_ID, amount: "100.00" },
        { userId: HARI_ID, amount: "100.00" },
        { userId: GITA_ID, amount: "100.00" },
        { userId: SAM_ID, amount: "100.00" },
      ],
    );

    const result = await balanceService.getMyGroupBalance(SITA_ID, GROUP_ID);

    // Returns only Sita's balance — no other members' data.
    expect(result.userId).toBe(SITA_ID);
    expect(result.netBalance).toBe("-100.00");
    expect(result.totalPaid).toBe("0.00");
    expect(result.totalShares).toBe("100.00");
    // No balances array in the response.
    expect(result).not.toHaveProperty("balances");
  });

  it("returns 404 for a non-member", async () => {
    prismaMock.group.findFirst.mockResolvedValue(null);

    const error = await catchError(
      balanceService.getMyGroupBalance("cuser_outsider_0000001", GROUP_ID),
    );

    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(404);
  });

  it("uses the same calculation logic as the all-balances endpoint (shared formula)", async () => {
    // Run both endpoints with identical stubs.
    stubBalanceQueries(
      fiveMembers,
      [{ paidById: RAM_ID, amount: "500.00" }],
      [
        { userId: RAM_ID, amount: "100.00" },
        { userId: SITA_ID, amount: "100.00" },
        { userId: HARI_ID, amount: "100.00" },
        { userId: GITA_ID, amount: "100.00" },
        { userId: SAM_ID, amount: "100.00" },
      ],
    );

    const myResult = await balanceService.getMyGroupBalance(RAM_ID, GROUP_ID);

    // Reset mocks and run the all-balances endpoint.
    vi.resetAllMocks();
    stubBalanceQueries(
      fiveMembers,
      [{ paidById: RAM_ID, amount: "500.00" }],
      [
        { userId: RAM_ID, amount: "100.00" },
        { userId: SITA_ID, amount: "100.00" },
        { userId: HARI_ID, amount: "100.00" },
        { userId: GITA_ID, amount: "100.00" },
        { userId: SAM_ID, amount: "100.00" },
      ],
    );
    const { balances } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);
    const ramFromAll = balances.find((b) => b.userId === RAM_ID)!;

    expect(myResult.netBalance).toBe(ramFromAll.netBalance);
    expect(myResult.totalPaid).toBe(ramFromAll.totalPaid);
    expect(myResult.totalShares).toBe(ramFromAll.totalShares);
  });
});

// ─── Direct debts ──────────────────────────────────────────────────────────────

describe("netDirectDebts", () => {
  const flow = (fromUserId: string, toUserId: string, amount: string) => ({
    fromUserId,
    toUserId,
    amount: new Prisma.Decimal(amount),
  });
  const plain = (debts: ReturnType<typeof netDirectDebts>) =>
    debts.map((d) => ({ from: d.fromUserId, to: d.toUserId, amount: d.amount.toFixed(2) }));

  it("combines several expenses between the same two members", () => {
    expect(plain(netDirectDebts([flow(RAM_ID, SITA_ID, "100"), flow(RAM_ID, SITA_ID, "250.50")]))).toEqual([
      { from: RAM_ID, to: SITA_ID, amount: "350.50" },
    ]);
  });

  it("nets opposite debts into one direction", () => {
    expect(plain(netDirectDebts([flow(RAM_ID, SITA_ID, "1000"), flow(SITA_ID, RAM_ID, "300")]))).toEqual([
      { from: RAM_ID, to: SITA_ID, amount: "700.00" },
    ]);
  });

  it("ignores a member's own share", () => {
    expect(netDirectDebts([flow(RAM_ID, RAM_ID, "500")])).toEqual([]);
  });

  it("drops pairs that net to zero (fully settled)", () => {
    expect(netDirectDebts([flow(RAM_ID, SITA_ID, "500"), flow(SITA_ID, RAM_ID, "500")])).toEqual([]);
  });

  it("keeps decimal amounts exact", () => {
    const flows = Array.from({ length: 10 }, () => flow(RAM_ID, SITA_ID, "0.10"));
    flows.push(flow(SITA_ID, RAM_ID, "0.30"));
    expect(plain(netDirectDebts(flows))).toEqual([{ from: RAM_ID, to: SITA_ID, amount: "0.70" }]);
  });

  it("never redirects a debt to a third member", () => {
    // Kush owes Sudarshan, Devasish owes Kush, Lav is owed by Devasish only.
    const debts = plain(
      netDirectDebts([flow(RAM_ID, SITA_ID, "4975.50"), flow(HARI_ID, RAM_ID, "1739.00"), flow(HARI_ID, GITA_ID, "5000")]),
    );
    expect(debts).toEqual(
      expect.arrayContaining([
        { from: RAM_ID, to: SITA_ID, amount: "4975.50" },
        { from: HARI_ID, to: RAM_ID, amount: "1739.00" },
        { from: HARI_ID, to: GITA_ID, amount: "5000.00" },
      ]),
    );
    expect(debts).toHaveLength(3);
  });
});

describe("getGroupBalances suggestedSettlements (direct debts)", () => {
  it("shows the user's example: one row per real lender/borrower pair", async () => {
    // Ram paid 1000 for Sita and 500 for Hari; Sita paid 800 for Ram.
    stubBalanceQueries(fiveMembers.slice(0, 3), [], []);
    prismaMock.expenseSplit.findMany.mockResolvedValue([
      split(SITA_ID, RAM_ID, "1000.00"),
      split(HARI_ID, RAM_ID, "500.00"),
      split(RAM_ID, SITA_ID, "800.00"),
    ]);

    const { suggestedSettlements } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    expect(suggestedSettlements).toEqual([
      { fromUserId: HARI_ID, fromName: "Hari", toUserId: RAM_ID, toName: "Ram", amount: "500.00" },
      { fromUserId: SITA_ID, fromName: "Sita", toUserId: RAM_ID, toName: "Ram", amount: "200.00" },
    ]);
  });

  it("reduces only the settled pair after a partial settlement", async () => {
    stubBalanceQueries(fiveMembers.slice(0, 3), [], []);
    prismaMock.expenseSplit.findMany.mockResolvedValue([
      split(SITA_ID, RAM_ID, "300.00"),
      split(HARI_ID, RAM_ID, "300.00"),
    ]);
    prismaMock.settlement.findMany.mockResolvedValue([
      { fromUserId: SITA_ID, toUserId: RAM_ID, amount: new Prisma.Decimal("120.25") },
    ]);

    const { suggestedSettlements } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    expect(suggestedSettlements.map((s) => [s.fromName, s.toName, s.amount])).toEqual([
      ["Hari", "Ram", "300.00"],
      ["Sita", "Ram", "179.75"],
    ]);
  });

  it("leaves out debts with someone who is no longer a member", async () => {
    stubBalanceQueries(fiveMembers.slice(0, 2), [], []);
    prismaMock.expenseSplit.findMany.mockResolvedValue([
      split(SITA_ID, RAM_ID, "100.00"),
      split(SITA_ID, "cuser_former_member_01", "50.00"),
    ]);

    const { suggestedSettlements } = await balanceService.getGroupBalances(RAM_ID, GROUP_ID);

    expect(suggestedSettlements.map((s) => s.toUserId)).toEqual([RAM_ID]);
  });
});
