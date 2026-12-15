import { ChoreAssignmentStatus, ChoreSkipMode } from "../../generated/prisma/client";
import { addLocalDays, localWeekday, startOfLocalDay } from "../../utils/timezone";

// Pure rotation rules, kept free of Prisma calls so they can be unit-tested.

/**
 * endsAt/deadlineAt of a turn that only ends on approval: far enough away that
 * the time-based engine never rotates, fines or auto-submits it. The API sends null.
 */
export const OPEN_END = new Date("9000-01-01T00:00:00Z");

/** null for the "no end" placeholder, so clients never see year 9000. */
export const openOrDate = (d: Date) => (d >= OPEN_END ? null : d);

export type RotationRule = { intervalDays: number; rotationWeekdays: number[] };

/**
 * When a turn starting at `start` ends: local midnight of the day `intervalDays`
 * later, or with weekdays set, local midnight of the next chosen weekday (a
 * Tuesday start with Monday + Thursday ends Thursday 00:00). A turn starting
 * off midnight (right after a resumed turn) is cut short so the schedule
 * realigns: Fri 20:00 + 3 days ends Mon 00:00, not Mon 20:00. A 1-day turn
 * is lengthened instead: Fri 20:00 ends Sun 00:00.
 */
export function turnEnd(start: Date, rule: RotationRule, timezone: string): Date {
  if (rule.rotationWeekdays.length === 0) {
    const full = addLocalDays(start, rule.intervalDays, timezone);
    const midnight = startOfLocalDay(full, timezone);
    // A 1-day turn is never cut short: it runs its full 24 h, then on to the next
    // midnight (Fri 20:00 ends Sun 00:00, not Sat 00:00).
    if (rule.intervalDays === 1 && midnight < full) return addLocalDays(midnight, 1, timezone);
    return midnight;
  }
  const day = startOfLocalDay(start, timezone);
  for (let d = 1; d < 7; d += 1) {
    const end = addLocalDays(day, d, timezone);
    if (rule.rotationWeekdays.includes(localWeekday(end, timezone))) return end;
  }
  return addLocalDays(day, 7, timezone); // only the start's own weekday was chosen
}

type TurnRow = {
  userId: string;
  status: ChoreAssignmentStatus;
  skipMode: ChoreSkipMode | null;
};

/**
 * Members locked in a cycle: anyone who held a turn in it, whatever the
 * outcome, except a DEFER skip (that member still owes a turn).
 */
export function lockedUsers(turns: TurnRow[]): Set<string> {
  return new Set(
    turns
      .filter(
        (t) =>
          !(
            t.status === ChoreAssignmentStatus.SKIPPED &&
            t.skipMode === ChoreSkipMode.DEFER
          ),
      )
      .map((t) => t.userId),
  );
}

/** Splits a cycle order into its locked prefix and the pending rest. */
export function splitOrder(order: string[], locked: Set<string>) {
  return {
    locked: order.filter((u) => locked.has(u)),
    pending: order.filter((u) => !locked.has(u)),
  };
}

/** Moves `userId` to the first pending slot so locked members stay at the front. */
export function promote(order: string[], locked: Set<string>, userId: string): string[] {
  const split = splitOrder(order, locked);
  return [...split.locked, userId, ...split.pending.filter((u) => u !== userId)];
}

export type Availability = Map<string, Date | null>; // active participant → unavailableUntil

export function isAvailable(availability: Availability, userId: string, at: Date): boolean {
  if (!availability.has(userId)) return false; // removed from the chore
  const until = availability.get(userId);
  return !until || until.getTime() <= at.getTime();
}

export type UpcomingTurn = {
  userId: string;
  startsAt: Date;
  endsAt: Date;
  cycleNumber: number;
};

/**
 * Projects the next `count` turns after the current one ends, skipping
 * members unavailable at each slot start. Stops early when a fresh cycle
 * would have nobody available (the chore would stall).
 */
export function projectUpcoming(input: {
  from: Date;
  rule: RotationRule;
  timezone: string;
  cycleNumber: number;
  pending: string[];
  originalQueue: string[];
  availability: Availability;
  count: number;
}): UpcomingTurn[] {
  const result: UpcomingTurn[] = [];
  let pending = [...input.pending];
  let cycleNumber = input.cycleNumber;
  let at = input.from;

  while (result.length < input.count) {
    const next = pending.find((u) => isAvailable(input.availability, u, at));
    if (next) {
      const endsAt = turnEnd(at, input.rule, input.timezone);
      result.push({ userId: next, startsAt: at, endsAt, cycleNumber });
      pending = pending.filter((u) => u !== next);
      at = endsAt;
      continue;
    }
    // Nobody pending is available: the cycle ends and a new one starts.
    cycleNumber += 1;
    pending = [...input.originalQueue];
    if (!pending.some((u) => isAvailable(input.availability, u, at))) break;
  }

  return result;
}
