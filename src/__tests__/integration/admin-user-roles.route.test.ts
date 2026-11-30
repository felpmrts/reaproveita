import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getAdminRecords } from '@/app/api/admin/[resource]/route';
import { PATCH as patchAdminUserRole } from '@/app/api/admin/users/[id]/role/route';
import { serializeSession } from '@/lib/admin-session';
import { getInMemoryEstablishmentRepository } from '@/repositories/establishment.repository';
import { getInMemoryUserRepository } from '@/repositories/user.repository';
import type { UserEntity } from '@/types/user';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

describe('Gestão de administradores e proteção ao administrador principal', () => {
  const userRepo = getInMemoryUserRepository();
  const establishmentRepo = getInMemoryEstablishmentRepository();

  let primaryAdmin: UserEntity;
  let donor: UserEntity;
  let receiver: UserEntity;

  beforeEach(async () => {
    await userRepo.clear();
    await establishmentRepo.clear();

    primaryAdmin = await userRepo.create({
      name: 'Administrador Principal',
      email: 'principal@reaproveita.com',
      passwordHash: 'hash_primary',
      role: 'ADMIN',
      isPrimaryAdmin: true,
    });

    donor = await userRepo.create({
      name: 'Carlos Doador',
      email: 'carlos@reaproveita.com',
      passwordHash: 'hash_donor',
      role: 'DONOR',
    });

    receiver = await userRepo.create({
      name: 'Ana Receptora',
      email: 'ana@reaproveita.com',
      passwordHash: 'hash_receiver',
      role: 'RECEIVER',
    });
  });

  function mockSession(user: UserEntity | null) {
    if (!user) {
      vi.mocked(cookies).mockReturnValue({ get: vi.fn().mockReturnValue(undefined) } as unknown as ReturnType<typeof cookies>);
      return;
    }
    vi.mocked(cookies).mockReturnValue({
      get: vi.fn().mockReturnValue({
        value: serializeSession({ id: user.id, email: user.email, role: user.role }),
      }),
    } as unknown as ReturnType<typeof cookies>);
  }

  function callRolePatch(targetId: string, body: unknown) {
    return patchAdminUserRole(
      new NextRequest(`http://localhost/api/admin/users/${targetId}/role`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      { params: { id: targetId } }
    );
  }

  it('permite promover e rebaixar administradores secundários, mas bloqueia rebaixamento do administrador principal', async () => {
    // 1. Admin principal consulta usuários e vê primaryAdminId / currentAdminId
    mockSession(primaryAdmin);
    const usersRes = await getAdminRecords(new NextRequest('http://localhost/api/admin/users?page=1'), {
      params: { resource: 'users' },
    });
    expect(usersRes.status).toBe(200);
    const usersBody = await usersRes.json();
    expect(usersBody.data.primaryAdminId).toBe(primaryAdmin.id);
    expect(usersBody.data.currentAdminId).toBe(primaryAdmin.id);
    expect(usersBody.data.items).toContainEqual({
      id: primaryAdmin.id,
      name: primaryAdmin.name,
      email: primaryAdmin.email,
      role: 'ADMIN',
      isActive: true,
    });

    // 2. Promove Carlos (DONOR) para ADMIN
    const promoteRes = await callRolePatch(donor.id, {
      role: 'ADMIN',
      reason: 'Responsável pela moderação regional',
    });
    expect(promoteRes.status).toBe(200);
    const promotedUser = await userRepo.findById(donor.id);
    expect(promotedUser?.role).toBe('ADMIN');

    // 3. Novo administrador secundário TENTA rebaixar o administrador principal -> 403 FORBIDDEN
    mockSession(promotedUser);
    const demotePrimaryRes = await callRolePatch(primaryAdmin.id, {
      role: 'DONOR',
      reason: 'Tentativa indevida de rebaixar o principal',
    });
    expect(demotePrimaryRes.status).toBe(403);
    const demotePrimaryBody = await demotePrimaryRes.json();
    expect(demotePrimaryBody.error.message).toMatch(/administrador principal/i);
    expect((await userRepo.findById(primaryAdmin.id))?.role).toBe('ADMIN');

    // 4. Administrador secundário tenta auto-rebaixamento -> 403 FORBIDDEN
    const selfDemoteRes = await callRolePatch(donor.id, {
      role: 'DONOR',
      reason: 'Auto rebaixamento',
    });
    expect(selfDemoteRes.status).toBe(403);

    // 5. Administrador principal tenta auto-rebaixamento -> 403 FORBIDDEN
    mockSession(primaryAdmin);
    const primarySelfDemote = await callRolePatch(primaryAdmin.id, {
      role: 'RECEIVER',
      reason: 'Auto rebaixamento do principal',
    });
    expect(primarySelfDemote.status).toBe(403);

    // 6. Administrador principal rebaixa o administrador secundário para DONOR
    const demoteSecondaryRes = await callRolePatch(donor.id, {
      role: 'DONOR',
      reason: 'Encerramento da delegação administrativa',
    });
    expect(demoteSecondaryRes.status).toBe(200);
    const demotedUser = await userRepo.findById(donor.id);
    expect(demotedUser?.role).toBe('DONOR');

    // Usuário rebaixado perde acesso imediatamente às rotas administrativas (RN14)
    mockSession(demotedUser);
    const blockedAdminRes = await getAdminRecords(
      new NextRequest('http://localhost/api/admin/users?page=1'),
      { params: { resource: 'users' } }
    );
    expect(blockedAdminRes.status).toBe(403);

    // 7. Auditoria registra promoção e rebaixamento
    mockSession(primaryAdmin);
    const auditRes = await getAdminRecords(new NextRequest('http://localhost/api/admin/audit?page=1'), {
      params: { resource: 'audit' },
    });
    const auditBody = await auditRes.json();
    expect(auditBody.data.items).toMatchObject([
      {
        action: 'DEMOTE_FROM_ADMIN',
        targetUserId: donor.id,
        previousRole: 'ADMIN',
        newRole: 'DONOR',
        reason: 'Encerramento da delegação administrativa',
      },
      {
        action: 'PROMOTE_TO_ADMIN',
        targetUserId: donor.id,
        previousRole: 'DONOR',
        newRole: 'ADMIN',
        reason: 'Responsável pela moderação regional',
      },
    ]);
  });

  it('bloqueia alterações de perfil para anônimos e não administradores e valida transições', async () => {
    mockSession(null);
    expect((await callRolePatch(receiver.id, { role: 'ADMIN', reason: 'Teste anônimo' })).status).toBe(401);

    mockSession(receiver);
    expect((await callRolePatch(donor.id, { role: 'ADMIN', reason: 'Teste não admin' })).status).toBe(403);

    mockSession(primaryAdmin);
    // Troca DONOR <-> RECEIVER sem envolver ADMIN não é permitida neste endpoint
    expect((await callRolePatch(donor.id, { role: 'RECEIVER', reason: 'Troca inválida' })).status).toBe(400);
    // Mesmo perfil -> 409
    expect((await callRolePatch(donor.id, { role: 'DONOR', reason: 'Mesmo perfil' })).status).toBe(409);
  });
});
