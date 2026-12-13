import { apiDelete, apiGetWithMeta, apiPost } from "@/lib/api";
import type { PaginationMeta, Settlement, SettlementStatus } from "@/lib/types";

// ─── Request / response shapes (matches API_DOCS.md) ─────────────────────────
export interface CreateSettlementBody {
  fromUserId: string;
  toUserId: string;
  amount: string;
  note?: string;
}

export interface ListSettlementsQuery {
  page?: number;
  limit?: number;
  status?: SettlementStatus;
  /** only settlements this member paid or received */
  userId?: string;
  /** true = only deleted settlements (read-only) */
  deleted?: boolean;
}

interface SettlementPayload {
  settlement: Settlement;
}

interface SettlementsPayload {
  settlements: Settlement[];
}

const settlementsUrl = (groupId: string) => `/api/groups/${groupId}/settlements`;

// ─── API functions ────────────────────────────────────────────────────────────

/** GET /api/groups/:groupId/settlements — newest first, paginated */
export function listSettlements(groupId: string, query: ListSettlementsQuery = {}) {
  return apiGetWithMeta<SettlementsPayload, PaginationMeta>(settlementsUrl(groupId), { params: query });
}

/** POST — payer records → PENDING; receiver records → CONFIRMED */
export function createSettlement(groupId: string, body: CreateSettlementBody) {
  return apiPost<SettlementPayload, CreateSettlementBody>(settlementsUrl(groupId), body);
}

/** POST .../:settlementId/confirm | reject — receiver only */
export function respondToSettlement(groupId: string, settlementId: string, action: "confirm" | "reject") {
  return apiPost<SettlementPayload>(`${settlementsUrl(groupId)}/${settlementId}/${action}`);
}

/** DELETE — recorder or owner, 204 */
export function deleteSettlement(groupId: string, settlementId: string) {
  return apiDelete(`${settlementsUrl(groupId)}/${settlementId}`);
}
