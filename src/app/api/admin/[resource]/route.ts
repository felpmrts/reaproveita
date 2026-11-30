import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleAuthorizationError, requireRole } from '@/lib/rbac';
import { listAdminRecords } from '@/repositories/admin.repository';
import { ADMIN_RESOURCES } from '@/types/admin';

export const dynamic = 'force-dynamic';
const resourceSchema = z.enum(ADMIN_RESOURCES);
const pageSchema = z.coerce.number().int().min(1).max(1_000_000);

export async function GET(request: NextRequest, { params }: { params: { resource: string } }) {
  try {
    await requireRole(['ADMIN']);
    const resource = resourceSchema.safeParse(params.resource);
    if (!resource.success) {
      return NextResponse.json({ success: false, error: { message: 'Consulta não encontrada.' } }, { status: 404 });
    }
    const page = pageSchema.safeParse(request.nextUrl.searchParams.get('page') ?? '1');
    if (!page.success) {
      return NextResponse.json({ success: false, error: { message: 'Página inválida.' } }, { status: 400 });
    }
    const data = await listAdminRecords(resource.data, page.data);
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return handleAuthorizationError(error) ?? NextResponse.json(
      { success: false, error: { message: 'Não foi possível carregar a consulta.' } }, { status: 500 }
    );
  }
}
