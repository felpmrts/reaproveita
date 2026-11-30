import { describe, it, expect } from 'vitest';

// Simula a regra de negócio do Backend
function calculateMetrics(batches: any[], reservations: any[]) {
  let reservedUnits = 0;
  let rescuedUnits = 0;

  reservations.forEach((res) => {
    if (res.status === 'ACTIVE') reservedUnits += res.quantity;
    if (res.status === 'COMPLETED') rescuedUnits += res.quantity;
    // Reservas CANCELADAS são ignoradas
  });

  const availableUnits = batches.reduce((sum, b) => sum + b.availableQuantity, 0);

  return {
    published: availableUnits + reservedUnits + rescuedUnits,
    reserved: reservedUnits,
    rescued: rescuedUnits
  };
}

describe('ST21 - Dashboard do Doador', () => {
  it('deve somar corretamente publicado, reservado e resgatado, ignorando canceladas', () => {
    const mockBatches = [{ availableQuantity: 10 }, { availableQuantity: 5 }];

    const mockReservations = [
      { status: 'ACTIVE', quantity: 3 },    // Vai para reservado
      { status: 'COMPLETED', quantity: 2 }, // Vai para resgatado
      { status: 'CANCELLED', quantity: 4 }  // NÃO deve ser contabilizado em nada
    ];

    const result = calculateMetrics(mockBatches, mockReservations);

    // Disponível = 10 + 5 = 15
    // Reservado = 3
    // Resgatado = 2
    // Publicado = 15 + 3 + 2 = 20
    expect(result.published).toBe(20);
    expect(result.reserved).toBe(3);
    expect(result.rescued).toBe(2);
  });
});