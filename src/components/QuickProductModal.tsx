import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  centimosToDecimalString,
  parseSolesToCentimos,
} from '../domain/money';
import type { Producto } from '../domain/types';
import {
  actualizarProducto,
  ajustarStock,
  crearProducto,
} from '../repositories/productos.repo';
import { BigButton } from './BigButton';

export interface QuickProductModalProps {
  visible: boolean;
  initialBarcode?: string | null;
  productoEditar?: Producto | null;
  title?: string;
  submitLabel?: string;
  onClose: () => void;
  onCreated: (producto: Producto) => void;
}

export function QuickProductModal({
  visible,
  initialBarcode,
  productoEditar = null,
  title,
  submitLabel,
  onClose,
  onCreated,
}: QuickProductModalProps) {
  const esEdicion = productoEditar !== null;

  const [codigoBarras, setCodigoBarras] = useState('');
  const [nombre, setNombre] = useState('');
  const [precioCompra, setPrecioCompra] = useState('');
  const [precioVenta, setPrecioVenta] = useState('');
  const [stockInicial, setStockInicial] = useState('1');
  const [stockMinimo, setStockMinimo] = useState('3');
  const [esAccesoRapido, setEsAccesoRapido] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (productoEditar) {
      setCodigoBarras(productoEditar.codigo_barras ?? '');
      setNombre(productoEditar.nombre);
      setPrecioCompra(
        centimosToDecimalString(productoEditar.precio_compra_centimos)
      );
      setPrecioVenta(
        centimosToDecimalString(productoEditar.precio_venta_centimos)
      );
      setStockInicial(String(productoEditar.stock_actual));
      setStockMinimo(String(productoEditar.stock_minimo));
      setEsAccesoRapido(productoEditar.es_acceso_rapido === 1);
    } else {
      setCodigoBarras(initialBarcode ?? '');
      setNombre('');
      setPrecioCompra('');
      setPrecioVenta('');
      setStockInicial('1');
      setStockMinimo('3');
      setEsAccesoRapido(false);
    }
    setError(null);
    setSaving(false);
  }, [visible, initialBarcode, productoEditar]);

  const handleGuardar = async () => {
    setError(null);

    if (nombre.trim().length === 0) {
      setError('Escribe el nombre del producto.');
      return;
    }

    const compraCentimos = parseSolesToCentimos(precioCompra);
    if (compraCentimos === null) {
      setError('Ingresa un precio de compra válido (ej. 2.20).');
      return;
    }

    const ventaCentimos = parseSolesToCentimos(precioVenta);
    if (ventaCentimos === null || ventaCentimos <= 0) {
      setError('Ingresa un precio de venta mayor a S/ 0.00.');
      return;
    }

    const stockInt = Number.parseInt(stockInicial.trim(), 10);
    if (!Number.isInteger(stockInt) || stockInt < 0) {
      setError('El stock debe ser un número entero (0 o más).');
      return;
    }

    const minimoInt = Number.parseInt(stockMinimo.trim() || '3', 10);
    if (!Number.isInteger(minimoInt) || minimoInt < 0) {
      setError('El stock mínimo debe ser un número entero.');
      return;
    }

    setSaving(true);
    try {
      if (productoEditar) {
        let actualizado = await actualizarProducto(productoEditar.id, {
          codigo_barras: codigoBarras.trim() || null,
          nombre: nombre.trim(),
          precio_compra_centimos: compraCentimos,
          precio_venta_centimos: ventaCentimos,
          stock_minimo: minimoInt,
          es_acceso_rapido: esAccesoRapido,
        });
        if (stockInt !== productoEditar.stock_actual) {
          actualizado = await ajustarStock(
            productoEditar.id,
            stockInt,
            'Ajuste desde edición de producto'
          );
        }
        onCreated(actualizado);
      } else {
        const producto = await crearProducto({
          codigo_barras: codigoBarras.trim() || null,
          nombre: nombre.trim(),
          precio_compra_centimos: compraCentimos,
          precio_venta_centimos: ventaCentimos,
          stock_inicial: stockInt,
          stock_minimo: minimoInt,
          es_acceso_rapido: esAccesoRapido,
        });
        onCreated(producto);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo guardar el producto.'
      );
    } finally {
      setSaving(false);
    }
  };

  const resolvedTitle =
    title ?? (esEdicion ? 'Editar producto' : 'Producto nuevo');
  const resolvedSubmit =
    submitLabel ?? (esEdicion ? 'Guardar cambios' : 'Guardar y agregar');

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{resolvedTitle}</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>Cerrar</Text>
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {initialBarcode && !esEdicion ? (
              <View style={styles.barcodeBadge}>
                <Text style={styles.barcodeBadgeLabel}>Código escaneado:</Text>
                <Text style={styles.barcodeBadgeValue}>{initialBarcode}</Text>
              </View>
            ) : (
              <View style={styles.field}>
                <Text style={styles.label}>Código de barras (opcional)</Text>
                <TextInput
                  value={codigoBarras}
                  onChangeText={setCodigoBarras}
                  placeholder="Ej. 7750182001311"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            )}

            <View style={styles.field}>
              <Text style={styles.label}>Nombre del producto *</Text>
              <TextInput
                value={nombre}
                onChangeText={setNombre}
                placeholder="Ej. Inca Kola 500ml"
                placeholderTextColor="#94A3B8"
                autoFocus={!esEdicion}
                style={styles.input}
              />
            </View>

            <View style={styles.row}>
              <View style={[styles.field, styles.half]}>
                <Text style={styles.label}>Precio compra (S/) *</Text>
                <TextInput
                  value={precioCompra}
                  onChangeText={setPrecioCompra}
                  placeholder="2.20"
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
              </View>

              <View style={[styles.field, styles.half]}>
                <Text style={styles.label}>Precio venta (S/) *</Text>
                <TextInput
                  value={precioVenta}
                  onChangeText={setPrecioVenta}
                  placeholder="3.00"
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.row}>
              <View style={[styles.field, styles.half]}>
                <Text style={styles.label}>
                  {esEdicion ? 'Stock actual *' : 'Stock inicial *'}
                </Text>
                <TextInput
                  value={stockInicial}
                  onChangeText={setStockInicial}
                  placeholder="10"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>

              <View style={[styles.field, styles.half]}>
                <Text style={styles.label}>Avisar si queda ≤</Text>
                <TextInput
                  value={stockMinimo}
                  onChangeText={setStockMinimo}
                  placeholder="3"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.switchLabel}>Botón de acceso rápido</Text>
                <Text style={styles.switchHint}>
                  Aparece directo en la pantalla Vender
                </Text>
              </View>
              <Switch
                value={esAccesoRapido}
                onValueChange={setEsAccesoRapido}
                trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
                thumbColor={esAccesoRapido ? '#0F7A43' : '#F8FAFC'}
              />
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <BigButton
              title={resolvedSubmit}
              onPress={handleGuardar}
              loading={saving}
              style={styles.submitBtn}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  barcodeBadge: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  barcodeBadgeLabel: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '600',
  },
  barcodeBadgeValue: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '800',
  },
  field: {
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  half: {
    flex: 1,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
    minHeight: 50,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 12,
  },
  switchTextWrap: {
    flex: 1,
    marginRight: 12,
  },
  switchLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  switchHint: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    fontWeight: '700',
  },
  submitBtn: {
    marginTop: 4,
    marginBottom: 8,
  },
});
