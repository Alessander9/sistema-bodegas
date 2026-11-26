import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { BarcodeScannerModal } from '../../components/BarcodeScannerModal';
import { BigButton } from '../../components/BigButton';
import { PaymentSheet } from '../../components/PaymentSheet';
import { QuickProductModal } from '../../components/QuickProductModal';
import { QuickStockModal } from '../../components/QuickStockModal';
import { centimosToSoles, parseSolesToCentimos } from '../../domain/money';
import type { Producto, VentaConDetalle } from '../../domain/types';
import {
  buscarPorCodigoBarras,
  buscarProductos,
  listarAccesosRapidos,
  obtenerProductoPorId,
} from '../../repositories/productos.repo';
import {
  calcularTotalCarritoCentimos,
  calcularUnidadesCarrito,
  useCarritoStore,
} from '../../store/useCarritoStore';

export default function VenderScreen() {
  const items = useCarritoStore((s) => s.items);
  const agregarProducto = useCarritoStore((s) => s.agregarProducto);
  const incrementarCantidad = useCarritoStore((s) => s.incrementarCantidad);
  const decrementarCantidad = useCarritoStore((s) => s.decrementarCantidad);
  const eliminarItem = useCarritoStore((s) => s.eliminarItem);
  const agregarVentaRapida = useCarritoStore((s) => s.agregarVentaRapida);
  const sincronizarStockProducto = useCarritoStore(
    (s) => s.sincronizarStockProducto
  );
  const limpiarCarrito = useCarritoStore((s) => s.limpiarCarrito);

  const [busqueda, setBusqueda] = useState('');
  const [resultados, setResultados] = useState<Producto[]>([]);
  const [accesosRapidos, setAccesosRapidos] = useState<Producto[]>([]);

  // Modales
  const [scannerVisible, setScannerVisible] = useState(false);
  const [paymentVisible, setPaymentVisible] = useState(false);
  const [quickProductBarcode, setQuickProductBarcode] = useState<string | null>(
    null
  );
  const [quickProductVisible, setQuickProductVisible] = useState(false);
  const [quickStockProducto, setQuickStockProducto] = useState<Producto | null>(
    null
  );
  const [ventaRapidaVisible, setVentaRapidaVisible] = useState(false);
  const [rapidaMonto, setRapidaMonto] = useState('');
  const [rapidaNota, setRapidaNota] = useState('');
  const [rapidaError, setRapidaError] = useState<string | null>(null);

  // Banner de confirmación de última venta
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const totalCentimos = calcularTotalCarritoCentimos(items);
  const totalUnidades = calcularUnidadesCarrito(items);

  const cargarDatos = useCallback(async () => {
    const rapidos = await listarAccesosRapidos();
    setAccesosRapidos(rapidos);
    if (busqueda.trim().length > 0) {
      const found = await buscarProductos({ query: busqueda });
      setResultados(found);
    } else {
      setResultados([]);
    }
  }, [busqueda]);

  useFocusEffect(
    useCallback(() => {
      void cargarDatos();
    }, [cargarDatos])
  );

  const mostrarBannerTemporal = useCallback((msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => {
      setBannerMsg((actual) => (actual === msg ? null : actual));
    }, 3500);
  }, []);

  const handleBuscarTexto = async (text: string) => {
    setBusqueda(text);
    if (text.trim().length === 0) {
      setResultados([]);
      return;
    }
    const found = await buscarProductos({ query: text });
    setResultados(found);
  };

  /**
   * Agrega un producto al carrito validando stock obligatorio.
   * Si no hay stock suficiente, abre inmediatamente QuickStockModal sin perder el carrito.
   */
  const intentarAgregarProducto = useCallback(
    async (producto: Producto) => {
      const fresco = (await obtenerProductoPorId(producto.id)) ?? producto;
      const res = agregarProducto(fresco);
      if (!res.ok) {
        setQuickStockProducto(fresco);
        return false;
      }
      return true;
    },
    [agregarProducto]
  );

  const handleIncrementarEnCarrito = async (key: string, productoId: string) => {
    const fresco = await obtenerProductoPorId(productoId);
    if (fresco) {
      sincronizarStockProducto(fresco.id, fresco.stock_actual);
    }
    const res = incrementarCantidad(key);
    if (!res.ok && fresco) {
      setQuickStockProducto(fresco);
    }
  };

  const handleBarcodeScanned = useCallback(
    async (codigo: string) => {
      const producto = await buscarPorCodigoBarras(codigo);
      if (!producto) {
        setScannerVisible(false);
        setQuickProductBarcode(codigo);
        setQuickProductVisible(true);
        return;
      }

      const res = agregarProducto(producto);
      if (!res.ok) {
        setScannerVisible(false);
        setQuickStockProducto(producto);
        return;
      }

      return {
        tipo: 'ok' as const,
        mensaje: `${producto.nombre} · ${centimosToSoles(
          producto.precio_venta_centimos
        )} (+1)`,
      };
    },
    [agregarProducto]
  );

  const handleGuardarVentaRapida = () => {
    setRapidaError(null);
    const centimos = parseSolesToCentimos(rapidaMonto);
    if (centimos === null || centimos <= 0) {
      setRapidaError('Ingresa un monto mayor a S/ 0.00 (ej. 2.00).');
      return;
    }
    agregarVentaRapida(centimos, rapidaNota.trim() || 'Venta rápida');
    setRapidaMonto('');
    setRapidaNota('');
    setVentaRapidaVisible(false);
  };

  const handleVentaExitosa = (venta: VentaConDetalle) => {
    setPaymentVisible(false);
    limpiarCarrito();
    void cargarDatos();

    const vueltoTxt =
      venta.metodo_pago === 'EFECTIVO' &&
      venta.vuelto_centimos !== null &&
      venta.vuelto_centimos > 0
        ? ` · Vuelto: ${centimosToSoles(venta.vuelto_centimos)}`
        : '';

    mostrarBannerTemporal(
      `Venta #${venta.numero_ticket} cobrada (${venta.metodo_pago})${vueltoTxt}`
    );
  };

  return (
    <View style={styles.container}>
      {/* Banner de venta exitosa */}
      {bannerMsg ? (
        <View style={styles.successBanner}>
          <Text style={styles.successBannerText}>{bannerMsg}</Text>
        </View>
      ) : null}

      {/* Barra superior: Búsqueda + Escáner + Venta rápida */}
      <View style={styles.topPanel}>
        <View style={styles.searchRow}>
          <TextInput
            value={busqueda}
            onChangeText={(t) => {
              void handleBuscarTexto(t);
            }}
            placeholder="Buscar producto o código..."
            placeholderTextColor="#64748B"
            style={styles.searchInput}
          />
          {busqueda.length > 0 ? (
            <Pressable
              onPress={() => {
                setBusqueda('');
                setResultados([]);
              }}
              style={styles.clearBtn}
            >
              <Text style={styles.clearBtnText}>✕</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.quickActionsRow}>
          <BigButton
            title="Escanear"
            variant="dark"
            compact
            onPress={() => setScannerVisible(true)}
            style={styles.halfBtn}
          />
          <BigButton
            title="+ Venta rápida (S/)"
            variant="secondary"
            compact
            onPress={() => {
              setRapidaMonto('');
              setRapidaNota('');
              setRapidaError(null);
              setVentaRapidaVisible(true);
            }}
            style={styles.halfBtn}
          />
        </View>
      </View>

      {/* Resultados de búsqueda (si hay texto) */}
      {busqueda.trim().length > 0 ? (
        <View style={styles.searchResultsBox}>
          {resultados.length === 0 ? (
            <Text style={styles.emptySearchText}>
              No se encontró "{busqueda}".
            </Text>
          ) : (
            <FlatList
              data={resultados}
              keyExtractor={(p) => p.id}
              keyboardShouldPersistTaps="handled"
              style={styles.searchResultsList}
              renderItem={({ item: prod }) => (
                <Pressable
                  onPress={() => {
                    void intentarAgregarProducto(prod).then((ok) => {
                      if (ok) {
                        setBusqueda('');
                        setResultados([]);
                      }
                    });
                  }}
                  style={styles.searchResultRow}
                >
                  <View style={styles.flex1}>
                    <Text style={styles.resultName}>{prod.nombre}</Text>
                    <Text
                      style={[
                        styles.resultStock,
                        prod.stock_actual <= 0 && styles.stockZeroText,
                      ]}
                    >
                      {prod.stock_actual <= 0
                        ? 'Sin stock (toca para reponer)'
                        : `Stock: ${prod.stock_actual}`}
                    </Text>
                  </View>
                  <Text style={styles.resultPrice}>
                    {centimosToSoles(prod.precio_venta_centimos)}
                  </Text>
                </Pressable>
              )}
            />
          )}
        </View>
      ) : null}

      {/* Accesos rápidos */}
      {accesosRapidos.length > 0 && busqueda.trim().length === 0 ? (
        <View style={styles.quickAccessSection}>
          <Text style={styles.sectionTitle}>Accesos rápidos</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickAccessScroll}
          >
            {accesosRapidos.map((prod) => (
              <Pressable
                key={prod.id}
                onPress={() => {
                  void intentarAgregarProducto(prod);
                }}
                style={({ pressed }) => [
                  styles.quickChip,
                  prod.stock_actual <= 0 && styles.quickChipEmpty,
                  pressed && styles.quickChipPressed,
                ]}
              >
                <Text style={styles.quickChipName} numberOfLines={1}>
                  {prod.nombre}
                </Text>
                <Text style={styles.quickChipPrice}>
                  {centimosToSoles(prod.precio_venta_centimos)} · Stock:{' '}
                  {prod.stock_actual}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Carrito activo */}
      <View style={styles.cartHeader}>
        <Text style={styles.sectionTitle}>
          Carrito ({totalUnidades}{' '}
          {totalUnidades === 1 ? 'unidad' : 'unidades'})
        </Text>
        {items.length > 0 ? (
          <Pressable
            onPress={() => {
              Alert.alert('Vaciar carrito', '¿Quitar todos los productos?', [
                { text: 'No', style: 'cancel' },
                {
                  text: 'Sí, vaciar',
                  style: 'destructive',
                  onPress: limpiarCarrito,
                },
              ]);
            }}
          >
            <Text style={styles.clearCartText}>Vaciar</Text>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.cartList}
        ListEmptyComponent={
          <View style={styles.emptyCart}>
            <Text style={styles.emptyCartTitle}>Listo para vender</Text>
            <Text style={styles.emptyCartSub}>
              Escanea un código de barras, toca un acceso rápido o usa "+ Venta
              rápida (S/)".
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.cartCard}>
            <View style={styles.cartInfo}>
              <Text style={styles.cartName} numberOfLines={2}>
                {item.nombre}
              </Text>
              <Text style={styles.cartUnitPrice}>
                {item.tipo === 'VENTA_RAPIDA'
                  ? 'Monto libre'
                  : `${centimosToSoles(item.precio_unitario_centimos)} c/u`}
              </Text>
            </View>

            <View style={styles.cartControls}>
              {item.tipo === 'PRODUCTO' ? (
                <>
                  <Pressable
                    onPress={() => decrementarCantidad(item.key)}
                    style={styles.qtyBtn}
                  >
                    <Text style={styles.qtyBtnText}>−</Text>
                  </Pressable>
                  <Text style={styles.qtyValue}>{item.cantidad}</Text>
                  <Pressable
                    onPress={() => {
                      void handleIncrementarEnCarrito(
                        item.key,
                        item.producto_id
                      );
                    }}
                    style={[styles.qtyBtn, styles.qtyBtnPlus]}
                  >
                    <Text style={[styles.qtyBtnText, styles.qtyBtnPlusText]}>
                      +
                    </Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  onPress={() => eliminarItem(item.key)}
                  style={styles.deleteBtn}
                >
                  <Text style={styles.deleteBtnText}>Quitar</Text>
                </Pressable>
              )}
            </View>

            <Text style={styles.cartSubtotal}>
              {centimosToSoles(item.precio_unitario_centimos * item.cantidad)}
            </Text>
          </View>
        )}
      />

      {/* Botón gigante COBRAR */}
      <View style={styles.checkoutBar}>
        <BigButton
          title={
            items.length > 0
              ? `COBRAR ${centimosToSoles(totalCentimos)}`
              : 'COBRAR S/ 0.00'
          }
          disabled={items.length === 0}
          onPress={() => setPaymentVisible(true)}
        />
      </View>

      {/* Modales */}
      <BarcodeScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onBarcodeScanned={handleBarcodeScanned}
        doneButtonLabel={
          totalUnidades > 0
            ? `Ver carrito (${totalUnidades}) · ${centimosToSoles(totalCentimos)}`
            : 'Listo'
        }
      />

      <QuickProductModal
        visible={quickProductVisible}
        initialBarcode={quickProductBarcode}
        title="Código nuevo — Registrar producto"
        submitLabel="Guardar y agregar al carrito"
        onClose={() => setQuickProductVisible(false)}
        onCreated={(nuevoProducto) => {
          setQuickProductVisible(false);
          void cargarDatos();
          if (nuevoProducto.stock_actual > 0) {
            agregarProducto(nuevoProducto);
            mostrarBannerTemporal(`Agregado: ${nuevoProducto.nombre}`);
          } else {
            mostrarBannerTemporal(
              `Registrado "${nuevoProducto.nombre}" con stock 0`
            );
          }
        }}
      />

      <QuickStockModal
        visible={quickStockProducto !== null}
        producto={quickStockProducto}
        onClose={() => setQuickStockProducto(null)}
        onStockAdded={(actualizado) => {
          setQuickStockProducto(null);
          sincronizarStockProducto(actualizado.id, actualizado.stock_actual);
          agregarProducto(actualizado);
          void cargarDatos();
          mostrarBannerTemporal(
            `Stock actualizado (${actualizado.stock_actual}) y agregado al carrito`
          );
        }}
      />

      <PaymentSheet
        visible={paymentVisible}
        items={items}
        totalCentimos={totalCentimos}
        onClose={() => setPaymentVisible(false)}
        onSuccess={handleVentaExitosa}
        onStockInsufficient={(productoId) => {
          setPaymentVisible(false);
          void obtenerProductoPorId(productoId).then((prod) => {
            if (prod) {
              sincronizarStockProducto(prod.id, prod.stock_actual);
              setQuickStockProducto(prod);
            }
          });
        }}
      />

      {/* Modal Venta Rápida (Monto Libre) */}
      <Modal
        visible={ventaRapidaVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setVentaRapidaVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Venta rápida (monto libre)</Text>
            <Text style={styles.modalSub}>
              Para pan, sueltos o productos sin código de barras.
            </Text>

            <Text style={styles.fieldLabel}>Monto en Soles (S/) *</Text>
            <TextInput
              value={rapidaMonto}
              onChangeText={setRapidaMonto}
              placeholder="Ej. 2.00"
              placeholderTextColor="#94A3B8"
              keyboardType="decimal-pad"
              autoFocus
              style={styles.modalInputBig}
            />

            <Text style={styles.fieldLabel}>Detalle (opcional)</Text>
            <TextInput
              value={rapidaNota}
              onChangeText={setRapidaNota}
              placeholder="Ej. Pan, verduras, bolsa..."
              placeholderTextColor="#94A3B8"
              style={styles.modalInput}
            />

            {rapidaError ? (
              <Text style={styles.errorText}>{rapidaError}</Text>
            ) : null}

            <BigButton
              title="Agregar al carrito"
              onPress={handleGuardarVentaRapida}
              style={styles.mt12}
            />
            <BigButton
              title="Cancelar"
              variant="secondary"
              compact
              onPress={() => setVentaRapidaVisible(false)}
              style={styles.mt8}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  successBanner: {
    backgroundColor: '#0F7A43',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  successBannerText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
    textAlign: 'center',
  },
  topPanel: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchInput: {
    flex: 1,
    minHeight: 48,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  clearBtn: {
    marginLeft: 8,
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#334155',
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfBtn: {
    flex: 1,
  },
  searchResultsBox: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
    maxHeight: 220,
  },
  searchResultsList: {
    paddingHorizontal: 12,
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  flex1: {
    flex: 1,
    marginRight: 8,
  },
  resultName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  resultStock: {
    fontSize: 13,
    color: '#475569',
    marginTop: 2,
  },
  stockZeroText: {
    color: '#B45309',
    fontWeight: '700',
  },
  resultPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F7A43',
  },
  emptySearchText: {
    padding: 16,
    textAlign: 'center',
    color: '#64748B',
    fontSize: 15,
  },
  quickAccessSection: {
    paddingTop: 10,
    paddingBottom: 6,
  },
  quickAccessScroll: {
    paddingHorizontal: 12,
    gap: 8,
  },
  quickChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 135,
    maxWidth: 170,
  },
  quickChipEmpty: {
    borderColor: '#F59E0B',
    backgroundColor: '#FFFBEB',
  },
  quickChipPressed: {
    backgroundColor: '#ECFDF5',
    borderColor: '#0F7A43',
  },
  quickChipName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  quickChipPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F7A43',
    marginTop: 2,
  },
  cartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#334155',
    paddingHorizontal: 14,
    marginBottom: 6,
  },
  clearCartText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62828',
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  cartList: {
    paddingHorizontal: 12,
    paddingBottom: 16,
    flexGrow: 1,
  },
  emptyCart: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 44,
    paddingHorizontal: 24,
  },
  emptyCartTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#334155',
    marginBottom: 6,
  },
  emptyCartSub: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  cartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cartInfo: {
    flex: 1,
    marginRight: 8,
  },
  cartName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  cartUnitPrice: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  cartControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 10,
  },
  qtyBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnPlus: {
    backgroundColor: '#0F7A43',
    borderColor: '#0F7A43',
  },
  qtyBtnText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  qtyBtnPlusText: {
    color: '#FFFFFF',
  },
  qtyValue: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  deleteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
  },
  deleteBtnText: {
    color: '#B91C1C',
    fontWeight: '700',
    fontSize: 13,
  },
  cartSubtotal: {
    minWidth: 68,
    textAlign: 'right',
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  checkoutBar: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSub: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 4,
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  modalInputBig: {
    borderWidth: 2,
    borderColor: '#0F7A43',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 12,
    backgroundColor: '#F8FAFC',
  },
  modalInput: {
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
  },
  mt12: {
    marginTop: 14,
  },
  mt8: {
    marginTop: 8,
  },
});
