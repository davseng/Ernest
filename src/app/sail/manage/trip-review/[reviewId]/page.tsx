import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { sail } from "@/data/sail";
import { SailReviewError } from "@/data/sail-trip-review-store";
import { sailTripReviews } from "@/data/sail-trip-reviews";
import type { VoyageInput } from "@/domain/sail";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Review trip change",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const fields: [keyof VoyageInput, string][] = [
  ["title", "Trip name"], ["summary", "Description"], ["departurePort", "Departure"],
  ["arrivalPort", "Destination"], ["departureFrom", "Departure date or start"],
  ["departureTo", "End of departure window"], ["arrivalEstimate", "Estimated arrival"],
  ["timingNote", "Timing note"],
];
const labels = { create: "Create private trip", update: "Save trip update", archive: "Archive trip" };

export default async function ReviewTripPage({
  params, searchParams,
}: {
  params: Promise<{ reviewId: string }>;
  searchParams: Promise<{ failed?: string }>;
}) {
  const { reviewId } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(reviewId)) notFound();
  const path = `/sail/manage/trip-review/${reviewId}`;
  const session = await auth();
  const owner = session?.user?.id;
  if (!owner) {
    return (
      <main id="sail-main" className="sail-main sail-narrow">
        <h1>Sign in to review the trip change</h1>
        <form className="sail-form" action={async (formData) => {
          "use server";
          await signIn("nodemailer", { email: String(formData.get("email") ?? ""), redirectTo: path });
        }}>
          <label>Email <input name="email" type="email" autoComplete="email" required /></label>
          <button className="sail-button">Email me a sign-in link</button>
        </form>
      </main>
    );
  }
  const review = await sailTripReviews().get(owner, reviewId);
  if (!review) notFound();
  if (review.resultId) redirect(`/sail/manage/${review.resultId}`);
  const failed = (await searchParams).failed === "1";
  const changed = fields.filter(([key]) => !review.before || review.before[key] !== review.after?.[key]);
  const current = review.voyageId ? await sail().ownerVoyage(review.voyageId, owner) : null;
  const stale = Boolean(review.voyageId && (
    !current || current.assetId !== review.assetId || current.archivedAt || current.revision !== review.expectedRevision
  ));
  return (
    <main id="sail-main" className="sail-main sail-narrow">
      <p><Link href="/sail/manage">← Your trips</Link></p>
      <h1>{labels[review.operation]}</h1>
      {review.before && <p>{review.before.title}</p>}
      {review.operation === "archive" ? (
        <p>This removes the trip from active and public listings and closes existing invitation links.
          It preserves the roster and replies and sends no email.</p>
      ) : (
        <dl>
          {changed.map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              {review.before && <dd>Current · {review.before[key] || "Open"}</dd>}
              <dd>{review.before ? "Proposed · " : ""}{review.after?.[key] || "Open"}</dd>
            </div>
          ))}
        </dl>
      )}
      {review.initialAvailability && (
        <div>
          <p>Open crew spots · {review.initialAvailability.crewNeeded ?? "Unknown"}</p>
          <p>Open passenger spots · {review.initialAvailability.passengerPlaces ?? "Unknown"}</p>
          {review.initialAvailability.note && <p>{review.initialAvailability.note}</p>}
        </div>
      )}
      {review.operation === "update" && changed.length > 0 && (
        <p>{review.before?.published && "This will update the public trip. "}Guests who accepted the old plan will need to review it again.</p>
      )}
      {review.operation === "update" && changed.length === 0 && <p>No trip details would change.</p>}
      {review.expired || stale ? (
        <p className="sail-notice">This review expired or the trip changed. Ask Ernest for a fresh review.</p>
      ) : (
        <>
          {failed && <p className="sail-notice">The save failed. Try again or ask Ernest for a fresh review.</p>}
          <form action={async () => {
            "use server";
            const signedInOwner = (await auth())?.user?.id;
            if (!signedInOwner) redirect(path);
            let result: string;
            try {
              result = await sailTripReviews().approve(signedInOwner, reviewId);
            } catch (error) {
              if (!(error instanceof SailReviewError)) console.error("Sail trip review failed");
              redirect(`${path}?failed=1`);
            }
            redirect(`/sail/manage/${result}`);
          }}>
            <button className="sail-button">{labels[review.operation]}</button>
          </form>
        </>
      )}
    </main>
  );
}
