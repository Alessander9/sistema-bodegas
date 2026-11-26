import { fechaLocalHoy, getDatabase } from '../db/client';
import type { ResumenCajaDia } from '../domain/types';

/**
 * Calcula la Caja del Día (hora local) exclusivamente sobre ventas COMPLETADAS
 * más los abonos de fiados cobrados en el día.
 */
export async function obtenerResumenCajaDia(
  fechaLocal: string = fechaLocalHoy()
): Promise<ResumenCajaDia> {
  const db = await getDatabase();
  const prefijo = `${fechaLocal}%`;

  const ventasRow = await db.getFirstAsync<{
    efectivo_centimos: number;
    yape_centimos: number;
    plin_centimos: number;
    fiado_centimos: number;
    ganancia_aproximada_centimos: number;
    cantidad_ventas_completadas: number;
    cantidad_ventas_anuladas: number;
  }>(
    `SELECT
      COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'EFECTIVO' THEN total_centimos ELSE 0 END), 0) AS efectivo_centimos,
      COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'YAPE' THEN total_centimos ELSE 0 END), 0) AS yape_centimos,
      COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'PLIN' THEN total_centimos ELSE 0 END), 0) AS plin_centimos,
      COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' AND metodo_pago = 'FIADO' THEN total_centimos ELSE 0 END), 0) AS fiado_centimos,
      COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' THEN (total_centimos - costo_total_centimos) ELSE 0 END), 0) AS ganancia_aproximada_centimos,
      COALESCE(SUM(CASE WHEN estado = 'COMPLETADA' THEN 1 ELSE 0 END), 0) AS cantidad_ventas_completadas,
      COALESCE(SUM(CASE WHEN estado = 'ANULADA' THEN 1 ELSE 0 END), 0) AS cantidad_ventas_anuladas
     FROM ventas
     WHERE creado_en LIKE ?;`,
    [prefijo]
  );

  const abonosRow = await db.getFirstAsync<{ abonos_fiado_centimos: number }>(
    `SELECT COALESCE(SUM(monto_centimos), 0) AS abonos_fiado_centimos
     FROM movimientos_fiado
     WHERE tipo = 'ABONO' AND creado_en LIKE ?;`,
    [prefijo]
  );

  const efectivo = ventasRow?.efectivo_centimos ?? 0;
  const yape = ventasRow?.yape_centimos ?? 0;
  const plin = ventasRow?.plin_centimos ?? 0;
  const fiado = ventasRow?.fiado_centimos ?? 0;
  const abonos = abonosRow?.abonos_fiado_centimos ?? 0;

  return {
    fecha_local: fechaLocal,
    total_vendido_centimos: efectivo + yape + plin + fiado,
    dinero_ingresado_centimos: efectivo + yape + plin + abonos,
    efectivo_centimos: efectivo,
    yape_centimos: yape,
    plin_centimos: plin,
    fiado_centimos: fiado,
    abonos_fiado_centimos: abonos,
    ganancia_aproximada_centimos: ventasRow?.ganancia_aproximada_centimos ?? 0,
    cantidad_ventas_completadas: ventasRow?.cantidad_ventas_completadas ?? 0,
    cantidad_ventas_anuladas: ventasRow?.cantidad_ventas_anuladas ?? 0,
  };
}
