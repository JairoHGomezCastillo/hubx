# HTTP contract: HU-06 List shipments by stage

Branch: `006-list-by-stage` | Date: 2026-12-02 | Status: agreed for implementation

The browser calls `/api/...` on the gateway; the gateway validates the JWT, applies story 011's perimeter (security
headers, CORS, 120 requests/min per user), strips `/api`, injects `X-Gateway-Secret` and forwards to hubx-api, which
validates the JWT again on its own (constitution Principle II). No gateway change: this route uses the gateway's default
flat 401 body.

Conventions reused: paging (`offset`, `nextOffset`, page size 20, offset bounds and message) from
`contracts/hu07-view-assigned.md`; the six stage names in journey order from `contracts/hu09-stage-counts.md`; exact,
case-sensitive stage names as in `contracts/hu03-record-update.md`; flat error body and `FORBIDDEN` code from HU-02,
HU-07 and HU-09; weight as a JSON number as in HU-02 and HU-07.

## List the shipments in a stage

```http
GET /api/shipments?stage=In%20flight&offset=0
Authorization: Bearer <JWT>
```

| Query parameter | Type | Required | Rule |
|---|---|---|---|
| `stage` | string | yes | exactly one of `Created`, `In flight`, `At destination airport`, `Assigned to partner`, `Out for delivery`, `Delivered` (case-sensitive, no trimming). Missing, empty or any other value is `400 INVALID_STAGE` |
| `offset` | decimal integer | no (default `0`) | `0 <= offset <= 100000`, digits only; anything else is `400 INVALID_REQUEST` (same rule and message as HU-07) |

### Selection and order

- A shipment is listed when its current stage (the `shipments.stage` projection kept by HU-02 and HU-03) equals
  `stage`.
- Order: `createdAt` descending (most recently created first, backlog HU-06 and cross-cutting rule 5), then the
  shipment `code` descending as a stable tie-break.
- Page size: 20. `nextOffset` is `offset + 20` when at least one more shipment exists after this page, otherwise
  `null`. An `offset` at or past the end returns `200` with an empty `shipments`.

### 200 OK

```json
{
  "stage": "In flight",
  "shipments": [
    {
      "code": "HBX-7F3A9C21",
      "stage": "In flight",
      "origin": "Bogotá",
      "destination": "Miami",
      "flight": "AV-204",
      "weightKg": 120,
      "createdAt": "2026-12-02T10:15:30.123456Z"
    }
  ],
  "nextOffset": null,
  "message": null
}
```

| Field | Notes |
|---|---|
| `stage` | the requested stage, echoed |
| `shipments` | always an array (`[]` when empty), at most 20 items, every item in `stage` |
| `weightKg` | JSON number, same representation as HU-02 and HU-07 |
| `createdAt` | RFC 3339 UTC with microseconds, the shipment's `created_at` |
| `nextOffset` | integer or `null` |
| `message` | `"There are no shipments in that stage"` whenever `shipments` is empty (also past the last shipment, as in HU-07), otherwise `null` |

The customer of each shipment is not returned (spec clarification, as HU-07).

### Errors

Flat body, same shape as HU-02: `{"error": "<CODE>", "message": "<text>"}`.

| Status | `error` | `message` | Extra field | When |
|---|---|---|---|---|
| 401 | `UNAUTHORIZED` | see `contracts/auth-sign-in.md` (`Session expired. Please sign in again.` for an expired token) | - | missing, invalid or expired JWT (gateway or API `RequireAuth`) |
| 403 | `FORBIDDEN` | `You do not have permission to see that list` | - | role is `ground partner` or `customer` |
| 400 | `INVALID_STAGE` | `This stage does not exist` | `validStages`: the six stage names in journey order | `stage` missing, empty or not one of the six names |
| 400 | `INVALID_REQUEST` | `The offset must be a whole number between 0 and 100000` | - | bad `offset` |
| 429 | (gateway) | see `contracts/gateway-perimeter.md` | - | over the per-user limit |
| 500 | `INTERNAL_SERVER_ERROR` | `An unexpected error occurred` | - | storage failure; details only in the log |

```json
{
  "error": "INVALID_STAGE",
  "message": "This stage does not exist",
  "validStages": ["Created", "In flight", "At destination airport", "Assigned to partner", "Out for delivery", "Delivered"]
}
```

Validation order: session (401), role (403), `stage` (400 `INVALID_STAGE`), `offset` (400 `INVALID_REQUEST`). A 403
or 400 returns no shipment data (no `shipments` field).

## Example

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/sign-in -H 'Content-Type: application/json' \
  -d '{"email":"operator@hubx.co","password":"<demo password>"}' | jq -r '.token')
curl -s 'http://localhost:8080/api/shipments?stage=In%20flight' -H "Authorization: Bearer $TOKEN"
curl -s 'http://localhost:8080/api/shipments?stage=Created&offset=20' -H "Authorization: Bearer $TOKEN"
```

## Security

- Read-only: no update is recorded, no shipment changes (FR-010). The ledger is not read.
- Parameterized queries only: `stage`, the page size and `offset` are bound parameters; `stage` is also checked against
  the closed list of six names before any query.
- Function-level authorization on the server from the validated JWT role (OWASP API5): only `operator`, who may see
  any shipment (cross-cutting rule 6), so no object-level filter is needed (OWASP API1). A refusal carries no data
  (OWASP API3). The page size is fixed and `offset` is bounded (OWASP API4).
