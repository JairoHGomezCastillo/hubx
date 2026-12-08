/**
 * Container for AssignedShipments: wires the component to the shipmentService and, for HU-08, to the incident form.
 */

import { listAssignedShipments } from '../../services/shipmentService';
import { ReportIncidentContainer } from '../incidents/ReportIncidentContainer';
import AssignedShipments from './AssignedShipments';

interface AssignedShipmentsContainerProps {
  onSessionExpired: () => void;
}

export function AssignedShipmentsContainer({ onSessionExpired }: AssignedShipmentsContainerProps) {
  return (
    <AssignedShipments
      onLoadAssignedShipments={listAssignedShipments}
      onSessionExpired={onSessionExpired}
      renderReportIncident={(shipmentCode, close) => (
        <ReportIncidentContainer shipmentCode={shipmentCode} onSessionExpired={onSessionExpired} onClose={close} />
      )}
    />
  );
}
