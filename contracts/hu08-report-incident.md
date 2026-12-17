# HTTP contract: HU-08 Report an incident

Branch: `008-report-incident` | Date: 2026-12-06 | Status: agreed for implementation (human decisions Q1-Q6 in
`specs/008-report-incident/spec.md`)

The browser calls `/api/...` on the gateway; the gateway validates the JWT, strips `/api`, injects `X-Gateway-Secret`
and forwards to hubx-api, which validates the JWT again on its own (constitution Principle II). No gateway change: this
route is not an HU-03 `.../updates` route, so the gateway answers a bad session with its default flat 401 body.

## Report an incident

```http
POST /api/shipments/{code}/incidents
Authorization: Bearer <JWT>
Content-Type: application/json
```

### Request body

```json
{"description": "The recipient was not at the address"}
```

| Field | Type | Rule |
|---|---|---|
| `description` | string | Required. Leading and trailing whitespace (Go `strings.TrimSpace`) is removed first; the trimmed text must have 1 to 500 Unicode characters (code points, `utf8.RuneCountInString`, not bytes and not UTF-16 units). Line breaks inside are allowed. The trimmed text is what is stored. |

- A missing `description`, `null`, `""` or only whitespace is `DESCRIPTION_REQUIRED`.
- More than 500 characters after trimming is `DESCRIPTION_TOO_LONG`.
- Malformed JSON, a non-string `description`, a body over 16 KiB, or a description containing U+0000 (PostgreSQL text
  cannot hold it) is `INVALID_REQUEST`. Unknown fields are ignored.

The author is always the JWT `sub`; there is no field to name an author or a partner (OWASP API1).

### Validation order

1. Session: missing, invalid or expired JWT → 401 (gateway, or API `RequireAuth`).
2. Responsibility → 403 `NOT_RESPONSIBLE`, identical for every case below, so the reply never reveals whether the
   shipment exists (cross-cutting rule 4):
   - the caller's role is not `ground partner` (operator, customer), checked before any lookup;
   - no shipment has that code;
   - the shipment has no assigned partner (Created, In flight, At destination airport);
   - the assigned partner is someone else (any stage, Delivered included).
3. Delivered: the caller is the assigned partner and the stage is `Delivered` → 409 `SHIPMENT_DELIVERED`.
4. Description → 400 `INVALID_REQUEST`, `DESCRIPTION_REQUIRED` or `DESCRIPTION_TOO_LONG`. The body is read before step
   2, but its errors are reported only after steps 2 and 3 pass.

The stage and the assigned partner are re-checked inside the insert transaction (the shipment row is locked `FOR
SHARE`), so an incident never lands on a shipment that became Delivered meanwhile; that case answers 409
`SHIPMENT_DELIVERED`.

### 201 Created

```json
{
  "shipmentCode": "HBX-7F3A9C21",
  "description": "The recipient was not at the address",
  "author": {
    "id": "00000000-0000-4000-8000-000000000002",
    "name": "Transportes Rápido",
    "role": "ground partner"
  },
  "reportedAt": "2026-12-06T10:15:30.123456Z",
  "stage": "Out for delivery",
  "message": "Incident recorded"
}
```

| Field | Notes |
|---|---|
| `description` | the stored (trimmed) text |
| `author` | the signed-in ground partner (id from the JWT, name and role from `users`) |
| `reportedAt` | server time when the incident was stored, RFC 3339 UTC, microsecond precision (same rendering as HU-07 `assignedAt`) |
| `stage` | the shipment's current stage, unchanged by the incident (`Assigned to partner` or `Out for delivery`) |
| `message` | always `Incident recorded` |

### Errors

Flat body, same shape as HU-02/HU-06/HU-07: `{"error": "<CODE>", "message": "<text>"}`. No final period. An error
reply never contains an incident.

| Status | `error` | `message` |
|---|---|---|
| 401 | `UNAUTHORIZED` | see `contracts/auth-sign-in.md` (gateway flat body) |
| 403 | `NOT_RESPONSIBLE` | `Only the ground partner responsible for the shipment can report incidents` |
| 409 | `SHIPMENT_DELIVERED` | `Incidents are not accepted on delivered shipments` |
| 400 | `DESCRIPTION_REQUIRED` | `Describe the problem` |
| 400 | `DESCRIPTION_TOO_LONG` | `The description cannot exceed 500 characters` |
| 400 | `INVALID_REQUEST` | `The incident data is invalid` |
| 500 | `INTERNAL_SERVER_ERROR` | `An unexpected error occurred` (details only in the log) |

## Storage (migration `0003_incidents.sql`)

```sql
CREATE TABLE incidents (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipment_id  uuid        NOT NULL REFERENCES shipments (id),
    author_id    uuid        NOT NULL REFERENCES users (id),
    description  text        NOT NULL CHECK (btrim(description) <> '' AND char_length(description) <= 500),
    reported_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX incidents_shipment_idx ON incidents (shipment_id, reported_at);
-- plus a BEFORE UPDATE OR DELETE trigger that raises, like updates_immutable in 0001
```

- An incident is not an update: no fingerprint, no chain, not read by `LedgerRepository`, not counted by HU-05, not in
  the HU-10 evidence, and the `shipments` projection is not written (human decision Q1).
- Nobody reads incidents through the API in this story (HU-11 stays in reserve, human decision Q4).
- Applied on staging and production by `deploy.yml` (step "Migrations") and locally by the `migrate` service.
- `make test-integration` truncates `incidents` together with `updates` and `shipments` before its `@empty-db` pass.

## Example

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/sign-in -H 'Content-Type: application/json' \
  -d '{"email":"rapido@hubx.co","password":"<demo password>"}' | jq -r '.token')
curl -s -X POST http://localhost:8080/api/shipments/HBX-7F3A9C21/incidents -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"description":"The recipient was not at the address"}'
```

## Security

- Parameterized queries only; the description is a bound parameter, never interpolated.
- Function-level authorization from the validated JWT role (OWASP API5); object-level authorization from the JWT `sub`
  against the shipment's assigned partner (OWASP API1); one answer for unknown and foreign shipments (API3 data
  exposure, cross-cutting rule 4).
- Bounded body (16 KiB) and description (500 characters) (OWASP API4). Rate limits unchanged (120/min per user).
- The description is stored and returned as plain text; the MFE renders it as text, never as HTML.
