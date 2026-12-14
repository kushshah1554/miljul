-- CreateTable
CREATE TABLE "deleted_expenses" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "deletedById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deleted_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deleted_expenses_groupId_deletedAt_idx" ON "deleted_expenses"("groupId", "deletedAt");

-- CreateIndex
CREATE INDEX "deleted_expenses_deletedById_idx" ON "deleted_expenses"("deletedById");

-- AddForeignKey
ALTER TABLE "deleted_expenses" ADD CONSTRAINT "deleted_expenses_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deleted_expenses" ADD CONSTRAINT "deleted_expenses_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

