-- Deleting an account removes a person's own exercises, foods, plans and logs together.
-- These links are checked when everything is gone, not halfway through.
ALTER TABLE "planned_exercise" ALTER CONSTRAINT "planned_exercise_exerciseId_fkey" DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "exercise_log" ALTER CONSTRAINT "exercise_log_exerciseId_fkey" DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE "meal_ingredient" ALTER CONSTRAINT "meal_ingredient_foodId_fkey" DEFERRABLE INITIALLY DEFERRED;
