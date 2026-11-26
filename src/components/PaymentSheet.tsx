import React, { useEffect, useState } from 'react';
import {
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
import * as Haptics from 'expo-haptics';
import {
  calcularVueltoCentimos,
  centimosToDecimalString,
  centimosToSoles,
  parseSolesToCentimos,
} from '../domain/money';
import type {
  CarritoItem,
  Centimos,
  Cliente,
  MetodoPago,
  VentaConDetalle,
} from '../domain/types';
import { crearCliente, listarClientes } from '../repositories/fiados.repo';
import {
  procesarVenta,
  StockInsuficienteError,
} from '../repositories/ventas.repo';
import { BigButton } from './BigButton';

export interface PaymentSheetProps {
  visible: boolean;
  items: CarritoItem[];
  totalCentimos: Centimos;
  onClose: () => void;
  onSuccess: (venta: VentaConDetalle) => void;
  onStockInsufficient?: (productoId: string) => void;
}

const BILLETES_CENTIMOS: Centimos[] = [1000, 2000, 5000, 10000];

export function PaymentSheet({
  visible,
  items,
  totalCentimos,
  onClose,
  onSuccess,
  onStockInsufficient,
}: PaymentSheetProps) {
  const [metodo, setMetodo] = useState<MetodoPago | null>(null);
  const [recibidoStr, setRecibidoStr] = useState('');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [clienteSeleccionado, setClienteSeleccionado] = useState<Cliente | null>(
    null
  );
  const [creandoCliente, setCreandoCliente] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoTelefono, setNuevoTelefono] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setMetodo(null);
      setRecibidoStr(centimosToDecimalString(totalCentimos));
      setBusquedaCliente('');
      setClienteSeleccionado(null);
      setCreandoCliente(false);
      setNuevoNombre('');
      setNuevoTelefono('');
      setError(null);
      setSaving(false);
    }
  }, [visible, totalCentimos]);

  useEffect(() => {
    if (!visible || metodo !== 'FIADO') return;
    let mounted = true;
    void listarClientes({ query: busquedaCliente }).then((lista) => {
      if (mounted) setClientes(lista);
    });
    return () => {
      mounted = false;
    };
  }, [visible, metodo, busquedaCliente]);

  const recibidoCentimos = parseSolesToCentimos(recibidoStr);
  const vueltoCentimos =
    recibidoCentimos !== null
      ? calcularVueltoCentimos(totalCentimos, recibidoCentimos)
      : null;

  const confirmarVenta = async (
    metodoConfirmado: MetodoPago,
    montoRecibido?: Centimos | null,
    clienteId?: string | null
  ) => {
    setError(null);
    setSaving(true);
    try {
      const venta = await procesarVenta({
        items,
        metodo_pago: metodoConfirmado,
        monto_recibido_centimos: montoRecibido ?? null,
        cliente_id: clienteId ?? null,
      });
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // Ignorar si no hay háptica
      }
      onSuccess(venta);
    } catch (e) {
      if (e instanceof StockInsuficienteError && onStockInsufficient) {
        onStockInsufficient(e.productoId);
        return;
      }
      setError(e instanceof Error ? e.message : 'No se pudo completar el cobro.');
    } finally {
      setSaving(false);
    }
  };

  const handleCrearClienteRapido = async () => {
    setError(null);
    if (nuevoNombre.trim().length === 0) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    setSaving(true);
    try {
      const creado = await crearCliente({
        nombre: nuevoNombre.trim(),
        telefono: nuevoTelefono.trim() || null,
      });
      setClienteSeleccionado(creado);
      setCreandoCliente(false);
      setNuevoNombre('');
      setNuevoTelefono('');
      const lista = await listarClientes();
      setClientes(lista);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el cliente.');
    } finally {
      setSaving(false);
    }
  };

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
            <View>
              <Text style={styles.headerSub}>TOTAL A COBRAR</Text>
              <Text style={styles.headerTotal}>
                {centimosToSoles(totalCentimos)}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>Cerrar</Text>
            </Pressable>
          </View>

          {metodo === null ? (
            <View style={styles.methodsGrid}>
              <BigButton
                title="EFECTIVO"
                subtitle="Con calculadora de vuelto"
                variant="primary"
                onPress={() => {
                  setError(null);
                  setRecibidoStr(centimosToDecimalString(totalCentimos));
                  setMetodo('EFECTIVO');
                }}
              />
              <BigButton
                title="YAPE"
                subtitle="Cobro directo"
                variant="yape"
                onPress={() => {
                  setError(null);
                  setMetodo('YAPE');
                }}
              />
              <BigButton
                title="PLIN"
                subtitle="Cobro directo"
                variant="plin"
                onPress={() => {
                  setError(null);
                  setMetodo('PLIN');
                }}
              />
              <BigButton
                title="FIADO"
                subtitle="Anotar en cuenta de cliente"
                variant="warning"
                onPress={() => {
                  setError(null);
                  setMetodo('FIADO');
                }}
              />
            </View>
          ) : null}

          {metodo === 'EFECTIVO' ? (
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.sectionLabel}>¿Con cuánto paga?</Text>

              <View style={styles.quickBillsRow}>
                <Pressable
                  onPress={() =>
                    setRecibidoStr(centimosToDecimalString(totalCentimos))
                  }
                  style={styles.billBtn}
                >
                  <Text style={styles.billBtnText}>Exacto</Text>
                </Pressable>
                {BILLETES_CENTIMOS.map((billete) => (
                  <Pressable
                    key={billete}
                    onPress={() =>
                      setRecibidoStr(centimosToDecimalString(billete))
                    }
                    style={styles.billBtn}
                  >
                    <Text style={styles.billBtnText}>S/ {billete / 100}</Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={recibidoStr}
                onChangeText={setRecibidoStr}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#94A3B8"
                style={styles.amountInput}
              />

              <View
                style={[
                  styles.vueltoBox,
                  vueltoCentimos !== null && vueltoCentimos < 0
                    ? styles.vueltoFalta
                    : styles.vueltoOk,
                ]}
              >
                <Text style={styles.vueltoLabel}>
                  {vueltoCentimos !== null && vueltoCentimos < 0
                    ? 'FALTA'
                    : 'VUELTO'}
                </Text>
                <Text style={styles.vueltoValue}>
                  {vueltoCentimos === null
                    ? '—'
                    : centimosToSoles(Math.abs(vueltoCentimos))}
                </Text>
              </View>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <BigButton
                title="CONFIRMAR COBRO"
                loading={saving}
                disabled={recibidoCentimos === null || recibidoCentimos < totalCentimos}
                onPress={() => {
                  void confirmarVenta('EFECTIVO', recibidoCentimos);
                }}
                style={styles.actionBtn}
              />
              <BigButton
                title="Cambiar método de pago"
                variant="secondary"
                compact
                onPress={() => setMetodo(null)}
              />
            </ScrollView>
          ) : null}

          {metodo === 'YAPE' || metodo === 'PLIN' ? (
            <View>
              <View style={styles.digitalBox}>
                <Text style={styles.digitalTitle}>
                  Verifica que llegó el {metodo}
                </Text>
                <Text style={styles.digitalAmount}>
                  {centimosToSoles(totalCentimos)}
                </Text>
              </View>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <BigButton
                title={`CONFIRMAR ${metodo}`}
                variant={metodo === 'YAPE' ? 'yape' : 'plin'}
                loading={saving}
                onPress={() => {
                  void confirmarVenta(metodo, totalCentimos);
                }}
                style={styles.actionBtn}
              />
              <BigButton
                title="Cambiar método de pago"
                variant="secondary"
                compact
                onPress={() => setMetodo(null)}
              />
            </View>
          ) : null}

          {metodo === 'FIADO' ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={styles.fiadoScroll}
            >
              {!creandoCliente ? (
                <>
                  <View style={styles.fiadoTopRow}>
                    <TextInput
                      value={busquedaCliente}
                      onChangeText={setBusquedaCliente}
                      placeholder="Buscar cliente..."
                      placeholderTextColor="#94A3B8"
                      style={[styles.input, styles.searchInput]}
                    />
                    <BigButton
                      title="+ Nuevo"
                      compact
                      variant="dark"
                      onPress={() => {
                        setError(null);
                        setCreandoCliente(true);
                      }}
                    />
                  </View>

                  {clientes.length === 0 ? (
                    <Text style={styles.emptyText}>
                      No hay clientes. Toca "+ Nuevo" para crear uno rápido.
                    </Text>
                  ) : (
                    clientes.map((cli) => {
                      const selected = clienteSeleccionado?.id === cli.id;
                      return (
                        <Pressable
                          key={cli.id}
                          onPress={() => setClienteSeleccionado(cli)}
                          style={[
                            styles.clientRow,
                            selected && styles.clientRowSelected,
                          ]}
                        >
                          <View style={styles.clientInfo}>
                            <Text style={styles.clientName}>{cli.nombre}</Text>
                            {cli.telefono ? (
                              <Text style={styles.clientPhone}>
                                {cli.telefono}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={styles.clientDebt}>
                            Debe: {centimosToSoles(cli.saldo_deuda_centimos)}
                          </Text>
                        </Pressable>
                      );
                    })
                  )}

                  {error ? <Text style={styles.errorText}>{error}</Text> : null}

                  <BigButton
                    title={
                      clienteSeleccionado
                        ? `FIAR A ${clienteSeleccionado.nombre.toUpperCase()}`
                        : 'Selecciona un cliente'
                    }
                    variant="warning"
                    disabled={!clienteSeleccionado}
                    loading={saving}
                    onPress={() => {
                      if (!clienteSeleccionado) return;
                      void confirmarVenta('FIADO', null, clienteSeleccionado.id);
                    }}
                    style={styles.actionBtn}
                  />
                  <BigButton
                    title="Cambiar método de pago"
                    variant="secondary"
                    compact
                    onPress={() => setMetodo(null)}
                  />
                </>
              ) : (
                <View>
                  <Text style={styles.sectionLabel}>Nuevo cliente fiado</Text>
                  <TextInput
                    value={nuevoNombre}
                    onChangeText={setNuevoNombre}
                    placeholder="Nombre completo *"
                    placeholderTextColor="#94A3B8"
                    autoFocus
                    style={[styles.input, styles.mb10]}
                  />
                  <TextInput
                    value={nuevoTelefono}
                    onChangeText={setNuevoTelefono}
                    placeholder="Celular WhatsApp (opcional)"
                    placeholderTextColor="#94A3B8"
                    keyboardType="phone-pad"
                    style={[styles.input, styles.mb10]}
                  />
                  {error ? <Text style={styles.errorText}>{error}</Text> : null}
                  <BigButton
                    title="Guardar cliente"
                    loading={saving}
                    onPress={handleCrearClienteRapido}
                    style={styles.actionBtn}
                  />
                  <BigButton
                    title="Volver a la lista"
                    variant="secondary"
                    compact
                    onPress={() => setCreandoCliente(false)}
                  />
                </View>
              )}
            </ScrollView>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 14,
    marginBottom: 16,
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  headerTotal: {
    fontSize: 30,
    fontWeight: '900',
    color: '#0F172A',
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  closeText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#475569',
  },
  methodsGrid: {
    gap: 12,
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  quickBillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  billBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  billBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  amountInput: {
    borderWidth: 2,
    borderColor: '#0F7A43',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 14,
    backgroundColor: '#F8FAFC',
  },
  vueltoBox: {
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    marginBottom: 16,
  },
  vueltoOk: {
    backgroundColor: '#DCFCE7',
  },
  vueltoFalta: {
    backgroundColor: '#FEE2E2',
  },
  vueltoLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: '#334155',
    letterSpacing: 0.8,
  },
  vueltoValue: {
    fontSize: 34,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 2,
  },
  digitalBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  digitalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
  },
  digitalAmount: {
    fontSize: 34,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 6,
  },
  fiadoScroll: {
    maxHeight: 430,
  },
  fiadoTopRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
    alignItems: 'center',
  },
  input: {
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
    minHeight: 48,
  },
  searchInput: {
    flex: 1,
  },
  mb10: {
    marginBottom: 10,
  },
  emptyText: {
    textAlign: 'center',
    color: '#64748B',
    fontSize: 15,
    paddingVertical: 20,
  },
  clientRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 8,
    backgroundColor: '#FFFFFF',
  },
  clientRowSelected: {
    borderColor: '#D97706',
    backgroundColor: '#FFFBEB',
  },
  clientInfo: {
    flex: 1,
    marginRight: 8,
  },
  clientName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  clientPhone: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  clientDebt: {
    fontSize: 14,
    fontWeight: '800',
    color: '#B45309',
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
  actionBtn: {
    marginBottom: 10,
  },
});
