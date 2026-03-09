import { darkColors, lightColors, spacing, radius, createShadows, type ThemeColors } from '../../utils/theme';

describe('darkColors', () => {
  it('has all required theme color keys', () => {
    const requiredKeys: (keyof ThemeColors)[] = [
      'bg', 'card', 'cardLight', 'textPrimary', 'textSecondary', 'textMuted',
      'accent', 'protein', 'carbs', 'fat', 'separator', 'ringTrack',
    ];
    requiredKeys.forEach((key) => {
      expect(darkColors[key]).toBeDefined();
      expect(typeof darkColors[key]).toBe('string');
    });
  });

  it('uses hex color format', () => {
    Object.values(darkColors).forEach((color) => {
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });
  });

  it('has a dark background', () => {
    // Dark theme should have low luminance bg
    expect(darkColors.bg).not.toBe(lightColors.bg);
  });

  it('has white/light text for contrast on dark bg', () => {
    expect(darkColors.textPrimary).toBe('#FFFFFF');
  });
});

describe('lightColors', () => {
  it('has all required theme color keys', () => {
    const requiredKeys: (keyof ThemeColors)[] = [
      'bg', 'card', 'cardLight', 'textPrimary', 'textSecondary', 'textMuted',
      'accent', 'protein', 'carbs', 'fat', 'separator', 'ringTrack',
    ];
    requiredKeys.forEach((key) => {
      expect(lightColors[key]).toBeDefined();
      expect(typeof lightColors[key]).toBe('string');
    });
  });

  it('uses hex color format', () => {
    Object.values(lightColors).forEach((color) => {
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });
  });

  it('has dark text for contrast on light bg', () => {
    expect(lightColors.textPrimary).toBe('#1C1C1E');
  });
});

describe('color consistency', () => {
  it('both themes share the same accent color', () => {
    expect(darkColors.accent).toBe(lightColors.accent);
  });

  it('both themes have distinct bg, card, and text values', () => {
    expect(darkColors.bg).not.toBe(lightColors.bg);
    expect(darkColors.card).not.toBe(lightColors.card);
    expect(darkColors.textPrimary).not.toBe(lightColors.textPrimary);
  });

  it('macro colors (protein, carbs, fat) are distinct from each other in both themes', () => {
    expect(darkColors.protein).not.toBe(darkColors.carbs);
    expect(darkColors.carbs).not.toBe(darkColors.fat);
    expect(darkColors.protein).not.toBe(darkColors.fat);
    expect(lightColors.protein).not.toBe(lightColors.carbs);
    expect(lightColors.carbs).not.toBe(lightColors.fat);
    expect(lightColors.protein).not.toBe(lightColors.fat);
  });
});

describe('spacing', () => {
  it('has all spacing scale keys', () => {
    expect(spacing.xs).toBe(4);
    expect(spacing.sm).toBe(8);
    expect(spacing.md).toBe(16);
    expect(spacing.lg).toBe(20);
    expect(spacing.xl).toBe(24);
    expect(spacing.xxl).toBe(32);
  });

  it('values increase monotonically', () => {
    const values = [spacing.xs, spacing.sm, spacing.md, spacing.lg, spacing.xl, spacing.xxl];
    for (let i = 1; i < values.length; i++) {
      expect(values[i]).toBeGreaterThan(values[i - 1]);
    }
  });

  it('all values are positive numbers', () => {
    Object.values(spacing).forEach((val) => {
      expect(typeof val).toBe('number');
      expect(val).toBeGreaterThan(0);
    });
  });
});

describe('radius', () => {
  it('has all border radius keys', () => {
    expect(radius.sm).toBeDefined();
    expect(radius.md).toBeDefined();
    expect(radius.lg).toBeDefined();
    expect(radius.xl).toBeDefined();
    expect(radius.full).toBeDefined();
  });

  it('full radius is very large for circular shapes', () => {
    expect(radius.full).toBeGreaterThanOrEqual(999);
  });

  it('values increase monotonically', () => {
    expect(radius.sm).toBeLessThan(radius.md);
    expect(radius.md).toBeLessThan(radius.lg);
    expect(radius.lg).toBeLessThan(radius.xl);
    expect(radius.xl).toBeLessThan(radius.full);
  });
});

describe('createShadows', () => {
  it('returns card shadow for dark mode', () => {
    const shadows = createShadows(true);
    expect(shadows.card).toBeDefined();
  });

  it('returns card shadow for light mode', () => {
    const shadows = createShadows(false);
    expect(shadows.card).toBeDefined();
  });

  it('dark mode shadows have higher opacity than light mode', () => {
    const darkShadows = createShadows(true);
    const lightShadows = createShadows(false);
    // On iOS we expect shadow properties
    if (darkShadows.card && 'shadowOpacity' in darkShadows.card) {
      expect(
        (darkShadows.card as any).shadowOpacity
      ).toBeGreaterThan(
        (lightShadows.card as any).shadowOpacity
      );
    }
  });
});
