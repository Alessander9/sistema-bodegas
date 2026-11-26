import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { BarcodeScannerModal } from '../../components/BarcodeScannerModal';
import { BigButton } from '../../components/BigButton';
import { QuickProductModal } from '../../components/QuickProductModal';
import { QuickStockModal } from '../../components/QuickStockModal';
import { centimosToSoles } from '../../domain/money';
import type { Producto } from '../../domain/types';
import {
  buscarPorCodigoBarras,
  buscarProductos,
  contarProductosPorAcabarse,
} from '../../repositories/productos.repo';

export default function InventarioScreen() {
  const [query, setQuery] = useState('');
  const [soloPorAcabarse, setSoloPorAcabarse] = useState(false);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [totalPorAcabarse, setTotalPorAcabarse] = useState(0);

  const [nuevoVisible, setNuevoVisible] = useState(false);
  const [productoEditar, setProductoEditar] = useState<Producto | null>(null);
  const [barcodeNuevo, setBarcodeNuevo] = useState<string | null>(null);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [stockModalProd, setStockModalProd] = useState<Producto | null>(null);

  const cargar = useCallback(async () => {
    const [lista, countLow] = await Promise.all([
      buscarProductos({ query, soloPorAcabarse }),
      contarProductosPorAcabarse(),
    ]);
    setProductos(lista);
    setTotalPorAcabarse(countLow);
  }, [query, soloPorAcabarse]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  const handleScanInventario = async (codigo: string) => {
    const existente = await buscarPorCodigoBarras(codigo);
    setScannerVisible(false);
    if (existente) {
      setStockModalProd(existente);
    } else {
      setBarcodeNuevo(codigo);
      setNuevoVisible(true);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Productos</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por nombre o código..."
          placeholderTextColor="#64748B"
          style={styles.searchInput}
        />

        <View style={styles.filterRow}>
          <Pressable
            onPress={() => setSoloPorAcabarse(false)}
            style={[styles.filterBtn, !soloPorAcabarse && styles.filterActive]}
          >
            <Text
              style={[
                styles.filterText,
                !soloPorAcabarse && styles.filterTextActive,
              ]}
            >
              Todos
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSoloPorAcabarse(true)}
            style={[styles.filterBtn, soloPorAcabarse && styles.filterWarning]}
          >
            <Text
              style={[
                styles.filterText,
                soloPorAcabarse && styles.filterTextActive,
              ]}
            >
              Por acabarse ({totalPorAcabarse})
            </Text>
          </Pressable>
        </View>

        <View style={styles.actionsRow}>
          <BigButton
            title="+ Nuevo producto"
            compact
            onPress={() => {
              setBarcodeNuevo(null);
              setNuevoVisible(true);
            }}
            style={styles.flex1}
          />
          <BigButton
            title="Escanear ingreso"
            variant="dark"
            compact
            onPress={() => setScannerVisible(true)}
            style={styles.flex1}
          />
        </View>
      </View>

      <FlatList
        data={productos}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {soloPorAcabarse
                ? '¡Bien! No hay productos por acabarse.'
                : 'No hay productos registrados todavía.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const bajoStock = item.stock_actual <= item.stock_minimo;
          const sinStock = item.stock_actual <= 0;

          return (
            <Pressable
              onPress={() => {
                setBarcodeNuevo(null);
                setProductoEditar(item);
                setNuevoVisible(true);
              }}
              style={styles.card}
            >
              <View style={styles.cardMain}>
                <View style={styles.flex1}>
                  <Text style={styles.prodName}>{item.nombre}</Text>
                  <Text style={styles.prodMeta}>
                    Venta: {centimosToSoles(item.precio_venta_centimos)} ·
                    Compra: {centimosToSoles(item.precio_compra_centimos)}
                  </Text>
                  {item.codigo_barras ? (
                    <Text style={styles.prodCode}>{item.codigo_barras}</Text>
                  ) : null}
                </View>

                <View style={styles.rightCol}>
                  <View
                    style={[
                      styles.stockBadge,
                      sinStock
                        ? styles.stockBadgeDanger
                        : bajoStock
                          ? styles.stockBadgeWarn
                          : styles.stockBadgeOk,
                    ]}
                  >
                    <Text style={styles.stockBadgeText}>
                      Stock: {item.stock_actual}
                    </Text>
                  </View>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      setStockModalProd(item);
                    }}
                    style={styles.ingresarBtn}
                  >
                    <Text style={styles.ingresarBtnText}>+ Ingresar</Text>
                  </Pressable>
                </View>
              </View>
            </Pressable>
          );
        }}
      />

      <QuickProductModal
        visible={nuevoVisible}
        initialBarcode={barcodeNuevo}
        productoEditar={productoEditar}
        onClose={() => {
          setNuevoVisible(false);
          setProductoEditar(null);
        }}
        onCreated={() => {
          setNuevoVisible(false);
          setProductoEditar(null);
          void cargar();
        }}
      />

      <QuickStockModal
        visible={stockModalProd !== null}
        producto={stockModalProd}
        onClose={() => setStockModalProd(null)}
        onStockAdded={() => {
          setStockModalProd(null);
          void cargar();
        }}
      />

      <BarcodeScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onBarcodeScanned={handleScanInventario}
        doneButtonLabel="Cerrar escáner"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
  },
  searchInput: {
    minHeight: 48,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  filterActive: {
    backgroundColor: '#0F7A43',
    borderColor: '#0F7A43',
  },
  filterWarning: {
    backgroundColor: '#D97706',
    borderColor: '#D97706',
  },
  filterText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#334155',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  list: {
    padding: 12,
    paddingBottom: 24,
  },
  emptyBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 15,
    color: '#64748B',
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  prodName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  prodMeta: {
    fontSize: 13,
    color: '#475569',
    marginTop: 3,
    fontWeight: '600',
  },
  prodCode: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 8,
  },
  stockBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stockBadgeOk: {
    backgroundColor: '#DCFCE7',
  },
  stockBadgeWarn: {
    backgroundColor: '#FEF3C7',
  },
  stockBadgeDanger: {
    backgroundColor: '#FEE2E2',
  },
  stockBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  ingresarBtn: {
    backgroundColor: '#0F7A43',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 42,
    justifyContent: 'center',
  },
  ingresarBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
