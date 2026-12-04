import "server-only";
import postgres from "postgres";
import { createSailTripReviewStore } from "./sail-trip-review-store";

let sql: ReturnType<typeof postgres> | undefined;
export function sailTripReviews() {
  if (!process.env.DATABASE_URL) throw Error("Database is not configured.");
  return createSailTripReviewStore(
    (sql ??= postgres(process.env.DATABASE_URL, { max: 5 })),
  );
}
