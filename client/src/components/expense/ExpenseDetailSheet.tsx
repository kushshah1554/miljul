import { confirm } from "@/components/ui/confirm-dialog";
import { Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UserAvatar } from "@/components/ui/user-avatar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import { useDeleteExpense, useExpense } from "@/features/expense/useExpenses";
import { rupees } from "@/lib/money";
import { editedLabel, formatDateTime } from "@/lib/time";
import type { ExpenseChange, ExpenseDetail } from "@/lib/types";

/** Read-only view of one expense; in an active group its payer, its creator and group owners also get Edit / Delete. */
export function ExpenseDetailSheet({
  groupId,
  expenseId,
  canManage,
  onClose,
  onEdit,
}: {
  groupId: string;
  expenseId: string | null;
  /** Whether the caller may edit or delete this expense (group owner, its payer or its creator, active group). */
  canManage: (expense: ExpenseDetail) => boolean;
  onClose: () => void;
  onEdit: (expense: ExpenseDetail) => void;
}) {
  return (
    <Sheet open={!!expenseId} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto">
        {expenseId && (
          <ExpenseDetailBody
            groupId={groupId}
            expenseId={expenseId}
            canManage={canManage}
            onClose={onClose}
            onEdit={onEdit}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function ExpenseDetailBody({
  groupId,
  expenseId,
  canManage,
  onClose,
  onEdit,
}: {
  groupId: string;
  expenseId: string;
  /** Whether the caller may edit or delete this expense (group owner, its payer or its creator, active group). */
  canManage: (expense: ExpenseDetail) => boolean;
  onClose: () => void;
  onEdit: (expense: ExpenseDetail) => void;
}) {
  const { data: expense, isPending, isError, error } = useExpense(groupId, expenseId);
  const remove = useDeleteExpense(groupId);

  const handleDelete = async () => {
    if (
      expense &&
      (await confirm({
        title: `Delete "${expense.description}"?`,
        description: "This cannot be undone.",
        confirmText: "Delete",
        destructive: true,
      }))
    ) {
      remove.mutate(expense.id, { onSuccess: onClose });
    }
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle className="pr-8">{expense?.description ?? "Expense"}</SheetTitle>
        <SheetDescription className="flex items-center gap-2">
          {expense ? (
            <>
              <UserAvatar user={expense.paidBy} className="size-6" fallbackClassName="bg-card text-xs" />
              {`Paid by ${expense.paidBy.name} on ${new Date(expense.createdAt).toLocaleDateString()}`}
              {expense.createdBy && ` · Added by ${expense.createdBy.name}`}
            </>
          ) : (
            "Loading…"
          )}
        </SheetDescription>
      </SheetHeader>

      <div className="space-y-4 px-4">
        {isPending && <Skeleton className="h-24 w-full" />}
        {isError && <p className="text-sm text-destructive">{error.message}</p>}

        {expense && (
          <>
            <p className="font-mono text-3xl font-bold">{rupees(expense.amount)}</p>
            <div className="space-y-2">
              <h3 className="text-sm font-medium">
                Split between {expense.splits.length}{" "}
                {expense.splits.length === 1 ? "person" : "people"}
              </h3>
              <ul className="space-y-1 rounded-2xl bg-card p-1.5">
                {expense.splits.map((split) => (
                  <li key={split.id} className="flex items-center justify-between gap-3 rounded-xl bg-background px-3 py-2.5">
                    <span className="flex min-w-0 items-center gap-3">
                      <UserAvatar user={split.user} className="size-8" fallbackClassName="bg-card" />
                      <span className="truncate text-sm">{split.user.name}</span>
                    </span>
                    <span className="font-mono text-sm">{rupees(split.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
            {expense.editedAt && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Edit history</h3>
                <ul className="space-y-1 rounded-2xl bg-card p-1.5">
                  {expense.edits?.map((edit) => (
                    <li key={edit.id} className="flex gap-3 rounded-xl bg-background px-3 py-2.5">
                      <UserAvatar user={edit.editedBy} className="size-8" fallbackClassName="bg-card" />
                      <div className="min-w-0 text-sm">
                        <p>
                          <span className="font-medium">{edit.editedBy.name}</span>{" "}
                          <span className="text-muted-foreground">· {formatDateTime(edit.editedAt)}</span>
                        </p>
                        <ul className="text-muted-foreground">
                          {edit.changes.map((c) => (
                            <li key={c.field} className="break-words">{describeChange(c)}</li>
                          ))}
                        </ul>
                      </div>
                    </li>
                  ))}
                  {/* edits made before the history was kept */}
                  {expense.edits?.length === 0 && (
                    <li className="rounded-xl bg-background px-3 py-2.5 text-sm text-muted-foreground">
                      {editedLabel(expense.editedAt, expense.editedBy)}
                    </li>
                  )}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      {expense && canManage(expense) && (
        <SheetFooter>
          <Button variant="outline" onClick={() => onEdit(expense)}>
            <Pencil /> Edit
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={remove.isPending}>
            <Trash2 /> {remove.isPending ? "Deleting…" : "Delete"}
          </Button>
        </SheetFooter>
      )}
    </>
  );
}

/** "Amount रु 100.00 → रु 120.50" */
function describeChange(c: ExpenseChange) {
  switch (c.field) {
    case "description":
      return `Description "${c.from}" → "${c.to}"`;
    case "amount":
      return `Amount ${rupees(c.from ?? "0")} → ${rupees(c.to ?? "0")}`;
    case "payer":
      return `Paid by ${c.from} → ${c.to}`;
    case "splits":
      return "Split changed";
  }
}
