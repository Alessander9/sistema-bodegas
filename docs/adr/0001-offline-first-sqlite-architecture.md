# ADR 0001: Arquitectura Offline-First con SQLite Local en Dispositivo

## Estado
Aceptado

## Contexto
Las bodegas de barrio en Perú frecuentemente operan en zonas con cobertura móvil inestable o nula, cortes de internet, o utilizan dispositivos Android económicos. Un sistema de punto de venta que dependa de llamadas de red para procesar un cobro o consultar el stock detendría el mostrador y provocaría pérdidas económicas directas y fricción con los clientes.

## Decisión
1. Adoptar una arquitectura estrictamente **Offline-First**, donde SQLite local en el dispositivo es la fuente primaria de verdad.
2. Todas las operaciones de mostrador (lectura de catálogo, inserción de ventas, actualización de existencias, cálculo de caja y registro de fiados) se ejecutan localmente en SQLite mediante transacciones ACID atómicas.
3. El motor SQLite opera con `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;` y `PRAGMA synchronous = NORMAL;`.
4. Cada mutación inserta simultáneamente un registro idempotente en `cola_sync`, permitiendo sincronización asíncrona hacia la nube cuando haya red, sin bloquear la UI ni depender de ella.

## Consecuencias
- **Positivas:** Velocidad de respuesta < 50ms, cero tiempo de inactividad por caídas de internet, confiabilidad absoluta de mostrador.
- **Consideraciones:** La resolución de conflictos entre dispositivos debe ser controlada por timestamps locales e identificadores universales (`generarId`), y las migraciones de esquema deben ejecutarse de forma determinística en el arranque del aplicativo.
