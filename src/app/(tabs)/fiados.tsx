import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { BigButton } from '../../components/BigButton';
import {
  centimosToDecimalString,
  centimosToSoles,
  parseSolesToCentimos,
} from '../../domain/money';
import type { Centimos, Cliente } from '../../domain/types';
import { obtenerConfiguracionBodega } from '../../repositories/configuracion.repo';
import {
  crearCliente,
  listarClientes,
  obtenerTotalPorCobrar,
  registrarAbono,
} from '../../repositories/fiados.repo';

export default function FiadosScreen() {
  const router = useRouter();

  const [query, setQuery] = useState('');
  const [soloConDeuda, setSoloConDeuda] = useState(true);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [totalPorCobrar, setTotalPorCobrar] = useState<Centimos>(0);

  // Modal nuevo cliente
  const [nuevoVisible, setNuevoVisible] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoTelefono, setNuevoTelefono] = useState('');
  const [nuevoError, setNuevoError] = useState<string | null>(null);

  // Modal abono rápido
  const [abonoCliente, setAbonoCliente] = useState<Cliente | null>(null);
  const [abonoMonto, setAbonoMonto] = useState('');
  const [abonoNota, setAbonoNota] = useState('');
  const [abonoError, setAbonoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    const [lista, total] = await Promise.all([
      listarClientes({ query, soloConDeuda }),
      obtenerTotalPorCobrar(),
    ]);
    setClientes(lista);
    setTotalPorCobrar(total);
  }, [query, soloConDeuda]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  const handleCrearCliente = async () => {
    setNuevoError(null);
    if (nuevoNombre.trim().length === 0) {
      setNuevoError('Escribe el nombre del cliente.');
      return;
    }
    setSaving(true);
    try {
      await crearCliente({
        nombre: nuevoNombre.trim(),
        telefono: nuevoTelefono.trim() || null,
      });
      setNuevoNombre('');
      setNuevoTelefono('');
      setNuevoVisible(false);
      await cargar();
    } catch (e) {
      setNuevoError(
        e instanceof Error ? e.message : 'No se pudo guardar el cliente.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmarAbono = async () => {
    if (!abonoCliente) return;
    setAbonoError(null);

    const centimos = parseSolesToCentimos(abonoMonto);
    if (centimos === null || centimos <= 0) {
      setAbonoError('Ingresa un monto válido mayor a S/ 0.00.');
      return;
    }

    setSaving(true);
    try {
      await registrarAbono({
        cliente_id: abonoCliente.id,
        monto_centimos: centimos,
        nota: abonoNota.trim() || 'Abono de deuda',
      });
      setAbonoCliente(null);
      setAbonoMonto('');
      setAbonoNota('');
      await cargar();
    } catch (e) {
      setAbonoError(
        e instanceof Error ? e.message : 'No se pudo registrar el abono.'
      );
    } finally {
      setSaving(false);
    }
  };

  const enviarRecordatorioWhatsApp = async (cliente: Cliente) => {
    const config = await obtenerConfiguracionBodega();
    const mensaje = `Hola ${cliente.nombre}, te escribo de ${config.nombre_bodega} para recordarte tu saldo pendiente de ${centimosToSoles(
      cliente.saldo_deuda_centimos
    )}. ¡Muchas gracias!`;

    const digitos = (cliente.telefono ?? '').replace(/\D/g, '');
    if (digitos.length < 9) {
      await Clipboard.setStringAsync(mensaje);
      Alert.alert(
        'Sin número de celular',
        'El mensaje se copió al portapapeles para que puedas enviarlo manualmente.'
      );
      return;
    }

    const numeroPeru = digitos.startsWith('51') ? digitos : `51${digitos}`;
    const url = `https://wa.me/${numeroPeru}?text=${encodeURIComponent(mensaje)}`;

    try {
      await Linking.openURL(url);
    } catch {
      await Clipboard.setStringAsync(mensaje);
      Alert.alert(
        'No se pudo abrir WhatsApp',
        'Copiamos el recordatorio al portapapeles.'
      );
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.summaryRow}>
          <View>
            <Text style={styles.summaryLabel}>TOTAL FIADO POR COBRAR</Text>
            <Text style={styles.summaryValue}>
              {centimosToSoles(totalPorCobrar)}
            </Text>
          </View>
          <BigButton
            title="+ Cliente"
            compact
            onPress={() => {
              setNuevoError(null);
              setNuevoVisible(true);
            }}
          />
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar cliente..."
          placeholderTextColor="#64748B"
          style={styles.searchInput}
        />

        <View style={styles.filterRow}>
          <Pressable
            onPress={() => setSoloConDeuda(true)}
            style={[styles.filterBtn, soloConDeuda && styles.filterActive]}
          >
            <Text
              style={[
                styles.filterText,
                soloConDeuda && styles.filterTextActive,
              ]}
            >
              Con deuda
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSoloConDeuda(false)}
            style={[styles.filterBtn, !soloConDeuda && styles.filterActive]}
          >
            <Text
              style={[
                styles.filterText,
                !soloConDeuda && styles.filterTextActive,
              ]}
            >
              Todos
            </Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={clientes}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {soloConDeuda
                ? 'No hay clientes con deuda pendiente.'
                : 'Aún no tienes clientes registrados.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/cliente/[id]',
                params: { id: item.id },
              })
            }
            style={styles.card}
          >
            <View style={styles.cardTop}>
              <View style={styles.flex1}>
                <Text style={styles.clientName}>{item.nombre}</Text>
                <Text style={styles.clientPhone}>
                  {item.telefono ?? 'Sin celular registrado'}
                </Text>
              </View>
              <View style={styles.debtCol}>
                <Text style={styles.debtLabel}>DEBE</Text>
                <Text
                  style={[
                    styles.debtValue,
                    item.saldo_deuda_centimos === 0 && styles.debtZero,
                  ]}
                >
                  {centimosToSoles(item.saldo_deuda_centimos)}
                </Text>
              </View>
            </View>

            {item.saldo_deuda_centimos > 0 ? (
              <View style={styles.cardActions}>
                <BigButton
                  title="Registrar abono"
                  compact
                  onPress={() => {
                    setAbonoError(null);
                    setAbonoCliente(item);
                    setAbonoMonto(
                      centimosToDecimalString(item.saldo_deuda_centimos)
                    );
                    setAbonoNota('');
                  }}
                  style={styles.flex1}
                />
                <BigButton
                  title="WhatsApp"
                  variant="secondary"
                  compact
                  onPress={() => {
                    void enviarRecordatorioWhatsApp(item);
                  }}
                  style={styles.waBtn}
                />
              </View>
            ) : null}
          </Pressable>
        )}
      />

      {/* Modal Nuevo Cliente */}
      <Modal
        visible={nuevoVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setNuevoVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Nuevo cliente</Text>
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
            {nuevoError ? (
              <Text style={styles.errorText}>{nuevoError}</Text>
            ) : null}
            <BigButton
              title="Guardar cliente"
              loading={saving}
              onPress={handleCrearCliente}
              style={styles.mb8}
            />
            <BigButton
              title="Cancelar"
              variant="secondary"
              compact
              onPress={() => setNuevoVisible(false)}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal Abono */}
      <Modal
        visible={abonoCliente !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setAbonoCliente(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Registrar abono</Text>
            {abonoCliente ? (
              <Text style={styles.modalSub}>
                {abonoCliente.nombre} · Deuda actual:{' '}
                {centimosToSoles(abonoCliente.saldo_deuda_centimos)}
              </Text>
            ) : null}

            <Text style={styles.fieldLabel}>Monto que paga hoy (S/)</Text>
            <TextInput
              value={abonoMonto}
              onChangeText={setAbonoMonto}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor="#94A3B8"
              style={styles.amountInput}
            />

            <Text style={styles.fieldLabel}>Nota (opcional)</Text>
            <TextInput
              value={abonoNota}
              onChangeText={setAbonoNota}
              placeholder="Ej. Pagó con Yape / Efectivo"
              placeholderTextColor="#94A3B8"
              style={[styles.input, styles.mb10]}
            />

            {abonoError ? (
              <Text style={styles.errorText}>{abonoError}</Text>
            ) : null}

            <BigButton
              title="Confirmar abono"
              loading={saving}
              onPress={handleConfirmarAbono}
              style={styles.mb8}
            />
            <BigButton
              title="Cancelar"
              variant="secondary"
              compact
              onPress={() => setAbonoCliente(null)}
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
  header: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  summaryValue: {
    fontSize: 28,
    fontWeight: '900',
    color: '#B45309',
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
    minHeight: 42,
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
  filterText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#334155',
  },
  filterTextActive: {
    color: '#FFFFFF',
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
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flex1: {
    flex: 1,
  },
  clientName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  clientPhone: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  debtCol: {
    alignItems: 'flex-end',
  },
  debtLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
  },
  debtValue: {
    fontSize: 20,
    fontWeight: '900',
    color: '#B45309',
  },
  debtZero: {
    color: '#0F7A43',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  waBtn: {
    minWidth: 112,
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
    marginBottom: 8,
  },
  modalSub: {
    fontSize: 14,
    color: '#475569',
    marginBottom: 12,
    fontWeight: '600',
  },
  fieldLabel: {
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
    fontSize: 16,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
    minHeight: 48,
  },
  amountInput: {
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
  mb10: {
    marginBottom: 10,
  },
  mb8: {
    marginBottom: 8,
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
});
