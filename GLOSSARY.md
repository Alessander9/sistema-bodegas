# Glosario de Dominio — Mi Bodega

Este documento establece el lenguaje ubicuo (Ubiquitous Language) del sistema "Mi Bodega", una solución móvil Punto de Venta (POS) Offline-First diseñada específicamente para bodegas de barrio en el Perú.

---

## 1. Conceptos de Negocio de la Bodega

### Bodega
Establecimiento comercial minorista tradicional peruano de conveniencia y abarrotes. Opera en barrios residenciales y maneja transacciones rápidas de mostrador, fiados de confianza y ventas fraccionadas/al paso.

### Mostrador
Espacio físico de atención directa donde el bodeguero interactúa con el cliente. Exige que el software responda en menos de 100 ms sin bloqueos ni pasos intermedios superfluos.

### Producto de Catálogo
Artículo registrado formalmente en la base de datos con `id`, `nombre`, `precio_venta_centimos`, `precio_compra_centimos`, `stock_actual`, `stock_minimo` y opcionalmente `codigo_barras`. Debe tener control obligatorio de existencias.

### Venta Rápida (Monto Libre)
Ítem de venta no parametrizado en catálogo previo (ej. "S/ 1.50 de queso fresco", "S/ 0.80 de aceitunas", recargas, etc.). Se almacena con `producto_id = NULL`, costo unitario `0` y descripción libre en el detalle de la venta.

### Céntimos Enteros (`Centimos`)
Tipo numérico fundamental (`INTEGER`) que representa el dinero en céntimos de Sol peruano (`1 Sol = 100 céntimos`). **Regla terminológica obligatoria:** Nunca usar números decimales (`float`, `double`, `number` flotante) para almacenar o calcular importes, evitando errores de precisión (ej. `0.1 + 0.2`). La conversión a visualización en Soles (`S/ X.XX`) ocurre exclusivamente en la capa de presentación.

---

## 2. Métodos de Pago y Cuenta Corriente

### Efectivo
Pago tradicional con billetes o monedas físicas. El sistema provee calculadora de vuelto instantánea (`monto_recibido - total`) y atajos numéricos exactos (S/ 10, S/ 20, S/ 50, S/ 100).

### Pagos Digitales QR (Yape / Plin)
Monederos electrónicos y transferencias instantáneas bancarias peruanas muy populares en mostrador. La confirmación es directa en un solo toque, con aviso de verificación visual del comprobante.

### Fiado
Crédito de confianza otorgado al cliente habitual del barrio para pago posterior.
- **Regla estricta:** Solo se puede fiar si se asocia a un `cliente_id` registrado.
- Genera un movimiento de tipo `CARGO` que incrementa el `saldo_deuda_centimos` del cliente.

### Abono
Pago parcial o total que un cliente realiza para reducir su deuda acumulada de fiado. Genera un movimiento de tipo `ABONO` y suma al dinero ingresado a la caja del día.

---

## 3. Control de Caja y Arqueo

### Caja del Día
Resumen financiero consolidado de las operaciones de la jornada (fecha local `YYYY-MM-DD`). Se calcula estrictamente sobre ventas `COMPLETADAS` más los `ABONO` de fiados.

### Total Vendido vs. Dinero Ingresado
- **Total Vendido:** Suma de todas las ventas del día (`Efectivo + Yape + Plin + Fiado`). Representa el volumen de mercadería colocada.
- **Dinero Ingresado:** Dinero líquido que realmente entró a la bodega hoy (`Efectivo + Yape + Plin + Abonos`). No incluye fiados otorgados hoy; sí incluye abonos de deudas cobradas hoy.

### Ganancia Aproximada
Diferencia entre el precio de venta y el costo de adquisición de los productos comercializados (`total_centimos - costo_total_centimos`) en ventas completadas.

### Anulación de Venta
Reversión atómica de una venta previa:
1. Marca la venta como `ANULADA`.
2. Restituye automáticamente el stock a los productos del inventario (`DEVOLUCION_ANULACION`).
3. Si la venta fue al fiado, deduce el saldo deudor del cliente (`AJUSTE_ANULACION`).
4. La excluye de forma inmediata de los totales de la caja del día.

---

## 4. Arquitectura y Datos

### SQLite Offline-First
Base de datos relacional local en el dispositivo del bodeguero (`bodega_offline.db`) con modo WAL (`Write-Ahead Logging`) y verificación de claves foráneas activada (`PRAGMA foreign_keys = ON`). Funciona de manera 100% autónoma sin internet.

### Cola de Sincronización (`cola_sync`)
Tabla intermedia transaccional donde cada mutación local (`ventas`, `productos`, `clientes`, etc.) genera un evento `PENDIENTE` para ser sincronizado con el backend en la nube cuando exista conexión disponible.
