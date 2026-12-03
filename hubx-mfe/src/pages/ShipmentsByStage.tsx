/**
 * Shipments by stage page: operator-only list of the shipments in one stage (HU-06).
 */

import { AppShell } from '../components/AppShell';
import { useAuth } from '../contexts/AuthContext';
import { navigateTo } from '../services/navigation';
import { ShipmentsByStageContainer } from '../features/stage-list/ShipmentsByStageContainer';

export function ShipmentsByStagePage() {
  const { signOut } = useAuth();

  const handleSessionExpired = () => {
    signOut();
    navigateTo('/sign-in');
  };

  return (
    <AppShell>
      <ShipmentsByStageContainer onSessionExpired={handleSessionExpired} />
    </AppShell>
  );
}
