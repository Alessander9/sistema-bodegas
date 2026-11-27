# Arquitectura del Sistema — Mi Bodega

Este documento detalla la arquitectura técnica, flujo de datos y decisiones estructurales del sistema **Mi Bodega**.

## 1. Diagrama de Flujo de Datos

```mermaid
flowchart TD
    subgraph UI ["Capa de Presentación (React Native / Expo Router)"]
        Scanner["Escáner de Barras (Cámara / Audio / Háptica)"]
        VentaScreen["Punto de Venta / Mostrador"]
        InventarioScreen["Catálogo e Inventario"]
        FiadosScreen["Cuentas por Cobrar (Fiados)"]
        CajaScreen["Arqueo de Caja del Día"]
    end

    subgraph Store ["Gestión de Estado Volátil (Zustand)"]
        CarritoStore["useCarritoStore (Validación reactiva de Stock)"]
    end

    subgraph Domain ["Capa de Dominio Puro (Zero Dependencies)"]
        MoneyDomain["money.ts (Aritmética estricta en Céntimos)"]
        TypesDomain["types.ts (Contratos TypeScript)"]
    end

    subgraph Repositories ["Capa de Persistencia y Transacciones"]
        VentasRepo["ventas.repo.ts (procesarVenta / anularVenta)"]
        ProductosRepo["productos.repo.ts"]
        FiadosRepo["fiados.repo.ts (cargos y abonos)"]
        CajaRepo["caja.repo.ts (resumen local del día)"]
        SyncRepo["sync.repo.ts (encolarSyncTx)"]
    end

    subgraph Database ["Base de Datos Local (Offline-First)"]
        SQLite[("Expo SQLite (bodega_offline.db)\nPRAGMA journal_mode = WAL\nPRAGMA foreign_keys = ON")]
        ColaSync[("Tabla cola_sync\nEventos UPSERT / ANULAR")]
    end

    subgraph Cloud ["Cube / Backend Opcional"]
        SyncService["sync.service.ts (Worker de fondo)"]
        RemoteAPI["API REST / Supabase Edge Functions"]
    end

    Scanner -->|Código detectado| VentaScreen
    VentaScreen --> CarritoStore
    CarritoStore -->|Validación de stock| MoneyDomain
    VentaScreen -->|Cobro confirmado| VentasRepo
    VentasRepo -->|Atomic Transaction FIFO| SQLite
    VentasRepo -->|Encolar mutación| SyncRepo
    SyncRepo --> ColaSync
    ColaSync -.->|Conexión disponible| SyncService
    SyncService -.->|Batch sync| RemoteAPI
```

## 2. Principios de Arquitectura

1. **Local-First Absoluto**: El mostrador nunca espera una llamada HTTP. Si la bodega pierde conexión a internet, el 100% de las funciones siguen operando a máxima velocidad (< 50ms).
2. **Serialización Transaccional (`withTransaction`)**: Se implementa una cola FIFO de promesas en `src/db/client.ts` para evitar errores del tipo *"cannot start a transaction within a transaction"* ante pulsaciones concurrentes o eventos rápidos de mostrador.
3. **Aritmética Exacta en Céntimos**: En conformidad con [ADR-0002](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/adr/0002-integer-centimos-money-representation.md), todos los importes son enteros (`INTEGER`), erradicando fallos de punto flotante binario IEEE 754.
4. **Idempotencia en Sincronización**: Cada registro en `cola_sync` posee un identificador único local ordenable (`generarId`) y un payload JSON inmutable para garantizar sincronizaciones sin pérdida ni duplicidad.
