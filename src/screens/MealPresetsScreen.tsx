import React, { useState, useMemo, useLayoutEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  TextInput, ScrollView, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle } from 'react-native-svg';
import { useFoodStore, type MealType } from '../store/foodStore';
import { searchFood, searchVariants, getVariantLabel, scaleNutrition } from '../services/foodService';
import { FoodItem, ServingOption } from '../types/food';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius, type ThemeColors } from '../utils/theme';

const MEALS: { key: MealType; label: string; icon: string }[] = [
  { key: 'breakfast', label: 'Breakfast', icon: 'sunny-outline' },
  { key: 'lunch', label: 'Lunch', icon: 'restaurant-outline' },
  { key: 'dinner', label: 'Dinner', icon: 'moon-outline' },
];

export const MealPresetsScreen = ({ navigation }: any) => {
  const { colors, shadows } = useTheme();
  const mealPresets = useFoodStore((s) => s.mealPresets);
  const addFoodToPreset = useFoodStore((s) => s.addFoodToPreset);
  const removeFoodFromPreset = useFoodStore((s) => s.removeFoodFromPreset);
  const goals = useFoodStore((s) => s.goals);

  const [activeMeal, setActiveMeal] = useState<MealType>('breakfast');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FoodItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [showSearch, setShowSearch] = useState(false);

  // ── Variant picker state ───────────────────────────────────────────────
  const [selectedBase, setSelectedBase] = useState<FoodItem | null>(null);
  const [variants, setVariants] = useState<FoodItem[]>([]);
  const [loadingVariants, setLoadingVariants] = useState(false);

  // ── Serving size picker state ──────────────────────────────────────────
  const [servingFood, setServingFood] = useState<FoodItem | null>(null);
  const [selectedServing, setSelectedServing] = useState<ServingOption | null>(null);
  const [customGrams, setCustomGrams] = useState('');
  const [customQty, setCustomQty] = useState('');
  const [servingQty, setServingQty] = useState('1');

  const presetFoods = mealPresets[activeMeal];

  // Hide native header when inside sub-views (variant/serving picker)
  useLayoutEffect(() => {
    const inSubView = !!(servingFood || selectedBase);
    navigation.setOptions({ headerShown: !inSubView });
  }, [navigation, servingFood, selectedBase]);

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const { common, branded } = await searchFood(searchQuery);
      setSearchResults([...common, ...branded]);
    } catch { setSearchResults([]); }
    finally { setSearching(false); }
  };

  /** Tap a search result → fetch cooking variants */
  const handleResultTap = async (food: FoodItem) => {
    setLoadingVariants(true);
    try {
      const v = await searchVariants(food.name);
      if (v.length <= 1) {
        handlePickServing(v[0] ?? food, food);
        return;
      }
      setSelectedBase(food);
      setVariants(v);
    } catch {
      handlePickServing(food, null);
    } finally {
      setLoadingVariants(false);
    }
  };

  /** Go back from variant picker to search results */
  const handleBackToResults = () => {
    setSelectedBase(null);
    setVariants([]);
  };

  /** Show serving picker for a food */
  const handlePickServing = (food: FoodItem, base: FoodItem | null) => {
    let cleanFood = food;
    const actualBase = base ?? selectedBase;
    if (actualBase) {
      const method = getVariantLabel(food.name, actualBase.name);
      const cleanName = method && method.toLowerCase() !== 'plain'
        ? `${actualBase.name} — ${method}`
        : actualBase.name;
      cleanFood = { ...food, name: cleanName };
    }
    setServingFood(cleanFood);
    setCustomGrams('');
    setCustomQty('');
    setServingQty('1');
    setSelectedServing(null);
  };

  /** Go back from serving picker */
  const handleBackFromServing = () => {
    setServingFood(null);
    setSelectedServing(null);
    setCustomGrams('');
    setCustomQty('');
    setServingQty('1');
  };

  /** Derive a primary countable unit from the first non-100g serving */
  const primaryUnit = useMemo(() => {
    if (!servingFood?.servings) return null;
    const unit = servingFood.servings.find((sv) => {
      const l = sv.label.toLowerCase();
      if (/^\d+\s*g$/i.test(l) || /\boz\b/i.test(l)) return false;
      return true;
    });
    if (!unit) return null;
    const name = unit.label.replace(/^1\s+/, '');
    return { label: name, gramWeight: unit.gramWeight };
  }, [servingFood]);

  const parsedQty = parseFloat(servingQty) || 0;
  const parsedCustomQty = parseFloat(customQty) || 0;
  const activeGrams = customQty.trim() && primaryUnit
    ? primaryUnit.gramWeight * parsedCustomQty
    : customGrams.trim()
      ? parseFloat(customGrams)
      : (selectedServing?.gramWeight ?? 0) * parsedQty;

  /** Confirm serving and add to preset */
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
    addFoodToPreset(activeMeal, foodWithServing);
    // Reset all picker state
    setServingFood(null);
    setSelectedBase(null);
    setVariants([]);
    setShowSearch(false);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleRemove = (foodId: string) => {
    removeFoodFromPreset(activeMeal, foodId);
  };

  const s = useMemo(() => createStyles(colors, shadows), [colors, shadows]);

  /** Mini ring constants */
  const MINI = 72;
  const MINI_S = 8;
  const miniR = (MINI - MINI_S) / 2;
  const miniC = 2 * Math.PI * miniR;

  return (
    <View style={[s.container, { backgroundColor: colors.bg }]}>
      {/* ── Serving size picker ──────────────────────────────── */}
      {servingFood ? (
        <View style={s.subContainer}>
          <TouchableOpacity style={s.backRow} onPress={handleBackFromServing} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={s.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={s.subTitle}>Choose serving size</Text>
          <Text style={s.subSub}>Select the amount for {servingFood.name}</Text>

          {/* Scaled macro preview with mini ring */}
          {activeGrams > 0 && (() => {
            const preview = scaleNutrition(servingFood.nutrition, activeGrams);
            const pctOfDaily = goals.calories > 0 ? Math.min(preview.calories / goals.calories, 1) : 0;
            const mf = miniC * pctOfDaily;
            return (
              <View style={s.servingPreview}>
                <View style={s.servingRingRow}>
                  <View style={s.miniRingWrap}>
                    <Svg width={MINI} height={MINI}>
                      <Circle cx={MINI/2} cy={MINI/2} r={miniR} stroke={colors.ringTrack} strokeWidth={MINI_S} fill="none" />
                      {mf > 0.5 && <Circle cx={MINI/2} cy={MINI/2} r={miniR} stroke={colors.accent} strokeWidth={MINI_S} fill="none" strokeDasharray={`${mf} ${miniC - mf}`} strokeDashoffset={0} strokeLinecap="round" transform={`rotate(-90 ${MINI/2} ${MINI/2})`} />}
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

          <ScrollView style={s.servingList} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Custom quantity input */}
            {primaryUnit && (
              <TouchableOpacity
                style={[s.servingOption, s.customGramRow, customQty.trim() ? s.servingOptionActive : null]}
                onPress={() => { setSelectedServing(null); setCustomGrams(''); }}
                activeOpacity={1}
              >
                <Text style={[s.servingLabel, customQty.trim() ? s.servingLabelActive : null]}>
                  {primaryUnit.label}
                </Text>
                <View style={s.customInputWrap}>
                  <TextInput
                    style={s.customInput}
                    placeholder="0"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    value={customQty}
                    onChangeText={(t) => { setCustomQty(t.replace(/[^0-9.]/g, '')); setCustomGrams(''); setSelectedServing(null); }}
                  />
                </View>
              </TouchableOpacity>
            )}

            {/* Custom gram input */}
            <TouchableOpacity
              style={[s.servingOption, s.customGramRow, customGrams.trim() ? s.servingOptionActive : null]}
              onPress={() => { setSelectedServing(null); setCustomQty(''); }}
              activeOpacity={1}
            >
              <Text style={[s.servingLabel, customGrams.trim() ? s.servingLabelActive : null]}>Grams</Text>
              <View style={s.customInputWrap}>
                <TextInput
                  style={s.customInput}
                  placeholder="0"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="decimal-pad"
                  value={customGrams}
                  onChangeText={(t) => { setCustomGrams(t.replace(/[^0-9.]/g, '')); setCustomQty(''); setSelectedServing(null); }}
                />
                <Text style={[s.servingGrams, customGrams.trim() ? s.servingGramsActive : null]}>g</Text>
              </View>
            </TouchableOpacity>

            {/* Preset serving options */}
            {(servingFood.servings ?? []).map((srv, i) => {
              const isActive = !customGrams.trim() && selectedServing?.label === srv.label;
              return (
                <TouchableOpacity
                  key={`${srv.label}-${i}`}
                  style={[s.servingOption, isActive && s.servingOptionActive]}
                  onPress={() => { setSelectedServing(srv); setCustomGrams(''); if (!isActive) setServingQty('1'); }}
                  activeOpacity={0.8}
                >
                  <View style={s.servingLabelRow}>
                    {isActive ? (
                      <View style={s.qtyInputWrap}>
                        <TextInput
                          style={s.qtyInput}
                          keyboardType="decimal-pad"
                          value={servingQty}
                          onChangeText={(t) => setServingQty(t.replace(/[^0-9.]/g, ''))}
                          selectTextOnFocus
                        />
                        <Text style={s.qtyTimes}>×</Text>
                      </View>
                    ) : null}
                    <Text style={[s.servingLabel, isActive && s.servingLabelActive]} numberOfLines={1}>
                      {srv.label}
                    </Text>
                  </View>
                  <Text style={[s.servingGrams, isActive && s.servingGramsActive]}>
                    {isActive ? `${Math.round(srv.gramWeight * parsedQty)}g` : `${srv.gramWeight}g`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={s.confirmRow}>
            <TouchableOpacity style={s.confirmBtn} onPress={handleConfirmServing} activeOpacity={0.85}>
              <Text style={s.confirmBtnText}>Add to {activeMeal}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) :

      /* ── Variant picker ────────────────────────────────────── */
      selectedBase ? (
        <View style={s.subContainer}>
          <TouchableOpacity style={s.backRow} onPress={handleBackToResults} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={22} color={colors.accent} />
            <Text style={s.backText}>Back to results</Text>
          </TouchableOpacity>
          <Text style={s.subTitle}>How was it prepared?</Text>
          <Text style={s.subSub}>Select the preparation method for {selectedBase.name}</Text>

          <FlatList
            data={variants}
            keyExtractor={(item) => item.id}
            contentContainerStyle={s.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const label = getVariantLabel(item.name, selectedBase.name);
              return (
                <TouchableOpacity style={[s.foodCard, shadows.card]} onPress={() => handlePickServing(item, selectedBase)} activeOpacity={0.85}>
                  <View style={s.foodCardBody}>
                    <Text style={s.foodCardName}>{label}</Text>
                    <View style={s.macroPills}>
                      <View style={s.pill}>
                        <View style={[s.pillDot, { backgroundColor: colors.protein }]} />
                        <Text style={s.pillText}>{item.nutrition.protein}g</Text>
                      </View>
                      <View style={s.pill}>
                        <View style={[s.pillDot, { backgroundColor: colors.carbs }]} />
                        <Text style={s.pillText}>{item.nutrition.carbs}g</Text>
                      </View>
                      <View style={s.pill}>
                        <View style={[s.pillDot, { backgroundColor: colors.fat }]} />
                        <Text style={s.pillText}>{item.nutrition.fat}g</Text>
                      </View>
                    </View>
                  </View>
                  <View style={s.foodCardCal}>
                    <Text style={s.foodCardCalVal}>{item.nutrition.calories}</Text>
                    <Text style={s.foodCardCalUnit}>kcal</Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      ) : (

      /* ── Main preset screen ────────────────────────────────── */
      <>
      {/* Meal tabs */}
      <View style={s.tabRow}>
        {MEALS.map((m) => {
          const active = m.key === activeMeal;
          return (
            <TouchableOpacity
              key={m.key}
              style={[s.tab, active && { backgroundColor: colors.accent }]}
              onPress={() => { setActiveMeal(m.key); setShowSearch(false); }}
              activeOpacity={0.8}
            >
              <Ionicons
                name={m.icon as any}
                size={18}
                color={active ? '#fff' : colors.textMuted}
              />
              <Text style={[s.tabText, active && s.tabTextActive]}>{m.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Current preset foods */}
      <ScrollView style={s.content} contentContainerStyle={s.scrollContent}>
        {presetFoods.length === 0 && !showSearch && (
          <View style={s.emptyState}>
            <View style={s.emptyIconWrap}>
              <Ionicons name="add-circle-outline" size={32} color={colors.textMuted} />
            </View>
            <Text style={[s.emptyTitle, { color: colors.textSecondary }]}>
              No {activeMeal} presets
            </Text>
            <Text style={[s.emptySub, { color: colors.textMuted }]}>
              Add foods you usually eat for {activeMeal}
            </Text>
          </View>
        )}

        {presetFoods.map((food) => (
          <View key={food.id} style={[s.card, shadows.card]}>
            <View style={[s.cardAccent, { backgroundColor: colors.accent }]} />
            <View style={s.cardBody}>
              <Text style={[s.cardName, { color: colors.textPrimary }]}>{food.name}</Text>
              <Text style={[s.cardCal, { color: colors.textMuted }]}>
                {food.nutrition.calories} kcal · P{food.nutrition.protein}g · C{food.nutrition.carbs}g · F{food.nutrition.fat}g
              </Text>
              {food.description ? (
                <Text style={[s.cardServing, { color: colors.textMuted }]}>{food.description}</Text>
              ) : null}
            </View>
            <TouchableOpacity onPress={() => handleRemove(food.id)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close-circle" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        ))}

        {/* Add food search */}
        {showSearch ? (
          <View style={s.searchSection}>
            <View style={[s.searchRow, shadows.card]}>
              <TextInput
                style={[s.searchInput, { color: colors.textPrimary, backgroundColor: colors.card }]}
                placeholder={`Search food for ${activeMeal}...`}
                placeholderTextColor={colors.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={handleSearch}
                autoFocus
                returnKeyType="search"
              />
              <TouchableOpacity style={[s.searchBtn, { backgroundColor: colors.accent }]} onPress={handleSearch}>
                <Ionicons name="search" size={18} color="#fff" />
              </TouchableOpacity>
            </View>

            {(searching || loadingVariants) && (
              <View style={s.loaderWrap}>
                <ActivityIndicator size="large" color={colors.accent} />
              </View>
            )}

            {!searching && !loadingVariants && searchResults.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[s.resultCard, { backgroundColor: colors.card }, shadows.card]}
                onPress={() => handleResultTap(item)}
                activeOpacity={0.8}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[s.resultName, { color: colors.textPrimary }]}>{item.name}</Text>
                  <Text style={[s.resultMacros, { color: colors.textMuted }]}>
                    {item.nutrition.calories} kcal · P{item.nutrition.protein}g · C{item.nutrition.carbs}g · F{item.nutrition.fat}g
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <TouchableOpacity
            style={[s.addBtn, { backgroundColor: colors.cardLight }]}
            onPress={() => setShowSearch(true)}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={20} color={colors.accent} />
            <Text style={[s.addBtnText, { color: colors.accent }]}>Add food to {activeMeal}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
      </>
      )}
    </View>
  );
};

const createStyles = (colors: ThemeColors, shadows: any) =>
  StyleSheet.create({
    container: { flex: 1 },

    /* ── Sub-views (variant + serving pickers) ──────────────── */
    subContainer: { flex: 1 },
    backRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md + spacing.xxl, paddingBottom: spacing.xs },
    backText: { fontSize: 16, color: colors.accent, fontWeight: '500' },
    subTitle: { fontSize: 24, fontWeight: '700', color: colors.textPrimary, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, letterSpacing: -0.3 },
    subSub: { fontSize: 14, fontWeight: '400', color: colors.textSecondary, paddingHorizontal: spacing.lg, marginBottom: spacing.md, lineHeight: 20 },

    macroPills: { flexDirection: 'row', gap: 6 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.cardLight, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm },
    pillDot: { width: 5, height: 5, borderRadius: 3 },
    pillText: { fontSize: 11, fontWeight: '500', color: colors.textSecondary },

    /* ── Food cards (variant picker / results) ──────────────── */
    listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, flexGrow: 1 },
    foodCard: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.separator },
    foodCardBody: { flex: 1, marginRight: spacing.md },
    foodCardName: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 4 },
    foodCardCal: { alignItems: 'center', justifyContent: 'center' },
    foodCardCalVal: { fontSize: 20, fontWeight: '700', color: colors.accent },
    foodCardCalUnit: { fontSize: 10, fontWeight: '500', color: colors.textMuted },

    /* ── Serving picker ─────────────────────────────────────── */
    servingPreview: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
    servingRingRow: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'center' as const, gap: spacing.md, marginBottom: spacing.sm },
    miniRingWrap: { alignItems: 'center' as const, justifyContent: 'center' as const },
    miniRingPct: { position: 'absolute' as const, fontSize: 13, fontWeight: '700', color: colors.textPrimary },
    servingCalCol: { alignItems: 'flex-start' as const },
    servingPreviewCal: { fontSize: 30, fontWeight: '700', color: colors.accent, letterSpacing: -1 },
    servingPreviewUnit: { fontSize: 13, fontWeight: '500', color: colors.textMuted, marginTop: -2 },
    servingList: { flex: 1, paddingHorizontal: spacing.lg },
    servingOption: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, paddingVertical: 14, paddingHorizontal: spacing.lg, marginBottom: spacing.sm, borderWidth: 1.5, borderColor: colors.separator },
    servingOptionActive: { borderColor: colors.accent, backgroundColor: 'rgba(0, 82, 255, 0.04)' },
    servingLabelRow: { flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: spacing.sm },
    servingLabel: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.textPrimary },
    servingLabelActive: { color: colors.accent, fontWeight: '600' },
    servingGrams: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
    servingGramsActive: { color: colors.accent },
    qtyInputWrap: { flexDirection: 'row', alignItems: 'center', marginRight: 6 },
    qtyInput: { fontSize: 16, fontWeight: '700', color: colors.accent, textAlign: 'center', minWidth: 32, paddingVertical: 0, borderBottomWidth: 1.5, borderBottomColor: colors.accent },
    qtyTimes: { fontSize: 15, fontWeight: '600', color: colors.accent, marginLeft: 2, marginRight: 4 },
    confirmRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
    confirmBtn: { backgroundColor: colors.accent, borderRadius: radius.full, paddingVertical: 16, alignItems: 'center' },
    confirmBtnText: { color: '#fff', fontSize: 17, fontWeight: '600' },
    customGramRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    customInputWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    customInput: { fontSize: 16, fontWeight: '600', color: colors.accent, textAlign: 'right', minWidth: 48, paddingVertical: 0, borderBottomWidth: 1, borderBottomColor: colors.accent },

    loaderWrap: { alignItems: 'center', paddingVertical: spacing.xl },

    /* ── Main preset screen ─────────────────────────────────── */
    tabRow: {
      flexDirection: 'row', paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm, paddingBottom: spacing.md, gap: spacing.sm,
    },
    tab: {
      flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
      gap: 6, paddingVertical: 10, borderRadius: radius.full,
      backgroundColor: colors.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    tabText: { fontSize: 14, fontWeight: '500', color: colors.textMuted },
    tabTextActive: { color: '#fff', fontWeight: '600' },
    content: { flex: 1 },
    scrollContent: { padding: spacing.lg, paddingTop: 0 },
    emptyState: { alignItems: 'center', paddingVertical: spacing.xxl },
    emptyIconWrap: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.card, alignItems: 'center' as const, justifyContent: 'center' as const, marginBottom: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.separator },
    emptyTitle: { fontSize: 16, fontWeight: '600', marginTop: spacing.xs },
    emptySub: { fontSize: 13, fontWeight: '400', marginTop: spacing.xs, textAlign: 'center' },
    card: {
      flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card,
      borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.sm,
      borderWidth: StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    cardAccent: { width: 3, height: 32, borderRadius: 2, marginRight: spacing.md },
    cardBody: { flex: 1, marginRight: spacing.sm },
    cardName: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
    cardCal: { fontSize: 12, fontWeight: '400' },
    cardServing: { fontSize: 11, fontWeight: '400', marginTop: 2 },
    searchSection: { marginTop: spacing.sm },
    searchRow: {
      flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md,
    },
    searchInput: {
      flex: 1, fontSize: 15, borderRadius: radius.lg,
      paddingHorizontal: spacing.md, height: 44,
      borderWidth: StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    searchBtn: {
      width: 44, height: 44, borderRadius: radius.lg,
      alignItems: 'center', justifyContent: 'center',
    },
    resultCard: {
      flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg,
      padding: spacing.md, marginBottom: spacing.xs,
      borderWidth: StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    resultName: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
    resultMacros: { fontSize: 12, fontWeight: '400' },
    addBtn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
      gap: 6, paddingVertical: 14, borderRadius: radius.full,
      marginTop: spacing.md,
    },
    addBtnText: { fontSize: 15, fontWeight: '600' },
  });
