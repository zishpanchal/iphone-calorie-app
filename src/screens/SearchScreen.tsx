import React, { useState, useEffect, useMemo, useLayoutEffect, useRef, useCallback } from 'react';
import {
  View, Text, TextInput, StyleSheet, ScrollView,
  FlatList, TouchableOpacity, ActivityIndicator, Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { searchFood, searchVariants, getVariantLabel, scaleNutrition } from '../services/foodService';
import { smartSearchAI, smartVariantsAI, isAIConfigured, isOneHitQuery, oneHitSearchAI, aiQueryCompletion } from '../services/aiService';
import { preloadHistory, saveSearchQuery, saveLoggedFood, getMatchingHistory, getMatchingFrequentFoods } from '../services/searchHistoryService';
import { FoodItem, ServingOption, NutritionInfo, SearchResults, SuggestionItem } from '../types/food';
import { useFoodStore, type MealType } from '../store/foodStore';
import { useDebounce } from '../utils/useDebounce';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius, type ThemeColors } from '../utils/theme';
import { searchLog, summarizeFoods } from '../utils/debugLogger';
import { CameraTagReader } from '../components/CameraTagReader';

/** Merge history + AI suggestion layers into a single ordered list, max 8 items. */
const buildMergedSuggestions = (
  history: SuggestionItem[],
  ai: SuggestionItem[],
): SuggestionItem[] => {
  const hist = history.slice(0, 5);
  const aiSlots = Math.min(5, 8 - hist.length);
  return [...hist, ...(aiSlots > 0 ? ai.slice(0, aiSlots) : [])];
};

export const SearchScreen = ({ navigation }: any) => {
  const { colors, shadows, isDark } = useTheme();
  const s = useMemo(() => createStyles(colors, shadows, isDark), [colors, shadows, isDark]);

  const [query, setQuery] = useState('');
  const [commonResults, setCommonResults] = useState<FoodItem[]>([]);
  const [brandedResults, setBrandedResults] = useState<FoodItem[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const addFoodToLog = useFoodStore((state) => state.addFoodToLog);
  const addRecentFood = useFoodStore((state) => state.addRecentFood);
  const removeRecentFood = useFoodStore((state) => state.removeRecentFood);
  const recentFoods = useFoodStore((state) => state.recentFoods);
  const mealPresets = useFoodStore((state) => state.mealPresets);
  const goals = useFoodStore((state) => state.goals);

  // ── Variant picker state ───────────────────────────────────────────────
  const [selectedBase, setSelectedBase] = useState<FoodItem | null>(null);
  const [variants, setVariants] = useState<FoodItem[]>([]);

  // ── Serving size picker state ──────────────────────────────────────────
  const [servingFood, setServingFood] = useState<FoodItem | null>(null);
  const [selectedServing, setSelectedServing] = useState<ServingOption | null>(null);
  const [customGrams, setCustomGrams] = useState('');
  const [customQty, setCustomQty] = useState('');
  const [servingQty, setServingQty] = useState('1');
  const [keyboardVisible, setKeyboardVisible] = useState(true); // start true because autoFocus opens keyboard immediately
  const [cameraExpanded, setCameraExpanded] = useState(true); // camera starts expanded

  // Hide native header when inside sub-views; add presets icon when on main search
  useLayoutEffect(() => {
    const inSubView = !!(servingFood || selectedBase);
    navigation.setOptions({
      headerShown: !inSubView,
      headerRight: inSubView ? undefined : () => (
        <TouchableOpacity
          onPress={() => navigation.navigate('MealPresets')}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          activeOpacity={0.7}
        >
          <Text style={{ fontSize: 15, fontWeight: '600', color: colors.accent }}>
            Presets
          </Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, servingFood, selectedBase, colors]);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => {
      setKeyboardVisible(true);
      setCameraExpanded(false); // collapse camera when keyboard opens
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  /** Handle food found from camera barcode/label scan */
  const handleCameraFood = useCallback((food: FoodItem) => {
    // Go straight to serving picker with the scanned food
    setServingFood(food);
    setCustomGrams('');
    setCustomQty('');
    setServingQty('1');
    setSelectedServing(null);
    setCameraExpanded(false);
  }, []);

  const toggleCamera = useCallback(() => {
    setCameraExpanded((prev) => !prev);
    if (!cameraExpanded) Keyboard.dismiss();
  }, [cameraExpanded]);

  const debouncedQueryAI = useDebounce(query, 700);

  // Preload search history into in-memory cache on mount
  useEffect(() => { preloadHistory(); }, []);

  /** Log a food directly (no serving picker) */
  const handleAddFood = (food: FoodItem) => {
    addRecentFood(food);
    addFoodToLog({ ...food, loggedAt: new Date(), quantity: 1 });
    saveLoggedFood(food.name);
    navigation.goBack();
  };

  // ── Effect 1: instant history suggestions on every keystroke (0ms, synchronous) ──
  useEffect(() => {
    if (query.trim().length < 2) { setSuggestions([]); return; }
    const historyMatches = getMatchingHistory(query);
    const frequentMatches = getMatchingFrequentFoods(query);
    const seen = new Set<string>();
    const histItems: SuggestionItem[] = [];
    for (const q of [...historyMatches, ...frequentMatches]) {
      const key = q.toLowerCase();
      if (!seen.has(key) && histItems.length < 5) {
        seen.add(key);
        histItems.push({ type: 'history', query: q, icon: 'time-outline' });
      }
    }
    setSuggestions((prev) => buildMergedSuggestions(
      histItems,
      prev.filter((s) => s.type === 'ai-completion'),
    ));
  }, [query]);

  // ── Effect 2: Gemini AI query completion (700ms debounce) ────────────────────
  useEffect(() => {
    if (!isAIConfigured() || debouncedQueryAI.trim().length < 2) return;
    let cancelled = false;
    aiQueryCompletion(debouncedQueryAI).then((completions) => {
      if (cancelled || !completions.length) return;
      const aiItems: SuggestionItem[] = completions.map((q): SuggestionItem => ({
        type: 'ai-completion', query: q, icon: 'sparkles',
      }));
      setSuggestions((prev) => buildMergedSuggestions(
        prev.filter((s) => s.type === 'history'),
        aiItems,
      ));
    });
    return () => { cancelled = true; };
  }, [debouncedQueryAI]);

  const handleSearch = async (searchQuery?: string) => {
    const q = (searchQuery ?? query).trim();
    console.log(`[DEBUG] handleSearch called, q="${q}", searchQuery="${searchQuery}"`);
    if (!q) return;
    saveSearchQuery(q);
    const sid = searchLog.startSession(q);
    setLoading(true); setHasSearched(true); setSuggestions([]);
    Keyboard.dismiss();
    try {
      // ── One-hit wonder: specific queries with weight go straight to serving picker
      if (isAIConfigured() && isOneHitQuery(q)) {
        searchLog.info('handleSearch', 'Routing to oneHit path');
        const oneHit = await oneHitSearchAI(q);
        if (oneHit) {
          const { food, grams, count } = oneHit;
          searchLog.info('handleSearch', 'oneHit resolved', {
            food: food.name,
            grams,
            count,
            cal: food.nutrition.calories,
            servings: food.servings?.map(s => `${s.label}(${s.gramWeight}g)`) ?? [],
          });
          setServingFood(food);

          if (count > 0) {
            // Count-based query ("6 large eggs") → pre-fill quantity picker
            setCustomQty(String(count));
            setCustomGrams('');
          } else {
            // Weight-based query ("200g potatoes") → pre-fill grams picker
            setCustomGrams(String(grams));
            setCustomQty('');
          }

          setServingQty('1');
          setSelectedServing(null);
          searchLog.endSession(sid, 'success');
          setLoading(false);
          return;
        }
        // One-hit failed — fall through to normal search
        searchLog.info('handleSearch', 'oneHit failed, falling back to normal search');
      }

      // Use AI-curated search when configured, otherwise raw USDA/OFF
      const searchFn = isAIConfigured() ? 'smartSearchAI' : 'searchFood';
      searchLog.info('handleSearch', `Using ${searchFn}`);
      const search = isAIConfigured() ? smartSearchAI : searchFood;
      const { common, branded } = await search(q);
      searchLog.info('handleSearch', 'Final results', {
        common: summarizeFoods(common),
        branded: summarizeFoods(branded),
      });
      setCommonResults(common);
      setBrandedResults(branded);
      searchLog.endSession(sid, common.length + branded.length > 0 ? 'success' : 'empty');
    }
    catch (e) {
      searchLog.error('handleSearch', `Search failed: ${e}`);
      searchLog.endSession(sid, 'error');
    }
    finally { setLoading(false); }
  };

  const hasResults = commonResults.length > 0 || brandedResults.length > 0;

  const handleSuggestionTap = (sg: SuggestionItem) => {
    setQuery(sg.query);
    handleSearch(sg.query);
  };

  /** Tap a search result → fetch cooking variants for that base food */
  const handleResultTap = async (food: FoodItem) => {
    const sid = searchLog.startSession(`tap: ${food.name}`);
    // Show loading on the search screen FIRST — don't flip to variant picker yet
    setLoading(true);
    try {
      // Use AI-curated variants when configured
      const fnName = isAIConfigured() ? 'smartVariantsAI' : 'searchVariants';
      searchLog.info('handleResultTap', `Fetching variants via ${fnName}`, { source: food.source });
      const variantFn = isAIConfigured() ? smartVariantsAI : searchVariants;
      const v = await variantFn(food.name);
      // If no meaningful variants, go straight to serving picker
      if (v.length <= 1) {
        searchLog.info('handleResultTap', 'No variants, going to serving picker');
        handlePickServing(v[0] ?? food);
        searchLog.endSession(sid, 'success');
        return;
      }
      // We have variants — NOW switch to the variant picker
      searchLog.info('handleResultTap', `${v.length} variants found`, { variants: summarizeFoods(v) });
      setSelectedBase(food);
      setVariants(v);
      searchLog.endSession(sid, 'success');
    } catch (e) {
      searchLog.error('handleResultTap', `Variant fetch failed: ${e}`);
      handlePickServing(food);
      searchLog.endSession(sid, 'fallback');
    } finally {
      setLoading(false);
    }
  };

  /** Go back from variant picker to search results */
  const handleBackToResults = () => {
    setSelectedBase(null);
    setVariants([]);
  };

  /** Show serving picker for a food (from variant tap or direct add) */
  const handlePickServing = (food: FoodItem) => {
    // Build a clean display name: "Chicken Breast — Roasted" instead of raw USDA
    let cleanFood = food;
    if (selectedBase) {
      // AI variants already have clean method labels as their name
      const isAIVariant = food.source === 'ai';
      const method = isAIVariant ? food.name : getVariantLabel(food.name, selectedBase.name);
      const cleanName = method && method.toLowerCase() !== 'plain'
        ? `${selectedBase.name} — ${method}`
        : selectedBase.name;
      cleanFood = { ...food, name: cleanName };
    }
    setServingFood(cleanFood);
    setCustomGrams('');
    setCustomQty('');
    setServingQty('1');
    setSelectedServing(null);
  };

  /** Go back from serving picker to variant picker (or results) */
  const handleBackFromServing = () => {
    setServingFood(null);
    setSelectedServing(null);
    setCustomGrams('');
    setCustomQty('');
    setServingQty('1');
  };

  /**
   * Derive a primary countable unit from the first non-100g serving.
   * e.g. "1 egg" → { label: "egg", gramWeight: 50 }
   * Returns null when only weight-based servings exist.
   */
  const primaryUnit = useMemo(() => {
    if (!servingFood?.servings) return null;
    const unit = servingFood.servings.find((s) => {
      const l = s.label.toLowerCase();
      // Skip pure weight entries like "100 g", "1 oz"
      if (/^\d+\s*g$/i.test(l) || /\boz\b/i.test(l)) return false;
      return true;
    });
    if (!unit) return null;
    // Strip leading "1 " to get the unit name: "1 egg" → "egg"
    const name = unit.label.replace(/^1\s+/, '');
    return { label: name, gramWeight: unit.gramWeight };
  }, [servingFood]);

  /** Resolve the active gram weight: customQty > customGrams > preset × qty */
  const parsedQty = parseFloat(servingQty) || 0;
  const parsedCustomQty = parseFloat(customQty) || 0;
  const activeGrams = customQty.trim() && primaryUnit
    ? primaryUnit.gramWeight * parsedCustomQty
    : customGrams.trim()
      ? parseFloat(customGrams)
      : (selectedServing?.gramWeight ?? 0) * parsedQty;

  /** Confirm serving and log */
  const handleConfirmServing = () => {
    if (!servingFood || activeGrams <= 0) return;
    const scaled = scaleNutrition(servingFood.nutrition, activeGrams);
    let label: string;
    if (customQty.trim() && primaryUnit) {
      const qty = parsedCustomQty;
      const totalG = Math.round(primaryUnit.gramWeight * qty);
      label = qty === 1
        ? `1 ${primaryUnit.label} (${totalG}g)`
        : `${qty} × ${primaryUnit.label} (${totalG}g)`;
    } else if (selectedServing && !customGrams.trim()) {
      const qty = parsedQty;
      const totalG = Math.round(selectedServing.gramWeight * qty);
      label = qty === 1
        ? `${selectedServing.label} (${totalG}g)`
        : `${qty} × ${selectedServing.label} (${totalG}g)`;
    } else {
      label = `${Math.round(activeGrams)}g`;
    }
    const foodWithServing: FoodItem = {
      ...servingFood,
      nutrition: scaled,
      description: label,
    };
    addRecentFood(foodWithServing);
    addFoodToLog({ ...foodWithServing, loggedAt: new Date(), quantity: 1 });
    saveLoggedFood(servingFood.name);
    navigation.goBack();
  };

  return (
    <View style={s.container}>
      {/* ── Serving size picker (step 3) ────────────────────── */}
      {servingFood ? (
        <View style={s.variantContainer}>
          <TouchableOpacity style={s.backRow} onPress={handleBackFromServing} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={s.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={s.variantTitle}>Choose serving size</Text>
          <Text style={s.variantSub}>{servingFood.name}</Text>

          {/* Scaled macro preview with mini ring */}
          {activeGrams > 0 && (() => {
            const preview = scaleNutrition(servingFood.nutrition, activeGrams);
            const pctOfDaily = goals.calories > 0 ? Math.min(preview.calories / goals.calories, 1) : 0;
            const MINI = 72; const MINI_S = 8;
            const mr = (MINI - MINI_S) / 2;
            const mc = 2 * Math.PI * mr;
            const mf = mc * pctOfDaily;
            return (
              <View style={s.servingPreview}>
                <View style={s.servingRingRow}>
                  <View style={s.miniRingWrap}>
                    <Svg width={MINI} height={MINI}>
                      <Circle cx={MINI/2} cy={MINI/2} r={mr} stroke={colors.ringTrack} strokeWidth={MINI_S} fill="none" />
                      {mf > 0.5 && <Circle cx={MINI/2} cy={MINI/2} r={mr} stroke={colors.accent} strokeWidth={MINI_S} fill="none" strokeDasharray={`${mf} ${mc - mf}`} strokeDashoffset={0} strokeLinecap="round" transform={`rotate(-90 ${MINI/2} ${MINI/2})`} />}
                    </Svg>
                    <Text style={s.miniRingPct}>{Math.round(pctOfDaily * 100)}%</Text>
                  </View>
                  <View style={s.servingCalCol}>
                    <Text style={s.servingPreviewCal}>{preview.calories}</Text>
                    <Text style={s.servingPreviewUnit}>kcal</Text>
                  </View>
                </View>
                <View style={s.macroPills}>
                  <View style={s.pill}>
                    <View style={[s.pillDot, { backgroundColor: colors.protein }]} />
                    <Text style={s.pillText}>P {preview.protein}g</Text>
                  </View>
                  <View style={s.pill}>
                    <View style={[s.pillDot, { backgroundColor: colors.carbs }]} />
                    <Text style={s.pillText}>C {preview.carbs}g</Text>
                  </View>
                  <View style={s.pill}>
                    <View style={[s.pillDot, { backgroundColor: colors.fat }]} />
                    <Text style={s.pillText}>F {preview.fat}g</Text>
                  </View>
                </View>
              </View>
            );
          })()}

          {/* Serving options list */}
          <ScrollView style={s.servingList} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Custom quantity input — shown when a countable unit exists */}
            {primaryUnit && (
              <View style={[s.servingOption, customQty.trim() ? s.servingOptionActive : null]}>
                <TouchableOpacity
                  style={s.servingLabelRow}
                  onPress={() => { setSelectedServing(null); setCustomGrams(''); }}
                  activeOpacity={0.8}
                >
                  <Ionicons name="shuffle-outline" size={18} color={customQty.trim() ? colors.accent : colors.textMuted} style={{ marginRight: 8 }} />
                  <Text style={[s.servingLabel, customQty.trim() ? s.servingLabelActive : null]}>
                    {primaryUnit.label}
                  </Text>
                </TouchableOpacity>
                <View style={[s.inputBox, customQty.trim() ? s.inputBoxActive : null]}>
                  <TextInput
                    style={s.inputBoxText}
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    value={customQty}
                    onChangeText={(t) => { setCustomQty(t.replace(/[^0-9.]/g, '')); setCustomGrams(''); setSelectedServing(null); }}
                  />
                </View>
                {customQty.trim() ? (
                  <Text style={s.servingGramsActive}>{Math.round((parseFloat(customQty) || 0) * primaryUnit.gramWeight)}g</Text>
                ) : null}
              </View>
            )}

            {/* Custom gram input — always available */}
            <View style={[s.servingOption, customGrams.trim() ? s.servingOptionActive : null]}>
              <TouchableOpacity
                style={s.servingLabelRow}
                onPress={() => { setSelectedServing(null); setCustomQty(''); }}
                activeOpacity={0.8}
              >
                <Ionicons name="scale-outline" size={18} color={customGrams.trim() ? colors.accent : colors.textMuted} style={{ marginRight: 8 }} />
                <Text style={[s.servingLabel, customGrams.trim() ? s.servingLabelActive : null]}>Custom</Text>
              </TouchableOpacity>
              <View style={[s.inputBox, customGrams.trim() ? s.inputBoxActive : null]}>
                <TextInput
                  style={s.inputBoxText}
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={customGrams}
                  onChangeText={(t) => { setCustomGrams(t.replace(/[^0-9.]/g, '')); setCustomQty(''); setSelectedServing(null); }}
                />
                <Text style={[s.inputBoxSuffix, customGrams.trim() ? s.inputBoxSuffixActive : null]}>g</Text>
              </View>
            </View>

            {/* Preset serving options — each gets a ×N quantity stepper */}
            {(servingFood.servings ?? []).map((srv, i) => {
              const isActive = !customGrams.trim() && !customQty.trim() && selectedServing?.label === srv.label;
              return (
                <TouchableOpacity
                  key={`${srv.label}-${i}`}
                  style={[s.servingOption, isActive && s.servingOptionActive]}
                  onPress={() => { setSelectedServing(srv); setCustomGrams(''); setCustomQty(''); if (!isActive) setServingQty('1'); }}
                  activeOpacity={0.8}
                >
                  <View style={s.servingLabelRow}>
                    <Text style={[s.servingLabel, isActive && s.servingLabelActive]} numberOfLines={1}>
                      {srv.label}
                    </Text>
                  </View>
                  {isActive ? (
                    <View style={s.qtyStepperRow}>
                      <TouchableOpacity
                        style={s.qtyStepBtn}
                        onPress={() => { const n = Math.max(0.5, (parseFloat(servingQty) || 1) - 0.5); setServingQty(String(n)); }}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="remove" size={16} color={colors.accent} />
                      </TouchableOpacity>
                      <View style={[s.inputBox, s.inputBoxActive, { minWidth: 40 }]}>
                        <TextInput
                          style={[s.inputBoxText, { textAlign: 'center' }]}
                          keyboardType="decimal-pad"
                          value={servingQty}
                          onChangeText={(t) => setServingQty(t.replace(/[^0-9.]/g, ''))}
                          selectTextOnFocus
                        />
                      </View>
                      <TouchableOpacity
                        style={s.qtyStepBtn}
                        onPress={() => { const n = (parseFloat(servingQty) || 1) + 0.5; setServingQty(String(n)); }}
                        activeOpacity={0.6}
                      >
                        <Ionicons name="add" size={16} color={colors.accent} />
                      </TouchableOpacity>
                      <Text style={s.servingGramsActive}>{Math.round(srv.gramWeight * parsedQty)}g</Text>
                    </View>
                  ) : (
                    <Text style={s.servingGrams}>{srv.gramWeight}g</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Confirm button */}
          <View style={s.confirmRow}>
            <TouchableOpacity style={s.confirmBtn} onPress={handleConfirmServing} activeOpacity={0.85}>
              <Text style={s.confirmBtnText}>Add to log</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) :

      /* ── Variant picker (step 2) ─────────────────────────── */
      selectedBase ? (
        <View style={s.variantContainer}>
          <TouchableOpacity style={s.backRow} onPress={handleBackToResults} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={s.backText}>Back to results</Text>
          </TouchableOpacity>
          <Text style={s.variantTitle}>How was it prepared?</Text>
          <Text style={s.variantSub}>Select the preparation method for {selectedBase.name}</Text>

            <FlatList
              data={variants}
              keyExtractor={(item) => item.id}
              contentContainerStyle={s.listContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                // AI variants already have clean labels; USDA variants need extraction
                const label = item.source === 'ai'
                  ? item.name
                  : getVariantLabel(item.name, selectedBase.name);
                const servG = item.nutrition.servingWeightGrams;
                const isServing = item.source === 'ai' && !!servG && servG !== 100;
                const displayN = isServing ? scaleNutrition(item.nutrition, servG!) : item.nutrition;
                const calUnit = isServing ? 'kcal' : 'kcal/100g';
                return (
                  <TouchableOpacity style={s.card} onPress={() => handlePickServing(item)} activeOpacity={0.85}>
                    <View style={s.cardBody}>
                      <Text style={s.cardName}>{label}</Text>
                      {item.description ? <Text style={s.cardDesc}>{item.description}</Text> : null}
                      <View style={s.macroPills}>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.protein }]} />
                          <Text style={s.pillText}>{displayN.protein}g</Text>
                        </View>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.carbs }]} />
                          <Text style={s.pillText}>{displayN.carbs}g</Text>
                        </View>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.fat }]} />
                          <Text style={s.pillText}>{displayN.fat}g</Text>
                        </View>
                      </View>
                    </View>
                    <View style={s.cardCal}>
                      <Text style={s.cardCalVal}>{displayN.calories}</Text>
                      <Text style={s.cardCalUnit}>{calUnit}</Text>
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
        </View>
      ) : (
      /* ── Main search (step 1) ─────────────────────────────── */
      <>
      {/* Camera tag reader — barcode scanner + label capture */}
      <CameraTagReader
        onFoodFound={handleCameraFood}
        expanded={cameraExpanded}
        onToggle={toggleCamera}
      />

      <View style={s.searchRow}>
        <View style={s.inputWrap}>
          <Ionicons name="search" size={16} color={colors.textMuted} style={s.searchIcon} />
          <TextInput
            style={s.input}
            placeholder="Describe what you ate..."
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => handleSearch()}
            autoFocus
            returnKeyType="search"
          />
          {isAIConfigured() && (
            <View style={[s.aiBadge, { backgroundColor: colors.accent + '18' }]}>
              <Text style={[s.aiBadgeText, { color: colors.accent }]}>AI</Text>
            </View>
          )}
        </View>
        <TouchableOpacity style={s.searchBtn} onPress={() => handleSearch()} activeOpacity={0.85}>
          <Ionicons name="search" size={18} color="#fff" />
        </TouchableOpacity>
      </View>

      {suggestions.length > 0 && !loading && !hasResults && (
        <View style={s.suggestBox}>
          {suggestions.some((s) => s.type === 'history') && (
            <Text style={s.suggestSectionLabel}>Recent</Text>
          )}
          {suggestions.map((sg, i) => {
            const label = sg.query;
            const iconName = sg.type === 'history' ? 'time-outline' : 'sparkles';
            return (
              <React.Fragment key={`${sg.type}-${label}-${i}`}>
                {sg.type === 'ai-completion' &&
                  (i === 0 || suggestions[i - 1].type !== 'ai-completion') && (
                  <Text style={s.suggestSectionLabel}>Suggestions</Text>
                )}
                <TouchableOpacity
                  style={s.suggestItem}
                  onPress={() => handleSuggestionTap(sg)}
                  activeOpacity={0.7}
                >
                  <Ionicons name={iconName as any} size={14} color={colors.textMuted} />
                  <Text style={s.suggestText}>{label}</Text>
                </TouchableOpacity>
              </React.Fragment>
            );
          })}
        </View>
      )}

      {/* Recent foods */}
      {!hasSearched && !loading && query.length === 0 && recentFoods.length > 0 && (
        <View style={s.recentSection}>
          <View style={s.recentHeader}>
            <Text style={s.recentTitle}>Recent</Text>
            <TouchableOpacity onPress={() => useFoodStore.getState().clearRecentFoods()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={s.clearText}>Clear all</Text>
            </TouchableOpacity>
          </View>
          {recentFoods.slice(0, 8).map((food) => (
            <View key={food.id} style={s.card}>
              <TouchableOpacity style={s.cardBody} onPress={() => handlePickServing(food)} activeOpacity={0.85}>
                <Text style={s.cardName}>{food.name}</Text>
                {food.description ? <Text style={s.cardDesc}>{food.description}</Text> : null}
              </TouchableOpacity>
              <View style={s.cardCal}>
                <Text style={s.cardCalVal}>{food.nutrition.calories}</Text>
                <Text style={s.cardCalUnit}>kcal</Text>
              </View>
              <TouchableOpacity
                onPress={() => removeRecentFood(food.id)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={s.deleteRecentBtn}
              >
                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {/* Meal presets quick-add */}
      {!hasSearched && !loading && query.length === 0 && (
        <View style={s.presetsSection}>
          {(['breakfast', 'lunch', 'dinner'] as MealType[]).map((meal) => {
            const foods = mealPresets[meal];
            if (foods.length === 0) return null;
            const icon = meal === 'breakfast' ? 'sunny-outline' : meal === 'lunch' ? 'restaurant-outline' : 'moon-outline';
            const label = meal.charAt(0).toUpperCase() + meal.slice(1);
            return (
              <View key={meal} style={s.presetGroup}>
                <View style={s.presetHeader}>
                  <Ionicons name={icon as any} size={16} color={colors.textMuted} />
                  <Text style={s.presetTitle}>{label}</Text>
                </View>
                {foods.map((food) => (
                  <TouchableOpacity
                    key={food.id}
                    style={[s.presetCard, { backgroundColor: colors.card }, shadows.card]}
                    onPress={() => handlePickServing(food)}
                    activeOpacity={0.8}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[s.presetFoodName, { color: colors.textPrimary }]}>{food.name}</Text>
                      <Text style={[s.presetFoodMacros, { color: colors.textMuted }]}>
                        {food.nutrition.calories} kcal
                      </Text>
                    </View>
                    <Ionicons name="add-circle" size={22} color={colors.accent} />
                  </TouchableOpacity>
                ))}
              </View>
            );
          })}
        </View>
      )}

      {loading ? (
        <View style={s.loaderWrap}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : hasResults ? (
        <ScrollView
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Common section ─────────────────────────────── */}
          {commonResults.length > 0 && (
            <>
              <View style={s.sectionHeader}>
                <Ionicons name="leaf-outline" size={14} color={colors.textMuted} />
                <Text style={s.sectionTitle}>Common</Text>
              </View>
              {commonResults.map((item) => {
                const servG = item.nutrition.servingWeightGrams;
                const isServing = item.source === 'ai' && !!servG && servG !== 100;
                const displayN = isServing ? scaleNutrition(item.nutrition, servG!) : item.nutrition;
                const calUnit = isServing ? 'kcal' : 'kcal/100g';
                return (
                  <TouchableOpacity key={item.id} style={s.card} onPress={() => handleResultTap(item)} activeOpacity={0.85}>
                    <View style={s.cardBody}>
                      <Text style={s.cardName}>{item.name}</Text>
                      {item.description ? <Text style={s.cardDesc}>{item.description}</Text> : null}
                      <View style={s.macroPills}>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.protein }]} />
                          <Text style={s.pillText}>{displayN.protein}g</Text>
                        </View>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.carbs }]} />
                          <Text style={s.pillText}>{displayN.carbs}g</Text>
                        </View>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.fat }]} />
                          <Text style={s.pillText}>{displayN.fat}g</Text>
                        </View>
                      </View>
                    </View>
                    <View style={s.cardCal}>
                      <Text style={s.cardCalVal}>{displayN.calories}</Text>
                      <Text style={s.cardCalUnit}>{calUnit}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </>
          )}

          {/* ── Branded section ────────────────────────────── */}
          {brandedResults.length > 0 && (
            <>
              <View style={s.sectionHeader}>
                <Ionicons name="pricetag-outline" size={14} color={colors.textMuted} />
                <Text style={s.sectionTitle}>Branded</Text>
              </View>
              {brandedResults.map((item) => {
                const servG = item.nutrition.servingWeightGrams;
                const isServing = item.source === 'ai' && !!servG && servG !== 100;
                const displayN = isServing ? scaleNutrition(item.nutrition, servG!) : item.nutrition;
                const calUnit = isServing ? 'kcal' : 'kcal/100g';
                return (
                  <TouchableOpacity key={item.id} style={s.card} onPress={() => handleResultTap(item)} activeOpacity={0.85}>
                    <View style={s.cardBody}>
                      <Text style={s.cardName}>{item.name}</Text>
                      {item.brandName ? (
                        <Text style={s.brandTag}>{item.brandName}</Text>
                      ) : item.description ? (
                        <Text style={s.cardDesc}>{item.description}</Text>
                      ) : null}
                      <View style={s.macroPills}>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.protein }]} />
                          <Text style={s.pillText}>{displayN.protein}g</Text>
                        </View>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.carbs }]} />
                          <Text style={s.pillText}>{displayN.carbs}g</Text>
                        </View>
                        <View style={s.pill}>
                          <View style={[s.pillDot, { backgroundColor: colors.fat }]} />
                          <Text style={s.pillText}>{displayN.fat}g</Text>
                        </View>
                      </View>
                    </View>
                    <View style={s.cardCal}>
                      <Text style={s.cardCalVal}>{displayN.calories}</Text>
                      <Text style={s.cardCalUnit}>{calUnit}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </>
          )}
        </ScrollView>
      ) : (
        !keyboardVisible && (
          <View style={s.emptyStateFull}>
            {hasSearched ? (
              <>
                <View style={s.emptyIconWrap}>
                  <Ionicons name="search-outline" size={32} color={colors.textMuted} />
                </View>
                <Text style={s.emptyTitle}>No results found</Text>
                <Text style={s.emptySub}>Try rephrasing — e.g. "grilled chicken salad"</Text>
              </>
            ) : (
              <>
                <View style={[s.emptyIconWrap, { backgroundColor: colors.accent + '15' }]}>
                  <Ionicons name="sparkles" size={32} color={colors.accent} />
                </View>
                <Text style={s.emptyTitle}>AI-powered search</Text>
                <Text style={s.emptySub}>Describe your meal naturally — "a bowl of oatmeal with banana and honey"</Text>
              </>
            )}
          </View>
        )
      )}
      </>
      )}
    </View>
  );
};

/* ── Dynamic style factory ──────────────────────────── */
const createStyles = (colors: ThemeColors, shadows: any, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },

    searchRow: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, gap: spacing.sm },
    inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingHorizontal: spacing.md, height: 48, borderWidth: 1, borderColor: colors.separator },
    searchIcon: { marginRight: spacing.sm },
    input: { flex: 1, fontSize: 16, color: colors.textPrimary, fontWeight: '400' },
    aiBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginLeft: spacing.xs },
    aiBadgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
    searchBtn: { width: 48, height: 48, borderRadius: radius.lg, overflow: 'hidden' as const, backgroundColor: colors.accent, alignItems: 'center' as const, justifyContent: 'center' as const },
    searchBtnBlur: { flex: 1, borderRadius: radius.lg, overflow: 'hidden' as const },
    searchBtnGlass: { flex: 1, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: colors.accent },
    searchBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },

    suggestBox: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
    suggestSectionLabel: { fontSize: 11, fontWeight: '600' as const, color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: 0.8, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4 },
    suggestItem: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing.sm, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: colors.card, borderRadius: radius.md, marginBottom: 4, borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator },
    suggestText: { fontSize: 15, color: colors.textPrimary, fontWeight: '400' },

    recentSection: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
    recentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
    recentTitle: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: 0.8 },
    clearText: { fontSize: 13, fontWeight: '500', color: colors.accent },
    deleteRecentBtn: { paddingLeft: spacing.sm, justifyContent: 'center' },

    presetsSection: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
    presetGroup: { marginBottom: spacing.md },
    presetHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.sm },
    presetTitle: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: 0.8 },
    presetCard: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.xs, borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator },
    presetFoodName: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
    presetFoodMacros: { fontSize: 12, fontWeight: '400' },

    loaderWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },

    listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, flexGrow: 1 },

    card: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.sm, borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator },
    cardBody: { flex: 1, marginRight: spacing.md },
    cardName: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 4 },
    cardDesc: { fontSize: 13, color: colors.textSecondary, marginBottom: spacing.sm, fontWeight: '400' },
    macroPills: { flexDirection: 'row', gap: 6 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : colors.cardLight, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm },
    pillDot: { width: 5, height: 5, borderRadius: 3 },
    pillText: { fontSize: 11, fontWeight: '500', color: colors.textSecondary },
    cardCal: { alignItems: 'center', justifyContent: 'center' },
    cardCalVal: { fontSize: 20, fontWeight: '700', color: colors.accent },
    cardCalUnit: { fontSize: 10, fontWeight: '500', color: colors.textMuted },

    sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm, marginBottom: spacing.sm },
    sectionTitle: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: 0.8 },
    brandTag: { fontSize: 12, fontWeight: '500', color: colors.accent, marginBottom: spacing.sm },

    emptyStateFull: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: spacing.xxl },
    emptyIconWrap: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md, borderWidth: isDark ? 0 : 1, borderColor: colors.separator },
    emptyTitle: { fontSize: 17, fontWeight: '600', color: colors.textSecondary, marginBottom: spacing.xs },
    emptySub: { fontSize: 14, fontWeight: '400', color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing.xl },

    // Variant picker styles
    variantContainer: { flex: 1 },
    backRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md + spacing.xxl, paddingBottom: spacing.xs },
    backText: { fontSize: 16, color: colors.accent, fontWeight: '500' },
    variantTitle: { fontSize: 24, fontWeight: '700', color: colors.textPrimary, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, letterSpacing: -0.3 },
    variantSub: { fontSize: 14, fontWeight: '400', color: colors.textSecondary, paddingHorizontal: spacing.lg, marginBottom: spacing.md, lineHeight: 20 },

    // Serving picker styles
    servingPreview: { alignItems: 'center' as const, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
    servingRingRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: spacing.md, marginBottom: spacing.sm },
    miniRingWrap: { alignItems: 'center' as const, justifyContent: 'center' as const },
    miniRingPct: { position: 'absolute' as const, fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    servingCalCol: { alignItems: 'flex-start' as const },
    servingPreviewCal: { fontSize: 30, fontWeight: '700', color: colors.accent, letterSpacing: -1 },
    servingPreviewUnit: { fontSize: 13, fontWeight: '500', color: colors.textMuted, marginTop: -2 },
    servingList: { flex: 1, paddingHorizontal: spacing.lg },
    servingOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: spacing.lg, marginBottom: spacing.sm, borderWidth: 1.5, borderColor: colors.separator },
    servingOptionActive: { borderColor: colors.accent, backgroundColor: isDark ? 'rgba(0, 82, 255, 0.06)' : 'rgba(0, 82, 255, 0.04)' },
    servingLabelRow: { flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: spacing.sm },
    servingLabel: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
    servingLabelActive: { color: colors.accent, fontWeight: '600' },
    servingGrams: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
    servingGramsActive: { fontSize: 14, fontWeight: '600', color: colors.accent, marginLeft: 6 },

    // Rounded input boxes
    inputBox: { flexDirection: 'row' as const, alignItems: 'center' as const, backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : colors.cardLight, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 4, minWidth: 52, borderWidth: 1.5, borderColor: 'transparent' },
    inputBoxActive: { borderColor: colors.accent + '40', backgroundColor: isDark ? 'rgba(0, 82, 255, 0.06)' : 'rgba(0, 82, 255, 0.04)' },
    inputBoxText: { fontSize: 16, fontWeight: '700', color: colors.accent, minWidth: 32, paddingVertical: 0, textAlign: 'right' as const },
    inputBoxSuffix: { fontSize: 14, fontWeight: '600', color: colors.textMuted, marginLeft: 2 },
    inputBoxSuffixActive: { color: colors.accent },

    // Quantity stepper
    qtyStepperRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 },
    qtyStepBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: isDark ? 'rgba(0, 82, 255, 0.12)' : 'rgba(0, 82, 255, 0.08)', alignItems: 'center' as const, justifyContent: 'center' as const },

    confirmRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
    confirmBtn: { backgroundColor: colors.accent, borderRadius: radius.full, paddingVertical: 16, alignItems: 'center' },
    confirmBtnText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  });
