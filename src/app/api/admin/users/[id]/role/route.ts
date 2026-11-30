import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createForbiddenResponse, handleAuthorizationError, requireRole } from '@/lib/rbac';
import { updateUserRoleByAdmin } from '@/repositories/admin.repository';
import { USER_ROLES } from '@/types/user';

export const dynamic = 'force-dynamic';

const uuidRegex = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const updateRoleSchema = z
  .object({
    role: z.enum(USER_ROLES),
    reason: z
      .string({ required_error: 'Informe o motivo da alteração.' })
      .trim()
      .min(3, 'Informe um motivo entre 3 e 500 caracteres.')
      .max(500, 'Informe um motivo entre 3 e 500 caracteres.'),
  })
  .strict();

function failure(status: number, code: string, message: string, details?: unknown) {
  return NextResponse.json({ success: false, error: { code, message, details } }, { status });
}

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireRole(['ADMIN']);

    if (!uuidRegex.test(params.id)) {
      return failure(404, 'NOT_FOUND', 'Usuário não encontrado.');
    }

    const payload = await request.json().catch(() => null);
    const parsed = updateRoleSchema.safeParse(payload);
    if (!parsed.success) {
      return failure(
        400,
        'VALIDATION_ERROR',
        'Informe o perfil de destino e um motivo de 3 a 500 caracteres.',
        parsed.error.flatten().fieldErrors
      );
    }

    const result = await updateUserRoleByAdmin({
      actorId: admin.id,
      targetUserId: params.id,
      targetRole: parsed.data.role,
      reason: parsed.data.reason,
    });

    if (result.outcome === 'PRIMARY_ADMIN_PROTECTED') {
      return createForbiddenResponse('O administrador principal não pode ser rebaixado.');
    }
    if (result.outcome === 'SELF_DEMOTION_FORBIDDEN') {
      return createForbiddenResponse('Você não pode rebaixar a própria conta administrativa.');
    }
    if (result.outcome === 'FORBIDDEN') {
      return createForbiddenResponse();
    }
    if (result.outcome === 'NOT_FOUND') {
      return failure(404, 'NOT_FOUND', 'Usuário não encontrado.');
    }
    if (result.outcome === 'CONFLICT') {
      return failure(409, 'ROLE_CONFLICT', 'O usuário já possui o perfil informado.');
    }
    if (result.outcome === 'INVALID_TRANSITION') {
      return failure(
        400,
        'VALIDATION_ERROR',
        'Operação inválida. Apenas promoção para Administrador ou rebaixamento de Administrador é permitido.'
      );
    }

    if (result.outcome !== 'UPDATED') {
      return createForbiddenResponse();
    }

    return NextResponse.json({
      success: true,
      data: { user: result.user, entry: result.entry },
    });
  } catch (error) {
    return (
      handleAuthorizationError(error) ??
      failure(500, 'INTERNAL_ERROR', 'Não foi possível alterar o perfil do usuário.')
    );
  }
}
