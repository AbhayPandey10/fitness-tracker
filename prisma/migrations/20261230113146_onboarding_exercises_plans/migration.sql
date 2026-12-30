-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE');

-- AlterTable
ALTER TABLE "profile" ADD COLUMN     "activity" TEXT,
ADD COLUMN     "bornOn" DATE,
ADD COLUMN     "experience" TEXT,
ADD COLUMN     "heightCm" DOUBLE PRECISION,
ADD COLUMN     "onboardedAt" TIMESTAMPTZ,
ADD COLUMN     "physique" TEXT,
ADD COLUMN     "sex" "Sex";

-- CreateTable
CREATE TABLE "onboarding_draft" (
    "userId" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "onboarding_draft_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "goal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "priorityGroups" TEXT[],
    "targetWeightKg" DOUBLE PRECISION,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_setup" (
    "userId" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "days" INTEGER[],
    "gymDays" INTEGER[],
    "minutes" INTEGER NOT NULL,
    "limitations" TEXT[],
    "avoidExerciseIds" TEXT[],
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "training_setup_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "user_equipment" (
    "userId" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "kg" DOUBLE PRECISION[],

    CONSTRAINT "user_equipment_pkey" PRIMARY KEY ("userId","location","item")
);

-- CreateTable
CREATE TABLE "diet_profile" (
    "userId" TEXT NOT NULL,
    "dietType" TEXT NOT NULL,
    "eggs" BOOLEAN NOT NULL,
    "dairy" BOOLEAN NOT NULL,
    "allergies" TEXT[],
    "dislikes" TEXT[],
    "cuisines" TEXT[],
    "mealsPerDay" INTEGER NOT NULL,
    "cookingMinutes" INTEGER NOT NULL,
    "budget" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "diet_profile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "measurement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "weightKg" DOUBLE PRECISION,
    "waistCm" DOUBLE PRECISION,
    "bodyFatPct" DOUBLE PRECISION,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "measurement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercise" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT,
    "name" TEXT NOT NULL,
    "aliases" TEXT[],
    "primary" TEXT[],
    "secondary" TEXT[],
    "pattern" TEXT NOT NULL,
    "needs" TEXT[],
    "loadType" TEXT NOT NULL,
    "strength" INTEGER NOT NULL,
    "skill" INTEGER NOT NULL,
    "stability" INTEGER NOT NULL,
    "mobility" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "tier" TEXT NOT NULL,
    "timed" BOOLEAN NOT NULL,
    "perSide" BOOLEAN NOT NULL,
    "low" INTEGER NOT NULL,
    "high" INTEGER NOT NULL,
    "joints" TEXT[],
    "staple" INTEGER NOT NULL DEFAULT 1,
    "instructions" TEXT NOT NULL,
    "mistakes" TEXT[],
    "easierId" TEXT,
    "archivedAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "exercise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercise_media" (
    "id" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "src" TEXT NOT NULL,
    "frames" INTEGER NOT NULL DEFAULT 1,
    "credit" TEXT NOT NULL,
    "licence" TEXT NOT NULL,

    CONSTRAINT "exercise_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_version" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "engineVersion" INTEGER NOT NULL,
    "startsOn" DATE NOT NULL,
    "weeks" INTEGER NOT NULL,
    "summary" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_phase" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "aim" TEXT NOT NULL,
    "firstWeek" INTEGER NOT NULL,
    "lastWeek" INTEGER NOT NULL,

    CONSTRAINT "plan_phase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planned_workout" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "week" INTEGER NOT NULL,
    "recovery" BOOLEAN NOT NULL,
    "title" TEXT NOT NULL,
    "groups" TEXT[],
    "location" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,

    CONSTRAINT "planned_workout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planned_exercise" (
    "id" TEXT NOT NULL,
    "workoutId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "sets" INTEGER NOT NULL,
    "low" INTEGER NOT NULL,
    "high" INTEGER NOT NULL,
    "restSec" INTEGER NOT NULL,
    "inReserve" INTEGER NOT NULL,

    CONSTRAINT "planned_exercise_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "goal_userId_createdAt_idx" ON "goal"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_userId_day_key" ON "measurement"("userId", "day");

-- CreateIndex
CREATE INDEX "exercise_ownerId_idx" ON "exercise"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "exercise_media_exerciseId_src_key" ON "exercise_media"("exerciseId", "src");

-- CreateIndex
CREATE UNIQUE INDEX "plan_userId_key" ON "plan"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "plan_version_planId_number_key" ON "plan_version"("planId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "plan_phase_versionId_position_key" ON "plan_phase"("versionId", "position");

-- CreateIndex
CREATE INDEX "planned_workout_versionId_day_idx" ON "planned_workout"("versionId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "planned_exercise_workoutId_position_key" ON "planned_exercise"("workoutId", "position");

-- AddForeignKey
ALTER TABLE "onboarding_draft" ADD CONSTRAINT "onboarding_draft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goal" ADD CONSTRAINT "goal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_setup" ADD CONSTRAINT "training_setup_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_equipment" ADD CONSTRAINT "user_equipment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diet_profile" ADD CONSTRAINT "diet_profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement" ADD CONSTRAINT "measurement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_easierId_fkey" FOREIGN KEY ("easierId") REFERENCES "exercise"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_media" ADD CONSTRAINT "exercise_media_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan" ADD CONSTRAINT "plan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_version" ADD CONSTRAINT "plan_version_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_phase" ADD CONSTRAINT "plan_phase_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "plan_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_workout" ADD CONSTRAINT "planned_workout_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "plan_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_exercise" ADD CONSTRAINT "planned_exercise_workoutId_fkey" FOREIGN KEY ("workoutId") REFERENCES "planned_workout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_exercise" ADD CONSTRAINT "planned_exercise_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
