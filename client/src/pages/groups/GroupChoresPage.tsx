import { useState } from "react";
import { Link } from "react-router-dom";
import { ListChecks, Plus } from "lucide-react";

import { AssignmentRow } from "@/components/chore/AssignmentRow";
import { AssignmentSheet, type AssignmentRef } from "@/components/chore/AssignmentSheet";
import { ChoreStatusBadge } from "@/components/chore/ChoreBadges";
import { ChoreFormSheet } from "@/components/chore/ChoreFormSheet";
import { PauseHistory } from "@/components/chore/PauseHistory";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsPanels } from "@/components/ui/tabs";

import { useMyAssignments } from "@/features/chore-assignment/useChoreAssignments";
import { useChores } from "@/features/chore/useChores";
import { useAuthStore } from "@/features/auth/authStore";
import { isOwner } from "@/lib/roles";
import { formatDateTime, fromNow, rotationLabel } from "@/lib/time";
import type { ChoreSummary } from "@/lib/types";
import { useCurrentGroup } from "@/pages/groups/GroupLayout";

type Tab = "active" | "archived";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "active", label: "Current" },
  { value: "archived", label: "Archived" },
];

export default function GroupChoresPage() {
  const group = useCurrentGroup();
  const [tab, setTab] = useState<Tab>("active");
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<AssignmentRef | null>(null);

  const chores = useChores(group.id, tab === "archived" ? "ARCHIVED" : undefined);
  const mine = useMyAssignments(group.id, { open: "true", limit: 5 });

  const manage = isOwner(group.role) && !group.isArchived;
  const choreNames = new Map(chores.data?.chores.map((c) => [c.id, c.name]));
  const tz = group.timezone;

  return (
    <>
      <section className="surface surface-glow space-y-3">
        <h2 className="text-lg font-semibold">Your chores</h2>
        {mine.isPending && <Skeleton className="h-12 w-full" />}
        {mine.isError && <p className="text-sm text-destructive">{mine.error.message}</p>}
        {mine.data?.assignments.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing to do right now.</p>
        )}
        <ul className="divide-y divide-border">
          {mine.data?.assignments.map((a) => (
            <AssignmentRow
              key={a.id}
              assignment={a}
              title={a.choreName}
              showAssignee={false}
              timeZone={tz}
              onSelect={() => setViewing({ choreId: a.choreId, assignmentId: a.id })}
            />
          ))}
        </ul>
      </section>

      <section className="surface space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Chores</h2>
          {manage && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus /> New chore
            </Button>
          )}
        </div>

        <Tabs items={TABS} value={tab} onValueChange={setTab} className="space-y-3">
          <TabsList label="Chore status" className="bg-background" />

          <TabsPanels className="space-y-3">
            {chores.isPending && (
              <div className="space-y-2">
                {Array.from({ length: 3 }, (_, i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            )}
            {chores.isError && <p className="text-sm text-destructive">{chores.error.message}</p>}
            {chores.data?.chores.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {tab === "archived" ? "No archived chores." : "No chores yet."}
              </p>
            )}

            <ul className="divide-y divide-border">
              {chores.data?.chores.map((chore) => (
                <ChoreRow key={chore.id} chore={chore} timeZone={tz} />
              ))}
            </ul>
          </TabsPanels>
        </Tabs>
      </section>

      <PauseHistory groupId={group.id} timeZone={tz} choreNames={choreNames} />

      <ChoreFormSheet groupId={group.id} open={creating} onOpenChange={setCreating} />
      <AssignmentSheet group={group} target={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

function ChoreRow({ chore, timeZone }: { chore: ChoreSummary; timeZone: string }) {
  const myUserId = useAuthStore((s) => s.user?.id ?? "");
  const current = chore.currentAssignment;

  return (
    <li>
      <Link
        to={chore.id}
        className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-background/70"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-background">
          <ListChecks className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{chore.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {current
              ? `${current.userId === myUserId ? "Your turn" : current.user.name} · ${current.deadlineAt ? `due ${formatDateTime(current.deadlineAt, timeZone)}` : "until approved"}`
              : chore.status === "NEEDS_ATTENTION"
                ? "Nobody is available for the next turn"
                : rotationLabel(chore)}
            {chore.nextRotationAt && ` · rotates ${fromNow(chore.nextRotationAt)}`}
          </p>
        </div>
        <ChoreStatusBadge chore={chore} />
      </Link>
    </li>
  );
}
