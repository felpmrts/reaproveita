import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleAuthorizationError, requireRole } from '@/lib/rbac';
import { listAdminRecords } from '@/repositories/admin.repository';
import { ADMIN_RESOURCES } from '@/types/admin';
import { ESTABLISHMENT_STATUSES, type EstablishmentStatus } from '@/types/establishment';

export const dynamic = 'force-dynamic';
const resourceSchema = z.enum(ADMIN_RESOURCES);
const pageSchema = z.coerce.number().int().min(1).max(1_000_000);
const establishmentStatusSchema = z.enum(ESTABLISHMENT_STATUSES);

export async function GET(request: NextRequest, { params }: { params: { resource: string } }) {
  try {
    const admin = await requireRole(['ADMIN']);
    const resource = resourceSchema.safeParse(params.resource);
    if (!resource.success) {
      return NextResponse.json({ success: false, error: { message: 'Consulta não encontrada.' } }, { status: 404 });
    }
    const page = pageSchema.safeParse(request.nextUrl.searchParams.get('page') ?? '1');
    if (!page.success) {
      return NextResponse.json({ success: false, error: { message: 'Página inválida.' } }, { status: 400 });
    }

    let status: EstablishmentStatus | undefined;
    const rawStatus = request.nextUrl.searchParams.get('status');
    if (resource.data === 'establishments' && rawStatus !== null && rawStatus !== '' && rawStatus !== 'ALL') {
      const parsedStatus = establishmentStatusSchema.safeParse(rawStatus);
      if (!parsedStatus.success) {
        return NextResponse.json(
          { success: false, error: { code: 'VALIDATION_ERROR', message: 'Filtro de status inválido.' } },
          { status: 400 }
        );
      }
      status = parsedStatus.data;
    }

    const data = await listAdminRecords(resource.data, page.data, {
      status,
      currentAdminId: admin.id,
    });
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return (
      handleAuthorizationError(error) ??
      NextResponse.json({ success: false, error: { message: 'Não foi possível carregar a consulta.' } }, { status: 500 })
    );
  }
}
