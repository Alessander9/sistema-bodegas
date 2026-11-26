import { getDatabase, withTransaction } from '../db/client';
import { DEFAULT_BODEGA_ID } from '../db/schema';
import type { ConfiguracionBodega } from '../domain/types';
import { encolarSyncTx } from './sync.repo';

export interface ActualizarConfiguracionInput {
  nombre_bodega: string;
  nombre_dueno?: string | null;
  telefono?: string | null;
  pin_acceso?: string | null;
}

export async function obtenerConfiguracionBodega(): Promise<ConfiguracionBodega> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ConfiguracionBodega>(
    'SELECT * FROM configuracion_bodega WHERE id = ? LIMIT 1;',
    [DEFAULT_BODEGA_ID]
  );

  if (row) {
    return row;
  }

  return {
    id: DEFAULT_BODEGA_ID,
    nombre_bodega: 'Mi Bodega',
    nombre_dueno: null,
    telefono: null,
    pin_acceso: null,
    ultima_sincronizacion: null,
  };
}

export async function actualizarConfiguracionBodega(
  input: ActualizarConfiguracionInput
): Promise<ConfiguracionBodega> {
  const nombreBodega = input.nombre_bodega.trim();
  if (nombreBodega.length === 0) {
    throw new Error('El nombre de la bodega es obligatorio.');
  }

  const nombreDueno = input.nombre_dueno?.trim() || null;
  const telefono = input.telefono?.trim() || null;
  const pinAcceso = input.pin_acceso?.trim() || null;

  return withTransaction(async (db) => {
    const actual = await db.getFirstAsync<ConfiguracionBodega>(
      'SELECT * FROM configuracion_bodega WHERE id = ? LIMIT 1;',
      [DEFAULT_BODEGA_ID]
    );

    const updated: ConfiguracionBodega = {
      id: DEFAULT_BODEGA_ID,
      nombre_bodega: nombreBodega,
      nombre_dueno: nombreDueno,
      telefono,
      pin_acceso: pinAcceso,
      ultima_sincronizacion: actual?.ultima_sincronizacion ?? null,
    };

    await db.runAsync(
      `INSERT INTO configuracion_bodega (
        id, nombre_bodega, nombre_dueno, telefono, pin_acceso, ultima_sincronizacion
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        nombre_bodega = excluded.nombre_bodega,
        nombre_dueno = excluded.nombre_dueno,
        telefono = excluded.telefono,
        pin_acceso = excluded.pin_acceso;`,
      [
        updated.id,
        updated.nombre_bodega,
        updated.nombre_dueno,
        updated.telefono,
        updated.pin_acceso,
        updated.ultima_sincronizacion,
      ]
    );

    await encolarSyncTx(db, {
      entidad: 'configuracion_bodega',
      registro_id: updated.id,
      operacion: 'UPSERT',
      payload: updated,
    });

    return updated;
  });
}
