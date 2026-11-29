import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminConsole } from '@/components/admin/AdminConsole';

afterEach(() => vi.unstubAllGlobals());

it('exige motivo no modal, atualiza o cadastro e permite consultar a auditoria', async () => {
  const establishment = { id: 'est-1', name: 'Padaria Central', cnpj: '11222333000181', city: 'Uberlândia', state: 'MG', status: 'PENDING' };
  const entry = {
    id: 'audit-1', actorId: 'admin-1', establishmentId: establishment.id, establishmentName: establishment.name,
    action: 'APPROVE_ESTABLISHMENT', previousStatus: 'PENDING', newStatus: 'APPROVED',
    reason: 'Cadastro conferido', createdAt: '2026-11-29T16:00:00Z',
  };
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      expect(JSON.parse(String(options.body))).toEqual({
        establishmentId: establishment.id, action: 'APPROVE_ESTABLISHMENT',
        previousStatus: 'PENDING', reason: entry.reason,
      });
      establishment.status = entry.newStatus;
      return Response.json({ data: entry });
    }
    return Response.json({
      data: { items: url.includes('/audit') ? [entry] : [establishment], hasNext: false },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<AdminConsole />);
  const dialog = screen.getByRole<HTMLDialogElement>('dialog', { hidden: true });
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => {
    dialog.open = false;
    fireEvent(dialog, new Event('close'));
  };

  fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }));
  const modal = within(screen.getByRole('dialog', { name: 'Aprovar estabelecimento' }));
  expect(modal.getByRole('button', { name: 'Aprovar' })).toBeDisabled();
  fireEvent.change(modal.getByLabelText('Motivo da intervenção'), { target: { value: entry.reason } });
  fireEvent.click(modal.getByRole('button', { name: 'Aprovar' }));
  expect(await screen.findByText('Aprovado', { exact: true })).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('tab', { name: 'Auditoria' }));
  expect(await screen.findByText('Pendente → Aprovado')).toBeInTheDocument();
  expect(screen.getByText(entry.reason)).toBeInTheDocument();
});
