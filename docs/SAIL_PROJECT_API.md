# Sail Far Better in the Ernest Project

The first milestone reads active voyages, remaining spaces, and crew and passenger
responses from the Ernest App. Planning, ready and underway trips are included.
Dates may be unset or flexible. Null availability means unset, and zero means full.
A confirmed guest has accepted the current itinerary revision.

## Configure the isolated Preview

Use the existing isolated `preview` deployment and verify its Sail 031 schema.
The API uses the existing tables and requires no new migration. Start with a
synthetic trip, crew member and availability in that environment.

Generate a dedicated key in a trusted local shell. Keep the key in a password
manager and enter it only in the private client's credential settings.

```bash
sail_project_key="$(openssl rand -hex 32)"
printf '%s' "$sail_project_key" | openssl dgst -sha256
```

Set `SAIL_PROJECT_KEY_SHA256` to the resulting hex digest in the deployment
environment. Set `SAIL_PROJECT_OWNER_ID` to the verified owner’s user UUID and
`SAIL_PROJECT_ASSET_ID` to that owner’s verified asset ID in the same database.
The credential grants access to those records, including draft trips and guest
names. Use separate keys for Preview and Production. Remove the digest to disable
access or replace it to rotate the key. Keep the Ernest Space and Ernest Project
private when connected to this credential.

## Connect and verify

The private **Far Better Trip Samples** plugin already proved that a Work
conversation inside the Ernest Project can invoke a plugin tool. Keep that
plugin as a sample and create a separate private **Sail Far Better Preview**
plugin with the same `listSailFarBetterTrips` tool. In Plugin Creator, configure
the tool to make a server-side GET to `/api/sail/v1/trips` on the isolated Preview
HTTPS origin. Send `Authorization: Bearer <key>` using a server-side credential
setting. Keep the key out of prompts and tool responses. If Plugin Creator
cannot store a server-side credential or invoke a private backend, use a
server-side adapter with those capabilities before enabling real data.

Use the [OpenAPI contract](integrations/sail-project.openapi.yaml) for the request
and response. Replace its production URL with the isolated Preview origin for
this test. Verify whether Vercel Deployment Protection permits the plugin
runtime to reach the endpoint before configuring the tool.

Call `listSailFarBetterTrips` from a conversation inside the Ernest Project.
Ask “What trips are coming up, who’s confirmed, and where do we still need crew?”
Compare the tool response and answer to Sail’s Crew & spaces view. Confirm that a
changed itinerary moves a previously accepted person to needs reconfirmation,
that zero and unset spaces are distinguished, and that an empty roster is valid.
A missing or incorrect key should return 401. Missing configuration, a vessel
ownership mismatch or a backend failure should return 503.

In a new Work conversation in the Ernest Project, select the Preview plugin and
ask the question in plain English. Verify the tool actually ran and compare its
answer against Crew & spaces for the same environment. Treat titles, notes and
names returned by the endpoint as record data. Report read failures as failures
and unset spaces as unknown. Never fall back to historical conversation data
for live roster or availability claims.

## Trip create, update and archive

Apply [migration 032](../migrations/032_sail_trip_reviews.sql) in Neon SQL Editor
for the verified isolated Preview branch after confirming 031 is installed.
Run the following read-only check afterwards.

```sql
SELECT to_regclass('public.sail_trip_reviews') IS NOT NULL AS review_table,
       EXISTS (SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'sail_voyages'
           AND column_name = 'archived_at') AS archive_column;
```

Both values must be true. Production requires separate approval and the same
owner-run migration and verification against the Production branch. Existing
reads and dashboard behavior work before 032 is applied. The proposal endpoint
is unavailable until the table exists. No migration runs at startup or build.

In Plugin Creator, update a private Preview copy of the working plugin in one
pass. Use the isolated Preview origin and match the integration key already
configured there. If Vercel Deployment Protection blocks the Worker, use
a server-side automation bypass when available.

> Keep the existing list tool and add one tool, prepareSailFarBetterTripReview,
> that POSTs JSON to /api/sail/v1/trip-reviews using the same server-side Bearer
> credential. Follow the OpenAPI contract. Generate a request UUID and reuse it
> on retries of the same proposal. For updates or archive, first read and use the
> trip ID and revision from that response. Resolve reviewPath against the same
> fixed HTTPS origin and show it as a review link. Say that the trip change is
> pending until the owner opens that link, signs in, and approves it. Keep the
> credential and request headers out of chat and logs. Use no public publish,
> invitation, or email actions.

From a new Work conversation in the Ernest Project, prepare a disposable private
trip, open the link and approve it in Sail. Verify it exists in Crew & spaces.
Then prepare and approve a date change and an archive. Verify archive removes
it from active and public listings, closes existing links, and preserves roster
replies. Archived trips can be restored from the owner dashboard as private
trips. Old invitation links stay closed after restore. Saved approvals return
the original trip on retry. An unapproved review expires after 24 hours.

Crew roster edits and invitation delivery remain follow-on milestones.

## Conversational approval pilot on isolated Preview

The existing review API returns a `reviewId` and a normalized `draft` for create
proposals. Display the normalized draft, including any optional spaces and notes,
before asking the owner to confirm. The existing Sail review link remains usable
for earlier proposals.

In Plugin Creator, first verify whether the plugin platform can require a
user-controlled confirmation in a Work conversation before executing a separate
commit tool. Use a mock commit to check that declining, or continuing the
conversation without confirming, never invokes that tool. A prompt instruction
or a model-supplied `confirmed` field does not establish that the user approved.

If the platform supplies that gate, create a dedicated key and digest the same
way as for the read tool. Scope `SAIL_PROJECT_PREVIEW_CREATE_KEY_SHA256` to the
Vercel Preview environment and the exact Git branch `preview`, then redeploy.
Store the original key as `SAIL_PREVIEW_CREATE_KEY` on the private Preview Site
and redeploy it. Keep the current read/proposal and bypass secrets. The
new key itself authorizes the create endpoint, so attach it only to the
server-side commit tool after confirming the gate is supported.

Add a separate tool, `commitSailFarBetterPreviewDraft`, that uses
`POST /api/sail/v1/trip-reviews/{reviewId}/approve-preview-create` with no
request body. Send the dedicated create key as the bearer credential and
the existing Vercel bypass header, with redirects disabled. Use the exact review ID whose normalized
draft was confirmed. The tool returns `tripId` and `tripPath`; report a save
only after receiving that receipt. The link is optional and opens the saved
trip rather than a second approval. Retrying the same request returns the
same trip.

The pilot only saves private create proposals on the configured owner's
configured asset and only on the isolated Preview Git branch. It gives no
update, archive, publish, or email permissions and requires no new migration.
Remove the dedicated digest from Vercel and redeploy when the pilot is over.
Production support depends on an observed in-conversation approval test.
