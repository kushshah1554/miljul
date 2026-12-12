import { useState } from "react";

import { AssignmentSheet, type AssignmentRef } from "@/components/chore/AssignmentSheet";
import { Pill } from "@/components/chore/ChoreBadges";
import { ReasonForm } from "@/components/chore/ReasonForm";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsPanels } from "@/components/ui/tabs";
import { UserAvatar } from "@/components/ui/user-avatar";

import { useAuthStore } from "@/features/auth/authStore";
import type { ListFinesQuery } from "@/features/chore-fine/chore-fine.api";
import { useFines, useFineSummary, useVoidFine } from "@/features/chore-fine/useChoreFines";
import { isOwner } from "@/lib/roles";
import { formatDateTime } from "@/lib/time";
import type { ChoreFine, Group } from "@/lib/types";
import { rupees } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useCurrentGroup } from "@/pages/groups/GroupLayout";

/** Positive = others owe you (green), negative = you owe (red). Same as balances. */
function netTone(net: string) {
  const n = Number(net);
  return n > 0 ? "text-success" : n < 0 ? "text-destructive" : "";
}

const PAGE_SIZE = 8;

type Scope = "all" | "owe" | "owed";

const TABS: Array<{ value: Scope; label: string }> = [
  { value: "all", label: "All" },
  { value: "owe", label: "I pay" },
  { value: "owed", label: "I receive" },
];

type Section = "members" | "fines";

const SECTIONS: Array<{ value: Section; label: string }> = [
  { value: "members", label: "All members" },
  { value: "fines", label: "Fines" },
];

export default function GroupChoreFinesPage() {
  const group = useCurrentGroup();
  const myUserId = useAuthStore((s) => s.user?.id ?? "");
  const summary = useFineSummary(group.id);
  const [section, setSection] = useState<Section>("members");
  const [scope, setScope] = useState<Scope>("all");
  const [showVoided, setShowVoided] = useState(false);
  const [viewing, setViewing] = useState<AssignmentRef | null>(null);

  const me = summary.data?.find((m) => m.user.id === myUserId);
  const query: ListFinesQuery = {
    status: showVoided ? undefined : "ACTIVE",
    payerId: scope === "owe" ? myUserId : undefined,
    recipientId: scope === "owed" ? myUserId : undefined,
  };

  return (
    <>
      <section className="surface surface-glow space-y-2">
        <h2 className="text-lg font-semibold">Your chore fines</h2>
        {summary.isPending && <Skeleton className="h-10 w-40" />}
        {summary.isError && <p className="text-sm text-destructive">{summary.error.message}</p>}
        {summary.data && (
          <>
            <p className={cn("font-mono text-3xl font-bold", netTone(me?.net ?? "0"))}>
              {rupees(me?.net)}
            </p>
            <p className="text-sm text-muted-foreground">
              You owe {rupees(me?.totalOwed)} · you are owed {rupees(me?.totalReceivable)}. Fines
              are separate from expense balances.
            </p>
          </>
        )}
      </section>

      <Tabs items={SECTIONS} value={section} onValueChange={setSection} className="space-y-3">
        <TabsList label="Fine sections" />

        <TabsContent value="members" className="surface space-y-3">
          {summary.isPending && <Skeleton className="h-24 w-full" />}
          {summary.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">No active fines.</p>
          )}
          <ul className="divide-y divide-border">
            {summary.data?.map((m) => (
              <li key={m.user.id} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-background/60">
                <UserAvatar user={m.user} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.user.name}
                    {m.user.id === myUserId && <span className="text-muted-foreground"> (you)</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    Owes {rupees(m.totalOwed)} · owed {rupees(m.totalReceivable)}
                  </p>
                </div>
                <span className={cn("shrink-0 font-mono text-sm font-medium", netTone(m.net))}>
                  {rupees(m.net)}
                </span>
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="fines" className="surface space-y-3">
          <Tabs items={TABS} value={scope} onValueChange={setScope} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <TabsList label="Which fines" className="bg-background" />
              <Button
                size="sm"
                variant={showVoided ? "default" : "outline"}
                className="ml-auto"
                aria-pressed={showVoided}
                onClick={() => setShowVoided((v) => !v)}
              >
                Include voided
              </Button>
            </div>

            <TabsPanels className="space-y-3">
              {/* key: a new filter remounts the list, resetting it to page 1 */}
              <FineList
                key={`${scope}|${showVoided}`}
                group={group}
                query={query}
                onOpenAssignment={setViewing}
              />
            </TabsPanels>
          </Tabs>
        </TabsContent>
      </Tabs>

      <AssignmentSheet group={group} target={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

function FineList({
  group,
  query,
  onOpenAssignment,
}: {
  group: Group;
  query: ListFinesQuery;
  onOpenAssignment: (ref: AssignmentRef) => void;
}) {
  const [page, setPage] = useState(1);
  const { data, isPending, isError, error, isPlaceholderData } = useFines(group.id, {
    ...query,
    page,
    limit: PAGE_SIZE,
  });

  return (
    <>
      {isPending && (
        <div className="space-y-2">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      )}
      {isError && <p className="text-sm text-destructive">{error.message}</p>}
      {data?.fines.length === 0 && <p className="text-sm text-muted-foreground">No fines.</p>}

      <ul className="divide-y divide-border">
        {data?.fines.map((fine) => (
          <FineRow key={fine.id} group={group} fine={fine} onOpenAssignment={onOpenAssignment} />
        ))}
      </ul>

      {data && data.meta.totalPages > 1 && (
        <Pagination
          page={data.meta.page}
          totalPages={data.meta.totalPages}
          total={data.meta.total}
          limit={data.meta.limit}
          onPageChange={setPage}
          disabled={isPlaceholderData}
        />
      )}
    </>
  );
}

function FineRow({
  group,
  fine,
  onOpenAssignment,
}: {
  group: Group;
  fine: ChoreFine;
  onOpenAssignment: (ref: AssignmentRef) => void;
}) {
  const voidFine = useVoidFine(group.id);
  const [voiding, setVoiding] = useState(false);
  const active = fine.status === "ACTIVE";
  const canVoid = active && isOwner(group.role) && !group.isArchived;

  return (
    <li className="space-y-2 rounded-2xl px-3 py-2.5 hover:bg-background/60">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onOpenAssignment({ choreId: fine.choreId, assignmentId: fine.assignmentId })}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <UserAvatar user={fine.payer} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {fine.payer.name} · {fine.choreName}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {fine.reasons.map((r) => (r === "OVERDUE" ? "late" : "rejected")).join(" + ")} ·{" "}
              {formatDateTime(fine.createdAt, group.timezone)} · {fine.shares.length} recipient
              {fine.shares.length === 1 ? "" : "s"}
              {fine.voidReason && ` · voided: ${fine.voidReason}`}
            </p>
          </div>
        </button>
        {!active && <Pill>Voided</Pill>}
        <span className={cn("shrink-0 font-mono text-sm font-semibold", !active && "line-through opacity-60")}>
          {rupees(fine.totalAmount)}
        </span>
        {canVoid && !voiding && (
          <Button size="sm" variant="ghost" onClick={() => setVoiding(true)}>
            Void
          </Button>
        )}
      </div>
      {voiding && (
        <ReasonForm
          destructive
          placeholder="Disputed, agreed to drop it…"
          submitLabel="Void fine"
          isPending={voidFine.isPending}
          onSubmit={(reason) =>
            voidFine.mutate({ fineId: fine.id, reason: reason ?? "" }, { onSuccess: () => setVoiding(false) })
          }
          onCancel={() => setVoiding(false)}
        />
      )}
    </li>
  );
}
