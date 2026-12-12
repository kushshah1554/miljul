import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth";
import * as settlementController from "./settlement.controller";

export const settlementRouter = Router();

// Mounted in app.ts at "/api/groups":
//   GET    /api/groups/:groupId/settlements
//   POST   /api/groups/:groupId/settlements
//   POST   /api/groups/:groupId/settlements/:settlementId/confirm
//   POST   /api/groups/:groupId/settlements/:settlementId/reject
//   DELETE /api/groups/:groupId/settlements/:settlementId

settlementRouter.get("/:groupId/settlements", requireAuth, settlementController.list);
settlementRouter.post("/:groupId/settlements", requireAuth, settlementController.create);
settlementRouter.post("/:groupId/settlements/:settlementId/confirm", requireAuth, settlementController.confirm);
settlementRouter.post("/:groupId/settlements/:settlementId/reject", requireAuth, settlementController.reject);
settlementRouter.delete("/:groupId/settlements/:settlementId", requireAuth, settlementController.remove);
