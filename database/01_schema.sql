-- Run once in an empty nextchair database. No existing objects are deleted.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 full_name text NOT NULL CHECK (btrim(full_name) <> ''),
 email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND position('@' in email)>1),
 password_hash text, -- NULL means sign-in disabled, including all seed identities
 role text NOT NULL DEFAULT 'CUSTOMER' CHECK (role IN ('CUSTOMER','PROFESSIONAL','OWNER','ADMIN')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE salons (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 name text NOT NULL CHECK (btrim(name)<>''),
 location text NOT NULL CHECK (btrim(location)<>''),
 slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE professionals (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id integer NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
 salon_id integer NOT NULL REFERENCES salons(id) ON DELETE RESTRICT,
 specialty text NOT NULL CHECK (specialty IN ('BARBER','BRAIDER','BOTH')),
 availability text NOT NULL DEFAULT 'CLOSED' CHECK (availability IN ('OPEN','PAUSED','CLOSED')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE services (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name text NOT NULL UNIQUE CHECK (btrim(name)<>''),
 description text
);
CREATE TABLE professional_services (
 professional_id integer REFERENCES professionals(id) ON DELETE RESTRICT,
 service_id integer REFERENCES services(id) ON DELETE RESTRICT,
 duration_min integer NOT NULL CHECK (duration_min BETWEEN 5 AND 720),
 price_rwf integer NOT NULL CHECK (price_rwf >= 0),
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY (professional_id, service_id)
);
CREATE TABLE visits (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 professional_id integer NOT NULL,
 service_id integer NOT NULL,
 customer_id integer REFERENCES users(id) ON DELETE RESTRICT,
 guest_name text,
 kind text NOT NULL CHECK (kind IN ('REMOTE','WALK_IN','APPOINTMENT')),
 status text NOT NULL DEFAULT 'WAITING' CHECK (status IN
   ('WAITING','CONFIRMED','ARRIVED','IN_SERVICE','DONE','CANCELLED','NO_SHOW')),
 price_rwf integer NOT NULL CHECK (price_rwf >= 0),
 duration_min integer NOT NULL CHECK (duration_min BETWEEN 5 AND 720),
 delay_min integer NOT NULL DEFAULT 0 CHECK (delay_min BETWEEN 0 AND 720),
 scheduled_start timestamptz,
 scheduled_end timestamptz,
 confirm_by timestamptz,
 arrived_at timestamptz,
 started_at timestamptz,
 finished_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY (professional_id,service_id)
   REFERENCES professional_services(professional_id,service_id) ON DELETE RESTRICT,
 CONSTRAINT visit_customer CHECK (
   (customer_id IS NOT NULL AND guest_name IS NULL) OR
   (kind='WALK_IN' AND customer_id IS NULL AND guest_name IS NOT NULL AND btrim(guest_name)<>'')),
 CONSTRAINT schedule_valid CHECK (
   (kind='APPOINTMENT' AND scheduled_start IS NOT NULL AND scheduled_end IS NOT NULL
    AND scheduled_end - scheduled_start = duration_min * interval '1 minute') OR
   (kind<>'APPOINTMENT' AND scheduled_start IS NULL AND scheduled_end IS NULL)),
 CONSTRAINT visit_times CHECK (
   (status IN ('IN_SERVICE','DONE')) = (started_at IS NOT NULL)
   AND (status='DONE') = (finished_at IS NOT NULL)
   AND (status NOT IN ('ARRIVED','IN_SERVICE','DONE') OR arrived_at IS NOT NULL)
   AND (started_at IS NULL OR started_at >= arrived_at)
   AND (finished_at IS NULL OR finished_at >= started_at)),
 CONSTRAINT no_overlap EXCLUDE USING gist (
   professional_id WITH =, tstzrange(scheduled_start,scheduled_end,'[)') WITH &&
 ) WHERE (kind='APPOINTMENT' AND status IN ('WAITING','CONFIRMED','ARRIVED','IN_SERVICE'))
);
CREATE UNIQUE INDEX one_chair ON visits(professional_id) WHERE status='IN_SERVICE';
CREATE UNIQUE INDEX one_active_queue ON visits(customer_id)
 WHERE kind<>'APPOINTMENT' AND status IN ('WAITING','CONFIRMED','ARRIVED','IN_SERVICE');
CREATE INDEX by_customer ON visits(customer_id,created_at DESC);
CREATE INDEX by_salon ON professionals(salon_id);
CREATE INDEX by_owner ON salons(owner_id);
CREATE INDEX queue_lookup ON visits(professional_id,kind,status,id);

CREATE FUNCTION touch_updated() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END;
$$;
CREATE TRIGGER visit_update BEFORE UPDATE ON visits FOR EACH ROW EXECUTE FUNCTION touch_updated();
CREATE TRIGGER professional_update BEFORE UPDATE ON professionals FOR EACH ROW EXECUTE FUNCTION touch_updated();

-- Active same-day line. A visit ID is a stable ticket, not a position.
-- Future appointments are separate reserved windows. Do not use this view as a promised ETA.
CREATE VIEW queue_board AS
 SELECT professional_id, id AS ticket, status,
   row_number() OVER (PARTITION BY professional_id ORDER BY (status='IN_SERVICE') DESC,id) - 1 AS people_ahead,
   duration_min, delay_min, started_at, updated_at
 FROM visits
 WHERE status IN ('WAITING','CONFIRMED','ARRIVED','IN_SERVICE')
 AND (kind<>'APPOINTMENT' OR status='IN_SERVICE');
COMMIT;
