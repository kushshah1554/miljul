-- AlterTable
ALTER TABLE "chore_assignments" ADD COLUMN     "submittedById" TEXT;

-- AddForeignKey
ALTER TABLE "chore_assignments" ADD CONSTRAINT "chore_assignments_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Before this, only the assignee could submit, so past manual submissions were theirs.
UPDATE "chore_assignments" SET "submittedById" = "userId"
WHERE "submittedAt" IS NOT NULL AND "autoSubmitted" = false;
