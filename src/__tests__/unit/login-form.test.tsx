import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/components/auth/LoginForm';

const push = vi.fn();
const refresh = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));

describe('LoginForm - redirecionamento por perfil', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockReset();
    refresh.mockReset();
  });

  function fillAndSubmit(email: string, password = 'Password123') {
    fireEvent.change(screen.getByLabelText(/E-mail/i), { target: { value: email } });
    fireEvent.change(screen.getByLabelText(/Senha/i), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar na plataforma' }));
  }

  it('redireciona administradores diretamente para /painel/admin', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        message: 'Login realizado com sucesso.',
        data: { id: 'adm-1', name: 'Admin', email: 'admin@reaproveita.com', role: 'ADMIN' },
      }),
    } as Response);

    render(<LoginForm />);
    fillAndSubmit('admin@reaproveita.com');

    await waitFor(() => expect(push).toHaveBeenCalledWith('/painel/admin'));
    expect(refresh).toHaveBeenCalled();
  });

  it('redireciona doadores para a Central (/)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        message: 'Login realizado com sucesso.',
        data: { id: 'don-1', name: 'Doador', email: 'doador@reaproveita.com', role: 'DONOR' },
      }),
    } as Response);

    render(<LoginForm />);
    fillAndSubmit('doador@reaproveita.com');

    await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
    expect(refresh).toHaveBeenCalled();
  });
});
