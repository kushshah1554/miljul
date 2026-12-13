-- Set when an expense is edited; null = never edited.
ALTER TABLE "expenses" ADD COLUMN "editedAt" TIMESTAMP(3);
