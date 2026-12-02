/**
 * Unit tests for the ShipmentsByStage view (HU-06).
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ShipmentsByStage from './ShipmentsByStage';
import type { StageListOutcome, StageListResponse } from '../../services/stageListService';

const STAGES = [
  'Created',
  'In flight',
  'At destination airport',
  'Assigned to partner',
  'Out for delivery',
  'Delivered',
];

function item(code: string, stage = 'In flight') {
  return {
    code,
    stage,
    origin: 'Bogotá',
    destination: 'Miami',
    flight: 'AV-204',
    weightKg: 120,
    createdAt: '2026-12-02T10:15:30.123456Z',
  };
}

function page(shipments: StageListResponse['shipments'], nextOffset: number | null, message: string | null = null) {
  const outcome: StageListOutcome = {
    kind: 'success',
    data: { stage: 'In flight', shipments, nextOffset, message },
  };
  return outcome;
}

function region() {
  return screen.getByRole('region', { name: 'Shipments by stage' });
}

async function showStage(stage: string) {
  const user = userEvent.setup();
  await user.selectOptions(within(region()).getByRole('combobox', { name: 'Stage' }), stage);
  await user.click(within(region()).getByRole('button', { name: 'Show shipments' }));
  return user;
}

describe('ShipmentsByStage', () => {
  it('renders the region, the stage selector with the six stages and the button, and loads nothing yet', () => {
    const onLoad = vi.fn();
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    const options = within(within(region()).getByRole('combobox', { name: 'Stage' })).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(STAGES);
    expect(within(region()).getByRole('button', { name: 'Show shipments' })).toBeInTheDocument();
    expect(within(region()).queryByRole('table')).not.toBeInTheDocument();
    expect(onLoad).not.toHaveBeenCalled();
  });

  it('loads the chosen stage from offset 0 and shows the table in the order returned', async () => {
    const onLoad = vi.fn().mockResolvedValue(page([item('HBX-00000003'), item('HBX-00000002'), item('HBX-00000001')], null));
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    await showStage('In flight');

    const table = await within(region()).findByRole('table');
    expect(onLoad).toHaveBeenCalledWith('In flight', 0);
    for (const header of [/^Code$/, /^Stage$/, /^Origin$/, /^Destination$/, /^Flight$/, /^Weight/, /^Created$/]) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent('HBX-00000003');
    expect(rows[2]).toHaveTextContent('HBX-00000002');
    expect(rows[3]).toHaveTextContent('HBX-00000001');
    expect(within(rows[1]).getAllByRole('cell')[1]).toHaveTextContent('In flight');
    expect(within(table).getByText('HBX-00000003')).toBeInTheDocument();
  });

  it('shows "Next 20" only while nextOffset is not null and loads the next group', async () => {
    const onLoad = vi
      .fn()
      .mockResolvedValueOnce(page([item('HBX-00000002')], 20))
      .mockResolvedValueOnce(page([item('HBX-00000001')], null));
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    const user = await showStage('In flight');
    const next = await within(region()).findByRole('button', { name: 'Next 20' });
    await user.click(next);

    await waitFor(() => expect(within(region()).getAllByRole('row')).toHaveLength(3));
    expect(onLoad).toHaveBeenLastCalledWith('In flight', 20);
    expect(within(region()).queryByRole('button', { name: 'Next 20' })).not.toBeInTheDocument();
  });

  it('shows the API message for an empty group and no table', async () => {
    const onLoad = vi.fn().mockResolvedValue(page([], null, 'There are no shipments in that stage'));
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    await showStage('Delivered');

    expect(await within(region()).findByText('There are no shipments in that stage')).toBeInTheDocument();
    expect(within(region()).queryByRole('table')).not.toBeInTheDocument();
    expect(within(region()).queryByRole('button', { name: 'Next 20' })).not.toBeInTheDocument();
  });

  it('shows the API message for 403 and no table', async () => {
    const onLoad = vi
      .fn()
      .mockResolvedValue({ kind: 'forbidden', message: 'You do not have permission to see that list' } as StageListOutcome);
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    await showStage('Created');

    expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission to see that list');
    expect(within(region()).queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the API message and the valid stages for INVALID_STAGE and no table', async () => {
    const onLoad = vi.fn().mockResolvedValue({
      kind: 'invalid-stage',
      message: 'This stage does not exist',
      validStages: STAGES,
    } as StageListOutcome);
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    await showStage('Created');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This stage does not exist');
    expect(alert).toHaveTextContent(STAGES.join(', '));
    expect(within(region()).queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the API message for INVALID_REQUEST', async () => {
    const onLoad = vi.fn().mockResolvedValue({
      kind: 'invalid-request',
      message: 'The offset must be a whole number between 0 and 100000',
    } as StageListOutcome);
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    await showStage('Created');

    expect(await screen.findByRole('alert')).toHaveTextContent('The offset must be a whole number');
  });

  it('shows a generic failure message on error', async () => {
    const onLoad = vi.fn().mockResolvedValue({ kind: 'error' } as StageListOutcome);
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    await showStage('Created');

    expect(await screen.findByRole('alert')).toHaveTextContent('The shipments could not be loaded. Please try again.');
    expect(within(region()).queryByRole('table')).not.toBeInTheDocument();
  });

  it('calls onSessionExpired when the session expired', async () => {
    const onLoad = vi.fn().mockResolvedValue({ kind: 'session-expired' } as StageListOutcome);
    const onExpired = vi.fn();
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={onExpired} />);

    await showStage('Created');

    await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
  });

  it('replaces the previous list when another stage is shown', async () => {
    const onLoad = vi
      .fn()
      .mockResolvedValueOnce(page([item('HBX-0000000A')], null))
      .mockResolvedValueOnce(page([item('HBX-0000000B', 'Delivered')], null));
    render(<ShipmentsByStage onLoadStage={onLoad} onSessionExpired={vi.fn()} />);

    await showStage('In flight');
    await within(region()).findByText('HBX-0000000A');
    await showStage('Delivered');

    await within(region()).findByText('HBX-0000000B');
    expect(within(region()).queryByText('HBX-0000000A')).not.toBeInTheDocument();
    expect(onLoad).toHaveBeenLastCalledWith('Delivered', 0);
  });
});
