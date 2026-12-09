/**
 * Incident service (HU-08): report an incident on an assigned shipment.
 * All calls go through the gateway at /api.
 */

import { fetchWithAuth } from './httpClient';

export interface IncidentReport {
  shipmentCode: string;
  description: string;
  author: { id: string; name: string; role: string };
  reportedAt: string;
  stage: string;
  message: string;
}

/** An HTTP error answered by the server (flat body {error, message}). A missing response is not this error. */
export class IncidentApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'IncidentApiError';
    this.status = status;
    this.code = code;
  }
}

interface ErrorBody {
  error?: unknown;
  message?: unknown;
}

/**
 * Report an incident on a shipment.
 *
 * @throws IncidentApiError with the server message on 400/403/409/5xx
 * @throws Error on 401 (the HTTP client already redirected to sign-in) or when there is no response
 */
export async function reportIncident(code: string, description: string): Promise<IncidentReport> {
  const response = await fetchWithAuth(`/api/shipments/${encodeURIComponent(code)}/incidents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as ErrorBody | null;
    const message =
      typeof body?.message === 'string' && body.message !== '' ? body.message : 'The incident could not be reported';
    const errorCode = typeof body?.error === 'string' ? body.error : undefined;
    throw new IncidentApiError(message, response.status, errorCode);
  }

  return (await response.json()) as IncidentReport;
}
