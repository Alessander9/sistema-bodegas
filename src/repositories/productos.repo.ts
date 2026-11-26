import {
  ahoraLocalISO,
  generarId,
  getDatabase,
  withTransaction,
} from '../db/client';
import { assertCentimosEntero } from '../domain/money';
import type {
  ActualizarProductoInput,
  CrearProductoInput,
  Producto,
} from '../domain/types';
import { encolarSyncTx } from './sync.repo';

function normalizarCodigoBarras(codigo?: string | null): string | null {
  if (!codigo) return null;
  const trimmed = codigo.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function assertEnteroNoNegativo(valor: number, campo: string): number {
  if (!Number.isInteger(valor) || valor < 0) {
    throw new Error(`El campo "${campo}" debe ser un entero mayor o igual a 0.`);
  }
  return valor;
}

export async function obtenerProductoPorId(id: string): Promise<Producto | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Producto>(
    'SELECT * FROM productos WHERE id = ?;',
    [id]
  );
  return row ?? null;
}

export async function buscarPorCodigoBarras(
  codigoBarras: string
): Promise<Producto | null> {
  const codigo = normalizarCodigoBarras(codigoBarras);
  if (!codigo) return null;

  const db = await getDatabase();
  const row = await db.getFirstAsync<Producto>(
    `SELECT *
     FROM productos
     WHERE codigo_barras = ? AND activo = 1
     LIMIT 1;`,
    [codigo]
  );
  return row ?? null;
}

export async function buscarProductos(opciones?: {
  query?: string;
  soloPorAcabarse?: boolean;
  incluirInactivos?: boolean;
}): Promise<Producto[]> {
  const db = await getDatabase();
  const condiciones: string[] = [];
  const params: (string | number)[] = [];

  if (!opciones?.incluirInactivos) {
    condiciones.push('activo = 1');
  }

  if (opciones?.soloPorAcabarse) {
    condiciones.push('stock_actual <= stock_minimo');
  }

  const q = opciones?.query?.trim();
  if (q && q.length > 0) {
    condiciones.push('(nombre LIKE ? OR codigo_barras LIKE ?)');
    const pattern = `%${q}%`;
    params.push(pattern, pattern);
  }

  const whereClause =
    condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';

  return db.getAllAsync<Producto>(
    `SELECT *
     FROM productos
     ${whereClause}
     ORDER BY
       CASE WHEN stock_actual <= stock_minimo THEN 0 ELSE 1 END ASC,
       nombre ASC;`,
    params
  );
}

export async function listarAccesosRapidos(): Promise<Producto[]> {
  const db = await getDatabase();
  return db.getAllAsync<Producto>(
    `SELECT *
     FROM productos
     WHERE activo = 1 AND es_acceso_rapido = 1
     ORDER BY nombre ASC;`
  );
}

export async function contarProductosPorAcabarse(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total
     FROM productos
     WHERE activo = 1 AND stock_actual <= stock_minimo;`
  );
  return row?.total ?? 0;
}

export async function crearProducto(input: CrearProductoInput): Promise<Producto> {
  const nombre = input.nombre.trim();
  if (nombre.length === 0) {
    throw new Error('El nombre del producto es obligatorio.');
  }

  const precioCompra = assertCentimosEntero(
    input.precio_compra_centimos,
    'precio_compra_centimos'
  );
  const precioVenta = assertCentimosEntero(
    input.precio_venta_centimos,
    'precio_venta_centimos'
  );
  if (precioCompra < 0) {
    throw new Error('El precio de compra no puede ser negativo.');
  }
  if (precioVenta <= 0) {
    throw new Error('El precio de venta debe ser mayor a S/ 0.00.');
  }

  const stockInicial = assertEnteroNoNegativo(input.stock_inicial, 'stock_inicial');
  const stockMinimo = assertEnteroNoNegativo(
    input.stock_minimo ?? 3,
    'stock_minimo'
  );
  const codigoBarras = normalizarCodigoBarras(input.codigo_barras);
  const esAccesoRapido = input.es_acceso_rapido ? 1 : 0;

  return withTransaction(async (db) => {
    if (codigoBarras) {
      const existente = await db.getFirstAsync<{ id: string; nombre: string }>(
        'SELECT id, nombre FROM productos WHERE codigo_barras = ? LIMIT 1;',
        [codigoBarras]
      );
      if (existente) {
        throw new Error(
          `El código de barras ya pertenece a "${existente.nombre}".`
        );
      }
    }

    const id = generarId('prod');
    const ahora = ahoraLocalISO();

    const producto: Producto = {
      id,
      codigo_barras: codigoBarras,
      nombre,
      precio_compra_centimos: precioCompra,
      precio_venta_centimos: precioVenta,
      stock_actual: stockInicial,
      stock_minimo: stockMinimo,
      es_acceso_rapido: esAccesoRapido,
      activo: 1,
      actualizado_en: ahora,
    };

    await db.runAsync(
      `INSERT INTO productos (
        id, codigo_barras, nombre, precio_compra_centimos, precio_venta_centimos,
        stock_actual, stock_minimo, es_acceso_rapido, activo, actualizado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        producto.id,
        producto.codigo_barras,
        producto.nombre,
        producto.precio_compra_centimos,
        producto.precio_venta_centimos,
        producto.stock_actual,
        producto.stock_minimo,
        producto.es_acceso_rapido,
        producto.activo,
        producto.actualizado_en,
      ]
    );

    if (stockInicial > 0) {
      const movId = generarId('mstock');
      await db.runAsync(
        `INSERT INTO movimientos_stock (
          id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en
        ) VALUES (?, ?, 'INGRESO', ?, ?, NULL, 'Stock inicial', ?);`,
        [movId, producto.id, stockInicial, stockInicial, ahora]
      );
    }

    await encolarSyncTx(db, {
      entidad: 'productos',
      registro_id: producto.id,
      operacion: 'UPSERT',
      payload: producto,
    });

    return producto;
  });
}

export async function actualizarProducto(
  id: string,
  input: ActualizarProductoInput
): Promise<Producto> {
  return withTransaction(async (db) => {
    const actual = await db.getFirstAsync<Producto>(
      'SELECT * FROM productos WHERE id = ?;',
      [id]
    );
    if (!actual) {
      throw new Error('Producto no encontrado.');
    }

    const nombre =
      input.nombre !== undefined ? input.nombre.trim() : actual.nombre;
    if (nombre.length === 0) {
      throw new Error('El nombre del producto es obligatorio.');
    }

    const codigoBarras =
      input.codigo_barras !== undefined
        ? normalizarCodigoBarras(input.codigo_barras)
        : actual.codigo_barras;

    if (codigoBarras && codigoBarras !== actual.codigo_barras) {
      const duplicado = await db.getFirstAsync<{ id: string; nombre: string }>(
        'SELECT id, nombre FROM productos WHERE codigo_barras = ? AND id != ? LIMIT 1;',
        [codigoBarras, id]
      );
      if (duplicado) {
        throw new Error(
          `El código de barras ya pertenece a "${duplicado.nombre}".`
        );
      }
    }

    const precioCompra =
      input.precio_compra_centimos !== undefined
        ? assertCentimosEntero(
            input.precio_compra_centimos,
            'precio_compra_centimos'
          )
        : actual.precio_compra_centimos;
    const precioVenta =
      input.precio_venta_centimos !== undefined
        ? assertCentimosEntero(
            input.precio_venta_centimos,
            'precio_venta_centimos'
          )
        : actual.precio_venta_centimos;

    if (precioCompra < 0) {
      throw new Error('El precio de compra no puede ser negativo.');
    }
    if (precioVenta <= 0) {
      throw new Error('El precio de venta debe ser mayor a S/ 0.00.');
    }

    const stockMinimo =
      input.stock_minimo !== undefined
        ? assertEnteroNoNegativo(input.stock_minimo, 'stock_minimo')
        : actual.stock_minimo;

    const esAccesoRapido: 0 | 1 =
      input.es_acceso_rapido !== undefined
        ? input.es_acceso_rapido
          ? 1
          : 0
        : actual.es_acceso_rapido;

    const activo: 0 | 1 =
      input.activo !== undefined ? (input.activo ? 1 : 0) : actual.activo;

    const ahora = ahoraLocalISO();

    const actualizado: Producto = {
      ...actual,
      codigo_barras: codigoBarras,
      nombre,
      precio_compra_centimos: precioCompra,
      precio_venta_centimos: precioVenta,
      stock_minimo: stockMinimo,
      es_acceso_rapido: esAccesoRapido,
      activo,
      actualizado_en: ahora,
    };

    await db.runAsync(
      `UPDATE productos
       SET codigo_barras = ?,
           nombre = ?,
           precio_compra_centimos = ?,
           precio_venta_centimos = ?,
           stock_minimo = ?,
           es_acceso_rapido = ?,
           activo = ?,
           actualizado_en = ?
       WHERE id = ?;`,
      [
        actualizado.codigo_barras,
        actualizado.nombre,
        actualizado.precio_compra_centimos,
        actualizado.precio_venta_centimos,
        actualizado.stock_minimo,
        actualizado.es_acceso_rapido,
        actualizado.activo,
        actualizado.actualizado_en,
        id,
      ]
    );

    await encolarSyncTx(db, {
      entidad: 'productos',
      registro_id: actualizado.id,
      operacion: 'UPSERT',
      payload: actualizado,
    });

    return actualizado;
  });
}

/**
 * Ingreso de mercadería / reposición rápida de stock.
 * Ejecutado atómicamente actualizando `productos` + `movimientos_stock` + `cola_sync`.
 */
export async function ingresarStock(
  productoId: string,
  cantidad: number,
  nota = 'Ingreso de mercadería'
): Promise<Producto> {
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error('La cantidad a ingresar debe ser un entero mayor a 0.');
  }

  return withTransaction(async (db) => {
    const producto = await db.getFirstAsync<Producto>(
      'SELECT * FROM productos WHERE id = ?;',
      [productoId]
    );
    if (!producto) {
      throw new Error('Producto no encontrado.');
    }

    const nuevoStock = producto.stock_actual + cantidad;
    const ahora = ahoraLocalISO();

    await db.runAsync(
      `UPDATE productos
       SET stock_actual = ?, actualizado_en = ?
       WHERE id = ?;`,
      [nuevoStock, ahora, productoId]
    );

    const movId = generarId('mstock');
    await db.runAsync(
      `INSERT INTO movimientos_stock (
        id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en
      ) VALUES (?, ?, 'INGRESO', ?, ?, NULL, ?, ?);`,
      [movId, productoId, cantidad, nuevoStock, nota, ahora]
    );

    const actualizado: Producto = {
      ...producto,
      stock_actual: nuevoStock,
      actualizado_en: ahora,
    };

    await encolarSyncTx(db, {
      entidad: 'productos',
      registro_id: actualizado.id,
      operacion: 'UPSERT',
      payload: actualizado,
    });

    await encolarSyncTx(db, {
      entidad: 'movimientos_stock',
      registro_id: movId,
      operacion: 'UPSERT',
      payload: {
        id: movId,
        producto_id: productoId,
        tipo: 'INGRESO',
        cantidad_delta: cantidad,
        stock_resultante: nuevoStock,
        referencia_id: null,
        nota,
        creado_en: ahora,
      },
    });

    return actualizado;
  });
}

/**
 * Ajuste manual de inventario (conteo físico).
 */
export async function ajustarStock(
  productoId: string,
  nuevoStock: number,
  nota = 'Ajuste de inventario'
): Promise<Producto> {
  assertEnteroNoNegativo(nuevoStock, 'nuevoStock');

  return withTransaction(async (db) => {
    const producto = await db.getFirstAsync<Producto>(
      'SELECT * FROM productos WHERE id = ?;',
      [productoId]
    );
    if (!producto) {
      throw new Error('Producto no encontrado.');
    }

    const delta = nuevoStock - producto.stock_actual;
    if (delta === 0) {
      return producto;
    }

    const ahora = ahoraLocalISO();

    await db.runAsync(
      `UPDATE productos
       SET stock_actual = ?, actualizado_en = ?
       WHERE id = ?;`,
      [nuevoStock, ahora, productoId]
    );

    const movId = generarId('mstock');
    await db.runAsync(
      `INSERT INTO movimientos_stock (
        id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en
      ) VALUES (?, ?, 'AJUSTE', ?, ?, NULL, ?, ?);`,
      [movId, productoId, delta, nuevoStock, nota, ahora]
    );

    const actualizado: Producto = {
      ...producto,
      stock_actual: nuevoStock,
      actualizado_en: ahora,
    };

    await encolarSyncTx(db, {
      entidad: 'productos',
      registro_id: actualizado.id,
      operacion: 'UPSERT',
      payload: actualizado,
    });

    return actualizado;
  });
}
