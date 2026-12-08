import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { APIResponse } from 'playwright';
import { countIncidents, dbChecksEnabled } from '../support/incidents-db.ts';
import { authHeader, DEMO_CREDENTIALS, DEMO_PASSWORD, type UpdateWorld } from './common.steps.ts';

// HU-08 step definitions: Report an incident. API scenarios go through the gateway only; the @e2e scenario drives
// the MFE with role/label locators. Every Given builds its own shipment (no seed codes), so the scenarios hold on
// staging, where the database already holds shipments. "that partner has signed in", "<who tries> has signed in"
// and "the shipment keeps its stage" live in common.steps.ts.

interface IncidentBody {
  shipmentCode?: string;
  description?: string;
  author?: { id?: string; name?: string; role?: string };
  reportedAt?: string;
  stage?: string;
  message?: string;
}

interface IncidentWorld extends UpdateWorld {
  incidentDescription?: string;
  incident?: IncidentBody;
}

const PARTNER_NAME = 'Transportes Rápido';
const OWNER_EMAIL = process.env.BENDER_OTHER_CUSTOMER_EMAIL ?? 'andina@hubx.co';
const DEFAULT_DESCRIPTION = 'The recipient was not at the address';
const FIXTURE_TIMEOUT = 90_000;
const UI_TIMEOUT = 60_000;

// One sign-in per actor for the whole run (10 sign-ins/min per email outside integration). Tokens last one hour.
const tokenCache = new Map<string, string>();
let partnerIdCache: string | undefined;

async function tokenFor(world: IncidentWorld, email: string): Promise<string> {
  const cached = tokenCache.get(email);
  if (cached) return cached;
  const response = await world.api.post('/api/auth/sign-in', { data: { email, password: DEMO_PASSWORD } });
  expect(response.status(), `fixture sign-in for ${email} through the gateway`).toBe(200);
  const body = (await response.json()) as { token?: string };
  expect(typeof body.token, 'JWT in sign-in response').toBe('string');
  tokenCache.set(email, body.token as string);
  return body.token as string;
}

async function advance(
  world: IncidentWorld,
  token: string,
  code: string,
  stage: string,
  assignedPartnerId: string | null = null,
): Promise<void> {
  const response = await world.api.post(`/api/shipments/${encodeURIComponent(code)}/updates`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { stage, assignedPartnerId },
  });
  expect(response.status(), `fixture advance ${code} to ${stage} through the gateway`).toBe(201);
}

// Creates a fresh shipment and advances it, through the gateway only, up to the given stage with Transportes Rápido
// (rapido@hubx.co) as the assigned ground partner.
async function createAssignedShipment(
  world: IncidentWorld,
  stage: 'Assigned to partner' | 'Out for delivery' | 'Delivered',
): Promise<void> {
  const operator = await tokenFor(world, DEMO_CREDENTIALS.operator);
  const created = await world.api.post('/api/shipments', {
    headers: { Authorization: `Bearer ${operator}` },
    data: { origin: 'Bogotá', destination: 'Miami', flight: 'AV-204', weightKg: 100, customerEmail: OWNER_EMAIL },
  });
  expect(created.status(), 'fixture shipment creation through the gateway').toBe(201);
  const shipment = (await created.json()) as { code: string; stage: string };
  expect(shipment.code, 'fresh fixture shipment code').toMatch(/^HBX-[0-9A-F]{8}$/);

  if (!partnerIdCache) {
    const list = await world.api.get('/api/ground-partners', { headers: { Authorization: `Bearer ${operator}` } });
    expect(list.status(), 'GET /api/ground-partners through the gateway').toBe(200);
    const partners = (await list.json()) as Array<{ id: string; name: string }>;
    const partner = partners.find((item) => item.name === PARTNER_NAME);
    expect(partner, `registered ground partner "${PARTNER_NAME}"`).toBeDefined();
    partnerIdCache = partner!.id;
  }

  await advance(world, operator, shipment.code, 'In flight');
  await advance(world, operator, shipment.code, 'At destination airport');
  await advance(world, operator, shipment.code, 'Assigned to partner', partnerIdCache);
  if (stage !== 'Assigned to partner') {
    const partner = await tokenFor(world, DEMO_CREDENTIALS['ground partner']);
    await advance(world, partner, shipment.code, 'Out for delivery');
    if (stage === 'Delivered') await advance(world, partner, shipment.code, 'Delivered');
  }

  world.shipmentCode = shipment.code;
  world.currentStage = stage;
  world.incidentStage = stage;
  world.assignedPartnerId = partnerIdCache;
  world.assignedPartnerEmail = DEMO_CREDENTIALS['ground partner'];
  world.fixtureCustomerEmail = OWNER_EMAIL;
}

// Exactly `length` Unicode characters (code points) with accented letters, no leading or trailing space, so the
// server's trim does not change the count and bytes > characters proves Unicode counting.
function describeWith(length: number): string {
  const chars = Array.from('Dirección errónea: el niño no estaba, ñandú. '.repeat(20)).slice(0, length);
  chars[0] = 'D';
  chars[length - 1] = 'ú';
  const text = chars.join('');
  expect(Array.from(text), `generated description has ${length} characters`).toHaveLength(length);
  return text;
}

async function reportIncident(world: IncidentWorld, body: unknown): Promise<void> {
  world.incident = undefined;
  world.response = await world.api.post(`/api/shipments/${encodeURIComponent(world.shipmentCode!)}/incidents`, {
    headers: authHeader(world),
    data: body,
  });
  if (world.response.status() === 201) {
    world.incident = (await world.response.json()) as IncidentBody;
  }
}

async function errorBody(response: APIResponse): Promise<{ error?: string; message?: string }> {
  const text = await response.text();
  try {
    return JSON.parse(text) as { error?: string; message?: string };
  } catch {
    throw new Error(`Expected a JSON error body, got HTTP ${response.status()}: ${text.slice(0, 200)}`);
  }
}

async function expectRejection(world: IncidentWorld, status: number, error: string, message: string): Promise<void> {
  expect(world.response, 'HTTP response object').toBeDefined();
  expect(world.response!.status(), `POST /api/shipments/{code}/incidents status (${world.response!.url()})`).toBe(
    status,
  );
  const body = await errorBody(world.response!);
  expect(body.error, 'error code (flat body)').toBe(error);
  expect(body.message, 'error message (flat body, no final period)').toBe(message);
}

// --- Fixtures ---------------------------------------------------------------

Given(
  /^a shipment is in the stage "(Assigned to partner|Out for delivery|Delivered)" and assigned to a ground partner$/,
  { timeout: FIXTURE_TIMEOUT },
  async function (this: IncidentWorld, stage: 'Assigned to partner' | 'Out for delivery' | 'Delivered') {
    await createAssignedShipment(this, stage);
  },
);

Given(
  'a shipment is out for delivery and assigned to a ground partner',
  { timeout: FIXTURE_TIMEOUT },
  async function (this: IncidentWorld) {
    await createAssignedShipment(this, 'Out for delivery');
  },
);

// --- Reporting --------------------------------------------------------------

// Opens the assigned shipments view, finds the row of the Given's shipment (paging if the list is longer than one
// page), opens its "Report incident" form, fills the description and submits. Browser only: no API call.
async function reportThroughUi(world: IncidentWorld, description: string): Promise<void> {
  const code = world.shipmentCode!;
  const region = world.ui.getByRole('region', { name: /my assigned shipments/i });
  await expect(region).toBeVisible({ timeout: 20_000 });
  const row = region.getByRole('row').filter({ hasText: code });
  for (let page = 0; page < 50 && !(await row.isVisible()); page += 1) {
    const more = region.getByRole('button', { name: /next|more/i });
    if (!(await more.isVisible()) || !(await more.isEnabled())) break;
    await more.click();
    await world.ui.waitForTimeout(500);
  }
  await expect(row, `row of shipment ${code} in the assigned shipments`).toBeVisible({ timeout: 20_000 });
  await row.getByRole('button', { name: /report incident/i }).click();

  const textbox = world.ui.getByRole('textbox', { name: 'Description' });
  await textbox.fill(description);
  // Submit with the form's own button (the rows also have a "Report incident" button).
  const form = textbox.locator('xpath=ancestor::form');
  await form.getByRole('button', { name: 'Report incident', exact: true }).click();
}

When(
  /^the partner reports the incident "([^"]+)"$/,
  { timeout: UI_TIMEOUT },
  async function (this: IncidentWorld, description: string) {
    this.incidentDescription = description;
    if (this.page) {
      await reportThroughUi(this, description);
      return;
    }
    await reportIncident(this, { description });
  },
);

When(
  'the partner reports an incident with a description of exactly 500 characters',
  async function (this: IncidentWorld) {
    this.incidentDescription = describeWith(500);
    await reportIncident(this, { description: this.incidentDescription });
  },
);

When(
  'the partner tries to report an incident with a description of 501 characters',
  async function (this: IncidentWorld) {
    this.incidentDescription = describeWith(501);
    await reportIncident(this, { description: this.incidentDescription });
  },
);

When('the partner tries to report an incident without a description', async function (this: IncidentWorld) {
  await reportIncident(this, {});
});

// Serves "the partner tries ..." (delivered shipment) and every actor of "Someone other than the responsible partner".
When(/^(.+) tries to report an incident on that shipment$/, async function (this: IncidentWorld, _actor: string) {
  this.incidentDescription = DEFAULT_DESCRIPTION;
  await reportIncident(this, { description: DEFAULT_DESCRIPTION });
});

// --- Assertions -------------------------------------------------------------

Then(
  'the incident is recorded with its author and its date',
  { timeout: UI_TIMEOUT },
  async function (this: IncidentWorld) {
    if (this.page) {
      const outcome = this.ui
        .getByRole('status')
        .or(this.ui.getByRole('alert'))
        .filter({ hasText: 'Incident recorded' });
      await expect(outcome.first()).toBeVisible({ timeout: 20_000 });
      await expect(outcome.first()).toContainText(PARTNER_NAME);
      await expect(outcome.first()).toContainText(/\d{4}/);
      return;
    }
    expect(this.response?.status(), 'POST /api/shipments/{code}/incidents status').toBe(201);
    const body = this.incident!;
    expect(body.shipmentCode, 'shipmentCode').toBe(this.shipmentCode);
    expect(body.description, 'description (trimmed)').toBe(this.incidentDescription!.trim());
    expect(body.author?.id, 'author id').toBeTruthy();
    expect(body.author?.name, 'author name').toBe(PARTNER_NAME);
    expect(body.author?.role, 'author role').toBe('ground partner');
    expect(body.reportedAt, 'reportedAt RFC 3339 UTC').toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    expect(Number.isNaN(Date.parse(body.reportedAt!)), 'reportedAt parses').toBe(false);
    expect(body.stage, 'stage unchanged by the incident').toBe(this.incidentStage);
    expect(body.message, 'message').toBe('Incident recorded');
  },
);

Then('the incident is recorded', async function (this: IncidentWorld) {
  expect(this.response?.status(), 'POST /api/shipments/{code}/incidents status').toBe(201);
  const body = this.incident!;
  expect(body.shipmentCode, 'shipmentCode').toBe(this.shipmentCode);
  expect(Array.from(body.description ?? ''), 'stored description keeps all 500 characters').toHaveLength(500);
  expect(body.description, 'stored description').toBe(this.incidentDescription);
  expect(body.message, 'message').toBe('Incident recorded');
});

Then(
  'they are told that the description cannot exceed 500 characters',
  async function (this: IncidentWorld) {
    await expectRejection(this, 400, 'DESCRIPTION_TOO_LONG', 'The description cannot exceed 500 characters');
  },
);

Then('they are asked to describe the problem', async function (this: IncidentWorld) {
  await expectRejection(this, 400, 'DESCRIPTION_REQUIRED', 'Describe the problem');
});

Then(
  'they are told that incidents are not accepted on delivered shipments',
  async function (this: IncidentWorld) {
    await expectRejection(this, 409, 'SHIPMENT_DELIVERED', 'Incidents are not accepted on delivered shipments');
  },
);

Then(
  'they are told that only the ground partner responsible for the shipment can report incidents',
  async function (this: IncidentWorld) {
    await expectRejection(
      this,
      403,
      'NOT_RESPONSIBLE',
      'Only the ground partner responsible for the shipment can report incidents',
    );
  },
);

// Always: a 4xx rejection whose reply holds no incident. Only on the local stack (BENDER_DB_CHECKS=1): the shipment
// has no row in incidents either.
Then('the incident is not recorded', async function (this: IncidentWorld) {
  expect(this.response, 'HTTP response object').toBeDefined();
  const status = this.response!.status();
  expect(status >= 400 && status < 500, `rejection status 4xx, got ${status}`).toBe(true);
  const text = await this.response!.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // Non-JSON bodies cannot hold an incident; the rejection steps above assert the contract.
  }
  for (const field of ['shipmentCode', 'description', 'author', 'reportedAt']) {
    expect(body, `no ${field} in a rejection`).not.toHaveProperty(field);
  }
  if (dbChecksEnabled()) {
    expect(await countIncidents(this.shipmentCode!), 'rows in incidents for the shipment').toBe(0);
  }
});
