import * as SQLite from 'expo-sqlite';
import { DB_SCHEMA_VERSION, DEFAULT_BODEGA_ID, SCHEMA_DDL } from './schema';

const DATABASE_NAME = 'bodega_offline.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Cola de serialización para transacciones SQLite.
 * Garantiza que dos operaciones rápidas de mostrador nunca colisionen con
 * "cannot start a transaction within a transaction".
 */
let txQueue: Promise<unknown> = Promise.resolve();

/**
 * Genera un identificador único local (sin dependencias nativas adicionales).
 */
export function generarId(prefijo?: string): string {
  const timestamp = Date.now().toString(36);
  const randA = Math.random().toString(36).slice(2, 10);
  const randB = Math.random().toString(36).slice(2, 6);
  return prefijo ? `${prefijo}_${timestamp}_${randA}${randB}` : `${timestamp}_${randA}${randB}`;
}

/**
 * Retorna marca de tiempo en hora local con formato ISO ordenable:
 * "YYYY-MM-DDTHH:mm:ss.sss"
 * Facilita consultas de "Caja del día" por prefijo de fecha local sin desfases UTC.
 */
export function ahoraLocalISO(date: Date = new Date()): string {
  const pad = (n: number, len = 2) => n.toString().padStart(len, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  const ms = pad(date.getMilliseconds(), 3);
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}.${ms}`;
}

/**
 * Retorna la fecha local actual en formato "YYYY-MM-DD".
 */
export function fechaLocalHoy(date: Date = new Date()): string {
  return ahoraLocalISO(date).slice(0, 10);
}

/**
 * Inicializa (una sola vez) la base de datos SQLite local, activa foreign keys,
 * modo WAL y aplica el esquema + configuración inicial de la bodega.
 */
export async function initDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) {
    return dbInstance;
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    const db = await SQLite.openDatabaseAsync(DATABASE_NAME);

    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA synchronous = NORMAL;
    `);

    const versionRow = await db.getFirstAsync<{ user_version: number }>(
      'PRAGMA user_version;'
    );
    const currentVersion = versionRow?.user_version ?? 0;

    if (currentVersion < DB_SCHEMA_VERSION) {
      await db.withTransactionAsync(async () => {
        for (const statement of SCHEMA_DDL) {
          await db.execAsync(statement);
        }

        // Asegura un registro inicial de configuración de bodega
        await db.runAsync(
          `INSERT OR IGNORE INTO configuracion_bodega (
            id, nombre_bodega, nombre_dueno, telefono, pin_acceso, ultima_sincronizacion
          ) VALUES (?, ?, ?, ?, ?, ?);`,
          [DEFAULT_BODEGA_ID, 'Mi Bodega', null, null, null, null]
        );

        await db.execAsync(`PRAGMA user_version = ${DB_SCHEMA_VERSION};`);
      });
    }

    dbInstance = db;
    return db;
  })();

  try {
    return await initPromise;
  } catch (error) {
    initPromise = null;
    throw error;
  }
}

/**
 * Obtiene la instancia singleton inicializada de SQLite.
 */
export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  return initDatabase();
}

/**
 * Ejecuta una operación atómica dentro de `withTransactionAsync`.
 * Si el callback lanza un error, SQLite revierte todos los cambios automáticamente.
 */
export async function withTransaction<T>(
  operation: (db: SQLite.SQLiteDatabase) => Promise<T>
): Promise<T> {
  const db = await getDatabase();

  const run = async (): Promise<T> => {
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await operation(db);
    });
    return result;
  };

  const next = txQueue.then(run, run);
  // Mantiene la cola viva aunque una transacción anterior haya fallado
  txQueue = next.then(
    () => undefined,
    () => undefined
  );

  return next;
}

/**
 * Cierra la conexión actual (útil en pruebas o reinicio controlado).
 */
export async function closeDatabase(): Promise<void> {
  if (dbInstance) {
    await dbInstance.closeAsync();
    dbInstance = null;
    initPromise = null;
  }
}
