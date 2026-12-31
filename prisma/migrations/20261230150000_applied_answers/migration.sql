-- AlterTable
ALTER TABLE "onboarding_draft" ADD COLUMN     "applied" JSONB;
-- People who already have a plan made it from the answers saved here.
UPDATE "onboarding_draft" SET "applied" = "answers" WHERE EXISTS (SELECT 1 FROM "plan" WHERE "plan"."userId" = "onboarding_draft"."userId");
