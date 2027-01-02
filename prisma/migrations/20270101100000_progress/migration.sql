-- Only adds, so an older version of the app keeps working.

-- AlterTable
ALTER TABLE "workout_log" ADD COLUMN     "checkedBy" INTEGER,
ADD COLUMN     "skipReason" TEXT;

-- AlterTable
ALTER TABLE "set_log" ADD COLUMN     "confirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "doubt" TEXT,
ADD COLUMN     "guess" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "offer_answer" (
    "userId" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "declinedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "offer_answer_pkey" PRIMARY KEY ("userId","fromId","toId")
);

-- CreateTable
CREATE TABLE "progress_photo" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "view" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    "small" BYTEA NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "progress_photo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "offer_answer_fromId_idx" ON "offer_answer"("fromId");

-- CreateIndex
CREATE INDEX "offer_answer_toId_idx" ON "offer_answer"("toId");

-- CreateIndex
CREATE INDEX "progress_photo_userId_day_idx" ON "progress_photo"("userId", "day");

-- AddForeignKey
ALTER TABLE "offer_answer" ADD CONSTRAINT "offer_answer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_answer" ADD CONSTRAINT "offer_answer_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_answer" ADD CONSTRAINT "offer_answer_toId_fkey" FOREIGN KEY ("toId") REFERENCES "exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "progress_photo" ADD CONSTRAINT "progress_photo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
