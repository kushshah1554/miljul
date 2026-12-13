-- CreateTable
CREATE TABLE "expense_edits" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "editedById" TEXT NOT NULL,
    "editedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "changes" JSONB NOT NULL,

    CONSTRAINT "expense_edits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expense_edits_expenseId_editedAt_idx" ON "expense_edits"("expenseId", "editedAt");

-- CreateIndex
CREATE INDEX "expense_edits_editedById_idx" ON "expense_edits"("editedById");

-- AddForeignKey
ALTER TABLE "expense_edits" ADD CONSTRAINT "expense_edits_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_edits" ADD CONSTRAINT "expense_edits_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

