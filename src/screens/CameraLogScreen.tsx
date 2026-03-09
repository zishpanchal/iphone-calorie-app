import React, { useState, useRef, useCallback, useMemo, useEffect, useLayoutEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator,
  TextInput, ScrollView, FlatList, Keyboard, Dimensions, Animated,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius } from '../utils/theme';
import {
  lookupBarcode, searchFood, instantSearch, searchVariants,
  getVariantLabel, scaleNutrition,
} from '../services/foodService';
import {
  analyzeNutritionLabel, isAIConfigured, smartSearchAI, smartVariantsAI,
  isOneHitQuery, oneHitSearchAI,
} from '../services/aiService';
import { FoodItem, ServingOption } from '../types/food';
import { useFoodStore, type MealType } from '../store/foodStore';
import { useDebounce } from '../utils/useDebounce';

const { width: SW, height: SH } = Dimensions.get('window');

/* ─────────────────────────────────────────────────────── */
export const CameraLogScreen = ({ navigation }: any) => {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  // ── Camera / scan overlay ───────────────────────────────
  const [permission, requestPermission] = useCameraPermissions();
  const [scanMode, setScanMode] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const scanCooldown = useRef(false);
  const lastScannedCode = useRef<string | null>(null);

  // ── Search ─────────────────────────────────────────────
  const [query, setQuery] = useState('');
  const [commonResults, setCommonResults] = useState<FoodItem[]>([]);
  const [brandedResults, setBrandedResults] = useState<FoodItem[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // ── Store ──────────────────────────────────────────────
  const addFoodToLog = useFoodStore((s) => s.addFoodToLog);
  const addRecentFood = useFoodStore((s) => s.addRecentFood);
  const recentFoods = useFoodStore((s) => s.recentFoods);
  const mealPresets = useFoodStore((s) => s.mealPresets);
  const goals = useFoodStore((s) => s.goals);

  // ── Variant picker ─────────────────────────────────────
  const [selectedBase, setSelectedBase] = useState<FoodItem | null>(null);
  const [variants, setVariants] = useState<FoodItem[]>([]);

  // ── Serving picker ─────────────────────────────────────
  const [servingFood, setServingFood] = useState<FoodItem | null>(null);
  const [selectedServing, setSelectedServing] = useState<ServingOption | null>(null);
  const [customGrams, setCustomGrams] = useState('');
  const [customQty, setCustomQty] = useState('');
  const [servingQty, setServingQty] = useState('1');

  // ── Sheet animation ────────────────────────────────────
  const sheetAnim = useRef(new Animated.Value(SH)).current;
  const sheetActive = !!(servingFood || selectedBase);

  useEffect(() => {
    Animated.spring(sheetAnim, {
      toValue: sheetActive ? 0 : SH,
      useNativeDriver: true,
      speed: 22,
      bounciness: 2,
    }).start();
  }, [sheetActive, sheetAnim]);

  // Scan overlay fade
  const scanAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(scanAnim, {
      toValue: scanMode ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [scanMode, scanAnim]);

  // Hide native header
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // ── Barcode scanning ───────────────────────────────────
  const openScanMode = useCallback(async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) return;
    }
    Keyboard.dismiss();
    lastScannedCode.current = null;
    scanCooldown.current = false;
    setScanStatus('');
    setScanMode(true);
  }, [permission, requestPermission]);

  const closeScanMode = useCallback(() => {
    setScanMode(false);
    setScanStatus('');
    lastScannedCode.current = null;
    scanCooldown.current = false;
  }, []);

  const handleBarcodeScan = useCallback(async (result: BarcodeScanningResult) => {
    if (scanCooldown.current || result.data === lastScannedCode.current) return;
    scanCooldown.current = true;
    lastScannedCode.current = result.data;
    setScanning(true);
    setScanStatus(`Looking up…`);
    try {
      const food = await lookupBarcode(result.data);
      if (food) {
        setScanStatus(`Found: ${food.name}`);
        setTimeout(() => {
          closeScanMode();
          openServingPicker(food);
        }, 500);
      } else {
        setScanStatus('Not found — try another angle');
        setTimeout(() => {
          lastScannedCode.current = null;
          scanCooldown.current = false;
          setScanStatus('');
        }, 2000);
      }
    } catch {
      setScanStatus('Scan failed — try again');
      setTimeout(() => {
        lastScannedCode.current = null;
        scanCooldown.current = false;
        setScanStatus('');
      }, 2000);
    } finally {
      setScanning(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeScanMode]);

  // ── Search ─────────────────────────────────────────────
  const debouncedQuery = useDebounce(query, 300);

  useEffect(() => {
    if (debouncedQuery.trim().length < 2) { setSuggestions([]); return; }
    let cancelled = false;
    instantSearch(debouncedQuery).then(({ common, branded }) => {
      if (!cancelled) setSuggestions([...common.slice(0, 5), ...branded.slice(0, 3)]);
    });
    return () => { cancelled = true; };
  }, [debouncedQuery]);

  const handleSearch = async (searchQuery?: string) => {
    const q = (searchQuery ?? query).trim();
    if (!q) return;
    setLoading(true); setHasSearched(true); setSuggestions([]);
    Keyboard.dismiss();
    try {
      if (isAIConfigured() && isOneHitQuery(q)) {
        const oneHit = await oneHitSearchAI(q);
        if (oneHit) {
          const { food, grams, count } = oneHit;
          openServingPicker(food);
          if (count > 0) setCustomQty(String(count));
          else setCustomGrams(String(grams));
          setLoading(false);
          return;
        }
      }
      const search = isAIConfigured() ? smartSearchAI : searchFood;
      const { common, branded } = await search(q);
      setCommonResults(common);
      setBrandedResults(branded);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const handleSuggestionTap = (sg: string) => { setQuery(sg); handleSearch(sg); };

  // ── Food selection ─────────────────────────────────────
  const openServingPicker = (food: FoodItem) => {
    setServingFood(food);
    setCustomGrams(''); setCustomQty(''); setServingQty('1'); setSelectedServing(null);
  };

  const handleResultTap = async (food: FoodItem) => {
    setLoading(true);
    try {
      const variantFn = isAIConfigured() ? smartVariantsAI : searchVariants;
      const v = await variantFn(food.name);
      if (v.length <= 1) { openServingPicker(v[0] ?? food); return; }
      setSelectedBase(food);
      setVariants(v);
    } catch { openServingPicker(food); }
    finally { setLoading(false); }
  };

  const handlePickVariant = (food: FoodItem) => {
    let cleanFood = food;
    if (selectedBase) {
      const isAIVariant = food.source === 'ai';
      const method = isAIVariant ? food.name : getVariantLabel(food.name, selectedBase.name);
      const cleanName = method && method.toLowerCase() !== 'plain'
        ? `${selectedBase.name} — ${method}`
        : selectedBase.name;
      cleanFood = { ...food, name: cleanName };
    }
    openServingPicker(cleanFood);
  };

  const dismissSheet = () => {
    if (servingFood) {
      setServingFood(null); setSelectedServing(null);
      setCustomGrams(''); setCustomQty(''); setServingQty('1');
    } else if (selectedBase) {
      setSelectedBase(null); setVariants([]);
    }
  };

  // ── Serving math ───────────────────────────────────────
  const primaryUnit = useMemo(() => {
    if (!servingFood?.servings) return null;
    const unit = servingFood.servings.find((s) => {
      const l = s.label.toLowerCase();
      if (/^\d+\s*g$/i.test(l) || /\boz\b/i.test(l)) return false;
      return true;
    });
    if (!unit) return null;
    return { label: unit.label.replace(/^1\s+/, ''), gramWeight: unit.gramWeight };
  }, [servingFood]);

  const parsedQty = parseFloat(servingQty) || 0;
  const parsedCustomQty = parseFloat(customQty) || 0;
  const activeGrams = customQty.trim() && primaryUnit
    ? primaryUnit.gramWeight * parsedCustomQty
    : customGrams.trim()
      ? parseFloat(customGrams)
      : (selectedServing?.gramWeight ?? 0) * parsedQty;

  const handleConfirmServing = () => {
    if (!servingFood || activeGrams <= 0) return;
    const scaled = scaleNutrition(servingFood.nutrition, activeGrams);
    let label: string;
    if (customQty.trim() && primaryUnit) {
      const qty = parsedCustomQty;
      const totalG = Math.round(primaryUnit.gramWeight * qty);
      label = qty === 1 ? `1 ${primaryUnit.label} (${totalG}g)` : `${qty} × ${primaryUnit.label} (${totalG}g)`;
    } else if (selectedServing && !customGrams.trim()) {
      const qty = parsedQty;
      const totalG = Math.round(selectedServing.gramWeight * qty);
      label = qty === 1 ? `${selectedServing.label} (${totalG}g)` : `${qty} × ${selectedServing.label} (${totalG}g)`;
    } else {
      label = `${Math.round(activeGrams)}g`;
    }
    const foodWithServing = { ...servingFood, nutrition: scaled, description: label };
    addRecentFood(foodWithServing);
    addFoodToLog({ ...foodWithServing, loggedAt: new Date(), quantity: 1 });
    navigation.goBack();
  };

  const hasResults = commonResults.length > 0 || brandedResults.length > 0;
  const showIdle = !loading && !hasResults && !hasSearched && query.length === 0;

  // ── Shared helpers ─────────────────────────────────────
  const MacroPill = ({ color, label }: { color: string; label: string }) => (
    <View style={[s.macroPill, { backgroundColor: colors.cardBg }]}>
      <View style={[s.macroDot, { backgroundColor: color }]} />
      <Text style={[s.macroPillText, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );

  const ResultCard = ({ item, onPress }: { item: FoodItem; onPress: () => void }) => (
    <TouchableOpacity style={[s.resultCard, { backgroundColor: colors.cardBg }]} onPress={onPress} activeOpacity={0.8}>
      <View style={s.resultBody}>
        <Text style={[s.resultName, { color: colors.textPrimary }]} numberOfLines={1}>{item.name}</Text>
        {item.brandName
          ? <Text style={[s.resultBrand, { color: colors.accent }]}>{item.brandName}</Text>
          : item.description
            ? <Text style={[s.resultDesc, { color: colors.textMuted }]} numberOfLines={1}>{item.description}</Text>
            : null}
        <View style={s.pillRow}>
          <MacroPill color={colors.protein} label={`P ${item.nutrition.protein}g`} />
          <MacroPill color={colors.carbs} label={`C ${item.nutrition.carbs}g`} />
          <MacroPill color={colors.fat} label={`F ${item.nutrition.fat}g`} />
        </View>
      </View>
      <View style={s.resultCalCol}>
        <Text style={[s.resultCal, { color: colors.accent }]}>{item.nutrition.calories}</Text>
        <Text style={[s.resultCalUnit, { color: colors.textMuted }]}>kcal</Text>
      </View>
    </TouchableOpacity>
  );

  // ── Overlay glass colours (always dark — camera behind) ─
  const glassText = '#fff';
  const glassMuted = 'rgba(255,255,255,0.6)';

  return (
    <View style={[s.root, { backgroundColor: colors.bg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* ── Header ─────────────────────────────────────── */}
      <View style={[s.header, { borderBottomColor: colors.separator }]}>
        <TouchableOpacity style={s.headerBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Ionicons name="close" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[s.headerTitle, { color: colors.textPrimary }]}>Log Food</Text>
        <TouchableOpacity style={s.headerBtnWide} onPress={() => navigation.navigate('MealPresets')} activeOpacity={0.7}>
          <Text style={[s.headerBtnText, { color: colors.accent }]}>Presets</Text>
        </TouchableOpacity>
      </View>

      {/* ── Search bar ─────────────────────────────────── */}
      <View style={[s.searchRow, { paddingTop: spacing.md }]}>
        <View style={[s.searchInputWrap, { backgroundColor: colors.cardBg }]}>
          <Ionicons name="search" size={16} color={colors.textMuted} style={{ marginRight: 8 }} />
          <TextInput
            style={[s.searchInput, { color: colors.textPrimary }]}
            placeholder="Search food..."
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => handleSearch()}
            returnKeyType="search"
            autoFocus
          />
          {isAIConfigured() && (
            <View style={[s.aiBadge, { backgroundColor: colors.accent + '22' }]}>
              <Text style={[s.aiBadgeText, { color: colors.accent }]}>AI</Text>
            </View>
          )}
        </View>
        {/* Barcode scan button */}
        <TouchableOpacity
          style={[s.iconBtn, { backgroundColor: colors.cardBg }]}
          onPress={openScanMode}
          activeOpacity={0.8}
        >
          <Ionicons name="barcode-outline" size={22} color={colors.accent} />
        </TouchableOpacity>
        {/* Search submit button */}
        <TouchableOpacity
          style={[s.iconBtn, { backgroundColor: colors.accent }]}
          onPress={() => handleSearch()}
          activeOpacity={0.85}
        >
          <Ionicons name="search" size={18} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* ── Scrollable content ─────────────────────────── */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Suggestions */}
        {suggestions.length > 0 && !loading && !hasResults && (
          <View style={s.suggestList}>
            {suggestions.slice(0, 5).map((sg, i) => (
              <TouchableOpacity
                key={`${sg}-${i}`}
                style={[s.suggestItem, { backgroundColor: colors.cardBg }]}
                onPress={() => handleSuggestionTap(sg)}
                activeOpacity={0.7}
              >
                <Ionicons name="search-outline" size={14} color={colors.textMuted} />
                <Text style={[s.suggestText, { color: colors.textPrimary }]}>{sg}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Loader */}
        {loading && (
          <View style={s.loaderWrap}>
            <ActivityIndicator color={colors.accent} />
          </View>
        )}

        {/* Search results */}
        {!loading && hasResults && (
          <>
            {commonResults.length > 0 && (
              <>
                <View style={s.sectionHeader}>
                  <Ionicons name="leaf-outline" size={13} color={colors.textMuted} />
                  <Text style={[s.sectionTitle, { color: colors.textMuted }]}>Common</Text>
                </View>
                {commonResults.map((item) => (
                  <ResultCard key={item.id} item={item} onPress={() => handleResultTap(item)} />
                ))}
              </>
            )}
            {brandedResults.length > 0 && (
              <>
                <View style={[s.sectionHeader, { marginTop: 4 }]}>
                  <Ionicons name="pricetag-outline" size={13} color={colors.textMuted} />
                  <Text style={[s.sectionTitle, { color: colors.textMuted }]}>Branded</Text>
                </View>
                {brandedResults.map((item) => (
                  <ResultCard key={item.id} item={item} onPress={() => handleResultTap(item)} />
                ))}
              </>
            )}
          </>
        )}

        {/* Empty search state */}
        {!loading && hasSearched && !hasResults && (
          <View style={s.emptyState}>
            <Ionicons name="search-outline" size={32} color={colors.textMuted} />
            <Text style={[s.emptyTitle, { color: colors.textPrimary }]}>No results found</Text>
            <Text style={[s.emptySub, { color: colors.textMuted }]}>Try rephrasing — e.g. "grilled chicken salad"</Text>
          </View>
        )}

        {/* Idle: barcode scan prompt */}
        {showIdle && (
          <TouchableOpacity style={[s.scanPromptCard, { backgroundColor: colors.cardBg }]} onPress={openScanMode} activeOpacity={0.8}>
            <View style={[s.scanIconWrap, { backgroundColor: colors.accent + '18' }]}>
              <Ionicons name="barcode-outline" size={28} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.scanPromptTitle, { color: colors.textPrimary }]}>Scan a barcode</Text>
              <Text style={[s.scanPromptSub, { color: colors.textMuted }]}>Point your camera at a product barcode</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        )}

        {/* Idle: recent foods */}
        {showIdle && recentFoods.length > 0 && (
          <View>
            <View style={s.idleHeader}>
              <Text style={[s.idleTitle, { color: colors.textMuted }]}>Recent</Text>
              <TouchableOpacity onPress={() => useFoodStore.getState().clearRecentFoods()}>
                <Text style={[s.clearText, { color: colors.accent }]}>Clear</Text>
              </TouchableOpacity>
            </View>
            {recentFoods.slice(0, 8).map((food) => (
              <TouchableOpacity
                key={food.id}
                style={[s.recentCard, { backgroundColor: colors.cardBg }]}
                onPress={() => openServingPicker(food)}
                activeOpacity={0.8}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[s.recentName, { color: colors.textPrimary }]}>{food.name}</Text>
                  {food.description
                    ? <Text style={[s.recentDesc, { color: colors.textMuted }]}>{food.description}</Text>
                    : null}
                </View>
                <View style={s.recentCalCol}>
                  <Text style={[s.recentCal, { color: colors.accent }]}>{food.nutrition.calories}</Text>
                  <Text style={[s.recentCalUnit, { color: colors.textMuted }]}>kcal</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Idle: meal preset chips */}
        {showIdle && (
          <View style={s.presetsSection}>
            {(['breakfast', 'lunch', 'dinner'] as MealType[]).map((meal) => {
              const foods = mealPresets[meal];
              if (foods.length === 0) return null;
              const icon = meal === 'breakfast' ? 'sunny-outline' : meal === 'lunch' ? 'restaurant-outline' : 'moon-outline';
              return (
                <View key={meal} style={{ marginBottom: 8 }}>
                  <View style={s.presetMealHeader}>
                    <Ionicons name={icon as any} size={13} color={colors.textMuted} />
                    <Text style={[s.presetMealTitle, { color: colors.textMuted }]}>{meal}</Text>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginHorizontal: -spacing.lg }}
                    contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: 8 }}
                  >
                    {foods.map((food) => (
                      <TouchableOpacity
                        key={food.id}
                        style={[s.presetChip, { backgroundColor: colors.cardBg }]}
                        onPress={() => openServingPicker(food)}
                        activeOpacity={0.8}
                      >
                        <Text style={[s.presetChipText, { color: colors.textPrimary }]}>{food.name}</Text>
                        <Ionicons name="add-circle" size={18} color={colors.accent} />
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* ── Barcode scan overlay — camera only mounts here ─ */}
      {scanMode && (
        <Animated.View style={[s.scanOverlay, { opacity: scanAnim }]}>
          <StatusBar style="light" />
          {permission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFillObject}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'],
              }}
              onBarcodeScanned={scanning ? undefined : handleBarcodeScan}
            />
          ) : (
            <View style={s.noPermBg}>
              <Ionicons name="camera-off-outline" size={52} color="rgba(255,255,255,0.35)" />
              <Text style={s.noPermText}>Camera access needed</Text>
              <TouchableOpacity style={s.noPermBtn} onPress={requestPermission} activeOpacity={0.8}>
                <Text style={s.noPermBtnText}>Enable Camera</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Close button */}
          <TouchableOpacity
            style={[s.scanClose, { bottom: insets.bottom + 40 }]}
            onPress={closeScanMode}
            activeOpacity={0.7}
          >
            <Ionicons name="close" size={22} color="#fff" />
          </TouchableOpacity>

          {/* Center scan frame */}
          <View style={s.scanFrame} pointerEvents="none">
            <View style={s.scanBrackets}>
              <View style={[s.corner, s.cornerTL]} />
              <View style={[s.corner, s.cornerTR]} />
              <View style={[s.corner, s.cornerBL]} />
              <View style={[s.corner, s.cornerBR]} />
            </View>
            <Text style={s.scanHint}>Align barcode within the frame</Text>
          </View>

          {/* Status pill */}
          {(scanning || scanStatus) ? (
            <View style={s.statusPill}>
              {scanning && <ActivityIndicator size="small" color="#fff" style={{ marginRight: 8 }} />}
              <Text style={s.statusText}>{scanStatus || 'Scanning…'}</Text>
            </View>
          ) : null}
        </Animated.View>
      )}

      {/* ── Slide-up sheet: variant / serving picker ───── */}
      <Animated.View style={[s.sheet, { transform: [{ translateY: sheetAnim }] }]}>
        {sheetActive && (
          <View style={[s.sheetInner, { backgroundColor: colors.bg }]}>
            {/* Handle */}
            <View style={s.handleRow}>
              <View style={[s.handle, { backgroundColor: colors.separator }]} />
            </View>

            {/* Back / dismiss */}
            <TouchableOpacity style={s.sheetBackRow} onPress={dismissSheet} activeOpacity={0.7}>
              <Ionicons name="chevron-down" size={22} color={colors.accent} />
              <Text style={[s.sheetBackText, { color: colors.accent }]}>
                {servingFood ? 'Back' : 'Back to results'}
              </Text>
            </TouchableOpacity>

            {/* ── Serving picker ── */}
            {servingFood ? (
              <View style={{ flex: 1 }}>
                <Text style={[s.sheetTitle, { color: colors.textPrimary }]}>Choose serving size</Text>
                <Text style={[s.sheetSub, { color: colors.textMuted }]}>{servingFood.name}</Text>

                {/* Macro preview */}
                {activeGrams > 0 && (() => {
                  const preview = scaleNutrition(servingFood.nutrition, activeGrams);
                  const pctOfDaily = goals.calories > 0 ? Math.min(preview.calories / goals.calories, 1) : 0;
                  const MINI = 72; const MINI_S = 8;
                  const mr = (MINI - MINI_S) / 2;
                  const mc = 2 * Math.PI * mr;
                  const mf = mc * pctOfDaily;
                  return (
                    <View style={s.macroPreview}>
                      <View style={s.macroRingRow}>
                        <View style={s.miniRingWrap}>
                          <Svg width={MINI} height={MINI}>
                            <Circle cx={MINI / 2} cy={MINI / 2} r={mr} stroke={colors.ringTrack} strokeWidth={MINI_S} fill="none" />
                            {mf > 0.5 && (
                              <Circle
                                cx={MINI / 2} cy={MINI / 2} r={mr}
                                stroke={colors.accent} strokeWidth={MINI_S} fill="none"
                                strokeDasharray={`${mf} ${mc - mf}`} strokeDashoffset={0}
                                strokeLinecap="round"
                                transform={`rotate(-90 ${MINI / 2} ${MINI / 2})`}
                              />
                            )}
                          </Svg>
                          <Text style={[s.miniRingPct, { color: colors.textPrimary }]}>{Math.round(pctOfDaily * 100)}%</Text>
                        </View>
                        <View>
                          <Text style={[s.previewCal, { color: colors.accent }]}>{preview.calories}</Text>
                          <Text style={[s.previewCalUnit, { color: colors.textMuted }]}>kcal</Text>
                        </View>
                      </View>
                      <View style={s.pillRow}>
                        <MacroPill color={colors.protein} label={`P ${preview.protein}g`} />
                        <MacroPill color={colors.carbs} label={`C ${preview.carbs}g`} />
                        <MacroPill color={colors.fat} label={`F ${preview.fat}g`} />
                      </View>
                    </View>
                  );
                })()}

                <ScrollView style={s.servingList} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  {/* Primary countable unit */}
                  {primaryUnit && (
                    <View style={[s.servingRow, { borderColor: customQty.trim() ? colors.accent : 'transparent', backgroundColor: colors.cardBg }]}>
                      <TouchableOpacity style={s.servingLabel} onPress={() => { setSelectedServing(null); setCustomGrams(''); }} activeOpacity={0.8}>
                        <Ionicons name="shuffle-outline" size={18} color={customQty.trim() ? colors.accent : colors.textMuted} style={{ marginRight: 8 }} />
                        <Text style={[s.servingLabelText, { color: customQty.trim() ? colors.accent : colors.textPrimary }]}>{primaryUnit.label}</Text>
                      </TouchableOpacity>
                      <View style={[s.inputBox, { borderColor: customQty.trim() ? colors.accent + '55' : 'transparent', backgroundColor: colors.cardBg }]}>
                        <TextInput
                          style={[s.inputText, { color: colors.accent }]}
                          placeholder="0" placeholderTextColor={colors.textMuted}
                          keyboardType="decimal-pad" value={customQty}
                          onChangeText={(t) => { setCustomQty(t.replace(/[^0-9.]/g, '')); setCustomGrams(''); setSelectedServing(null); }}
                        />
                      </View>
                      {customQty.trim()
                        ? <Text style={[s.gramsTag, { color: colors.accent }]}>{Math.round((parseFloat(customQty) || 0) * primaryUnit.gramWeight)}g</Text>
                        : null}
                    </View>
                  )}

                  {/* Custom grams */}
                  <View style={[s.servingRow, { borderColor: customGrams.trim() ? colors.accent : 'transparent', backgroundColor: colors.cardBg }]}>
                    <TouchableOpacity style={s.servingLabel} onPress={() => { setSelectedServing(null); setCustomQty(''); }} activeOpacity={0.8}>
                      <Ionicons name="scale-outline" size={18} color={customGrams.trim() ? colors.accent : colors.textMuted} style={{ marginRight: 8 }} />
                      <Text style={[s.servingLabelText, { color: customGrams.trim() ? colors.accent : colors.textPrimary }]}>Custom</Text>
                    </TouchableOpacity>
                    <View style={[s.inputBox, { borderColor: customGrams.trim() ? colors.accent + '55' : 'transparent', backgroundColor: colors.cardBg }]}>
                      <TextInput
                        style={[s.inputText, { color: colors.accent }]}
                        placeholder="0" placeholderTextColor={colors.textMuted}
                        keyboardType="decimal-pad" value={customGrams}
                        onChangeText={(t) => { setCustomGrams(t.replace(/[^0-9.]/g, '')); setCustomQty(''); setSelectedServing(null); }}
                      />
                      <Text style={[s.inputSuffix, { color: customGrams.trim() ? colors.accent : colors.textMuted }]}>g</Text>
                    </View>
                  </View>

                  {/* Preset servings */}
                  {(servingFood.servings ?? []).map((srv, i) => {
                    const isActive = !customGrams.trim() && !customQty.trim() && selectedServing?.label === srv.label;
                    return (
                      <TouchableOpacity
                        key={`${srv.label}-${i}`}
                        style={[s.servingRow, { borderColor: isActive ? colors.accent : 'transparent', backgroundColor: colors.cardBg }]}
                        onPress={() => { setSelectedServing(srv); setCustomGrams(''); setCustomQty(''); if (!isActive) setServingQty('1'); }}
                        activeOpacity={0.8}
                      >
                        <Text style={[s.servingLabelText, { flex: 1, color: isActive ? colors.accent : colors.textPrimary }]} numberOfLines={1}>{srv.label}</Text>
                        {isActive ? (
                          <View style={s.stepperRow}>
                            <TouchableOpacity style={[s.stepBtn, { backgroundColor: colors.accent + '22' }]} onPress={() => setServingQty(String(Math.max(0.5, (parseFloat(servingQty) || 1) - 0.5)))} activeOpacity={0.6}>
                              <Ionicons name="remove" size={16} color={colors.accent} />
                            </TouchableOpacity>
                            <View style={[s.inputBox, { borderColor: colors.accent + '40', backgroundColor: colors.accent + '11', minWidth: 44 }]}>
                              <TextInput style={[s.inputText, { color: colors.accent, textAlign: 'center' }]} keyboardType="decimal-pad" value={servingQty} onChangeText={(t) => setServingQty(t.replace(/[^0-9.]/g, ''))} selectTextOnFocus />
                            </View>
                            <TouchableOpacity style={[s.stepBtn, { backgroundColor: colors.accent + '22' }]} onPress={() => setServingQty(String((parseFloat(servingQty) || 1) + 0.5))} activeOpacity={0.6}>
                              <Ionicons name="add" size={16} color={colors.accent} />
                            </TouchableOpacity>
                            <Text style={[s.gramsTag, { color: colors.accent }]}>{Math.round(srv.gramWeight * parsedQty)}g</Text>
                          </View>
                        ) : (
                          <Text style={[s.gramsTag, { color: colors.textMuted }]}>{srv.gramWeight}g</Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                  <View style={{ height: 100 }} />
                </ScrollView>

                {/* Confirm */}
                <View style={[s.confirmRow, { paddingBottom: insets.bottom + 16 }]}>
                  <TouchableOpacity style={[s.confirmBtn, { backgroundColor: colors.accent }]} onPress={handleConfirmServing} activeOpacity={0.85}>
                    <Text style={s.confirmBtnText}>Add to log</Text>
                  </TouchableOpacity>
                </View>
              </View>

            ) : selectedBase ? (
              /* ── Variant picker ── */
              <View style={{ flex: 1 }}>
                <Text style={[s.sheetTitle, { color: colors.textPrimary }]}>How was it prepared?</Text>
                <Text style={[s.sheetSub, { color: colors.textMuted }]}>Select the method for {selectedBase.name}</Text>
                <FlatList
                  data={variants}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={s.variantList}
                  showsVerticalScrollIndicator={false}
                  renderItem={({ item }) => {
                    const label = item.source === 'ai' ? item.name : getVariantLabel(item.name, selectedBase.name);
                    return (
                      <TouchableOpacity style={[s.resultCard, { backgroundColor: colors.cardBg }]} onPress={() => handlePickVariant(item)} activeOpacity={0.85}>
                        <View style={s.resultBody}>
                          <Text style={[s.resultName, { color: colors.textPrimary }]}>{label}</Text>
                          <View style={s.pillRow}>
                            <MacroPill color={colors.protein} label={`${item.nutrition.protein}g`} />
                            <MacroPill color={colors.carbs} label={`${item.nutrition.carbs}g`} />
                            <MacroPill color={colors.fat} label={`${item.nutrition.fat}g`} />
                          </View>
                        </View>
                        <View style={s.resultCalCol}>
                          <Text style={[s.resultCal, { color: colors.accent }]}>{item.nutrition.calories}</Text>
                          <Text style={[s.resultCalUnit, { color: colors.textMuted }]}>kcal</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  }}
                />
              </View>
            ) : null}
          </View>
        )}
      </Animated.View>
    </View>
  );
};

/* ── Styles ──────────────────────────────────────────── */
const s = StyleSheet.create({
  root: { flex: 1 },

  // Header
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  headerBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerBtnWide: { paddingHorizontal: 4, paddingVertical: 8, minWidth: 60, alignItems: 'flex-end' },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  headerBtnText: { fontSize: 15, fontWeight: '600' },

  // Search bar
  searchRow: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: 8 },
  searchInputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 14, paddingHorizontal: 14, height: 46 },
  searchInput: { flex: 1, fontSize: 16 },
  aiBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, marginLeft: 6 },
  aiBadgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  iconBtn: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },

  // Suggestions
  suggestList: { paddingHorizontal: spacing.lg, paddingBottom: 8 },
  suggestItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, marginBottom: 4 },
  suggestText: { fontSize: 15 },

  // Loader
  loaderWrap: { paddingVertical: 24, alignItems: 'center' },

  // Section headers
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.lg, marginBottom: 6 },
  sectionTitle: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },

  // Result cards
  resultCard: { flexDirection: 'row', marginHorizontal: spacing.lg, marginBottom: 8, borderRadius: 14, padding: 14 },
  resultBody: { flex: 1, marginRight: 12 },
  resultName: { fontSize: 15, fontWeight: '600', marginBottom: 3 },
  resultBrand: { fontSize: 12, fontWeight: '500', marginBottom: 4 },
  resultDesc: { fontSize: 12, marginBottom: 4 },
  resultCalCol: { alignItems: 'center', justifyContent: 'center' },
  resultCal: { fontSize: 20, fontWeight: '700' },
  resultCalUnit: { fontSize: 10, fontWeight: '500' },

  // Macro pills
  pillRow: { flexDirection: 'row', gap: 6 },
  macroPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  macroDot: { width: 5, height: 5, borderRadius: 3 },
  macroPillText: { fontSize: 11, fontWeight: '500' },

  // Scan prompt card (idle state)
  scanPromptCard: { flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing.lg, marginBottom: 16, borderRadius: 16, padding: 16, gap: 14 },
  scanIconWrap: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  scanPromptTitle: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  scanPromptSub: { fontSize: 13 },

  // Idle recent
  idleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, marginBottom: 8 },
  idleTitle: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  clearText: { fontSize: 13, fontWeight: '500' },
  recentCard: { flexDirection: 'row', marginHorizontal: spacing.lg, marginBottom: 6, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
  recentName: { fontSize: 14, fontWeight: '600' },
  recentDesc: { fontSize: 12, marginTop: 1 },
  recentCalCol: { alignItems: 'flex-end' },
  recentCal: { fontSize: 16, fontWeight: '700' },
  recentCalUnit: { fontSize: 10 },

  // Presets
  presetsSection: { paddingHorizontal: spacing.lg, paddingTop: 4 },
  presetMealHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  presetMealTitle: { fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  presetChip: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  presetChipText: { fontSize: 14, fontWeight: '600' },

  // Empty state
  emptyState: { alignItems: 'center', paddingTop: 48, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '600', marginTop: 12, marginBottom: 4 },
  emptySub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },

  // Scan overlay (full screen, camera only active here)
  scanOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000', zIndex: 10 },
  scanClose: { position: 'absolute', alignSelf: 'center', left: '50%', marginLeft: -28, width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  scanFrame: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  scanBrackets: { width: SW * 0.7, height: 140, position: 'relative', marginBottom: 24 },
  corner: { position: 'absolute', width: 28, height: 28, borderColor: 'rgba(255,255,255,0.9)' },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  scanHint: { color: 'rgba(255,255,255,0.75)', fontSize: 13, fontWeight: '500', textAlign: 'center' },
  statusPill: { position: 'absolute', bottom: '30%', flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.7)', paddingHorizontal: 18, paddingVertical: 11, borderRadius: 26 },
  statusText: { color: '#fff', fontWeight: '600', fontSize: 14 },

  // Permission denied
  noPermBg: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  noPermText: { color: 'rgba(255,255,255,0.55)', marginTop: 14, fontSize: 15, fontWeight: '500' },
  noPermBtn: { marginTop: 18, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.15)' },
  noPermBtnText: { color: '#fff', fontWeight: '600', fontSize: 15 },

  // Slide-up sheet
  sheet: { position: 'absolute', bottom: 0, left: 0, right: 0, height: SH * 0.88, zIndex: 20 },
  sheetInner: { flex: 1, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.12, shadowRadius: 16 },

  // Sheet internals
  handleRow: { alignItems: 'center', paddingTop: 10, paddingBottom: 4 },
  handle: { width: 36, height: 4, borderRadius: 2 },
  sheetBackRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 6, paddingBottom: 2 },
  sheetBackText: { fontSize: 16, fontWeight: '500', marginLeft: 4 },
  sheetTitle: { fontSize: 24, fontWeight: '700', paddingHorizontal: 20, paddingTop: 8, letterSpacing: -0.3 },
  sheetSub: { fontSize: 14, paddingHorizontal: 20, marginBottom: 12, lineHeight: 20 },

  // Macro preview
  macroPreview: { alignItems: 'center', paddingHorizontal: 20, paddingBottom: 12 },
  macroRingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginBottom: 8 },
  miniRingWrap: { alignItems: 'center', justifyContent: 'center' },
  miniRingPct: { position: 'absolute', fontSize: 13, fontWeight: '700' },
  previewCal: { fontSize: 30, fontWeight: '700', letterSpacing: -1 },
  previewCalUnit: { fontSize: 13, fontWeight: '500', marginTop: -2 },

  // Serving rows
  servingList: { flex: 1, paddingHorizontal: 16 },
  servingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 8, borderWidth: 1.5 },
  servingLabel: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  servingLabelText: { fontSize: 15, fontWeight: '500' },
  gramsTag: { fontSize: 13, fontWeight: '600', marginLeft: 6 },
  inputBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, minWidth: 52, borderWidth: 1.5 },
  inputText: { fontSize: 16, fontWeight: '700', minWidth: 32, paddingVertical: 0, textAlign: 'right' },
  inputSuffix: { fontSize: 14, fontWeight: '600', marginLeft: 2 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },

  // Confirm button
  confirmRow: { paddingHorizontal: 16, paddingTop: 8 },
  confirmBtn: { borderRadius: 28, paddingVertical: 16, alignItems: 'center' },
  confirmBtnText: { color: '#fff', fontSize: 17, fontWeight: '600' },

  // Variant list
  variantList: { paddingHorizontal: 16, paddingBottom: 40 },
});
