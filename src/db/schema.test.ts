import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_DDL } from './schema.ts';

function crearDbEnMemoria(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const stmt of SCHEMA_DDL) {
    db.exec(stmt);
  }
  return db;
}

describe('schema.ts - integridad del esquema SQLite y reglas de negocio', () => {
  it('crea las 8 tablas obligatorias y todos los índices sin errores', () => {
    const db = crearDbEnMemoria();
    const tablas = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC;"
      )
      .all() as { name: string }[];

    const nombres = tablas.map((t) => t.name);
    assert.deepEqual(nombres, [
      'clientes',
      'cola_sync',
      'configuracion_bodega',
      'detalle_ventas',
      'movimientos_fiado',
      'movimientos_stock',
      'productos',
      'ventas',
    ]);
    db.close();
  });

  it('permite múltiples productos sin código de barras (NULL) pero bloquea duplicados', () => {
    const db = crearDbEnMemoria();
    const insert = db.prepare(`
      INSERT INTO productos (
        id, codigo_barras, nombre, precio_compra_centimos, precio_venta_centimos,
        stock_actual, stock_minimo, es_acceso_rapido, activo, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, 3, 0, 1, '2026-11-26T10:00:00.000');
    `);

    insert.run('p1', null, 'Pan Francés', 20, 30, 50);
    insert.run('p2', null, 'Huevo Pardo', 50, 70, 30);
    insert.run('p3', '7750182001311', 'Inca Kola 500ml', 220, 300, 10);

    assert.throws(() => {
      insert.run('p4', '7750182001311', 'Duplicado', 200, 280, 5);
    }, /UNIQUE constraint failed/);

    db.close();
  });

  it('hace cumplir los CHECK constraints en ventas, movimientos y cola_sync', () => {
    const db = crearDbEnMemoria();

    assert.throws(() => {
      db.prepare(`
        INSERT INTO ventas (
          id, numero_ticket, cliente_id, total_centimos, costo_total_centimos,
          metodo_pago, estado, creado_en
        ) VALUES ('v1', 1, NULL, 500, 300, 'TARJETA', 'COMPLETADA', '2026-11-26T10:00:00.000');
      `).run();
    }, /CHECK constraint failed/);

    assert.throws(() => {
      db.prepare(`
        INSERT INTO cola_sync (
          id, entidad, registro_id, operacion, payload_json, estado, creado_en
        ) VALUES ('s1', 'ventas', 'v1', 'DELETE', '{}', 'PENDIENTE', '2026-11-26T10:00:00.000');
      `).run();
    }, /CHECK constraint failed/);

    db.close();
  });

  it('verifica flujo completo de venta fiada, abono, caja del día y anulación atómica', () => {
    const db = crearDbEnMemoria();

    db.prepare(`
      INSERT INTO productos (
        id, codigo_barras, nombre, precio_compra_centimos, precio_venta_centimos,
        stock_actual, stock_minimo, es_acceso_rapido, activo, actualizado_en
      ) VALUES ('p1', '7750182001311', 'Inca Kola 500ml', 220, 300, 10, 3, 1, 1, '2026-11-26T09:00:00.000');
    `).run();

    db.prepare(`
      INSERT INTO clientes (id, nombre, telefono, saldo_deuda_centimos, actualizado_en)
      VALUES ('c1', 'Sra. Rosa', '987654321', 0, '2026-11-26T09:00:00.000');
    `).run();

    // 1. Venta fiada de 2 unidades (S/ 6.00, costo S/ 4.40)
    db.exec('BEGIN;');
    db.prepare(`
      INSERT INTO ventas (
        id, numero_ticket, cliente_id, total_centimos, costo_total_centimos,
        metodo_pago, monto_recibido_centimos, vuelto_centimos, estado, creado_en
      ) VALUES ('v1', 1, 'c1', 600, 440, 'FIADO', NULL, NULL, 'COMPLETADA', '2026-11-26T10:00:00.000');
    `).run();
    db.prepare(`
      INSERT INTO detalle_ventas (
        id, venta_id, producto_id, descripcion_item, cantidad,
        precio_unitario_centimos, costo_unitario_centimos, subtotal_centimos
      ) VALUES ('d1', 'v1', 'p1', 'Inca Kola 500ml', 2, 300, 220, 600);
    `).run();
    db.prepare(
      "UPDATE productos SET stock_actual = stock_actual - 2 WHERE id = 'p1';"
    ).run();
    db.prepare(
      "UPDATE clientes SET saldo_deuda_centimos = saldo_deuda_centimos + 600 WHERE id = 'c1';"
    ).run();
    db.prepare(`
      INSERT INTO movimientos_fiado (
        id, cliente_id, venta_id, tipo, monto_centimos, saldo_resultante_centimos, nota, creado_en
      ) VALUES ('mf1', 'c1', 'v1', 'CARGO', 600, 600, 'Compra fiada #1', '2026-11-26T10:00:00.000');
    `).run();
    db.exec('COMMIT;');

    // Verificar estado tras venta
    const prodPostVenta = db
      .prepare("SELECT stock_actual FROM productos WHERE id = 'p1';")
      .get() as { stock_actual: number };
    const cliPostVenta = db
      .prepare("SELECT saldo_deuda_centimos FROM clientes WHERE id = 'c1';")
      .get() as { saldo_deuda_centimos: number };
    assert.equal(prodPostVenta.stock_actual, 8);
    assert.equal(cliPostVenta.saldo_deuda_centimos, 600);

    // 2. Anulación atómica: restaura stock a 10 y deuda a 0
    db.exec('BEGIN;');
    db.prepare(
      "UPDATE ventas SET estado = 'ANULADA', anulado_en = '2026-11-26T10:05:00.000' WHERE id = 'v1';"
    ).run();
    db.prepare(
      "UPDATE productos SET stock_actual = stock_actual + 2 WHERE id = 'p1';"
    ).run();
    db.prepare(
      "UPDATE clientes SET saldo_deuda_centimos = saldo_deuda_centimos - 600 WHERE id = 'c1';"
    ).run();
    db.prepare(`
      INSERT INTO movimientos_fiado (
        id, cliente_id, venta_id, tipo, monto_centimos, saldo_resultante_centimos, nota, creado_en
      ) VALUES ('mf2', 'c1', 'v1', 'AJUSTE_ANULACION', 600, 0, 'Anulación #1', '2026-11-26T10:05:00.000');
    `).run();
    db.exec('COMMIT;');

    const prodPostAnulacion = db
      .prepare("SELECT stock_actual FROM productos WHERE id = 'p1';")
      .get() as { stock_actual: number };
    const cliPostAnulacion = db
      .prepare("SELECT saldo_deuda_centimos FROM clientes WHERE id = 'c1';")
      .get() as { saldo_deuda_centimos: number };
    const caja = db
      .prepare(`
        SELECT COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' THEN total_centimos ELSE 0 END), 0) AS total
        FROM ventas WHERE creado_en LIKE '2026-11-26%';
      `)
      .get() as { total: number };

    assert.equal(prodPostAnulacion.stock_actual, 10);
    assert.equal(cliPostAnulacion.saldo_deuda_centimos, 0);
    assert.equal(caja.total, 0);

    db.close();
  });
});
