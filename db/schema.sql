BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE users (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
    email text NOT NULL UNIQUE CHECK (email = lower(email)),
    phone text NOT NULL CHECK (phone ~ '^\+?[0-9]{7,15}$'),
    password_hash text NOT NULL,
    role text NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'doctor', 'admin')),
    birth_date date CHECK (birth_date BETWEEN DATE '1900-01-01' AND CURRENT_DATE),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE specialties (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE,
    description text NOT NULL DEFAULT '',
    icon text NOT NULL DEFAULT 'medical'
);

CREATE TABLE doctors (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL UNIQUE REFERENCES users(id),
    specialty_id integer NOT NULL REFERENCES specialties(id),
    experience_years integer NOT NULL DEFAULT 0 CHECK (experience_years BETWEEN 0 AND 80),
    education text NOT NULL DEFAULT '',
    bio text NOT NULL DEFAULT '',
    photo_url text,
    is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE services (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    specialty_id integer NOT NULL REFERENCES specialties(id),
    name text NOT NULL,
    price numeric(10, 2) NOT NULL CHECK (price >= 0),
    duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 480),
    UNIQUE (specialty_id, name)
);

CREATE TABLE doctor_schedules (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    doctor_id integer NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    day_of_week integer NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    start_time time NOT NULL,
    end_time time NOT NULL,
    slot_duration_minutes integer NOT NULL CHECK (slot_duration_minutes BETWEEN 5 AND 480),
    CHECK (start_time < end_time AND extract(second FROM start_time) = 0 AND extract(second FROM end_time) = 0),
    CHECK (extract(epoch FROM end_time - start_time) >= slot_duration_minutes * 60),
    EXCLUDE USING gist (doctor_id WITH =, day_of_week WITH =,
        int4range(extract(epoch FROM start_time)::integer, extract(epoch FROM end_time)::integer) WITH &&)
);

CREATE TABLE doctor_days_off (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    doctor_id integer NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    date date NOT NULL,
    reason text NOT NULL DEFAULT '',
    UNIQUE (doctor_id, date)
);

CREATE TABLE appointments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    patient_id integer NOT NULL REFERENCES users(id),
    doctor_id integer NOT NULL REFERENCES doctors(id),
    service_id integer NOT NULL REFERENCES services(id),
    appointment_date date NOT NULL,
    appointment_time time NOT NULL CHECK (appointment_time < TIME '24:00' AND extract(second FROM appointment_time) = 0),
    duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 480),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled', 'no_show')),
    reason text NOT NULL DEFAULT '',
    doctor_notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (extract(epoch FROM appointment_time) + duration_minutes * 60 <= 86400),
    EXCLUDE USING gist (doctor_id WITH =,
        tsrange(appointment_date + appointment_time,
            appointment_date + appointment_time + duration_minutes * INTERVAL '1 minute') WITH &&)
        WHERE (status IN ('pending', 'confirmed'))
);

CREATE UNIQUE INDEX appointments_active_slot_idx
    ON appointments (doctor_id, appointment_date, appointment_time)
    WHERE status IN ('pending', 'confirmed');
CREATE INDEX appointments_doctor_date_idx ON appointments (doctor_id, appointment_date);
CREATE INDEX appointments_patient_date_idx ON appointments (patient_id, appointment_date DESC);
CREATE INDEX appointments_service_idx ON appointments (service_id);
CREATE INDEX doctors_specialty_idx ON doctors (specialty_id);

-- Keep the original duration after changes to the price list.
CREATE FUNCTION fill_appointment_duration() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' OR NEW.service_id IS DISTINCT FROM OLD.service_id THEN
        SELECT duration_minutes INTO NEW.duration_minutes FROM services WHERE id = NEW.service_id;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER appointments_duration
    BEFORE INSERT OR UPDATE OF service_id ON appointments
    FOR EACH ROW EXECUTE FUNCTION fill_appointment_duration();

CREATE TABLE reviews (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    appointment_id integer NOT NULL UNIQUE REFERENCES appointments(id),
    patient_id integer NOT NULL REFERENCES users(id),
    doctor_id integer NOT NULL REFERENCES doctors(id),
    rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_doctor_idx ON reviews (doctor_id);

CREATE TABLE notifications (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message text NOT NULL,
    is_read boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE clinic_content (
    key text PRIMARY KEY,
    value jsonb NOT NULL
);

CREATE TABLE user_sessions (
    sid varchar NOT NULL PRIMARY KEY,
    sess json NOT NULL,
    expire timestamp(6) NOT NULL
);
CREATE INDEX user_sessions_expire_idx ON user_sessions (expire);
COMMIT;
