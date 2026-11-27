# Mi Bodega — Sistema Punto de Venta (POS) Offline-First para Android

> **Software móvil de mostrador 100% offline-first diseñado para bodegas y tiendas de abarrotes en Perú, con control de inventario en tiempo real, fiados por WhatsApp, cálculo de vuelto exacto y sincronización asíncrona.**

[![EAS Build Android](https://img.shields.io/badge/EAS%20Build-Preview%20APK%20Ready-success?logo=expo&logoColor=white)](https://expo.dev/accounts/alessander9/projects/sistema-bodegas/builds/32bb2e98-b04c-4e41-959c-e455d37b2b27)
[![Tests Passing](https://img.shields.io/badge/Tests-18%2F18%20Passing%20(100%25)-brightgreen?logo=node.js&logoColor=white)](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/src/e2e.test.ts)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict%20v5.8-blue?logo=typescript&logoColor=white)](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/tsconfig.json)
[![Offline-First SQLite](https://img.shields.io/badge/Database-SQLite%20WAL%20Local-orange?logo=sqlite&logoColor=white)](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/adr/0001-offline-first-sqlite-architecture.md)
[![License MIT](https://img.shields.io/badge/License-MIT-lightgrey)](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/LICENSE)

---

## 🎬 Demo Visual y Descarga Directa

- 📲 **Descargar APK Android listo para instalar:** [Descargar APK en Expo EAS](https://expo.dev/accounts/alessander9/projects/sistema-bodegas/builds/32bb2e98-b04c-4e41-959c-e455d37b2b27) *(No requiere Android Studio)*.
- 🎥 **Video Demostrativo del Sistema:** [promo-video-v2.mp4](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/promo-video/out/promo-video-v2.mp4) *(Generado con código Huashu Motion)*.
- 📖 **Manual Completo y Casos de Uso:** [GUIA_USO_Y_CASOS_DE_USO.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/GUIA_USO_Y_CASOS_DE_USO.md).

---

## 📑 Tabla de Contenidos

1. [¿Qué problema resuelve?](#qué-problema-resuelve)
2. [Arquitectura y Decisiones Técnicas](#arquitectura-y-decisiones-técnicas)
3. [Inicio Rápido](#inicio-rápido)
4. [Flujos de Mostrador con Ejemplos Reales](#flujos-de-mostrador-con-ejemplos-reales)
5. [Configuración](#configuración)
6. [Ingeniería para la Era de la IA (2027)](#ingeniería-para-la-era-de-la-ia-2027)
7. [Estructura del Proyecto](#estructura-del-proyecto)
8. [Suite de Pruebas y Validación](#suite-de-pruebas-y-validación)
9. [Documentación Complementaria (`/docs`)](#documentación-complementaria-docs)
10. [Licencia y Créditos](#licencia-y-créditos)

---

## 🎯 ¿Qué problema resuelve?

En las bodegas de barrio peruanas, la atención de mostrador es de alta velocidad y ocurre frecuentemente en zonas con mala conectividad móvil o teléfonos Android económicos. 

**Mi Bodega** soluciona tres dolores críticos:
1. **Caídas de red y lentitud:** Arquitectura 100% autónoma en SQLite local que responde en < 50ms sin importar si hay internet o Wi-Fi.
2. **Descuadres de caja y centavos:** Aritmética estricta en enteros de céntimos (`INTEGER`), erradicando las imprecisiones de coma flotante de JavaScript (`0.1 + 0.2`).
3. **Pérdida en cuentas de fiado:** Libreta digital instantánea con historial cronológico inmutable y recordatorios de cobro a un toque por WhatsApp.

---

## 🏗️ Arquitectura y Decisiones Técnicas

El sistema implementa los siguientes principios de ingeniería respaldados por Registros de Decisión Arquitectónica (ADRs):

- **[ADR-0001: Offline-First SQLite](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/adr/0001-offline-first-sqlite-architecture.md):** La base de datos local SQLite con modo WAL (`Write-Ahead Logging`) y verificación de claves foráneas activas (`PRAGMA foreign_keys = ON;`) es la única fuente de verdad.
- **[ADR-0002: Moneda en Céntimos Enteros](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/adr/0002-integer-centimos-money-representation.md):** Todos los precios, subtotales, deudas y vueltos se calculan como enteros (ej. `S/ 2.50 = 250`).
- **Serialización Transaccional FIFO:** Cola de promesas en [src/db/client.ts](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/src/db/client.ts) que previene colisiones SQLite ante toques concurrentes en el mostrador.
- **Cola de Sincronización Asíncrona (`cola_sync`):** Cada venta, movimiento de stock o fiado genera un evento persistente listo para enviarse por lotes al recuperar señal.

Consulta el diagrama de flujo detallado en [docs/ARCHITECTURE.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/ARCHITECTURE.md).

---

## ⚡ Inicio Rápido

### Requisitos previos
- **Node.js**: v20 o v24+ LTS.
- **NPM**: v10+ (o Bun si se prefiere).
- **Dispositivo**: Móvil Android / emulador o cliente Expo Go.

### Instalación y arranque (4 comandos)

```bash
# 1. Clonar el repositorio
git clone https://github.com/Alessander9/sistema-bodegas.git
cd sistema-bodegas

# 2. Instalar dependencias con compatibilidad de módulos nativos
npm install --legacy-peer-deps

# 3. Ejecutar suite de pruebas unitarias y E2E
npm test

# 4. Iniciar el servidor de desarrollo Expo
npx expo start
```

---

## 🛒 Flujos de Mostrador con Ejemplos Reales

| Escenario | Entrada en Mostrador | Acción del Sistema | Resultado en BD / Caja |
| :--- | :--- | :--- | :--- |
| **Venta Código de Barras** | Escaneo de `7750885000109` con cámara trasera | Valida stock disponible, reproduce beep y haptic feedback, suma al carrito | Reduce stock en SQLite, registra movimiento `VENTA` |
| **Venta Libre (Al Peso)** | Tocar `+ Venta rápida`, ingresar `1.50`, nota `"Queso"` | Agrega ítem de monto libre con costo `0` y `producto_id = NULL` | Suma `150` céntimos al total sin exigir registro previo |
| **Pago en Efectivo** | Total `S/ 15.50`, cliente entrega billete de `S/ 20.00` | Calculadora de vuelto muestra instantáneamente `VUELTO S/ 4.50` | Emite Ticket, desglosa efectivo en Caja del Día |
| **Cobro Digital** | Pago por Yape o Plin de `S/ 8.00` | Confirmación visual en 1 toque del importe recibido | Suma a ingresos del día bajo el método respectivo |
| **Venta al Fiado** | Cliente *"Doña Rosa"*, total `S/ 25.00` | Selecciona cliente (o crea uno en 5 segundos con `+ Nuevo`) | Incrementa deuda de Rosa a `S/ 25.00`, genera movimiento `CARGO` |
| **Abono de Deuda** | Doña Rosa paga `S/ 10.00` en efectivo | Tocar `+ Abono` en la ficha de Rosa | Deuda baja a `S/ 15.00`, genera `ABONO`, ingresa dinero a caja |
| **Anulación de Venta** | Error al cobrar Ticket #12 | Botón `Anular venta` en Caja del día con confirmación | Revierte stock a inventario, deduce deuda si fue fiada, descuenta de caja |

---

## ⚙️ Configuración

El proyecto funciona de manera autónoma sin variables obligatorias. Para habilitar sincronización en la nube opcional, duplica [.env.example](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/.env.example):

```bash
cp .env.example .env.local
```

```env
# Endpoint REST o Supabase Edge Function para recepción de lotes
EXPO_PUBLIC_SYNC_API_URL=https://api.mibodega.pe/v1/sync/batch
EXPO_PUBLIC_SYNC_API_KEY=tu_token_de_acceso_aqui
```

---

## 🤖 Ingeniería para la Era de la IA (2027)

Este repositorio está arquitecturado y documentado tanto para ingenieros humanos como para **agentes autónomos de IA**:

- **Instrucciones para Agentes de Código:** [AGENTS.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/AGENTS.md) provee directivas estrictas (Expo SDK 58, navegación Expo Router, reglas de Continuous Native Generation).
- **Skills de Ingeniería de Matt Pocock (`.agents/skills/`):** Equipado con el catálogo oficial de skills de ingeniería ([mattpocock/skills](https://github.com/mattpocock/skills)):
  - `/domain-modeling`: Mantiene y expande el [GLOSSARY.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/GLOSSARY.md) y los ADRs.
  - `/tdd`: Escribe pruebas de regresión antes de tocar lógica de negocio.
  - `/code-review` & `/diagnosing-bugs`: Auditoría y depuración estructurada.
  - `/triage`: Clasificación canónica de tickets según [docs/agents/triage-labels.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/agents/triage-labels.md).
- **Límites de Autonomía de Agentes:**
  - *Autónomo:* Creación de tests, refactorización interna de componentes, optimización de consultas SQL.
  - *Requiere Aprobación Humana:* Modificación de esquemas DDL destructivos (`DROP TABLE`), anulaciones masivas de datos y cambios en políticas de privacidad.
- **Privacidad y Gobernanza de Datos:** Cumplimiento de [docs/SECURITY.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/SECURITY.md). Ningún dato personal (nombres de clientes, celulares o importes de deuda) se comparte con APIs de terceros.

---

## 📂 Estructura del Proyecto

```
sistema-bodegas/
├── .agents/skills/              # Skills de ingeniería (Matt Pocock: domain-modeling, tdd, etc.)
├── .claude/settings.json        # Plugins habilitados para asistentes de IA
├── .scratch/                    # Espacio de trabajo temporal para investigación y wayfinding
├── assets/                      # Iconos, splash screen e imágenes de la app
├── docs/                        # Documentación complementaria y decisiones técnicas
│   ├── adr/                     # Architecture Decision Records (0001 SQLite, 0002 Céntimos)
│   ├── agents/                  # Integración de agentes (issue-tracker, domain, triage-labels)
│   ├── ARCHITECTURE.md          # Diagrama C4 / Mermaid de flujo de datos
│   └── SECURITY.md              # Modelo de amenazas y privacidad de datos
├── promo-video/                 # Código fuente Huashu Motion del video promocional
├── src/
│   ├── app/                     # Rutas y pantallas de Expo Router
│   │   ├── (tabs)/              # Navegación por pestañas inferiores
│   │   │   ├── index.tsx        # Pantalla 1: Punto de Venta / Carrito / Mostrador
│   │   │   ├── inventario.tsx   # Pantalla 2: Catálogo / Stock / Alerta de agotados
│   │   │   ├── fiados.tsx       # Pantalla 3: Cuentas por Cobrar / Abonos
│   │   │   └── caja.tsx         # Pantalla 4: Arqueo del Día / Anulación de ventas
│   │   ├── cliente/[id].tsx     # Ficha detallada de cliente y cuenta corriente
│   │   └── _layout.tsx          # Root Layout con inicialización de SQLite
│   ├── components/              # Componentes UI de mostrador y modales táctiles
│   │   ├── BarcodeScannerModal.tsx # Escáner con cámara y control de linterna
│   │   ├── BigButton.tsx        # Botones accesibles con tamaño mínimo de 54px
│   │   ├── PaymentSheet.tsx     # Hoja modal de cobros (Efectivo/Yape/Plin/Fiado)
│   │   ├── QuickProductModal.tsx# Alta y edición rápida de productos
│   │   └── QuickStockModal.tsx  # Reposición de inventario en 1 toque (+1, +6, +12, +24)
│   ├── db/                      # Capa SQLite local
│   │   ├── client.ts            # Singleton SQLite con cola FIFO de transacciones
│   │   ├── schema.ts            # DDL con 8 tablas, 11 índices y constraints CHECK
│   │   └── schema.test.ts       # Test de esquema con node:sqlite en memoria
│   ├── domain/                  # Lógica de dominio pura independiente de React
│   │   ├── money.ts             # Matemáticas exactas en céntimos y cálculo de vuelto
│   │   ├── money.test.ts        # Pruebas unitarias de aritmética monetaria
│   │   └── types.ts             # Tipos y contratos TypeScript del sistema
│   ├── repositories/            # Acceso a datos y transacciones SQLite
│   │   ├── caja.repo.ts         # Cálculo financiero del día local
│   │   ├── configuracion.repo.ts# Datos de la bodega (nombre, dueño, teléfono)
│   │   ├── fiados.repo.ts       # Cuentas corrientes, cargos y abonos
│   │   ├── productos.repo.ts    # Búsqueda, catálogo y reposición de existencias
│   │   ├── sync.repo.ts         # Gestión de cola_sync
│   │   └── ventas.repo.ts       # Motor de cobro y anulación atómica
│   ├── services/
│   │   └── sync.service.ts      # Despacho de lotes asíncronos hacia la nube
│   ├── store/
│   │   ├── useCarritoStore.ts   # Estado del carrito con validación de stock
│   │   └── useCarritoStore.test.ts # Tests de reglas de carrito
│   └── e2e.test.ts              # Suite de pruebas E2E integrales del sistema completo
├── .env.example                 # Plantilla de variables de entorno
├── AGENTS.md                    # Reglas operativas para agentes de código
├── app.json                     # Configuración de Expo y permisos de Android
├── GLOSSARY.md                  # Lenguaje ubicuo de dominio de la bodega
├── GUIA_USO_Y_CASOS_DE_USO.md   # Guía paso a paso de todos los casos de uso
├── package.json                 # Dependencias y scripts del proyecto
└── tsconfig.json                # Configuración TypeScript estricta
```

---

## 🧪 Suite de Pruebas y Validación

El proyecto cuenta con una cobertura integral ejecutada sobre SQLite en memoria nativo (`node:sqlite`), sin requerir emuladores:

```bash
# Ejecutar todas las pruebas (Dominio + Carrito + Esquema + E2E completo)
npm test

# Ejecutar verificación estricta de tipos
npm run typecheck

# Diagnosticar dependencias y configuración de Expo
npx expo-doctor
```

---

## 📚 Documentación Complementaria (`/docs`)

| Documento | Enlace Directo | Contenido Principal |
| :--- | :--- | :--- |
| **Glosario de Dominio** | [GLOSSARY.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/GLOSSARY.md) | Lenguaje ubicuo de negocio: *Mostrador, Céntimos, Fiado, Cargo, Abono*. |
| **Guía de Casos de Uso** | [GUIA_USO_Y_CASOS_DE_USO.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/GUIA_USO_Y_CASOS_DE_USO.md) | Manual operativo paso a paso de cada funcionalidad y pantalla. |
| **Arquitectura del Sistema** | [docs/ARCHITECTURE.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/ARCHITECTURE.md) | Diagramas Mermaid de capas, flujo de datos y cola de sincronización. |
| **ADR 0001 (Offline-First)** | [docs/adr/0001-offline-first-sqlite-architecture.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/adr/0001-offline-first-sqlite-architecture.md) | Justificación de base de datos SQLite local frente a bases remotas. |
| **ADR 0002 (Céntimos)** | [docs/adr/0002-integer-centimos-money-representation.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/adr/0002-integer-centimos-money-representation.md) | Erradicación de errores de punto flotante binario IEEE 754. |
| **Seguridad y Privacidad** | [docs/SECURITY.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/SECURITY.md) | Modelo de amenazas, permisos de cámara y privacidad de datos. |
| **Instrucciones para Agentes**| [AGENTS.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/AGENTS.md) | Reglas operativas para modelos y asistentes de IA. |
| **Issue Tracker de Agentes** | [docs/agents/issue-tracker.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/agents/issue-tracker.md) | Convenciones de tickets y sub-issues en GitHub. |
| **Etiquetas de Triage** | [docs/agents/triage-labels.md](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/docs/agents/triage-labels.md) | Vocabulario de roles de triage (`needs-triage`, `ready-for-agent`, etc.). |

---

## 📄 Licencia y Créditos

- **Licencia:** Distribuido bajo la Licencia MIT. Consulta [LICENSE](file:///h:/TRABAJOS/ACTUALES/sistema-bodegas/LICENSE) para más detalles.
- **Autor / Mantenedor:** Alessander ([GitHub @Alessander9](https://github.com/Alessander9)).
- **Ecosistema:** Construido con Expo, React Native, Expo SQLite, Zustand y las habilidades de ingeniería de [Matt Pocock](https://github.com/mattpocock/skills).
