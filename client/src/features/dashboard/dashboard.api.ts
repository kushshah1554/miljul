import { apiGet } from "@/lib/api";

// ─── Response shapes (matches API_DOCS.md) ───────────────────────────────────
/**
 * Whole year: today and month (this month) are null for any year but the current one.
 * One month picked: month is that month's total; today is null unless it is this month.
 */
export interface DashboardTotals {
  today: string | null;
  month: string | null;
  year: string;
}

export interface DashboardPayload {
  year: number;
  years: number[]; // newest first; years[0] is the current year
  month: number | null; // 1-12; null = the whole year
  months: number[]; // months of `year` that have started
  groupsJoined: number;
  spent: DashboardTotals;
  fines: DashboardTotals;
  /** Confirmed, non-deleted settlements paid (mine = what I paid back) */
  settled: DashboardTotals;
  /** Confirmed, non-deleted settlements received (group scope: same as settled) */
  received: DashboardTotals;
  chores: { late: number; rejected: number; approved: number };
}

/** GET /api/dashboard — my totals across all groups */
export function getDashboard(year?: number, month?: number) {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return apiGet<DashboardPayload>("/api/dashboard", { params: { year, month, timezone: timeZone } });
}
