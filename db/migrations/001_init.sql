-- APP Barber by Zaverik · esquema inicial
-- Cada registro pertenece a una barbería (business_id) y Postgres aplica seguridad por fila
-- con la variable de sesión app.business_id. Fechas locales (date) + minutos desde medianoche.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------- barbería
CREATE TABLE businesses (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug               text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  name               text NOT NULL,
  tagline            text,
  address            text,
  colonia            text,
  city               text,
  maps_url           text,
  whatsapp           text,                       -- internacional sin signos: 5215512345678
  timezone           text NOT NULL DEFAULT 'America/Mexico_City',
  logo_media_id      uuid,
  cover_media_id     uuid,
  cover_url          text,                       -- foto de portada externa (demo con Unsplash)
  slot_step_min      integer NOT NULL DEFAULT 15 CHECK (slot_step_min IN (5,10,15,20,30)),
  min_lead_min       integer NOT NULL DEFAULT 10,
  horizon_days       integer NOT NULL DEFAULT 21,
  reminder_lead_hours integer NOT NULL DEFAULT 24,
  return_lead_days   integer NOT NULL DEFAULT 2,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE business_hours (
  business_id uuid NOT NULL REFERENCES businesses(id),
  weekday     smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  open_min    integer NOT NULL,
  close_min   integer NOT NULL CHECK (close_min > open_min),
  PRIMARY KEY (business_id, weekday, open_min)
);

CREATE TABLE media (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  mime        text NOT NULL CHECK (mime IN ('image/webp','image/jpeg','image/png')),
  bytes       bytea NOT NULL CHECK (octet_length(bytes) <= 2000000),
  width       integer NOT NULL,
  height      integer NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- equipo y servicios
CREATE TABLE barbers (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id       uuid NOT NULL REFERENCES businesses(id),
  name              text NOT NULL,
  photo_media_id    uuid REFERENCES media(id),   -- retrato recortado 3:4 (lo que ve el cliente)
  photo_source_id   uuid REFERENCES media(id),   -- original reducido, para volver a encuadrar
  photo_crop        jsonb,                       -- {x,y,zoom} elegido
  photo_url         text,                        -- retrato externo de demostración
  bio               text,
  sort              integer NOT NULL DEFAULT 0,
  active            boolean NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE barber_shifts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  barber_id   uuid NOT NULL REFERENCES barbers(id) ON DELETE CASCADE,
  weekday     smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_min   integer NOT NULL,
  end_min     integer NOT NULL CHECK (end_min > start_min),
  kind        text NOT NULL DEFAULT 'work' CHECK (kind IN ('work','break'))
);
CREATE INDEX ON barber_shifts (barber_id, weekday);

CREATE TABLE barber_absences (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id),
  barber_id   uuid NOT NULL REFERENCES barbers(id) ON DELETE CASCADE,
  date_from   date NOT NULL,
  date_to     date NOT NULL CHECK (date_to >= date_from),
  start_min   integer,          -- null = día completo
  end_min     integer,
  reason      text
);

CREATE TABLE services (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id  uuid NOT NULL REFERENCES businesses(id),
  name         text NOT NULL,
  description  text,
  price_cents  integer NOT NULL CHECK (price_cents >= 0),
  duration_min integer NOT NULL CHECK (duration_min BETWEEN 5 AND 480),
  active       boolean NOT NULL DEFAULT true,
  sort         integer NOT NULL DEFAULT 0
);

CREATE TABLE barber_services (
  business_id uuid NOT NULL REFERENCES businesses(id),
  barber_id   uuid NOT NULL REFERENCES barbers(id) ON DELETE CASCADE,
  service_id  uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (barber_id, service_id)
);

CREATE TABLE app_users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   uuid NOT NULL REFERENCES businesses(id),
  name          text NOT NULL,
  email         text NOT NULL UNIQUE,
  role          text NOT NULL CHECK (role IN ('owner','manager','barber')),
  barber_id     uuid REFERENCES barbers(id),
  password_hash text NOT NULL,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- clientes y citas
CREATE TABLE customers (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id           uuid NOT NULL REFERENCES businesses(id),
  name                  text NOT NULL,
  phone                 text,                         -- 10 dígitos MX
  invite_opt_in         boolean NOT NULL DEFAULT false, -- acepta invitaciones para su próxima visita
  agreed_frequency_days integer CHECK (agreed_frequency_days BETWEEN 3 AND 180),
  notes                 text,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customers_phone ON customers (business_id, phone) WHERE phone IS NOT NULL;

CREATE TABLE appointments (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES businesses(id),
  customer_id         uuid NOT NULL REFERENCES customers(id),
  barber_id           uuid NOT NULL REFERENCES barbers(id),
  service_id          uuid NOT NULL REFERENCES services(id),
  date                date NOT NULL,
  start_min           integer NOT NULL,
  end_min             integer NOT NULL CHECK (end_min > start_min),
  status              text NOT NULL DEFAULT 'booked'
                      CHECK (status IN ('booked','confirmed','in_service','completed','cancelled','no_show')),
  price_cents         integer NOT NULL,            -- precio congelado al reservar
  amount_cents        integer,                     -- importe registrado al terminar
  source              text NOT NULL DEFAULT 'web'
                      CHECK (source IN ('web','counter','phone','walkin','offer','invite')),
  chose_any           boolean NOT NULL DEFAULT false,
  delay_min           integer NOT NULL DEFAULT 0,
  confirmed_via       text CHECK (confirmed_via IN ('link','chat','staff')),
  confirmed_at        timestamptz,
  started_at          timestamptz,
  finished_at         timestamptz,
  cancelled_at        timestamptz,
  cancelled_by        text CHECK (cancelled_by IN ('customer','staff')),
  change_requested_at timestamptz,
  offer_id            uuid,                        -- reservado desde un espacio liberado
  invite_pending_id   uuid,                        -- atribuido a una invitación de regreso (pendiente que la originó)
  idempotency_key     text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key),
  -- Garantía final: un barbero no puede tener dos citas activas que se traslapen.
  CONSTRAINT no_overlap EXCLUDE USING gist (
    barber_id WITH =, date WITH =, int4range(start_min, end_min) WITH &&
  ) WHERE (status IN ('booked','confirmed','in_service'))
);
CREATE INDEX ON appointments (business_id, date);
CREATE INDEX ON appointments (customer_id);

CREATE TABLE appointment_events (
  id             bigserial PRIMARY KEY,
  business_id    uuid NOT NULL REFERENCES businesses(id),
  appointment_id uuid NOT NULL REFERENCES appointments(id),
  kind           text NOT NULL,
  actor          text NOT NULL CHECK (actor IN ('customer','staff','system')),
  data           jsonb NOT NULL DEFAULT '{}'::jsonb,
  at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON appointment_events (appointment_id);

-- En fila: quien ya espera en el local.
CREATE TABLE walkins (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES businesses(id),
  date                date NOT NULL,
  name                text NOT NULL,
  phone               text,
  customer_id         uuid REFERENCES customers(id),
  service_id          uuid NOT NULL REFERENCES services(id),
  preferred_barber_id uuid REFERENCES barbers(id),
  status              text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','started','left')),
  appointment_id      uuid REFERENCES appointments(id),
  created_at          timestamptz NOT NULL DEFAULT now()
);

-- Avísame si se libera un horario.
CREATE TABLE waitlist (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         uuid NOT NULL REFERENCES businesses(id),
  customer_id         uuid NOT NULL REFERENCES customers(id),
  service_id          uuid NOT NULL REFERENCES services(id),
  preferred_barber_id uuid REFERENCES barbers(id),
  weekdays            smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
  from_min            integer NOT NULL DEFAULT 0,
  to_min              integer NOT NULL DEFAULT 1440,
  date_from           date NOT NULL,
  date_to             date NOT NULL,
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active','booked','closed')),
  created_at          timestamptz NOT NULL DEFAULT now()
);

-- Espacio liberado ofrecido a alguien en Avísame.
CREATE TABLE offers (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id            uuid NOT NULL REFERENCES businesses(id),
  waitlist_id            uuid NOT NULL REFERENCES waitlist(id),
  source_appointment_id  uuid REFERENCES appointments(id),
  barber_id              uuid NOT NULL REFERENCES barbers(id),
  service_id             uuid NOT NULL REFERENCES services(id),
  date                   date NOT NULL,
  start_min              integer NOT NULL,
  status                 text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','expired')),
  appointment_id         uuid REFERENCES appointments(id),
  created_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (waitlist_id, source_appointment_id)
);

-- Enlaces individuales: solo se guarda el hash.
CREATE TABLE access_tokens (
  token_hash     text PRIMARY KEY,
  business_id    uuid NOT NULL REFERENCES businesses(id),
  kind           text NOT NULL CHECK (kind IN ('manage','offer','invite')),
  appointment_id uuid REFERENCES appointments(id),
  offer_id       uuid REFERENCES offers(id),
  customer_id    uuid REFERENCES customers(id),
  service_id     uuid REFERENCES services(id),
  barber_id      uuid REFERENCES barbers(id),
  message_id     uuid,
  expires_at     timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- fase 2: pendientes y mensajes
CREATE TABLE pending_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    uuid NOT NULL REFERENCES businesses(id),
  kind           text NOT NULL CHECK (kind IN ('confirm','change','offer','return')),
  dedupe_key     text NOT NULL,
  customer_id    uuid NOT NULL REFERENCES customers(id),
  appointment_id uuid REFERENCES appointments(id),
  offer_id       uuid REFERENCES offers(id),
  service_id     uuid REFERENCES services(id),
  barber_id      uuid REFERENCES barbers(id),
  due_date       date,                -- próxima visita sugerida
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open','snoozed','sent','done','dismissed','expired')),
  snooze_until   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  resolved_at    timestamptz,
  UNIQUE (business_id, dedupe_key)
);

CREATE TABLE message_log (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    uuid NOT NULL REFERENCES businesses(id),
  pending_id     uuid REFERENCES pending_items(id),
  customer_id    uuid NOT NULL REFERENCES customers(id),
  appointment_id uuid REFERENCES appointments(id),
  template_key   text NOT NULL,
  body           text NOT NULL,
  reported_by    uuid REFERENCES app_users(id),
  reported_at    timestamptz NOT NULL DEFAULT now()   -- envío reportado por el encargado
);

CREATE TABLE templates (
  business_id uuid NOT NULL REFERENCES businesses(id),
  key         text NOT NULL,
  body        text NOT NULL,
  PRIMARY KEY (business_id, key)
);

-- ---------------------------------------------------------------- seguridad por fila
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'barber_app') THEN
    CREATE ROLE barber_app NOLOGIN;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_business_id() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.business_id', true), '')::uuid $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['business_hours','media','barbers','barber_shifts','barber_absences','services','barber_services',
                           'app_users','customers','appointments','appointment_events','walkins','waitlist','offers',
                           'access_tokens','pending_items','message_log','templates']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (business_id = app_business_id()) WITH CHECK (business_id = app_business_id())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO barber_app', t);
  END LOOP;
END $$;

ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_read ON businesses FOR SELECT USING (true);
CREATE POLICY own_update ON businesses FOR UPDATE USING (id = app_business_id()) WITH CHECK (id = app_business_id());
GRANT SELECT, UPDATE ON businesses TO barber_app;
GRANT USAGE, SELECT ON SEQUENCE appointment_events_id_seq TO barber_app;

-- Fotos públicas (retratos, logo, portada): se sirven sin sesión, solo por id.
CREATE OR REPLACE FUNCTION media_public(p_id uuid)
  RETURNS TABLE (mime text, bytes bytea)
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT mime, bytes FROM media WHERE id = p_id
$$;
REVOKE ALL ON FUNCTION media_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION media_public(uuid) TO barber_app;

-- Enlace individual -> barbería (antes de fijar app.business_id). Solo con el hash exacto y vigente.
CREATE OR REPLACE FUNCTION token_business(p_hash text)
  RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT business_id FROM access_tokens WHERE token_hash = p_hash AND expires_at > now()
$$;
REVOKE ALL ON FUNCTION token_business(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION token_business(text) TO barber_app;

CREATE OR REPLACE FUNCTION auth_find_user(p_email text)
  RETURNS TABLE (id uuid, business_id uuid, name text, role text, barber_id uuid, password_hash text)
  LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    SELECT id, business_id, name, role, barber_id, password_hash FROM app_users
    WHERE lower(email) = lower(p_email) AND active
$$;
REVOKE ALL ON FUNCTION auth_find_user(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_find_user(text) TO barber_app;

GRANT barber_app TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO barber_app;
