import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getAdminRecords } from '@/app/api/admin/[resource]/route';
import { POST as postAdminOperations } from '@/app/api/admin/operations/route';
import { PATCH as patchEstablishment } from '@/app/establishments/[id]/route';
import { POST as postFoodBatch } from '@/app/food-batches/route';
import { serializeSession } from '@/lib/admin-session';
import { getInMemoryEstablishmentRepository } from '@/repositories/establishment.repository';
import { clearFoodBatchesStore } from '@/repositories/food-batch.repository';
import { getInMemoryUserRepository } from '@/repositories/user.repository';
import type { UserEntity } from '@/types/user';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
}));

describe('Fluxo completo de validação, rejeição e reenvio de estabelecimentos', () => {
  const userRepo = getInMemoryUserRepository();
  const establishmentRepo = getInMemoryEstablishmentRepository();

  let donor: UserEntity;
  let admin: UserEntity;

  beforeEach(async () => {
    await userRepo.clear();
    await establishmentRepo.clear();
    clearFoodBatchesStore();

    donor = await userRepo.create({
      name: 'Padaria Esperança',
      email: 'doador@reaproveita.com',
      passwordHash: 'hash_donor',
      role: 'DONOR',
      phone: '34999991111',
    });

    admin = await userRepo.create({
      name: 'Administrador Principal',
      email: 'admin@reaproveita.com',
      passwordHash: 'hash_admin',
      role: 'ADMIN',
      isPrimaryAdmin: true,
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

  it('rejeita com justificativa, permite reenvio pelo doador, aprova e libera publicação de lotes (RN02)', async () => {
    const establishment = await establishmentRepo.create(donor.id, {
      name: 'Hortifruti Vida',
      cnpj: '11222333000181',
      email: 'contato@hortifrutivida.com',
      phone: '3433334444',
      zipCode: '38400100',
      street: 'Av. Brasil',
      number: '120',
      neighborhood: 'Centro',
      city: 'Uberlândia',
      state: 'MG',
      latitude: -18.9186,
      longitude: -48.2772,
    });

    const future = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const offerPayload = {
      establishmentId: establishment.id,
      name: 'Frutas selecionadas',
      category: 'Hortifruti',
      description: 'Bananas e maçãs frescas',
      availableQuantity: 8,
      expiresAt: future(8),
      pickupStartsAt: future(1),
      pickupEndsAt: future(5),
      storageConditions: 'Local fresco',
      fitForConsumption: true as const,
    };

    const publishViaRoute = () =>
      postFoodBatch(
        new NextRequest('http://localhost/food-batches', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(offerPayload),
        })
      );

    // 1. Estabelecimento PENDING não pode publicar lote (RN02) -> 403
    mockSession(donor);
    const pendingPublishRes = await publishViaRoute();
    expect(pendingPublishRes.status).toBe(403);

    // 2. Admin consulta fila filtrada por ?status=PENDING com contagem e detalhes
    mockSession(admin);
    const pendingRes = await getAdminRecords(
      new NextRequest('http://localhost/api/admin/establishments?page=1&status=PENDING'),
      { params: { resource: 'establishments' } }
    );
    expect(pendingRes.status).toBe(200);
    const pendingBody = await pendingRes.json();
    expect(pendingBody.data.pendingCount).toBe(1);
    expect(pendingBody.data.items).toMatchObject([
      {
        id: establishment.id,
        status: 'PENDING',
        email: 'contato@hortifrutivida.com',
        street: 'Av. Brasil',
      },
    ]);

    // Filtro inválido retorna 400
    const badFilter = await getAdminRecords(
      new NextRequest('http://localhost/api/admin/establishments?status=INVALID'),
      { params: { resource: 'establishments' } }
    );
    expect(badFilter.status).toBe(400);

    // 3. Admin rejeita o estabelecimento com motivo
    const rejectRes = await postAdminOperations(
      new NextRequest('http://localhost/api/admin/operations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          establishmentId: establishment.id,
          action: 'REJECT_ESTABLISHMENT',
          previousStatus: 'PENDING',
          reason: 'Telefone incompleto no cadastro',
        }),
      })
    );
    expect(rejectRes.status).toBe(200);
    const rejectedEntity = await establishmentRepo.findById(establishment.id);
    expect(rejectedEntity?.status).toBe('REJECTED');
    expect(rejectedEntity?.reviewNotes).toBe('Telefone incompleto no cadastro');

    // Ainda bloqueado para publicar lote (403)
    mockSession(donor);
    expect((await publishViaRoute()).status).toBe(403);

    // 4. Doador atualiza os dados e reenvia para análise
    const resubmitRes = await patchEstablishment(
      new NextRequest(`http://localhost/establishments/${establishment.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: '34999998888',
          resubmitForReview: true,
        }),
      }),
      { params: { id: establishment.id } }
    );
    expect(resubmitRes.status).toBe(200);
    const resubmittedBody = await resubmitRes.json();
    expect(resubmittedBody.data.status).toBe('PENDING');
    expect(resubmittedBody.data.reviewNotes).toBeNull();
    expect(resubmittedBody.data.phone).toBe('34999998888');

    // 5. Admin aprova o estabelecimento reenviado
    mockSession(admin);
    const approveRes = await postAdminOperations(
      new NextRequest('http://localhost/api/admin/operations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          establishmentId: establishment.id,
          action: 'APPROVE_ESTABLISHMENT',
          previousStatus: 'PENDING',
          reason: 'Telefone corrigido e validado',
        }),
      })
    );
    expect(approveRes.status).toBe(200);
    const approvedEntity = await establishmentRepo.findById(establishment.id);
    expect(approvedEntity?.status).toBe('APPROVED');
    expect(approvedEntity?.reviewNotes).toBeNull();

    // Auditoria contém rejeição e aprovação
    const auditRes = await getAdminRecords(
      new NextRequest('http://localhost/api/admin/audit?page=1'),
      { params: { resource: 'audit' } }
    );
    const auditBody = await auditRes.json();
    expect(auditBody.data.items).toMatchObject([
      { action: 'APPROVE_ESTABLISHMENT', previousStatus: 'PENDING', newStatus: 'APPROVED' },
      { action: 'REJECT_ESTABLISHMENT', previousStatus: 'PENDING', newStatus: 'REJECTED' },
    ]);

    // 6. Agora o doador consegue publicar o lote via POST /food-batches (201)
    mockSession(donor);
    const publishedRes = await publishViaRoute();
    expect(publishedRes.status).toBe(201);
    const publishedBody = await publishedRes.json();
    expect(publishedBody.data).toMatchObject({
      id: expect.any(String),
      publishedAt: expect.any(String),
    });
  });

  it('mantém contrato da migration SQL de revisão e proteção do administrador principal', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261130000001_admin_establishment_review_workflow.sql'),
      'utf8'
    );

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.admin_moderation_audit');
    expect(sql).toContain('review_notes');
    expect(sql).toContain('reviewed_at');
    expect(sql).toContain('REJECT_ESTABLISHMENT');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.moderate_establishment');
    expect(sql).toContain('is_primary_admin');
    expect(sql).toContain('users_single_primary_admin_idx');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.admin_role_audit');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION public.manage_admin_user_role');
    expect(sql).toContain('PRIMARY_ADMIN_PROTECTED');
  });
});
