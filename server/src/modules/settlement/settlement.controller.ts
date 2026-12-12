import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import { ok } from "../../utils/envelope";
import { pageMeta } from "../../utils/pagination";
import { requireFound } from "../../utils/helpers";
import { parseBody } from "../auth/auth.validation";
import { groupIdParamSchema } from "../group/group.validation";
import {
  createSettlementSchema,
  listSettlementsQuerySchema,
  settlementIdParamSchema,
} from "./settlement.validation";
import * as settlementService from "./settlement.service";

export const create = asyncHandler(async (req: Request, res: Response) => {
  const authUser = requireFound(req.user, "Authentication required", 401);
  const { groupId } = parseBody(groupIdParamSchema, req.params);
  const input = parseBody(createSettlementSchema, req.body);

  const settlement = await settlementService.createSettlement(authUser.id, groupId, input);

  res.status(201).json(ok({ settlement }));
});

export const list = asyncHandler(async (req: Request, res: Response) => {
  const authUser = requireFound(req.user, "Authentication required", 401);
  const { groupId } = parseBody(groupIdParamSchema, req.params);
  const query = parseBody(listSettlementsQuerySchema, req.query);

  const result = await settlementService.listSettlements(authUser.id, groupId, query);

  res.json(ok({ settlements: result.settlements }, pageMeta(result.total, result.page, result.limit)));
});

export const confirm = asyncHandler(async (req: Request, res: Response) => {
  const authUser = requireFound(req.user, "Authentication required", 401);
  const { groupId, settlementId } = parseBody(settlementIdParamSchema, req.params);

  const settlement = await settlementService.confirmSettlement(authUser.id, groupId, settlementId);

  res.json(ok({ settlement }));
});

export const reject = asyncHandler(async (req: Request, res: Response) => {
  const authUser = requireFound(req.user, "Authentication required", 401);
  const { groupId, settlementId } = parseBody(settlementIdParamSchema, req.params);

  const settlement = await settlementService.rejectSettlement(authUser.id, groupId, settlementId);

  res.json(ok({ settlement }));
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const authUser = requireFound(req.user, "Authentication required", 401);
  const { groupId, settlementId } = parseBody(settlementIdParamSchema, req.params);

  await settlementService.deleteSettlement(authUser.id, groupId, settlementId);

  res.status(204).send();
});
