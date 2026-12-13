-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "editedById" TEXT;

-- CreateIndex
CREATE INDEX "expenses_editedById_idx" ON "expenses"("editedById");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

