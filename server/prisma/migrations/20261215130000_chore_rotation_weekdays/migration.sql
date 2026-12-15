-- AlterTable
ALTER TABLE "chores" ADD COLUMN     "rotationWeekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

