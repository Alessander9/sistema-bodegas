import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { Producto } from '../domain/types';
import { ingresarStock } from '../repositories/productos.repo';
import { BigButton } from './BigButton';

export interface QuickStockModalProps {
  visible: boolean;
  producto: Producto | null;
  onClose: () => void;
  onStockAdded: (productoActualizado: Producto) => void;
}

const RAPIDOS = [1, 6, 12, 24];

export function QuickStockModal({
  visible,
  producto,
  onClose,
  onStockAdded,
}: QuickStockModalProps) {
  const [cantidadStr, setCantidadStr] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setCantidadStr('');
      setSaving(false);
      setError(null);
    }
  }, [visible, producto?.id]);

  if (!producto) return null;

  const guardarCantidad = async (cantidad: number) => {
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      setError('Ingresa una cantidad entera mayor a 0.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const actualizado = await ingresarStock(
        producto.id,
        cantidad,
        'Reposición rápida al vender'
      );
      onStockAdded(actualizado);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo sumar el stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.card}>
          <Text style={styles.badge}>SIN STOCK SUFICIENTE</Text>
          <Text style={styles.title}>{producto.nombre}</Text>
          <Text style={styles.subtitle}>
            Stock actual: {producto.stock_actual}. ¿Cuántas unidades llegaron?
          </Text>

          <View style={styles.quickGrid}>
            {RAPIDOS.map((qty) => (
              <Pressable
                key={qty}
                disabled={saving}
                onPress={() => {
                  void guardarCantidad(qty);
                }}
                style={({ pressed }) => [
                  styles.quickBtn,
                  pressed && styles.quickBtnPressed,
                ]}
              >
                <Text style={styles.quickBtnText}>+{qty}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>O ingresa otra cantidad:</Text>
          <View style={styles.customRow}>
            <TextInput
              value={cantidadStr}
              onChangeText={setCantidadStr}
              placeholder="Ej. 10"
              placeholderTextColor="#94A3B8"
              keyboardType="number-pad"
              style={styles.input}
            />
            <BigButton
              title="Sumar"
              compact
              loading={saving}
              onPress={() => {
                const parsed = Number.parseInt(cantidadStr.trim(), 10);
                void guardarCantidad(parsed);
              }}
              style={styles.sumarBtn}
            />
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <BigButton
            title="Cancelar"
            variant="secondary"
            compact
            onPress={onClose}
            style={styles.cancelBtn}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    color: '#B45309',
    fontSize: 12,
    fontWeight: '800',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginBottom: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 15,
    color: '#475569',
    marginBottom: 16,
  },
  quickGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  quickBtn: {
    flex: 1,
    minHeight: 54,
    borderRadius: 12,
    backgroundColor: '#0F7A43',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBtnPressed: {
    backgroundColor: '#0B5E33',
  },
  quickBtnText: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  customRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 18,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  sumarBtn: {
    minWidth: 105,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 10,
  },
  cancelBtn: {
    marginTop: 14,
  },
});
