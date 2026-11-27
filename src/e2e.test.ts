import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_DDL } from './db/schema.ts';
import {
  centimosToSoles,
  parseSolesToCentimos,
  calcularVueltoCentimos,
  sumarCentimos,
} from './domain/money.ts';
import type {
  Centimos,
  Cliente,
  MetodoPago,
  MovimientoFiado,
  MovimientoStock,
  Producto,
  ResumenCajaDia,
  Venta,
} from './domain/types.ts';
import { useCarritoStore } from './store/useCarritoStore.ts';

/**
 * Simulación de base de datos SQLite en memoria con esquema de producción
 */
function inicializarDbTest(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const sql of SCHEMA_DDL) {
    db.exec(sql);
  }
  db.prepare(`
    INSERT INTO configuracion_bodega (id, nombre_bodega, nombre_dueno, telefono)
    VALUES ('bodega_principal', 'Bodega Don Pepe', 'Pepe Luján', '987654321');
  `).run();
  return db;
}

function ahoraISO(): string {
  const d = new Date();
  const pad = (n: number, len = 2) => n.toString().padStart(len, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

function hoyISO(): string {
  return ahoraISO().slice(0, 10);
}

describe('E2E Full-System Audit & Functional Tests - Mi Bodega', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = inicializarDbTest();
    useCarritoStore.getState().limpiarCarrito();
  });

  it('1. FLUJO CATALOGO: Registro manual, escáner, control de duplicados y alertas de stock', () => {
    // 1.1 Registrar productos (con y sin código de barras)
    const stmtProd = db.prepare(`
      INSERT INTO productos (
        id, codigo_barras, nombre, precio_compra_centimos, precio_venta_centimos,
        stock_actual, stock_minimo, es_acceso_rapido, activo, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?);
    `);

    stmtProd.run('p_leche', '7750885000109', 'Leche Gloria Azul 400g', 340, 420, 12, 4, 1, ahoraISO());
    stmtProd.run('p_arroz', '7751234567890', 'Arroz Costeño 1kg', 380, 480, 5, 5, 1, ahoraISO());
    stmtProd.run('p_pan', null, 'Pan Francés', 25, 35, 0, 10, 1, ahoraISO()); // Sin stock inicial

    // 1.2 Validación de duplicidad en código de barras
    assert.throws(() => {
      stmtProd.run('p_leche_dup', '7750885000109', 'Leche Pirata', 300, 390, 5, 2, 0, ahoraISO());
    }, /UNIQUE constraint failed/);

    // 1.3 Búsqueda por texto y código
    const porCodigo = db.prepare('SELECT * FROM productos WHERE codigo_barras = ?;').get('7750885000109') as Producto;
    assert.ok(porCodigo);
    assert.equal(porCodigo.nombre, 'Leche Gloria Azul 400g');

    const porTexto = db.prepare('SELECT * FROM productos WHERE nombre LIKE ?;').all('%Pan%') as Producto[];
    assert.equal(porTexto.length, 1);
    assert.equal(porTexto[0].nombre, 'Pan Francés');

    // 1.4 Filtro de productos por acabarse (stock_actual <= stock_minimo)
    const porAcabarse = db.prepare(`
      SELECT * FROM productos WHERE activo = 1 AND stock_actual <= stock_minimo;
    `).all() as Producto[];
    // Arroz (5 <= 5) y Pan (0 <= 10) deben estar en alerta
    assert.equal(porAcabarse.length, 2);
    const nombresPorAcabarse = porAcabarse.map((p) => p.nombre).sort();
    assert.deepEqual(nombresPorAcabarse, ['Arroz Costeño 1kg', 'Pan Francés']);

    // 1.5 Reposición rápida de stock (+20 unidades de Pan Francés)
    db.exec('BEGIN;');
    db.prepare('UPDATE productos SET stock_actual = stock_actual + 20 WHERE id = ?;').run('p_pan');
    db.prepare(`
      INSERT INTO movimientos_stock (id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en)
      VALUES (?, ?, 'INGRESO', ?, 20, NULL, 'Reposición en mostrador', ?);
    `).run('mov_1', 'p_pan', 20, ahoraISO());
    db.exec('COMMIT;');

    const panActualizado = db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get('p_pan') as { stock_actual: number };
    assert.equal(panActualizado.stock_actual, 20);

    const movStock = db.prepare('SELECT * FROM movimientos_stock WHERE producto_id = ?;').get('p_pan') as MovimientoStock;
    assert.equal(movStock.cantidad_delta, 20);
    assert.equal(movStock.stock_resultante, 20);
    assert.equal(movStock.tipo, 'INGRESO');
  });

  it('2. FLUJO CARRITO & REGLAS DE NEGOCIO: Bloqueo de stock 0, incrementos, decrementos y ventas rápidas', () => {
    const store = useCarritoStore.getState();

    const leche: Producto = {
      id: 'p_leche',
      codigo_barras: '7750885000109',
      nombre: 'Leche Gloria 400g',
      precio_compra_centimos: 340,
      precio_venta_centimos: 420,
      stock_actual: 2, // Solo 2 unidades disponibles
      stock_minimo: 1,
      es_acceso_rapido: 1,
      activo: 1,
      actualizado_en: ahoraISO(),
    };

    const atunAgotado: Producto = {
      id: 'p_atun',
      codigo_barras: '7750885000200',
      nombre: 'Atún Primor',
      precio_compra_centimos: 450,
      precio_venta_centimos: 550,
      stock_actual: 0, // Agotado
      stock_minimo: 2,
      es_acceso_rapido: 0,
      activo: 1,
      actualizado_en: ahoraISO(),
    };

    // 2.1 Intento de agregar producto agotado -> Bloqueado estrictamente
    const resAgotado = store.agregarProducto(atunAgotado);
    assert.equal(resAgotado.ok, false);
    assert.equal(resAgotado.motivo, 'SIN_STOCK');
    assert.equal(useCarritoStore.getState().items.length, 0);

    // 2.2 Agregar producto con stock disponible
    const resLeche1 = store.agregarProducto(leche);
    assert.equal(resLeche1.ok, true);
    assert.equal(useCarritoStore.getState().items.length, 1);
    assert.equal(useCarritoStore.getState().items[0].cantidad, 1);

    // 2.3 Incrementar a la cantidad máxima disponible (2 unidades)
    const key = useCarritoStore.getState().items[0].key;
    const resLeche2 = store.incrementarCantidad(key);
    assert.equal(resLeche2.ok, true);
    assert.equal(useCarritoStore.getState().items[0].cantidad, 2);

    // 2.4 Intentar exceder el stock disponible (3 unidades) -> Bloqueado
    const resLeche3 = store.incrementarCantidad(key);
    assert.equal(resLeche3.ok, false);
    assert.equal(resLeche3.motivo, 'STOCK_INSUFICIENTE');
    assert.equal(resLeche3.stockActual, 2);
    assert.equal(useCarritoStore.getState().items[0].cantidad, 2);

    // 2.5 Agregar venta rápida por monto libre (ej. S/ 1.50 de queso fresco al peso)
    store.agregarVentaRapida(150, 'Queso fresco 100g');
    assert.equal(useCarritoStore.getState().items.length, 2);

    // 2.6 Totales del carrito
    // 2 leches a 420 = 840 céntimos (S/ 8.40) + 1 queso a 150 = 990 céntimos (S/ 9.90)
    const items = useCarritoStore.getState().items;
    const totalCentimos = items.reduce((acc, it) => acc + it.precio_unitario_centimos * it.cantidad, 0);
    assert.equal(totalCentimos, 990);
    assert.equal(centimosToSoles(totalCentimos), 'S/ 9.90');

    // 2.7 Decrementar leche: de 2 a 1, y de 1 a 0 (eliminación automática)
    store.decrementarCantidad(key);
    assert.equal(useCarritoStore.getState().items.find((i) => i.key === key)?.cantidad, 1);

    store.decrementarCantidad(key);
    assert.equal(useCarritoStore.getState().items.find((i) => i.key === key), undefined);
    assert.equal(useCarritoStore.getState().items.length, 1); // Solo queda el queso
  });

  it('3. FLUJO COMPLETO DE VENTAS Y CAJA: Efectivo + vuelto, Yape, Fiado, Abonos y Anulación atómica', () => {
    // 3.0 Sembrar productos y clientes en BD
    db.prepare(`
      INSERT INTO productos (id, codigo_barras, nombre, precio_compra_centimos, precio_venta_centimos, stock_actual, stock_minimo, es_acceso_rapido, activo, actualizado_en)
      VALUES
        ('p1', '77501', 'Gaseosa 500ml', 180, 250, 10, 2, 1, 1, ?),
        ('p2', '77502', 'Galleta Soda', 60, 90, 20, 5, 1, 1, ?);
    `).run(ahoraISO(), ahoraISO());

    db.prepare(`
      INSERT INTO clientes (id, nombre, telefono, saldo_deuda_centimos, actualizado_en)
      VALUES ('cli_rosa', 'Doña Rosa', '999888777', 0, ?);
    `).run(ahoraISO());

    // Helper transaccional para ejecutar ventas de forma equivalente a `ventas.repo.ts`
    function ejecutarVenta(params: {
      id: string;
      ticket: number;
      metodo: MetodoPago;
      montoRecibido?: Centimos | null;
      clienteId?: string | null;
      items: { productoId: string | null; nombre: string; cant: number; precio: number; costo: number }[];
    }) {
      db.exec('BEGIN;');
      let total = 0;
      let costo = 0;
      for (const it of params.items) {
        total += it.precio * it.cant;
        costo += it.costo * it.cant;
      }

      let vuelto: Centimos | null = null;
      if (params.metodo === 'EFECTIVO') {
        const recibido = params.montoRecibido ?? total;
        vuelto = Math.max(0, recibido - total);
      }

      db.prepare(`
        INSERT INTO ventas (
          id, numero_ticket, cliente_id, total_centimos, costo_total_centimos,
          metodo_pago, monto_recibido_centimos, vuelto_centimos, estado, creado_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETADA', ?);
      `).run(
        params.id,
        params.ticket,
        params.clienteId ?? null,
        total,
        costo,
        params.metodo,
        params.montoRecibido ?? null,
        vuelto,
        ahoraISO()
      );

      for (const it of params.items) {
        db.prepare(`
          INSERT INTO detalle_ventas (
            id, venta_id, producto_id, descripcion_item, cantidad,
            precio_unitario_centimos, costo_unitario_centimos, subtotal_centimos
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
        `).run(
          `det_${params.id}_${it.productoId ?? 'libre'}`,
          params.id,
          it.productoId,
          it.nombre,
          it.cant,
          it.precio,
          it.costo,
          it.precio * it.cant
        );

        if (it.productoId) {
          db.prepare('UPDATE productos SET stock_actual = stock_actual - ? WHERE id = ?;').run(it.cant, it.productoId);
          const postStock = (db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get(it.productoId) as { stock_actual: number }).stock_actual;
          db.prepare(`
            INSERT INTO movimientos_stock (id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en)
            VALUES (?, ?, 'VENTA', ?, ?, ?, 'Venta mostrador', ?);
          `).run(`mov_${params.id}_${it.productoId}`, it.productoId, -it.cant, postStock, params.id, ahoraISO());
        }
      }

      if (params.metodo === 'FIADO' && params.clienteId) {
        db.prepare('UPDATE clientes SET saldo_deuda_centimos = saldo_deuda_centimos + ?, actualizado_en = ? WHERE id = ?;')
          .run(total, ahoraISO(), params.clienteId);
        const cliPost = db.prepare('SELECT saldo_deuda_centimos FROM clientes WHERE id = ?;').get(params.clienteId) as { saldo_deuda_centimos: number };
        db.prepare(`
          INSERT INTO movimientos_fiado (id, cliente_id, venta_id, tipo, monto_centimos, saldo_resultante_centimos, nota, creado_en)
          VALUES (?, ?, ?, 'CARGO', ?, ?, 'Venta fiada ticket #' || ?, ?);
        `).run(`movf_${params.id}`, params.clienteId, params.id, total, cliPost.saldo_deuda_centimos, params.ticket, ahoraISO());
      }

      // Encolar sync (operacion CHECK 'UPSERT')
      db.prepare(`
        INSERT INTO cola_sync (id, entidad, registro_id, operacion, payload_json, estado, creado_en)
        VALUES (?, 'ventas', ?, 'UPSERT', ?, 'PENDIENTE', ?);
      `).run(`sync_${params.id}`, params.id, JSON.stringify({ ticket: params.ticket, total }), ahoraISO());

      db.exec('COMMIT;');
    }

    // -------------------------------------------------------------
    // VENTA 1: En EFECTIVO (Ticket #1)
    // 2 Gaseosas (2 x S/ 2.50 = S/ 5.00) pagadas con billete de S/ 20.00
    // Vuelto esperado: S/ 15.00
    // -------------------------------------------------------------
    ejecutarVenta({
      id: 'vta_1',
      ticket: 1,
      metodo: 'EFECTIVO',
      montoRecibido: 2000,
      items: [{ productoId: 'p1', nombre: 'Gaseosa 500ml', cant: 2, precio: 250, costo: 180 }],
    });

    const v1 = db.prepare('SELECT * FROM ventas WHERE id = ?;').get('vta_1') as Venta;
    assert.equal(v1.total_centimos, 500);
    assert.equal(v1.monto_recibido_centimos, 2000);
    assert.equal(v1.vuelto_centimos, 1500);
    assert.equal(centimosToSoles(v1.vuelto_centimos), 'S/ 15.00');

    // Stock de p1 debe haber bajado de 10 a 8
    const stockP1 = (db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get('p1') as Producto).stock_actual;
    assert.equal(stockP1, 8);

    // -------------------------------------------------------------
    // VENTA 2: Por YAPE (Ticket #2)
    // 3 Galletas Soda (3 x S/ 0.90 = S/ 2.70)
    // -------------------------------------------------------------
    ejecutarVenta({
      id: 'vta_2',
      ticket: 2,
      metodo: 'YAPE',
      montoRecibido: 270,
      items: [{ productoId: 'p2', nombre: 'Galleta Soda', cant: 3, precio: 90, costo: 60 }],
    });

    const stockP2 = (db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get('p2') as Producto).stock_actual;
    assert.equal(stockP2, 17); // 20 - 3 = 17

    // -------------------------------------------------------------
    // VENTA 3: Al FIADO a Doña Rosa (Ticket #3)
    // 2 Gaseosas (S/ 5.00) + 2 Galletas (S/ 1.80) = S/ 6.80
    // -------------------------------------------------------------
    ejecutarVenta({
      id: 'vta_3',
      ticket: 3,
      metodo: 'FIADO',
      clienteId: 'cli_rosa',
      items: [
        { productoId: 'p1', nombre: 'Gaseosa 500ml', cant: 2, precio: 250, costo: 180 },
        { productoId: 'p2', nombre: 'Galleta Soda', cant: 2, precio: 90, costo: 60 },
      ],
    });

    // Doña Rosa ahora debe exactamente S/ 6.80 (680 céntimos)
    const cliRosa = db.prepare('SELECT * FROM clientes WHERE id = ?;').get('cli_rosa') as Cliente;
    assert.equal(cliRosa.saldo_deuda_centimos, 680);
    assert.equal(centimosToSoles(cliRosa.saldo_deuda_centimos), 'S/ 6.80');

    const movsRosa = db.prepare('SELECT * FROM movimientos_fiado WHERE cliente_id = ?;').all('cli_rosa') as MovimientoFiado[];
    assert.equal(movsRosa.length, 1);
    assert.equal(movsRosa[0].tipo, 'CARGO');
    assert.equal(movsRosa[0].monto_centimos, 680);
    assert.equal(movsRosa[0].saldo_resultante_centimos, 680);

    // -------------------------------------------------------------
    // 3.4 ABONO DE DEUDA: Doña Rosa abona S/ 5.00 en efectivo
    // Deuda resultante debe ser S/ 1.80 (180 céntimos)
    // -------------------------------------------------------------
    db.exec('BEGIN;');
    db.prepare('UPDATE clientes SET saldo_deuda_centimos = saldo_deuda_centimos - 500, actualizado_en = ? WHERE id = ?;')
      .run(ahoraISO(), 'cli_rosa');
    const postAbonoSaldo = (db.prepare('SELECT saldo_deuda_centimos FROM clientes WHERE id = ?;').get('cli_rosa') as Cliente).saldo_deuda_centimos;
    db.prepare(`
      INSERT INTO movimientos_fiado (id, cliente_id, venta_id, tipo, monto_centimos, saldo_resultante_centimos, nota, creado_en)
      VALUES (?, ?, NULL, 'ABONO', 500, ?, 'Abono parcial en mostrador', ?);
    `).run('movf_abono_1', 'cli_rosa', postAbonoSaldo, ahoraISO());
    db.exec('COMMIT;');

    assert.equal(postAbonoSaldo, 180);
    assert.equal(centimosToSoles(postAbonoSaldo), 'S/ 1.80');

    // -------------------------------------------------------------
    // 3.5 AUDITORÍA DE CAJA DEL DÍA
    // - Venta 1 (Efectivo): S/ 5.00
    // - Venta 2 (Yape): S/ 2.70
    // - Venta 3 (Fiado): S/ 6.80
    // Total vendido = 500 + 270 + 680 = S/ 14.50 (1450 céntimos)
    // Dinero ingresado hoy = Efectivo (500) + Yape (270) + Abono (500) = S/ 12.70 (1270 céntimos)
    // Ganancia aproximada:
    //   V1: 500 - 360 = 140
    //   V2: 270 - 180 = 90
    //   V3: 680 - (360 + 120) = 200
    //   Total Ganancia = 140 + 90 + 200 = 430 céntimos (S/ 4.30)
    // -------------------------------------------------------------
    const hoy = hoyISO();
    const cajaVentas = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'EFECTIVO' THEN total_centimos ELSE 0 END), 0) AS efectivo,
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'YAPE' THEN total_centimos ELSE 0 END), 0) AS yape,
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'PLIN' THEN total_centimos ELSE 0 END), 0) AS plin,
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'FIADO' THEN total_centimos ELSE 0 END), 0) AS fiado,
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' THEN (total_centimos - costo_total_centimos) ELSE 0 END), 0) AS ganancia,
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' THEN 1 ELSE 0 END), 0) AS completadas
      FROM ventas
      WHERE creado_en LIKE ?;
    `).get(`${hoy}%`) as { efectivo: number; yape: number; plin: number; fiado: number; ganancia: number; completadas: number };

    const cajaAbonos = db.prepare(`
      SELECT COALESCE(SUM(monto_centimos), 0) AS abonos
      FROM movimientos_fiado
      WHERE tipo = 'ABONO' AND creado_en LIKE ?;
    `).get(`${hoy}%`) as { abonos: number };

    const totalVendido = cajaVentas.efectivo + cajaVentas.yape + cajaVentas.plin + cajaVentas.fiado;
    const dineroIngresado = cajaVentas.efectivo + cajaVentas.yape + cajaVentas.plin + cajaAbonos.abonos;

    assert.equal(totalVendido, 1450);
    assert.equal(dineroIngresado, 1270);
    assert.equal(cajaVentas.ganancia, 430);
    assert.equal(cajaVentas.completadas, 3);
    assert.equal(cajaAbonos.abonos, 500);

    // -------------------------------------------------------------
    // 3.6 ANULACIÓN DE VENTA: Anular Ticket #1 (Gaseosas S/ 5.00 en efectivo)
    // - Debe devolver el stock de p1 (de 6 a 8)
    // - Debe marcar estado = 'ANULADA'
    // - Debe excluirse de la Caja del Día (total vendido baja de 14.50 a 9.50)
    // -------------------------------------------------------------
    db.exec('BEGIN;');
    db.prepare("UPDATE ventas SET estado = 'ANULADA' WHERE id = 'vta_1';").run();

    // Restituir stock
    const detallesV1 = db.prepare('SELECT * FROM detalle_ventas WHERE venta_id = ?;').all('vta_1') as { producto_id: string; cantidad: number }[];
    for (const d of detallesV1) {
      db.prepare('UPDATE productos SET stock_actual = stock_actual + ? WHERE id = ?;').run(d.cantidad, d.producto_id);
      const postStock = (db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get(d.producto_id) as { stock_actual: number }).stock_actual;
      db.prepare(`
        INSERT INTO movimientos_stock (id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en)
        VALUES (?, ?, 'DEVOLUCION_ANULACION', ?, ?, 'vta_1', 'Anulación de ticket #1', ?);
      `).run(`mov_anula_${d.producto_id}`, d.producto_id, d.cantidad, postStock, ahoraISO());
    }
    db.exec('COMMIT;');

    // Verificar restitución de stock
    const stockP1PostAnulacion = (db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get('p1') as Producto).stock_actual;
    assert.equal(stockP1PostAnulacion, 8); // Se devolvieron las 2 gaseosas

    // Verificar que la Caja del Día ahora refleja solo las 2 ventas completadas
    const cajaPostAnulacion = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'EFECTIVO' THEN total_centimos ELSE 0 END), 0) AS efectivo,
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' THEN total_centimos ELSE 0 END), 0) AS total_vendido,
        COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' THEN 1 ELSE 0 END), 0) AS completadas,
        COALESCE(SUM(CASE WHEN estado = 'ANULADA' THEN 1 ELSE 0 END), 0) AS anuladas
      FROM ventas
      WHERE creado_en LIKE ?;
    `).get(`${hoy}%`) as { efectivo: number; total_vendido: number; completadas: number; anuladas: number };

    assert.equal(cajaPostAnulacion.efectivo, 0); // Venta en efectivo fue anulada
    assert.equal(cajaPostAnulacion.total_vendido, 950); // 270 (Yape) + 680 (Fiado)
    assert.equal(cajaPostAnulacion.completadas, 2);
    assert.equal(cajaPostAnulacion.anuladas, 1);

    // -------------------------------------------------------------
    // 3.7 COLA SYNC: Todas las mutaciones quedaron registradas para sync
    // -------------------------------------------------------------
    const pendientesSync = db.prepare("SELECT * FROM cola_sync WHERE estado = 'PENDIENTE';").all();
    assert.ok(pendientesSync.length >= 3);
  });

  it('4. PRUEBA DE INTEGRIDAD TRANSACCIONAL: Si el stock no alcanza a mitad de transacción, nada se guarda', () => {
    db.prepare(`
      INSERT INTO productos (id, codigo_barras, nombre, precio_compra_centimos, precio_venta_centimos, stock_actual, stock_minimo, es_acceso_rapido, activo, actualizado_en)
      VALUES
        ('px1', '881', 'Aceite 1L', 600, 750, 1, 1, 1, 1, ?),
        ('px2', '882', 'Fideos 500g', 180, 250, 0, 1, 1, 1, ?); -- 0 stock
    `).run(ahoraISO(), ahoraISO());

    // Intentar transacción donde el 2do producto falla
    assert.throws(() => {
      db.exec('BEGIN;');
      db.prepare('UPDATE productos SET stock_actual = stock_actual - 1 WHERE id = ?;').run('px1');
      // px2 no tiene stock, forzamos error / verificación
      const stockPx2 = (db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get('px2') as Producto).stock_actual;
      if (stockPx2 < 1) {
        throw new Error('Stock insuficiente para Fideos 500g');
      }
      db.exec('COMMIT;');
    }, /Stock insuficiente/);

    // Como fue abortada sin COMMIT, el rollback deja px1 intacto
    db.exec('ROLLBACK;');
    const stockPx1 = (db.prepare('SELECT stock_actual FROM productos WHERE id = ?;').get('px1') as Producto).stock_actual;
    assert.equal(stockPx1, 1); // No cambió
  });
});
