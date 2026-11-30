import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createForbiddenResponse, handleAuthorizationError, requireRole } from '@/lib/rbac';
import { listAdminRecords, moderateEstablishment } from '@/repositories/admin.repository';
import { ADMIN_ACTIONS } from '@/types/admin';
import { ESTABLISHMENT_STATUSES } from '@/types/establishment';

export const dynamic = 'force-dynamic';

const operationSchema = z.object({
  action: z.enum(ADMIN_ACTIONS),
  establishmentId: z.string().uuid(),
  previousStatus: z.enum(ESTABLISHMENT_STATUSES),
  reason: z.string().trim().min(3).max(500),
}).strict();

function failure(status: number, code: string, message: string) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

export async function GET() {
  try {
    const admin = await requireRole(['ADMIN']);
    const page = await listAdminRecords('establishments', 1);
    return NextResponse.json({
      success: true,
      data: { operatorId: admin.id, role: admin.role, establishments: page.items, hasNext: page.hasNext },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return handleAuthorizationError(error) ?? failure(500, 'INTERNAL_ERROR', 'Não foi possível consultar as operações.');
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireRole(['ADMIN']);
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return failure(415, 'UNSUPPORTED_MEDIA_TYPE', 'Envie a operação como JSON.');
    }
    const parsed = operationSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return failure(400, 'VALIDATION_ERROR', 'Informe o estabelecimento, o status atual e um motivo de 3 a 500 caracteres.');
    }
    const result = await moderateEstablishment({ ...parsed.data, actorId: admin.id });
    if (result.outcome === 'NOT_FOUND') return failure(404, 'NOT_FOUND', 'Estabelecimento não encontrado.');
    if (result.outcome === 'FORBIDDEN') return createForbiddenResponse();
    if (result.outcome !== 'UPDATED') {
      return failure(409, 'STATUS_CONFLICT', 'O status mudou ou a ação já foi realizada. Confira o cadastro atualizado.');
    }
    return NextResponse.json({ success: true, data: result.entry });
  } catch (error) {
    return handleAuthorizationError(error) ?? failure(500, 'INTERNAL_ERROR', 'Não foi possível executar a intervenção.');
  }
}
