import type { ColaSyncItem } from '../domain/types';
import {
  contarPendientesSync,
  procesarBatchSync,
} from '../repositories/sync.repo';

const SYNC_API_URL = process.env.EXPO_PUBLIC_SYNC_API_URL?.trim() || '';
const SYNC_API_KEY = process.env.EXPO_PUBLIC_SYNC_API_KEY?.trim() || '';

let syncEnCurso = false;

export function tieneEndpointRespaldoConfigurado(): boolean {
  return SYNC_API_URL.length > 0;
}

async function enviarLoteRest(items: ColaSyncItem[]): Promise<void> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (SYNC_API_KEY.length > 0) {
    headers.Authorization = `Bearer ${SYNC_API_KEY}`;
    headers.apikey = SYNC_API_KEY;
  }

  const response = await fetch(SYNC_API_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      batch: items.map((item) => ({
        id: item.id,
        entidad: item.entidad,
        registro_id: item.registro_id,
        operacion: item.operacion,
        payload: JSON.parse(item.payload_json) as unknown,
        creado_en: item.creado_en,
      })),
    }),
  });

  if (!response.ok) {
    throw new Error(`Error HTTP ${response.status} al respaldar lote.`);
  }
}

export interface ResultadoSync {
  configurado: boolean;
  enviados: number;
  pendientesRestantes: number;
  fallo: boolean;
}

/**
 * Envía en lotes (batch) los eventos pendientes de `cola_sync` hacia el endpoint
 * REST/Supabase configurado en `EXPO_PUBLIC_SYNC_API_URL`.
 * Si no hay URL configurada, opera en modo 100% local sin error.
 */
export async function sincronizarPendientesBatch(
  maxLotes = 5
): Promise<ResultadoSync> {
  if (!tieneEndpointRespaldoConfigurado()) {
    const { pendientes, errores } = await contarPendientesSync();
    return {
      configurado: false,
      enviados: 0,
      pendientesRestantes: pendientes + errores,
      fallo: false,
    };
  }

  if (syncEnCurso) {
    const { pendientes, errores } = await contarPendientesSync();
    return {
      configurado: true,
      enviados: 0,
      pendientesRestantes: pendientes + errores,
      fallo: false,
    };
  }

  syncEnCurso = true;
  let totalEnviados = 0;
  let fallo = false;

  try {
    for (let i = 0; i < maxLotes; i++) {
      const res = await procesarBatchSync(enviarLoteRest, 50);
      totalEnviados += res.enviados;
      if (res.fallo) {
        fallo = true;
        break;
      }
      if (res.enviados < 50) {
        break;
      }
    }
  } finally {
    syncEnCurso = false;
  }

  const { pendientes, errores } = await contarPendientesSync();
  return {
    configurado: true,
    enviados: totalEnviados,
    pendientesRestantes: pendientes + errores,
    fallo,
  };
}
