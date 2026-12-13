import { z } from "zod";
import { cuidPattern, groupIdParamSchema } from "../group/group.validation";
import { paginationQueryShape } from "../../utils/pagination";

const userIdSchema = z.string().trim().regex(cuidPattern, "User id must be a valid id");

export const settlementIdParamSchema = z.object({
  ...groupIdParamSchema.shape,
  settlementId: z.string().trim().regex(cuidPattern, "Settlement id must be a valid id"),
});

export const createSettlementSchema = z
  .strictObject({
    fromUserId: userIdSchema,
    toUserId: userIdSchema,
    amount: z
      .string()
      .trim()
      .regex(/^\d{1,10}(\.\d{1,2})?$/, "Amount must be a positive number with at most 2 decimal places")
      .refine((v) => parseFloat(v) > 0, { message: "Amount must be greater than zero" }),
    note: z.string().trim().max(200, "Note must be at most 200 characters").optional(),
  })
  .refine((d) => d.fromUserId !== d.toUserId, {
    message: "You can't settle with yourself",
    path: ["toUserId"],
  });

export const listSettlementsQuerySchema = z.object({
  ...paginationQueryShape,
  status: z.enum(["PENDING", "CONFIRMED", "REJECTED"]).optional(),
  // only settlements this member paid or received
  userId: userIdSchema.optional(),
  // "true" = only deleted settlements (read-only audit trail)
  deleted: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export type CreateSettlementInput = z.infer<typeof createSettlementSchema>;
export type ListSettlementsQuery = z.infer<typeof listSettlementsQuerySchema>;
