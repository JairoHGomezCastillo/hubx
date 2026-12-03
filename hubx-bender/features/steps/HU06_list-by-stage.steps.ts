import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { authHeader, groundPartnerId, postUpdate, signInAs, type UpdateWorld } from './common.steps.ts';

// HU-06 step definitions: List shipments by stage (operator only).
// Every HTTP call goes through the gateway (`world.api`, /api/...). The test database is shared and already holds
// shipments (and on staging, many), so no step asserts an absolute count of the whole table: the scenarios assert
// on the shipments they create (the newest ones, so they head a creation-desc list) or on a baseline read from a
// real endpoint. No seed codes (HBX-SEED-*) are used and nothing writes to the database directly.

const JOURNEY_ORDER = [
  'Created',
  'In flight',
  'At destination airport',
  'Assigned to partner',
  'Out for delivery',
  'Delivered',
];
const PAGE_SIZE = 20;

// Demo customer from migration 0001 (same one the HU-03 fixtures use).
const OWNER_EMAIL = process.env.BENDER_OTHER_CUSTOMER_EMAIL ?? 'andina@hubx.co';
const ASSIGNED_PARTNER_NAME = 'Transportes Rápido';

interface StageListItem {
  code: string;
  stage: string;
  origin: string;
  destination: string;
  flight: string;
  weightKg: number;
  createdAt: string;
}

interface StageListBody {
  stage: string;
  shipments: StageListItem[];
  nextOffset: number | null;
  message: string | null;
}

interface StageListWorld extends UpdateWorld {
  stageList?: StageListBody;
  // Codes in creation order (oldest first), per stage of the "different stages" fixture.
  codesByStage?: Map<string, string[]>;
  // The 45 shipments in "Created", in creation order (oldest first).
  created45?: string[];
}

// GET /api/shipments?stage=...&offset=... through the gateway. The route does not exist in the red phase: the
// response is kept as it is (404/405) and only parsed on 200, so the Then step reports the real status.
async function fetchStageList(world: StageListWorld, stage: string, offset = 0): Promise<void> {
  world.targetStage = stage;
  world.stageList = undefined;
  world.response = await world.api.get(
    `/api/shipments?stage=${encodeURIComponent(stage)}&offset=${offset}`,
    { headers: authHeader(world) },
  );
  if (world.response.status() === 200) {
    world.stageList = (await world.response.json()) as StageListBody;
  }
}

function expectListed(world: StageListWorld, what: string): StageListBody {
  expect(
    world.response?.status(),
    `${what}: GET /api/shipments?stage=... through the gateway must answer 200 (404/405 means the route is missing)`,
  ).toBe(200);
  expect(world.stageList, 'stage list body').toBeDefined();
  return world.stageList!;
}

// Creates one shipment with the operator token already in the world (POST /api/shipments, same body as the
// other fixtures). One sign-in per fixture, never one per shipment.
async function createShipment(world: StageListWorld): Promise<string> {
  const created = await world.api.post('/api/shipments', {
    headers: authHeader(world),
    data: { origin: 'Bogotá', destination: 'Miami', flight: 'AV-204', weightKg: 100, customerEmail: OWNER_EMAIL },
  });
  expect(created.status(), 'fixture shipment creation through the gateway').toBe(201);
  const shipment = (await created.json()) as { code: string; stage: string };
  expect(shipment.code, 'fresh fixture shipment code').toMatch(/^HBX-[0-9A-F]{8}$/);
  expect(shipment.stage, 'a new shipment starts in Created').toBe('Created');
  return shipment.code;
}

// Operator-driven stages only (In flight, At destination airport, Assigned to partner): one operator token is enough.
async function createShipmentInStage(world: StageListWorld, stage: string): Promise<string> {
  const code = await createShipment(world);
  const target = JOURNEY_ORDER.indexOf(stage);
  expect(target, `fixture stage "${stage}" is reachable by the operator`).toBeGreaterThanOrEqual(0);
  expect(target, `fixture stage "${stage}" is reachable by the operator`).toBeLessThanOrEqual(3);
  for (let i = 1; i <= target; i += 1) {
    const next = JOURNEY_ORDER[i]!;
    const partnerId = next === 'Assigned to partner' ? await groundPartnerId(world, ASSIGNED_PARTNER_NAME) : null;
    const response = await postUpdate(world, code, next, partnerId);
    expect(response.status(), `fixture advance ${code} to ${next} through the gateway`).toBe(201);
  }
  return code;
}

// ---------------------------------------------------------------------------
// Givens: fixtures built through the gateway only.
// ---------------------------------------------------------------------------

Given(
  'shipments exist in different stages',
  // About a dozen requests through the gateway, over 30 s against Render on staging (as HU-07 and HU-09).
  { timeout: 180_000 },
  async function (this: StageListWorld) {
    await signInAs(this, 'operator'); // one sign-in, one token
    // Interleaved on purpose: the three "In flight" shipments are not consecutive, so "newest first" is a real check.
    const plan = ['Created', 'In flight', 'At destination airport', 'In flight', 'Assigned to partner', 'In flight'];
    this.codesByStage = new Map();
    for (const stage of plan) {
      const code = await createShipmentInStage(this, stage);
      this.codesByStage.set(stage, [...(this.codesByStage.get(stage) ?? []), code]);
    }
    expect(this.codesByStage.get('In flight'), 'three shipments in "In flight"').toHaveLength(3);
  },
);

Given(
  /^45 shipments exist in the stage "([^"]+)"$/,
  // 45 sequential creations through the gateway: over the default 30 s on staging (as HU-07 #44 and HU-09 #53).
  { timeout: 300_000 },
  async function (this: StageListWorld, stage: string) {
    expect(stage, 'the 45-shipment fixture is built in Created (no update needed)').toBe('Created');
    await signInAs(this, 'operator'); // one sign-in, one token for the 45 creations
    this.created45 = [];
    for (let i = 0; i < 45; i += 1) {
      this.created45.push(await createShipment(this));
    }
    this.targetStage = stage;
  },
);

// ---------------------------------------------------------------------------
// Whens
// ---------------------------------------------------------------------------

When(
  /^the operator asks to see the shipments in the stage "([^"]+)"$/,
  async function (this: StageListWorld, stage: string) {
    if (this.page) {
      // @e2e: through the MFE. Operator is on /dashboard (signed in by the Given step).
      this.targetStage = stage;
      const link = this.ui.getByRole('link', { name: 'Shipments by stage', exact: true });
      // Fails fast and clearly while the MFE view is missing (the Cucumber step timeout is 30 s).
      await expect(link, 'operator dashboard link "Shipments by stage" (missing MFE view)').toBeVisible({
        timeout: 10_000,
      });
      await link.click();
      const region = this.ui.getByRole('region', { name: 'Shipments by stage', exact: true });
      await expect(region).toBeVisible();
      await region.getByRole('combobox', { name: 'Stage' }).selectOption({ label: stage });
      await region.getByRole('button', { name: 'Show shipments' }).click();
      return;
    }
    await fetchStageList(this, stage);
  },
);

When('the operator asks to see the shipments in that stage', async function (this: StageListWorld) {
  expect(this.targetStage, 'a Given step names the stage').toBeDefined();
  await fetchStageList(this, this.targetStage!);
});

When('the operator asks to continue after having seen all 45', async function (this: StageListWorld) {
  expect(this.targetStage, 'a Given step names the stage').toBeDefined();
  // The real end of the stage is read from GET /api/shipments/stage-counts (HU-09), never hard-coded.
  const counts = await this.api.get('/api/shipments/stage-counts', { headers: authHeader(this) });
  expect(counts.status(), 'GET /api/shipments/stage-counts through the gateway (real end of the stage)').toBe(200);
  const body = (await counts.json()) as { stages: Array<{ stage: string; count: number }> };
  const total = body.stages.find((s) => s.stage === this.targetStage)?.count;
  expect(typeof total, `total of "${this.targetStage}" read from stage-counts`).toBe('number');
  expect(total!, 'the 45 shipments created by the Given step are counted').toBeGreaterThanOrEqual(45);
  await fetchStageList(this, this.targetStage!, total!);
});

When(
  /^the (ground partner|customer) tries to see the shipments of a stage$/,
  async function (this: StageListWorld, _role: string) {
    // The token of the Given step is reused. A valid stage, so only the role can explain a refusal.
    await fetchStageList(this, 'Created');
  },
);

// ---------------------------------------------------------------------------
// Thens: "Filter by stage" (API and @e2e)
// ---------------------------------------------------------------------------

Then('they see only the shipments in that stage', async function (this: StageListWorld) {
  const inFlight = this.codesByStage?.get('In flight') ?? [];
  const others = [...(this.codesByStage?.entries() ?? [])]
    .filter(([stage]) => stage !== 'In flight')
    .flatMap(([, codes]) => codes);
  expect(inFlight, 'fixture: in-flight codes').toHaveLength(3);

  if (this.page) {
    const region = this.ui.getByRole('region', { name: 'Shipments by stage', exact: true });
    const table = region.getByRole('table');
    await expect(table).toBeVisible();
    for (const header of [/^Code$/, /^Stage$/, /^Origin$/, /^Destination$/, /^Flight$/, /^Weight/, /^Created$/]) {
      await expect(table.getByRole('columnheader', { name: header })).toBeVisible();
    }
    // Wait until the list is loaded: the newest in-flight shipment of this scenario is in it.
    await expect(table.getByText(inFlight[2]!)).toBeVisible();
    const rows = table.getByRole('row');
    const rowCount = await rows.count();
    expect(rowCount, 'header plus at least the three created shipments').toBeGreaterThanOrEqual(4);
    for (let i = 1; i < rowCount; i += 1) {
      await expect(rows.nth(i).getByRole('cell').nth(1), `stage cell of row ${i}`).toHaveText('In flight');
    }
    for (const code of inFlight) {
      await expect(table.getByText(code), `in-flight ${code} is listed`).toBeVisible();
    }
    for (const code of others) {
      await expect(table.getByText(code), `${code} is in another stage: not listed`).toHaveCount(0);
    }
    return;
  }

  const body = expectListed(this, 'Filter by stage');
  expect(body.stage, 'stage echoed').toBe('In flight');
  expect(body.shipments.length, 'at most 20 per page').toBeLessThanOrEqual(PAGE_SIZE);
  expect(body.shipments.length, 'at least the three created in-flight shipments').toBeGreaterThanOrEqual(3);
  for (const item of body.shipments) {
    expect(item.stage, `stage of ${item.code}`).toBe('In flight');
  }
  const codes = body.shipments.map((s) => s.code);
  for (const code of inFlight) expect(codes, `in-flight ${code} is listed`).toContain(code);
  for (const code of others) expect(codes, `${code} is in another stage: not listed`).not.toContain(code);
});

Then('they see them from the most recently created to the oldest', async function (this: StageListWorld) {
  const inFlight = this.codesByStage?.get('In flight') ?? [];
  const newestFirst = [...inFlight].reverse(); // creation order is oldest first

  if (this.page) {
    const table = this.ui.getByRole('region', { name: 'Shipments by stage', exact: true }).getByRole('table');
    const rows = table.getByRole('row');
    // Row 0 is the header. The three shipments of this scenario were created last, so they head the list.
    for (let i = 0; i < newestFirst.length; i += 1) {
      await expect(rows.nth(i + 1), `row ${i + 1} is ${newestFirst[i]}`).toContainText(newestFirst[i]!);
    }
    return;
  }

  const body = expectListed(this, 'Filter by stage');
  expect(body.shipments.slice(0, newestFirst.length).map((s) => s.code), 'newest first at the top').toEqual(newestFirst);
  const times = body.shipments.map((s) => Date.parse(s.createdAt));
  for (let i = 1; i < times.length; i += 1) {
    expect(times[i]!, `createdAt of item ${i} is not after item ${i - 1}`).toBeLessThanOrEqual(times[i - 1]!);
  }
});

// ---------------------------------------------------------------------------
// Thens: paging
// ---------------------------------------------------------------------------

Then('they see the 20 most recent', function (this: StageListWorld) {
  const body = expectListed(this, 'first page');
  const newest20 = [...this.created45!].reverse().slice(0, PAGE_SIZE);
  expect(body.stage, 'stage echoed').toBe('Created');
  expect(body.shipments, 'exactly 20 items on the first page').toHaveLength(PAGE_SIZE);
  expect(body.shipments.map((s) => s.code), 'the 20 newest of the 45, newest first').toEqual(newest20);
  for (const item of body.shipments) expect(item.stage, `stage of ${item.code}`).toBe('Created');
  expect(body.nextOffset, 'more shipments exist: nextOffset is offset + 20').toBe(PAGE_SIZE);
  expect(body.message, 'no message on a non-empty page').toBeNull();
});

Then('they can continue with the next 20 until they have seen all 45', async function (this: StageListWorld) {
  const expected = [...this.created45!].reverse(); // newest first, 45 codes
  const seen: string[] = this.stageList!.shipments.map((s) => s.code);
  let nextOffset = this.stageList!.nextOffset;
  let pages = 1;
  // Mine are the newest, so they are all seen within three pages; the guard keeps a bad server from looping.
  while (seen.length < expected.length && nextOffset !== null && pages < 10) {
    const offset: number = nextOffset;
    await fetchStageList(this, this.targetStage!, offset);
    const body = expectListed(this, `page at offset ${offset}`);
    expect(body.shipments.length, `page at offset ${offset} has at most 20 items`).toBeLessThanOrEqual(PAGE_SIZE);
    for (const item of body.shipments) expect(item.stage, `stage of ${item.code}`).toBe('Created');
    seen.push(...body.shipments.map((s) => s.code));
    if (body.nextOffset !== null) {
      expect(body.nextOffset, `nextOffset after offset ${offset}`).toBe(offset + PAGE_SIZE);
    }
    nextOffset = body.nextOffset;
    pages += 1;
  }
  expect(seen.length, 'all 45 shipments reached by following nextOffset').toBeGreaterThanOrEqual(expected.length);
  expect(seen.slice(0, expected.length), 'the 45, newest first, no gap and no repeat').toEqual(expected);
  expect(new Set(seen).size, 'no code repeated across pages').toBe(seen.length);
});

// ---------------------------------------------------------------------------
// Thens: empty stage, unknown stage, role without permission
// ---------------------------------------------------------------------------

Then('they are told that there are no shipments in that stage', function (this: StageListWorld) {
  const body = expectListed(this, 'empty stage');
  expect(body.message, 'empty list message').toBe('There are no shipments in that stage');
  expect(body.nextOffset, 'nothing to continue').toBeNull();
});

Then('they are told that this stage does not exist', async function (this: StageListWorld) {
  expect(this.response?.status(), 'unknown stage: 400 (404/405 means the route is missing)').toBe(400);
  const body = (await this.response!.json()) as Record<string, unknown>;
  expect(body.error, 'error code').toBe('INVALID_STAGE');
  expect(body.message, 'error message').toBe('This stage does not exist');
  expect(body, 'no shipments in a refusal').not.toHaveProperty('shipments');
});

Then('they are shown the valid stages', async function (this: StageListWorld) {
  const body = (await this.response!.json()) as Record<string, unknown>;
  expect(body.validStages, 'the six valid stages in journey order').toEqual(JOURNEY_ORDER);
});

Then('they are told they do not have permission to see that list', async function (this: StageListWorld) {
  expect(this.response?.status(), 'role without permission: 403 (404/405 means the route is missing)').toBe(403);
  const body = (await this.response!.json()) as Record<string, unknown>;
  expect(body.error, 'error code').toBe('FORBIDDEN');
  expect(body.message, 'error message').toBe('You do not have permission to see that list');
  expect(body, 'no shipments in a refusal').not.toHaveProperty('shipments');
});
