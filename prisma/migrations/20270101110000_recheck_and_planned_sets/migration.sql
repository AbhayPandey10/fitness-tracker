-- Only adds, so an older version of the app keeps working.

-- AlterTable
ALTER TABLE "workout_log" ADD COLUMN     "checkedEdit" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "exercise_log" ADD COLUMN     "plannedSets" INTEGER;
