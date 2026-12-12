import { CircleCheck, CircleX, Clock, HandCoins, Receipt, TriangleAlert, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { DashboardPayload, DashboardTotals } from "@/features/dashboard/dashboard.api";
import { rupees } from "@/lib/money";
import { monthName } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Year dropdown shared by the dashboard and a group's overview. */
export function YearSelect({
  year,
  years,
  onYearChange,
}: {
  year: number;
  years: number[]; // newest first; years[0] is the current year
  onYearChange: (year: number) => void;
}) {
  return (
    // Mobile: label above, shares the row evenly with its sibling; sm+: label on the left, fixed width
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-none sm:flex-row sm:items-center sm:gap-3">
      <Label htmlFor="dashboard-year" className="whitespace-nowrap">Year</Label>
      <Select value={String(year)} onValueChange={(v) => onYearChange(Number(v))}>
        <SelectTrigger id="dashboard-year" className="min-w-0 flex-1 sm:w-44 sm:flex-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map((y) => (
            <SelectItem key={y} value={String(y)}>
              {y === years[0] ? `This year (${y})` : y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Month dropdown; undefined = the whole year. */
export function MonthSelect({
  month,
  months,
  onMonthChange,
}: {
  month?: number;
  months: number[]; // 1-12, only months that have started
  onMonthChange: (month?: number) => void;
}) {
  return (
    // Mobile: label above, shares the row evenly with its sibling; sm+: label on the left, fixed width
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-none sm:flex-row sm:items-center sm:gap-3">
      <Label htmlFor="dashboard-month" className="whitespace-nowrap">Month</Label>
      <Select
        value={month ? String(month) : "all"}
        onValueChange={(v) => onMonthChange(v === "all" ? undefined : Number(v))}
      >
        <SelectTrigger id="dashboard-month" className="min-w-0 flex-1 sm:w-44 sm:flex-none">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All months</SelectItem>
          {months.map((m) => (
            <SelectItem key={m} value={String(m)}>
              {monthName(m)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Money, fines, settled and chores cards of one year, or one of its months. */
export function StatCards({
  data,
  isLoading = false,
  showReceived = true,
}: {
  data: Pick<DashboardPayload, "year" | "month" | "spent" | "fines" | "settled" | "received" | "chores">;
  isLoading?: boolean;
  /** Off for whole-group totals, where received always equals settled */
  showReceived?: boolean; // data still belongs to the previously picked period
}) {
  const period = data.month ? `${monthName(data.month)} ${data.year}` : String(data.year);
  return (
    <div
      className={cn("transition-opacity", isLoading && "opacity-60")}
      aria-busy={isLoading}
    >
      {/* key: a new period replays the entrance animation */}
      <div
        key={period}
        className="animate-in space-y-4 duration-300 ease-out fade-in zoom-in-98 motion-reduce:animate-none"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <MoneyCard
            title="Money spent"
            icon={Receipt}
            period={period}
            month={data.month}
            totals={data.spent}
          />
          <MoneyCard
            title="Fines"
            icon={TriangleAlert}
            iconClass="text-destructive"
            period={period}
            month={data.month}
            totals={data.fines}
          />
          {/* Without the Received card, Settled spans the row so the 2-column grid stays even */}
          <MoneyCard
            title={showReceived ? "Settled (paid)" : "Settled"}
            icon={Wallet}
            iconClass="text-success"
            className={showReceived ? undefined : "md:col-span-2"}
            period={period}
            month={data.month}
            totals={data.settled}
          />
          {showReceived && (
            <MoneyCard
              title="Settlements received"
              icon={HandCoins}
              iconClass="text-success"
              period={period}
              month={data.month}
              totals={data.received}
            />
          )}
        </div>

        <section className="surface space-y-4">
          <h2 className="text-lg font-semibold">Chores in {period}</h2>
          <dl className="grid gap-3 sm:grid-cols-3">
            <ChoreTile
              label="Approved"
              hint="On time, no fine"
              value={data.chores.approved}
              icon={CircleCheck}
              iconClass="text-success"
            />
            <ChoreTile
              label="Late"
              hint="Done after the deadline"
              value={data.chores.late}
              icon={Clock}
            />
            <ChoreTile
              label="Rejected"
              hint="Work not accepted"
              value={data.chores.rejected}
              icon={CircleX}
              iconClass="text-destructive"
            />
          </dl>
        </section>
      </div>
    </div>
  );
}

function MoneyCard({
  title,
  icon: Icon,
  iconClass,
  className,
  period,
  month,
  totals,
}: {
  title: string;
  icon: LucideIcon;
  iconClass?: string;
  className?: string;
  period: string; // "2026" or "March 2026"
  month: number | null; // null = the whole year
  totals: DashboardTotals;
}) {
  // today is only set by the server when the picked month is the current one
  const today = month ? totals.today : null;
  return (
    <section className={cn("surface space-y-4", className)}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Icon className={cn("size-5", iconClass)} aria-hidden /> {title}
      </h2>
      <dl className="space-y-4">
        <div>
          <dt className="text-sm text-muted-foreground">Total in {period}</dt>
          <dd className="font-mono text-3xl font-bold wrap-anywhere">{rupees(month ? totals.month : totals.year)}</dd>
        </div>
        {today !== null && (
          <div className="rounded-2xl bg-background p-4">
            <dt className="text-sm text-muted-foreground">Today</dt>
            <dd className="font-mono text-lg font-semibold wrap-anywhere">{rupees(today)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function ChoreTile({
  label,
  hint,
  value,
  icon: Icon,
  iconClass,
}: {
  label: string;
  hint: string;
  value: number;
  icon: LucideIcon;
  iconClass?: string;
}) {
  return (
    <div className="rounded-2xl bg-background p-4">
      <dt className="flex items-center gap-2 text-sm font-medium">
        <Icon className={cn("size-4", iconClass)} aria-hidden /> {label}
      </dt>
      <dd className="mt-2 text-3xl font-bold">{value}</dd>
      <dd className="text-xs text-muted-foreground">{hint}</dd>
    </div>
  );
}
