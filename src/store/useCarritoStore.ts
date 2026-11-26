import { create } from 'zustand';
import type { CarritoItem, Centimos, Producto } from '../domain/types';

function generarKeyRapida(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `rapida:${ts}_${rand}`;
}

export type ResultadoStockCarrito =
  | { ok: true }
  | {
      ok: false;
      motivo: 'SIN_STOCK' | 'STOCK_INSUFICIENTE';
      productoId: string;
      stockActual: number;
      cantidadEnCarrito: number;
    };

interface CarritoState {
  items: CarritoItem[];
  agregarProducto: (producto: Producto) => ResultadoStockCarrito;
  incrementarCantidad: (key: string) => ResultadoStockCarrito;
  decrementarCantidad: (key: string) => void;
  eliminarItem: (key: string) => void;
  agregarVentaRapida: (montoCentimos: Centimos, descripcion?: string) => void;
  sincronizarStockProducto: (productoId: string, nuevoStock: number) => void;
  limpiarCarrito: () => void;
}

export const useCarritoStore = create<CarritoState>((set, get) => ({
  items: [],

  agregarProducto: (producto) => {
    const items = get().items;
    const existente = items.find(
      (item) => item.tipo === 'PRODUCTO' && item.producto_id === producto.id
    );
    const cantidadActual = existente ? existente.cantidad : 0;

    if (producto.stock_actual <= 0) {
      return {
        ok: false,
        motivo: 'SIN_STOCK',
        productoId: producto.id,
        stockActual: producto.stock_actual,
        cantidadEnCarrito: cantidadActual,
      };
    }

    if (cantidadActual + 1 > producto.stock_actual) {
      return {
        ok: false,
        motivo: 'STOCK_INSUFICIENTE',
        productoId: producto.id,
        stockActual: producto.stock_actual,
        cantidadEnCarrito: cantidadActual,
      };
    }

    if (existente && existente.tipo === 'PRODUCTO') {
      set({
        items: items.map((item) =>
          item.key === existente.key && item.tipo === 'PRODUCTO'
            ? {
                ...item,
                cantidad: item.cantidad + 1,
                stock_disponible: producto.stock_actual,
                precio_unitario_centimos: producto.precio_venta_centimos,
                costo_unitario_centimos: producto.precio_compra_centimos,
                nombre: producto.nombre,
              }
            : item
        ),
      });
    } else {
      set({
        items: [
          ...items,
          {
            tipo: 'PRODUCTO',
            key: `prod:${producto.id}`,
            producto_id: producto.id,
            nombre: producto.nombre,
            codigo_barras: producto.codigo_barras,
            cantidad: 1,
            stock_disponible: producto.stock_actual,
            precio_unitario_centimos: producto.precio_venta_centimos,
            costo_unitario_centimos: producto.precio_compra_centimos,
          },
        ],
      });
    }

    return { ok: true };
  },

  incrementarCantidad: (key) => {
    const items = get().items;
    const target = items.find((item) => item.key === key);
    if (!target || target.tipo !== 'PRODUCTO') {
      return { ok: true };
    }

    if (target.cantidad + 1 > target.stock_disponible) {
      return {
        ok: false,
        motivo: target.stock_disponible <= 0 ? 'SIN_STOCK' : 'STOCK_INSUFICIENTE',
        productoId: target.producto_id,
        stockActual: target.stock_disponible,
        cantidadEnCarrito: target.cantidad,
      };
    }

    set({
      items: items.map((item) =>
        item.key === key && item.tipo === 'PRODUCTO'
          ? { ...item, cantidad: item.cantidad + 1 }
          : item
      ),
    });

    return { ok: true };
  },

  decrementarCantidad: (key) => {
    const items = get().items;
    const target = items.find((item) => item.key === key);
    if (!target) return;

    if (target.cantidad <= 1) {
      set({ items: items.filter((item) => item.key !== key) });
      return;
    }

    set({
      items: items.map((item) =>
        item.key === key && item.tipo === 'PRODUCTO'
          ? { ...item, cantidad: item.cantidad - 1 }
          : item
      ),
    });
  },

  eliminarItem: (key) => {
    set((state) => ({
      items: state.items.filter((item) => item.key !== key),
    }));
  },

  agregarVentaRapida: (montoCentimos, descripcion) => {
    if (
      !Number.isFinite(montoCentimos) ||
      !Number.isInteger(montoCentimos) ||
      montoCentimos <= 0
    ) {
      throw new Error('El monto de venta rápida debe ser mayor a S/ 0.00.');
    }

    const nombre = descripcion?.trim() || 'Venta rápida';

    set((state) => ({
      items: [
        ...state.items,
        {
          tipo: 'VENTA_RAPIDA',
          key: generarKeyRapida(),
          producto_id: null,
          nombre,
          cantidad: 1,
          precio_unitario_centimos: montoCentimos,
          costo_unitario_centimos: 0,
        },
      ],
    }));
  },

  sincronizarStockProducto: (productoId, nuevoStock) => {
    set((state) => ({
      items: state.items.map((item) =>
        item.tipo === 'PRODUCTO' && item.producto_id === productoId
          ? { ...item, stock_disponible: nuevoStock }
          : item
      ),
    }));
  },

  limpiarCarrito: () => {
    set({ items: [] });
  },
}));

export function calcularTotalCarritoCentimos(items: readonly CarritoItem[]): Centimos {
  let total = 0;
  for (const item of items) {
    total += item.precio_unitario_centimos * item.cantidad;
  }
  return total;
}

export function calcularUnidadesCarrito(items: readonly CarritoItem[]): number {
  let total = 0;
  for (const item of items) {
    total += item.cantidad;
  }
  return total;
}
