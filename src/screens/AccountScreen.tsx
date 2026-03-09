import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFoodStore, type Sex, type BodyStats } from '../store/foodStore';
import { useTheme } from '../utils/ThemeContext';
import { spacing, radius, type ThemeColors } from '../utils/theme';

export const AccountScreen = () => {
  const { colors, shadows, isDark } = useTheme();
  const bodyStats = useFoodStore((s) => s.bodyStats);
  const setBodyStats = useFoodStore((s) => s.setBodyStats);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<BodyStats>({ ...bodyStats });

  const s = useMemo(() => createStyles(colors, shadows, isDark), [colors, shadows, isDark]);

  const updateDraft = (field: string, value: string) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
  };

  const handleEdit = () => {
    setDraft({ ...bodyStats });
    setEditing(true);
  };

  const handleSave = () => {
    setBodyStats(draft);
    setEditing(false);
  };

  const handleCancel = () => {
    setDraft({ ...bodyStats });
    setEditing(false);
  };

  const heightDisplay = bodyStats.heightFt && bodyStats.heightIn
    ? `${bodyStats.heightFt}'${bodyStats.heightIn}"`
    : bodyStats.heightFt
      ? `${bodyStats.heightFt}'`
      : '—';

  const hasChanges =
    draft.weight !== bodyStats.weight ||
    draft.heightFt !== bodyStats.heightFt ||
    draft.heightIn !== bodyStats.heightIn ||
    draft.age !== bodyStats.age ||
    draft.sex !== bodyStats.sex;

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={s.title}>Account</Text>

        {/* ── Body Stats Section ──────────────────────── */}
        <View style={s.sectionHeaderRow}>
          <Text style={s.sectionHeader}>Body Stats</Text>
          {!editing && (
            <TouchableOpacity onPress={handleEdit} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <View style={s.editBtnRow}>
                <Ionicons name="pencil" size={13} color={colors.accent} />
                <Text style={s.editBtnText}>Edit</Text>
              </View>
            </TouchableOpacity>
          )}
        </View>
        <Text style={s.sectionDesc}>
          Used by Smart Macros to calculate your personalized recommendations.
        </Text>

        <View style={[s.card, shadows.card]}>
          {/* Sex */}
          <View style={s.row}>
            <Text style={s.rowLabel}>Sex</Text>
            {editing ? (
              <View style={s.sexToggle}>
                {(['male', 'female'] as Sex[]).map((sx) => (
                  <TouchableOpacity
                    key={sx}
                    style={[s.sexBtn, draft.sex === sx && s.sexBtnActive]}
                    onPress={() => updateDraft('sex', sx)}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.sexBtnText, draft.sex === sx && s.sexBtnTextActive]}>
                      {sx === 'male' ? 'Male' : 'Female'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <Text style={s.rowValue}>
                {bodyStats.sex === 'male' ? 'Male' : 'Female'}
              </Text>
            )}
          </View>

          <View style={s.divider} />

          {/* Weight */}
          <View style={s.row}>
            <Text style={s.rowLabel}>Weight</Text>
            {editing ? (
              <View style={s.inputRow}>
                <TextInput
                  style={s.inlineInput}
                  value={draft.weight}
                  onChangeText={(t) => updateDraft('weight', t.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="—"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={s.unit}>lbs</Text>
              </View>
            ) : (
              <Text style={s.rowValue}>
                {bodyStats.weight ? `${bodyStats.weight} lbs` : '—'}
              </Text>
            )}
          </View>

          <View style={s.divider} />

          {/* Height */}
          <View style={s.row}>
            <Text style={s.rowLabel}>Height</Text>
            {editing ? (
              <View style={s.inputRow}>
                <TextInput
                  style={[s.inlineInput, { minWidth: 28 }]}
                  value={draft.heightFt}
                  onChangeText={(t) => updateDraft('heightFt', t.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  placeholder="—"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={s.unit}>ft</Text>
                <TextInput
                  style={[s.inlineInput, { minWidth: 28 }]}
                  value={draft.heightIn}
                  onChangeText={(t) => updateDraft('heightIn', t.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  placeholder="—"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={s.unit}>in</Text>
              </View>
            ) : (
              <Text style={s.rowValue}>{heightDisplay}</Text>
            )}
          </View>

          <View style={s.divider} />

          {/* Age */}
          <View style={s.row}>
            <Text style={s.rowLabel}>Age</Text>
            {editing ? (
              <View style={s.inputRow}>
                <TextInput
                  style={s.inlineInput}
                  value={draft.age}
                  onChangeText={(t) => updateDraft('age', t.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  placeholder="—"
                  placeholderTextColor={colors.textMuted}
                />
                <Text style={s.unit}>years</Text>
              </View>
            ) : (
              <Text style={s.rowValue}>
                {bodyStats.age ? `${bodyStats.age} years` : '—'}
              </Text>
            )}
          </View>
        </View>

        {/* Save / Cancel buttons */}
        {editing && (
          <View style={s.btnRow}>
            <TouchableOpacity style={s.cancelBtn} onPress={handleCancel} activeOpacity={0.7}>
              <Text style={s.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.saveBtn, !hasChanges && s.saveBtnDisabled]}
              onPress={handleSave}
              disabled={!hasChanges}
              activeOpacity={0.85}
            >
              <Text style={s.saveBtnText}>Save</Text>
            </TouchableOpacity>
          </View>
        )}

      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: ThemeColors, shadows: any, isDark: boolean) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    scroll: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },

    title: {
      fontSize: 28, fontWeight: '700', color: colors.textPrimary,
      letterSpacing: -0.3, paddingTop: spacing.md, marginBottom: spacing.lg,
    },

    sectionHeaderRow: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      marginBottom: spacing.xs, marginHorizontal: spacing.xs,
    },
    sectionHeader: {
      fontSize: 12, fontWeight: '600', color: colors.textMuted,
      textTransform: 'uppercase', letterSpacing: 0.8,
    },
    editBtnRow: {
      flexDirection: 'row', alignItems: 'center', gap: 4,
    },
    editBtnText: {
      fontSize: 14, fontWeight: '500', color: colors.accent,
    },
    sectionDesc: {
      fontSize: 13, fontWeight: '400', color: colors.textSecondary,
      marginBottom: spacing.md, marginLeft: spacing.xs, lineHeight: 18,
    },

    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      marginBottom: spacing.md,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },

    row: {
      flexDirection: 'row', alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
    },
    rowLabel: {
      fontSize: 15, fontWeight: '500', color: colors.textPrimary,
    },
    rowValue: {
      fontSize: 16, fontWeight: '600', color: colors.textSecondary,
    },

    inputRow: {
      flexDirection: 'row', alignItems: 'center', gap: 4,
    },
    inlineInput: {
      fontSize: 16, fontWeight: '600', color: colors.accent,
      textAlign: 'right', minWidth: 40, paddingVertical: 0,
    },
    unit: {
      fontSize: 14, fontWeight: '400', color: colors.textMuted,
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

    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.separator,
    },

    btnRow: {
      flexDirection: 'row', gap: spacing.md,
    },
    cancelBtn: {
      flex: 1, alignItems: 'center', paddingVertical: 14,
      borderRadius: radius.full, backgroundColor: colors.card,
      borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
      borderColor: colors.separator,
    },
    cancelBtnText: {
      fontSize: 16, fontWeight: '600', color: colors.textSecondary,
    },
    saveBtn: {
      flex: 1, alignItems: 'center', paddingVertical: 14,
      borderRadius: radius.full, backgroundColor: colors.accent,
    },
    saveBtnDisabled: { opacity: 0.4 },
    saveBtnText: {
      fontSize: 16, fontWeight: '600', color: '#fff',
    },
  });
