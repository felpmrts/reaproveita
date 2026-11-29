import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import { serializeSession } from '@/lib/admin-session';
import { randomUUID } from 'node:crypto';
import { GET as getAdminRecords } from '@/app/api/admin/[resource]/route';
import { getInMemoryEstablishmentRepository } from '@/repositories/establishment.repository';
import { clearFoodBatchesStore, createFoodBatchReservation, saveFoodBatch } from '@/repositories/food-batch.repository';
import { getInMemoryUserRepository } from '@/repositories/user.repository';
import {
  EstablishmentResource,
  getRbacResourceRepository,
  ReservationResource,
} from '@/repositories/rbac-resources.repository';
import {
  GET as getDonorEstablishment,
  PATCH as patchDonorEstablishment,
} from '@/app/api/donor/establishments/[id]/route';
import {
  GET as getReceiverReservation,
  PATCH as patchReceiverReservation,
} from '@/app/api/receiver/reservations/[id]/route';
import {
  GET as getAdminOperations,
  POST as postAdminOperations,
} from '@/app/api/admin/operations/route';
import { UserEntity } from '@/types/user';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

describe('História 3 - Controle de Acesso Baseado em Papéis (RBAC - RN03 & RN14)', () => {
  const userRepo = getInMemoryUserRepository();
  const resourceRepo = getRbacResourceRepository();
  const establishmentRepo = getInMemoryEstablishmentRepository();

  let donorLinked: UserEntity;
  let donorUnlinked: UserEntity;
  let receiverOne: UserEntity;
  let receiverTwo: UserEntity;
  let adminUser: UserEntity;

  let establishmentDonorLinked: EstablishmentResource;
  let reservationReceiverOne: ReservationResource;

  beforeEach(async () => {
    await userRepo.clear();
    await resourceRepo.clear();
    await establishmentRepo.clear();
    clearFoodBatchesStore();

    donorLinked = await userRepo.create({
      name: 'Padaria Pão Quente (Doador 1)',
      email: 'doador1@reaproveita.com',
      passwordHash: 'hash_doador_1',
      role: 'DONOR',
      phone: '34999991111',
    });

    donorUnlinked = await userRepo.create({
      name: 'Mercado Central (Doador 2)',
      email: 'doador2@reaproveita.com',
      passwordHash: 'hash_doador_2',
      role: 'DONOR',
      phone: '34999992222',
    });

    receiverOne = await userRepo.create({
      name: 'Maria Receptora',
      email: 'receptora1@reaproveita.com',
      passwordHash: 'hash_receptora_1',
      role: 'RECEIVER',
      phone: '34999993333',
    });

    receiverTwo = await userRepo.create({
      name: 'João Receptor',
      email: 'receptor2@reaproveita.com',
      passwordHash: 'hash_receptor_2',
      role: 'RECEIVER',
      phone: '34999994444',
    });

    adminUser = await userRepo.create({
      name: 'Administrador Geral',
      email: 'admin@reaproveita.com',
      passwordHash: 'hash_admin',
      role: 'ADMIN',
      phone: '34999995555',
    });

    establishmentDonorLinked = await resourceRepo.createEstablishment({
      id: 'est-doador-1',
      name: 'Padaria Pão Quente Matriz',
      ownerId: donorLinked.id,
      address: 'Av. Rondon Pacheco, 1000',
      isApproved: false,
    });

    reservationReceiverOne = await resourceRepo.createReservation({
      id: 'res-receptora-1',
      batchTitle: 'Cesta de Pães Artesanais',
      receiverId: receiverOne.id,
      quantity: 2,
      status: 'ACTIVE',
    });
  });

  const mockSessionAs = (user: UserEntity | null) => {
    if (!user) {
      (cookies as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
        get: vi.fn().mockReturnValue(undefined),
      });
      return;
    }

    (cookies as unknown as ReturnType<typeof vi.fn>).mockReturnValue({
      get: vi.fn().mockReturnValue({
        value: serializeSession({
          id: user.id,
          email: user.email,
          role: user.role,
        }),
      }),
    });
  };

  describe('Critério QA: Receptor tentando disparar operações de Administrador ou Doador', () => {
    it('deve bloquear com HTTP 403 Forbidden padronizado quando Receptor tenta consultar operações de Administrador', async () => {
      mockSessionAs(receiverOne);

      const response = await getAdminOperations();
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body).toEqual({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: expect.stringContaining('ADMIN'),
        },
      });
    });

    it('deve bloquear com HTTP 403 Forbidden padronizado quando Receptor tenta executar operação administrativa (POST /api/admin/operations)', async () => {
      mockSessionAs(receiverOne);

      const request = new NextRequest('http://localhost:3000/api/admin/operations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'APPROVE_ESTABLISHMENT',
          establishmentId: establishmentDonorLinked.id,
        }),
      });

      const response = await postAdminOperations(request);
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');

      // Garante que o estabelecimento não foi modificado
      const unchanged = await resourceRepo.findEstablishmentById(establishmentDonorLinked.id);
      expect(unchanged?.isApproved).toBe(false);
    });

    it('deve bloquear com HTTP 403 Forbidden padronizado quando Receptor tenta gerenciar estabelecimento de Doador', async () => {
      mockSessionAs(receiverOne);

      const request = new NextRequest(
        `http://localhost:3000/api/donor/establishments/${establishmentDonorLinked.id}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Tentativa Invasão pelo Receptor' }),
        }
      );

      const response = await patchDonorEstablishment(request, {
        params: { id: establishmentDonorLinked.id },
      });
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');

      const unchanged = await resourceRepo.findEstablishmentById(establishmentDonorLinked.id);
      expect(unchanged?.name).toBe('Padaria Pão Quente Matriz');
    });
  });

  describe('Critério 1 (RN03): Doador pode gerenciar apenas estabelecimentos aos quais está vinculado', () => {
    it('deve permitir (200 OK) que o Doador vinculado consulte e atualize seu próprio estabelecimento', async () => {
      mockSessionAs(donorLinked);

      const getReq = new NextRequest(
        `http://localhost:3000/api/donor/establishments/${establishmentDonorLinked.id}`
      );
      const getRes = await getDonorEstablishment(getReq, {
        params: { id: establishmentDonorLinked.id },
      });
      expect(getRes.status).toBe(200);

      const patchReq = new NextRequest(
        `http://localhost:3000/api/donor/establishments/${establishmentDonorLinked.id}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Padaria Pão Quente Filial Centro' }),
        }
      );
      const patchRes = await patchDonorEstablishment(patchReq, {
        params: { id: establishmentDonorLinked.id },
      });
      const patchBody = await patchRes.json();

      expect(patchRes.status).toBe(200);
      expect(patchBody.success).toBe(true);
      expect(patchBody.data.name).toBe('Padaria Pão Quente Filial Centro');
    });

    it('deve bloquear com HTTP 403 Forbidden quando outro Doador não vinculado tenta gerenciar o estabelecimento', async () => {
      mockSessionAs(donorUnlinked);

      const patchReq = new NextRequest(
        `http://localhost:3000/api/donor/establishments/${establishmentDonorLinked.id}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Alteração Indevida por Outro Doador' }),
        }
      );

      const response = await patchDonorEstablishment(patchReq, {
        params: { id: establishmentDonorLinked.id },
      });
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');
      expect(body.error.message).toContain('vinculado');
    });
  });

  describe('Critério 2: Receptor pode gerenciar suas próprias reservas', () => {
    it('deve permitir (200 OK) que o Receptor titular gerencie sua própria reserva', async () => {
      mockSessionAs(receiverOne);

      const patchReq = new NextRequest(
        `http://localhost:3000/api/receiver/reservations/${reservationReceiverOne.id}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ status: 'CANCELLED' }),
        }
      );

      const response = await patchReceiverReservation(patchReq, {
        params: { id: reservationReceiverOne.id },
      });
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.success).toBe(true);
      expect(body.data.status).toBe('CANCELLED');
    });

    it('deve bloquear com HTTP 403 Forbidden quando outro Receptor tenta gerenciar reserva de terceiro', async () => {
      mockSessionAs(receiverTwo);

      const getReq = new NextRequest(
        `http://localhost:3000/api/receiver/reservations/${reservationReceiverOne.id}`
      );
      const response = await getReceiverReservation(getReq, {
        params: { id: reservationReceiverOne.id },
      });
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');
      expect(body.error.message).toContain('suas próprias reservas');
    });

    it('deve bloquear com HTTP 403 Forbidden quando Doador tenta acessar endpoint de reservas do Receptor', async () => {
      mockSessionAs(donorLinked);

      const getReq = new NextRequest(
        `http://localhost:3000/api/receiver/reservations/${reservationReceiverOne.id}`
      );
      const response = await getReceiverReservation(getReq, {
        params: { id: reservationReceiverOne.id },
      });
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('Critério 3: Administrador pode acessar as operações administrativas autorizadas', () => {
    const records = (resource: string, query = '') => getAdminRecords(
      new NextRequest(`http://localhost/api/admin/${resource}${query}`), { params: { resource } },
    );

    it('consulta cadastros reais, aprova, suspende e registra as duas intervenções', async () => {
      mockSessionAs(adminUser);
      const establishment = await establishmentRepo.create(donorLinked.id, {
        name: 'Padaria Central', cnpj: '11222333000181', email: 'padaria@example.test',
        phone: '3433332222', zipCode: '38400000', street: 'Rua Central', number: '12',
        neighborhood: 'Centro', city: 'Uberlândia', state: 'MG', latitude: -18, longitude: -48,
      });
      const operate = (action: string, previousStatus: string, reason: string) => postAdminOperations(
        new NextRequest('http://localhost/api/admin/operations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, previousStatus, reason, establishmentId: establishment.id }),
      }));
      const users = await (await records('users')).json();
      expect(users.data.items).toContainEqual({
        id: adminUser.id, name: adminUser.name, email: adminUser.email, role: 'ADMIN', isActive: true,
      });
      expect(await (await records('establishments')).json()).toMatchObject({
        data: { items: [{ id: establishment.id, status: 'PENDING' }] },
      });
      expect((await getAdminOperations()).status).toBe(200);
      expect((await operate('APPROVE_ESTABLISHMENT', 'PENDING', ' ')).status).toBe(400);
      expect((await operate('APPROVE_ESTABLISHMENT', 'PENDING', 'Cadastro conferido')).status).toBe(200);
      expect((await operate('APPROVE_ESTABLISHMENT', 'PENDING', 'Reenvio')).status).toBe(409);
      expect((await establishmentRepo.findById(establishment.id))?.status).toBe('APPROVED');
      const date = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
      const offer = {
        establishmentId: establishment.id, name: 'Pães', category: 'Padaria', description: 'Pães do dia',
        availableQuantity: 10, expiresAt: date(5), pickupStartsAt: date(-1), pickupEndsAt: date(3),
        storageConditions: 'Local seco', fitForConsumption: true as const,
      };
      const batch = await saveFoodBatch(donorLinked.id, offer);
      expect((await operate('SUSPEND_ESTABLISHMENT', 'APPROVED', 'Irregularidade cadastrada')).status).toBe(200);
      expect((await establishmentRepo.findById(establishment.id))?.status).toBe('SUSPENDED');
      await expect(saveFoodBatch(donorLinked.id, offer)).rejects.toThrow();
      await expect(createFoodBatchReservation(receiverOne.id, {
        batchId: batch.id, quantity: 1, requestId: randomUUID(),
      })).rejects.toMatchObject({ reason: 'INACTIVE' });
      expect(await (await records('offers')).json()).toMatchObject({
        data: { items: [{ id: batch.id, establishmentName: establishment.name }] },
      });
      const audit = await (await records('audit')).json();
      expect(audit.data.items).toHaveLength(2);
      expect(audit.data.items).toMatchObject([
        { actorId: adminUser.id, establishmentId: establishment.id, previousStatus: 'APPROVED',
          newStatus: 'SUSPENDED', reason: 'Irregularidade cadastrada', createdAt: expect.any(String) },
        { actorId: adminUser.id, previousStatus: 'PENDING', newStatus: 'APPROVED', reason: 'Cadastro conferido' },
      ]);
    });

    it('protege as quatro consultas e rejeita sessões administrativas sem assinatura', async () => {
      for (const [user, expected] of [[null, 401], [receiverOne, 403], [donorLinked, 403]] as const) {
        mockSessionAs(user);
        for (const resource of ['users', 'establishments', 'offers', 'audit']) {
          expect((await records(resource)).status).toBe(expected);
        }
      }
      vi.mocked(cookies).mockReturnValue({
        get: () => ({ value: JSON.stringify({ email: adminUser.email, role: 'ADMIN' }) }),
      } as ReturnType<typeof cookies>);
      expect((await records('audit')).status).toBe(401);
    });

    it('pagina usuários com ordem estável e valida o número da página', async () => {
      mockSessionAs(adminUser);
      for (let index = 0; index < 21; index++) {
        await userRepo.create({ name: 'Receptor', email: `test${index}@example.test`, passwordHash: 'hash', role: 'RECEIVER' });
      }
      const first = (await (await records('users')).json()).data;
      const last = (await (await records('users', '?page=2')).json()).data;
      expect(first.items).toHaveLength(25);
      expect(first.hasNext).toBe(true);
      expect(last.items).toHaveLength(1);
      expect(last.hasNext).toBe(false);
      expect(first.items).not.toContainEqual(last.items[0]);
      expect((await records('users', '?page=0')).status).toBe(400);
    });

    it('deve bloquear com HTTP 403 Forbidden quando Doador tenta executar operações administrativas', async () => {
      mockSessionAs(donorLinked);

      const response = await getAdminOperations();
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.error.code).toBe('FORBIDDEN');
    });

    it('deve retornar HTTP 401 Unauthorized quando requisição não possui sessão autenticada', async () => {
      mockSessionAs(null);

      const response = await getAdminOperations();
      const body = await response.json();

      expect(response.status).toBe(401);
      expect(body.error.code).toBe('UNAUTHORIZED');
    });
  });
});
