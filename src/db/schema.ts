export const DB_SCHEMA_VERSION = 1;

/**
 * DDL fuente de verdad del esquema SQLite de la bodega.
 * Todas las columnas monetarias están en céntimos (INTEGER).
 * Todo stock y cantidad de catálogo es entero (INTEGER).
 */
export const SCHEMA_DDL: readonly string[] = [
  // 1. configuracion_bodega
  `CREATE TABLE IF NOT EXISTS configuracion_bodega (
    id TEXT PRIMARY KEY,
    nombre_bodega TEXT NOT NULL,
    nombre_dueno TEXT,
    telefono TEXT,
    pin_acceso TEXT,
    ultima_sincronizacion TEXT
  );`,

  // 2. productos
  `CREATE TABLE IF NOT EXISTS productos (
    id TEXT PRIMARY KEY,
    codigo_barras TEXT UNIQUE,
    nombre TEXT NOT NULL,
    precio_compra_centimos INTEGER NOT NULL,
    precio_venta_centimos INTEGER NOT NULL,
    stock_actual INTEGER NOT NULL DEFAULT 0,
    stock_minimo INTEGER NOT NULL DEFAULT 3,
    es_acceso_rapido INTEGER NOT NULL DEFAULT 0,
    activo INTEGER NOT NULL DEFAULT 1,
    actualizado_en TEXT NOT NULL
  );`,

  // 3. clientes
  `CREATE TABLE IF NOT EXISTS clientes (
    id TEXT PRIMARY KEY,
    nombre TEXT NOT NULL,
    telefono TEXT,
    saldo_deuda_centimos INTEGER NOT NULL DEFAULT 0,
    actualizado_en TEXT NOT NULL
  );`,

  // 4. ventas
  `CREATE TABLE IF NOT EXISTS ventas (
    id TEXT PRIMARY KEY,
    numero_ticket INTEGER NOT NULL,
    cliente_id TEXT REFERENCES clientes(id),
    total_centimos INTEGER NOT NULL,
    costo_total_centimos INTEGER NOT NULL,
    metodo_pago TEXT NOT NULL CHECK(metodo_pago IN ('EFECTIVO', 'YAPE', 'PLIN', 'FIADO')),
    monto_recibido_centimos INTEGER,
    vuelto_centimos INTEGER,
    estado TEXT NOT NULL DEFAULT 'COMPLETADA' CHECK(estado IN ('COMPLETADA', 'ANULADA')),
    motivo_anulacion TEXT,
    creado_en TEXT NOT NULL,
    anulado_en TEXT
  );`,

  // 5. detalle_ventas
  `CREATE TABLE IF NOT EXISTS detalle_ventas (
    id TEXT PRIMARY KEY,
    venta_id TEXT NOT NULL REFERENCES ventas(id),
    producto_id TEXT REFERENCES productos(id),
    descripcion_item TEXT NOT NULL,
    cantidad INTEGER NOT NULL DEFAULT 1,
    precio_unitario_centimos INTEGER NOT NULL,
    costo_unitario_centimos INTEGER NOT NULL DEFAULT 0,
    subtotal_centimos INTEGER NOT NULL
  );`,

  // 6. movimientos_fiado
  `CREATE TABLE IF NOT EXISTS movimientos_fiado (
    id TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL REFERENCES clientes(id),
    venta_id TEXT REFERENCES ventas(id),
    tipo TEXT NOT NULL CHECK(tipo IN ('CARGO', 'ABONO', 'AJUSTE_ANULACION')),
    monto_centimos INTEGER NOT NULL,
    saldo_resultante_centimos INTEGER NOT NULL,
    nota TEXT,
    creado_en TEXT NOT NULL
  );`,

  // 7. movimientos_stock
  `CREATE TABLE IF NOT EXISTS movimientos_stock (
    id TEXT PRIMARY KEY,
    producto_id TEXT NOT NULL REFERENCES productos(id),
    tipo TEXT NOT NULL CHECK(tipo IN ('INGRESO', 'VENTA', 'DEVOLUCION_ANULACION', 'AJUSTE')),
    cantidad_delta INTEGER NOT NULL,
    stock_resultante INTEGER NOT NULL,
    referencia_id TEXT,
    nota TEXT,
    creado_en TEXT NOT NULL
  );`,

  // 8. cola_sync
  `CREATE TABLE IF NOT EXISTS cola_sync (
    id TEXT PRIMARY KEY,
    entidad TEXT NOT NULL,
    registro_id TEXT NOT NULL,
    operacion TEXT NOT NULL CHECK(operacion IN ('UPSERT', 'ANULAR')),
    payload_json TEXT NOT NULL,
    intentos INTEGER NOT NULL DEFAULT 0,
    estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK(estado IN ('PENDIENTE', 'SINCRONIZADO', 'ERROR')),
    creado_en TEXT NOT NULL
  );`,

  // Índices críticos para velocidad de mostrador en Android gama baja
  `CREATE INDEX IF NOT EXISTS idx_productos_codigo_barras ON productos(codigo_barras);`,
  `CREATE INDEX IF NOT EXISTS idx_productos_activo_nombre ON productos(activo, nombre);`,
  `CREATE INDEX IF NOT EXISTS idx_productos_acceso_rapido ON productos(es_acceso_rapido, activo);`,
  `CREATE INDEX IF NOT EXISTS idx_ventas_creado_en ON ventas(creado_en DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_ventas_estado_creado_en ON ventas(estado, creado_en DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_ventas_cliente_id ON ventas(cliente_id);`,
  `CREATE INDEX IF NOT EXISTS idx_detalle_ventas_venta_id ON detalle_ventas(venta_id);`,
  `CREATE INDEX IF NOT EXISTS idx_movimientos_fiado_cliente_id ON movimientos_fiado(cliente_id, creado_en DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_movimientos_fiado_creado_en ON movimientos_fiado(creado_en DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_movimientos_stock_producto_id ON movimientos_stock(producto_id, creado_en DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_cola_sync_estado_creado_en ON cola_sync(estado, creado_en ASC);`,
];

export const DEFAULT_BODEGA_ID = 'bodega-principal';
