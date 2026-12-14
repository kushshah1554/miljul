import { useState } from "react";
import { Plus, X } from "lucide-react";

import { Pill } from "@/components/chore/ChoreBadges";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsPanels } from "@/components/ui/tabs";
import { UserAvatar } from "@/components/ui/user-avatar";
import { DeletedExpenses } from "@/components/expense/DeletedExpenses";
import { ExpenseDetailSheet } from "@/components/expense/ExpenseDetailSheet";
import { ExpenseFormSheet } from "@/components/expense/ExpenseFormSheet";

import type { ListExpensesQuery } from "@/features/expense/expense.api";
import { useExpenses, useMyExpenses } from "@/features/expense/useExpenses";
import { useAuthStore } from "@/features/auth/authStore";
import { isOwner } from "@/lib/roles";
import type { ExpenseDetail } from "@/lib/types";
import { rupees } from "@/lib/money";
import { editedLabel } from "@/lib/time";
import { useCurrentGroup } from "@/pages/groups/GroupLayout";

type Scope = "all" | "mine";

const TABS: Array<{ value: Scope; label: string }> = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
];

type View = "expenses" | "deleted";

const VIEWS: Array<{ value: View; label: string }> = [
  { value: "expenses", label: "Expenses" },
  { value: "deleted", label: "Deleted" },
];

const PAGE_SIZE = 8;

/** Picked dates are local days; send their local start/end so the whole `to` day is included. */
function dateRange(from: string, to: string): ListExpensesQuery {
  return {
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
  };
}

export default function GroupExpensesPage() {
  const group = useCurrentGroup();
  const me = useAuthStore((s) => s.user?.id ?? "");
  const [view, setView] = useState<View>("expenses");
  const [scope, setScope] = useState<Scope>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [viewingId, setViewingId] = useState<string | null>(null);
  // undefined = closed, null = adding, expense = editing
  const [editing, setEditing] = useState<ExpenseDetail | null | undefined>(undefined);

  return (
    <>
      <Tabs items={VIEWS} value={view} onValueChange={setView} className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <TabsList label="Expense sections" />
          {!group.isArchived && (
            <Button size="sm" className="ml-auto" onClick={() => setEditing(null)}>
              <Plus /> Add expense
            </Button>
          )}
        </div>

        <TabsContent value="expenses" className="surface space-y-3">
          <Tabs items={TABS} value={scope} onValueChange={setScope} className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <TabsList label="Which expenses" className="bg-background" />

              <div className="ml-auto flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor="expense-from" className="text-xs">From</Label>
                  <DatePicker
                    id="expense-from"
                    placeholder="From date"
                    className="w-40"
                    value={from}
                    max={to || undefined}
                    onChange={setFrom}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="expense-to" className="text-xs">To</Label>
                  <DatePicker
                    id="expense-to"
                    placeholder="To date"
                    className="w-40"
                    value={to}
                    min={from || undefined}
                    onChange={setTo}
                  />
                </div>
                {(from || to) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFrom("");
                      setTo("");
                    }}
                  >
                    <X /> Clear
                  </Button>
                )}
              </div>
            </div>

            <TabsPanels className="space-y-3">
              {/* key: a new scope or date range remounts the list, resetting it to page 1 */}
              <ExpenseList
                key={`${scope}|${from}|${to}`}
                groupId={group.id}
                scope={scope}
                range={dateRange(from, to)}
                filtered={!!(from || to)}
                onSelect={setViewingId}
              />
            </TabsPanels>
          </Tabs>
        </TabsContent>

        <TabsContent value="deleted" className="surface space-y-3">
          <DeletedExpenses groupId={group.id} />
        </TabsContent>
      </Tabs>

      <ExpenseDetailSheet
        groupId={group.id}
        expenseId={viewingId}
        canManage={(e) => !group.isArchived && (isOwner(group.role) || e.paidById === me || e.createdById === me)}
        onClose={() => setViewingId(null)}
        onEdit={(expense) => {
          setViewingId(null);
          setEditing(expense);
        }}
      />
      <ExpenseFormSheet
        groupId={group.id}
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
        expense={editing ?? undefined}
      />
    </>
  );
}

function ExpenseList({
  groupId,
  scope,
  range,
  filtered,
  onSelect,
}: {
  groupId: string;
  scope: Scope;
  range: ListExpensesQuery;
  filtered: boolean;
  onSelect: (expenseId: string) => void;
}) {
  const [page, setPage] = useState(1);
  // Safe: `scope` never changes for a mounted list (keyed by scope above)
  const useList = scope === "mine" ? useMyExpenses : useExpenses;
  const { data, isPending, isError, error, isPlaceholderData } = useList(groupId, {
    ...range,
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
      {data?.expenses.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {filtered
            ? "No expenses in this date range."
            : scope === "mine"
              ? "No expenses involve you yet."
              : "No expenses yet."}
        </p>
      )}

      <ul className="divide-y divide-border">
        {data?.expenses.map((expense) => (
          <li key={expense.id}>
            <button
              type="button"
              onClick={() => onSelect(expense.id)}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-background/70"
            >
              <UserAvatar user={expense.paidBy} />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <p className="truncate text-sm font-semibold">{expense.description}</p>
                  {expense.editedAt && (
                    <Pill title={editedLabel(expense.editedAt, expense.editedBy)}>Edited</Pill>
                  )}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  Paid by {expense.paidBy.name} ·{" "}
                  {new Date(expense.createdAt).toLocaleDateString()} · split{" "}
                  {expense.splits.length} way{expense.splits.length === 1 ? "" : "s"}
                </p>
              </div>
              <span className="shrink-0 font-mono text-sm font-semibold">{rupees(expense.amount)}</span>
            </button>
          </li>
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
