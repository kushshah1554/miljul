import { useState } from "react";
import { Check, Trash2, X } from "lucide-react";

import { Pill } from "@/components/chore/ChoreBadges";
import { PersonPair as Pair, type Person } from "@/components/settlement/PersonPair";
import { Button } from "@/components/ui/button";
import { confirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import { useAuthStore } from "@/features/auth/authStore";
import { useGroupBalances } from "@/features/balance/useBalances";
import {
  useConfirmSettlement,
  useCreateSettlement,
  useDeleteSettlement,
  useRejectSettlement,
  useSettlements,
} from "@/features/settlement/useSettlements";
import { AMOUNT_RE, fromCents, rupees, toCents } from "@/lib/money";
import { isOwner } from "@/lib/roles";
import type { Settlement, SettlementStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCurrentGroup } from "@/pages/groups/GroupLayout";

/** One direct debt between two members; `availableCents` = owed minus payments awaiting confirmation (the server's cap). */
type Debt = { from: Person; to: Person; owedCents: number; pendingCents: number; availableCents: number };

const PAGE_SIZE = 8;

type Tab = "confirm" | "owe" | "owed" | "others" | "history" | "deleted";

const STATUS: Record<SettlementStatus, [string, "info" | "success" | "danger"]> = {
  PENDING: ["Awaiting confirmation", "info"],
  CONFIRMED: ["Confirmed", "success"],
  REJECTED: ["Rejected", "danger"],
};

export default function GroupSettlementsPage() {
  const group = useCurrentGroup();
  const me = useAuthStore((s) => s.user?.id ?? "");
  const [page, setPage] = useState(1);
  const [settling, setSettling] = useState<Debt | null>(null);
  const [tab, setTab] = useState<Tab | null>(null);
  const [statusFilter, setStatusFilter] = useState<SettlementStatus | undefined>(undefined);
  const [memberFilter, setMemberFilter] = useState<string | undefined>(undefined);

  const balances = useGroupBalances(group.id);
  // shortcut: assumes ≤100 pending payments per group (server max page size); paginate if that ever grows.
  const pending = useSettlements(group.id, { status: "PENDING", limit: 100 });
  const history = useSettlements(group.id, { page, limit: PAGE_SIZE, status: statusFilter, userId: memberFilter });
  const [deletedPage, setDeletedPage] = useState(1);
  const deleted = useSettlements(group.id, { page: deletedPage, limit: PAGE_SIZE, deleted: true });

  const confirmMut = useConfirmSettlement(group.id);
  const rejectMut = useRejectSettlement(group.id);
  const deleteMut = useDeleteSettlement(group.id);

  const canAct = !group.isArchived;
  const you = (p: Person) => (p.id === me ? "You" : p.name);

  const pictures = new Map(balances.data?.balances.map((b) => [b.userId, b.profileUrl]));
  const person = (id: string, name: string): Person => ({ id, name, profileUrl: pictures.get(id) ?? null });

  const pendingList = pending.data?.settlements ?? [];
  const debts: Debt[] = (balances.data?.suggestedSettlements ?? []).map((s) => {
    const owedCents = toCents(s.amount);
    const pendingCents = pendingList
      .filter((p) => p.fromUserId === s.fromUserId && p.toUserId === s.toUserId)
      .reduce((sum, p) => sum + toCents(p.amount), 0);
    return {
      from: person(s.fromUserId, s.fromName),
      to: person(s.toUserId, s.toName),
      owedCents,
      pendingCents,
      availableCents: Math.max(0, owedCents - pendingCents),
    };
  });

  const toConfirm = pendingList.filter((s) => s.toUserId === me);
  const loading = balances.isPending || pending.isPending;

  const remove = async (s: Settlement) => {
    const ok = await confirm({
      title: s.status === "PENDING" ? "Cancel this payment?" : "Delete this settlement?",
      description:
        s.status === "CONFIRMED"
          ? `${you(s.fromUser)} will owe ${s.toUser.id === me ? "you" : s.toUser.name} ${rupees(s.amount)} again.`
          : undefined,
      confirmText: "Delete",
      destructive: true,
    });
    if (ok) deleteMut.mutate(s.id);
  };

  const reject = async (s: Settlement) => {
    const ok = await confirm({
      title: "Reject this payment?",
      description: `Only reject it if you didn't receive ${rupees(s.amount)} from ${s.fromUser.name}.`,
      confirmText: "Reject",
      destructive: true,
    });
    if (ok) rejectMut.mutate(s.id);
  };

  const busy = confirmMut.isPending || rejectMut.isPending || deleteMut.isPending;

  const mine = debts.filter((d) => d.from.id === me);
  const theirs = debts.filter((d) => d.to.id === me);
  const others = debts.filter((d) => d.from.id !== me && d.to.id !== me);
  const count = (label: string, n: number) => (n > 0 ? `${label} (${n})` : label);
  const tabs: Array<{ value: Tab; label: string }> = [
    { value: "confirm", label: count("To confirm", toConfirm.length) },
    { value: "owe", label: count("You owe", mine.length) },
    { value: "owed", label: count("Owed to you", theirs.length) },
    { value: "others", label: "Others" },
    { value: "history", label: "History" },
    { value: "deleted", label: "Deleted" },
  ];
  // Until the user picks a tab, open on whatever needs their attention
  const activeTab = tab ?? (toConfirm.length > 0 ? "confirm" : "owe");

  return (
    <>
      {(balances.isError || pending.isError) && (
        <p className="surface text-sm text-destructive">{(balances.error ?? pending.error)?.message}</p>
      )}

      <Tabs items={tabs} value={activeTab} onValueChange={setTab} className="space-y-3">
        <TabsList label="Settlement sections" />

        <TabsContent value="confirm" className="surface space-y-3">
          {loading && <Skeleton className="h-12 w-full" />}
          {!loading && toConfirm.length === 0 && (
            <p className="text-sm text-muted-foreground">No payments waiting for you to confirm.</p>
          )}
          <ul className="divide-y divide-border">
            {toConfirm.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-2xl px-3 py-3 text-sm hover:bg-background/60">
                <Pair from={s.fromUser} to={s.toUser} you={you} />
                <AmountNote amount={s.amount} date={s.createdAt} note={s.note} />
                {canAct && (
                  <div className="flex gap-1">
                    <Button size="sm" disabled={busy} onClick={() => confirmMut.mutate(s.id)}>
                      <Check /> Confirm
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => reject(s)}>
                      <X /> Reject
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="owe" className="surface space-y-3">
          <DebtList
            empty="You don't owe anyone. 🎉"
            loading={loading}
            debts={mine}
            you={you}
            action={canAct ? "Settle up" : undefined}
            onAction={setSettling}
          />
        </TabsContent>

        <TabsContent value="owed" className="surface space-y-3">
          <DebtList
            empty="Nobody owes you."
            loading={loading}
            debts={theirs}
            you={you}
            action={canAct ? "Mark received" : undefined}
            onAction={setSettling}
          />
        </TabsContent>

        <TabsContent value="others" className="surface space-y-3">
          <DebtList empty="Nothing pending between others." loading={loading} debts={others} you={you} />
        </TabsContent>

        <TabsContent value="history" className="surface space-y-3">
          <div className="flex flex-wrap items-center justify-end gap-3">
            <Label htmlFor="settlement-member" className="whitespace-nowrap">Member</Label>
            <Select
              value={memberFilter ?? "all"}
              onValueChange={(v) => {
                setMemberFilter(v === "all" ? undefined : v);
                setPage(1); // a new filter may have fewer pages
              }}
            >
              <SelectTrigger id="settlement-member" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Everyone</SelectItem>
                {balances.data?.balances.map((b) => (
                  <SelectItem key={b.userId} value={b.userId}>
                    {b.userId === me ? `${b.name} (you)` : b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Label htmlFor="settlement-status" className="whitespace-nowrap">Status</Label>
            <Select
              value={statusFilter ?? "all"}
              onValueChange={(v) => {
                setStatusFilter(v === "all" ? undefined : (v as SettlementStatus));
                setPage(1); // a new filter may have fewer pages
              }}
            >
              <SelectTrigger id="settlement-status" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                {(Object.keys(STATUS) as SettlementStatus[]).map((st) => (
                  <SelectItem key={st} value={st}>
                    {STATUS[st][0]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {history.isPending && <Skeleton className="h-24 w-full" />}
          {history.isError && <p className="text-sm text-destructive">{history.error.message}</p>}
          {history.data?.settlements.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {memberFilter
                ? "No settlements match these filters."
                : statusFilter
                  ? `No ${STATUS[statusFilter][0].toLowerCase()} settlements.`
                  : "No settlements yet."}
            </p>
          )}
          <ul className="divide-y divide-border">
            {history.data?.settlements.map((s) => {
              const [label, tone] = STATUS[s.status];
              return (
                <li key={s.id} className={LOG_ROW}>
                  <Pair from={s.fromUser} to={s.toUser} you={you} className={PAIR_CELL} />
                  <Pill tone={tone} className={BADGE_CELL}>{label}</Pill>
                  <Amount value={s.amount} />
                  {canAct && (s.createdById === me || isOwner(group.role)) ? (
                    <Button size="icon" variant="ghost" aria-label="Delete settlement" disabled={busy} onClick={() => remove(s)}>
                      <Trash2 />
                    </Button>
                  ) : (
                    <span aria-hidden />
                  )}
                  <p className={META_CELL}>
                    {new Date(s.createdAt).toLocaleDateString()}
                    {s.note && ` · ${s.note}`}
                  </p>
                </li>
              );
            })}
          </ul>
          {history.data && history.data.meta.totalPages > 1 && (
            <Pagination
              page={history.data.meta.page}
              totalPages={history.data.meta.totalPages}
              total={history.data.meta.total}
              limit={history.data.meta.limit}
              onPageChange={setPage}
              disabled={history.isPlaceholderData}
            />
          )}
        </TabsContent>

        {/* Read-only audit trail: deleted settlements with the status they had when deleted */}
        <TabsContent value="deleted" className="surface space-y-3">
          <p className="text-sm text-muted-foreground">
            Deleted settlements no longer affect balances. Kept here so everyone can see what was removed.
          </p>
          {deleted.isPending && <Skeleton className="h-24 w-full" />}
          {deleted.isError && <p className="text-sm text-destructive">{deleted.error.message}</p>}
          {deleted.data?.settlements.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing has been deleted.</p>
          )}
          <ul className="divide-y divide-border">
            {deleted.data?.settlements.map((s) => {
              const [label, tone] = STATUS[s.status];
              return (
                <li key={s.id} className={LOG_ROW}>
                  <Pair from={s.fromUser} to={s.toUser} you={you} className={PAIR_CELL} />
                  <Pill tone={tone} className={BADGE_CELL}>Was {label.toLowerCase()}</Pill>
                  <Amount value={s.amount} className="text-muted-foreground line-through" />
                  {/* empty trash column keeps both tabs on the same grid */}
                  <span aria-hidden />
                  <div className={META_CELL}>
                    <p>
                      Deleted by {s.deletedBy ? (s.deletedBy.id === me ? "you" : s.deletedBy.name) : "unknown"}
                      {s.deletedAt && ` · ${new Date(s.deletedAt).toLocaleDateString()}`}
                    </p>
                    <p>
                      Recorded by {s.createdBy.id === me ? "you" : s.createdBy.name} ·{" "}
                      {new Date(s.createdAt).toLocaleDateString()}
                      {s.note && ` · ${s.note}`}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          {deleted.data && deleted.data.meta.totalPages > 1 && (
            <Pagination
              page={deleted.data.meta.page}
              totalPages={deleted.data.meta.totalPages}
              total={deleted.data.meta.total}
              limit={deleted.data.meta.limit}
              onPageChange={setDeletedPage}
              disabled={deleted.isPlaceholderData}
            />
          )}
        </TabsContent>
      </Tabs>

      <SettleSheet
        groupId={group.id}
        debt={settling}
        iAmReceiver={settling?.to.id === me}
        you={you}
        onClose={() => setSettling(null)}
      />
    </>
  );
}

/**
 * History / Deleted rows share one grid so every column lines up across rows and tabs:
 * mobile  → pair on its own line, then badge | amount | trash, then meta;
 * sm+     → pair | badge (fixed) | amount (fixed) | trash (fixed), then meta.
 */
const LOG_ROW =
  "grid grid-cols-[minmax(0,1fr)_auto_2.25rem] items-center gap-x-3 gap-y-1.5 rounded-2xl px-3 py-3 text-sm hover:bg-background/60 sm:grid-cols-[minmax(0,1fr)_12.5rem_8.5rem_2.25rem]";
const PAIR_CELL = "col-span-full sm:col-span-1";
// Fixed-width, centred badge on sm+ so different labels still form one column
const BADGE_CELL = "max-w-full justify-self-start sm:w-full sm:justify-center";
// Indented to start under the payer's name (avatar 2rem + gap 0.5rem)
const META_CELL = "col-span-full space-y-0.5 pl-10 text-xs break-words text-muted-foreground";

/** Right-aligned with tabular figures, so decimals line up row to row and रु stays next to the digits. */
function Amount({ value, className }: { value: string; className?: string }) {
  return (
    <span className={cn("block w-full text-right font-mono tabular-nums whitespace-nowrap", className)}>
      {rupees(value)}
    </span>
  );
}

function AmountNote({ amount, date, note }: { amount: string; date: string; note: string | null }) {
  return (
    <div className="shrink-0 text-right">
      <p className="font-mono">{rupees(amount)}</p>
      <p className="text-xs text-muted-foreground">
        {new Date(date).toLocaleDateString()}
        {note && ` · ${note}`}
      </p>
    </div>
  );
}

function DebtList({
  empty,
  loading,
  debts,
  you,
  action,
  onAction,
}: {
  empty: string;
  loading: boolean;
  debts: Debt[];
  you: (p: Person) => string;
  action?: string;
  onAction?: (d: Debt) => void;
}) {
  return (
    <>
      {loading && <Skeleton className="h-12 w-full" />}
      {!loading && debts.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      <ul className="divide-y divide-border">
        {debts.map((d) => (
          <li key={`${d.from.id}-${d.to.id}`} className="flex flex-wrap items-center gap-2 rounded-2xl px-3 py-3 text-sm hover:bg-background/60">
            <Pair from={d.from} to={d.to} you={you} />
            <div className="shrink-0 text-right">
              <p className="font-mono">{rupees(fromCents(d.owedCents))}</p>
              {d.pendingCents > 0 && (
                <p className="text-xs text-muted-foreground">{rupees(fromCents(d.pendingCents))} awaiting confirmation</p>
              )}
            </div>
            {action && (
              <Button size="sm" variant="outline" disabled={d.availableCents === 0} onClick={() => onAction?.(d)}>
                {action}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function SettleSheet({
  groupId,
  debt,
  iAmReceiver,
  you,
  onClose,
}: {
  groupId: string;
  debt: Debt | null;
  iAmReceiver: boolean;
  you: (p: Person) => string;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!debt} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{iAmReceiver ? "Mark payment received" : "Record a payment"}</SheetTitle>
          <SheetDescription>
            {debt && `${you(debt.from)} → ${you(debt.to)} · can settle up to ${rupees(fromCents(debt.availableCents))}. `}
            {iAmReceiver ? "It counts straight away." : `${debt?.to.name} will need to confirm it.`}
          </SheetDescription>
        </SheetHeader>
        {/* key: reset the form for each debt */}
        {debt && <SettleForm key={`${debt.from.id}-${debt.to.id}`} groupId={groupId} debt={debt} onDone={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

/** Returns an error message, or null when the amount is a valid partial/full settlement. */
function settleAmountError(amount: string, maxCents: number) {
  if (!AMOUNT_RE.test(amount.trim())) return "Enter an amount like 250 or 250.50.";
  const cents = toCents(amount.trim());
  if (cents <= 0) return "Amount must be more than 0.";
  if (cents > maxCents) return `Can't pay more than what's owed (${rupees(fromCents(maxCents))}).`;
  return null;
}

function SettleForm({ groupId, debt, onDone }: { groupId: string; debt: Debt; onDone: () => void }) {
  const create = useCreateSettlement(groupId);
  const [amount, setAmount] = useState(fromCents(debt.availableCents));
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const error = settleAmountError(amount, debt.availableCents);
  const remaining = error ? null : debt.availableCents - toCents(amount.trim());

  return (
    <form
      noValidate
      className="space-y-4 px-4 pb-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (error) return;
        create.mutate(
          {
            fromUserId: debt.from.id,
            toUserId: debt.to.id,
            amount: fromCents(toCents(amount.trim())),
            note: note.trim() || undefined,
          },
          { onSuccess: onDone },
        );
      }}
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="settle-amount">Amount</Label>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAmount(fromCents(debt.availableCents))}>
            Full amount
          </Button>
        </div>
        <Input
          id="settle-amount"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          aria-invalid={touched && !!error}
          onChange={(e) => {
            setAmount(e.target.value);
            setTouched(true);
          }}
        />
        {touched && error && <p className="text-sm text-destructive">{error}</p>}
        {remaining !== null && (
          <p className="text-sm text-muted-foreground">
            {remaining === 0 ? "This settles it fully." : `Still owed after this: ${rupees(fromCents(remaining))}`}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="settle-note">Note (optional)</Label>
        <Input
          id="settle-note"
          placeholder="Cash, UPI, bank transfer…"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <Button type="submit" className="w-full" disabled={(touched && !!error) || create.isPending}>
        {create.isPending ? "Saving…" : "Record payment"}
      </Button>
    </form>
  );
}
