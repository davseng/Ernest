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

Trip and crew edits, archiving and invitation delivery are follow-on milestones.
