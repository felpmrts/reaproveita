import { NextRequest, NextResponse } from 'next/server';
import { handleAuthorizationError, requireRole } from '@/lib/rbac';
import { getEstablishmentRepository } from '@/repositories/establishment.repository';
import { listFoodBatchesByEstablishmentIds, listFoodBatchReservationsByBatchIds } from '@/repositories/food-batch.repository';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const donor = await requireRole(['DONOR']);

    const establishments = await getEstablishmentRepository().findByOwner(donor.id);
    const establishmentIds = establishments.map((e) => e.id);

    if (establishmentIds.length === 0) {
      return NextResponse.json({
        success: true,
        data: { published: 0, reserved: 0, rescued: 0 }
      });
    }

    const batches = await listFoodBatchesByEstablishmentIds(establishmentIds);
    const batchIds = batches.map((b) => b.id);
    const reservations = batchIds.length > 0 ? await listFoodBatchReservationsByBatchIds(batchIds) : [];

    let reservedUnits = 0;
    let rescuedUnits = 0;

    reservations.forEach((res) => {
      if (res.status === 'ACTIVE') reservedUnits += res.quantity;
      if (res.status === 'COMPLETED') rescuedUnits += res.quantity;
    });

    const availableUnits = batches.reduce((sum, b) => sum + b.availableQuantity, 0);
    const publishedUnits = availableUnits + reservedUnits + rescuedUnits;

    return NextResponse.json({
      success: true,
      data: {
        published: publishedUnits,
        reserved: reservedUnits,
        rescued: rescuedUnits
      }
    });

  } catch (error) {
    return handleAuthorizationError(error) ?? NextResponse.json(
      { success: false, error: { message: 'Erro ao carregar indicadores.' } },
      { status: 500 }
    );
  }
}