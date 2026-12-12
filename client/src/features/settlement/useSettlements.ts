import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  createSettlement,
  deleteSettlement,
  listSettlements,
  respondToSettlement,
  type CreateSettlementBody,
  type ListSettlementsQuery,
} from "@/features/settlement/settlement.api";
import { balanceKeys } from "@/features/balance/useBalances";
import { groupKeys } from "@/features/group/useGroups";

// ─── Query keys ───────────────────────────────────────────────────────────────
export const settlementKeys = {
  all: (groupId: string) => [...groupKeys.detail(groupId), "settlements"] as const,
  list: (groupId: string, query: ListSettlementsQuery) => [...settlementKeys.all(groupId), "list", query] as const,
};

/** A settlement change moves balances too, so refetch both subtrees. */
function useSettlementMutation<T>(groupId: string, fn: (arg: T) => Promise<unknown>, success: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settlementKeys.all(groupId) });
      queryClient.invalidateQueries({ queryKey: balanceKeys.all(groupId) });
      toast.success(success);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });
}

// ─── Queries ──────────────────────────────────────────────────────────────────
export function useSettlements(groupId: string, query: ListSettlementsQuery = {}) {
  return useQuery({
    queryKey: settlementKeys.list(groupId, query),
    queryFn: () => listSettlements(groupId, query),
    select: ({ data, meta }) => ({ settlements: data.settlements, meta }),
    placeholderData: keepPreviousData,
  });
}

// ─── Mutations ────────────────────────────────────────────────────────────────
export function useCreateSettlement(groupId: string) {
  return useSettlementMutation(groupId, (body: CreateSettlementBody) => createSettlement(groupId, body), "Payment recorded");
}

export function useConfirmSettlement(groupId: string) {
  return useSettlementMutation(groupId, (id: string) => respondToSettlement(groupId, id, "confirm"), "Payment confirmed");
}

export function useRejectSettlement(groupId: string) {
  return useSettlementMutation(groupId, (id: string) => respondToSettlement(groupId, id, "reject"), "Payment rejected");
}

export function useDeleteSettlement(groupId: string) {
  return useSettlementMutation(groupId, (id: string) => deleteSettlement(groupId, id), "Settlement deleted");
}
