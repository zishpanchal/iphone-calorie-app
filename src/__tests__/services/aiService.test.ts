// Mock all dependencies before importing aiService
jest.mock('axios');
jest.mock('../../services/foodService', () => ({
  searchFood: jest.fn().mockResolvedValue({ common: [], branded: [] }),
  searchVariants: jest.fn().mockResolvedValue([]),
  getVariantLabel: jest.fn().mockReturnValue(''),
  scaleNutrition: jest.fn(),
}));
jest.mock('../../services/locationService', () => ({
  getUserLocation: jest.fn().mockResolvedValue({ region: 'US_WEST', country: 'US' }),
}));
jest.mock('../../services/brandRanking', () => ({
  sortBrandsByRegion: jest.fn((items: any[]) => items),
}));

import { isAIConfigured, smartSearchAI, smartVariantsAI, __testing__ } from '../../services/aiService';
import { searchFood, searchVariants } from '../../services/foodService';
import axios from 'axios';
import { FoodItem } from '../../types/food';

const mockedAxios = axios as jest.Mocked<typeof axios>;
const mockedSearchFood = searchFood as jest.MockedFunction<typeof searchFood>;
const mockedSearchVariants = searchVariants as jest.MockedFunction<typeof searchVariants>;

// ── Fixture helpers ───────────────────────────────────────────

const makeFoodItem = (name: string, overrides?: Partial<FoodItem>): FoodItem => ({
  id: `usda-${name.toLowerCase().replace(/\s+/g, '-')}`,
  name,
  nutrition: { calories: 165, protein: 31, carbs: 0, fat: 3.6 },
  source: 'usda',
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  __testing__.clearCaches();
  mockedSearchFood.mockResolvedValue({ common: [], branded: [] });
  mockedSearchVariants.mockResolvedValue([]);
});

// ── isAIConfigured ────────────────────────────────────────────

describe('isAIConfigured', () => {
  it('returns a boolean', () => {
    expect(typeof isAIConfigured()).toBe('boolean');
  });

  it('returns false when no API key is set (default test env)', () => {
    expect(isAIConfigured()).toBe(false);
  });
});

// ── smartSearchAI ─────────────────────────────────────────────

describe('smartSearchAI', () => {
  it('falls back to raw USDA/OFF results when Gemini returns nothing', async () => {
    const mockFoods = [makeFoodItem('Chicken Breast')];
    mockedSearchFood.mockResolvedValue({ common: mockFoods, branded: [] });
    mockedAxios.post.mockResolvedValue({
      data: { candidates: [{ content: { parts: [{ text: JSON.stringify({ foods: [] }) }] } }] },
    });

    const result = await smartSearchAI('chicken');
    expect(result.common).toHaveLength(1);
    expect(result.common[0].name).toBe('Chicken Breast');
  });

  it('falls back to raw results when Gemini fails', async () => {
    const mockFoods = [makeFoodItem('Rice')];
    mockedSearchFood.mockResolvedValue({ common: mockFoods, branded: [] });
    mockedAxios.post.mockRejectedValue(new Error('API Error'));

    const result = await smartSearchAI('rice');
    expect(result.common).toHaveLength(1);
  });

  it('returns curated results when Gemini succeeds and USDA matches exist', async () => {
    const usdaFoods = [
      makeFoodItem('Chicken Breast'),
      makeFoodItem('Chicken Thigh'),
    ];
    mockedSearchFood.mockResolvedValue({ common: usdaFoods, branded: [] });

    mockedAxios.post.mockResolvedValue({
      data: {
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                foods: [
                  { name: 'Chicken Breast', calories: 165, protein: 31, carbs: 0, fat: 3.6 },
                  { name: 'Chicken Thigh', calories: 209, protein: 26, carbs: 0, fat: 11 },
                ],
              }),
            }],
          },
        }],
      },
    });

    const result = await smartSearchAI('chicken');
    expect(result.common.length).toBeGreaterThanOrEqual(2);
  });

  it('creates AI fallback items when no USDA match found', async () => {
    mockedSearchFood.mockResolvedValue({ common: [], branded: [] });

    mockedAxios.post.mockResolvedValue({
      data: {
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                foods: [
                  { name: 'Mystery Food', calories: 100, protein: 5, carbs: 10, fat: 3 },
                ],
              }),
            }],
          },
        }],
      },
    });

    const result = await smartSearchAI('mystery');
    expect(result.common).toHaveLength(1);
    expect(result.common[0].source).toBe('ai');
    expect(result.common[0].name).toBe('Mystery Food');
    expect(result.common[0].nutrition.calories).toBe(100);
  });

  it('handles empty query gracefully', async () => {
    mockedSearchFood.mockResolvedValue({ common: [], branded: [] });
    mockedAxios.post.mockResolvedValue({
      data: { candidates: [{ content: { parts: [{ text: JSON.stringify({ foods: [] }) }] } }] },
    });

    const result = await smartSearchAI('');
    expect(result).toBeDefined();
    expect(Array.isArray(result.common)).toBe(true);
    expect(Array.isArray(result.branded)).toBe(true);
  });

  it('deduplicates branded results against curated common results', async () => {
    const food = makeFoodItem('Chicken Breast');
    const branded = makeFoodItem('Brand Chicken', { id: 'off-brand', source: 'openfoodfacts', brandName: 'Brand' });
    mockedSearchFood.mockResolvedValue({ common: [food], branded: [branded] });

    mockedAxios.post.mockResolvedValue({
      data: {
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                foods: [{ name: 'Chicken Breast', calories: 165, protein: 31, carbs: 0, fat: 3.6 }],
              }),
            }],
          },
        }],
      },
    });

    const result = await smartSearchAI('chicken');
    expect(result.branded.length).toBeLessThanOrEqual(1);
  });
});

// ── smartVariantsAI ───────────────────────────────────────────

describe('smartVariantsAI', () => {
  it('falls back to raw USDA variants when Gemini fails', async () => {
    const rawVariants = [makeFoodItem('Chicken Breast Grilled')];
    mockedSearchVariants.mockResolvedValue(rawVariants);
    mockedAxios.post.mockRejectedValue(new Error('API down'));

    const result = await smartVariantsAI('Chicken Breast');
    expect(result).toHaveLength(1);
  });

  it('falls back when Gemini returns empty variants', async () => {
    mockedSearchVariants.mockResolvedValue([makeFoodItem('Baked')]);
    mockedAxios.post.mockResolvedValue({
      data: { candidates: [{ content: { parts: [{ text: JSON.stringify({ variants: [] }) }] } }] },
    });

    const result = await smartVariantsAI('Potato');
    expect(result).toHaveLength(1);
  });

  it('returns AI-generated variants when Gemini succeeds', async () => {
    mockedSearchVariants.mockResolvedValue([]);
    mockedAxios.post.mockResolvedValue({
      data: {
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                variants: [
                  { method: 'Boiled', searchTerm: 'potato boiled', calories: 87, protein: 1.9, carbs: 20, fat: 0.1 },
                  { method: 'Baked', searchTerm: 'potato baked', calories: 93, protein: 2.5, carbs: 21, fat: 0.1 },
                ],
              }),
            }],
          },
        }],
      },
    });

    const result = await smartVariantsAI('Potato');
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('Boiled');
    expect(result[1].name).toBe('Baked');
    expect(result[0].source).toBe('ai');
  });

  it('AI-only variants have correct nutrition values', async () => {
    mockedSearchVariants.mockResolvedValue([]);
    mockedAxios.post.mockResolvedValue({
      data: {
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                variants: [
                  { method: 'Fried', searchTerm: 'potato fried', calories: 312, protein: 3.4, carbs: 41, fat: 15 },
                ],
              }),
            }],
          },
        }],
      },
    });

    const result = await smartVariantsAI('Potato');
    expect(result[0].nutrition.calories).toBe(312);
    expect(result[0].nutrition.protein).toBe(3.4);
    expect(result[0].nutrition.carbs).toBe(41);
    expect(result[0].nutrition.fat).toBe(15);
  });

  it('inherits donor servings from USDA variants for AI-only items', async () => {
    const usdaVariant = makeFoodItem('Potato Baked', {
      servings: [
        { label: '1 medium', gramWeight: 173 },
        { label: '100 g', gramWeight: 100 },
      ],
    });
    mockedSearchVariants.mockResolvedValue([usdaVariant]);
    mockedAxios.post.mockResolvedValue({
      data: {
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                variants: [
                  { method: 'Fried', searchTerm: 'potato fried', calories: 312, protein: 3.4, carbs: 41, fat: 15 },
                ],
              }),
            }],
          },
        }],
      },
    });

    const result = await smartVariantsAI('Potato');
    expect(result[0].servings).toBeDefined();
    expect(result[0].servings).toHaveLength(2);
  });
});

// ── Error resilience ──────────────────────────────────────────

describe('error resilience', () => {
  it('handles network timeout gracefully', async () => {
    mockedSearchFood.mockResolvedValue({ common: [], branded: [] });
    mockedAxios.post.mockRejectedValue({ code: 'ECONNABORTED', message: 'timeout' });

    const result = await smartSearchAI('test');
    expect(result).toBeDefined();
  });

  it('handles malformed Gemini response', async () => {
    mockedSearchFood.mockResolvedValue({ common: [], branded: [] });
    mockedAxios.post.mockResolvedValue({
      data: { candidates: [{ content: { parts: [{ text: 'not valid json' }] } }] },
    });

    const result = await smartSearchAI('test');
    expect(result).toBeDefined();
  });

  it('handles null response from Gemini', async () => {
    mockedSearchFood.mockResolvedValue({ common: [], branded: [] });
    mockedAxios.post.mockResolvedValue({ data: null });

    const result = await smartSearchAI('test');
    expect(result).toBeDefined();
  });

  it('handles Gemini returning unexpected structure', async () => {
    mockedSearchFood.mockResolvedValue({ common: [], branded: [] });
    mockedAxios.post.mockResolvedValue({
      data: { candidates: [{ content: { parts: [{ text: JSON.stringify({ unexpected: true }) }] } }] },
    });

    const result = await smartSearchAI('test');
    expect(result).toBeDefined();
  });
});
