import { z } from "zod";
import { isValidTimezone } from "../../utils/timezone";

const yearSchema = z.coerce.number().int().min(2000).max(9998).optional();
const monthSchema = z.coerce.number().int().min(1).max(12).optional(); // omitted = the whole year

export const dashboardQuerySchema = z.object({
  // Defaults to the current year in `timezone`
  year: yearSchema,
  month: monthSchema,
  timezone: z.string().refine(isValidTimezone, "Invalid timezone"),
});

// Defaults to the current year in the group's timezone
export const overviewQuerySchema = z.object({ year: yearSchema, month: monthSchema });

export const leaderboardQuerySchema = z.object({
  year: yearSchema,
  month: monthSchema,
});

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;
export type OverviewQuery = z.infer<typeof overviewQuerySchema>;
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
