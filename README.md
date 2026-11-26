# Mi Bodega — POS Android Offline-First

Aplicación móvil Android **100% offline-first** para bodegas en Perú, construida con **Expo (React Native) + TypeScript estricto + Expo SQLite + Expo Router**.

## Funcionalidades principales

- **Vender:** Escáner de códigos de barras (`EAN-13`, `EAN-8`, `UPC-A`, `UPC-E`) con linterna, anti-doble lectura, vibración y sonido; accesos rápidos; venta rápida por monto libre; carrito con validación estricta de stock.
- **Productos (Inventario):** Búsqueda por nombre/código, filtro **"Por acabarse"**, alta rápida al escanear un código nuevo, edición de precios/stock mínimo y reposición en 1 toque (**+1, +6, +12, +24**).
- **Fiados:** Control de deuda por cliente, registro atómico de abonos, historial completo de movimientos (`CARGO`, `ABONO`, `AJUSTE_ANULACION`) y recordatorio de deuda por WhatsApp.
- **Caja del día:** Totales del día local (total vendido, dinero ingresado incluyendo abonos de fiado, desglose por Efectivo/Yape/Plin/Fiado, ganancia aproximada) y **anulación atómica de ventas** (devuelve stock y revierte deuda si fue fiada).
- **Respaldo offline (`cola_sync`):** Todos los cambios se encolan atómicamente en SQLite y se envían en lotes (`batch`) al recuperar internet cuando `EXPO_PUBLIC_SYNC_API_URL` está configurado.

## Reglas de integridad

- Todos los montos se almacenan y operan como enteros en **céntimos** (`INTEGER`, ej. `S/ 2.50 = 250`).
- Todo stock y venta de catálogo es por unidades enteras (`INTEGER`).
- Toda operación sobre ventas, stock o fiados corre dentro de una transacción atómica `withTransactionAsync`.

## Comandos

```powershell
# Instalar dependencias
npm install --legacy-peer-deps

# Verificación de tipos y pruebas unitarias + integridad SQLite
npm run typecheck
npm test

# Diagnóstico de dependencias y configuración Expo
npx expo-doctor
```

## Generar APK Android instalable (EAS Build — sin Android Studio)

```powershell
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

Para desarrollo con recarga en vivo y módulos nativos (`ExpoSQLite`, `expo-camera`, `expo-audio`):

```powershell
npx eas-cli@latest build --platform android --profile development
npx expo start --dev-client
```

## Respaldo en la nube (opcional)

Crea un archivo `.env.local` con tu endpoint REST o Supabase Edge Function:

```env
EXPO_PUBLIC_SYNC_API_URL=https://tu-api.com/sync/batch
EXPO_PUBLIC_SYNC_API_KEY=tu-token-opcional
```
