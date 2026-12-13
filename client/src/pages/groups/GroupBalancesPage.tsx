import { useState } from "react";

import { PersonPair } from "@/components/settlement/PersonPair";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import { UserAvatar } from "@/components/ui/user-avatar";
import { useAuthStore } from "@/features/auth/authStore";
import { useGroupBalances, useMyBalance } from "@/features/balance/useBalances";
import { rupees } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useCurrentGroup } from "@/pages/groups/GroupLayout";

/** Positive = owed money (green), negative = owes money (red). */
function balanceTone(net: string) {
  const n = Number(net);
  return n > 0 ? "text-success" : n < 0 ? "text-destructive" : "";
}

type Tab = "suggested" | "members";

const TABS: Array<{ value: Tab; label: string }> = [
  { value: "suggested", label: "Who owes whom" },
  { value: "members", label: "All members" },
];

export default function GroupBalancesPage() {
  const group = useCurrentGroup();
  const [tab, setTab] = useState<Tab>("suggested");
  const [member, setMember] = useState("all");
  const myUserId = useAuthStore((s) => s.user?.id ?? "");
  const mine = useMyBalance(group.id);
  const all = useGroupBalances(group.id);

  const net = mine.data ? Number(mine.data.netBalance) : 0;
  const pictures = new Map(all.data?.balances.map((b) => [b.userId, b.profileUrl]));
  const debts = (all.data?.suggestedSettlements ?? []).filter(
    (s) => member === "all" || s.fromUserId === member || s.toUserId === member,
  );
  const memberName = member === myUserId ? "You are" : `${all.data?.balances.find((b) => b.userId === member)?.name ?? "This member"} is`;

  return (
    <>
      <section className="surface surface-glow space-y-2">
        <h2 className="text-lg font-semibold">Your balance</h2>
        {mine.isPending && <Skeleton className="h-10 w-40" />}
        {mine.isError && <p className="text-sm text-destructive">{mine.error.message}</p>}
        {mine.data && (
          <>
            <p className={cn("font-mono text-3xl font-bold", balanceTone(mine.data.netBalance))}>
              {rupees(mine.data.netBalance)}
            </p>
            <p className="text-sm text-muted-foreground">
              {net > 0 ? "You are owed money." : net < 0 ? "You owe money." : "You are settled up."}{" "}
              Paid {rupees(mine.data.totalPaid)} · your share {rupees(mine.data.totalShares)}
            </p>
          </>
        )}
      </section>

      <Tabs items={TABS} value={tab} onValueChange={setTab} className="space-y-3">
        <TabsList label="Balance sections" />

        <TabsContent value="suggested" className="surface space-y-3">
          {all.isPending && <Skeleton className="h-12 w-full" />}
          {all.isError && <p className="text-sm text-destructive">{all.error.message}</p>}
          {all.data && (
            <div className="flex items-center justify-end gap-3">
              <Label htmlFor="debt-member" className="whitespace-nowrap">Member</Label>
              <Select value={member} onValueChange={setMember}>
                <SelectTrigger id="debt-member" className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Everyone</SelectItem>
                  {all.data.balances.map((b) => (
                    <SelectItem key={b.userId} value={b.userId}>
                      {b.userId === myUserId ? `${b.name} (you)` : b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {all.data && debts.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {member === "all" ? "Everyone is settled up." : `${memberName} settled up with everyone.`}
            </p>
          )}
          <ul className="divide-y divide-border">
            {debts.map((s) => (
              <li key={`${s.fromUserId}-${s.toUserId}`} className="flex items-center gap-2 rounded-2xl px-3 py-3 text-sm hover:bg-background/60">
                <PersonPair
                  from={{ id: s.fromUserId, name: s.fromName, profileUrl: pictures.get(s.fromUserId) ?? null }}
                  to={{ id: s.toUserId, name: s.toName, profileUrl: pictures.get(s.toUserId) ?? null }}
                  you={(p) => (p.id === myUserId ? "You" : p.name)}
                />
                {/* fixed width + tabular figures so amounts line up too */}
                <span className="w-32 shrink-0 text-right font-mono tabular-nums">{rupees(s.amount)}</span>
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="members" className="surface space-y-3">
          {all.isPending && <Skeleton className="h-24 w-full" />}
          <ul className="divide-y divide-border">
            {all.data?.balances.map((b) => (
              <li key={b.userId} className="flex items-center gap-3 rounded-2xl px-3 py-3 hover:bg-background/60">
                <UserAvatar user={b} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {b.name}
                    {b.userId === myUserId && <span className="text-muted-foreground"> (you)</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    Paid {rupees(b.totalPaid)} · share {rupees(b.totalShares)}
                  </p>
                </div>
                <span className={cn("shrink-0 font-mono text-sm font-medium", balanceTone(b.netBalance))}>
                  {rupees(b.netBalance)}
                </span>
              </li>
            ))}
          </ul>
        </TabsContent>
      </Tabs>
    </>
  );
}
