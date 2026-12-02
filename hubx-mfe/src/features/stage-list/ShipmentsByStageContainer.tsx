/**
 * Wires ShipmentsByStage to the stageListService.
 */

import { getShipmentsByStage } from '../../services/stageListService';
import ShipmentsByStage from './ShipmentsByStage';

interface ShipmentsByStageContainerProps {
  onSessionExpired: () => void;
}

export function ShipmentsByStageContainer({ onSessionExpired }: ShipmentsByStageContainerProps) {
  return <ShipmentsByStage onLoadStage={getShipmentsByStage} onSessionExpired={onSessionExpired} />;
}
