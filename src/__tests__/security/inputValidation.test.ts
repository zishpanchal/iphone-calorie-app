/**
 * Security & input validation tests.
 * These tests verify the app handles malicious, unexpected, and edge-case
 * inputs without crashing, data corruption, or unintended behavior.
 */

import { useFoodStore } from '../../store/foodStore';
import { scaleNutrition, getVariantLabel } from '../../services/foodService';

// Mock foodService, axios, and other dependencies so aiService can be imported
jest.mock('axios');
jest.mock('../../services/foodService', () => {
  const actual = jest.requireActual('../../services/foodService');
  return {
    ...actual,
    searchFood: jest.fn().mockResolvedValue({ common: [], branded: [] }),
    searchVariants: jest.fn().mockResolvedValue([]),
  };
});
jest.mock('../../services/locationService', () => ({
  getUserLocation: jest.fn().mockResolvedValue({ region: 'US_WEST', country: 'US' }),
}));
jest.mock('../../services/brandRanking', () => ({
  sortBrandsByRegion: jest.fn((items: any[]) => items),
}));

import { smartSearchAI, isAIConfigured } from '../../services/aiService';
import { formatCalories, formatMacro, formatDate } from '../../utils/formatters';
import { FoodItem, LoggedFood, NutritionInfo } from '../../types/food';

// ── Helper ─────────────────────────────────────────────────────

const makeLoggedFood = (overrides?: Partial<LoggedFood>): LoggedFood => ({
  id: 'test-food',
  name: 'Test',
  nutrition: { calories: 100, protein: 10, carbs: 15, fat: 5 },
  source: 'usda',
  loggedAt: new Date(),
  quantity: 1,
  ...overrides,
});

beforeEach(() => {
  const today = new Date().toISOString().split('T')[0];
  useFoodStore.setState({
    dailyLogs: {},
    currentDate: today,
    recentFoods: [],
    goals: { calories: 2000, protein: 150, carbs: 250, fat: 65 },
    mealPresets: { breakfast: [], lunch: [], dinner: [] },
  });
});

// ── XSS / Injection in food names ─────────────────────────────

describe('XSS / injection resistance', () => {
  it('stores script tag in food name without executing', () => {
    const maliciousFood = makeLoggedFood({
      id: 'xss-1',
      name: '<script>alert("xss")</script>',
    });
    useFoodStore.getState().addFoodToLog(maliciousFood);
    const log = useFoodStore.getState().getTodayLog();
    expect(log!.foods[0].name).toBe('<script>alert("xss")</script>');
    // React Native Text components auto-escape HTML, so this is safe
  });

  it('handles SQL injection-like strings in food name', () => {
    const food = makeLoggedFood({
      id: 'sqli-1',
      name: "'; DROP TABLE foods; --",
    });
    useFoodStore.getState().addFoodToLog(food);
    const log = useFoodStore.getState().getTodayLog();
    expect(log!.foods[0].name).toBe("'; DROP TABLE foods; --");
    expect(log!.foods).toHaveLength(1);
  });

  it('handles unicode/emoji in food names', () => {
    const food = makeLoggedFood({
      id: 'emoji-1',
      name: '🍕 Pizza 🍕',
    });
    useFoodStore.getState().addFoodToLog(food);
    expect(useFoodStore.getState().getTodayLog()!.foods[0].name).toBe('🍕 Pizza 🍕');
  });

  it('handles extremely long food names', () => {
    const longName = 'A'.repeat(10000);
    const food = makeLoggedFood({ id: 'long-name', name: longName });
    useFoodStore.getState().addFoodToLog(food);
    expect(useFoodStore.getState().getTodayLog()!.foods[0].name).toBe(longName);
  });

  it('handles empty food name', () => {
    const food = makeLoggedFood({ id: 'empty-name', name: '' });
    useFoodStore.getState().addFoodToLog(food);
    expect(useFoodStore.getState().getTodayLog()!.foods[0].name).toBe('');
  });

  it('handles null-byte in food name', () => {
    const food = makeLoggedFood({ id: 'null-byte', name: 'food\x00name' });
    useFoodStore.getState().addFoodToLog(food);
    expect(useFoodStore.getState().getTodayLog()!.foods).toHaveLength(1);
  });
});

// ── Numeric boundary tests ────────────────────────────────────

describe('numeric boundary handling', () => {
  it('handles NaN calories gracefully', () => {
    const result = formatCalories(NaN);
    expect(typeof result).toBe('string');
  });

  it('handles Infinity calories gracefully', () => {
    const result = formatCalories(Infinity);
    expect(typeof result).toBe('string');
  });

  it('handles negative Infinity calories gracefully', () => {
    const result = formatCalories(-Infinity);
    expect(typeof result).toBe('string');
  });

  it('handles NaN in formatMacro', () => {
    const result = formatMacro(NaN);
    expect(typeof result).toBe('string');
  });

  it('handles very large nutrition values', () => {
    const food = makeLoggedFood({
      nutrition: {
        calories: Number.MAX_SAFE_INTEGER,
        protein: Number.MAX_SAFE_INTEGER,
        carbs: Number.MAX_SAFE_INTEGER,
        fat: Number.MAX_SAFE_INTEGER,
      },
      quantity: 1,
    });
    useFoodStore.getState().addFoodToLog(food);
    const log = useFoodStore.getState().getTodayLog();
    expect(log).toBeDefined();
    expect(log!.totalCalories).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('handles zero quantity in food log', () => {
    const food = makeLoggedFood({ quantity: 0 });
    useFoodStore.getState().addFoodToLog(food);
    const log = useFoodStore.getState().getTodayLog();
    expect(log!.totalCalories).toBe(0);
  });

  it('handles fractional quantity', () => {
    const food = makeLoggedFood({
      nutrition: { calories: 100, protein: 10, carbs: 15, fat: 5 },
      quantity: 0.5,
    });
    useFoodStore.getState().addFoodToLog(food);
    const log = useFoodStore.getState().getTodayLog();
    expect(log!.totalCalories).toBe(50);
    expect(log!.totalProtein).toBe(5);
  });
});

// ── scaleNutrition edge cases ─────────────────────────────────

describe('scaleNutrition edge cases', () => {
  const base: NutritionInfo = {
    calories: 200, protein: 25, carbs: 10, fat: 8,
  };

  it('handles negative grams (should not crash)', () => {
    const result = scaleNutrition(base, -100);
    expect(typeof result.calories).toBe('number');
  });

  it('handles extremely large grams', () => {
    const result = scaleNutrition(base, 1000000);
    expect(result.calories).toBe(2000000);
  });

  it('handles fractional grams', () => {
    const result = scaleNutrition(base, 0.5);
    expect(result.calories).toBe(1);
  });

  it('handles base with all zeros', () => {
    const zero: NutritionInfo = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    const result = scaleNutrition(zero, 200);
    expect(result.calories).toBe(0);
    expect(result.protein).toBe(0);
  });
});

// ── Store concurrency / race-like scenarios ───────────────────

describe('store data integrity under rapid mutations', () => {
  it('handles rapid add/remove cycles without corruption', () => {
    for (let i = 0; i < 100; i++) {
      const food = makeLoggedFood({ id: `rapid-${i}`, quantity: 1 });
      useFoodStore.getState().addFoodToLog(food);
    }
    for (let i = 0; i < 100; i++) {
      useFoodStore.getState().removeFoodByIndex(0);
    }

    const log = useFoodStore.getState().getTodayLog();
    expect(log!.foods).toHaveLength(0);
    expect(log!.totalCalories).toBe(0);
    expect(log!.totalProtein).toBe(0);
    expect(log!.totalCarbs).toBe(0);
    expect(log!.totalFat).toBe(0);
  });

  it('handles adding same food id multiple times (no dedup in log)', () => {
    const food = makeLoggedFood({ id: 'same-id', quantity: 1 });
    useFoodStore.getState().addFoodToLog(food);
    useFoodStore.getState().addFoodToLog(food);
    useFoodStore.getState().addFoodToLog(food);

    const log = useFoodStore.getState().getTodayLog();
    expect(log!.foods).toHaveLength(3);
    expect(log!.totalCalories).toBe(300); // 100 * 3
  });

  it('removeFoodFromLog removes ALL matching ids', () => {
    const food1 = makeLoggedFood({ id: 'dup-id', quantity: 1 });
    const food2 = makeLoggedFood({ id: 'dup-id', quantity: 1 });
    useFoodStore.getState().addFoodToLog(food1);
    useFoodStore.getState().addFoodToLog(food2);

    const today = useFoodStore.getState().currentDate;
    useFoodStore.getState().removeFoodFromLog(today, 'dup-id');

    const log = useFoodStore.getState().getTodayLog();
    expect(log!.foods).toHaveLength(0);
  });
});

// ── Date-related edge cases ───────────────────────────────────

describe('date edge cases', () => {
  it('handles invalid date string in setCurrentDate (stores as-is)', () => {
    useFoodStore.getState().setCurrentDate('not-a-date');
    expect(useFoodStore.getState().currentDate).toBe('not-a-date');
  });

  it('handles empty string date', () => {
    useFoodStore.getState().setCurrentDate('');
    expect(useFoodStore.getState().currentDate).toBe('');
  });

  it('logs to the correct date after date change', () => {
    useFoodStore.getState().setCurrentDate('2025-01-01');
    useFoodStore.getState().addFoodToLog(makeLoggedFood({ id: 'new-year' }));

    expect(useFoodStore.getState().dailyLogs['2025-01-01']).toBeDefined();
    expect(useFoodStore.getState().dailyLogs['2025-01-01'].foods[0].id).toBe('new-year');
  });
});

// ── AI input sanitization ─────────────────────────────────────

describe('AI service input handling', () => {
  it('handles injection attempts in smartSearchAI without throwing', async () => {
    await expect(smartSearchAI('${process.env.SECRET}')).resolves.toBeDefined();
    await expect(smartSearchAI('{{constructor.constructor("return process")()}}')).resolves.toBeDefined();
  });

  it('handles special regex characters safely', async () => {
    await expect(smartSearchAI('food (with) [brackets] {braces}')).resolves.toBeDefined();
    await expect(smartSearchAI('price: $5.99/lb')).resolves.toBeDefined();
  });

  it('handles null-like strings', async () => {
    await expect(smartSearchAI('null')).resolves.toBeDefined();
    await expect(smartSearchAI('undefined')).resolves.toBeDefined();
    await expect(smartSearchAI('NaN')).resolves.toBeDefined();
  });

  it('isAIConfigured does not throw', () => {
    expect(() => isAIConfigured()).not.toThrow();
  });
});

// ── getVariantLabel edge cases ────────────────────────────────

describe('getVariantLabel edge cases', () => {
  it('handles matching fullName and baseName', () => {
    const label = getVariantLabel('Chicken', 'Chicken');
    expect(typeof label).toBe('string');
  });

  it('handles comma-only input', () => {
    expect(() => getVariantLabel(',,,', 'Test')).not.toThrow();
  });

  it('handles unicode in variant label', () => {
    const label = getVariantLabel('Crème brûlée, flambéed', 'Crème brûlée');
    expect(typeof label).toBe('string');
  });
});

// ── Goals validation ──────────────────────────────────────────

describe('goals input validation', () => {
  it('accepts negative goals (app should handle UI-side)', () => {
    useFoodStore.getState().setGoals({
      calories: -100, protein: -50, carbs: -30, fat: -20,
    });
    expect(useFoodStore.getState().goals.calories).toBe(-100);
  });

  it('accepts float goals', () => {
    useFoodStore.getState().setGoals({
      calories: 1999.5, protein: 149.9, carbs: 249.5, fat: 64.5,
    });
    expect(useFoodStore.getState().goals.calories).toBe(1999.5);
  });

  it('accepts extremely large goals', () => {
    useFoodStore.getState().setGoals({
      calories: 99999, protein: 9999, carbs: 9999, fat: 9999,
    });
    expect(useFoodStore.getState().goals.calories).toBe(99999);
  });
});

// ── Meal preset edge cases ────────────────────────────────────

describe('meal preset edge cases', () => {
  it('handles empty food id in preset removal', () => {
    const food: FoodItem = {
      id: '', name: 'Empty ID Food',
      nutrition: { calories: 100, protein: 10, carbs: 15, fat: 5 },
      source: 'usda',
    };
    useFoodStore.getState().addFoodToPreset('breakfast', food);
    expect(useFoodStore.getState().mealPresets.breakfast).toHaveLength(1);

    useFoodStore.getState().removeFoodFromPreset('breakfast', '');
    expect(useFoodStore.getState().mealPresets.breakfast).toHaveLength(0);
  });

  it('replaces entire preset without affecting daily log', () => {
    useFoodStore.getState().addFoodToLog(makeLoggedFood({ id: 'logged' }));
    useFoodStore.getState().setMealPreset('lunch', [
      { id: 'preset-1', name: 'Salad', nutrition: { calories: 50, protein: 3, carbs: 8, fat: 1 }, source: 'custom' },
    ]);

    const log = useFoodStore.getState().getTodayLog();
    expect(log!.foods[0].id).toBe('logged');
    expect(useFoodStore.getState().mealPresets.lunch).toHaveLength(1);
  });
});
