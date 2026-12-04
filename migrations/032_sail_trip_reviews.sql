-- Apply in the verified target using the SQL Editor.
BEGIN;
ALTER TABLE sail_voyages ADD COLUMN archived_at timestamptz;
ALTER TABLE sail_voyages ADD CONSTRAINT sail_archived_private
  CHECK (archived_at IS NULL OR NOT published);

CREATE TABLE sail_trip_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  request_hash text NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id),
  asset_id text NOT NULL REFERENCES assets(id),
  operation text NOT NULL CHECK (operation IN ('create', 'update', 'archive')),
  voyage_id uuid REFERENCES sail_voyages(id),
  expected_revision integer,
  before_plan jsonb,
  after_plan jsonb,
  initial_availability jsonb,
  result_id uuid REFERENCES sail_voyages(id),
  approved_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  UNIQUE (owner_id, asset_id, request_id),
  CHECK ((operation = 'create') = (voyage_id IS NULL)),
  CHECK ((voyage_id IS NULL) = (expected_revision IS NULL)),
  CHECK ((operation = 'archive') = (after_plan IS NULL)),
  CHECK ((operation = 'create') = (initial_availability IS NOT NULL)),
  CHECK ((result_id IS NULL) = (approved_at IS NULL))
);
COMMIT;
