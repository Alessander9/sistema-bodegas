import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCentimosEntero,
  calcularVueltoCentimos,
  centimosToDecimalString,
  centimosToSoles,
  parseSolesToCentimos,
  sumarCentimos,
} from './money.ts';

describe('money.ts - conversión céntimos <-> Soles', () => {
  it('formatea céntimos a Soles correctamente', () => {
    assert.equal(centimosToSoles(0), 'S/ 0.00');
    assert.equal(centimosToSoles(5), 'S/ 0.05');
    assert.equal(centimosToSoles(50), 'S/ 0.50');
    assert.equal(centimosToSoles(250), 'S/ 2.50');
    assert.equal(centimosToSoles(1999), 'S/ 19.99');
    assert.equal(centimosToSoles(10000), 'S/ 100.00');
    assert.equal(centimosToSoles(-250), '-S/ 2.50');
  });

  it('formatea céntimos a cadena decimal sin símbolo', () => {
    assert.equal(centimosToDecimalString(0), '0.00');
    assert.equal(centimosToDecimalString(105), '1.05');
    assert.equal(centimosToDecimalString(-75), '-0.75');
  });

  it('parsea cadenas de Soles a céntimos enteros sin error de punto flotante', () => {
    assert.equal(parseSolesToCentimos('0'), 0);
    assert.equal(parseSolesToCentimos('2'), 200);
    assert.equal(parseSolesToCentimos('2.5'), 250);
    assert.equal(parseSolesToCentimos('2.50'), 250);
    assert.equal(parseSolesToCentimos('2,50'), 250);
    assert.equal(parseSolesToCentimos('S/ 19.99'), 1999);
    assert.equal(parseSolesToCentimos('0.10'), 10);
    assert.equal(parseSolesToCentimos('.50'), 50);
    assert.equal(parseSolesToCentimos('1.15'), 115);
    assert.equal(parseSolesToCentimos(19.99), 1999);
    assert.equal(parseSolesToCentimos(0.29), 29);
  });

  it('rechaza entradas inválidas, negativas o con más de 2 decimales', () => {
    assert.equal(parseSolesToCentimos(''), null);
    assert.equal(parseSolesToCentimos('   '), null);
    assert.equal(parseSolesToCentimos('.'), null);
    assert.equal(parseSolesToCentimos('-5.00'), null);
    assert.equal(parseSolesToCentimos('abc'), null);
    assert.equal(parseSolesToCentimos('1.234'), null);
    assert.equal(parseSolesToCentimos('1.2.3'), null);
    assert.equal(parseSolesToCentimos(-1), null);
    assert.equal(parseSolesToCentimos(Number.NaN), null);
  });

  it('calcula vuelto exacto y faltante correctamente', () => {
    assert.equal(calcularVueltoCentimos(750, 1000), 250);
    assert.equal(calcularVueltoCentimos(750, 750), 0);
    assert.equal(calcularVueltoCentimos(750, 500), -250);
  });

  it('suma céntimos con precisión entera y valida enteros', () => {
    assert.equal(sumarCentimos([10, 20, 250, 1999]), 2279);
    assert.equal(sumarCentimos([]), 0);
    assert.throws(() => assertCentimosEntero(2.5), /entero en céntimos/);
  });
});
