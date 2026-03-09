import React, { useState, useRef, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator,
  Animated, Dimensions,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius, type ThemeColors } from '../utils/theme';
import { lookupBarcode } from '../services/foodService';
import { analyzeNutritionLabel, isAIConfigured } from '../services/aiService';
import { FoodItem } from '../types/food';

interface Props {
  /** Called when a food is found via barcode scan or label capture */
  onFoodFound: (food: FoodItem) => void;
  /** Whether the camera is expanded or collapsed */
  expanded: boolean;
  /** Toggle camera expanded/collapsed */
  onToggle: () => void;
}

const SCREEN_WIDTH = Dimensions.get('window').width;
const VIEWFINDER_HEIGHT = 240;
const COLLAPSED_HEIGHT = 0;

export const CameraTagReader = ({ onFoodFound, expanded, onToggle }: Props) => {
  const { colors, isDark } = useTheme();
  const s = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [captureLoading, setCaptureLoading] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState<string>('');
  const cameraRef = useRef<CameraView>(null);
  const scanCooldown = useRef(false);
  const heightAnim = useRef(new Animated.Value(expanded ? VIEWFINDER_HEIGHT : COLLAPSED_HEIGHT)).current;

  // Animate expand/collapse
  React.useEffect(() => {
    Animated.spring(heightAnim, {
      toValue: expanded ? VIEWFINDER_HEIGHT : COLLAPSED_HEIGHT,
      useNativeDriver: false,
      speed: 20,
      bounciness: 4,
    }).start();
  }, [expanded, heightAnim]);

  const handleBarcodeScan = useCallback(async (result: BarcodeScanningResult) => {
    // Prevent rapid-fire scanning of the same barcode
    if (scanCooldown.current || result.data === lastScannedCode) return;
    scanCooldown.current = true;
    setLastScannedCode(result.data);
    setScanning(true);
    setScanStatus(`Looking up ${result.data}…`);

    try {
      const food = await lookupBarcode(result.data);
      if (food) {
        setScanStatus(`Found: ${food.name}`);
        setTimeout(() => {
          onFoodFound(food);
          setScanStatus('');
          setLastScannedCode(null);
        }, 600);
      } else {
        setScanStatus('Product not found — try another angle');
        setTimeout(() => {
          setLastScannedCode(null);
          setScanStatus('');
        }, 2000);
      }
    } catch {
      setScanStatus('Scan failed — try again');
      setTimeout(() => {
        setLastScannedCode(null);
        setScanStatus('');
      }, 2000);
    } finally {
      setScanning(false);
      setTimeout(() => { scanCooldown.current = false; }, 1500);
    }
  }, [lastScannedCode, onFoodFound]);

  const handleCaptureLabel = useCallback(async () => {
    if (!cameraRef.current || !isAIConfigured()) return;
    setCaptureLoading(true);
    setScanStatus('Reading nutrition label…');

    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.7,
        exif: false,
      });

      if (!photo?.base64) {
        setScanStatus('Capture failed — try again');
        setCaptureLoading(false);
        return;
      }

      const food = await analyzeNutritionLabel(photo.base64, 'image/jpeg');
      if (food) {
        setScanStatus(`Read: ${food.name}`);
        setTimeout(() => {
          onFoodFound(food);
          setScanStatus('');
        }, 600);
      } else {
        setScanStatus('Could not read label — align & retry');
        setTimeout(() => setScanStatus(''), 3000);
      }
    } catch {
      setScanStatus('Analysis failed — try again');
      setTimeout(() => setScanStatus(''), 3000);
    } finally {
      setCaptureLoading(false);
    }
  }, [onFoodFound]);

  // Permission not yet determined
  if (!permission) {
    return null;
  }

  // Permission denied — show a button to request
  if (!permission.granted) {
    return (
      <View style={s.permissionRow}>
        <TouchableOpacity style={s.permissionBtn} onPress={requestPermission} activeOpacity={0.8}>
          <Ionicons name="camera-outline" size={18} color={colors.accent} />
          <Text style={s.permissionText}>Enable camera to scan labels</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View>
      {/* Toggle bar */}
      <TouchableOpacity style={s.toggleBar} onPress={onToggle} activeOpacity={0.7}>
        <View style={s.toggleLeft}>
          <Ionicons
            name={expanded ? 'camera' : 'camera-outline'}
            size={18}
            color={expanded ? colors.accent : colors.textMuted}
          />
          <Text style={[s.toggleText, expanded && { color: colors.accent }]}>
            {expanded ? 'Camera Active' : 'Scan barcode or label'}
          </Text>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textMuted}
        />
      </TouchableOpacity>

      {/* Camera viewfinder */}
      <Animated.View style={[s.cameraWrap, { height: heightAnim }]}>
        {expanded && (
          <CameraView
            ref={cameraRef}
            style={s.camera}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'],
            }}
            onBarcodeScanned={scanning ? undefined : handleBarcodeScan}
          >
            {/* Scanning overlay */}
            <View style={s.overlay}>
              {/* Corner brackets */}
              <View style={s.scanFrame}>
                <View style={[s.corner, s.cornerTL]} />
                <View style={[s.corner, s.cornerTR]} />
                <View style={[s.corner, s.cornerBL]} />
                <View style={[s.corner, s.cornerBR]} />
              </View>

              {/* Status text */}
              {scanStatus ? (
                <View style={s.statusPill}>
                  {(scanning || captureLoading) && (
                    <ActivityIndicator size="small" color="#fff" style={{ marginRight: 6 }} />
                  )}
                  <Text style={s.statusText}>{scanStatus}</Text>
                </View>
              ) : (
                <View style={s.hintRow}>
                  <Text style={s.hintText}>Point at barcode or nutrition label</Text>
                </View>
              )}

              {/* Capture button for nutrition labels */}
              {isAIConfigured() && (
                <TouchableOpacity
                  style={[s.captureBtn, captureLoading && { opacity: 0.5 }]}
                  onPress={handleCaptureLabel}
                  disabled={captureLoading}
                  activeOpacity={0.7}
                >
                  {captureLoading ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="scan-outline" size={18} color="#fff" />
                      <Text style={s.captureBtnText}>Read Label</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>
          </CameraView>
        )}
      </Animated.View>
    </View>
  );
};

/* ── Styles ──────────────────────────────────────────── */
const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    permissionRow: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
    permissionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: colors.separator,
    },
    permissionText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.accent,
    },

    toggleBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: 10,
      backgroundColor: colors.card,
      marginHorizontal: spacing.lg,
      borderRadius: radius.lg,
      marginBottom: spacing.sm,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    toggleLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    toggleText: {
      fontSize: 14,
      fontWeight: '500',
      color: colors.textMuted,
    },

    cameraWrap: {
      overflow: 'hidden',
      marginHorizontal: spacing.lg,
      borderRadius: radius.lg,
      marginBottom: spacing.sm,
    },
    camera: {
      flex: 1,
      minHeight: VIEWFINDER_HEIGHT,
    },

    overlay: {
      flex: 1,
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.md,
    },

    scanFrame: {
      width: SCREEN_WIDTH * 0.65,
      height: 120,
      position: 'relative',
      marginTop: spacing.md,
    },
    corner: {
      position: 'absolute',
      width: 24,
      height: 24,
      borderColor: '#fff',
    },
    cornerTL: {
      top: 0, left: 0,
      borderTopWidth: 3, borderLeftWidth: 3,
      borderTopLeftRadius: 8,
    },
    cornerTR: {
      top: 0, right: 0,
      borderTopWidth: 3, borderRightWidth: 3,
      borderTopRightRadius: 8,
    },
    cornerBL: {
      bottom: 0, left: 0,
      borderBottomWidth: 3, borderLeftWidth: 3,
      borderBottomLeftRadius: 8,
    },
    cornerBR: {
      bottom: 0, right: 0,
      borderBottomWidth: 3, borderRightWidth: 3,
      borderBottomRightRadius: 8,
    },

    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'rgba(0,0,0,0.65)',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: radius.full,
    },
    statusText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#fff',
    },

    hintRow: {
      backgroundColor: 'rgba(0,0,0,0.45)',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.full,
    },
    hintText: {
      fontSize: 12,
      fontWeight: '500',
      color: 'rgba(255,255,255,0.85)',
    },

    captureBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(0,82,255,0.85)',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: radius.full,
    },
    captureBtnText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#fff',
    },
  });
