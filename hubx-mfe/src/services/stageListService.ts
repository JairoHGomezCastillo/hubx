/**
 * Stage list service: shipments in one stage, newest first, 20 at a time (HU-06).
 * Calls GET /api/shipments?stage=&offset= through the gateway.
 */

import { fetchWithAuth } from './httpClient';
import * as authService from './authService';

export interface StageListItem {
  code: string;
  stage: string;
  origin: string;
  destination: string;
  flight: string;
  weightKg: number;
  createdAt: string;
}

export interface StageListResponse {
  stage: string;
  shipments: StageListItem[];
  nextOffset: number | null;
  message: string | null;
}

export type StageListOutcome =
  | { kind: 'success'; data: StageListResponse }
  | { kind: 'forbidden'; message: string }
  | { kind: 'invalid-stage'; message: string; validStages: string[] }
  | { kind: 'invalid-request'; message: string }
  | { kind: 'session-expired' }
  | { kind: 'error' };

interface ErrorBody {
  error?: string;
  message?: string;
  validStages?: string[];
}

const FORBIDDEN_FALLBACK = 'You do not have permission to see that list';
const INVALID_STAGE_FALLBACK = 'This stage does not exist';
const INVALID_REQUEST_FALLBACK = 'The offset must be a whole number between 0 and 100000';

async function readErrorBody(response: Response): Promise<ErrorBody> {
  try {
    return (await response.json()) as ErrorBody;
  } catch {
    return {};
  }
}

/**
 * List the shipments in a stage (operator-only).
 *
 * @param stage - exact stage name
 * @param offset - 0 for the first group, then the nextOffset of the previous response
 */
export async function getShipmentsByStage(stage: string, offset: number): Promise<StageListOutcome> {
  const hadToken = authService.getToken() !== null;
  const url = `/api/shipments?stage=${encodeURIComponent(stage)}&offset=${offset}`;

  try {
    const response = await fetchWithAuth(url, { method: 'GET' });

    if (!response.ok) {
      if (response.status === 403) {
        const body = await readErrorBody(response);
        return { kind: 'forbidden', message: body.message ?? FORBIDDEN_FALLBACK };
      }
      if (response.status === 400) {
        const body = await readErrorBody(response);
        if (body.error === 'INVALID_STAGE') {
          return {
            kind: 'invalid-stage',
            message: body.message ?? INVALID_STAGE_FALLBACK,
            validStages: Array.isArray(body.validStages) ? body.validStages : [],
          };
        }
        if (body.error === 'INVALID_REQUEST') {
          return { kind: 'invalid-request', message: body.message ?? INVALID_REQUEST_FALLBACK };
        }
      }
      return { kind: 'error' };
    }

    const data = (await response.json()) as StageListResponse;
    return { kind: 'success', data };
  } catch {
    // fetchWithAuth throws after handling 401 by clearing the token
    if (hadToken && authService.getToken() === null) {
      return { kind: 'session-expired' };
    }
    return { kind: 'error' };
  }
}
