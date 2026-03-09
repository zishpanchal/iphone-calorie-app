import { scaleNutrition, getVariantLabel } from '../../services/foodService';
import { NutritionInfo } from '../../types/food';

// ── scaleNutrition ────────────────────────────────────────────

describe('scaleNutrition', () => {
  const baseNutrition: NutritionInfo = {
    calories: 200,
    protein: 25,
    carbs: 10,
    fat: 8,
    fiber: 3,
    sugar: 2,
    sodium: 400,
    servingSize: '100g',
    servingWeightGrams: 100,
  };

  it('returns identical values for 100g (factor = 1)', () => {
    const result = scaleNutrition(baseNutrition, 100);
    expect(result.calories).toBe(200);
    expect(result.protein).toBe(25);
    expect(result.carbs).toBe(10);
    expect(result.fat).toBe(8);
  });

  it('doubles values for 200g', () => {
    const result = scaleNutrition(baseNutrition, 200);
    expect(result.calories).toBe(400);
    expect(result.protein).toBe(50);
    expect(result.carbs).toBe(20);
    expect(result.fat).toBe(16);
  });

  it('halves values for 50g', () => {
    const result = scaleNutrition(baseNutrition, 50);
    expect(result.calories).toBe(100);
    expect(result.protein).toBe(12.5);
    expect(result.carbs).toBe(5);
    expect(result.fat).toBe(4);
  });

  it('handles small serving sizes correctly', () => {
    const result = scaleNutrition(baseNutrition, 14); // 1 tbsp
    expect(result.calories).toBe(28);
    expect(result.protein).toBe(3.5);
  });

  it('handles zero grams (returns zeros)', () => {
    const result = scaleNutrition(baseNutrition, 0);
    expect(result.calories).toBe(0);
    expect(result.protein).toBe(0);
    expect(result.carbs).toBe(0);
    expect(result.fat).toBe(0);
  });

  it('scales optional nutrients (fiber, sugar, sodium)', () => {
    const result = scaleNutrition(baseNutrition, 200);
    expect(result.fiber).toBe(6);
    expect(result.sugar).toBe(4);
    expect(result.sodium).toBe(800);
  });

  it('preserves undefined for missing optional nutrients', () => {
    const minimal: NutritionInfo = {
      calories: 100,
      protein: 10,
      carbs: 15,
      fat: 5,
    };
    const result = scaleNutrition(minimal, 200);
    expect(result.fiber).toBeUndefined();
    expect(result.sugar).toBeUndefined();
    expect(result.sodium).toBeUndefined();
  });

  it('sets servingSize and servingWeightGrams to the target grams', () => {
    const result = scaleNutrition(baseNutrition, 170);
    expect(result.servingSize).toBe('170g');
    expect(result.servingWeightGrams).toBe(170);
  });

  it('rounds calories to integers', () => {
    const result = scaleNutrition(baseNutrition, 33);
    expect(Number.isInteger(result.calories)).toBe(true);
  });

  it('rounds protein/carbs/fat to 1 decimal place', () => {
    const result = scaleNutrition(baseNutrition, 33);
    const decimals = (n: number) => {
      const str = n.toString();
      const parts = str.split('.');
      return parts.length > 1 ? parts[1].length : 0;
    };
    expect(decimals(result.protein)).toBeLessThanOrEqual(1);
    expect(decimals(result.carbs)).toBeLessThanOrEqual(1);
    expect(decimals(result.fat)).toBeLessThanOrEqual(1);
  });

  it('rounds sodium to integers', () => {
    const result = scaleNutrition(baseNutrition, 33);
    if (result.sodium != null) {
      expect(Number.isInteger(result.sodium)).toBe(true);
    }
  });
});

// ── getVariantLabel ──────────────────────────────────────────

describe('getVariantLabel', () => {
  it('extracts cooking method from full description', () => {
    const label = getVariantLabel('Chicken breast, rotisserie', 'Chicken breast');
    expect(label.toLowerCase()).toContain('rotisserie');
  });

  it('returns "Plain / Unseasoned" when no method is present', () => {
    const label = getVariantLabel('Chicken breast, cooked', 'Chicken breast');
    expect(label).toBe('Plain / Unseasoned');
  });

  it('handles multiple cooking descriptors', () => {
    const label = getVariantLabel(
      'Chicken breast, baked, coated',
      'Chicken breast'
    );
    expect(label.toLowerCase()).toContain('coated');
  });

  it('strips survey junk like "skin not eaten"', () => {
    const label = getVariantLabel(
      'Chicken breast, rotisserie, skin not eaten',
      'Chicken breast'
    );
    expect(label.toLowerCase()).not.toContain('skin not eaten');
    expect(label.toLowerCase()).toContain('rotisserie');
  });

  it('handles empty full name gracefully', () => {
    const label = getVariantLabel('', 'Chicken');
    expect(typeof label).toBe('string');
  });
});
