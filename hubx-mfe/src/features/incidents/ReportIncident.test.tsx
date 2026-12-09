/**
 * Unit tests for ReportIncident (HU-08).
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ReportIncident, { countCharacters } from './ReportIncident';
import { IncidentApiError } from '../../services/incidentService';
import type { IncidentReport } from '../../services/incidentService';

const report: IncidentReport = {
  shipmentCode: 'HBX-7F3A9C21',
  description: 'The recipient was not at the address',
  author: { id: 'u-2', name: 'Transportes Rápido', role: 'ground partner' },
  reportedAt: '2026-12-06T10:15:30.123456Z',
  stage: 'Out for delivery',
  message: 'Incident recorded',
};

function setup(onReportIncident = vi.fn().mockResolvedValue(report)) {
  const onSessionExpired = vi.fn();
  const onClose = vi.fn();
  render(
    <ReportIncident
      shipmentCode="HBX-7F3A9C21"
      onReportIncident={onReportIncident}
      onSessionExpired={onSessionExpired}
      onClose={onClose}
    />,
  );
  return { onReportIncident, onSessionExpired, onClose };
}

describe('ReportIncident', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('counts trimmed Unicode code points, not UTF-16 units', () => {
    expect(countCharacters('  ñandú  ')).toBe(5);
    expect(countCharacters('😀😀')).toBe(2);
    expect('😀😀'.length).toBe(4);
  });

  it('renders a labelled Description textbox, a counter and a submit button inside a form', () => {
    setup();

    const textbox = screen.getByRole('textbox', { name: 'Description' });
    expect(textbox.closest('form')).not.toBeNull();
    expect(screen.getByText('0/500')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report incident' })).toBeDisabled();
    expect(textbox).not.toHaveAttribute('maxlength');
  });

  it('updates the counter with the trimmed code points', async () => {
    const user = userEvent.setup();
    setup();

    await user.type(screen.getByRole('textbox', { name: 'Description' }), '  😀ñ  ');

    expect(screen.getByText('2/500')).toBeInTheDocument();
  });

  it('keeps submit disabled for whitespace only and enables it with text', async () => {
    const user = userEvent.setup();
    setup();
    const textbox = screen.getByRole('textbox', { name: 'Description' });
    const submit = screen.getByRole('button', { name: 'Report incident' });

    await user.type(textbox, '   ');
    expect(submit).toBeDisabled();

    await user.type(textbox, 'Damaged box');
    expect(submit).toBeEnabled();
  });

  it('allows exactly 500 characters and blocks 501 with the contract message', () => {
    setup();
    const textbox = screen.getByRole('textbox', { name: 'Description' });
    const submit = screen.getByRole('button', { name: 'Report incident' });

    fireEvent.change(textbox, { target: { value: 'ñ'.repeat(500) } });
    expect(screen.getByText('500/500')).toBeInTheDocument();
    expect(submit).toBeEnabled();

    fireEvent.change(textbox, { target: { value: 'ñ'.repeat(501) } });
    expect(screen.getByText('501/500')).toBeInTheDocument();
    expect(submit).toBeDisabled();
    expect(screen.getByText('The description cannot exceed 500 characters')).toBeInTheDocument();
  });

  it('counts multi-unit characters as one so 500 emoji are accepted', () => {
    setup();

    fireEvent.change(screen.getByRole('textbox', { name: 'Description' }), { target: { value: '😀'.repeat(500) } });

    expect(screen.getByText('500/500')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Report incident' })).toBeEnabled();
  });

  it('submits the description and shows the incident, author and date in a status', async () => {
    const user = userEvent.setup();
    const { onReportIncident } = setup();

    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'The recipient was not at the address');
    await user.click(screen.getByRole('button', { name: 'Report incident' }));

    expect(onReportIncident).toHaveBeenCalledWith('HBX-7F3A9C21', 'The recipient was not at the address');
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Incident recorded');
    expect(status).toHaveTextContent('Transportes Rápido');
    expect(status).toHaveTextContent('2026-12-06 10:15 UTC');
    expect(status).toHaveTextContent('The recipient was not at the address');
  });

  it('renders the description as text, never as HTML', async () => {
    const user = userEvent.setup();
    const hostile = '<img src=x onerror=alert(1)>';
    setup(vi.fn().mockResolvedValue({ ...report, description: hostile }));

    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'x');
    await user.click(screen.getByRole('button', { name: 'Report incident' }));

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(hostile);
    expect(status.querySelector('img')).toBeNull();
  });

  it.each([
    ['Describe the problem'],
    ['Only the ground partner responsible for the shipment can report incidents'],
    ['Incidents are not accepted on delivered shipments'],
  ])('shows the server message "%s" in an alert and keeps the text', async (message) => {
    const user = userEvent.setup();
    setup(vi.fn().mockRejectedValue(new IncidentApiError(message, 400, 'X')));

    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Damaged');
    await user.click(screen.getByRole('button', { name: 'Report incident' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue('Damaged');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('tells apart a missing response from an HTTP error', async () => {
    const user = userEvent.setup();
    setup(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Damaged');
    await user.click(screen.getByRole('button', { name: 'Report incident' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/check your connection/i);
  });

  it('calls onSessionExpired when the session expired', async () => {
    const user = userEvent.setup();
    const { onSessionExpired } = setup(vi.fn().mockRejectedValue(new Error('Session expired. Please sign in again.')));

    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Damaged');
    await user.click(screen.getByRole('button', { name: 'Report incident' }));

    await vi.waitFor(() => expect(onSessionExpired).toHaveBeenCalled());
  });

  it('closes with Cancel', async () => {
    const user = userEvent.setup();
    const { onClose } = setup();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalled();
  });
});
