-- Remembers what a line was last added for, so a double tap counts once
ALTER TABLE "shopping_item" ADD COLUMN "addedFor" TEXT,
ADD COLUMN "addedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
