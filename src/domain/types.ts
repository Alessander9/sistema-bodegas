/**
 * Todos los importes monetarios del sistema se almacenan y operan
 * estrictamente como enteros en céntimos de Sol peruano (S/).
 * Ejemplo: S/ 2.50 => 250
 */
export type Centimos = number;

export type MetodoPago = 'EFECTIVO' | 'YAPE' | 'PLIN' | 'FIADO';

export type EstadoVenta = 'COMPLETADA' | 'ANULADA';

export type TipoMovimientoFiado = 'CARGO' | 'ABONO' | 'AJUSTE_ANULACION';

export type TipoMovimientoStock =
  | 'INGRESO'
  | 'VENTA'
  | 'DEVOLUCION_ANULACION'
  | 'AJUSTE';

export type OperacionSync = 'UPSERT' | 'ANULAR';

export type EstadoSync = 'PENDIENTE' | 'SINCRONIZADO' | 'ERROR';

export type EntidadSync =
  | 'configuracion_bodega'
  | 'productos'
  | 'clientes'
  | 'ventas'
  | 'movimientos_fiado'
  | 'movimientos_stock';

/**
 * Representación de booleanos en SQLite (0 | 1).
 */
export type SqliteBool = 0 | 1;

// ---------------------------------------------------------------------------
// Entidades de Base de Datos (espejo exacto de src/db/schema.ts)
// ---------------------------------------------------------------------------

export interface ConfiguracionBodega {
  id: string;
  nombre_bodega: string;
  nombre_dueno: string | null;
  telefono: string | null;
  pin_acceso: string | null;
  ultima_sincronizacion: string | null;
}

export interface Producto {
  id: string;
  codigo_barras: string | null;
  nombre: string;
  precio_compra_centimos: Centimos;
  precio_venta_centimos: Centimos;
  stock_actual: number;
  stock_minimo: number;
  es_acceso_rapido: SqliteBool;
  activo: SqliteBool;
  actualizado_en: string;
}

export interface Cliente {
  id: string;
  nombre: string;
  telefono: string | null;
  saldo_deuda_centimos: Centimos;
  actualizado_en: string;
}

export interface Venta {
  id: string;
  numero_ticket: number;
  cliente_id: string | null;
  total_centimos: Centimos;
  costo_total_centimos: Centimos;
  metodo_pago: MetodoPago;
  monto_recibido_centimos: Centimos | null;
  vuelto_centimos: Centimos | null;
  estado: EstadoVenta;
  motivo_anulacion: string | null;
  creado_en: string;
  anulado_en: string | null;
}

export interface DetalleVenta {
  id: string;
  venta_id: string;
  producto_id: string | null;
  descripcion_item: string;
  cantidad: number;
  precio_unitario_centimos: Centimos;
  costo_unitario_centimos: Centimos;
  subtotal_centimos: Centimos;
}

export interface MovimientoFiado {
  id: string;
  cliente_id: string;
  venta_id: string | null;
  tipo: TipoMovimientoFiado;
  monto_centimos: Centimos;
  saldo_resultante_centimos: Centimos;
  nota: string | null;
  creado_en: string;
}

export interface MovimientoStock {
  id: string;
  producto_id: string;
  tipo: TipoMovimientoStock;
  cantidad_delta: number;
  stock_resultante: number;
  referencia_id: string | null;
  nota: string | null;
  creado_en: string;
}

export interface ColaSyncItem {
  id: string;
  entidad: EntidadSync | string;
  registro_id: string;
  operacion: OperacionSync;
  payload_json: string;
  intentos: number;
  estado: EstadoSync;
  creado_en: string;
}

// ---------------------------------------------------------------------------
// Tipos de Dominio / DTOs / Carrito / Reportes
// ---------------------------------------------------------------------------

export interface CarritoItemCatalogo {
  tipo: 'PRODUCTO';
  key: string;
  producto_id: string;
  nombre: string;
  codigo_barras: string | null;
  cantidad: number;
  stock_disponible: number;
  precio_unitario_centimos: Centimos;
  costo_unitario_centimos: Centimos;
}

export interface CarritoItemRapido {
  tipo: 'VENTA_RAPIDA';
  key: string;
  producto_id: null;
  nombre: string;
  cantidad: 1;
  precio_unitario_centimos: Centimos;
  costo_unitario_centimos: 0;
}

export type CarritoItem = CarritoItemCatalogo | CarritoItemRapido;

export interface CrearProductoInput {
  codigo_barras?: string | null;
  nombre: string;
  precio_compra_centimos: Centimos;
  precio_venta_centimos: Centimos;
  stock_inicial: number;
  stock_minimo?: number;
  es_acceso_rapido?: boolean;
}

export interface ActualizarProductoInput {
  codigo_barras?: string | null;
  nombre?: string;
  precio_compra_centimos?: Centimos;
  precio_venta_centimos?: Centimos;
  stock_minimo?: number;
  es_acceso_rapido?: boolean;
  activo?: boolean;
}

export interface ProcesarVentaInput {
  items: CarritoItem[];
  metodo_pago: MetodoPago;
  cliente_id?: string | null;
  monto_recibido_centimos?: Centimos | null;
}

export interface VentaConDetalle extends Venta {
  cliente_nombre: string | null;
  items: DetalleVenta[];
}

export interface ResumenCajaDia {
  fecha_local: string; // YYYY-MM-DD
  total_vendido_centimos: Centimos;
  dinero_ingresado_centimos: Centimos;
  efectivo_centimos: Centimos;
  yape_centimos: Centimos;
  plin_centimos: Centimos;
  fiado_centimos: Centimos;
  abonos_fiado_centimos: Centimos;
  ganancia_aproximada_centimos: Centimos;
  cantidad_ventas_completadas: number;
  cantidad_ventas_anuladas: number;
}
