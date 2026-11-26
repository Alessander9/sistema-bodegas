import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import NetInfo from '@react-native-community/netinfo';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { initDatabase } from '../db/client';
import { seedDatosPruebaSiVacio } from '../db/seed';
import { contarPendientesSync } from '../repositories/sync.repo';
import { sincronizarPendientesBatch } from '../services/sync.service';

export default function RootLayout() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendientesSync, setPendientesSync] = useState<number>(0);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        await initDatabase();
        if (__DEV__) {
          await seedDatosPruebaSiVacio();
        }
        const counts = await contarPendientesSync();
        if (mounted) {
          setPendientesSync(counts.pendientes + counts.errores);
          setDbReady(true);
        }
      } catch (e) {
        if (mounted) {
          setDbError(
            e instanceof Error
              ? e.message
              : 'Error al iniciar la base de datos local.'
          );
        }
      }
    }

    void bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const conectado = Boolean(
        state.isConnected && state.isInternetReachable !== false
      );
      setIsOnline(conectado);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!dbReady) return;
    if (isOnline) {
      void sincronizarPendientesBatch()
        .then((res) => setPendientesSync(res.pendientesRestantes))
        .catch(() => undefined);
    }
    const interval = setInterval(() => {
      void contarPendientesSync()
        .then((c) => setPendientesSync(c.pendientes + c.errores))
        .catch(() => undefined);
    }, 10000);
    return () => clearInterval(interval);
  }, [dbReady, isOnline]);

  if (dbError) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center}>
          <Text style={styles.errorTitle}>No se pudo iniciar Mi Bodega</Text>
          <Text style={styles.errorDetail}>{dbError}</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!dbReady) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center}>
          <ActivityIndicator size="large" color="#0F7A43" />
          <Text style={styles.loadingText}>Cargando bodega...</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.root} edges={['top']}>
        {/* Indicador discreto de estado offline / respaldo local */}
        <View
          style={[
            styles.statusStrip,
            isOnline ? styles.statusOnline : styles.statusOffline,
          ]}
        >
          <View
            style={[
              styles.dot,
              { backgroundColor: isOnline ? '#16A34A' : '#D97706' },
            ]}
          />
          <Text style={styles.statusText}>
            {isOnline
              ? pendientesSync > 0
                ? `En línea · ${pendientesSync} por respaldar`
                : 'En línea · Respaldo al día'
              : `Sin internet · Guardado local (${pendientesSync} pendientes)`}
          </Text>
        </View>

        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="cliente/[id]"
            options={{
              headerShown: true,
              title: 'Detalle de cliente',
              headerTintColor: '#0F172A',
              headerStyle: { backgroundColor: '#FFFFFF' },
            }}
          />
        </Stack>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#F8FAFC',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#B91C1C',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorDetail: {
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
  },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    paddingHorizontal: 12,
    gap: 6,
  },
  statusOnline: {
    backgroundColor: '#ECFDF5',
  },
  statusOffline: {
    backgroundColor: '#FEF3C7',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
});
