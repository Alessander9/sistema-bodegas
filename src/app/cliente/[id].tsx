import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { BigButton } from '../../components/BigButton';
import {
  centimosToDecimalString,
  centimosToSoles,
  parseSolesToCentimos,
} from '../../domain/money';
import type { Cliente, MovimientoFiado } from '../../domain/types';
import { obtenerConfiguracionBodega } from '../../repositories/configuracion.repo';
import {
  listarMovimientosCliente,
  obtenerClientePorId,
  registrarAbono,
} from '../../repositories/fiados.repo';

function formatearFechaHora(iso: string): string {
  const [fecha = '', horaCompleta = ''] = iso.split('T');
  const hora = horaCompleta.slice(0, 5);
  return `${fecha} · ${hora}`;
}

export default function ClienteDetalleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [movimientos, setMovimientos] = useState<MovimientoFiado[]>([]);
  const [abonoVisible, setAbonoVisible] = useState(false);
  const [abonoMonto, setAbonoMonto] = useState('');
  const [abonoNota, setAbonoNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async () => {
    if (!id) return;
    const [cli, movs] = await Promise.all([
      obtenerClientePorId(id),
      listarMovimientosCliente(id),
    ]);
    setCliente(cli);
    setMovimientos(movs);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  const handleConfirmarAbono = async () => {
    if (!cliente) return;
    setError(null);

    const centimos = parseSolesToCentimos(abonoMonto);
    if (centimos === null || centimos <= 0) {
      setError('Ingresa un monto válido mayor a S/ 0.00.');
      return;
    }

    setSaving(true);
    try {
      await registrarAbono({
        cliente_id: cliente.id,
        monto_centimos: centimos,
        nota: abonoNota.trim() || 'Abono de deuda',
      });
      setAbonoVisible(false);
      setAbonoMonto('');
      setAbonoNota('');
      await cargar();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo registrar el abono.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleWhatsApp = async () => {
    if (!cliente) return;
    const config = await obtenerConfiguracionBodega();
    const mensaje = `Hola ${cliente.nombre}, te escribo de ${config.nombre_bodega} para recordarte tu saldo pendiente de ${centimosToSoles(
      cliente.saldo_deuda_centimos
    )}. ¡Gracias!`;
    const digitos = (cliente.telefono ?? '').replace(/\D/g, '');
    if (digitos.length < 9) {
      await Clipboard.setStringAsync(mensaje);
      Alert.alert(
        'Mensaje copiado',
        'Este cliente no tiene celular registrado. Copiamos el mensaje al portapapeles.'
      );
      return;
    }
    const numeroPeru = digitos.startsWith('51') ? digitos : `51${digitos}`;
    const url = `https://wa.me/${numeroPeru}?text=${encodeURIComponent(mensaje)}`;
    try {
      await Linking.openURL(url);
    } catch {
      await Clipboard.setStringAsync(mensaje);
      Alert.alert('Mensaje copiado', 'No se pudo abrir WhatsApp.');
    }
  };

  if (!cliente) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Cargando cliente...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <Text style={styles.name}>{cliente.nombre}</Text>
        <Text style={styles.phone}>
          {cliente.telefono ?? 'Sin celular registrado'}
        </Text>

        <View style={styles.debtBox}>
          <Text style={styles.debtLabel}>DEUDA ACTUAL</Text>
          <Text style={styles.debtAmount}>
            {centimosToSoles(cliente.saldo_deuda_centimos)}
          </Text>
        </View>

        {cliente.saldo_deuda_centimos > 0 ? (
          <View style={styles.actionsRow}>
            <BigButton
              title="Registrar abono"
              compact
              onPress={() => {
                setError(null);
                setAbonoMonto(
                  centimosToDecimalString(cliente.saldo_deuda_centimos)
                );
                setAbonoNota('');
                setAbonoVisible(true);
              }}
              style={styles.flex1}
            />
            <BigButton
              title="WhatsApp"
              variant="secondary"
              compact
              onPress={() => {
                void handleWhatsApp();
              }}
              style={styles.waBtn}
            />
          </View>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Historial de movimientos</Text>

      <FlatList
        data={movimientos}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Sin movimientos registrados.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const esCargo = item.tipo === 'CARGO';
          const esAbono = item.tipo === 'ABONO';
          return (
            <View style={styles.movCard}>
              <View style={styles.flex1}>
                <Text
                  style={[
                    styles.movBadge,
                    esCargo
                      ? styles.badgeCargo
                      : esAbono
                        ? styles.badgeAbono
                        : styles.badgeAnulacion,
                  ]}
                >
                  {esCargo
                    ? 'FIADO'
                    : esAbono
                      ? 'ABONO'
                      : 'ANULACIÓN'}
                </Text>
                <Text style={styles.movNota}>
                  {item.nota ?? 'Movimiento de cuenta'}
                </Text>
                <Text style={styles.movDate}>
                  {formatearFechaHora(item.creado_en)}
                </Text>
              </View>

              <View style={styles.movRight}>
                <Text
                  style={[
                    styles.movMonto,
                    esCargo ? styles.montoCargo : styles.montoAbono,
                  ]}
                >
                  {esCargo ? '+' : '−'}
                  {centimosToSoles(item.monto_centimos)}
                </Text>
                <Text style={styles.movSaldo}>
                  Saldo: {centimosToSoles(item.saldo_resultante_centimos)}
                </Text>
              </View>
            </View>
          );
        }}
      />

      <Modal
        visible={abonoVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setAbonoVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Registrar abono</Text>
            <TextInput
              value={abonoMonto}
              onChangeText={setAbonoMonto}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor="#94A3B8"
              style={styles.amountInput}
            />
            <TextInput
              value={abonoNota}
              onChangeText={setAbonoNota}
              placeholder="Nota (opcional)"
              placeholderTextColor="#94A3B8"
              style={[styles.input, styles.mb10]}
            />
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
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
              onPress={() => setAbonoVisible(false)}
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
  headerCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  name: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
  },
  phone: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 2,
  },
  debtBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  debtLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#92400E',
  },
  debtAmount: {
    fontSize: 32,
    fontWeight: '900',
    color: '#B45309',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  flex1: {
    flex: 1,
  },
  waBtn: {
    minWidth: 112,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#334155',
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 8,
  },
  list: {
    paddingHorizontal: 12,
    paddingBottom: 24,
  },
  emptyBox: {
    padding: 36,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 15,
    color: '#64748B',
  },
  movCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  movBadge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
    overflow: 'hidden',
  },
  badgeCargo: {
    backgroundColor: '#FEF3C7',
    color: '#92400E',
  },
  badgeAbono: {
    backgroundColor: '#DCFCE7',
    color: '#166534',
  },
  badgeAnulacion: {
    backgroundColor: '#E2E8F0',
    color: '#334155',
  },
  movNota: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  movDate: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  movRight: {
    alignItems: 'flex-end',
    marginLeft: 8,
  },
  movMonto: {
    fontSize: 16,
    fontWeight: '900',
  },
  montoCargo: {
    color: '#B45309',
  },
  montoAbono: {
    color: '#0F7A43',
  },
  movSaldo: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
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
    marginBottom: 12,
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
