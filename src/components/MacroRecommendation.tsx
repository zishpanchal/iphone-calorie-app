import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, Modal,
  ScrollView, Dimensions, KeyboardAvoidingView, Platform, Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius, type ThemeColors } from '../utils/theme';
import { useFoodStore, type Goals, type BodyStats, type Sex } from '../store/foodStore';

/* ── Types ──────────────────────────────────────────────── */
type TrainingGoal = 'fat_loss' | 'muscle_gain' | 'maintenance' | 'recomp';
type CardioLevel = 'none' | 'low' | 'moderate' | 'high' | 'extreme';

interface RecommendedMacros {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  explanation: string;
}

/* ── Constants ──────────────────────────────────────────── */
const SCREEN_W = Dimensions.get('window').width;

const GOAL_OPTIONS: { key: TrainingGoal; label: string; icon: keyof typeof Ionicons.glyphMap; tint: string; desc: string }[] = [
  { key: 'fat_loss',     label: 'Fat Loss',          icon: 'flame',            tint: '#FF6B6B', desc: 'Lose body fat while preserving muscle' },
  { key: 'muscle_gain',  label: 'Muscle Gain',       icon: 'barbell-outline',  tint: '#7C8CF8', desc: 'Build lean muscle mass with a surplus' },
  { key: 'maintenance',  label: 'Maintenance',       icon: 'analytics-outline', tint: '#34C759', desc: 'Maintain current weight and body comp' },
  { key: 'recomp',       label: 'Body Recomposition', icon: 'sync-outline',     tint: '#AF52DE', desc: 'Gain muscle and lose fat simultaneously' },
];

/** Multipliers assume lifting is included. For cardio-only users, a LIFT_OFFSET is subtracted. */
const LIFT_OFFSET = 0.15;

const CARDIO_OPTIONS: { key: CardioLevel; label: string; icon: keyof typeof Ionicons.glyphMap; tint: string; desc: string; multiplier: number }[] = [
  { key: 'none',     label: 'No Cardio',          icon: 'body-outline',        tint: '#8E8E93', desc: 'No dedicated cardio sessions',                       multiplier: 1.4 },
  { key: 'low',      label: 'Light Cardio',       icon: 'walk-outline',        tint: '#30D158', desc: '1-2 sessions/week — 10-15 min walks or light incline', multiplier: 1.55 },
  { key: 'moderate', label: 'Moderate Cardio',     icon: 'trending-up-outline', tint: '#FFD60A', desc: '3-4 sessions/week — 20-30 min steady state or LISS',   multiplier: 1.65 },
  { key: 'high',     label: 'High Cardio',         icon: 'pulse-outline',       tint: '#FF9F0A', desc: '4-5 sessions/week — mix of HIIT and steady state',    multiplier: 1.75 },
  { key: 'extreme',  label: 'Intense Cardio',      icon: 'flash-outline',       tint: '#FF453A', desc: '6+ sessions/week — long runs, sport practice, or HIIT',multiplier: 1.9 },
];

/* ── Helpers ────────────────────────────────────────────── */
const isStatsValid = (s: BodyStats) =>
  s.weight.length > 0 && s.heightFt.length > 0 && s.age.length > 0;

/* ── Calculation helpers ────────────────────────────────── */
const lbsToKg = (lbs: number) => lbs * 0.453592;
const ftInToCm = (ft: number, inches: number) => (ft * 30.48) + (inches * 2.54);

/** Estimate TDEE from body stats + cardio level. Subtracts LIFT_OFFSET when user doesn't lift. */
function estimateTDEE(stats: BodyStats, cardio: CardioLevel, lifts: boolean): number {
  const weightLbs = parseFloat(stats.weight) || 170;
  const heightFt = parseFloat(stats.heightFt) || 5;
  const heightIn = parseFloat(stats.heightIn) || 10;
  const age = parseFloat(stats.age) || 25;

  const weightKg = lbsToKg(weightLbs);
  const heightCm = ftInToCm(heightFt, heightIn);

  const bmr = stats.sex === 'male'
    ? (10 * weightKg) + (6.25 * heightCm) - (5 * age) + 5
    : (10 * weightKg) + (6.25 * heightCm) - (5 * age) - 161;

  const cardioData = CARDIO_OPTIONS.find(c => c.key === cardio)!;
  const multiplier = lifts ? cardioData.multiplier : Math.max(1.2, cardioData.multiplier - LIFT_OFFSET);
  return Math.round(bmr * multiplier);
}

function calculateMacros(
  stats: BodyStats,
  cardio: CardioLevel,
  goal: TrainingGoal,
  lifts: boolean,
  maintenanceOverride?: number,
): RecommendedMacros {
  const weightLbs = parseFloat(stats.weight) || 170;

  // Use user-provided maintenance if given, otherwise estimate
  const tdee = maintenanceOverride && maintenanceOverride > 0
    ? maintenanceOverride
    : estimateTDEE(stats, cardio, lifts);

  let calories: number;
  let proteinPerLb: number;
  let fatPercent: number;
  let explanation: string;

  // Non-lifters need less protein — shift down ~0.2 g/lb
  const proteinAdjust = lifts ? 0 : -0.2;

  switch (goal) {
    case 'fat_loss':
      calories = Math.round(tdee * 0.80);
      proteinPerLb = 1.1 + proteinAdjust;
      fatPercent = 0.25;
      explanation = `Based on your maintenance of ${tdee} cal, we set a 20% deficit (${calories} cal). Protein is set at ${proteinPerLb}g/lb to ${lifts ? 'preserve muscle while cutting' : 'support recovery during your deficit'}. Fats at 25% keep hormones healthy, with the rest from carbs.`;
      break;
    case 'muscle_gain':
      calories = Math.round(tdee * 1.15);
      proteinPerLb = 1.0 + proteinAdjust;
      fatPercent = 0.25;
      explanation = `Based on your maintenance of ${tdee} cal, we set a 15% surplus (${calories} cal) for ${lifts ? 'lean muscle growth' : 'gradual weight gain'}. Protein at ${proteinPerLb}g/lb supports ${lifts ? 'muscle protein synthesis. Higher carbs fuel your lifts and recovery' : 'your body composition. Higher carbs provide sustained energy for training'}.`;
      break;
    case 'maintenance':
      calories = tdee;
      proteinPerLb = 0.9 + proteinAdjust;
      fatPercent = 0.28;
      explanation = `Calories match your maintenance of ${tdee} cal. Protein at ${proteinPerLb}g/lb ${lifts ? 'preserves muscle mass' : 'supports general fitness'}. Balanced 28% fat and remaining carbs for sustained energy.`;
      break;
    case 'recomp':
      calories = Math.round(tdee * 0.95);
      proteinPerLb = 1.2 + proteinAdjust;
      fatPercent = 0.25;
      explanation = `A slight 5% deficit (${calories} cal) from your maintenance of ${tdee} cal. ${lifts ? 'Very high' : 'Higher'} protein at ${proteinPerLb}g/lb ${lifts ? 'drives muscle growth while in a mild deficit' : 'helps preserve lean mass during the deficit'}. This approach is slower but reshapes body composition over time.`;
      break;
  }

  const protein = Math.round(weightLbs * proteinPerLb);
  const fatCals = Math.round(calories * fatPercent);
  const fat = Math.round(fatCals / 9);
  const remainingCals = calories - (protein * 4) - (fat * 9);
  const carbs = Math.max(0, Math.round(remainingCals / 4));

  const actualCalories = (protein * 4) + (carbs * 4) + (fat * 9);

  return { calories: actualCalories, protein, carbs, fat, explanation };
}

/* ── Component ──────────────────────────────────────────── */
interface Props {
  visible: boolean;
  onClose: () => void;
  onApply: (goals: Goals) => void;
}

export const MacroRecommendation: React.FC<Props> = ({ visible, onClose, onApply }) => {
  const { colors, shadows, isDark } = useTheme();
  const scrollRef = useRef<ScrollView>(null);
  const stats = useFoodStore((s) => s.bodyStats);
  const setBodyStats = useFoodStore((s) => s.setBodyStats);

  const scrollToEnd = useCallback(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
  }, []);

  // Whether this session needs the body stats step (decided when modal opens)
  const [needsBodyStats, setNeedsBodyStats] = useState(false);

  // Steps: 0 = Body Stats (conditional), 1 = Goal, 2 = Cardio, 3 = Results
  const [step, setStep] = useState<0 | 1 | 2 | 3>(1);
  const [goal, setGoal] = useState<TrainingGoal | null>(null);
  const [cardio, setCardio] = useState<CardioLevel | null>(null);
  const [lifts, setLifts] = useState(true);
  const [maintenanceCal, setMaintenanceCal] = useState('');

  // Draft body stats for the inline body stats step
  const [draftStats, setDraftStats] = useState<BodyStats>({ ...stats });

  const draftStatsValid = isStatsValid(draftStats);

  // Initialize when modal opens
  useEffect(() => {
    if (visible) {
      const needs = !isStatsValid(stats);
      setNeedsBodyStats(needs);
      setStep(needs ? 0 : 1);
      setGoal(null);
      setCardio(null);
      setLifts(true);
      setMaintenanceCal('');
      setDraftStats({ ...stats });
    }
  }, [visible]);

  const totalSteps = needsBodyStats ? 4 : 3;
  // Map step number to a 1-based display index for the progress dots
  const displayStep = needsBodyStats ? step + 1 : step;

  // Estimated TDEE based on stored body stats + cardio + lifting
  const suggestedTDEE = useMemo(() => {
    if (!cardio || !isStatsValid(stats)) return 0;
    return estimateTDEE(stats, cardio, lifts);
  }, [stats, cardio, lifts]);

  const recommendation = useMemo(() => {
    if (!goal || !cardio) return null;
    const override = parseInt(maintenanceCal, 10) || undefined;
    return calculateMacros(stats, cardio, goal, lifts, override);
  }, [goal, cardio, stats, lifts, maintenanceCal]);

  const s = useMemo(() => createStyles(colors, shadows, isDark), [colors, shadows, isDark]);

  const handleClose = () => { onClose(); };

  const handleApply = () => {
    if (!recommendation) return;
    onApply({
      protein: recommendation.protein,
      carbs: recommendation.carbs,
      fat: recommendation.fat,
      calories: recommendation.calories,
    });
    handleClose();
  };

  const updateDraftStats = (field: string, value: string) => {
    setDraftStats((prev) => ({ ...prev, [field]: value }));
  };

  const handleBodyStatsContinue = () => {
    if (!draftStatsValid) return;
    setBodyStats(draftStats);
    setStep(1);
  };

  /* ─── Step renderers ─────────────────────────────────── */

  const renderBodyStatsStep = () => (
    <View style={s.stepWrap}>
      <Text style={s.stepTitle}>About you</Text>
      <Text style={s.stepDesc}>
        We need a few details to calculate your personalized macro targets.
      </Text>

      <View style={[s.statsCard, shadows.card]}>
        {/* Sex */}
        <View style={s.statsRow}>
          <Text style={s.statsLabel}>Sex</Text>
          <View style={s.sexToggle}>
            {(['male', 'female'] as Sex[]).map((sx) => (
              <TouchableOpacity
                key={sx}
                style={[s.sexBtn, draftStats.sex === sx && s.sexBtnActive]}
                onPress={() => updateDraftStats('sex', sx)}
                activeOpacity={0.7}
              >
                <Text style={[s.sexBtnText, draftStats.sex === sx && s.sexBtnTextActive]}>
                  {sx === 'male' ? 'Male' : 'Female'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={s.statsDivider} />

        {/* Weight */}
        <View style={s.statsRow}>
          <Text style={s.statsLabel}>Weight</Text>
          <View style={s.statsInputRow}>
            <TextInput
              style={s.statsInput}
              value={draftStats.weight}
              onChangeText={(t) => updateDraftStats('weight', t.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="—"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={s.statsUnit}>lbs</Text>
          </View>
        </View>

        <View style={s.statsDivider} />

        {/* Height */}
        <View style={s.statsRow}>
          <Text style={s.statsLabel}>Height</Text>
          <View style={s.statsInputRow}>
            <TextInput
              style={[s.statsInput, { minWidth: 28 }]}
              value={draftStats.heightFt}
              onChangeText={(t) => updateDraftStats('heightFt', t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              placeholder="—"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={s.statsUnit}>ft</Text>
            <TextInput
              style={[s.statsInput, { minWidth: 28 }]}
              value={draftStats.heightIn}
              onChangeText={(t) => updateDraftStats('heightIn', t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              placeholder="—"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={s.statsUnit}>in</Text>
          </View>
        </View>

        <View style={s.statsDivider} />

        {/* Age */}
        <View style={s.statsRow}>
          <Text style={s.statsLabel}>Age</Text>
          <View style={s.statsInputRow}>
            <TextInput
              style={s.statsInput}
              value={draftStats.age}
              onChangeText={(t) => updateDraftStats('age', t.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              placeholder="—"
              placeholderTextColor={colors.textMuted}
            />
            <Text style={s.statsUnit}>years</Text>
          </View>
        </View>
      </View>

      <TouchableOpacity
        style={[s.nextBtn, !draftStatsValid && s.nextBtnDisabled]}
        onPress={handleBodyStatsContinue}
        disabled={!draftStatsValid}
        activeOpacity={0.85}
      >
        <Text style={s.nextBtnText}>Continue</Text>
      </TouchableOpacity>
    </View>
  );

  const renderStep1 = () => (
    <View style={s.stepWrap}>
      <Text style={s.stepTitle}>What's your goal?</Text>
      <Text style={s.stepDesc}>Select the training goal that best matches what you're working toward right now.</Text>

      {GOAL_OPTIONS.map((opt) => {
        const selected = goal === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[s.optionCard, selected && s.optionCardSelected]}
            onPress={() => setGoal(opt.key)}
            activeOpacity={0.7}
          >
            <View style={[s.iconCircle, { backgroundColor: opt.tint + '18' }]}>
              <Ionicons name={opt.icon} size={20} color={opt.tint} />
            </View>
            <View style={s.optionText}>
              <Text style={[s.optionLabel, selected && s.optionLabelSelected]}>
                {opt.label}
              </Text>
              <Text style={s.optionDesc}>{opt.desc}</Text>
            </View>
            {selected && (
              <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
            )}
          </TouchableOpacity>
        );
      })}

      <View style={needsBodyStats ? s.btnRow : undefined}>
        {needsBodyStats && (
          <TouchableOpacity style={s.backBtn} onPress={() => setStep(0)} activeOpacity={0.7}>
            <Text style={s.backBtnText}>Back</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[s.nextBtn, needsBodyStats && s.nextBtnFlex, !goal && s.nextBtnDisabled]}
          onPress={() => goal && setStep(2)}
          disabled={!goal}
          activeOpacity={0.85}
        >
          <Text style={s.nextBtnText}>Continue</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderStep2 = () => (
    <View style={s.stepWrap}>
      <Text style={s.stepTitle}>Cardio & calories</Text>
      <Text style={s.stepDesc}>
        {lifts
          ? 'How much cardio do you do on top of your lifting?'
          : 'How much cardio do you do per week?'}
      </Text>

      {/* Lifting toggle */}
      <TouchableOpacity
        style={[s.liftToggle, !lifts && s.liftToggleOff]}
        onPress={() => {
          setLifts((v) => !v);
          setMaintenanceCal('');
        }}
        activeOpacity={0.7}
      >
        <View style={[s.iconCircle, { backgroundColor: lifts ? '#7C8CF8' + '18' : colors.separator + '60' }]}>
          <Ionicons name="barbell-outline" size={20} color={lifts ? '#7C8CF8' : colors.textMuted} />
        </View>
        <View style={s.optionText}>
          <Text style={[s.liftToggleLabel, !lifts && s.liftToggleLabelOff]}>
            I lift weights
          </Text>
          <Text style={s.optionDesc}>
            {lifts ? 'Resistance training 3+ days/week' : 'Tap to toggle on if you also lift'}
          </Text>
        </View>
        <View style={[s.toggleTrack, lifts && s.toggleTrackOn]}>
          <View style={[s.toggleThumb, lifts && s.toggleThumbOn]} />
        </View>
      </TouchableOpacity>

      {CARDIO_OPTIONS.map((opt) => {
        const selected = cardio === opt.key;
        return (
          <TouchableOpacity
            key={opt.key}
            style={[s.optionCard, selected && s.optionCardSelected]}
            onPress={() => {
              setCardio(opt.key);
              // Clear user override so the new suggestion shows
              setMaintenanceCal('');
              scrollToEnd();
            }}
            activeOpacity={0.7}
          >
            <View style={[s.iconCircle, { backgroundColor: opt.tint + '18' }]}>
              <Ionicons name={opt.icon} size={20} color={opt.tint} />
            </View>
            <View style={s.optionText}>
              <Text style={[s.optionLabel, selected && s.optionLabelSelected]}>
                {opt.label}
              </Text>
              <Text style={s.optionDesc}>{opt.desc}</Text>
            </View>
            {selected && (
              <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
            )}
          </TouchableOpacity>
        );
      })}

      {/* Maintenance calories section — appears once cardio is selected */}
      {cardio && (
        <View style={[s.maintenanceCard, shadows.card]}>
          <View style={s.maintenanceHeader}>
            <Ionicons name="calculator-outline" size={18} color={colors.accent} />
            <Text style={s.maintenanceTitle}>Maintenance Calories</Text>
          </View>
          <Text style={s.maintenanceHint}>
            We estimate your maintenance at about{' '}
            <Text style={s.maintenanceHighlight}>{suggestedTDEE} cal/day</Text>.
            If you already know yours, enter it below.
          </Text>
          <TextInput
            style={s.maintenanceInput}
            value={maintenanceCal}
            onChangeText={(t) => setMaintenanceCal(t.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder={String(suggestedTDEE)}
            placeholderTextColor={colors.textMuted}
          />
          <Text style={s.maintenanceSub}>
            Leave blank to use our estimate
          </Text>
        </View>
      )}

      <View style={s.btnRow}>
        <TouchableOpacity style={s.backBtn} onPress={() => setStep(1)} activeOpacity={0.7}>
          <Text style={s.backBtnText}>Back</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.nextBtn, s.nextBtnFlex, !cardio && s.nextBtnDisabled]}
          onPress={() => cardio && setStep(3)}
          disabled={!cardio}
          activeOpacity={0.85}
        >
          <Text style={s.nextBtnText}>See Results</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderStep3 = () => {
    if (!recommendation) return null;
    const macros = [
      { label: 'Protein', value: recommendation.protein, color: colors.protein, cal: recommendation.protein * 4 },
      { label: 'Carbs',   value: recommendation.carbs,   color: colors.carbs,   cal: recommendation.carbs * 4 },
      { label: 'Fat',     value: recommendation.fat,     color: colors.fat,     cal: recommendation.fat * 9 },
    ];

    return (
      <View style={s.stepWrap}>
        <Text style={s.stepTitle}>Your recommended macros</Text>
        <View style={s.goalBadgeRow}>
          <Ionicons
            name={GOAL_OPTIONS.find(g => g.key === goal)?.icon ?? 'flame'}
            size={16}
            color={colors.accent}
          />
          <Text style={s.goalBadge}>
            {GOAL_OPTIONS.find(g => g.key === goal)?.label}
          </Text>
        </View>

        {/* Calories highlight */}
        <View style={[s.calCard, shadows.card]}>
          <Text style={s.calNumber}>{recommendation.calories}</Text>
          <Text style={s.calLabel}>calories per day</Text>
        </View>

        {/* Macro breakdown */}
        <View style={[s.resultCard, shadows.card]}>
          {macros.map((m, i) => (
            <View key={m.label}>
              <View style={s.resultRow}>
                <View style={[s.dot, { backgroundColor: m.color }]} />
                <Text style={s.resultLabel}>{m.label}</Text>
                <View style={s.resultRight}>
                  <Text style={s.resultValue}>{m.value}g</Text>
                  <Text style={s.resultCal}>{m.cal} cal</Text>
                </View>
              </View>
              {i < macros.length - 1 && <View style={s.rowDivider} />}
            </View>
          ))}
        </View>

        {/* Explanation */}
        <View style={[s.explainCard, shadows.card]}>
          <Text style={s.explainTitle}>Why these macros?</Text>
          <Text style={s.explainText}>{recommendation.explanation}</Text>
        </View>

        <View style={s.btnRow}>
          <TouchableOpacity style={s.backBtn} onPress={() => setStep(2)} activeOpacity={0.7}>
            <Text style={s.backBtnText}>Back</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.applyBtn, s.nextBtnFlex]}
            onPress={handleApply}
            activeOpacity={0.85}
          >
            <Text style={s.applyBtnText}>Apply Macros</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  /* ─── Progress indicator ─────────────────────────────── */
  const renderProgress = () => (
    <View style={s.progress}>
      {Array.from({ length: totalSteps }, (_, i) => i + 1).map((n) => (
        <View
          key={n}
          style={[
            s.progressDot,
            n <= displayStep && s.progressDotActive,
            n === displayStep && s.progressDotCurrent,
          ]}
        />
      ))}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={[s.container, { backgroundColor: colors.bg }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top bar */}
        <View style={s.topBar}>
          <TouchableOpacity onPress={handleClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <Text style={s.closeText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={s.topTitle}>Smart Macros</Text>
          <View style={{ width: 50 }} />
        </View>

        {renderProgress()}

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={s.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 0 && renderBodyStatsStep()}
          {step === 1 && renderStep1()}
          {step === 2 && renderStep2()}
          {step === 3 && renderStep3()}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
};

/* ── Styles ─────────────────────────────────────────────── */
const createStyles = (colors: ThemeColors, shadows: any, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1 },

    topBar: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm,
    },
    closeText: { fontSize: 16, fontWeight: '500', color: colors.accent },
    topTitle: { fontSize: 17, fontWeight: '600', color: colors.textPrimary },

    progress: {
      flexDirection: 'row', justifyContent: 'center',
      gap: spacing.sm, paddingVertical: spacing.sm,
    },
    progressDot: {
      width: 8, height: 8, borderRadius: 4,
      backgroundColor: colors.separator,
    },
    progressDotActive: { backgroundColor: colors.accent },
    progressDotCurrent: { width: 24, borderRadius: 4 },

    scrollContent: { padding: spacing.lg, paddingBottom: spacing.xxl + 40 },

    stepWrap: { gap: spacing.md },
    stepTitle: {
      fontSize: 22, fontWeight: '700', color: colors.textPrimary,
      letterSpacing: -0.3, marginBottom: spacing.xs,
    },
    stepDesc: {
      fontSize: 14, fontWeight: '400', color: colors.textSecondary,
      lineHeight: 20, marginBottom: spacing.sm,
    },

    /* Option cards (goal / activity) */
    optionCard: {
      flexDirection: 'row', alignItems: 'center',
      backgroundColor: colors.card, borderRadius: radius.lg,
      padding: spacing.md, gap: spacing.md,
      borderWidth: 1.5, borderColor: colors.separator,
    },
    optionCardSelected: { borderColor: colors.accent, backgroundColor: isDark ? 'rgba(0, 82, 255, 0.06)' : 'rgba(0, 82, 255, 0.04)' },
    iconCircle: {
      width: 38, height: 38, borderRadius: 10,
      alignItems: 'center', justifyContent: 'center',
    },
    optionText: { flex: 1 },
    optionLabel: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
    optionLabelSelected: { color: colors.accent },
    optionDesc: { fontSize: 13, fontWeight: '400', color: colors.textSecondary, marginTop: 2 },


    /* Navigation buttons */
    btnRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
    nextBtn: {
      alignItems: 'center', paddingVertical: 16,
      borderRadius: radius.full, backgroundColor: colors.accent,
    },
    nextBtnFlex: { flex: 1 },
    nextBtnDisabled: { opacity: 0.4 },
    nextBtnText: { fontSize: 17, fontWeight: '600', color: '#fff' },

    backBtn: {
      alignItems: 'center', justifyContent: 'center',
      paddingVertical: 16, paddingHorizontal: spacing.lg,
      borderRadius: radius.full, backgroundColor: colors.card,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    backBtnText: { fontSize: 17, fontWeight: '600', color: colors.textSecondary },

    applyBtn: {
      alignItems: 'center', paddingVertical: 16,
      borderRadius: radius.full, backgroundColor: colors.protein,
    },
    applyBtnText: { fontSize: 17, fontWeight: '600', color: '#fff' },

    /* Results */
    goalBadgeRow: {
      flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
      marginBottom: spacing.xs,
    },
    goalBadge: {
      fontSize: 15, fontWeight: '600', color: colors.accent,
    },
    calCard: {
      backgroundColor: colors.card, borderRadius: radius.xl,
      padding: spacing.lg, alignItems: 'center',
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    calNumber: { fontSize: 40, fontWeight: '700', color: colors.textPrimary, letterSpacing: -1 },
    calLabel: { fontSize: 14, fontWeight: '500', color: colors.textSecondary, marginTop: 2 },

    resultCard: {
      backgroundColor: colors.card, borderRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    resultRow: {
      flexDirection: 'row', alignItems: 'center',
      paddingVertical: spacing.md + 2,
    },
    dot: { width: 8, height: 8, borderRadius: 4, marginRight: spacing.md },
    resultLabel: { fontSize: 15, fontWeight: '500', color: colors.textPrimary, flex: 1 },
    resultRight: { alignItems: 'flex-end' },
    resultValue: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
    resultCal: { fontSize: 12, fontWeight: '400', color: colors.textMuted, marginTop: 1 },
    rowDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
      marginLeft: spacing.md + 10,
    },

    explainCard: {
      backgroundColor: colors.card, borderRadius: radius.xl,
      padding: spacing.lg,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    explainTitle: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: spacing.xs },
    explainText: { fontSize: 14, fontWeight: '400', color: colors.textSecondary, lineHeight: 21 },

    /* Body stats step */
    statsCard: {
      backgroundColor: colors.card, borderRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    statsRow: {
      flexDirection: 'row', alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
    },
    statsLabel: {
      fontSize: 15, fontWeight: '500', color: colors.textPrimary,
    },
    statsInputRow: {
      flexDirection: 'row', alignItems: 'center', gap: 4,
    },
    statsInput: {
      fontSize: 16, fontWeight: '600', color: colors.accent,
      textAlign: 'right', minWidth: 40, paddingVertical: 0,
    },
    statsUnit: {
      fontSize: 14, fontWeight: '400', color: colors.textMuted,
    },
    statsDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
    },
    sexToggle: { flexDirection: 'row', gap: spacing.xs },
    sexBtn: {
      paddingHorizontal: spacing.md, paddingVertical: 7,
      borderRadius: radius.sm, backgroundColor: colors.cardLight,
    },
    sexBtnActive: {
      backgroundColor: isDark ? 'rgba(0, 82, 255, 0.12)' : 'rgba(0, 82, 255, 0.08)',
    },
    sexBtnText: {
      fontSize: 14, fontWeight: '500', color: colors.textSecondary,
    },
    sexBtnTextActive: {
      color: colors.accent, fontWeight: '600',
    },

    /* Lifting toggle */
    liftToggle: {
      flexDirection: 'row', alignItems: 'center',
      backgroundColor: colors.card, borderRadius: radius.lg,
      padding: spacing.md, gap: spacing.md,
      borderWidth: 1.5, borderColor: '#7C8CF8' + '30',
    },
    liftToggleOff: {
      borderColor: colors.separator,
    },
    liftToggleLabel: {
      fontSize: 15, fontWeight: '600', color: colors.textPrimary,
    },
    liftToggleLabelOff: {
      color: colors.textMuted,
    },
    toggleTrack: {
      width: 44, height: 26, borderRadius: 13,
      backgroundColor: colors.separator,
      justifyContent: 'center', paddingHorizontal: 2,
    },
    toggleTrackOn: {
      backgroundColor: '#7C8CF8',
    },
    toggleThumb: {
      width: 22, height: 22, borderRadius: 11,
      backgroundColor: '#fff',
    },
    toggleThumbOn: {
      alignSelf: 'flex-end',
    },

    /* Maintenance calories card */
    maintenanceCard: {
      backgroundColor: colors.card, borderRadius: radius.xl,
      padding: spacing.lg, gap: spacing.sm,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth, borderColor: colors.separator,
    },
    maintenanceHeader: {
      flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    },
    maintenanceTitle: {
      fontSize: 15, fontWeight: '600', color: colors.textPrimary,
    },
    maintenanceHint: {
      fontSize: 14, fontWeight: '400', color: colors.textSecondary, lineHeight: 20,
    },
    maintenanceHighlight: {
      fontWeight: '700', color: colors.accent,
    },
    maintenanceInput: {
      backgroundColor: isDark ? colors.cardLight : '#F7F8FA',
      borderRadius: radius.md,
      paddingHorizontal: spacing.md, paddingVertical: 14,
      fontSize: 20, fontWeight: '700', color: colors.textPrimary,
      textAlign: 'center',
      borderWidth: 1, borderColor: colors.separator,
    },
    maintenanceSub: {
      fontSize: 12, fontWeight: '400', color: colors.textMuted, textAlign: 'center',
    },
  });
