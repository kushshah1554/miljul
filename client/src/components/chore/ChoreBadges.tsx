import type { ChoreAssignment, ChoreSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONES = {
  neutral: "bg-background text-foreground/80",
  info: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  danger: "bg-destructive/10 text-destructive",
};

export function Pill({
  tone = "neutral",
  className,
  title,
  children,
}: {
  tone?: keyof typeof TONES;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const ASSIGNMENT_LABELS: Record<ChoreAssignment["status"], [string, keyof typeof TONES]> = {
  PENDING: ["To do", "neutral"],
  SUBMITTED: ["Awaiting review", "info"],
  APPROVED: ["Done", "success"],
  REJECTED: ["Rejected", "danger"],
  SKIPPED: ["Skipped", "neutral"],
  WAIVED: ["Waived", "neutral"],
};

/**
 * Overdue is derived, not a status, so it takes precedence over "To do".
 * Late work shows "Submitted late": alone while awaiting review, then beside "Done" or "Rejected".
 */
export function AssignmentStatusBadge({ assignment }: { assignment: ChoreAssignment }) {
  if (assignment.isOverdue) return <Pill tone="danger">Overdue</Pill>;
  const { status, wasLate } = assignment;
  const late = wasLate && (
    <Pill tone="danger" title={assignment.autoSubmitted ? "Submitted automatically at the deadline" : undefined}>
      Submitted late
    </Pill>
  );
  if (status === "SUBMITTED" && late) return late;
  const [label, tone] = ASSIGNMENT_LABELS[status];
  const pill = <Pill tone={tone}>{label}</Pill>;
  if (!late || (status !== "APPROVED" && status !== "REJECTED")) return pill;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1">
      {late}
      {pill}
    </span>
  );
}

export function ChoreStatusBadge({ chore }: { chore: ChoreSummary }) {
  if (chore.status === "ARCHIVED") return <Pill>Archived</Pill>;
  if (chore.status === "NEEDS_ATTENTION") return <Pill tone="danger">Needs attention</Pill>;
  if (chore.status === "PAUSED") return <Pill tone="info">Paused</Pill>;
  return null;
}
