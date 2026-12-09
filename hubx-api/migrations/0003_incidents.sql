-- 0003 incidents: problems reported by the ground partner responsible for a shipment (HU-08).
-- Owner: backend-go. An incident is not an update: no fingerprint, no chain, the shipments projection is not written.
-- Stories add their own migrations (NNNN_name.sql); never edit an applied one. 0002 stays reserved for the ledger seed.

CREATE TABLE incidents (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipment_id  uuid        NOT NULL REFERENCES shipments (id),
    author_id    uuid        NOT NULL REFERENCES users (id),
    description  text        NOT NULL CHECK (btrim(description) <> '' AND char_length(description) <= 500),
    reported_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX incidents_shipment_idx ON incidents (shipment_id, reported_at);

-- Append-only (cross-cutting rule 3, same defence in depth as updates_immutable in 0001): the application never
-- issues UPDATE/DELETE on this table, and the database refuses them.
CREATE FUNCTION incidents_are_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'incidents are immutable: % is not allowed', TG_OP;
END;
$$;

CREATE TRIGGER incidents_immutable
    BEFORE UPDATE OR DELETE ON incidents
    FOR EACH ROW EXECUTE FUNCTION incidents_are_immutable();
