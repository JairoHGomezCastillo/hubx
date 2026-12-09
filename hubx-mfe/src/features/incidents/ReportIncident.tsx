/**
 * ReportIncident (HU-08): form to report an incident on one shipment.
 * The counter counts trimmed Unicode code points, like the server (no maxLength: it counts UTF-16 units).
 * The server is authoritative: its message is shown on 400/403/409.
 */

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { IncidentApiError } from '../../services/incidentService';
import type { IncidentReport } from '../../services/incidentService';

export const MAX_DESCRIPTION_LENGTH = 500;

export interface ReportIncidentProps {
  shipmentCode: string;
  onReportIncident: (code: string, description: string) => Promise<IncidentReport>;
  onSessionExpired: () => void;
  onClose: () => void;
}

type SubmitState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'success'; incident: IncidentReport }
  | { kind: 'failure'; message: string };

export function countCharacters(text: string): number {
  return [...text.trim()].length;
}

export function formatReportedAt(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`
  );
}

function ReportIncident({ shipmentCode, onReportIncident, onSessionExpired, onClose }: ReportIncidentProps) {
  const [description, setDescription] = useState('');
  const [state, setState] = useState<SubmitState>({ kind: 'idle' });
  const ids = useId();
  const textareaId = `${ids}-description`;
  const counterId = `${ids}-counter`;

  const count = countCharacters(description);
  const tooLong = count > MAX_DESCRIPTION_LENGTH;
  const empty = count === 0;
  const submitting = state.kind === 'submitting';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (empty || tooLong || submitting) {
      return;
    }
    setState({ kind: 'submitting' });
    try {
      const incident = await onReportIncident(shipmentCode, description);
      setState({ kind: 'success', incident });
    } catch (error) {
      if (error instanceof IncidentApiError) {
        setState({ kind: 'failure', message: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : '';
      if (/expired|unauthorized/i.test(message)) {
        onSessionExpired();
        return;
      }
      setState({
        kind: 'failure',
        message: 'The incident could not be reported. Check your connection and try again.',
      });
    }
  };

  if (state.kind === 'success') {
    const { incident } = state;
    return (
      <div className="panel">
        <p className="message" data-tone="good" role="status">
          <strong>{incident.message}</strong>
          <br />
          Shipment {incident.shipmentCode}
          <br />
          Reported by {incident.author.name} on {formatReportedAt(incident.reportedAt)}
          <br />
          <span style={{ whiteSpace: 'pre-wrap' }}>{incident.description}</span>
        </p>
        <button type="button" className="button button-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    );
  }

  return (
    <form className="panel" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <h3>{`New incident for ${shipmentCode}`}</h3>

      <label htmlFor={textareaId}>Description</label>
      <textarea
        id={textareaId}
        rows={4}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        aria-describedby={counterId}
        aria-invalid={tooLong}
      />
      <p id={counterId} className="message" data-tone={tooLong ? 'bad' : undefined}>
        {count}/{MAX_DESCRIPTION_LENGTH}
      </p>
      {tooLong && (
        <p className="message" data-tone="bad">
          The description cannot exceed {MAX_DESCRIPTION_LENGTH} characters
        </p>
      )}

      {state.kind === 'failure' && (
        <p className="message" data-tone="bad" role="alert">
          {state.message}
        </p>
      )}

      <div className="actions">
        <button type="submit" className="button" disabled={empty || tooLong || submitting}>
          Report incident
        </button>
        <button type="button" className="button button-secondary" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default ReportIncident;
