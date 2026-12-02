import { CircleCheck, CircleX, Clock, Receipt, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { DashboardPayload, DashboardTotals } from "@/features/dashboard/dashboard.api";
import { rupees } from "@/lib/money";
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
    <div className="flex items-center justify-end gap-3">
      <Label htmlFor="dashboard-year">Year</Label>
      <Select value={String(year)} onValueChange={(v) => onYearChange(Number(v))}>
        <SelectTrigger id="dashboard-year" className="w-44">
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

const monthName = (month: number) =>
  new Date(2000, month - 1).toLocaleString(undefined, { month: "long" });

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
    <div className="flex items-center justify-end gap-3">
      <Label htmlFor="dashboard-month">Month</Label>
      <Select
        value={month ? String(month) : "all"}
        onValueChange={(v) => onMonthChange(v === "all" ? undefined : Number(v))}
      >
        <SelectTrigger id="dashboard-month" className="w-44">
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

/** Money, fines and chores cards of one year, or one of its months. */
export function StatCards({
  data,
  isLoading = false,
}: {
  data: Pick<DashboardPayload, "year" | "spent" | "fines" | "chores"> & { month?: number | null };
  isLoading?: boolean; // data still belongs to the previously picked year
}) {
  const period = data.month ? `${monthName(data.month)} ${data.year}` : String(data.year);
  // Only the dashboard sends `month` (null = all months); the group overview keeps the today/month/year layout.
  const filter = (totals: DashboardTotals) =>
    data.month === undefined
      ? {}
      : { period, total: data.month ? totals.month : totals.year, today: data.month ? totals.today : null };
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
            year={data.year}
            totals={data.spent}
            {...filter(data.spent)}
          />
          <MoneyCard
            title="Fines"
            icon={TriangleAlert}
            iconClass="text-destructive"
            year={data.year}
            totals={data.fines}
            {...filter(data.fines)}
          />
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
  year,
  totals,
  period,
  total,
  today,
}: {
  title: string;
  icon: LucideIcon;
  iconClass?: string;
  year: number;
  totals: DashboardTotals;
  period?: string; // set on the dashboard: "2026" or "March 2026"
  total?: string | null;
  today?: string | null; // only when the current month is picked
}) {
  if (period) {
    return (
      <section className="surface space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Icon className={cn("size-5", iconClass)} aria-hidden /> {title}
        </h2>
        <dl className="space-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">Total in {period}</dt>
            <dd className="font-mono text-3xl font-bold wrap-anywhere">{rupees(total)}</dd>
          </div>
          {today != null && (
            <div className="rounded-2xl bg-background p-4">
              <dt className="text-sm text-muted-foreground">Today</dt>
              <dd className="font-mono text-lg font-semibold wrap-anywhere">{rupees(today)}</dd>
            </div>
          )}
        </dl>
      </section>
    );
  }

  return (
    <section className="surface space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Icon className={cn("size-5", iconClass)} aria-hidden /> {title}
      </h2>
      <dl className="space-y-4">
        <div>
          <dt className="text-sm text-muted-foreground">{totals.today !== null ? "Today" : `Total in ${year}`}</dt>
          <dd className="font-mono text-3xl font-bold wrap-anywhere">{rupees(totals.today ?? totals.year)}</dd>
        </div>
        {totals.month !== null && (
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-background p-4">
              <dt className="text-sm text-muted-foreground">This month</dt>
              <dd className="font-mono text-lg font-semibold wrap-anywhere">{rupees(totals.month)}</dd>
            </div>
            <div className="rounded-2xl bg-background p-4">
              <dt className="text-sm text-muted-foreground">This year</dt>
              <dd className="font-mono text-lg font-semibold wrap-anywhere">{rupees(totals.year)}</dd>
            </div>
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
