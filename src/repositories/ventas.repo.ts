import {
  ahoraLocalISO,
  fechaLocalHoy,
  generarId,
  getDatabase,
  withTransaction,
} from '../db/client';
import { assertCentimosEntero } from '../domain/money';
import type {
  Centimos,
  Cliente,
  DetalleVenta,
  ProcesarVentaInput,
  Producto,
  Venta,
  VentaConDetalle,
} from '../domain/types';
import { encolarSyncTx } from './sync.repo';

export class StockInsuficienteError extends Error {
  readonly productoId: string;
  readonly nombreProducto: string;
  readonly stockActual: number;
  readonly cantidadSolicitada: number;

  constructor(params: {
    productoId: string;
    nombreProducto: string;
    stockActual: number;
    cantidadSolicitada: number;
  }) {
    super(
      `Sin stock suficiente para "${params.nombreProducto}" (disponible: ${params.stockActual}, solicitado: ${params.cantidadSolicitada}).`
    );
    this.name = 'StockInsuficienteError';
    this.productoId = params.productoId;
    this.nombreProducto = params.nombreProducto;
    this.stockActual = params.stockActual;
    this.cantidadSolicitada = params.cantidadSolicitada;
  }
}

/**
 * Procesa una venta completa dentro de una única transacción atómica SQLite:
 * - Valida stock obligatorio para todo ítem de catálogo.
 * - Inserta `ventas` + `detalle_ventas`.
 * - Descuenta `productos.stock_actual` y registra `movimientos_stock` ('VENTA').
 * - Si `metodo_pago === 'FIADO'`, incrementa `clientes.saldo_deuda_centimos` y registra `CARGO`.
 * - Encola eventos en `cola_sync`.
 */
export async function procesarVenta(
  input: ProcesarVentaInput
): Promise<VentaConDetalle> {
  if (!input.items || input.items.length === 0) {
    throw new Error('El carrito está vacío.');
  }

  if (input.metodo_pago === 'FIADO' && !input.cliente_id) {
    throw new Error('Debes seleccionar un cliente para vender al fiado.');
  }

  return withTransaction(async (db) => {
    // 1. Consolidar demanda por producto_id y validar stock en SQLite
    const demandaPorProducto = new Map<string, number>();
    for (const item of input.items) {
      if (!Number.isInteger(item.cantidad) || item.cantidad <= 0) {
        throw new Error(`Cantidad inválida para "${item.nombre}".`);
      }
      assertCentimosEntero(item.precio_unitario_centimos, 'precio_unitario_centimos');
      if (item.precio_unitario_centimos <= 0) {
        throw new Error(`El precio de "${item.nombre}" debe ser mayor a S/ 0.00.`);
      }
      if (item.tipo === 'PRODUCTO') {
        const acum = demandaPorProducto.get(item.producto_id) ?? 0;
        demandaPorProducto.set(item.producto_id, acum + item.cantidad);
      }
    }

    const productosDb = new Map<string, Producto>();
    for (const [productoId, cantidadRequerida] of demandaPorProducto.entries()) {
      const prod = await db.getFirstAsync<Producto>(
        'SELECT * FROM productos WHERE id = ? AND activo = 1;',
        [productoId]
      );
      if (!prod) {
        throw new Error('Uno de los productos ya no existe o está inactivo.');
      }
      if (prod.stock_actual < cantidadRequerida) {
        throw new StockInsuficienteError({
          productoId: prod.id,
          nombreProducto: prod.nombre,
          stockActual: prod.stock_actual,
          cantidadSolicitada: cantidadRequerida,
        });
      }
      productosDb.set(productoId, prod);
    }

    // 2. Validar cliente si es FIADO
    let clienteFiado: Cliente | null = null;
    if (input.metodo_pago === 'FIADO') {
      clienteFiado = await db.getFirstAsync<Cliente>(
        'SELECT * FROM clientes WHERE id = ?;',
        [input.cliente_id ?? null]
      );
      if (!clienteFiado) {
        throw new Error('El cliente seleccionado no existe.');
      }
    }

    // 3. Calcular totales en céntimos enteros
    let totalCentimos: Centimos = 0;
    let costoTotalCentimos: Centimos = 0;

    const ventaId = generarId('vta');
    const ahora = ahoraLocalISO();

    const detalles: DetalleVenta[] = input.items.map((item) => {
      if (item.tipo === 'PRODUCTO') {
        const prod = productosDb.get(item.producto_id)!;
        const precioUnit = prod.precio_venta_centimos;
        const costoUnit = prod.precio_compra_centimos;
        const subtotal = precioUnit * item.cantidad;
        totalCentimos += subtotal;
        costoTotalCentimos += costoUnit * item.cantidad;

        return {
          id: generarId('det'),
          venta_id: ventaId,
          producto_id: prod.id,
          descripcion_item: prod.nombre,
          cantidad: item.cantidad,
          precio_unitario_centimos: precioUnit,
          costo_unitario_centimos: costoUnit,
          subtotal_centimos: subtotal,
        };
      }

      // Venta rápida por monto libre (producto_id = NULL, costo = 0)
      const subtotal = item.precio_unitario_centimos * item.cantidad;
      totalCentimos += subtotal;
      return {
        id: generarId('det'),
        venta_id: ventaId,
        producto_id: null,
        descripcion_item: item.nombre.trim() || 'Venta rápida',
        cantidad: item.cantidad,
        precio_unitario_centimos: item.precio_unitario_centimos,
        costo_unitario_centimos: 0,
        subtotal_centimos: subtotal,
      };
    });

    // 4. Calcular monto recibido y vuelto
    let montoRecibido: Centimos | null = null;
    let vuelto: Centimos | null = null;

    if (input.metodo_pago === 'EFECTIVO') {
      const recibido =
        input.monto_recibido_centimos != null
          ? assertCentimosEntero(
              input.monto_recibido_centimos,
              'monto_recibido_centimos'
            )
          : totalCentimos;
      if (recibido < totalCentimos) {
        throw new Error('El monto recibido en efectivo es menor al total a cobrar.');
      }
      montoRecibido = recibido;
      vuelto = recibido - totalCentimos;
    } else if (input.metodo_pago === 'YAPE' || input.metodo_pago === 'PLIN') {
      montoRecibido = totalCentimos;
      vuelto = 0;
    }

    // 5. Correlativo legible de ticket
    const ticketRow = await db.getFirstAsync<{ ultimo: number }>(
      'SELECT COALESCE(MAX(numero_ticket), 0) AS ultimo FROM ventas;'
    );
    const numeroTicket = (ticketRow?.ultimo ?? 0) + 1;

    const venta: Venta = {
      id: ventaId,
      numero_ticket: numeroTicket,
      cliente_id: clienteFiado?.id ?? null,
      total_centimos: totalCentimos,
      costo_total_centimos: costoTotalCentimos,
      metodo_pago: input.metodo_pago,
      monto_recibido_centimos: montoRecibido,
      vuelto_centimos: vuelto,
      estado: 'COMPLETADA',
      motivo_anulacion: null,
      creado_en: ahora,
      anulado_en: null,
    };

    // 6. Insertar cabecera de venta
    await db.runAsync(
      `INSERT INTO ventas (
        id, numero_ticket, cliente_id, total_centimos, costo_total_centimos,
        metodo_pago, monto_recibido_centimos, vuelto_centimos, estado,
        motivo_anulacion, creado_en, anulado_en
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETADA', NULL, ?, NULL);`,
      [
        venta.id,
        venta.numero_ticket,
        venta.cliente_id,
        venta.total_centimos,
        venta.costo_total_centimos,
        venta.metodo_pago,
        venta.monto_recibido_centimos,
        venta.vuelto_centimos,
        venta.creado_en,
      ]
    );

    // 7. Insertar detalle de venta
    for (const det of detalles) {
      await db.runAsync(
        `INSERT INTO detalle_ventas (
          id, venta_id, producto_id, descripcion_item, cantidad,
          precio_unitario_centimos, costo_unitario_centimos, subtotal_centimos
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          det.id,
          det.venta_id,
          det.producto_id,
          det.descripcion_item,
          det.cantidad,
          det.precio_unitario_centimos,
          det.costo_unitario_centimos,
          det.subtotal_centimos,
        ]
      );
    }

    // 8. Descontar stock y registrar movimientos_stock por producto
    for (const [productoId, cantidadVendida] of demandaPorProducto.entries()) {
      const prod = productosDb.get(productoId)!;
      const stockResultante = prod.stock_actual - cantidadVendida;

      await db.runAsync(
        `UPDATE productos
         SET stock_actual = ?, actualizado_en = ?
         WHERE id = ?;`,
        [stockResultante, ahora, productoId]
      );

      const movStockId = generarId('mstock');
      await db.runAsync(
        `INSERT INTO movimientos_stock (
          id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en
        ) VALUES (?, ?, 'VENTA', ?, ?, ?, ?, ?);`,
        [
          movStockId,
          productoId,
          -cantidadVendida,
          stockResultante,
          venta.id,
          `Venta #${venta.numero_ticket}`,
          ahora,
        ]
      );

      await encolarSyncTx(db, {
        entidad: 'productos',
        registro_id: productoId,
        operacion: 'UPSERT',
        payload: {
          ...prod,
          stock_actual: stockResultante,
          actualizado_en: ahora,
        },
      });
    }

    // 9. Si es FIADO, actualizar saldo del cliente y registrar CARGO
    if (clienteFiado) {
      const nuevoSaldo = clienteFiado.saldo_deuda_centimos + venta.total_centimos;
      await db.runAsync(
        `UPDATE clientes
         SET saldo_deuda_centimos = ?, actualizado_en = ?
         WHERE id = ?;`,
        [nuevoSaldo, ahora, clienteFiado.id]
      );

      const movFiadoId = generarId('mfiado');
      await db.runAsync(
        `INSERT INTO movimientos_fiado (
          id, cliente_id, venta_id, tipo, monto_centimos, saldo_resultante_centimos, nota, creado_en
        ) VALUES (?, ?, ?, 'CARGO', ?, ?, ?, ?);`,
        [
          movFiadoId,
          clienteFiado.id,
          venta.id,
          venta.total_centimos,
          nuevoSaldo,
          `Compra fiada #${venta.numero_ticket}`,
          ahora,
        ]
      );

      await encolarSyncTx(db, {
        entidad: 'clientes',
        registro_id: clienteFiado.id,
        operacion: 'UPSERT',
        payload: {
          ...clienteFiado,
          saldo_deuda_centimos: nuevoSaldo,
          actualizado_en: ahora,
        },
      });

      await encolarSyncTx(db, {
        entidad: 'movimientos_fiado',
        registro_id: movFiadoId,
        operacion: 'UPSERT',
        payload: {
          id: movFiadoId,
          cliente_id: clienteFiado.id,
          venta_id: venta.id,
          tipo: 'CARGO',
          monto_centimos: venta.total_centimos,
          saldo_resultante_centimos: nuevoSaldo,
          nota: `Compra fiada #${venta.numero_ticket}`,
          creado_en: ahora,
        },
      });
    }

    // 10. Encolar venta completa en cola_sync
    await encolarSyncTx(db, {
      entidad: 'ventas',
      registro_id: venta.id,
      operacion: 'UPSERT',
      payload: {
        ...venta,
        items: detalles,
      },
    });

    return {
      ...venta,
      cliente_nombre: clienteFiado?.nombre ?? null,
      items: detalles,
    };
  });
}

/**
 * Anula una venta COMPLETADA dentro de una sola transacción SQLite:
 * 1. Cambia estado = 'ANULADA' y registra anulado_en.
 * 2. Devuelve stock de cada ítem con producto_id != NULL y registra DEVOLUCION_ANULACION.
 * 3. Si fue FIADO, resta total_centimos de clientes.saldo_deuda_centimos y registra AJUSTE_ANULACION.
 * 4. Encola evento 'ANULAR' en cola_sync.
 */
export async function anularVenta(
  ventaId: string,
  motivo = 'Anulación desde Caja del día'
): Promise<Venta> {
  return withTransaction(async (db) => {
    const venta = await db.getFirstAsync<Venta>(
      'SELECT * FROM ventas WHERE id = ?;',
      [ventaId]
    );
    if (!venta) {
      throw new Error('Venta no encontrada.');
    }
    if (venta.estado === 'ANULADA') {
      throw new Error('Esta venta ya fue anulada.');
    }

    const ahora = ahoraLocalISO();
    const motivoLimpio = motivo.trim() || 'Anulación desde Caja del día';

    // 1. Marcar venta como ANULADA
    await db.runAsync(
      `UPDATE ventas
       SET estado = 'ANULADA',
           motivo_anulacion = ?,
           anulado_en = ?
       WHERE id = ?;`,
      [motivoLimpio, ahora, ventaId]
    );

    // 2. Devolver stock por cada ítem catalogado
    const detalles = await db.getAllAsync<DetalleVenta>(
      'SELECT * FROM detalle_ventas WHERE venta_id = ?;',
      [ventaId]
    );

    for (const det of detalles) {
      if (!det.producto_id) continue;

      const prod = await db.getFirstAsync<Producto>(
        'SELECT * FROM productos WHERE id = ?;',
        [det.producto_id]
      );
      if (!prod) continue;

      const stockResultante = prod.stock_actual + det.cantidad;

      await db.runAsync(
        `UPDATE productos
         SET stock_actual = ?, actualizado_en = ?
         WHERE id = ?;`,
        [stockResultante, ahora, prod.id]
      );

      const movStockId = generarId('mstock');
      await db.runAsync(
        `INSERT INTO movimientos_stock (
          id, producto_id, tipo, cantidad_delta, stock_resultante, referencia_id, nota, creado_en
        ) VALUES (?, ?, 'DEVOLUCION_ANULACION', ?, ?, ?, ?, ?);`,
        [
          movStockId,
          prod.id,
          det.cantidad,
          stockResultante,
          venta.id,
          `Anulación venta #${venta.numero_ticket}`,
          ahora,
        ]
      );

      await encolarSyncTx(db, {
        entidad: 'productos',
        registro_id: prod.id,
        operacion: 'UPSERT',
        payload: {
          ...prod,
          stock_actual: stockResultante,
          actualizado_en: ahora,
        },
      });
    }

    // 3. Si fue FIADO, descontar de la deuda del cliente y registrar AJUSTE_ANULACION
    if (venta.metodo_pago === 'FIADO' && venta.cliente_id) {
      const cliente = await db.getFirstAsync<Cliente>(
        'SELECT * FROM clientes WHERE id = ?;',
        [venta.cliente_id]
      );

      if (cliente) {
        const nuevoSaldo = Math.max(
          0,
          cliente.saldo_deuda_centimos - venta.total_centimos
        );

        await db.runAsync(
          `UPDATE clientes
           SET saldo_deuda_centimos = ?, actualizado_en = ?
           WHERE id = ?;`,
          [nuevoSaldo, ahora, cliente.id]
        );

        const movFiadoId = generarId('mfiado');
        await db.runAsync(
          `INSERT INTO movimientos_fiado (
            id, cliente_id, venta_id, tipo, monto_centimos, saldo_resultante_centimos, nota, creado_en
          ) VALUES (?, ?, ?, 'AJUSTE_ANULACION', ?, ?, ?, ?);`,
          [
            movFiadoId,
            cliente.id,
            venta.id,
            venta.total_centimos,
            nuevoSaldo,
            `Anulación venta #${venta.numero_ticket}`,
            ahora,
          ]
        );

        await encolarSyncTx(db, {
          entidad: 'clientes',
          registro_id: cliente.id,
          operacion: 'UPSERT',
          payload: {
            ...cliente,
            saldo_deuda_centimos: nuevoSaldo,
            actualizado_en: ahora,
          },
        });

        await encolarSyncTx(db, {
          entidad: 'movimientos_fiado',
          registro_id: movFiadoId,
          operacion: 'UPSERT',
          payload: {
            id: movFiadoId,
            cliente_id: cliente.id,
            venta_id: venta.id,
            tipo: 'AJUSTE_ANULACION',
            monto_centimos: venta.total_centimos,
            saldo_resultante_centimos: nuevoSaldo,
            nota: `Anulación venta #${venta.numero_ticket}`,
            creado_en: ahora,
          },
        });
      }
    }

    const ventaAnulada: Venta = {
      ...venta,
      estado: 'ANULADA',
      motivo_anulacion: motivoLimpio,
      anulado_en: ahora,
    };

    // 4. Encolar evento 'ANULAR' en cola_sync
    await encolarSyncTx(db, {
      entidad: 'ventas',
      registro_id: venta.id,
      operacion: 'ANULAR',
      payload: ventaAnulada,
    });

    return ventaAnulada;
  });
}

/**
 * Lista las ventas del día (hora local) ordenadas de la más reciente a la más antigua.
 */
export async function listarVentasDelDia(
  fechaLocal: string = fechaLocalHoy()
): Promise<VentaConDetalle[]> {
  const db = await getDatabase();
  const prefijo = `${fechaLocal}%`;

  const ventas = await db.getAllAsync<Venta & { cliente_nombre: string | null }>(
    `SELECT v.*, c.nombre AS cliente_nombre
     FROM ventas v
     LEFT JOIN clientes c ON c.id = v.cliente_id
     WHERE v.creado_en LIKE ?
     ORDER BY v.creado_en DESC, v.numero_ticket DESC;`,
    [prefijo]
  );

  if (ventas.length === 0) {
    return [];
  }

  const ventaIds = ventas.map((v) => v.id);
  const placeholders = ventaIds.map(() => '?').join(', ');
  const todosDetalles = await db.getAllAsync<DetalleVenta>(
    `SELECT *
     FROM detalle_ventas
     WHERE venta_id IN (${placeholders});`,
    ventaIds
  );

  const detallesPorVenta = new Map<string, DetalleVenta[]>();
  for (const det of todosDetalles) {
    const lista = detallesPorVenta.get(det.venta_id);
    if (lista) {
      lista.push(det);
    } else {
      detallesPorVenta.set(det.venta_id, [det]);
    }
  }

  return ventas.map((v) => ({
    ...v,
    items: detallesPorVenta.get(v.id) ?? [],
  }));
}
