import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, Dimensions, ScrollView, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../utils/ThemeContext';
import { formatCalories } from '../utils/formatters';
import { spacing, radius } from '../utils/theme';

interface MacroRingsProps {
  calories: number;
  calorieGoal: number;
  protein: number;
  proteinGoal: number;
  carbs: number;
  carbsGoal: number;
  fat: number;
  fatGoal: number;
}

const SCREEN_W = Dimensions.get('window').width;
const CARD_H_PAD = spacing.lg; // horizontal padding from HomeScreen
const CARD_W = SCREEN_W - CARD_H_PAD * 2;
const RING_SIZE = Math.min(Math.round(SCREEN_W * 0.52), 220);
const STROKE = 18;
const SMALL_RING = Math.round(RING_SIZE * 0.42);
const SMALL_STROKE = 12;

/* ── Single ring helper ──────────────────────────────── */
const Ring = ({
  size, stroke, progress, color, trackColor,
}: {
  size: number; stroke: number; progress: number; color: string; trackColor: string;
}) => {
  const cx = size / 2;
  const cy = size / 2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const filled = c * Math.min(progress, 1);
  return (
    <Svg width={size} height={size}>
      <Circle cx={cx} cy={cy} r={r} stroke={trackColor} strokeWidth={stroke} fill="none" />
      {filled > 0.5 && (
        <Circle cx={cx} cy={cy} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={`${filled} ${c - filled}`} strokeDashoffset={0}
          strokeLinecap="round" transform={`rotate(-90 ${cx} ${cy})`} />
      )}
    </Svg>
  );
};

export const MacroRings: React.FC<MacroRingsProps> = ({
  calories, calorieGoal,
  protein, proteinGoal,
  carbs, carbsGoal,
  fat, fatGoal,
}) => {
  const { colors, shadows, isDark } = useTheme();
  const [page, setPage] = useState(0);
  const scrollRef = useRef<ScrollView>(null);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / CARD_W);
    setPage(p);
  };

  /* Calorie ring — segmented by macro contribution */
  const calProg = calorieGoal > 0 ? Math.min(calories / calorieGoal, 1) : 0;
  const cx = RING_SIZE / 2;
  const cy = RING_SIZE / 2;
  const R = (RING_SIZE - STROKE) / 2;
  const C = 2 * Math.PI * R;
  const filledLen = C * calProg;
  const pCal = protein * 4;
  const cCal = carbs * 4;
  const fCal = fat * 9;
  const totalMacroCal = pCal + cCal + fCal || 1;
  const pLen = filledLen * (pCal / totalMacroCal);
  const cLen = filledLen * (cCal / totalMacroCal);
  const fLen = filledLen * (fCal / totalMacroCal);
  const pRotation = -90;
  const cRotation = pRotation + (pLen / C) * 360;
  const fRotation = cRotation + (cLen / C) * 360;

  /* Individual macro progress */
  const proProg = proteinGoal > 0 ? protein / proteinGoal : 0;
  const carbProg = carbsGoal > 0 ? carbs / carbsGoal : 0;
  const fatProg = fatGoal > 0 ? fat / fatGoal : 0;

  return (
    <View style={s.outer}>
      <View style={[s.card, { backgroundColor: colors.card }, shadows.card]}>
        <Text style={[s.cardTitle, { color: colors.textPrimary }]}>Daily Progress</Text>
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          style={s.scroller}
          contentContainerStyle={s.scrollContent}
        >
          {/* ── Page 1: Calorie ring + macro numbers ──────── */}
          <View style={[s.page, { width: CARD_W }]}>  
            <View style={s.ringWrap}>
              <Svg width={RING_SIZE} height={RING_SIZE}>
                <Circle cx={cx} cy={cy} r={R} stroke={colors.ringTrack} strokeWidth={STROKE} fill="none" />
                {fLen > 0.5 && (
                  <Circle cx={cx} cy={cy} r={R} stroke={colors.fat} strokeWidth={STROKE} fill="none"
                    strokeDasharray={`${fLen} ${C - fLen}`} strokeDashoffset={0}
                    strokeLinecap="round" transform={`rotate(${fRotation} ${cx} ${cy})`} />
                )}
                {cLen > 0.5 && (
                  <Circle cx={cx} cy={cy} r={R} stroke={colors.carbs} strokeWidth={STROKE} fill="none"
                    strokeDasharray={`${cLen} ${C - cLen}`} strokeDashoffset={0}
                    strokeLinecap="round" transform={`rotate(${cRotation} ${cx} ${cy})`} />
                )}
                {pLen > 0.5 && (
                  <Circle cx={cx} cy={cy} r={R} stroke={colors.protein} strokeWidth={STROKE} fill="none"
                    strokeDasharray={`${pLen} ${C - pLen}`} strokeDashoffset={0}
                    strokeLinecap="round" transform={`rotate(${pRotation} ${cx} ${cy})`} />
                )}
              </Svg>
              <View style={s.center}>
                <Text style={[s.calNum, { color: colors.textPrimary }]}>{formatCalories(calories)}</Text>
                <Text style={[s.calUnit, { color: colors.textSecondary }]}>kcal</Text>
                <Text style={[s.calGoal, { color: colors.textMuted }]}>of {formatCalories(calorieGoal)}</Text>
              </View>
            </View>

            {/* Macro numbers row */}
            <View style={s.macroNumRow}>
              {([
                { label: 'Protein', val: protein, goal: proteinGoal, color: colors.protein },
                { label: 'Carbs', val: carbs, goal: carbsGoal, color: colors.carbs },
                { label: 'Fat', val: fat, goal: fatGoal, color: colors.fat },
              ] as const).map((m) => (
                <View key={m.label} style={s.macroNumItem}>
                  <View style={[s.macroDot, { backgroundColor: m.color }]} />
                  <Text style={[s.macroLabel, { color: colors.textMuted }]}>{m.label}</Text>
                  <Text style={[s.macroVal, { color: colors.textPrimary }]}>
                    {m.val.toFixed(0)}<Text style={[s.macroUnit, { color: colors.textSecondary }]}>g</Text>
                  </Text>
                  <Text style={[s.macroGoal, { color: colors.textMuted }]}>/ {m.goal}g</Text>
                </View>
              ))}
            </View>
          </View>

          {/* ── Page 2: Individual macro rings ────────────── */}
          <View style={[s.page, { width: CARD_W }]}>
            <View style={s.ringsRow}>
              {([
                { label: 'Protein', val: protein, goal: proteinGoal, prog: proProg, color: colors.protein },
                { label: 'Carbs', val: carbs, goal: carbsGoal, prog: carbProg, color: colors.carbs },
                { label: 'Fat', val: fat, goal: fatGoal, prog: fatProg, color: colors.fat },
              ] as const).map((m) => (
                <View key={m.label} style={s.singleRing}>
                  <View style={s.singleRingWrap}>
                    <Ring size={SMALL_RING} stroke={SMALL_STROKE} progress={m.prog} color={m.color} trackColor={colors.ringTrack} />
                    <View style={s.singleCenter}>
                      <Text style={[s.singleVal, { color: colors.textPrimary }]}>{m.val.toFixed(0)}</Text>
                      <Text style={[s.singleUnit, { color: colors.textMuted }]}>g</Text>
                    </View>
                  </View>
                  <Text style={[s.singleLabel, { color: m.color }]}>{m.label}</Text>
                  <Text style={[s.singleGoal, { color: colors.textMuted }]}>of {m.goal}g</Text>
                  <Text style={[s.singlePct, { color: colors.textSecondary }]}>
                    {Math.round(Math.min(m.prog, 9.99) * 100)}%
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>

        {/* Page dots */}
        <View style={s.dots}>
          <View style={[s.dot, page === 0 ? { backgroundColor: colors.accent, width: 18 } : { backgroundColor: colors.textMuted + '50' }]} />
          <View style={[s.dot, page === 1 ? { backgroundColor: colors.accent, width: 18 } : { backgroundColor: colors.textMuted + '50' }]} />
        </View>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  outer: { marginTop: spacing.md, marginBottom: spacing.lg },
  card: { borderRadius: radius.xl, overflow: 'hidden' },
  cardTitle: { fontSize: 16, fontWeight: '600', paddingHorizontal: spacing.lg, paddingTop: spacing.lg, letterSpacing: -0.2 },
  scroller: { flexGrow: 0 },
  scrollContent: {},
  page: { alignItems: 'center', paddingTop: spacing.lg, paddingBottom: spacing.sm },

  /* Page 1 — calorie ring */
  ringWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  center: { position: 'absolute', alignItems: 'center' },
  calNum: { fontSize: 30, fontWeight: '700', letterSpacing: -1 },
  calUnit: { fontSize: 13, fontWeight: '500', marginTop: -2 },
  calGoal: { fontSize: 11, fontWeight: '400', marginTop: 2 },

  macroNumRow: { flexDirection: 'row', justifyContent: 'space-evenly', width: '100%', paddingHorizontal: spacing.md },
  macroNumItem: { alignItems: 'center' },
  macroDot: { width: 6, height: 6, borderRadius: 3, marginBottom: 4 },
  macroLabel: { fontSize: 11, fontWeight: '500', marginBottom: 2 },
  macroVal: { fontSize: 18, fontWeight: '700' },
  macroUnit: { fontSize: 13, fontWeight: '500' },
  macroGoal: { fontSize: 11, fontWeight: '400', marginTop: 1 },

  /* Page 2 — individual rings */
  ringsRow: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', width: '100%', flex: 1, paddingHorizontal: spacing.sm },
  singleRing: { alignItems: 'center' },
  singleRingWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  singleCenter: { position: 'absolute', alignItems: 'center' },
  singleVal: { fontSize: 16, fontWeight: '700' },
  singleUnit: { fontSize: 10, fontWeight: '500', marginTop: -2 },
  singleLabel: { fontSize: 12, fontWeight: '600', marginBottom: 1 },
  singleGoal: { fontSize: 10, fontWeight: '400' },
  singlePct: { fontSize: 11, fontWeight: '600', marginTop: 2 },

  /* Dots */
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: spacing.xs, paddingBottom: spacing.md },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
