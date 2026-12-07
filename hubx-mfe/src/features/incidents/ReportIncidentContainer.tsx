/**
 * Container for ReportIncident: wires the form to the incidentService.
 */

import { reportIncident } from '../../services/incidentService';
import ReportIncident from './ReportIncident';

interface ReportIncidentContainerProps {
  shipmentCode: string;
  onSessionExpired: () => void;
  onClose: () => void;
}

export function ReportIncidentContainer({ shipmentCode, onSessionExpired, onClose }: ReportIncidentContainerProps) {
  return (
    <ReportIncident
      shipmentCode={shipmentCode}
      onReportIncident={reportIncident}
      onSessionExpired={onSessionExpired}
      onClose={onClose}
    />
  );
}
