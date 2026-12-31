-- DropForeignKey
ALTER TABLE "planned_exercise" DROP CONSTRAINT "planned_exercise_exerciseId_fkey";

-- AlterTable
ALTER TABLE "planned_workout" ADD COLUMN "key" TEXT;
UPDATE "planned_workout" SET "key" = "id";
ALTER TABLE "planned_workout" ALTER COLUMN "key" SET NOT NULL;

-- CreateTable
CREATE TABLE "workout_log" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "plannedKey" TEXT,
    "title" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "startedAt" TIMESTAMPTZ NOT NULL,
    "finishedAt" TIMESTAMPTZ,
    "editedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "workout_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercise_log" (
    "id" TEXT NOT NULL,
    "workoutId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "loadType" TEXT NOT NULL,
    "timed" BOOLEAN NOT NULL,
    "perSide" BOOLEAN NOT NULL,
    "targetSets" INTEGER NOT NULL,
    "low" INTEGER NOT NULL,
    "high" INTEGER NOT NULL,
    "restSec" INTEGER NOT NULL,
    "inReserve" INTEGER NOT NULL,

    CONSTRAINT "exercise_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "set_log" (
    "id" TEXT NOT NULL,
    "exerciseLogId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "loadKg" DOUBLE PRECISION,
    "inReserve" INTEGER,
    "doneAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "set_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workout_log_userId_day_idx" ON "workout_log"("userId", "day");

-- CreateIndex
CREATE INDEX "exercise_log_exerciseId_idx" ON "exercise_log"("exerciseId");

-- CreateIndex
CREATE UNIQUE INDEX "exercise_log_workoutId_position_key" ON "exercise_log"("workoutId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "set_log_exerciseLogId_position_key" ON "set_log"("exerciseLogId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "planned_workout_versionId_key_key" ON "planned_workout"("versionId", "key");

-- AddForeignKey
ALTER TABLE "planned_exercise" ADD CONSTRAINT "planned_exercise_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "exercise"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workout_log" ADD CONSTRAINT "workout_log_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_log" ADD CONSTRAINT "exercise_log_workoutId_fkey" FOREIGN KEY ("workoutId") REFERENCES "workout_log"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_log" ADD CONSTRAINT "exercise_log_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "exercise"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "set_log" ADD CONSTRAINT "set_log_exerciseLogId_fkey" FOREIGN KEY ("exerciseLogId") REFERENCES "exercise_log"("id") ON DELETE CASCADE ON UPDATE CASCADE;

