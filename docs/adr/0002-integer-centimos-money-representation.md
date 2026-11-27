# ADR 0002: Representación Monetaria en Céntimos Enteros

## Estado
Aceptado

## Contexto
En JavaScript / TypeScript y motores de bases de datos relacionales, el uso de números de punto flotante binario (`IEEE 754`, tipo `number` o `REAL`) introduce imprecisiones aritméticas conocidas (ejemplo: `0.1 + 0.2 === 0.30000000000000004`).
En el contexto de una bodega en Perú, descuadres de 1 céntimo en el vuelto, totales de ventas o saldos de clientes socavan la confianza del bodeguero y del cliente.

## Decisión
1. Todo importe monetario (precios de venta, costos de compra, subtotales, totales, montos recibidos, vueltos, deudas y abonos) debe almacenarse y calcularse como un entero estricto de céntimos de Sol (`Centimos` alias de `number`, garantizando `Number.isInteger(n)`).
2. En la base de datos SQLite, las columnas monetarias son de tipo `INTEGER NOT NULL`.
3. Ninguna función de dominio o repositorio admite valores fraccionarios.
4. La conversión hacia/desde cadenas decimales para el usuario (ej. `S/ 3.50` ↔ `350`) se centraliza de forma aislada y testeada en `src/domain/money.ts`.

## Consecuencias
- **Positivas:** Precisión matemática exacta al 100%, cuadre de caja matemáticamente perfecto, ausencia de bugs por redondeo flotante.
- **Consideraciones:** Las capas visuales que capturen texto deben parsear explícitamente mediante `parseSolesToCentimos` antes de enviar datos al estado o a la base de datos.
