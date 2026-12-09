/**
 * Unit tests for incidentService (HU-08).
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { IncidentApiError, reportIncident } from './incidentService';
import * as authService from './authService';

const created = {
  shipmentCode: 'HBX-7F3A9C21',
  description: 'The recipient was not at the address',
  author: { id: 'u-2', name: 'Transportes Rápido', role: 'ground partner' },
  reportedAt: '2026-12-06T10:15:30.123456Z',
  stage: 'Out for delivery',
  message: 'Incident recorded',
};

describe('incidentService.reportIncident', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authService.clearToken();
    authService.setToken('test.jwt.token');
  });

  it('posts the description to /api/shipments/{code}/incidents with the bearer token', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => created });

    const result = await reportIncident('HBX-7F3A9C21', 'The recipient was not at the address');

    expect(result).toEqual(created);
    expect(fetch).toHaveBeenCalledWith(
      '/api/shipments/HBX-7F3A9C21/incidents',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ description: 'The recipient was not at the address' }),
      }),
    );
    const init = (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer test.jwt.token');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('encodes the shipment code in the path', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => created });

    await reportIncident('HBX/../x', 'text');

    expect((fetch as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('/api/shipments/HBX%2F..%2Fx/incidents');
  });

  it.each([
    [400, 'DESCRIPTION_REQUIRED', 'Describe the problem'],
    [400, 'DESCRIPTION_TOO_LONG', 'The description cannot exceed 500 characters'],
    [403, 'NOT_RESPONSIBLE', 'Only the ground partner responsible for the shipment can report incidents'],
    [409, 'SHIPMENT_DELIVERED', 'Incidents are not accepted on delivered shipments'],
  ])('throws IncidentApiError with the server message on %i %s', async (status, error, message) => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status,
      json: async () => ({ error, message }),
    });

    const failure = await reportIncident('HBX-7F3A9C21', 'x').catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(IncidentApiError);
    expect((failure as IncidentApiError).message).toBe(message);
    expect((failure as IncidentApiError).status).toBe(status);
    expect((failure as IncidentApiError).code).toBe(error);
  });

  it('uses a generic message when the error body is not JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError('not json');
      },
    });

    const failure = await reportIncident('HBX-7F3A9C21', 'x').catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(IncidentApiError);
    expect((failure as IncidentApiError).status).toBe(500);
    expect((failure as IncidentApiError).message).toBe('The incident could not be reported');
  });

  it('lets a network failure propagate as a non-API error', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    const failure = await reportIncident('HBX-7F3A9C21', 'x').catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(TypeError);
    expect(failure).not.toBeInstanceOf(IncidentApiError);
  });
});
