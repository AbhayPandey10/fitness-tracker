-- Meals that need hours of soaking or chilling first are never offered as quick
ALTER TABLE "meal" ADD COLUMN "ahead" BOOLEAN NOT NULL DEFAULT false;
