import type * as SQLite from 'expo-sqlite';
import {
  ahoraLocalISO,
  generarId,
  getDatabase,
  withTransaction,
} from '../db/client';
import { DEFAULT_BODEGA_ID } from '../db/schema';
import type {
  ColaSyncItem,
  EntidadSync,
  OperacionSync,
} from '../domain/types';

export interface EncolarSyncInput {
  entidad: EntidadSync | string;
  registro_id: string;
  operacion: OperacionSync;
  payload: unknown;
}

/**
 * Encola un evento en `cola_sync` usando la transacción activa (`db`).
 * Debe llamarse dentro de `withTransaction` para garantizar atomicidad
 * entre el cambio local y el registro de respaldo.
 */
export async function encolarSyncTx(
  db: SQLite.SQLiteDatabase,
  input: EncolarSyncInput
): Promise<string> {
  const id = generarId('sync');
  const creadoEn = ahoraLocalISO();
  const payloadJson = JSON.stringify(input.payload);

  await db.runAsync(
    `INSERT INTO cola_sync (
      id, entidad, registro_id, operacion, payload_json, intentos, estado, creado_en
    ) VALUES (?, ?, ?, ?, ?, 0, 'PENDIENTE', ?);`,
    [id, input.entidad, input.registro_id, input.operacion, payloadJson, creadoEn]
  );

  return id;
}

/**
 * Wrapper independiente para encolar un evento en `cola_sync`.
 */
export async function encolarSync(input: EncolarSyncInput): Promise<string> {
  return withTransaction((db) => encolarSyncTx(db, input));
}

/**
 * Obtiene un lote de registros pendientes (o con error recuperable) para sincronizar.
 */
export async function listarPendientesSync(
  limite = 50,
  maxIntentos = 5
): Promise<ColaSyncItem[]> {
  const db = await getDatabase();
  return db.getAllAsync<ColaSyncItem>(
    `SELECT *
     FROM cola_sync
     WHERE estado = 'PENDIENTE'
        OR (estado = 'ERROR' AND intentos < ?)
     ORDER BY creado_en ASC
     LIMIT ?;`,
    [maxIntentos, limite]
  );
}

/**
 * Cuenta registros pendientes y con error para el indicador superior de respaldo.
 */
export async function contarPendientesSync(): Promise<{
  pendientes: number;
  errores: number;
}> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ pendientes: number; errores: number }>(
    `SELECT
      COALESCE(SUM(CASE WHEN estado = 'PENDIENTE' THEN 1 ELSE 0 END), 0) AS pendientes,
      COALESCE(SUM(CASE WHEN estado = 'ERROR' THEN 1 ELSE 0 END), 0) AS errores
     FROM cola_sync;`
  );
  return {
    pendientes: row?.pendientes ?? 0,
    errores: row?.errores ?? 0,
  };
}

/**
 * Marca un lote de registros como sincronizados y actualiza `ultima_sincronizacion`.
 */
export async function marcarComoSincronizados(ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  await withTransaction(async (db) => {
    const placeholders = ids.map(() => '?').join(', ');
    await db.runAsync(
      `UPDATE cola_sync
       SET estado = 'SINCRONIZADO'
       WHERE id IN (${placeholders});`,
      ids
    );

    await db.runAsync(
      `UPDATE configuracion_bodega
       SET ultima_sincronizacion = ?
       WHERE id = ?;`,
      [ahoraLocalISO(), DEFAULT_BODEGA_ID]
    );
  });
}

/**
 * Incrementa intentos y marca el evento con estado ERROR tras un fallo de red/API.
 */
export async function marcarErrorSync(ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  await withTransaction(async (db) => {
    const placeholders = ids.map(() => '?').join(', ');
    await db.runAsync(
      `UPDATE cola_sync
       SET estado = 'ERROR',
           intentos = intentos + 1
       WHERE id IN (${placeholders});`,
      ids
    );
  });
}

/**
 * Procesa un lote de eventos pendientes enviándolos mediante el adaptador provisto
 * (ej. API REST o Supabase Edge Function).
 */
export async function procesarBatchSync(
  enviarBatch: (items: ColaSyncItem[]) => Promise<void>,
  batchSize = 50
): Promise<{ enviados: number; fallo: boolean }> {
  const pendientes = await listarPendientesSync(batchSize);
  if (pendientes.length === 0) {
    return { enviados: 0, fallo: false };
  }

  const ids = pendientes.map((item) => item.id);
  try {
    await enviarBatch(pendientes);
    await marcarComoSincronizados(ids);
    return { enviados: pendientes.length, fallo: false };
  } catch {
    await marcarErrorSync(ids);
    return { enviados: 0, fallo: true };
  }
}
