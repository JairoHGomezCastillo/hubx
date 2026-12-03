/**
 * Unit tests for stageListService.
 * GET /api/shipments?stage=&offset= through the gateway (HU-06).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as stageListService from './stageListService';
import * as authService from './authService';

const VALID_STAGES = [
  'Created',
  'In flight',
  'At destination airport',
  'Assigned to partner',
  'Out for delivery',
  'Delivered',
];

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('stageListService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authService.setToken('mock.jwt.token');
  });

  it('sends GET /api/shipments with the encoded stage and offset and the bearer token', async () => {
    const body = {
      stage: 'In flight',
      shipments: [
        {
          code: 'HBX-7F3A9C21',
          stage: 'In flight',
          origin: 'Bogotá',
          destination: 'Miami',
          flight: 'AV-204',
          weightKg: 120,
          createdAt: '2026-12-02T10:15:30.123456Z',
        },
      ],
      nextOffset: 20,
      message: null,
    };
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, body));

    const result = await stageListService.getShipmentsByStage('In flight', 0);

    expect(result).toEqual({ kind: 'success', data: body });
    expect(fetch).toHaveBeenCalledWith(
      '/api/shipments?stage=In%20flight&offset=0',
      expect.objectContaining({ method: 'GET' }),
    );
    const headers = (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer mock.jwt.token');
  });

  it('passes the requested offset', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { stage: 'Created', shipments: [], nextOffset: null, message: 'x' }));

    await stageListService.getShipmentsByStage('Created', 40);

    expect((fetch as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('/api/shipments?stage=Created&offset=40');
  });

  it('returns success with the API message for an empty group', async () => {
    const body = {
      stage: 'Delivered',
      shipments: [],
      nextOffset: null,
      message: 'There are no shipments in that stage',
    };
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, body));

    const result = await stageListService.getShipmentsByStage('Delivered', 0);

    expect(result).toEqual({ kind: 'success', data: body });
  });

  it('returns forbidden with the API message on 403', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(403, { error: 'FORBIDDEN', message: 'You do not have permission to see that list' }),
    );

    const result = await stageListService.getShipmentsByStage('Created', 0);

    expect(result).toEqual({ kind: 'forbidden', message: 'You do not have permission to see that list' });
  });

  it('returns invalid-stage with the message and the valid stages on 400 INVALID_STAGE', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(400, {
        error: 'INVALID_STAGE',
        message: 'This stage does not exist',
        validStages: VALID_STAGES,
      }),
    );

    const result = await stageListService.getShipmentsByStage('Nope', 0);

    expect(result).toEqual({
      kind: 'invalid-stage',
      message: 'This stage does not exist',
      validStages: VALID_STAGES,
    });
  });

  it('returns invalid-request with the API message on 400 INVALID_REQUEST', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(400, {
        error: 'INVALID_REQUEST',
        message: 'The offset must be a whole number between 0 and 100000',
      }),
    );

    const result = await stageListService.getShipmentsByStage('Created', 999999);

    expect(result).toEqual({
      kind: 'invalid-request',
      message: 'The offset must be a whole number between 0 and 100000',
    });
  });

  it('returns session-expired on 401 once the token is cleared', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(401, { error: 'UNAUTHORIZED', message: 'Session expired. Please sign in again.' }),
    );

    const result = await stageListService.getShipmentsByStage('Created', 0);

    expect(result).toEqual({ kind: 'session-expired' });
    expect(authService.getToken()).toBeNull();
  });

  it('returns error on a 500 response', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(500, { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' }),
    );

    const result = await stageListService.getShipmentsByStage('Created', 0);

    expect(result).toEqual({ kind: 'error' });
  });

  it('returns error when there is no response', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

    const result = await stageListService.getShipmentsByStage('Created', 0);

    expect(result).toEqual({ kind: 'error' });
  });
});
