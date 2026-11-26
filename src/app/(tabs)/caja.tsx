import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { centimosToSoles } from '../../domain/money';
import type { ResumenCajaDia, VentaConDetalle } from '../../domain/types';
import { obtenerResumenCajaDia } from '../../repositories/caja.repo';
import { anularVenta, listarVentasDelDia } from '../../repositories/ventas.repo';

function extraerHora(iso: string): string {
  const [, hora = ''] = iso.split('T');
  return hora.slice(0, 5);
}

export default function CajaScreen() {
  const [resumen, setResumen] = useState<ResumenCajaDia | null>(null);
  const [ventas, setVentas] = useState<VentaConDetalle[]>([]);
  const [anulandoId, setAnulandoId] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [r, v] = await Promise.all([
      obtenerResumenCajaDia(),
      listarVentasDelDia(),
    ]);
    setResumen(r);
    setVentas(v);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar])
  );

  const confirmarAnulacion = (venta: VentaConDetalle) => {
    const detalleExtra =
      venta.metodo_pago === 'FIADO'
        ? ' También se descontará de la deuda del cliente.'
        : '';

    Alert.alert(
      `Anular venta #${venta.numero_ticket}`,
      `Se devolverá el stock de los productos vendidos por ${centimosToSoles(
        venta.total_centimos
      )}.${detalleExtra}\n\n¿Seguro que deseas anularla?`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, anular venta',
          style: 'destructive',
          onPress: () => {
            void ejecutarAnulacion(venta.id);
          },
        },
      ]
    );
  };

  const ejecutarAnulacion = async (ventaId: string) => {
    setAnulandoId(ventaId);
    try {
      await anularVenta(ventaId);
      await cargar();
    } catch (e) {
      Alert.alert(
        'No se pudo anular',
        e instanceof Error ? e.message : 'Ocurrió un error al anular la venta.'
      );
    } finally {
      setAnulandoId(null);
    }
  };

  const primeraCompletadaId = ventas.find((v) => v.estado === 'COMPLETADA')?.id;

  return (
    <View style={styles.container}>
      <FlatList
        data={ventas}
        keyExtractor={(v) => v.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View>
            <Text style={styles.title}>Caja del día</Text>
            {resumen ? (
              <Text style={styles.dateSub}>
                Fecha: {resumen.fecha_local} · {resumen.cantidad_ventas_completadas}{' '}
                {resumen.cantidad_ventas_completadas === 1 ? 'venta' : 'ventas'}
              </Text>
            ) : null}

            {/* Tarjetas principales */}
            <View style={styles.heroGrid}>
              <View style={[styles.heroCard, styles.heroPrimary]}>
                <Text style={styles.heroLabelLight}>TOTAL VENDIDO</Text>
                <Text style={styles.heroValueLight}>
                  {centimosToSoles(resumen?.total_vendido_centimos ?? 0)}
                </Text>
              </View>

              <View style={[styles.heroCard, styles.heroSecondary]}>
                <Text style={styles.heroLabelDark}>DINERO INGRESADO HOY</Text>
                <Text style={styles.heroValueDark}>
                  {centimosToSoles(resumen?.dinero_ingresado_centimos ?? 0)}
                </Text>
              </View>
            </View>

            {/* Ganancia aproximada */}
            <View style={styles.profitCard}>
              <Text style={styles.profitLabel}>GANANCIA APROXIMADA DEL DÍA</Text>
              <Text style={styles.profitValue}>
                {centimosToSoles(resumen?.ganancia_aproximada_centimos ?? 0)}
              </Text>
            </View>

            {/* Desglose por método */}
            <View style={styles.breakdownCard}>
              <Text style={styles.breakdownTitle}>Desglose de hoy</Text>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownKey}>Efectivo</Text>
                <Text style={styles.breakdownVal}>
                  {centimosToSoles(resumen?.efectivo_centimos ?? 0)}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownKey}>Yape</Text>
                <Text style={styles.breakdownVal}>
                  {centimosToSoles(resumen?.yape_centimos ?? 0)}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownKey}>Plin</Text>
                <Text style={styles.breakdownVal}>
                  {centimosToSoles(resumen?.plin_centimos ?? 0)}
                </Text>
              </View>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownKey}>Fiado (anotado hoy)</Text>
                <Text style={[styles.breakdownVal, styles.fiadoText]}>
                  {centimosToSoles(resumen?.fiado_centimos ?? 0)}
                </Text>
              </View>
              <View style={[styles.breakdownRow, styles.breakdownLast]}>
                <Text style={styles.breakdownKey}>Abonos de fiado cobrados</Text>
                <Text style={[styles.breakdownVal, styles.abonoText]}>
                  {centimosToSoles(resumen?.abonos_fiado_centimos ?? 0)}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Ventas de hoy</Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              Todavía no hay ventas registradas hoy.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const esAnulada = item.estado === 'ANULADA';
          const esUltima = item.id === primeraCompletadaId;
          const resumenItems = item.items
            .map((it) => `${it.cantidad}x ${it.descripcion_item}`)
            .join(', ');

          return (
            <View
              style={[
                styles.saleCard,
                esUltima && styles.saleCardLatest,
                esAnulada && styles.saleCardAnnulled,
              ]}
            >
              <View style={styles.saleTop}>
                <View style={styles.saleBadges}>
                  <Text style={styles.ticketText}>#{item.numero_ticket}</Text>
                  <Text style={styles.methodBadge}>{item.metodo_pago}</Text>
                  {esUltima ? (
                    <Text style={styles.latestBadge}>ÚLTIMA VENTA</Text>
                  ) : null}
                  {esAnulada ? (
                    <Text style={styles.annulledBadge}>ANULADA</Text>
                  ) : null}
                </View>
                <Text style={styles.saleTime}>{extraerHora(item.creado_en)}</Text>
              </View>

              <Text style={styles.saleItems} numberOfLines={2}>
                {resumenItems || 'Venta'}
              </Text>

              {item.cliente_nombre ? (
                <Text style={styles.saleClient}>
                  Cliente: {item.cliente_nombre}
                </Text>
              ) : null}

              <View style={styles.saleBottom}>
                <Text
                  style={[
                    styles.saleTotal,
                    esAnulada && styles.saleTotalAnnulled,
                  ]}
                >
                  {centimosToSoles(item.total_centimos)}
                </Text>

                {!esAnulada ? (
                  <Pressable
                    disabled={anulandoId === item.id}
                    onPress={() => confirmarAnulacion(item)}
                    style={styles.anularBtn}
                  >
                    <Text style={styles.anularBtnText}>
                      {anulandoId === item.id ? 'Anulando...' : 'Anular venta'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  list: {
    padding: 14,
    paddingBottom: 28,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
  },
  dateSub: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 2,
    marginBottom: 12,
  },
  heroGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  heroCard: {
    flex: 1,
    borderRadius: 14,
    padding: 14,
  },
  heroPrimary: {
    backgroundColor: '#0F7A43',
  },
  heroSecondary: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  heroLabelLight: {
    fontSize: 11,
    fontWeight: '800',
    color: '#DCFCE7',
    letterSpacing: 0.4,
  },
  heroValueLight: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 4,
  },
  heroLabelDark: {
    fontSize: 11,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.4,
  },
  heroValueDark: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 4,
  },
  profitCard: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  profitLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065F46',
  },
  profitValue: {
    fontSize: 20,
    fontWeight: '900',
    color: '#047857',
  },
  breakdownCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  breakdownTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#334155',
    marginBottom: 8,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  breakdownLast: {
    borderBottomWidth: 0,
  },
  breakdownKey: {
    fontSize: 15,
    color: '#475569',
    fontWeight: '600',
  },
  breakdownVal: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  fiadoText: {
    color: '#B45309',
  },
  abonoText: {
    color: '#0F7A43',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 10,
  },
  emptyBox: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 15,
    color: '#64748B',
  },
  saleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  saleCardLatest: {
    borderColor: '#0F7A43',
    borderWidth: 2,
  },
  saleCardAnnulled: {
    opacity: 0.65,
    backgroundColor: '#F8FAFC',
  },
  saleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  saleBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  ticketText: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
  },
  methodBadge: {
    backgroundColor: '#F1F5F9',
    color: '#334155',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  latestBadge: {
    backgroundColor: '#DCFCE7',
    color: '#166534',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  annulledBadge: {
    backgroundColor: '#FEE2E2',
    color: '#B91C1C',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  saleTime: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  saleItems: {
    fontSize: 14,
    color: '#334155',
    marginBottom: 4,
  },
  saleClient: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B45309',
    marginBottom: 6,
  },
  saleBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  saleTotal: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
  },
  saleTotalAnnulled: {
    textDecorationLine: 'line-through',
    color: '#64748B',
  },
  anularBtn: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    minHeight: 42,
    justifyContent: 'center',
  },
  anularBtnText: {
    color: '#B91C1C',
    fontSize: 13,
    fontWeight: '800',
  },
});
