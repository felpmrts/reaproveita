import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminConsole } from '@/components/admin/AdminConsole';

describe('AdminConsole - revisão de estabelecimentos e gestão de administradores', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setupDialogPolyfill() {
    const dialog = screen.getByRole<HTMLDialogElement>('dialog', { hidden: true });
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
      fireEvent(dialog, new Event('close'));
    };
  }

  it('filtra por status, exibe detalhes e permite rejeitar um estabelecimento pendente', async () => {
    const pendingEst = {
      id: 'est-pending',
      name: 'Mercado Aurora',
      cnpj: '11222333000181',
      email: 'contato@aurora.com',
      phone: '34999991111',
      zipCode: '38400100',
      street: 'Av. Floriano Peixoto',
      number: '500',
      neighborhood: 'Centro',
      city: 'Uberlândia',
      state: 'MG',
      latitude: -18.9186,
      longitude: -48.2772,
      status: 'PENDING',
      reviewNotes: null,
    };

    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/admin/operations' && options?.method === 'POST') {
        const body = JSON.parse(String(options.body));
        expect(body).toEqual({
          establishmentId: 'est-pending',
          action: 'REJECT_ESTABLISHMENT',
          previousStatus: 'PENDING',
          reason: 'CNPJ divergente do cartão',
        });
        pendingEst.status = 'REJECTED';
        pendingEst.reviewNotes = body.reason;
        return Response.json({
          data: {
            id: 'audit-rej',
            actorId: 'admin-1',
            establishmentId: 'est-pending',
            establishmentName: 'Mercado Aurora',
            action: 'REJECT_ESTABLISHMENT',
            previousStatus: 'PENDING',
            newStatus: 'REJECTED',
            reason: body.reason,
            createdAt: '2026-11-30T14:00:00Z',
          },
        });
      }

      if (url.includes('/api/admin/establishments') && url.includes('status=PENDING')) {
        return Response.json({
          data: {
            items: pendingEst.status === 'PENDING' ? [pendingEst] : [],
            hasNext: false,
            pendingCount: pendingEst.status === 'PENDING' ? 1 : 0,
          },
        });
      }

      return Response.json({
        data: {
          items: [pendingEst],
          hasNext: false,
          pendingCount: pendingEst.status === 'PENDING' ? 1 : 0,
        },
      });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<AdminConsole />);
    setupDialogPolyfill();

    // Mostra contagem de pendentes no filtro
    expect(await screen.findByRole('button', { name: 'Pendentes (1)' })).toBeInTheDocument();

    // Abre modal de detalhes
    fireEvent.click(screen.getByRole('button', { name: 'Detalhes' }));
    const detailsModal = within(screen.getByRole('dialog', { name: 'Mercado Aurora' }));
    expect(detailsModal.getByText('contato@aurora.com')).toBeInTheDocument();
    expect(detailsModal.getByText(/Av\. Floriano Peixoto, 500/)).toBeInTheDocument();
    fireEvent.click(detailsModal.getByRole('button', { name: 'Rejeitar' }));

    // Confirma rejeição com motivo
    const rejectModal = within(screen.getByRole('dialog', { name: 'Rejeitar estabelecimento' }));
    fireEvent.change(rejectModal.getByLabelText('Motivo da intervenção'), {
      target: { value: 'CNPJ divergente do cartão' },
    });
    fireEvent.click(rejectModal.getByRole('button', { name: 'Rejeitar' }));

    expect(await screen.findByText('Rejeitado', { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/Motivo: CNPJ divergente do cartão/)).toBeInTheDocument();

    // Filtra por pendentes (lista vazia após rejeição)
    fireEvent.click(screen.getByRole('button', { name: /Pendentes/ }));
    expect(await screen.findByText('Nenhum registro nesta página.')).toBeInTheDocument();
  }, 15_000);

  it('permite promover doador e rebaixar admin secundário protegendo o administrador principal', async () => {
    const users = [
      { id: 'admin-main', name: 'Felipe Principal', email: 'principal@reaproveita.com', role: 'ADMIN', isActive: true },
      { id: 'admin-sec', name: 'Lucas Secundário', email: 'lucas@reaproveita.com', role: 'ADMIN', isActive: true },
      { id: 'donor-1', name: 'Padaria Sol', email: 'sol@reaproveita.com', role: 'DONOR', isActive: true },
    ];

    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/admin/users/donor-1/role' && options?.method === 'PATCH') {
        expect(JSON.parse(String(options.body))).toEqual({
          role: 'ADMIN',
          reason: 'Delegação de validação',
        });
        users[2].role = 'ADMIN';
        return Response.json({ data: { user: users[2] } });
      }
      if (url === '/api/admin/users/admin-sec/role' && options?.method === 'PATCH') {
        expect(JSON.parse(String(options.body))).toEqual({
          role: 'RECEIVER',
          reason: 'Mudança de perfil',
        });
        users[1].role = 'RECEIVER';
        return Response.json({ data: { user: users[1] } });
      }
      if (url.startsWith('/api/admin/users')) {
        return Response.json({
          data: {
            items: users,
            hasNext: false,
            primaryAdminId: 'admin-main',
            currentAdminId: 'admin-main',
          },
        });
      }
      return Response.json({ data: { items: [], hasNext: false } });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<AdminConsole />);
    setupDialogPolyfill();

    fireEvent.click(screen.getByRole('tab', { name: 'Usuários' }));

    expect(await screen.findByText('Felipe Principal')).toBeInTheDocument();
    expect(screen.getByText('Principal')).toBeInTheDocument();
    expect(screen.getByText('ADM principal protegido')).toBeInTheDocument();

    // Deve existir apenas 1 botão Rebaixar (para o admin secundário, nunca para o principal)
    const demoteButtons = screen.getAllByRole('button', { name: 'Rebaixar' });
    expect(demoteButtons).toHaveLength(1);

    // Promove Padaria Sol a ADM
    fireEvent.click(screen.getByRole('button', { name: 'Promover a ADM' }));
    const promoteModal = within(screen.getByRole('dialog', { name: 'Promover a administrador' }));
    fireEvent.change(promoteModal.getByLabelText('Motivo da alteração'), {
      target: { value: 'Delegação de validação' },
    });
    fireEvent.click(promoteModal.getByRole('button', { name: 'Confirmar promoção' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Rebaixa Lucas Secundário para Receptor
    fireEvent.click(screen.getAllByRole('button', { name: 'Rebaixar' })[0]);
    const demoteModal = within(screen.getByRole('dialog', { name: 'Rebaixar administrador' }));
    fireEvent.change(demoteModal.getByLabelText('Novo perfil'), { target: { value: 'RECEIVER' } });
    fireEvent.change(demoteModal.getByLabelText('Motivo da alteração'), {
      target: { value: 'Mudança de perfil' },
    });
    fireEvent.click(demoteModal.getByRole('button', { name: 'Confirmar rebaixamento' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText(/Lucas Secundário: perfil alterado para Receptor/)).toBeInTheDocument();
  }, 15_000);
});
