import React, { useState, useMemo } from 'react';
import {
  View, Text, TextInput, StyleSheet, Dimensions,
  TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useFoodStore, type Goals } from '../store/foodStore';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius, type ThemeColors } from '../utils/theme';
import { MacroRecommendation } from '../components/MacroRecommendation';

const SCREEN_W = Dimensions.get('window').width;
const RING_SIZE = Math.min(Math.round(SCREEN_W * 0.52), 220);
const STROKE = 22;

export const SettingsScreen = ({ navigation }: any) => {
  const { colors, shadows, isDark } = useTheme();
  const goals = useFoodStore((s) => s.goals);
  const setGoals = useFoodStore((s) => s.setGoals);

  const [pro, setPro] = useState(String(goals.protein));
  const [carb, setCarb] = useState(String(goals.carbs));
  const [fat, setFat] = useState(String(goals.fat));
  const [showRecommendation, setShowRecommendation] = useState(false);

  // Auto-calculate calories from macros
  const calculatedCalories = useMemo(() => {
    const p = Math.max(0, parseInt(pro, 10) || 0);
    const c = Math.max(0, parseInt(carb, 10) || 0);
    const f = Math.max(0, parseInt(fat, 10) || 0);
    return (p * 4) + (c * 4) + (f * 9);
  }, [pro, carb, fat]);

  const hasChanges =
    Number(pro) !== goals.protein ||
    Number(carb) !== goals.carbs ||
    Number(fat) !== goals.fat;

  const handleSave = () => {
    const next: Goals = {
      protein: Math.max(0, parseInt(pro, 10) || 0),
      carbs: Math.max(0, parseInt(carb, 10) || 0),
      fat: Math.max(0, parseInt(fat, 10) || 0),
      calories: calculatedCalories,
    };
    setGoals(next);
    navigation.goBack();
  };

  const handleApplyRecommendation = (recommended: Goals) => {
    setPro(String(recommended.protein));
    setCarb(String(recommended.carbs));
    setFat(String(recommended.fat));
    setGoals(recommended);
  };

  // Ring geometry
  const cx = RING_SIZE / 2;
  const cy = RING_SIZE / 2;
  const R = (RING_SIZE - STROKE) / 2;
  const C = 2 * Math.PI * R;

  const p = Math.max(0, parseInt(pro, 10) || 0);
  const c = Math.max(0, parseInt(carb, 10) || 0);
  const f = Math.max(0, parseInt(fat, 10) || 0);
  const pCal = p * 4;
  const cCal = c * 4;
  const fCal = f * 9;
  const total = pCal + cCal + fCal || 1;

  const pLen = C * (pCal / total);
  const cLen = C * (cCal / total);
  const fLen = C * (fCal / total);

  const pRot = -90;
  const cRot = pRot + (pLen / C) * 360;
  const fRot = cRot + (cLen / C) * 360;

  const s = useMemo(() => createStyles(colors, shadows, isDark), [colors, shadows, isDark]);

  const macros = [
    { label: 'Fat', value: fat, color: colors.fat, onChange: setFat },
    { label: 'Carbs', value: carb, color: colors.carbs, onChange: setCarb },
    { label: 'Protein', value: pro, color: colors.protein, onChange: setPro },
  ];

  return (
    <KeyboardAvoidingView
      style={[s.flex, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <Text style={s.title}>Macro Goals</Text>
        <Text style={s.subtitle}>
          Aim to hit each of your macro goals within 5 grams, over or under, every single day. Achieving this level of consistency will give you the best results.
        </Text>

        {/* Divider */}
        <View style={s.divider} />

        {/* Ring card */}
        <View style={[s.ringCard, shadows.card]}>
          <Text style={s.ringCardTitle}>Your Macros</Text>

          <View style={s.ringWrap}>
            <Svg width={RING_SIZE} height={RING_SIZE}>
              <Circle cx={cx} cy={cy} r={R} stroke={colors.ringTrack} strokeWidth={STROKE} fill="none" />
              {fLen > 0.5 && (
                <Circle cx={cx} cy={cy} r={R} stroke={colors.fat} strokeWidth={STROKE} fill="none"
                  strokeDasharray={`${fLen} ${C - fLen}`} strokeDashoffset={0}
                  strokeLinecap="round" transform={`rotate(${fRot} ${cx} ${cy})`} />
              )}
              {cLen > 0.5 && (
                <Circle cx={cx} cy={cy} r={R} stroke={colors.carbs} strokeWidth={STROKE} fill="none"
                  strokeDasharray={`${cLen} ${C - cLen}`} strokeDashoffset={0}
                  strokeLinecap="round" transform={`rotate(${cRot} ${cx} ${cy})`} />
              )}
              {pLen > 0.5 && (
                <Circle cx={cx} cy={cy} r={R} stroke={colors.protein} strokeWidth={STROKE} fill="none"
                  strokeDasharray={`${pLen} ${C - pLen}`} strokeDashoffset={0}
                  strokeLinecap="round" transform={`rotate(${pRot} ${cx} ${cy})`} />
              )}
            </Svg>
            <View style={s.ringCenter}>
              <Text style={s.ringCalNum}>{calculatedCalories}</Text>
              <Text style={s.ringCalLabel}>calories per day</Text>
            </View>
          </View>
        </View>

        {/* Macro rows */}
        <View style={[s.macroCard, shadows.card]}>
          {macros.map((m, i) => (
            <View key={m.label}>
              <View style={s.macroRow}>
                <View style={[s.dot, { backgroundColor: m.color }]} />
                <Text style={s.macroLabel}>{m.label}</Text>
                <View style={s.macroRight}>
                  <TextInput
                    style={s.macroInput}
                    value={m.value}
                    onChangeText={(t) => m.onChange(t.replace(/[^0-9]/g, ''))}
                    keyboardType="number-pad"
                    selectTextOnFocus
                  />
                  <Text style={s.macroUnit}>grams/day</Text>
                </View>
              </View>
              {i < macros.length - 1 && <View style={s.rowDivider} />}
            </View>
          ))}
        </View>

        {/* Smart Macros button */}
        <TouchableOpacity
          style={s.smartBtn}
          onPress={() => setShowRecommendation(true)}
          activeOpacity={0.85}
        >
          <View style={s.smartBtnIconWrap}>
            <Ionicons name="sparkles" size={20} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.smartBtnTitle}>Smart Macro Recommendations</Text>
            <Text style={s.smartBtnDesc}>Get personalized macros based on your goals</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        {/* Save button */}
        {hasChanges && (
          <TouchableOpacity
            style={s.saveBtn}
            onPress={handleSave}
            activeOpacity={0.85}
          >
            <Text style={s.saveText}>Save</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      <MacroRecommendation
        visible={showRecommendation}
        onClose={() => setShowRecommendation(false)}
        onApply={handleApplyRecommendation}
      />
    </KeyboardAvoidingView>
  );
};

const createStyles = (colors: ThemeColors, shadows: any, isDark: boolean) =>
  StyleSheet.create({
    flex: { flex: 1 },
    scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },

    title: {
      fontSize: 24, fontWeight: '700', color: colors.textPrimary,
      marginBottom: spacing.sm, letterSpacing: -0.3,
    },
    subtitle: {
      fontSize: 14, fontWeight: '400', color: colors.textSecondary,
      lineHeight: 20, marginBottom: spacing.md,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
      marginBottom: spacing.lg,
    },

    ringCard: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      padding: spacing.lg,
      marginBottom: spacing.md,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    ringCardTitle: {
      fontSize: 16, fontWeight: '600', color: colors.textPrimary,
      marginBottom: spacing.md,
    },
    ringWrap: {
      alignItems: 'center', justifyContent: 'center',
      paddingVertical: spacing.md,
    },
    ringCenter: { position: 'absolute', alignItems: 'center' },
    ringCalNum: { fontSize: 30, fontWeight: '700', color: colors.textPrimary, letterSpacing: -1 },
    ringCalLabel: { fontSize: 13, fontWeight: '400', color: colors.textSecondary, marginTop: 2 },

    macroCard: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      marginBottom: spacing.md,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    macroRow: {
      flexDirection: 'row', alignItems: 'center',
      paddingVertical: spacing.md + 2,
    },
    dot: { width: 8, height: 8, borderRadius: 4, marginRight: spacing.md },
    macroLabel: { fontSize: 15, fontWeight: '500', color: colors.textPrimary, flex: 1 },
    macroRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    macroInput: {
      fontSize: 17, fontWeight: '600', color: colors.textPrimary,
      textAlign: 'right', minWidth: 48, paddingVertical: 0,
    },
    macroUnit: { fontSize: 14, fontWeight: '400', color: colors.textMuted },
    rowDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
      marginLeft: spacing.md + 10,
    },

    smartBtn: {
      flexDirection: 'row', alignItems: 'center',
      backgroundColor: colors.card, borderRadius: radius.xl,
      padding: spacing.lg, gap: spacing.md,
      marginBottom: spacing.md,
      borderWidth: 1, borderColor: colors.separator,
    },
    smartBtnIconWrap: {
      width: 38, height: 38, borderRadius: 10,
      backgroundColor: isDark ? 'rgba(0, 82, 255, 0.10)' : 'rgba(0, 82, 255, 0.06)',
      alignItems: 'center', justifyContent: 'center',
    },
    smartBtnTitle: {
      fontSize: 15, fontWeight: '600', color: colors.textPrimary,
    },
    smartBtnDesc: {
      fontSize: 12, fontWeight: '400', color: colors.textSecondary, marginTop: 2,
    },

    saveBtn: {
      marginTop: spacing.sm, alignItems: 'center',
      paddingVertical: 16, borderRadius: radius.full,
      backgroundColor: colors.accent,
    },
    saveText: { fontSize: 17, fontWeight: '600', color: '#fff' },
  });
