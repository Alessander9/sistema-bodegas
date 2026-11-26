import { getDatabase } from './client';
import { crearCliente } from '../repositories/fiados.repo';
import { crearProducto } from '../repositories/productos.repo';

/**
 * Inserta productos y clientes típicos de una bodega peruana únicamente si
 * el catálogo local está vacío. Útil para pruebas rápidas en desarrollo.
 */
export async function seedDatosPruebaSiVacio(): Promise<boolean> {
  const db = await getDatabase();
  const countRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM productos;'
  );

  if ((countRow?.total ?? 0) > 0) {
    return false;
  }

  const productosIniciales = [
    {
      codigo_barras: '7750182001311',
      nombre: 'Inca Kola 500ml',
      precio_compra_centimos: 220,
      precio_venta_centimos: 300,
      stock_inicial: 24,
      stock_minimo: 6,
      es_acceso_rapido: true,
    },
    {
      codigo_barras: '7751271011693',
      nombre: 'Leche Gloria Azul 400g',
      precio_compra_centimos: 380,
      precio_venta_centimos: 450,
      stock_inicial: 18,
      stock_minimo: 5,
      es_acceso_rapido: true,
    },
    {
      codigo_barras: '7750885004619',
      nombre: 'Arroz Costeño 1kg',
      precio_compra_centimos: 410,
      precio_venta_centimos: 500,
      stock_inicial: 12,
      stock_minimo: 4,
      es_acceso_rapido: false,
    },
    {
      codigo_barras: '7750243046718',
      nombre: 'Aceite Primor 1L',
      precio_compra_centimos: 820,
      precio_venta_centimos: 950,
      stock_inicial: 2,
      stock_minimo: 3,
      es_acceso_rapido: false,
    },
    {
      codigo_barras: null,
      nombre: 'Pan Francés (x unidad)',
      precio_compra_centimos: 20,
      precio_venta_centimos: 30,
      stock_inicial: 60,
      stock_minimo: 15,
      es_acceso_rapido: true,
    },
    {
      codigo_barras: null,
      nombre: 'Huevo Pardo (x unidad)',
      precio_compra_centimos: 50,
      precio_venta_centimos: 70,
      stock_inicial: 30,
      stock_minimo: 10,
      es_acceso_rapido: true,
    },
    {
      codigo_barras: '7750670000123',
      nombre: 'Galleta Soda Field',
      precio_compra_centimos: 70,
      precio_venta_centimos: 100,
      stock_inicial: 0,
      stock_minimo: 5,
      es_acceso_rapido: false,
    },
  ];

  for (const prod of productosIniciales) {
    await crearProducto(prod);
  }

  await crearCliente({ nombre: 'Sra. Rosa Quispe', telefono: '987654321' });
  await crearCliente({ nombre: 'Don Carlos Mendoza', telefono: '912345678' });

  return true;
}
