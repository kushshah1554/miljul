import { useState } from "react";

import { ExpenseDetailView } from "@/components/expense/ExpenseDetailSheet";
import { Pagination } from "@/components/ui/pagination";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { UserAvatar } from "@/components/ui/user-avatar";
import { useDeletedExpenses } from "@/features/expense/useExpenses";
import { rupees } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import type { DeletedExpense } from "@/lib/types";

const PAGE_SIZE = 8;

/** Read-only history of deleted expenses: what was deleted, by whom and when. */
export function DeletedExpenses({ groupId }: { groupId: string }) {
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<DeletedExpense | null>(null);
  const { data, isPending, isError, error, isPlaceholderData } = useDeletedExpenses(groupId, page, PAGE_SIZE);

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
      {data?.deletedExpenses.length === 0 && (
        <p className="text-sm text-muted-foreground">No expenses have been deleted.</p>
      )}

      <ul className="divide-y divide-border">
        {data?.deletedExpenses.map((d) => (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => setViewing(d)}
              className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-background/70"
            >
              <UserAvatar user={d.deletedBy} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{d.snapshot.description}</p>
                <p className="truncate text-xs text-muted-foreground">
                  Deleted by {d.deletedBy.name} · {formatDateTime(d.deletedAt)}
                </p>
              </div>
              <span className="shrink-0 font-mono text-sm font-semibold text-muted-foreground line-through">
                {rupees(d.snapshot.amount)}
              </span>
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

      <Sheet open={!!viewing} onOpenChange={(open) => !open && setViewing(null)}>
        <SheetContent className="overflow-y-auto">
          {viewing && (
            <>
              <SheetHeader>
                <SheetTitle className="pr-8">{viewing.snapshot.description}</SheetTitle>
                <SheetDescription>
                  Deleted by {viewing.deletedBy.name} on {formatDateTime(viewing.deletedAt)}
                  <br />
                  {`Paid by ${viewing.snapshot.paidBy.name} on ${new Date(viewing.snapshot.createdAt).toLocaleDateString()}`}
                  {viewing.snapshot.createdBy && ` · Added by ${viewing.snapshot.createdBy.name}`}
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4 pb-4">
                <ExpenseDetailView expense={viewing.snapshot} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
