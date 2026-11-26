# Guía Paso a Paso y Catálogo Completo de Casos de Uso — Mi Bodega

Documento operativo y funcional completo de la aplicación móvil Android **Mi Bodega** (Offline-First con Expo, React Native, TypeScript y SQLite).

---

## 1. Cómo funciona la app (arquitectura operativa)

1. **100% Offline-First en un solo celular Android:** Todos los datos viven localmente en SQLite (`bodega_offline.db`, modo `WAL` + `PRAGMA foreign_keys = ON`). La app funciona exactamente igual con o sin internet.
2. **Exactitud financiera en céntimos enteros:** Ningún monto usa decimales flotantes. Todo se almacena y calcula en enteros (`INTEGER`, ej. `S/ 2.50 = 250`).
3. **Atomicidad total:** Toda venta, reposición de stock, abono de fiado o anulación se ejecuta dentro de una transacción atómica SQLite (`withTransactionAsync` serializada). Si algo falla a mitad del proceso, no queda ningún dato corrupto ni a medias.
4. **UX de mostrador:** Botones táctiles grandes (48–54dp), alto contraste, lenguaje natural peruano (*Fiado*, *Vuelto*, *Por acabarse*, *Caja del día*, *Anular venta*) y cobro completo en **3 toques o menos**.
5. **Barra superior discreta de estado:** Visible en toda la app:
   - Verde (`En línea · Respaldo al día` o `En línea · X por respaldar`).
   - Ámbar (`Sin internet · Guardado local (X pendientes)`).

---

## 2. Arranque inicial de la aplicación

1. Al abrir la app (`src/app/_layout.tsx`), SQLite inicializa automáticamente las 8 tablas y los 11 índices (`src/db/schema.ts`), crea el registro base en `configuracion_bodega` (`Mi Bodega`) y habilita el monitoreo de red (`NetInfo`).
2. En compilaciones de desarrollo (`__DEV__`), si el catálogo está vacío, se cargan 7 productos típicos peruanos (incluyendo uno con stock `0` para probar reposición rápida) y 2 clientes de prueba. En compilación final (`preview` / `production`), la bodega arranca limpia lista para registrar sus propios productos.
3. La pantalla principal abre directamente en la pestaña **Vender** para atender al cliente de inmediato.

---

## 3. Casos de uso completos (Pestaña por Pestaña)

### Pestaña 1: VENDER (`src/app/(tabs)/index.tsx`)

#### CU-01: Vender escaneando un producto existente con stock
- **Cuándo:** El cliente trae productos con código de barras (`EAN-13`, `EAN-8`, `UPC-A`, `UPC-E`).
- **Paso a paso:**
  1. Toca el botón **Escanear**.
  2. Si es la primera vez, acepta el permiso de cámara (**Permitir cámara**).
  3. Apunta al código de barras (puedes activar **Linterna: ON** si hay poca luz).
  4. Al leer el código, la app **vibra**, emite un **pitido**, suma `+1` al carrito y muestra un **banner verde** con el nombre y precio sin cerrar la cámara para que sigas escaneando varios productos seguidos.
  5. Un cooldown anti-doble lectura (~1.5s para el mismo código) evita que un producto se duplique por error.
  6. Toca **Ver carrito (N) · S/ XX.XX** para regresar y cobrar.

#### CU-02: Escanear un código de barras que no existe todavía
- **Cuándo:** Llega un producto nuevo al mostrador que aún no fue registrado.
- **Paso a paso:**
  1. Escanea el código desde **Vender**.
  2. La app detecta que no existe en `productos`, cierra la cámara y abre automáticamente **Código nuevo — Registrar producto** (`QuickProductModal`) con el código ya prellenado.
  3. Ingresa los 4 datos obligatorios: **Nombre**, **Precio compra (S/)**, **Precio venta (S/)** y **Stock inicial** (opcionalmente stock mínimo y toggle de acceso rápido).
  4. Toca **Guardar y agregar al carrito**.
  5. El producto se guarda en SQLite (con su movimiento inicial `INGRESO` en `movimientos_stock` y registro en `cola_sync`) y se suma automáticamente `+1` al carrito actual.

#### CU-03: Intentar vender un producto con stock 0 o insuficiente
- **Cuándo:** Escaneas, buscas o tocas un acceso rápido de un producto cuyo `stock_actual` es `0` o ya alcanzaste el límite disponible en el carrito.
- **Paso a paso:**
  1. La app **no bloquea con un error muerto** ni borra tu carrito.
  2. Abre de inmediato el modal **SIN STOCK SUFICIENTE** (`QuickStockModal`): *"Stock actual: X. ¿Cuántas unidades llegaron?"*.
  3. Toca un botón rápido (**+1**, **+6**, **+12**, **+24**) o escribe otra cantidad entera y toca **Sumar**.
  4. La app actualiza `productos.stock_actual` atómicamente, registra `INGRESO` en `movimientos_stock`, agrega el producto al carrito y te devuelve al cobro sin perder nada.

#### CU-04: Agregar productos por búsqueda manual o Accesos rápidos
- **Cuándo:** El producto no tiene código de barras (pan, huevos, sueltos) o prefieres buscar por nombre.
- **Paso a paso:**
  1. **Accesos rápidos:** Toca cualquier tarjeta de la fila horizontal superior para sumar `+1` en 1 toque.
  2. **Búsqueda:** Escribe parte del nombre o código en el buscador superior y toca el resultado deseado.
  3. Si el producto tiene stock `0`, se dispara automáticamente **CU-03** (`QuickStockModal`).

#### CU-05: Venta rápida por monto libre (`+ Venta rápida (S/)`)
- **Cuándo:** Cobras algo sin código ni registro de inventario (ej. *"S/ 2.00 de pan"*, *"S/ 1.50 de culantro"*).
- **Paso a paso:**
  1. Toca **+ Venta rápida (S/)**.
  2. Ingresa el monto en Soles (ej. `2.00`) y opcionalmente un detalle (si lo dejas vacío, usa *"Venta rápida"*).
  3. Toca **Agregar al carrito**.
  4. Al cobrar, se guarda en `detalle_ventas` con `producto_id = NULL` y `costo_unitario_centimos = 0`.

#### CU-06: Ajustar cantidades o vaciar el carrito
- **Paso a paso:**
  1. En cada ítem del carrito:
     - Toca **+** para sumar una unidad (valida contra `stock_actual` real en SQLite; si excede, abre `QuickStockModal`).
     - Toca **−** para restar una unidad (al bajar de `1` a `0`, el ítem se elimina automáticamente).
     - En ítems de venta rápida, toca **Quitar**.
  2. Para cancelar todo el carrito, toca **Vaciar** y confirma en la alerta.

#### CU-07: Cobrar en EFECTIVO con calculadora de vuelto
- **Paso a paso:**
  1. Toca el botón gigante **COBRAR S/ XX.XX** → se abre `PaymentSheet`.
  2. Toca **EFECTIVO**.
  3. Elige con cuánto paga el cliente usando los botones rápidos (**Exacto**, **S/ 10**, **S/ 20**, **S/ 50**, **S/ 100**) o escribiendo el monto exacto.
  4. La pantalla calcula en tiempo real el **VUELTO** en texto grande verde (o **FALTA** en rojo y deshabilita el botón si el monto recibido es menor al total).
  5. Toca **CONFIRMAR COBRO**.
  6. En una sola transacción SQLite: crea la venta con correlativo `numero_ticket`, inserta `detalle_ventas`, descuenta `stock_actual`, registra `VENTA` en `movimientos_stock` y encola `cola_sync`. Limpia el carrito y muestra un banner verde con el número de ticket y el vuelto.

#### CU-08: Cobrar con YAPE o PLIN
- **Paso a paso:**
  1. Toca **COBRAR S/ XX.XX** → elige **YAPE** o **PLIN**.
  2. Verifica en pantalla el monto a recibir.
  3. Toca **CONFIRMAR YAPE** / **CONFIRMAR PLIN**.
  4. Se registra la venta atómicamente con `monto_recibido = total` y `vuelto = 0`.

#### CU-09: Cobrar al FIADO (cliente existente o nuevo en 1 paso)
- **Paso a paso:**
  1. Toca **COBRAR S/ XX.XX** → elige **FIADO**.
  2. Busca y selecciona un cliente de la lista (muestra su deuda actual), **o** toca **+ Nuevo** para registrarlo al instante (`Nombre *` + `Celular opcional`) sin salir del cobro.
  3. Toca **FIAR A [NOMBRE DEL CLIENTE]**.
  4. En una sola transacción SQLite: guarda la venta (`metodo_pago = 'FIADO'`), descuenta stock, suma `total_centimos` a `clientes.saldo_deuda_centimos`, inserta un movimiento `CARGO` en `movimientos_fiado` y encola todo en `cola_sync`.

#### CU-10: Recuperación ante falta de stock al confirmar el cobro
- **Cuándo:** El stock en base de datos resulta menor al solicitado justo al confirmar el pago.
- **Comportamiento:** `procesarVenta` revierte la transacción completa (`StockInsuficienteError`), cierra `PaymentSheet` y abre `QuickStockModal` para ese producto exacto sin perder el carrito.

---

### Pestaña 2: PRODUCTOS (`src/app/(tabs)/inventario.tsx`)

#### CU-11: Consultar y buscar productos del inventario
- **Paso a paso:**
  1. Abre la pestaña **Productos**.
  2. Escribe en la barra superior para filtrar por nombre o código de barras.
  3. Cada fila muestra: nombre, precio de venta, precio de compra, código de barras y etiqueta de stock con semáforo:
     - **Verde:** stock normal.
     - **Ámbar:** `stock_actual <= stock_minimo` (por acabarse).
     - **Rojo:** `stock_actual === 0` (agotado).

#### CU-12: Ver lista de productos "Por acabarse"
- **Paso a paso:**
  1. Toca el filtro **Por acabarse (N)**.
  2. La lista muestra únicamente los productos activos cuyo `stock_actual <= stock_minimo`, ordenados para reponer primero.

#### CU-13: Crear producto nuevo (manual o escaneando)
- **Paso a paso:**
  1. **Manual:** Toca **+ Nuevo producto**, llena nombre, precio compra, precio venta, stock inicial, stock mínimo y opcionalmente marca **Botón de acceso rápido** → **Guardar producto**.
  2. **Escaneando:** Toca **Escanear ingreso**. Si el código no existe, abre el formulario de producto nuevo con el código prellenado; si ya existe, abre directamente **CU-14** para sumar mercadería.

#### CU-14: Ingresar mercadería (+ Ingresar)
- **Cuándo:** Llega el proveedor o repones estantes.
- **Paso a paso:**
  1. Toca **+ Ingresar** en la fila del producto (o escanéalo con **Escanear ingreso**).
  2. Elige **+1**, **+6**, **+12**, **+24** o escribe la cantidad exacta y toca **Sumar**.
  3. Suma al stock actual y registra un movimiento `INGRESO` en `movimientos_stock`.

#### CU-15: Editar producto existente y ajustar stock manual
- **Paso a paso:**
  1. Toca la tarjeta de cualquier producto en la lista.
  2. Se abre **Editar producto** con todos sus valores actuales cargados.
  3. Modifica nombre, código de barras, precio de compra, precio de venta, stock mínimo, toggle **Botón de acceso rápido** o el **Stock actual** (si cambia el stock, registra automáticamente un movimiento `AJUSTE` en `movimientos_stock`).
  4. Toca **Guardar cambios**.

---

### Pestaña 3: FIADOS (`src/app/(tabs)/fiados.tsx` y `src/app/cliente/[id].tsx`)

#### CU-16: Revisar total por cobrar y filtrar clientes
- **Paso a paso:**
  1. En la cabecera ves **TOTAL FIADO POR COBRAR (S/ XX.XX)**.
  2. Alterna entre **Con deuda** (por defecto, ordenados de mayor a menor deuda) y **Todos**, o usa el buscador por nombre/teléfono.

#### CU-17: Registrar nuevo cliente
- **Paso a paso:**
  1. Toca **+ Cliente**.
  2. Ingresa **Nombre completo** y **Celular WhatsApp (opcional)** → **Guardar cliente**.

#### CU-18: Registrar abono (pago parcial o total de deuda)
- **Paso a paso:**
  1. Toca **Registrar abono** en la tarjeta del cliente (o dentro de su pantalla de detalle).
  2. Por defecto aparece el monto total de la deuda; puedes dejarlo para cancelar todo o escribir un monto parcial.
  3. Opcionalmente agrega una nota (ej. *"Pagó con Yape"*).
  4. Toca **Confirmar abono**.
  5. En una transacción atómica: descuenta `saldo_deuda_centimos`, inserta `ABONO` en `movimientos_fiado` (que suma inmediatamente a **Dinero ingresado hoy** en Caja del día) y encola en `cola_sync`.
  - *Validación:* No permite abonar `0`, valores negativos ni montos mayores a la deuda actual.

#### CU-19: Enviar recordatorio de deuda por WhatsApp
- **Paso a paso:**
  1. Toca **WhatsApp** en cualquier cliente con deuda.
  2. La app redacta automáticamente: *"Hola [Nombre], te escribo de [Nombre de tu bodega] para recordarte tu saldo pendiente de S/ XX.XX. ¡Muchas gracias!"* y abre `https://wa.me/51<celular>?text=...`.
  3. **Respaldo automático:** Si el cliente no tiene celular válido (menos de 9 dígitos) o WhatsApp no está disponible, copia el mensaje al portapapeles (`expo-clipboard`) y te avisa para que lo pegues donde necesites.

#### CU-20: Consultar historial completo de un cliente
- **Paso a paso:**
  1. Toca la tarjeta de cualquier cliente en **Fiados** → abre `cliente/[id].tsx`.
  2. Muestra su nombre, celular, deuda actual destacada, botones **Registrar abono** y **WhatsApp**, y la línea de tiempo ordenada de todos sus movimientos:
     - **FIADO (`CARGO`)**: monto sumado (`+S/ ...`) y saldo resultante.
     - **ABONO (`ABONO`)**: monto pagado (`−S/ ...`) y saldo resultante.
     - **ANULACIÓN (`AJUSTE_ANULACION`)**: monto revertido al anular una venta fiada.

---

### Pestaña 4: CAJA DEL DÍA (`src/app/(tabs)/caja.tsx`)

#### CU-21: Consultar resumen y cierre de Caja del Día
- **Paso a paso:**
  1. Abre **Caja del día** (se actualiza automáticamente cada vez que entras a la pestaña, usando la fecha en hora local).
  2. Visualiza solo sobre ventas `COMPLETADA` de hoy:
     - **TOTAL VENDIDO:** `EFECTIVO + YAPE + PLIN + FIADO`.
     - **DINERO INGRESADO HOY:** `EFECTIVO + YAPE + PLIN + Abonos de fiado cobrados hoy`.
     - **GANANCIA APROXIMADA DEL DÍA:** `SUM(total_centimos - costo_total_centimos)`.
     - **Desglose:** Efectivo, Yape, Plin, Fiado anotado hoy y Abonos cobrados hoy.

#### CU-22: Ver detalle completo de cualquier venta del día
- **Paso a paso:**
  1. En **Ventas de hoy** (ordenadas de la más reciente a la más antigua, destacando **ÚLTIMA VENTA** con borde verde), toca cualquier tarjeta.
  2. Se despliega el detalle completo: cada ítem (`cantidad x nombre = subtotal`), monto recibido y vuelto (si fue en efectivo), cliente (si fue fiado) y hora/motivo de anulación (si fue anulada).

#### CU-23: Anular la última venta o cualquier venta completada del día
- **Paso a paso:**
  1. Toca **Anular venta** en la venta deseada.
  2. Confirma en la alerta (indica explícitamente que devolverá el stock y, si fue fiada, también descontará la deuda del cliente).
  3. En una sola transacción SQLite:
     1. Cambia `ventas.estado = 'ANULADA'` y guarda `anulado_en`.
     2. Por cada ítem catalogado (`producto_id != NULL`), devuelve `cantidad` a `productos.stock_actual` y registra `DEVOLUCION_ANULACION` en `movimientos_stock`.
     3. Si `metodo_pago === 'FIADO'`, descuenta `total_centimos` de `clientes.saldo_deuda_centimos` y registra `AJUSTE_ANULACION` en `movimientos_fiado`.
     4. Encola evento `'ANULAR'` en `cola_sync`.
  4. La Caja del día y los totales se recalculan al instante excluyendo la venta anulada.

#### CU-24: Configurar datos de "Mi bodega"
- **Paso a paso:**
  1. Toca el botón **Mi bodega** en la esquina superior derecha de **Caja del día**.
  2. Edita **Nombre de la bodega**, **Nombre del dueño** y **Celular de contacto** → **Guardar datos**.
  3. El nuevo nombre aparece inmediatamente en la cabecera de Caja del día y en todos los recordatorios de WhatsApp de Fiados.

---

### Sincronización y Respaldo en la Nube (`cola_sync`)

#### CU-25: Operación sin internet y respaldo automático por lotes (`batch`)
- **Sin internet:** Cada creación/edición de producto, cliente, venta, anulación, abono o configuración escribe su evento en `cola_sync` (`estado = 'PENDIENTE'`) dentro de la misma transacción SQLite. La barra superior muestra `Sin internet · Guardado local (X pendientes)`.
- **Al volver internet:** Si definiste `EXPO_PUBLIC_SYNC_API_URL` (y opcionalmente `EXPO_PUBLIC_SYNC_API_KEY`), `sync.service.ts` envía lotes de hasta 50 eventos automáticamente, los marca como `SINCRONIZADO` y actualiza `configuracion_bodega.ultima_sincronizacion`. Si falla la red, marca `ERROR`, incrementa `intentos` y reintenta en la siguiente reconexión (hasta 5 intentos) sin interrumpir nunca el mostrador.

---

## 4. Matriz de casos borde verificados

| Caso borde | Comportamiento garantizado |
|---|---|
| Venta de producto con stock `0` | Bloqueada en store y en SQLite; abre `QuickStockModal` para reponer en 1 toque sin perder carrito. |
| Duplicado de código de barras | Rechazado por `UNIQUE` en SQLite y validación en `productos.repo.ts` indicando a qué producto pertenece. |
| Varios productos sin código de barras (pan, huevos) | Permitidos (`codigo_barras = NULL` múltiple en SQLite). |
| Cobro en efectivo con monto menor al total | Muestra **FALTA S/ X.XX** en rojo y deshabilita **CONFIRMAR COBRO**. |
| Cobro en efectivo con monto exacto | Calcula **VUELTO S/ 0.00** y permite confirmar en 1 toque. |
| Anulación de venta fiada | Marca `ANULADA`, devuelve stock, resta deuda del cliente (`AJUSTE_ANULACION`) y excluye de Caja del día. |
| Abono mayor a la deuda actual | Bloqueado con mensaje claro antes de modificar SQLite. |
| Doble toque rápido en botones de cobro/stock | Transacciones serializadas en `src/db/client.ts` + estado `saving` en botones para evitar colisiones SQLite. |
| Errores de punto flotante (`19.99`, `0.29`, `2,50`) | Imposibles: `parseSolesToCentimos` convierte por dígitos enteros a céntimos (`1999`, `29`, `250`). |
