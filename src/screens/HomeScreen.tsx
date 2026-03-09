import React, { useCallback, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Swipeable } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { useFoodStore } from '../store/foodStore';
import { formatCalories } from '../utils/formatters';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius, type ThemeColors } from '../utils/theme';
import { MacroRings } from '../components/MacroRings';
import { SparkButton } from '../components/SparkButton';
import { NutritionInfo } from '../types/food';

/* ── helper ──────────────────────────────────────────── */
const accentFor = (n: NutritionInfo, c: ThemeColors) => {
  if (n.protein >= n.carbs && n.protein >= n.fat) return c.protein;
  if (n.carbs >= n.protein && n.carbs >= n.fat) return c.carbs;
  return c.fat;
};

/* ── HomeScreen ──────────────────────────────────────── */
export const HomeScreen = ({ navigation }: any) => {
  const { colors, shadows, isDark } = useTheme();

  const todayLog = useFoodStore((s) => s.getTodayLog());
  const removeFoodByIndex = useFoodStore((s) => s.removeFoodByIndex);
  const goals = useFoodStore((s) => s.goals);
  const foods = todayLog?.foods ?? [];
  const cal = todayLog?.totalCalories ?? 0;
  const pro = todayLog?.totalProtein ?? 0;
  const carb = todayLog?.totalCarbs ?? 0;
  const fat = todayLog?.totalFat ?? 0;
  const swipeableRefs = useRef<Map<number, Swipeable>>(new Map());

  const dateStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric',
  });

  const pctDone = goals.calories > 0 ? Math.min(Math.round((cal / goals.calories) * 100), 100) : 0;

  const s = useMemo(() => createStyles(colors, shadows, isDark), [colors, shadows, isDark]);

  const renderRightActions = useCallback(
    (_progress: Animated.AnimatedInterpolation<number>, dragX: Animated.AnimatedInterpolation<number>, index: number) => {
      const scale = dragX.interpolate({ inputRange: [-80, 0], outputRange: [1, 0.5], extrapolate: 'clamp' });
      return (
        <TouchableOpacity
          style={s.deleteAction}
          activeOpacity={0.7}
          onPress={() => {
            removeFoodByIndex(index);
            swipeableRefs.current.get(index)?.close();
            swipeableRefs.current.delete(index);
          }}
        >
          <Animated.Text style={[s.deleteText, { transform: [{ scale }] }]}>Delete</Animated.Text>
        </TouchableOpacity>
      );
    },
    [s, removeFoodByIndex],
  );

  return (
    <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
      <View style={s.fixedHeader}>
        <View style={s.headerRow}>
          <Text style={s.greeting}>Today</Text>
          <TouchableOpacity onPress={() => navigation.navigate('Settings')} activeOpacity={0.7} style={s.settingsBtn}>
            <Ionicons name="pie-chart-outline" size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
        <Text style={s.date}>{dateStr}</Text>
        <Text style={s.dailySummary}>
          {formatCalories(cal)} of {formatCalories(goals.calories)} kcal{' · '}{pctDone}% of daily goal
        </Text>
      </View>
      <FlatList
        style={s.list}
        data={foods}
        keyExtractor={(item, idx) => `${item.id}-${idx}`}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.listContent}
        ListHeaderComponent={
          <View>
            {foods.length > 0 && (
              <MacroRings
                calories={cal} calorieGoal={goals.calories}
                protein={pro} proteinGoal={goals.protein}
                carbs={carb} carbsGoal={goals.carbs}
                fat={fat} fatGoal={goals.fat}
              />
            )}
            {foods.length > 0 && (
              <View style={s.sectionRow}>
                <Ionicons name="list-outline" size={14} color={colors.textMuted} />
                <Text style={s.section}>Today's Log</Text>
              </View>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <Swipeable
            ref={(ref) => { if (ref) swipeableRefs.current.set(index, ref); }}
            renderRightActions={(progress, dragX) => renderRightActions(progress, dragX, index)}
            overshootRight={false}
          >
            <View style={s.foodCard}>
              <View style={[s.foodAccent, { backgroundColor: accentFor(item.nutrition, colors) }]} />
              <View style={s.foodBody}>
                <Text style={s.foodName} numberOfLines={1}>{item.name}</Text>
                {item.description ? <Text style={s.foodDesc} numberOfLines={1}>{item.description}</Text> : null}
                <View style={s.macroPills}>
                  <View style={s.pill}>
                    <View style={[s.pillDot, { backgroundColor: colors.protein }]} />
                    <Text style={s.pillText}>P {(item.nutrition.protein * item.quantity).toFixed(0)}g</Text>
                  </View>
                  <View style={s.pill}>
                    <View style={[s.pillDot, { backgroundColor: colors.carbs }]} />
                    <Text style={s.pillText}>C {(item.nutrition.carbs * item.quantity).toFixed(0)}g</Text>
                  </View>
                  <View style={s.pill}>
                    <View style={[s.pillDot, { backgroundColor: colors.fat }]} />
                    <Text style={s.pillText}>F {(item.nutrition.fat * item.quantity).toFixed(0)}g</Text>
                  </View>
                </View>
              </View>
              <View style={s.foodCal}>
                <Text style={s.foodCalVal}>{formatCalories(item.nutrition.calories * item.quantity)}</Text>
                <Text style={s.foodCalUnit}>kcal</Text>
                {item.quantity > 1 && <Text style={s.foodQty}>{'\u00D7'}{item.quantity}</Text>}
              </View>
            </View>
          </Swipeable>
        )}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        ListEmptyComponent={
          <View style={s.empty}>
            <View style={s.emptyIconWrap}>
              <Ionicons name="restaurant-outline" size={32} color={colors.textMuted} />
            </View>
            <Text style={s.emptyTitle}>No foods logged yet</Text>
            <Text style={s.emptySub}>Tap the button below to start tracking</Text>
          </View>
        }
      />
      <View style={s.bottomBar}>
        <SparkButton onPress={() => navigation.navigate('CameraLog')} />
      </View>
    </SafeAreaView>
  );
};

/* ── Dynamic style factory ──────────────────────────── */
const createStyles = (colors: ThemeColors, shadows: any, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    list: { flex: 1 },
    listContent: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },

    fixedHeader: { paddingTop: spacing.md, paddingBottom: spacing.sm, paddingHorizontal: spacing.lg },
    headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    greeting: { fontSize: 28, fontWeight: '700', color: colors.textPrimary, letterSpacing: -0.3 },
    settingsBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
    date: { fontSize: 14, fontWeight: '500', color: colors.textSecondary, marginTop: 2 },
    dailySummary: { fontSize: 13, fontWeight: '400', color: colors.textMuted, marginTop: 4 },

    sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.md },
    section: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: 0.8 },

    foodCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.md, borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator },
    foodAccent: { width: 3, height: 36, borderRadius: 2, marginRight: spacing.md },
    foodBody: { flex: 1 },
    foodName: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 3 },
    foodDesc: { fontSize: 13, fontWeight: '400', color: colors.textSecondary, marginBottom: 4 },
    macroPills: { flexDirection: 'row', gap: 6 },
    pill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : colors.cardLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm },
    pillDot: { width: 5, height: 5, borderRadius: 3 },
    pillText: { fontSize: 11, fontWeight: '500', color: colors.textSecondary },
    foodCal: { alignItems: 'flex-end' },
    foodCalVal: { fontSize: 17, fontWeight: '700', color: colors.accent },
    foodCalUnit: { fontSize: 10, fontWeight: '500', color: colors.textMuted },
    foodQty: { fontSize: 11, fontWeight: '600', color: colors.textSecondary, marginTop: 2 },

    empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    emptyIconWrap: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md, borderWidth: isDark ? 0 : 1, borderColor: colors.separator },
    emptyTitle: { fontSize: 17, fontWeight: '600', color: colors.textSecondary, marginBottom: spacing.xs },
    emptySub: { fontSize: 14, fontWeight: '400', color: colors.textMuted, textAlign: 'center' },

    deleteAction: { backgroundColor: '#CF202F', justifyContent: 'center', alignItems: 'center', width: 88, borderRadius: radius.lg, marginLeft: spacing.sm },
    deleteText: { color: '#fff', fontSize: 14, fontWeight: '600' },

    bottomBar: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: 'transparent' },
  });
