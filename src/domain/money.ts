import type { Centimos } from './types';

/**
 * Asegura que un valor en céntimos sea un entero finito seguro.
 */
export function assertCentimosEntero(valor: number, campo = 'monto'): Centimos {
  if (!Number.isFinite(valor) || !Number.isInteger(valor)) {
    throw new Error(`El campo "${campo}" debe ser un número entero en céntimos. Recibido: ${valor}`);
  }
  return valor;
}

/**
 * Convierte un entero en céntimos a cadena decimal sin símbolo de moneda.
 * Ejemplo: 250 -> "2.50", -150 -> "-1.50", 5 -> "0.05"
 */
export function centimosToDecimalString(centimos: Centimos): string {
  const safe = Number.isFinite(centimos) ? Math.round(centimos) : 0;
  const negativo = safe < 0;
  const abs = Math.abs(safe);
  const soles = Math.floor(abs / 100);
  const resto = abs % 100;
  const decimal = `${soles}.${resto.toString().padStart(2, '0')}`;
  return negativo ? `-${decimal}` : decimal;
}

/**
 * Formatea céntimos en Soles peruanos para UI de mostrador.
 * Ejemplo: 250 -> "S/ 2.50", -250 -> "-S/ 2.50"
 */
export function centimosToSoles(centimos: Centimos): string {
  const safe = Number.isFinite(centimos) ? Math.round(centimos) : 0;
  const negativo = safe < 0;
  const absFormatted = centimosToDecimalString(Math.abs(safe));
  return negativo ? `-S/ ${absFormatted}` : `S/ ${absFormatted}`;
}

/**
 * Parsea una entrada de texto o número en Soles a céntimos enteros,
 * evitando errores de punto flotante (ej. "19.99" -> 1999, "2,50" -> 250).
 *
 * Retorna `null` si el texto es inválido, negativo o tiene más de 2 decimales.
 */
export function parseSolesToCentimos(input: string | number): Centimos | null {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) {
      return null;
    }
    return Math.round(input * 100);
  }

  const limpio = input
    .trim()
    .replace(/^S\/\s*/i, '')
    .replace(/\s+/g, '')
    .replace(',', '.');

  if (limpio.length === 0) {
    return null;
  }

  // Solo dígitos positivos con hasta 2 decimales opcionales: "5", "5.5", "5.50", ".50"
  if (!/^\d*(?:\.\d{0,2})?$/.test(limpio) || limpio === '.') {
    return null;
  }

  const [enteroRaw = '0', decimalRaw = ''] = limpio.split('.');
  const entero = enteroRaw === '' ? 0 : Number.parseInt(enteroRaw, 10);
  const decimalPadded = decimalRaw.padEnd(2, '0');
  const decimales = decimalPadded === '' ? 0 : Number.parseInt(decimalPadded, 10);

  if (!Number.isSafeInteger(entero) || !Number.isSafeInteger(decimales)) {
    return null;
  }

  const total = entero * 100 + decimales;
  return Number.isSafeInteger(total) ? total : null;
}

/**
 * Calcula el vuelto en céntimos.
 * Si el monto recibido es menor al total, retorna un número negativo (faltante).
 */
export function calcularVueltoCentimos(
  totalCentimos: Centimos,
  recibidoCentimos: Centimos
): Centimos {
  assertCentimosEntero(totalCentimos, 'totalCentimos');
  assertCentimosEntero(recibidoCentimos, 'recibidoCentimos');
  return recibidoCentimos - totalCentimos;
}

/**
 * Suma de importes en céntimos garantizando aritmética entera exacta.
 */
export function sumarCentimos(montos: readonly Centimos[]): Centimos {
  let acc = 0;
  for (const monto of montos) {
    acc += assertCentimosEntero(monto, 'monto');
  }
  return acc;
}
