import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../utils/prisma";
import { requireFound } from "../../utils/helpers";

// ─── Public types ──────────────────────────────────────────────────────────────

export type MemberBalance = {
  userId: string;
  name: string;
  email: string;
  profileUrl: string | null;
  /** Decimal string, e.g. "500.00" */
  totalPaid: string;
  /** Decimal string, e.g. "100.00" */
  totalShares: string;
  /** Decimal string; positive = owed money, negative = owes money */
  netBalance: string;
};

export type SettlementSuggestion = {
  fromUserId: string;
  fromName: string;
  toUserId: string;
  toName: string;
  amount: string;
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

const ZERO = new Prisma.Decimal(0);

// ─── Core calculation ──────────────────────────────────────────────────────────

/**
 * Computes net balances for every current member of `groupId`.
 *
 * Uses exactly three database queries (members + two aggregations), so the
 * cost is constant regardless of how many members the group has.
 *
 * Formula:  netBalance = totalPaid − totalShares + settledOut − settledIn
 *   - totalPaid:   sum of Expense.amount  where Expense.paidById = userId
 *                  AND Expense.groupId = groupId
 *   - totalShares: sum of ExpenseSplit.amount where ExpenseSplit.userId = userId
 *                  AND the parent Expense.groupId = groupId
 *   - settledOut / settledIn: CONFIRMED, non-deleted settlements this user paid / received
 *     (not part of totalPaid/totalShares, which stay expense-only)
 *
 * Members with no paid expenses and no assigned shares receive "0.00" for
 * all three monetary fields.
 *
 * Performs NO authorization: callers must check membership first. Pass a
 * transaction client to read balances inside a transaction.
 */
export async function computeGroupBalances(
  groupId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<MemberBalance[]> {
  // 1. All current members, ordered by name for a stable, predictable response.
  const members = await db.groupMember.findMany({
    where: { groupId },
    select: {
      userId: true,
      user: { select: { id: true, name: true, email: true, profileUrl: true } },
    },
    orderBy: { user: { name: "asc" } },
  });

  if (members.length === 0) return [];

  // 2. Total paid per user (Expense.amount grouped by paidById) &
  //    total shares per user (ExpenseSplit.amount grouped by userId).
  //    Both queries are scoped to this group only — no cross-group data leaks.
  const [paidRows, shareRows, settledOutRows, settledInRows] = await Promise.all([
    db.expense.groupBy({
      by: ["paidById"],
      where: { groupId },
      _sum: { amount: true },
    }),
    db.expenseSplit.groupBy({
      by: ["userId"],
      where: { expense: { groupId } },
      _sum: { amount: true },
    }),
    db.settlement.groupBy({
      by: ["fromUserId"],
      where: { groupId, status: "CONFIRMED", deletedAt: null },
      _sum: { amount: true },
    }),
    db.settlement.groupBy({
      by: ["toUserId"],
      where: { groupId, status: "CONFIRMED", deletedAt: null },
      _sum: { amount: true },
    }),
  ]);

  // Build O(1) lookup maps.
  const paidMap = new Map<string, Prisma.Decimal>();
  for (const row of paidRows) {
    if (row._sum.amount !== null) {
      paidMap.set(row.paidById, row._sum.amount);
    }
  }

  const shareMap = new Map<string, Prisma.Decimal>();
  for (const row of shareRows) {
    if (row._sum.amount !== null) {
      shareMap.set(row.userId, row._sum.amount);
    }
  }

  const settledOutMap = new Map(
    settledOutRows.map((r) => [r.fromUserId, r._sum.amount ?? ZERO]),
  );
  const settledInMap = new Map(
    settledInRows.map((r) => [r.toUserId, r._sum.amount ?? ZERO]),
  );

  // 3. Combine — exact Decimal arithmetic, no floating-point.
  return members.map(({ userId, user }) => {
    const totalPaid = paidMap.get(userId) ?? ZERO;
    const totalShares = shareMap.get(userId) ?? ZERO;
    const netBalance = totalPaid
      .sub(totalShares)
      .add(settledOutMap.get(userId) ?? ZERO)
      .sub(settledInMap.get(userId) ?? ZERO);

    return {
      userId,
      name: user.name,
      email: user.email,
      profileUrl: user.profileUrl,
      totalPaid: totalPaid.toFixed(2),
      totalShares: totalShares.toFixed(2),
      netBalance: netBalance.toFixed(2),
    };
  });
}

// ─── Direct debts ──────────────────────────────────────────────────────────────

/** One money movement that creates a debt: `fromUserId` owes `toUserId` this amount. */
export type DebtFlow = { fromUserId: string; toUserId: string; amount: Prisma.Decimal };
export type DirectDebt = DebtFlow;

/**
 * Nets debt flows per pair of members. No simplification: a member only owes
 * someone they actually have a debt with. A owes B 1000 and B owes A 300
 * becomes A → B 700; pairs that net to zero are dropped. Pure, exported for testing.
 */
export function netDirectDebts(flows: DebtFlow[]): DirectDebt[] {
  // key "low|high" (sorted ids); value = what low owes high (negative: high owes low).
  const pairs = new Map<string, Prisma.Decimal>();
  for (const { fromUserId, toUserId, amount } of flows) {
    if (fromUserId === toUserId) continue; // own share is not a debt
    const [low, high] = fromUserId < toUserId ? [fromUserId, toUserId] : [toUserId, fromUserId];
    const key = `${low}|${high}`;
    const signed = fromUserId === low ? amount : amount.neg();
    pairs.set(key, (pairs.get(key) ?? ZERO).add(signed));
  }

  const debts: DirectDebt[] = [];
  for (const [key, net] of pairs) {
    if (net.isZero()) continue;
    const [low, high] = key.split("|");
    debts.push(
      net.greaterThan(ZERO)
        ? { fromUserId: low, toUserId: high, amount: net }
        : { fromUserId: high, toUserId: low, amount: net.abs() },
    );
  }
  return debts;
}

/**
 * Outstanding direct debts in `groupId`:
 *   - each split owes its expense's payer the split amount;
 *   - each CONFIRMED, non-deleted settlement from → to reduces what `from` owes `to`
 *     (counted as `to` owing `from`, so an overpayment flips the pair's direction).
 * Performs NO authorization. Pass a transaction client to read inside a transaction.
 */
export async function computeDirectDebts(
  groupId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<DirectDebt[]> {
  // shortcut: loads every split row of the group; move to a SQL GROUP BY if groups reach many thousands of expenses.
  const [splits, settlements] = await Promise.all([
    db.expenseSplit.findMany({
      where: { expense: { groupId } },
      select: { userId: true, amount: true, expense: { select: { paidById: true } } },
    }),
    db.settlement.findMany({
      where: { groupId, status: "CONFIRMED", deletedAt: null },
      select: { fromUserId: true, toUserId: true, amount: true },
    }),
  ]);

  return netDirectDebts([
    ...splits.map((s) => ({ fromUserId: s.userId, toUserId: s.expense.paidById, amount: s.amount })),
    ...settlements.map((s) => ({ fromUserId: s.toUserId, toUserId: s.fromUserId, amount: s.amount })),
  ]);
}

// ─── Public service functions ──────────────────────────────────────────────────

/**
 * Returns the net balance for every current member in the group plus the
 * outstanding direct debts between them (`suggestedSettlements`).
 *
 * Authorization: caller must be a member of the group.  Non-members and
 * unknown group ids both receive 404 (group existence is never disclosed).
 */
export async function getGroupBalances(
  authUserId: string,
  groupId: string,
): Promise<{
  groupId: string;
  balances: MemberBalance[];
  suggestedSettlements: SettlementSuggestion[];
}> {
  const group = await prisma.group.findFirst({
    where: { id: groupId, members: { some: { userId: authUserId } } },
    select: { id: true },
  });
  requireFound(group, "Group not found", 404);

  const [balances, debts] = await Promise.all([computeGroupBalances(groupId), computeDirectDebts(groupId)]);
  // Only pairs of current members: a settlement can only be recorded between members.
  const names = new Map(balances.map((b) => [b.userId, b.name]));
  const suggestedSettlements: SettlementSuggestion[] = debts
    .filter((d) => names.has(d.fromUserId) && names.has(d.toUserId))
    .map((d) => ({
      fromUserId: d.fromUserId,
      fromName: names.get(d.fromUserId)!,
      toUserId: d.toUserId,
      toName: names.get(d.toUserId)!,
      amount: d.amount.toFixed(2),
    }))
    .sort((x, y) => x.fromName.localeCompare(y.fromName) || x.toName.localeCompare(y.toName));

  return { groupId, balances, suggestedSettlements };
}

/**
 * Returns only the authenticated user's balance in the group.
 *
 * Reuses `computeGroupBalances` so the calculation is guaranteed to be
 * identical to the all-balances endpoint — no duplicate logic.
 *
 * The caller's userId always comes from the verified auth context, never
 * from the request body or query string.
 */
export async function getMyGroupBalance(
  authUserId: string,
  groupId: string,
): Promise<{
  groupId: string;
  userId: string;
  totalPaid: string;
  totalShares: string;
  netBalance: string;
}> {
  const group = await prisma.group.findFirst({
    where: { id: groupId, members: { some: { userId: authUserId } } },
    select: { id: true },
  });
  requireFound(group, "Group not found", 404);

  // Reuse the shared calculation — both endpoints always agree.
  const allBalances = await computeGroupBalances(groupId);
  const mine = allBalances.find((b) => b.userId === authUserId);

  // The findFirst above confirmed membership, so `mine` will always be found.
  // The fallback guard satisfies TypeScript and handles any unexpected edge case.
  const result = mine ?? {
    userId: authUserId,
    totalPaid: "0.00",
    totalShares: "0.00",
    netBalance: "0.00",
  };

  return {
    groupId,
    userId: result.userId,
    totalPaid: result.totalPaid,
    totalShares: result.totalShares,
    netBalance: result.netBalance,
  };
}
