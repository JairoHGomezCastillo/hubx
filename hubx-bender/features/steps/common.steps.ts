import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { APIResponse } from 'playwright';
import type { HubxWorld } from '../support/world.ts';

// Reusable steps. Story steps go in features/steps/HUxx_<name>.steps.ts.

When('I request {string} from the gateway', async function (this: HubxWorld, path: string) {
  this.response = await this.api.get(path);
});

Then('the response status is {int}', function (this: HubxWorld, status: number) {
  expect(this.response?.status()).toBe(status);
});

Then('the response body is {}', async function (this: HubxWorld, json: string) {
  expect(await this.response?.json()).toEqual(JSON.parse(json));
});

When('I open the web app', async function (this: HubxWorld) {
  await this.ui.goto('/');
});

Then('I see the heading {string}', async function (this: HubxWorld, text: string) {
  await expect(this.ui.getByRole('heading', { name: text })).toBeVisible();
});

// Runs fetch() inside the page: proves the browser -> MFE (nginx) -> gateway -> API path, independent of the UI.
Then(
  'the page can call {string} and gets {}',
  async function (this: HubxWorld, path: string, json: string) {
    const body = await this.ui.evaluate(async (p) => (await fetch(p)).json(), path);
    expect(body).toEqual(JSON.parse(json));
  },
);

// ---------------------------------------------------------------------------
// HU-03 shared helpers. Every HTTP call below uses `world.api`, whose baseURL is
// BENDER_BASE_URL (the gateway). Nothing here talks to hubx-api or PostgreSQL.
// The generic sign-in step below is shared with HU-02: it replaces HU-02's two
// overlapping step definitions so that "an operator has signed in" and
// "a {role} has signed in" have exactly one definition in the whole suite.
// ---------------------------------------------------------------------------

export type Role = 'operator' | 'ground partner' | 'customer';

export interface UpdateResponse {
  id: number;
  shipmentCode: string;
  sequence: number;
  stage: string;
  responsibleParty: { id: string; name: string; role: string };
  assignedPartner: { id: string; name: string } | null;
  recordedAt: string;
  previousFingerprint: string | null;
  fingerprint: string;
}

export interface UpdateWorld extends HubxWorld {
  shipmentCode?: string;
  currentStage?: string;
  actorRole?: Role;
  assignedPartnerId?: string;
  assignedPartnerEmail?: string;
  nonPartnerId?: string;
  previousFingerprint?: string | null;
  lastUpdate?: UpdateResponse;
  // Customer that owns the shipment created by a fixture; used to choose a
  // genuinely different demo customer for the "cannot see" scenario.
  fixtureCustomerEmail?: string;
  // Stage the scenario is about (HU-06 "that stage"); set by the Givens that name it.
  targetStage?: string;
  // Stage a HU-08 fixture left the shipment in; its presence makes "the shipment keeps its stage" read the stage
  // instead of probing the next update (that probe would advance the shipment and is HU-03's technique).
  incidentStage?: string;
}

// The demo password comes only from BENDER_DEMO_PASSWORD: there is no default and no literal anywhere in the repo.
// Local runs get it from the generated .env (scripts/env.sh); deployed runs from the DEMO_PASSWORD environment secret.
function requireDemoPassword(): string {
  const value = process.env.BENDER_DEMO_PASSWORD;
  if (!value) {
    throw new Error(
      'BENDER_DEMO_PASSWORD is not set: local runs read DEMO_PASSWORD from the generated .env (scripts/env.sh); ' +
        'deployed runs use the DEMO_PASSWORD environment secret',
    );
  }
  return value;
}
export const DEMO_PASSWORD = requireDemoPassword();
// Derived from the real password so it can never coincide with it, whatever the environment sets.
export const WRONG_PASSWORD = `${DEMO_PASSWORD}-not-the-password`;
export const DEMO_CREDENTIALS: Record<Role, string> = {
  operator: process.env.BENDER_OPERATOR_EMAIL ?? 'operator@hubx.co',
  'ground partner': process.env.BENDER_PARTNER_EMAIL ?? 'rapido@hubx.co',
  customer: process.env.BENDER_CUSTOMER_EMAIL ?? 'ana@hubx.co',
};
export const OPERATOR_NAME = 'Laura Operator';
const OTHER_CUSTOMER_EMAIL = process.env.BENDER_OTHER_CUSTOMER_EMAIL ?? 'andina@hubx.co';
const OTHER_PARTNER_EMAIL = process.env.BENDER_OTHER_PARTNER_EMAIL ?? 'express@hubx.co';
const ASSIGNED_PARTNER_NAME = 'Transportes Rápido';
const NON_PARTNER_ID = '00000000-0000-4000-8000-000000000005';

// "the customer ... is registered" is used by both HU-02 and HU-03. Keep a
// single definition: HU-02 only needs the preloaded demo user, while HU-03 also
// records the id used by its "assign someone who is not a ground partner" case.
Given(/^the customer "([^"]+)" is registered$/, function (this: UpdateWorld, name: string) {
  expect(name, 'registered demo customer').toBe('Distribuciones Andina');
  this.nonPartnerId = NON_PARTNER_ID;
});

export const UPDATE_STAGES = [
  'In flight',
  'At destination airport',
  'Assigned to partner',
  'Out for delivery',
  'Delivered',
] as const;

const NEXT_STAGE: Record<string, string> = {
  Created: 'In flight',
  'In flight': 'At destination airport',
  'At destination airport': 'Assigned to partner',
  'Assigned to partner': 'Out for delivery',
  'Out for delivery': 'Delivered',
};

// Every API fixture creates its own shipment through HU-02's endpoint on the
// gateway. The API generates a fresh random code, so no fixture depends on seed
// shipments.
const FIXTURE_SHIPMENT = {
  origin: 'Bogotá',
  destination: 'Miami',
  flight: 'AV-204',
  weightKg: 100,
} as const;

export function authHeader(world: UpdateWorld): Record<string, string> {
  if (!world.token) throw new Error('No JWT: a "has signed in" step must run first');
  return { Authorization: `Bearer ${world.token}` };
}

export async function signInAs(world: UpdateWorld, role: Role, email = DEMO_CREDENTIALS[role]): Promise<void> {
  const response = await world.api.post('/api/auth/sign-in', {
    data: { email, password: DEMO_PASSWORD },
  });
  expect(response.status(), `HU-01 sign-in for ${email} through the gateway`).toBe(200);
  const body = (await response.json()) as Record<string, unknown>;
  const token = body.token ?? body.accessToken;
  expect(typeof token, `JWT in sign-in response; keys: ${Object.keys(body).join(', ')}`).toBe('string');
  world.token = token as string;
  world.actorRole = role;
}

export async function postUpdate(
  world: UpdateWorld,
  code: string,
  stage: string,
  assignedPartnerId: string | null = null,
): Promise<APIResponse> {
  const response = await world.api.post(`/api/shipments/${encodeURIComponent(code)}/updates`, {
    headers: authHeader(world),
    data: { stage, assignedPartnerId },
  });
  world.response = response;
  if (response.status() === 201) {
    world.lastUpdate = (await response.json()) as UpdateResponse;
  }
  return response;
}

export async function groundPartnerId(world: UpdateWorld, name: string): Promise<string> {
  const response = await world.api.get('/api/ground-partners', { headers: authHeader(world) });
  expect(response.status(), 'GET /api/ground-partners through the gateway').toBe(200);
  const partners = (await response.json()) as Array<{ id: string; name: string }>;
  const partner = partners.find((item) => item.name === name);
  expect(partner, `registered ground partner "${name}"`).toBeDefined();
  return partner!.id;
}

export async function assertError(
  response: APIResponse,
  status: number,
  code: string,
  message: string,
): Promise<void> {
  expect(response.status()).toBe(status);
  const body = (await response.json()) as { error?: { code?: string; message?: string } };
  expect(body.error?.code).toBe(code);
  expect(body.error?.message).toBe(message);
}

export function roleForActor(actor: string): Role {
  const text = actor.toLowerCase();
  if (text.includes('customer')) return 'customer';
  if (
    text.includes('ground partner') ||
    text.includes('the partner') ||
    text.includes('first partner') ||
    text.includes('that partner')
  ) {
    return 'ground partner';
  }
  if (text.includes('operator')) return 'operator';
  throw new Error(`Cannot map actor "${actor}" to a demo role`);
}

export function emailForActor(world: UpdateWorld, actor: string): string {
  const text = actor.toLowerCase();
  // HU-03 and HU-04: "not the one assigned" or "was not assigned" -> the other partner.
  if (text.includes('not the one assigned') || text.includes('was not assigned')) {
    return OTHER_PARTNER_EMAIL;
  }
  // HU-04: "who owns the shipment" -> the fixture owner (OTHER_CUSTOMER_EMAIL by default).
  if (text.includes('who owns')) {
    return world.fixtureCustomerEmail ?? OTHER_CUSTOMER_EMAIL;
  }
  // HU-04: "does not own" -> the other customer (not the fixture owner).
  if (text.includes('does not own')) {
    return world.fixtureCustomerEmail === OTHER_CUSTOMER_EMAIL
      ? DEMO_CREDENTIALS.customer
      : OTHER_CUSTOMER_EMAIL;
  }
  // HU-08: "that partner" is the partner the Given assigned the shipment to.
  if (text === 'that partner') {
    return world.assignedPartnerEmail ?? DEMO_CREDENTIALS['ground partner'];
  }
  // HU-07: "the first partner" and "the partner" map to rapido@hubx.co
  if (text.includes('first partner') || text === 'the partner') {
    return DEMO_CREDENTIALS['ground partner'];
  }
  return DEMO_CREDENTIALS[roleForActor(actor)];
}

// One definition for every "<actor> has signed in" phrasing used by HU-02 and
// HU-03. API scenarios go through the gateway; the HU-02 @e2e scenario uses
// only the browser (role/label locators, no world.api call). In @e2e mode: if
// the browser is already on /dashboard (a previous Given created a shipment),
// check if the session is still the right role; if the user is already signed
// in through /sign-in's redirect, skip re-sign-in.
// The negative lookahead keeps HU-10's "nobody has signed in" (no session) from
// becoming an ambiguous step definition; it is not an actor with a demo role.
Given(/^(?!nobody has signed in$)(.+) has signed in$/, async function (this: UpdateWorld, actor: string) {
  const role = roleForActor(actor);
  const email = emailForActor(this, actor);
  if (this.page) {
    // If already on /dashboard and actorRole matches, the session is already valid; skip.
    const currentUrl = this.ui.url();
    if (currentUrl.includes('/dashboard') && this.actorRole === role) {
      return;
    }
    // Otherwise sign in through the browser (SignIn.tsx redirects to /dashboard when authenticated).
    await this.ui.goto('/sign-in');
    await this.ui.getByLabel(/email/i).fill(email);
    await this.ui.getByLabel(/password/i).fill(DEMO_PASSWORD);
    await this.ui.getByRole('button', { name: /sign in/i }).click();
    await expect(this.ui).toHaveURL(/\/dashboard$/);
    this.actorRole = role;
    return;
  }
  await signInAs(this, role, email);
});

// Prepares a fixture with a brand-new shipment, using only HTTP through the
// gateway: HU-02's creation endpoint for the shipment and HU-03's own endpoint
// to advance it. No direct DB writes and no reuse of the four seed codes, which
// would leave the same shipment out of sequence for later scenarios.
// If partnerEmail is provided, the shipment will be assigned to that partner
// instead of the default rapido@hubx.co.
export async function prepareShipment(
  world: UpdateWorld, 
  stage: string,
  partnerEmail: string = DEMO_CREDENTIALS['ground partner']
): Promise<string> {
  const target = UPDATE_STAGES.indexOf(stage as (typeof UPDATE_STAGES)[number]);
  if (stage !== 'Created' && target < 0) throw new Error(`Unsupported fixture stage "${stage}"`);

  await signInAs(world, 'operator');

  // Distribuciones Andina is a demo customer from migration 0001; the other
  // demo customer is used by the "cannot see" scenario as a non-owner.
  const ownerEmail = OTHER_CUSTOMER_EMAIL;
  const created = await world.api.post('/api/shipments', {
    headers: authHeader(world),
    data: { ...FIXTURE_SHIPMENT, customerEmail: ownerEmail },
  });
  expect(created.status(), 'fixture shipment creation through the gateway').toBe(201);
  const shipment = (await created.json()) as { code: string; stage: string };
  expect(shipment.code, 'fresh fixture shipment code').toMatch(/^HBX-[0-9A-F]{8}$/);
  expect(shipment.stage, 'a new shipment starts in Created').toBe('Created');

  const code = shipment.code;
  world.shipmentCode = code;
  world.fixtureCustomerEmail = ownerEmail;
  world.currentStage = stage;
  world.previousFingerprint = null;
  world.lastUpdate = undefined;
  world.assignedPartnerId = undefined;
  world.assignedPartnerEmail = undefined;

  for (let i = 0; i <= target; i += 1) {
    const next = UPDATE_STAGES[i]!;
    // Created -> Assigned to partner is the operator's turn; only the assigned
    // ground partner may record Out for delivery and Delivered (stage.go).
    const byPartner = next === 'Out for delivery' || next === 'Delivered';
    if (byPartner) {
      expect(world.assignedPartnerId, `partner assigned before "${next}"`).toBeTruthy();
      await signInAs(world, 'ground partner', world.assignedPartnerEmail ?? partnerEmail);
    } else {
      await signInAs(world, 'operator');
    }

    const partnerId = next === 'Assigned to partner'
      ? await groundPartnerId(world, partnerEmail === DEMO_CREDENTIALS['ground partner'] ? ASSIGNED_PARTNER_NAME : 'Logística Express')
      : null;
    const response = await postUpdate(world, code, next, partnerId);
    expect(response.status(), `fixture advance ${code} to ${next} through the gateway`).toBe(201);
    world.previousFingerprint = world.lastUpdate?.fingerprint ?? null;
    if (next === 'Assigned to partner') {
      world.assignedPartnerId = partnerId;
      world.assignedPartnerEmail = partnerEmail;
    }
  }
  return code;
}

// With no shipment-read endpoint in HU-03, the observable proof that a rejected
// attempt left the projection untouched is that the next legitimate update is
// still accepted. The probe runs after the rejection and uses the gateway only.
export async function assertStageUnchanged(world: UpdateWorld): Promise<void> {
  const stage = world.currentStage;
  expect(stage, 'stage prepared by the Given step').toBeDefined();
  const next = NEXT_STAGE[stage!];
  expect(next, `there is a legitimate update after "${stage}"`).toBeDefined();
  const byPartner = stage === 'Assigned to partner' || stage === 'Out for delivery';

  await signInAs(
    world,
    byPartner ? 'ground partner' : 'operator',
    byPartner ? (world.assignedPartnerEmail ?? DEMO_CREDENTIALS['ground partner']) : DEMO_CREDENTIALS.operator,
  );
  const partnerId = next === 'Assigned to partner'
    ? (world.assignedPartnerId ?? (await groundPartnerId(world, ASSIGNED_PARTNER_NAME)))
    : null;
  const probe = await postUpdate(world, world.shipmentCode!, next!, partnerId);
  expect(probe.status(), `projection still at "${stage}": the next legitimate update must be accepted`).toBe(201);
}

// Shared by HU-03 and HU-08: the backlog uses the same sentence. One definition, dispatching on the context:
// HU-08 fixtures set incidentStage and the stage is read back; HU-03 keeps its probe of the next legitimate update.
Then(/^the shipment keeps its stage$/, async function (this: UpdateWorld) {
  if (this.incidentStage === undefined) {
    await assertStageUnchanged(this);
    return;
  }
  const stage = this.incidentStage;
  if (this.page) {
    // @e2e: the shipment's row in the assigned list still shows the same stage.
    const row = this.ui.getByRole('row').filter({ hasText: this.shipmentCode! });
    await expect(row, `row of ${this.shipmentCode} still lists the stage`).toContainText(stage, { timeout: 15_000 });
    return;
  }
  // API: read the stage after the report (GET traceability as the signed-in participant), not only the 201 body.
  const response = await this.api.get(`/api/shipments/${encodeURIComponent(this.shipmentCode!)}/traceability`, {
    headers: authHeader(this),
  });
  expect(response.status(), 'GET traceability after the report').toBe(200);
  const body = (await response.json()) as { stage?: string };
  expect(body.stage, 'shipment stage after the report').toBe(stage);
});

// ---------------------------------------------------------------------------
// Shared steps for HU-04 and HU-05
// ---------------------------------------------------------------------------

Given(/^a shipment has no updates recorded$/, async function (this: UpdateWorld) {
  await prepareShipment(this, 'Created');
});

Then(/^they are told that no shipment exists with that code$/, async function (this: UpdateWorld) {
  expect(this.response, 'HTTP response object').toBeDefined();
  const url = this.response!.url();
  
  // Determine which contract applies based on the endpoint called.
  if (url.includes('/integrity')) {
    // HU-05: flat body {error: "SHIPMENT_NOT_FOUND", message: "No shipment exists with that code"}
    expect(this.response!.status(), 'unknown/invisible shipment (HU-05)').toBe(404);
    const body = (await this.response!.json()) as { error?: string; message?: string };
    expect(body.error, 'error code (HU-05 flat body)').toBe('SHIPMENT_NOT_FOUND');
    expect(body.message, 'error message (HU-05 flat body, no period)').toBe('No shipment exists with that code');
  } else if (url.includes('/traceability')) {
    // HU-04: nested body {error: {code: "SHIPMENT_NOT_FOUND", message: "No shipment exists with that code."}}
    await assertError(this.response!, 404, 'SHIPMENT_NOT_FOUND', 'No shipment exists with that code.');
  } else if (url.includes('/evidence')) {
    // HU-10: flat body {error: "SHIPMENT_NOT_FOUND", message: "No shipment exists with that code"}
    // (no final period, same family as HU-05) and no PDF delivered.
    expect(this.response!.status(), 'unknown/invisible shipment (HU-10)').toBe(404);
    // A non-JSON 404 is the gateway's "route not found": the evidence endpoint is
    // not implemented yet, which is the expected red reason at this phase.
    const contentType = this.response!.headers()['content-type'] ?? '';
    expect(contentType, 'HU-10 404 body must be JSON (a text 404 means the route is missing)').toContain(
      'application/json',
    );
    const body = (await this.response!.json()) as { error?: string; message?: string };
    expect(body.error, 'error code (HU-10 flat body)').toBe('SHIPMENT_NOT_FOUND');
    expect(body.message, 'error message (HU-10 flat body, no period)').toBe('No shipment exists with that code');
    expect(contentType, 'no PDF on a 404').not.toContain('application/pdf');
    const raw = await this.response!.body();
    expect(raw.subarray(0, 5).toString('latin1'), 'error body is not a PDF').not.toBe('%PDF-');
  } else {
    throw new Error(`Step "they are told that no shipment exists with that code" called on unexpected URL: ${url}`);
  }
});

// Shared by HU-06 (stage list) and HU-09 (stage counts): "no shipment exists in the stage ...". In the @empty-db
// pass the database was truncated before the scenario, so the Given only records the stage and signs in. It does
// not call the endpoint under test to verify the precondition.
Given(/^no shipment exists in the stage "([^"]+)"$/, async function (this: UpdateWorld, stage: string) {
  this.targetStage = stage;
  await signInAs(this, 'operator');
});

// Shared by HU-06 (shipments by stage) and HU-07 (assigned shipments): the backlog uses the same sentence. The
// response body of both stories has a `shipments` array, so one definition reads it from whichever response is current.
Then('they see an empty list', async function (this: UpdateWorld) {
  expect(this.response, 'HTTP response object').toBeDefined();
  const route = this.response!.url().includes('/assigned-shipments')
    ? 'GET /api/assigned-shipments'
    : 'GET /api/shipments';
  expect(this.response!.status(), `${route} status`).toBe(200);
  const body = (await this.response!.json()) as { shipments?: unknown[] };
  expect(Array.isArray(body.shipments), `${route}: shipments is an array`).toBe(true);
  expect(body.shipments, `${route}: number of shipments`).toHaveLength(0);
});

// Shared by HU-07 (assigned shipments) and HU-09 (stage counts): the backlog uses the same sentence for a role
// without permission. One definition, or Cucumber reports every use as ambiguous. The refusal carries no data.
Then('they are told they do not have permission to see that information', async function (this: HubxWorld) {
  expect(this.response?.status(), 'role without permission: 403').toBe(403);
  const body = (await this.response!.json()) as Record<string, unknown>;
  expect(body.error, 'error code').toBe('FORBIDDEN');
  expect(body.message, 'error message').toBe('You do not have permission to see that information');
  for (const field of ['stages', 'total', 'shipments']) {
    expect(body, `no ${field} in a refusal`).not.toHaveProperty(field);
  }
});
