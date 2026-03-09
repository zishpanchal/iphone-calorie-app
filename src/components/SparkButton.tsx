import React, { useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, Pressable, Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../utils/ThemeContext';
import { radius, spacing } from '../utils/theme';

interface Props {
  onPress: () => void;
}

export const SparkButton = ({ onPress }: Props) => {
  const { colors, isDark } = useTheme();

  /* ── scale spring on press ──────────────────────────── */
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = useCallback(() => {
    Animated.spring(scaleAnim, {
      toValue: 0.97, useNativeDriver: true, speed: 50, bounciness: 4,
    }).start();
  }, [scaleAnim]);

  const handlePressOut = useCallback(() => {
    Animated.spring(scaleAnim, {
      toValue: 1, useNativeDriver: true, speed: 30, bounciness: 6,
    }).start();
  }, [scaleAnim]);

  return (
    <Animated.View style={[styles.scaleWrap, { transform: [{ scale: scaleAnim }] }]}>
      <Pressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={onPress}
        style={[styles.button, { backgroundColor: colors.accent }]}
      >
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={styles.text}>Log food</Text>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  scaleWrap: {
    borderRadius: radius.full,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: radius.full,
    gap: spacing.sm,
  },
  text: { fontSize: 17, fontWeight: '600', color: '#fff' },
});
