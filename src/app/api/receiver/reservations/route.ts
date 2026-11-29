import { listReceiverReservations } from '@/services/reservation.service';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleAuthorizationError, requireRole } from '@/lib/rbac';
import { createFoodBatchReservation, FoodBatchUnavailableForReservationError } from '@/repositories/food-batch.repository';

const schema = z.object({
  batchId: z.string().uuid(),
  quantity: z.number().int().positive().max(2147483647),
  requestId: z.string().uuid(),
}).strict();

export async function POST(request: NextRequest) {
  try {
    const receiver = await requireRole(['RECEIVER']);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: { message: 'Informe o lote e uma quantidade inteira maior que zero.' } }, { status: 400 });
    }
    const reservation = await createFoodBatchReservation(receiver.id, parsed.data);
    return NextResponse.json({ success: true, data: reservation }, { status: 201 });
  } catch (error) {
    const auth = handleAuthorizationError(error);
    if (auth) return auth;
    if (error instanceof FoodBatchUnavailableForReservationError) {
      return NextResponse.json({ success: false, error: { code: error.code, message: error.message } }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: { message: 'Não foi possível confirmar a reserva. Tente novamente.' } }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) { //
  try {
    const receiver = await requireRole(['RECEIVER']);
    const reservations = await listReceiverReservations(receiver);

    const type = request.nextUrl.searchParams.get('type');

    let data = reservations;

    if (type === 'history') {
      data = reservations.filter(res => res.status !== 'ACTIVE');
    } else if (type === 'active') {
      data = reservations.filter(res => res.status === 'ACTIVE');
    }

    return NextResponse.json({ success: true, data }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return handleAuthorizationError(error) ?? NextResponse.json({
      success: false, error: { message: 'Não foi possível carregar suas reservas.' },
    }, { status: 500 });
  }
}
