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

## Conversational approval on isolated Preview

The Ernest Project passed the conversational private create test. Keep
**Allow read-only tools** selected for **Sail Far Better Preview** so its write
tools require a ChatGPT confirmation. The same Preview write credential now
covers create, update and archive for the configured vessel. It retains its
existing variable names, `SAIL_PROJECT_PREVIEW_CREATE_KEY_SHA256` in Vercel and
`SAIL_PREVIEW_CREATE_KEY` in the Preview Site. The read/proposal credential
cannot approve reviews. Production ignores the Preview write credential.

In the original **Create Sail Plugin** conversation, send this one update.

> Update the existing private Sail Far Better Preview plugin. Keep the current
> API origin, read/create/bypass secrets, and the working create tool. Add
> `commitSailFarBetterPreviewUpdate` and `commitSailFarBetterPreviewArchive` as
> write tools, with the same ChatGPT confirmation behavior as the create tool.
> On update or archive, first read the live trip to obtain its ID and revision,
> then prepare the matching proposal. Show the API's normalized `update.changes`
> before/after values, or the `archive` trip name and consequences. For a
> published trip, mention the public listing. An update with changes can
> require guest reconfirmation. Archive closes old invitation links and preserves
> roster and replies. Wait for confirmation inside chat.
>
> POST with no body to
> `/api/sail/v1/trip-reviews/{reviewId}/approve-preview-update` or
> `/api/sail/v1/trip-reviews/{reviewId}/approve-preview-archive` on the existing
> API origin. Use the exact review ID the user reviewed, the existing
> `SAIL_PREVIEW_CREATE_KEY` as Bearer auth, and the existing Vercel bypass header.
> Disable redirects on authenticated fetches. Report success only from the
> commit receipt. If the server says the trip changed, read it again and prepare
> a fresh review for approval. Resolve all links shown to the user, including
> saved `tripPath` values, against
> `https://preview.ernest.sailfarbetter.com`. Keep credential values and headers
> out of logs and links. Deploy the plugin and keep the real trip test for me.

In a Work conversation inside the Ernest Project, select the Preview plugin
and update **Conversational Create Test** to depart on January 9, 2027. Verify
the before and after values, approve the ChatGPT prompt and confirm the saved
trip. Then archive it in the same conversation and verify the trip drops out of
Crew & spaces and appears in Archived trips. Use the fixed Preview host to
restore it privately from the dashboard. Old invitation links stay closed.
Each approved review produces one receipt. Expired or stale reviews require
a new approval. No database migration or key rotation is needed for this phase.

## One-confirmation trip changes

The new preparation tool calls `POST /api/sail/v1/trip-plans` with the same
JSON proposal input as the Preview review tool. It reads and validates the
plan without creating a database record and returns a normalized draft,
update or archive summary and a signed `planToken`. The token expires after
30 minutes and is scoped to the owner, vessel, and environment. Use a new
request UUID for a new plan and retain the same token when retrying a save.

Use this single Plugin Creator update after the intended deployment is ready.

> Replace trip-change tools with one read-only preparation tool,
> `prepareSailFarBetterTripChange`, and one write tool,
> `commitSailFarBetterTripChange`. Prepare sends the trip proposal to
> `POST /api/sail/v1/trip-plans` with the existing read bearer key. It reads
> and validates only, so mark the tool read-only (`readOnlyHint: true` when
> supported). For an update or archive, read the live trip ID and revision
> first. Show the returned normalized draft or exact before/after fields in
> chat. Explain that archiving removes the trip from listings and closes
> old invitation links while preserving roster and replies. State the
> operation and trip name when asking the user to confirm.
>
> Mark commit as a write (`readOnlyHint: false`). With **Allow read-only tools**
> enabled, use native ChatGPT approval and send one
> `POST /api/sail/v1/trip-plans/commit` with JSON `{"planToken":"…"}` using the
> server-side write bearer key. Use the token for the exact plan displayed.
> Keep the token, credentials and headers out of chat, links and logs. Disable
> redirects on authenticated fetches. Report success only after the API
> returns a trip receipt and show the saved trip link. If a trip changed or
> the plan expired, prepare a fresh plan and ask for approval again. The
> ChatGPT confirmation may still be labeled “Allow once.” Keep that as the
> only tool permission prompt during normal trip changes.

In Preview the write key is the already-configured `SAIL_PREVIEW_CREATE_KEY`;
both requests still need the existing Vercel bypass header. Keep browser links
on `https://preview.ernest.sailfarbetter.com`. Test that preparation does not
prompt, declining commit leaves the draft unsaved, and approving one commit
saves one draft.

For Production, the owner applies migration 032 to the verified
`production / neondb` target and checks both fields in the verification query
above. Use a dedicated Production key pair. Put the digest in Vercel
`SAIL_PROJECT_WRITE_KEY_SHA256` scoped to Production and the raw key in the
existing private Production Site as `SAIL_WRITE_API_KEY`. Reuse the existing
Production read key for preparation. Point both tools and trip links to
`https://ernest.sailfarbetter.com`. Apply the Production code release after
schema verification, deploy the plugin once, and verify one confirmation
per operation with a disposable private trip.
