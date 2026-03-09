import {
  getRegionalBrandScore,
  sortBrandsByRegion,
} from '../../services/brandRanking';
import type { Region } from '../../services/locationService';

// ── getRegionalBrandScore ────────────────────────────────────

describe('getRegionalBrandScore', () => {
  it('returns high score for popular US West brand', () => {
    const score = getRegionalBrandScore('In-N-Out', 'US_WEST');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns 0 for unknown brand', () => {
    const score = getRegionalBrandScore('Totally Random Brand XYZ', 'US_WEST');
    expect(score).toBe(0);
  });

  it('returns high score for Tim Hortons in Canada', () => {
    const score = getRegionalBrandScore('Tim Hortons', 'CANADA');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns high score for Chick-fil-A in US Southeast', () => {
    const score = getRegionalBrandScore('Chick-fil-A', 'US_SOUTHEAST');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns high score for Amul in India North', () => {
    const score = getRegionalBrandScore('Amul', 'INDIA_NORTH');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns high score for Nandini in India South', () => {
    const score = getRegionalBrandScore('Nandini', 'INDIA_SOUTH');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns high score for Greggs in UK', () => {
    const score = getRegionalBrandScore('Greggs', 'UK');
    expect(score).toBeGreaterThanOrEqual(8);
  });

  it('returns high score for Whataburger in US Southwest', () => {
    const score = getRegionalBrandScore('Whataburger', 'US_SOUTHWEST');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns high score for Tesco in UK', () => {
    const score = getRegionalBrandScore('Tesco', 'UK');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns high score for Haldirams in India North', () => {
    const score = getRegionalBrandScore("Haldiram's", 'INDIA_NORTH');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('uses fuzzy matching for brand substrings', () => {
    // "Trader Joe's Organic Granola" should match "trader joe's"
    const score = getRegionalBrandScore("Trader Joe's Organic Granola", 'US_WEST');
    expect(score).toBeGreaterThanOrEqual(9);
  });

  it('returns global brand score in UNKNOWN region', () => {
    // McDonald's is a global brand — should score even in UNKNOWN
    const score = getRegionalBrandScore("McDonald's", 'UNKNOWN');
    expect(score).toBeGreaterThanOrEqual(7);
  });

  it('is case-insensitive', () => {
    const score1 = getRegionalBrandScore('PUBLIX', 'US_SOUTHEAST');
    const score2 = getRegionalBrandScore('publix', 'US_SOUTHEAST');
    expect(score1).toBe(score2);
    expect(score1).toBeGreaterThanOrEqual(9);
  });

  it('returns 0 for empty brand name', () => {
    expect(getRegionalBrandScore('', 'US_WEST')).toBe(0);
  });
});

// ── sortBrandsByRegion ───────────────────────────────────────

describe('sortBrandsByRegion', () => {
  const makeBrandItem = (name: string, brandName?: string) => ({
    name,
    brandName,
    id: name,
    nutrition: { calories: 100, protein: 10, carbs: 15, fat: 5 },
    source: 'openfoodfacts' as const,
  });

  it('puts regionally popular brands first', () => {
    const items = [
      makeBrandItem('Random Brand Chips', 'Random Brand'),
      makeBrandItem("Trader Joe's Granola", "Trader Joe's"),
      makeBrandItem('Another Brand Yogurt', 'Another Brand'),
      makeBrandItem('In-N-Out Burger', 'In-N-Out'),
    ];

    const sorted = sortBrandsByRegion(items, 'US_WEST');

    // In-N-Out and Trader Joe's both score 10 — they should be at the top
    const topBrands = sorted.slice(0, 2).map((i) => i.brandName);
    expect(topBrands).toContain('In-N-Out');
    expect(topBrands).toContain("Trader Joe's");
  });

  it('sorts Canadian brands correctly', () => {
    const items = [
      makeBrandItem('Generic Yogurt', 'Generic'),
      makeBrandItem('Tim Hortons Coffee', 'Tim Hortons'),
      makeBrandItem("President's Choice Pasta", "President's Choice"),
    ];

    const sorted = sortBrandsByRegion(items, 'CANADA');
    expect(sorted[0].brandName).toBe('Tim Hortons');
    expect(sorted[1].brandName).toBe("President's Choice");
  });

  it('sorts Indian brands correctly for South India', () => {
    const items = [
      makeBrandItem('Random Snack', 'Random'),
      makeBrandItem('Nandini Milk', 'Nandini'),
      makeBrandItem('Amul Butter', 'Amul'),
    ];

    const sorted = sortBrandsByRegion(items, 'INDIA_SOUTH');
    // Nandini should be first (score 10 in South India)
    expect(sorted[0].brandName).toBe('Nandini');
  });

  it('preserves original order for unknown brands', () => {
    const items = [
      makeBrandItem('Alpha Brand', 'Alpha'),
      makeBrandItem('Beta Brand', 'Beta'),
      makeBrandItem('Gamma Brand', 'Gamma'),
    ];

    const sorted = sortBrandsByRegion(items, 'US_WEST');
    // All unknown → should preserve original order
    expect(sorted[0].brandName).toBe('Alpha');
    expect(sorted[1].brandName).toBe('Beta');
    expect(sorted[2].brandName).toBe('Gamma');
  });

  it('returns same array for UNKNOWN region', () => {
    const items = [
      makeBrandItem('Test 1', 'Test'),
      makeBrandItem('Test 2', 'Test 2'),
    ];

    const sorted = sortBrandsByRegion(items, 'UNKNOWN');
    expect(sorted).toBe(items); // reference equality — no sorting
  });

  it('handles empty array', () => {
    expect(sortBrandsByRegion([], 'US_WEST')).toEqual([]);
  });

  it('handles single item', () => {
    const items = [makeBrandItem('Solo', 'Solo')];
    expect(sortBrandsByRegion(items, 'US_WEST')).toBe(items);
  });

  it('gives different rankings for different regions', () => {
    const items = [
      makeBrandItem('Whataburger', 'Whataburger'),
      makeBrandItem("Culver's", "Culver's"),
      makeBrandItem('Publix', 'Publix'),
    ];

    const southwest = sortBrandsByRegion(items, 'US_SOUTHWEST');
    const midwest = sortBrandsByRegion(items, 'US_MIDWEST');
    const southeast = sortBrandsByRegion(items, 'US_SOUTHEAST');

    // Each region should put its own popular brand first
    expect(southwest[0].brandName).toBe('Whataburger');
    expect(midwest[0].brandName).toBe("Culver's");
    expect(southeast[0].brandName).toBe('Publix');
  });

  it('falls back to name for scoring when brandName is missing', () => {
    const items = [
      makeBrandItem('Random Food'),
      makeBrandItem("Trader Joe's Organic Rice"),
    ];

    const sorted = sortBrandsByRegion(items, 'US_WEST');
    expect(sorted[0].name).toBe("Trader Joe's Organic Rice");
  });
});

// ── Cross-region differentiation ─────────────────────────────

describe('cross-region brand differentiation', () => {
  const regions: Region[] = [
    'US_NORTHEAST', 'US_SOUTHEAST', 'US_MIDWEST', 'US_WEST', 'US_SOUTHWEST',
    'CANADA', 'UK', 'INDIA_NORTH', 'INDIA_SOUTH', 'AUSTRALIA', 'JAPAN',
  ];

  it('each region has at least one brand scoring 8+', () => {
    // Each region should have distinctive popular brands
    const testBrands: Record<string, string> = {
      US_NORTHEAST: 'Dunkin',
      US_SOUTHEAST: 'Chick-fil-A',
      US_MIDWEST: "Culver's",
      US_WEST: 'In-N-Out',
      US_SOUTHWEST: 'Whataburger',
      CANADA: 'Tim Hortons',
      UK: 'Greggs',
      INDIA_NORTH: "Haldiram's",
      INDIA_SOUTH: 'Nandini',
      AUSTRALIA: 'Woolworths',
      JAPAN: 'Lawson',
    };

    for (const [region, brand] of Object.entries(testBrands)) {
      const score = getRegionalBrandScore(brand, region as Region);
      expect(score).toBeGreaterThanOrEqual(8);
    }
  });
});
