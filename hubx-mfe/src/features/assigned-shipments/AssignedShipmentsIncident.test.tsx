/**
 * HU-08: the "Report incident" action on each row of the assigned shipments list.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AssignedShipments from './AssignedShipments';
import type { AssignedShipmentsResponse } from '../../services/shipmentService';

const data: AssignedShipmentsResponse = {
  shipments: [
    {
      code: 'HBX-AAAA0001',
      stage: 'Assigned to partner',
      origin: 'Bogotá',
      destination: 'Miami',
      flight: 'AV-204',
      weightKg: 120,
      assignedAt: '2026-11-24T10:15:30Z',
    },
    {
      code: 'HBX-BBBB0002',
      stage: 'Out for delivery',
      origin: 'Cali',
      destination: 'Boston',
      flight: 'AV-300',
      weightKg: 80,
      assignedAt: '2026-11-25T08:00:00Z',
    },
  ],
  nextOffset: null,
  message: null,
};

function setup() {
  const render_ = vi.fn((code: string, close: () => void) => (
    <form aria-label={`form ${code}`}>
      <button type="button" onClick={close}>
        Close form
      </button>
    </form>
  ));
  render(
    <AssignedShipments
      onLoadAssignedShipments={vi.fn().mockResolvedValue(data)}
      onSessionExpired={vi.fn()}
      renderReportIncident={render_}
    />,
  );
  return render_;
}

describe('AssignedShipments report incident action', () => {
  it('shows a Report incident button in every shipment row', async () => {
    setup();
    await screen.findByRole('table');

    for (const code of ['HBX-AAAA0001', 'HBX-BBBB0002']) {
      const row = screen.getByRole('row', { name: new RegExp(code) });
      expect(within(row).getByRole('button', { name: /report incident/i })).toBeInTheDocument();
    }
  });

  it('opens the form for the chosen shipment outside the rows and closes it', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole('table');

    const row = screen.getByRole('row', { name: /HBX-BBBB0002/ });
    await user.click(within(row).getByRole('button', { name: /report incident/i }));

    const form = screen.getByRole('form', { name: 'form HBX-BBBB0002' });
    expect(form.closest('tr')).toBeNull();
    expect(screen.getAllByRole('row', { name: /HBX-BBBB0002/ })).toHaveLength(1);
    expect(within(row).getByText('Out for delivery')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close form' }));
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('shows no action when no incident form is wired (HU-07 behavior)', async () => {
    render(<AssignedShipments onLoadAssignedShipments={vi.fn().mockResolvedValue(data)} onSessionExpired={vi.fn()} />);
    await screen.findByRole('table');

    expect(screen.queryByRole('button', { name: /report incident/i })).not.toBeInTheDocument();
  });
});
