import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { sailTripReviews } from "@/data/sail-trip-reviews";
import { sailStatusLabel } from "@/domain/sail";
import { sailOwnerContext } from "../context";
import { sail } from "@/data/sail";
import { sailTimeline } from "@/data/sail-timeline";
import { SailWorkspace } from "@/components/sail/workspace";
export const dynamic = "force-dynamic";
export default async function ManageSailVoyage({
  params,
}: {
  params: Promise<{ voyageId: string }>;
}) {
  const { session, assets, ready } = await sailOwnerContext();
  if (!ready) notFound();
  const { voyageId } = await params,
    v = await sail().ownerVoyage(voyageId, session.user.id);
  if (!v) notFound();
  if (v.archivedAt) {
    const roster = await sail().participants(v.id, session.user.id);
    return (
      <main id="sail-main" className="sail-main sail-narrow">
        <p><Link href="/sail/manage">← Your trips</Link></p>
        <h1>{v.title}</h1>
        <p>Archived trip</p>
        <p>{v.departurePort || "Departure open"} → {v.arrivalPort || "Destination open"}</p>
        <p>{v.summary}</p>
        <h2>Saved crew and passenger replies</h2>
        {roster.length ? <ul>{roster.map((person) => (
          <li key={person.id}>{person.fullName} · {person.role} · {sailStatusLabel(person.status)}</li>
        ))}</ul> : <p>No guests on the roster.</p>}
        <form action={async () => {
          "use server";
          const owner = (await auth())?.user?.id;
          if (!owner) redirect("/sail/sign-in");
          await sailTripReviews().restore(owner, voyageId);
          redirect(`/sail/manage/${voyageId}`);
        }}>
          <button className="sail-button">Restore as a private trip</button>
        </form>
      </main>
    );
  }
  const [people, enquiries] = await Promise.all([
    sail().participants(v.id, session.user.id),
    sail().enquiries(v.id, session.user.id),
  ]);
  let availabilityReady = false,
    availability = null;
  try {
    availabilityReady = await sailTimeline().available();
    if (availabilityReady)
      availability =
        (await sailTimeline().ownerAvailability(session.user.id)).find(
          (a) => a.voyageId === v.id,
        ) ?? null;
  } catch {}
  return (
    <main id="sail-main" className="sail-main sail-narrow">
      <p className="sail-kicker">
        <Link href="/sail/manage">← Your voyages</Link> · {v.assetName}
      </p>
      <div className="sail-section-heading">
        <h1>{v.title}</h1>
        {v.published ? (
          <Link href={`/sail/voyages/${v.id}`}>View public page ↗</Link>
        ) : null}
      </div>
      <SailWorkspace
        availabilityReady={availabilityReady}
        availability={availability}
        voyage={v}
        assets={assets.map((a) => ({ id: a.id, name: a.name }))}
        people={people.map((p) => ({ ...p, lastSentAt: null }))}
        enquiries={enquiries.map((e) => ({ ...e }))}
      />
    </main>
  );
}
