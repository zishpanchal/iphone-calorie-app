import { NutritionInfo, FoodItem, LoggedFood, DailyLog, SearchResults, ServingOption } from '../../types/food';

// ── NutritionInfo ─────────────────────────────────────────────

describe('NutritionInfo type contract', () => {
  it('accepts minimal required fields', () => {
    const nutrition: NutritionInfo = {
      calories: 200,
      protein: 25,
      carbs: 10,
      fat: 8,
    };
    expect(nutrition.calories).toBe(200);
    expect(nutrition.protein).toBe(25);
    expect(nutrition.carbs).toBe(10);
    expect(nutrition.fat).toBe(8);
    expect(nutrition.fiber).toBeUndefined();
    expect(nutrition.sugar).toBeUndefined();
    expect(nutrition.sodium).toBeUndefined();
    expect(nutrition.servingSize).toBeUndefined();
    expect(nutrition.servingWeightGrams).toBeUndefined();
  });

  it('accepts all optional fields', () => {
    const nutrition: NutritionInfo = {
      calories: 200,
      protein: 25,
      carbs: 10,
      fat: 8,
      fiber: 3,
      sugar: 2,
      sodium: 400,
      servingSize: '1 cup (240g)',
      servingWeightGrams: 240,
    };
    expect(nutrition.fiber).toBe(3);
    expect(nutrition.sugar).toBe(2);
    expect(nutrition.sodium).toBe(400);
    expect(nutrition.servingSize).toBe('1 cup (240g)');
    expect(nutrition.servingWeightGrams).toBe(240);
  });
});

// ── FoodItem ──────────────────────────────────────────────────

describe('FoodItem type contract', () => {
  it('accepts a valid USDA food item', () => {
    const item: FoodItem = {
      id: 'usda-12345',
      name: 'Chicken Breast',
      nutrition: { calories: 165, protein: 31, carbs: 0, fat: 3.6 },
      source: 'usda',
    };
    expect(item.source).toBe('usda');
    expect(item.brandName).toBeUndefined();
    expect(item.imageUrl).toBeUndefined();
    expect(item.servings).toBeUndefined();
  });

  it('accepts a branded food item with all fields', () => {
    const item: FoodItem = {
      id: 'off-789',
      name: 'Chobani Greek Yogurt',
      description: '150g',
      nutrition: { calories: 100, protein: 17, carbs: 6, fat: 0.7 },
      source: 'openfoodfacts',
      brandName: 'Chobani',
      imageUrl: 'https://example.com/yogurt.jpg',
      servings: [
        { label: '1 container (150g)', gramWeight: 150 },
        { label: '100 g', gramWeight: 100 },
      ],
    };
    expect(item.brandName).toBe('Chobani');
    expect(item.imageUrl).toBeDefined();
    expect(item.servings).toHaveLength(2);
  });

  it('supports all valid source types', () => {
    const sources: FoodItem['source'][] = ['usda', 'openfoodfacts', 'custom', 'ai'];
    sources.forEach((source) => {
      const item: FoodItem = {
        id: `${source}-1`,
        name: 'Test',
        nutrition: { calories: 0, protein: 0, carbs: 0, fat: 0 },
        source,
      };
      expect(item.source).toBe(source);
    });
  });
});

// ── ServingOption ─────────────────────────────────────────────

describe('ServingOption type contract', () => {
  it('requires label and gramWeight', () => {
    const serving: ServingOption = {
      label: '1 breast',
      gramWeight: 170,
    };
    expect(serving.label).toBe('1 breast');
    expect(serving.gramWeight).toBe(170);
  });

  it('gramWeight should be a positive number', () => {
    const serving: ServingOption = { label: '100 g', gramWeight: 100 };
    expect(serving.gramWeight).toBeGreaterThan(0);
  });
});

// ── LoggedFood ────────────────────────────────────────────────

describe('LoggedFood type contract', () => {
  it('extends FoodItem with loggedAt and quantity', () => {
    const logged: LoggedFood = {
      id: 'food-1',
      name: 'Banana',
      nutrition: { calories: 89, protein: 1.1, carbs: 23, fat: 0.3 },
      source: 'usda',
      loggedAt: new Date(),
      quantity: 2,
    };
    expect(logged.quantity).toBe(2);
    expect(logged.loggedAt).toBeInstanceOf(Date);
  });

  it('quantity should be positive', () => {
    const logged: LoggedFood = {
      id: 'food-1',
      name: 'Banana',
      nutrition: { calories: 89, protein: 1.1, carbs: 23, fat: 0.3 },
      source: 'usda',
      loggedAt: new Date(),
      quantity: 1,
    };
    expect(logged.quantity).toBeGreaterThan(0);
  });
});

// ── DailyLog ──────────────────────────────────────────────────

describe('DailyLog type contract', () => {
  it('has a date string and food array with totals', () => {
    const log: DailyLog = {
      date: '2025-03-15',
      foods: [],
      totalCalories: 0,
      totalProtein: 0,
      totalCarbs: 0,
      totalFat: 0,
    };
    expect(log.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(log.foods).toHaveLength(0);
    expect(log.totalCalories).toBe(0);
  });

  it('date follows YYYY-MM-DD format', () => {
    const log: DailyLog = {
      date: '2025-12-31',
      foods: [],
      totalCalories: 0,
      totalProtein: 0,
      totalCarbs: 0,
      totalFat: 0,
    };
    expect(log.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

// ── SearchResults ─────────────────────────────────────────────

describe('SearchResults type contract', () => {
  it('has common and branded sections', () => {
    const results: SearchResults = {
      common: [],
      branded: [],
    };
    expect(Array.isArray(results.common)).toBe(true);
    expect(Array.isArray(results.branded)).toBe(true);
  });

  it('sections can contain FoodItems', () => {
    const item: FoodItem = {
      id: 'test-1',
      name: 'Test',
      nutrition: { calories: 100, protein: 10, carbs: 5, fat: 3 },
      source: 'usda',
    };
    const results: SearchResults = {
      common: [item],
      branded: [item],
    };
    expect(results.common).toHaveLength(1);
    expect(results.branded).toHaveLength(1);
  });
});

// ── Data integrity / edge case tests ─────────────────────────

describe('data integrity', () => {
  it('nutrition values should be non-negative for valid food', () => {
    const nutrition: NutritionInfo = {
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
    };
    expect(nutrition.calories).toBeGreaterThanOrEqual(0);
    expect(nutrition.protein).toBeGreaterThanOrEqual(0);
    expect(nutrition.carbs).toBeGreaterThanOrEqual(0);
    expect(nutrition.fat).toBeGreaterThanOrEqual(0);
  });

  it('calorie count should roughly match macro calculation (4/4/9 rule)', () => {
    const nutrition: NutritionInfo = {
      calories: 200,
      protein: 20, // 20*4 = 80
      carbs: 20,   // 20*4 = 80
      fat: 4.4,    // 4.4*9 = 39.6 → total ~200
    };
    const calculatedCals = nutrition.protein * 4 + nutrition.carbs * 4 + nutrition.fat * 9;
    expect(Math.abs(nutrition.calories - calculatedCals)).toBeLessThan(10);
  });
});
