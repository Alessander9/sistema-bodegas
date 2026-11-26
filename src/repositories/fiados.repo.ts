import {
  ahoraLocalISO,
  generarId,
  getDatabase,
  withTransaction,
} from '../db/client';
import { assertCentimosEntero } from '../domain/money';
import type { Centimos, Cliente, MovimientoFiado } from '../domain/types';
import { encolarSyncTx } from './sync.repo';

function normalizarTelefono(telefono?: string | null): string | null {
  if (!telefono) return null;
  const limpio = telefono.trim();
  return limpio.length > 0 ? limpio : null;
}

export async function listarClientes(opciones?: {
  query?: string;
  soloConDeuda?: boolean;
}): Promise<Cliente[]> {
  const db = await getDatabase();
  const condiciones: string[] = [];
  const params: string[] = [];

  if (opciones?.soloConDeuda) {
    condiciones.push('saldo_deuda_centimos > 0');
  }

  const q = opciones?.query?.trim();
  if (q && q.length > 0) {
    condiciones.push('(nombre LIKE ? OR telefono LIKE ?)');
    const pattern = `%${q}%`;
    params.push(pattern, pattern);
  }

  const whereClause =
    condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';

  return db.getAllAsync<Cliente>(
    `SELECT *
     FROM clientes
     ${whereClause}
     ORDER BY saldo_deuda_centimos DESC, nombre ASC;`,
    params
  );
}

export async function obtenerClientePorId(id: string): Promise<Cliente | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Cliente>(
    'SELECT * FROM clientes WHERE id = ?;',
    [id]
  );
  return row ?? null;
}

export async function crearCliente(input: {
  nombre: string;
  telefono?: string | null;
}): Promise<Cliente> {
  const nombre = input.nombre.trim();
  if (nombre.length === 0) {
    throw new Error('El nombre del cliente es obligatorio.');
  }

  const telefono = normalizarTelefono(input.telefono);

  return withTransaction(async (db) => {
    const ahora = ahoraLocalISO();
    const cliente: Cliente = {
      id: generarId('cli'),
      nombre,
      telefono,
      saldo_deuda_centimos: 0,
      actualizado_en: ahora,
    };

    await db.runAsync(
      `INSERT INTO clientes (
        id, nombre, telefono, saldo_deuda_centimos, actualizado_en
      ) VALUES (?, ?, ?, 0, ?);`,
      [cliente.id, cliente.nombre, cliente.telefono, cliente.actualizado_en]
    );

    await encolarSyncTx(db, {
      entidad: 'clientes',
      registro_id: cliente.id,
      operacion: 'UPSERT',
      payload: cliente,
    });

    return cliente;
  });
}

export async function actualizarCliente(
  id: string,
  input: { nombre?: string; telefono?: string | null }
): Promise<Cliente> {
  return withTransaction(async (db) => {
    const actual = await db.getFirstAsync<Cliente>(
      'SELECT * FROM clientes WHERE id = ?;',
      [id]
    );
    if (!actual) {
      throw new Error('Cliente no encontrado.');
    }

    const nombre =
      input.nombre !== undefined ? input.nombre.trim() : actual.nombre;
    if (nombre.length === 0) {
      throw new Error('El nombre del cliente es obligatorio.');
    }

    const telefono =
      input.telefono !== undefined
        ? normalizarTelefono(input.telefono)
        : actual.telefono;

    const ahora = ahoraLocalISO();
    const actualizado: Cliente = {
      ...actual,
      nombre,
      telefono,
      actualizado_en: ahora,
    };

    await db.runAsync(
      `UPDATE clientes
       SET nombre = ?, telefono = ?, actualizado_en = ?
       WHERE id = ?;`,
      [actualizado.nombre, actualizado.telefono, actualizado.actualizado_en, id]
    );

    await encolarSyncTx(db, {
      entidad: 'clientes',
      registro_id: actualizado.id,
      operacion: 'UPSERT',
      payload: actualizado,
    });

    return actualizado;
  });
}

/**
 * Registra un abono (pago parcial o total de deuda) en una transacción atómica.
 */
export async function registrarAbono(input: {
  cliente_id: string;
  monto_centimos: Centimos;
  nota?: string | null;
}): Promise<{ cliente: Cliente; movimiento: MovimientoFiado }> {
  const monto = assertCentimosEntero(input.monto_centimos, 'monto_centimos');
  if (monto <= 0) {
    throw new Error('El monto del abono debe ser mayor a S/ 0.00.');
  }

  return withTransaction(async (db) => {
    const cliente = await db.getFirstAsync<Cliente>(
      'SELECT * FROM clientes WHERE id = ?;',
      [input.cliente_id]
    );
    if (!cliente) {
      throw new Error('Cliente no encontrado.');
    }
    if (cliente.saldo_deuda_centimos <= 0) {
      throw new Error('Este cliente no tiene deuda pendiente.');
    }
    if (monto > cliente.saldo_deuda_centimos) {
      throw new Error('El abono no puede ser mayor a la deuda actual.');
    }

    const nuevoSaldo = cliente.saldo_deuda_centimos - monto;
    const ahora = ahoraLocalISO();

    await db.runAsync(
      `UPDATE clientes
       SET saldo_deuda_centimos = ?, actualizado_en = ?
       WHERE id = ?;`,
      [nuevoSaldo, ahora, cliente.id]
    );

    const movimiento: MovimientoFiado = {
      id: generarId('mfiado'),
      cliente_id: cliente.id,
      venta_id: null,
      tipo: 'ABONO',
      monto_centimos: monto,
      saldo_resultante_centimos: nuevoSaldo,
      nota: input.nota?.trim() || 'Abono de deuda',
      creado_en: ahora,
    };

    await db.runAsync(
      `INSERT INTO movimientos_fiado (
        id, cliente_id, venta_id, tipo, monto_centimos, saldo_resultante_centimos, nota, creado_en
      ) VALUES (?, ?, NULL, 'ABONO', ?, ?, ?, ?);`,
      [
        movimiento.id,
        movimiento.cliente_id,
        movimiento.monto_centimos,
        movimiento.saldo_resultante_centimos,
        movimiento.nota,
        movimiento.creado_en,
      ]
    );

    const clienteActualizado: Cliente = {
      ...cliente,
      saldo_deuda_centimos: nuevoSaldo,
      actualizado_en: ahora,
    };

    await encolarSyncTx(db, {
      entidad: 'clientes',
      registro_id: clienteActualizado.id,
      operacion: 'UPSERT',
      payload: clienteActualizado,
    });

    await encolarSyncTx(db, {
      entidad: 'movimientos_fiado',
      registro_id: movimiento.id,
      operacion: 'UPSERT',
      payload: movimiento,
    });

    return { cliente: clienteActualizado, movimiento };
  });
}

export async function listarMovimientosCliente(
  clienteId: string
): Promise<MovimientoFiado[]> {
  const db = await getDatabase();
  return db.getAllAsync<MovimientoFiado>(
    `SELECT *
     FROM movimientos_fiado
     WHERE cliente_id = ?
     ORDER BY creado_en DESC;`,
    [clienteId]
  );
}

export async function obtenerTotalPorCobrar(): Promise<Centimos> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT COALESCE(SUM(saldo_deuda_centimos), 0) AS total
     FROM clientes
     WHERE saldo_deuda_centimos > 0;`
  );
  return row?.total ?? 0;
}
