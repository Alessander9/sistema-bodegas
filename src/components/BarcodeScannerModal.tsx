import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { BigButton } from './BigButton';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const BEEP_SOURCE = require('../../assets/beep.wav');

export interface ScanFeedback {
  tipo: 'ok' | 'alerta';
  mensaje: string;
}

export interface BarcodeScannerModalProps {
  visible: boolean;
  onClose: () => void;
  /**
   * Callback ejecutado al leer un código válido.
   * Si retorna un ScanFeedback, se muestra un banner temporal dentro del escáner.
   */
  onBarcodeScanned: (codigo: string) => Promise<ScanFeedback | void> | ScanFeedback | void;
  /** Texto opcional del botón inferior (ej. "Ver carrito (3)") */
  doneButtonLabel?: string;
}

const SCAN_COOLDOWN_MS = 1500;

export function BarcodeScannerModal({
  visible,
  onClose,
  onBarcodeScanned,
  doneButtonLabel = 'Listo',
}: BarcodeScannerModalProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const beepPlayer = useAudioPlayer(BEEP_SOURCE);
  const [torchOn, setTorchOn] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);

  const isProcessingRef = useRef(false);
  const lastScanRef = useRef<{ code: string; time: number }>({
    code: '',
    time: 0,
  });
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible) {
      setTorchOn(false);
      setFeedback(null);
      isProcessingRef.current = false;
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    }
  }, [visible]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const mostrarFeedback = useCallback((fb: ScanFeedback) => {
    setFeedback(fb);
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback(null);
    }, 1800);
  }, []);

  const handleBarCodeScanned = useCallback(
    async (result: BarcodeScanningResult) => {
      const codigo = result.data?.trim();
      if (!codigo) return;

      const ahora = Date.now();
      if (isProcessingRef.current) return;

      // Cooldown anti-doble lectura (1.5s para el mismo código o 700ms entre distintos)
      const diff = ahora - lastScanRef.current.time;
      if (
        (lastScanRef.current.code === codigo && diff < SCAN_COOLDOWN_MS) ||
        diff < 700
      ) {
        return;
      }

      isProcessingRef.current = true;
      lastScanRef.current = { code: codigo, time: ahora };

      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // Ignorar si el dispositivo no soporta háptica
      }

      try {
        await beepPlayer.seekTo(0);
        beepPlayer.play();
      } catch {
        // Ignorar si el audio no está disponible
      }

      try {
        const res = await onBarcodeScanned(codigo);
        if (res) {
          mostrarFeedback(res);
        }
      } finally {
        // Pequeña pausa antes de liberar para evitar ráfagas en Android gama baja
        setTimeout(() => {
          isProcessingRef.current = false;
        }, 350);
      }
    },
    [beepPlayer, mostrarFeedback, onBarcodeScanned]
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.container}>
        {!permission ? (
          <View style={styles.permissionBox}>
            <Text style={styles.permissionTitle}>Preparando cámara...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.permissionBox}>
            <Text style={styles.permissionTitle}>Necesitamos usar la cámara</Text>
            <Text style={styles.permissionSubtitle}>
              Permite el acceso a la cámara para escanear códigos de barras de tus productos.
            </Text>
            <BigButton
              title="Permitir cámara"
              onPress={() => {
                void requestPermission();
              }}
              style={styles.permissionBtn}
            />
            <BigButton
              title="Cancelar"
              variant="secondary"
              onPress={onClose}
              style={styles.permissionBtn}
            />
          </View>
        ) : (
          <>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torchOn}
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
              }}
              onBarcodeScanned={handleBarCodeScanned}
            />

            {/* Barra superior */}
            <View style={styles.topBar}>
              <Text style={styles.topTitle}>Apunta al código de barras</Text>
              <Pressable
                onPress={() => setTorchOn((prev) => !prev)}
                style={[styles.torchBtn, torchOn && styles.torchBtnActive]}
              >
                <Text style={styles.torchText}>
                  {torchOn ? 'Linterna: ON' : 'Linterna: OFF'}
                </Text>
              </Pressable>
            </View>

            {/* Banner de confirmación */}
            {feedback ? (
              <View
                style={[
                  styles.feedbackBanner,
                  feedback.tipo === 'ok' ? styles.feedbackOk : styles.feedbackAlert,
                ]}
              >
                <Text style={styles.feedbackText}>{feedback.mensaje}</Text>
              </View>
            ) : null}

            {/* Guía visual central */}
            <View style={styles.guideContainer} pointerEvents="none">
              <View style={styles.guideFrame}>
                <View style={styles.laserLine} />
              </View>
              <Text style={styles.guideHint}>
                EAN-13 / EAN-8 / UPC — Lectura automática
              </Text>
            </View>

            {/* Barra inferior */}
            <View style={styles.bottomBar}>
              <BigButton
                title={doneButtonLabel}
                onPress={onClose}
                variant="primary"
              />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  permissionBox: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  permissionTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 12,
  },
  permissionSubtitle: {
    color: '#CBD5E1',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  permissionBtn: {
    width: '100%',
    marginBottom: 12,
  },
  topBar: {
    position: 'absolute',
    top: 48,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  topTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  torchBtn: {
    backgroundColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    minHeight: 42,
    justifyContent: 'center',
  },
  torchBtnActive: {
    backgroundColor: '#D97706',
  },
  torchText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  feedbackBanner: {
    position: 'absolute',
    top: 118,
    left: 16,
    right: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    zIndex: 10,
  },
  feedbackOk: {
    backgroundColor: '#0F7A43',
  },
  feedbackAlert: {
    backgroundColor: '#D97706',
  },
  feedbackText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  guideContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideFrame: {
    width: 280,
    height: 170,
    borderWidth: 3,
    borderColor: '#22C55E',
    borderRadius: 16,
    justifyContent: 'center',
    backgroundColor: 'rgba(34, 197, 94, 0.06)',
  },
  laserLine: {
    height: 2,
    backgroundColor: '#EF4444',
    marginHorizontal: 16,
  },
  guideHint: {
    color: '#F8FAFC',
    marginTop: 14,
    fontSize: 14,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 28,
    left: 16,
    right: 16,
  },
});
