import { GroupRole, Prisma } from "../../generated/prisma/client";
import { prisma } from "../../utils/prisma";
import { AppError } from "../../utils/AppError";
import { runSerializable } from "../../utils/transaction";
import { assertGroupActive } from "../group/group.lifecycle";
import { computeDirectDebts } from "../balance/balance.service";
import type { CreateSettlementInput, ListSettlementsQuery } from "./settlement.validation";

type Db = Prisma.TransactionClient | typeof prisma;

const safeUserSelect = { id: true, name: true, profileUrl: true } as const satisfies Prisma.UserSelect;

const settlementSelect = {
  id: true,
  groupId: true,
  fromUserId: true,
  toUserId: true,
  amount: true,
  note: true,
  status: true,
  createdById: true,
  respondedAt: true,
  deletedAt: true,
  createdAt: true,
  fromUser: { select: safeUserSelect },
  toUser: { select: safeUserSelect },
  createdBy: { select: safeUserSelect },
  deletedBy: { select: safeUserSelect },
} as const satisfies Prisma.SettlementSelect;

export type SettlementDetail = Prisma.SettlementGetPayload<{ select: typeof settlementSelect }>;

/** Caller's role; 404 for non-members so group existence is not disclosed. */
async function requireMember(db: Db, userId: string, groupId: string): Promise<GroupRole> {
  const m = await db.groupMember.findUnique({
    where: { userId_groupId: { userId, groupId } },
    select: { role: true },
  });
  if (!m) throw new AppError(404, "Group not found");
  return m.role;
}

/** What `from` directly owes `to` right now (outstanding debt between that pair only). */
async function owedNow(db: Db, groupId: string, from: string, to: string) {
  const debt = (await computeDirectDebts(groupId, db)).find((d) => d.fromUserId === from && d.toUserId === to);
  return debt?.amount ?? new Prisma.Decimal(0);
}

async function requirePendingForReceiver(db: Db, authUserId: string, groupId: string, settlementId: string) {
  const s = await db.settlement.findFirst({ where: { id: settlementId, groupId, deletedAt: null } });
  if (!s) throw new AppError(404, "Settlement not found");
  if (s.toUserId !== authUserId) throw new AppError(403, "Only the receiver can respond to this payment");
  if (s.status !== "PENDING") throw new AppError(409, `This payment is already ${s.status.toLowerCase()}`);
  return s;
}

/**
 * Records a payment. The caller must be the payer or the receiver.
 * Payer-recorded → PENDING (receiver must confirm); receiver-recorded → CONFIRMED.
 * The amount may not exceed what is owed minus payments already awaiting confirmation.
 */
export async function createSettlement(authUserId: string, groupId: string, input: CreateSettlementInput) {
  return runSerializable(async (tx) => {
    await requireMember(tx, authUserId, groupId);
    await assertGroupActive(tx, groupId);

    const { fromUserId, toUserId } = input;
    if (authUserId !== fromUserId && authUserId !== toUserId) {
      throw new AppError(403, "You can only record a payment you made or received");
    }
    const other = authUserId === fromUserId ? toUserId : fromUserId;
    const otherMember = await tx.groupMember.findUnique({
      where: { userId_groupId: { userId: other, groupId } },
      select: { id: true },
    });
    if (!otherMember) throw new AppError(400, "That user is not a member of this group");

    const owed = await owedNow(tx, groupId, fromUserId, toUserId);
    if (owed.lessThanOrEqualTo(0)) throw new AppError(400, "Nothing is owed between these members");

    const pending = await tx.settlement.aggregate({
      where: { groupId, fromUserId, toUserId, status: "PENDING", deletedAt: null },
      _sum: { amount: true },
    });
    const pendingSum = pending._sum.amount ?? new Prisma.Decimal(0);
    const available = owed.sub(pendingSum);
    const amount = new Prisma.Decimal(input.amount);

    if (amount.greaterThan(available)) {
      throw new AppError(
        400,
        pendingSum.greaterThan(0)
          ? `Amount can be at most ${available.toFixed(2)}: ${owed.toFixed(2)} is owed and ${pendingSum.toFixed(2)} is already awaiting confirmation`
          : `Amount can be at most ${owed.toFixed(2)}, the amount owed`,
      );
    }

    const byReceiver = authUserId === toUserId;
    return tx.settlement.create({
      data: {
        groupId,
        fromUserId,
        toUserId,
        amount,
        note: input.note || null,
        createdById: authUserId,
        status: byReceiver ? "CONFIRMED" : "PENDING",
        respondedAt: byReceiver ? new Date() : null,
      },
      select: settlementSelect,
    });
  });
}

/** Receiver confirms a pending payment. Re-checks the cap: balances may have moved since it was recorded. */
export async function confirmSettlement(authUserId: string, groupId: string, settlementId: string) {
  return runSerializable(async (tx) => {
    await requireMember(tx, authUserId, groupId);
    await assertGroupActive(tx, groupId);
    const s = await requirePendingForReceiver(tx, authUserId, groupId, settlementId);

    const owed = await owedNow(tx, groupId, s.fromUserId, s.toUserId);
    if (s.amount.greaterThan(owed)) {
      throw new AppError(
        409,
        `Balances changed since this payment was recorded: only ${owed.toFixed(2)} is owed now. Reject it and ask for a new one`,
      );
    }

    return tx.settlement.update({
      where: { id: s.id },
      data: { status: "CONFIRMED", respondedAt: new Date() },
      select: settlementSelect,
    });
  });
}

/** Receiver rejects a pending payment (kept for history, never counts in balances). */
export async function rejectSettlement(authUserId: string, groupId: string, settlementId: string) {
  return runSerializable(async (tx) => {
    await requireMember(tx, authUserId, groupId);
    await assertGroupActive(tx, groupId);
    const s = await requirePendingForReceiver(tx, authUserId, groupId, settlementId);

    return tx.settlement.update({
      where: { id: s.id },
      data: { status: "REJECTED", respondedAt: new Date() },
      select: settlementSelect,
    });
  });
}

/**
 * Recorder or group owner deletes a settlement; deleting a confirmed one restores the debt.
 * Soft delete: the row stays (with its status at deletion) for the deleted-history view.
 */
export async function deleteSettlement(authUserId: string, groupId: string, settlementId: string) {
  await runSerializable(async (tx) => {
    const role = await requireMember(tx, authUserId, groupId);
    await assertGroupActive(tx, groupId);

    const s = await tx.settlement.findFirst({
      where: { id: settlementId, groupId, deletedAt: null },
      select: { id: true, createdById: true },
    });
    if (!s) throw new AppError(404, "Settlement not found");
    if (s.createdById !== authUserId && role !== GroupRole.OWNER) {
      throw new AppError(403, "Only whoever recorded this payment or the group owner can delete it");
    }

    await tx.settlement.update({
      where: { id: s.id },
      data: { deletedAt: new Date(), deletedById: authUserId },
    });
  });
}

/** Newest first; optional status filter. `deleted` lists only deleted ones, most recently deleted first. */
export async function listSettlements(authUserId: string, groupId: string, query: ListSettlementsQuery) {
  await requireMember(prisma, authUserId, groupId);

  const where: Prisma.SettlementWhereInput = {
    groupId,
    deletedAt: query.deleted ? { not: null } : null,
    ...(query.status && { status: query.status }),
    ...(query.userId && { OR: [{ fromUserId: query.userId }, { toUserId: query.userId }] }),
  };
  const [settlements, total] = await Promise.all([
    prisma.settlement.findMany({
      where,
      select: settlementSelect,
      orderBy: query.deleted ? { deletedAt: "desc" } : { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    prisma.settlement.count({ where }),
  ]);

  return { settlements, total, page: query.page, limit: query.limit };
}
