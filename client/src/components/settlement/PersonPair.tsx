import { ArrowRight } from "lucide-react";

import { UserAvatar } from "@/components/ui/user-avatar";
import { cn } from "@/lib/utils";

export type Person = { id: string; name: string; profileUrl: string | null };

/** Payer and receiver get equal fixed-share columns, so the arrow sits at the same spot on every row. */
export function PersonPair({
  from,
  to,
  you,
  className,
}: {
  from: Person;
  to: Person;
  you: (p: Person) => string;
  className?: string;
}) {
  return (
    <div className={cn("grid min-w-0 flex-1 grid-cols-[2rem_minmax(0,1fr)_1rem_2rem_minmax(0,1fr)] items-center gap-2", className)}>
      <UserAvatar user={from} className="size-8" />
      <span className="truncate font-medium" title={you(from)}>{you(from)}</span>
      <ArrowRight className="size-4 text-muted-foreground" />
      <UserAvatar user={to} className="size-8" />
      <span className="truncate font-medium" title={you(to)}>{you(to)}</span>
    </div>
  );
}
