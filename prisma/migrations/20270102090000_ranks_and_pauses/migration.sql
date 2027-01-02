-- Only adds, so an older version of the app keeps working.

-- CreateTable
CREATE TABLE "training_pause" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "training_pause_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rank_state" (
    "userId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "stamp" TEXT NOT NULL,
    "rulesSince" DATE,
    "result" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "rank_state_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "training_pause_userId_startsOn_idx" ON "training_pause"("userId", "startsOn");

-- AddForeignKey
ALTER TABLE "training_pause" ADD CONSTRAINT "training_pause_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rank_state" ADD CONSTRAINT "rank_state_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
