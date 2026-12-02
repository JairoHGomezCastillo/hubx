/**
 * ShipmentsByStage: operator view of the shipments in one stage, newest first, 20 at a time (HU-06).
 */

import { useState } from 'react';
import type { StageListItem, StageListOutcome } from '../../services/stageListService';

export interface ShipmentsByStageProps {
  onLoadStage: (stage: string, offset: number) => Promise<StageListOutcome>;
  onSessionExpired: () => void;
}

const STAGES = [
  'Created',
  'In flight',
  'At destination airport',
  'Assigned to partner',
  'Out for delivery',
  'Delivered',
];

type ViewState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; stage: string; shipments: StageListItem[]; nextOffset: number | null; message: string | null }
  | { kind: 'refused'; message: string; validStages: string[] }
  | { kind: 'error' };

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function ShipmentsByStage({ onLoadStage, onSessionExpired }: ShipmentsByStageProps) {
  const [selected, setSelected] = useState<string>(STAGES[0]);
  const [state, setState] = useState<ViewState>({ kind: 'idle' });
  const [loadingMore, setLoadingMore] = useState(false);

  const load = async (stage: string, offset: number, previous: StageListItem[]) => {
    const outcome = await onLoadStage(stage, offset);
    switch (outcome.kind) {
      case 'success':
        setState({
          kind: 'loaded',
          stage,
          shipments: [...previous, ...outcome.data.shipments],
          nextOffset: outcome.data.nextOffset,
          message: outcome.data.message,
        });
        break;
      case 'forbidden':
      case 'invalid-request':
        setState({ kind: 'refused', message: outcome.message, validStages: [] });
        break;
      case 'invalid-stage':
        setState({ kind: 'refused', message: outcome.message, validStages: outcome.validStages });
        break;
      case 'session-expired':
        onSessionExpired();
        break;
      default:
        setState({ kind: 'error' });
    }
  };

  const handleShow = async () => {
    setState({ kind: 'loading' });
    await load(selected, 0, []);
  };

  const handleNext = async () => {
    if (state.kind !== 'loaded' || state.nextOffset === null || loadingMore) return;
    setLoadingMore(true);
    try {
      await load(state.stage, state.nextOffset, state.shipments);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="shipments-by-stage-heading">
      <h2 id="shipments-by-stage-heading">Shipments by stage</h2>

      <div className="field">
        <label htmlFor="shipments-by-stage-select">Stage</label>
        <select
          id="shipments-by-stage-select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          {STAGES.map((stage) => (
            <option key={stage} value={stage}>
              {stage}
            </option>
          ))}
        </select>
      </div>
      <button type="button" className="button" onClick={() => void handleShow()} disabled={state.kind === 'loading'}>
        Show shipments
      </button>

      {state.kind === 'loading' && <p className="message">Loading shipments…</p>}

      {state.kind === 'refused' && (
        <div className="message" data-tone="bad" role="alert">
          <p>{state.message}</p>
          {state.validStages.length > 0 && <p>Valid stages: {state.validStages.join(', ')}</p>}
        </div>
      )}

      {state.kind === 'error' && (
        <p className="message" data-tone="bad" role="alert">
          The shipments could not be loaded. Please try again.
        </p>
      )}

      {state.kind === 'loaded' && state.shipments.length === 0 && (
        <p className="message">{state.message ?? 'There are no shipments in that stage'}</p>
      )}

      {state.kind === 'loaded' && state.shipments.length > 0 && (
        <>
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Stage</th>
                <th>Origin</th>
                <th>Destination</th>
                <th>Flight</th>
                <th>Weight (kg)</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {state.shipments.map((shipment) => (
                <tr key={shipment.code}>
                  <td>{shipment.code}</td>
                  <td>{shipment.stage}</td>
                  <td>{shipment.origin}</td>
                  <td>{shipment.destination}</td>
                  <td>{shipment.flight}</td>
                  <td>{shipment.weightKg}</td>
                  <td>{formatDate(shipment.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {state.nextOffset !== null && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void handleNext()}
              disabled={loadingMore}
            >
              Next 20
            </button>
          )}
        </>
      )}
    </section>
  );
}
