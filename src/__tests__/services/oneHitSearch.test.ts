import { isOneHitQuery, __testing__ } from '../../services/aiService';

const { reconcileOneHitMacros, lookupRefNutrition, COMMON_FOOD_REF } = __testing__;

// ── lookupRefNutrition — reference table lookup ──────────────

describe('lookupRefNutrition', () => {
  it('finds exact match for "baked white potato"', () => {
    const ref = lookupRefNutrition('baked white potato');
    expect(ref).not.toBeNull();
    expect(ref!.calories).toBe(93);
    expect(ref!.carbs).toBe(21.2);
  });

  it('finds match case-insensitively', () => {
    const ref = lookupRefNutrition('Baked White Potato');
    expect(ref).not.toBeNull();
    expect(ref!.calories).toBe(93);
  });

  it('finds match via substring: "Grilled Chicken Breast" includes "chicken breast"', () => {
    const ref = lookupRefNutrition('Grilled Chicken Breast');
    expect(ref).not.toBeNull();
    // Should match either 'grilled chicken breast' or 'chicken breast'
    expect(ref!.protein).toBeGreaterThanOrEqual(22);
  });

  it('finds match via key substring: "banana" matches reference', () => {
    const ref = lookupRefNutrition('banana');
    expect(ref).not.toBeNull();
    expect(ref!.calories).toBe(89);
  });

  it('returns null for unknown foods', () => {
    expect(lookupRefNutrition('dragon fruit mousse')).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(lookupRefNutrition('')).toBeNull();
  });
});

// ── reconcileOneHitMacros — cross-validation ──────────────────

describe('reconcileOneHitMacros', () => {
  it('uses averaged values when per-100g and total are consistent', () => {
    const result = reconcileOneHitMacros({
      name: 'Test Food',
      prepMethod: 'Raw',
      baseFoodName: 'test food xyz',
      grams: 200,
      calories: 200,        // total for 200g → 100/100g
      protein: 10,
      carbs: 20,
      fat: 5,
      caloriesPer100g: 100, // matches derived: 200*100/200 = 100
      proteinPer100g: 5,
      carbsPer100g: 10,
      fatPer100g: 2.5,
    });
    // Averaged: (100 + 100) / 2 = 100
    expect(result.calories).toBe(100);
    expect(result.protein).toBe(5);
    expect(result.carbs).toBe(10);
    expect(result.fat).toBe(2.5);
  });

  it('uses derived values when per-100g and total are INCONSISTENT (>20% off)', () => {
    // Simulates the baked potato bug: Gemini returns 36 kcal/100g but 186 total for 200g
    const result = reconcileOneHitMacros({
      name: 'Baked White Potato',
      prepMethod: 'Baked',
      baseFoodName: 'white potato baked',
      grams: 200,
      calories: 186,          // total for 200g — correct
      protein: 5,
      carbs: 42,
      fat: 0.2,
      caloriesPer100g: 36,    // WRONG — should be 93
      proteinPer100g: 1.2,
      carbsPer100g: 8.5,
      fatPer100g: 0.05,
    });
    // Should use reference values since "baked white potato" is in the table
    // However: derived 93 matches reference 93 exactly, so no override triggered.
    // Derived carbs = 42*100/200 = 21 (close enough to ref 21.2)
    expect(result.calories).toBe(93);
    expect(result.carbs).toBe(21);
  });

  it('overrides with reference when Gemini values differ >25% from known food', () => {
    const result = reconcileOneHitMacros({
      name: 'Grilled Chicken Breast',
      prepMethod: 'Grilled',
      baseFoodName: 'chicken breast grilled',
      grams: 150,
      calories: 120,          // total for 150g → 80/100g (too low)
      protein: 30,
      carbs: 0,
      fat: 2,
      caloriesPer100g: 80,   // WRONG — should be 165
      proteinPer100g: 20,
      carbsPer100g: 0,
      fatPer100g: 1.3,
    });
    // Should use reference: 165 kcal, 31g P, 0g C, 3.6g F per 100g
    expect(result.calories).toBe(165);
    expect(result.protein).toBe(31);
  });

  it('uses Gemini values when no reference exists and values are consistent', () => {
    const result = reconcileOneHitMacros({
      name: 'Exotic Berry Smoothie',
      prepMethod: 'Blended',
      baseFoodName: 'exotic berry smoothie',
      grams: 300,
      calories: 195,
      protein: 6,
      carbs: 45,
      fat: 1.5,
      caloriesPer100g: 65,
      proteinPer100g: 2,
      carbsPer100g: 15,
      fatPer100g: 0.5,
    });
    // Derived: 195*100/300 = 65 — matches per100g — should average
    expect(result.calories).toBe(65);
    expect(result.protein).toBe(2);
  });

  it('handles zero grams gracefully (returns per-100g as-is)', () => {
    const result = reconcileOneHitMacros({
      name: 'Something',
      prepMethod: 'Raw',
      baseFoodName: 'something xyz',
      grams: 0,
      calories: 100,
      protein: 5,
      carbs: 15,
      fat: 3,
      caloriesPer100g: 100,
      proteinPer100g: 5,
      carbsPer100g: 15,
      fatPer100g: 3,
    });
    expect(result.calories).toBe(100);
  });

  it('correctly handles the exact user-reported bug: 72 kcal for 200g baked potato', () => {
    // This is the exact scenario: Gemini returns 72 kcal total and 36 per-100g
    const result = reconcileOneHitMacros({
      name: 'Baked White Potato',
      prepMethod: 'Baked',
      baseFoodName: 'white potato baked',
      grams: 200,
      calories: 72,           // Gemini's bad total
      protein: 2,
      carbs: 17,
      fat: 0.1,
      caloriesPer100g: 36,    // Gemini's bad per-100g
      proteinPer100g: 1,
      carbsPer100g: 8.5,
      fatPer100g: 0.05,
    });
    // Both total and per-100g are bad, but reference lookup should save us
    // Reference: 93 kcal, 2.5g P, 21.2g C, 0.1g F per 100g
    expect(result.calories).toBe(93);
    expect(result.carbs).toBe(21.2);
    expect(result.protein).toBe(2.5);
    expect(result.fat).toBe(0.1);
  });
});

// ── COMMON_FOOD_REF — sanity checks ──────────────────────────

describe('COMMON_FOOD_REF', () => {
  it('contains baked white potato with correct values', () => {
    const ref = COMMON_FOOD_REF['baked white potato'];
    expect(ref).toBeDefined();
    expect(ref.calories).toBe(93);
    expect(ref.protein).toBe(2.5);
    expect(ref.carbs).toBe(21.2);
    expect(ref.fat).toBe(0.1);
  });

  it('contains chicken breast', () => {
    const ref = COMMON_FOOD_REF['chicken breast'];
    expect(ref).toBeDefined();
    expect(ref.calories).toBe(165);
    expect(ref.protein).toBe(31);
  });

  it('contains cooked white rice', () => {
    const ref = COMMON_FOOD_REF['cooked white rice'];
    expect(ref).toBeDefined();
    expect(ref.calories).toBe(130);
    expect(ref.carbs).toBe(28.2);
  });

  it('has at least 30 entries for coverage', () => {
    expect(Object.keys(COMMON_FOOD_REF).length).toBeGreaterThanOrEqual(30);
  });
});

// ── isOneHitQuery — detection logic ──────────────────────────

describe('isOneHitQuery', () => {
  describe('returns true for specific queries with weight + food', () => {
    it('"Baked 200g white potatoes"', () => {
      expect(isOneHitQuery('Baked 200g white potatoes')).toBe(true);
    });

    it('"150g grilled chicken breast"', () => {
      expect(isOneHitQuery('150g grilled chicken breast')).toBe(true);
    });

    it('"200g rice"', () => {
      expect(isOneHitQuery('200g rice')).toBe(true);
    });

    it('"6 oz salmon"', () => {
      expect(isOneHitQuery('6 oz salmon')).toBe(true);
    });

    it('"1 cup oats"', () => {
      expect(isOneHitQuery('1 cup oats')).toBe(true);
    });

    it('"100 grams chicken"', () => {
      expect(isOneHitQuery('100 grams chicken')).toBe(true);
    });

    it('"1 lb ground beef"', () => {
      expect(isOneHitQuery('1 lb ground beef')).toBe(true);
    });

    it('"250g cooked pasta"', () => {
      expect(isOneHitQuery('250g cooked pasta')).toBe(true);
    });

    it('"3 scrambled eggs"', () => {
      expect(isOneHitQuery('3 scrambled eggs')).toBe(true);
    });

    it('"2 boiled eggs"', () => {
      expect(isOneHitQuery('2 boiled eggs')).toBe(true);
    });

    it('"1.5 cups brown rice"', () => {
      expect(isOneHitQuery('1.5 cups brown rice')).toBe(true);
    });

    it('"300g baked sweet potato"', () => {
      expect(isOneHitQuery('300g baked sweet potato')).toBe(true);
    });

    it('"8oz grilled steak"', () => {
      expect(isOneHitQuery('8oz grilled steak')).toBe(true);
    });

    it('"50g almonds"', () => {
      expect(isOneHitQuery('50g almonds')).toBe(true);
    });
  });

  describe('returns false for vague / non-specific queries', () => {
    it('"chicken"', () => {
      expect(isOneHitQuery('chicken')).toBe(false);
    });

    it('"baked potatoes"', () => {
      expect(isOneHitQuery('baked potatoes')).toBe(false);
    });

    it('"rice"', () => {
      expect(isOneHitQuery('rice')).toBe(false);
    });

    it('empty string', () => {
      expect(isOneHitQuery('')).toBe(false);
    });

    it('"200g"', () => {
      expect(isOneHitQuery('200g')).toBe(false);
    });

    it('"chicken breast"', () => {
      expect(isOneHitQuery('chicken breast')).toBe(false);
    });

    it('"grilled chicken"', () => {
      expect(isOneHitQuery('grilled chicken')).toBe(false);
    });

    it('"egg"', () => {
      expect(isOneHitQuery('egg')).toBe(false);
    });

    it('"whataburger"', () => {
      expect(isOneHitQuery('whataburger')).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('handles extra whitespace', () => {
      expect(isOneHitQuery('  200g   chicken  ')).toBe(true);
    });

    it('case insensitive', () => {
      expect(isOneHitQuery('BAKED 200G WHITE POTATOES')).toBe(true);
    });

    it('handles decimal weights', () => {
      expect(isOneHitQuery('1.5 lb chicken')).toBe(true);
    });

    it('"a" alone is too short', () => {
      expect(isOneHitQuery('a')).toBe(false);
    });

    it('single word with number rejected', () => {
      expect(isOneHitQuery('200g')).toBe(false);
    });
  });
});
