import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Producto } from '../domain/types.ts';
import {
  calcularTotalCarritoCentimos,
  calcularUnidadesCarrito,
  useCarritoStore,
} from './useCarritoStore.ts';

function crearProductoMock(overrides: Partial<Producto> = {}): Producto {
  return {
    id: 'prod_1',
    codigo_barras: '7750182001311',
    nombre: 'Inca Kola 500ml',
    precio_compra_centimos: 220,
    precio_venta_centimos: 300,
    stock_actual: 2,
    stock_minimo: 3,
    es_acceso_rapido: 1,
    activo: 1,
    actualizado_en: '2026-11-26T10:00:00.000',
    ...overrides,
  };
}

describe('useCarritoStore - reglas de stock y carrito', () => {
  beforeEach(() => {
    useCarritoStore.getState().limpiarCarrito();
  });

  it('bloquea agregar producto con stock 0 (regla stock obligatorio)', () => {
    const sinStock = crearProductoMock({ stock_actual: 0 });
    const res = useCarritoStore.getState().agregarProducto(sinStock);

    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.motivo, 'SIN_STOCK');
      assert.equal(res.stockActual, 0);
    }
    assert.equal(useCarritoStore.getState().items.length, 0);
  });

  it('impide superar el stock disponible y permite continuar tras sincronizarStockProducto', () => {
    const prod = crearProductoMock({ stock_actual: 2 });
    const store = useCarritoStore.getState();

    assert.equal(store.agregarProducto(prod).ok, true);
    assert.equal(store.agregarProducto(prod).ok, true);

    const tercero = useCarritoStore.getState().agregarProducto(prod);
    assert.equal(tercero.ok, false);
    if (!tercero.ok) {
      assert.equal(tercero.motivo, 'STOCK_INSUFICIENTE');
      assert.equal(tercero.cantidadEnCarrito, 2);
    }

    // Simula QuickStockModal agregando +6 unidades (stock pasa de 2 a 8)
    useCarritoStore.getState().sincronizarStockProducto(prod.id, 8);
    const inc = useCarritoStore.getState().incrementarCantidad(`prod:${prod.id}`);
    assert.equal(inc.ok, true);
    assert.equal(calcularUnidadesCarrito(useCarritoStore.getState().items), 3);
    assert.equal(
      calcularTotalCarritoCentimos(useCarritoStore.getState().items),
      900
    );
  });

  it('agrega venta rápida por monto libre con costo 0 y producto_id null', () => {
    useCarritoStore.getState().agregarVentaRapida(200, 'Pan francés');
    const items = useCarritoStore.getState().items;

    assert.equal(items.length, 1);
    assert.equal(items[0]?.tipo, 'VENTA_RAPIDA');
    assert.equal(items[0]?.producto_id, null);
    assert.equal(items[0]?.costo_unitario_centimos, 0);
    assert.equal(calcularTotalCarritoCentimos(items), 200);
  });

  it('elimina el ítem automáticamente al decrementar de 1 a 0', () => {
    const prod = crearProductoMock({ stock_actual: 5 });
    useCarritoStore.getState().agregarProducto(prod);
    useCarritoStore.getState().decrementarCantidad(`prod:${prod.id}`);

    assert.equal(useCarritoStore.getState().items.length, 0);
  });
});
