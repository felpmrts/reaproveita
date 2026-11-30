import { describe, it, expect } from 'vitest';
import { calculateHaversineDistance } from '@/services/food-batch.service';

describe('Testes de Distância (ST12)', () => {
  it('deve retornar 0 para a mesma coordenada', () => {
    const dist = calculateHaversineDistance(-18.9186, -48.2772, -18.9186, -48.2772);
    expect(dist).toBe(0);
  });

  it('deve calcular a distância entre Uberlândia e Uberaba (aprox 105km)', () => {
    // Uberlândia: -18.9186, -48.2772
    // Uberaba: -19.7472, -47.9381
    const dist = calculateHaversineDistance(-18.9186, -48.2772, -19.7472, -47.9381);
    // A distância real em linha reta é por volta de 96km a 105km. Vamos validar se é maior que 90 e menor que 110.
    expect(dist).toBeGreaterThan(90);
    expect(dist).toBeLessThan(110);
  });
});