import axios from 'axios';
import { FoodItem, NutritionInfo, SearchResults } from '../types/food';
import { getUserLocation } from './locationService';
import { sortBrandsByRegion } from './brandRanking';
import { searchLog, summarizeFoods } from '../utils/debugLogger';

// ─── USDA FoodData Central Configuration ─────────────────────────────────────
// Free API key — sign up at: https://fdc.nal.usda.gov/api-key-signup
// Then add to your .env file:
//   EXPO_PUBLIC_USDA_API_KEY=your_api_key
const USDA_API_KEY = process.env.EXPO_PUBLIC_USDA_API_KEY || '';
const USDA_BASE_URL = 'https://api.nal.usda.gov/fdc/v1';

const isUSDAConfigured = (): boolean => USDA_API_KEY.length > 0;

// ─── Open Food Facts (no key needed) ─────────────────────────────────────────
const OFF_BASE_URL = 'https://world.openfoodfacts.org';

// ─── USDA Response Types ─────────────────────────────────────────────────────

interface USDANutrient {
  nutrientId: number;
  nutrientName: string;
  value: number;
  unitName: string;
}

interface USDASearchFood {
  fdcId: number;
  description: string;
  dataType: string; // 'Branded' | 'Survey (FNDDS)' | 'SR Legacy' | 'Foundation'
  brandName?: string;
  brandOwner?: string;
  foodNutrients: USDANutrient[];
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodMeasures?: USDAFoodMeasure[];
}

interface USDAFoodMeasure {
  disseminationText: string;   // "1 breast", "1 cup, cooked, diced"
  gramWeight: number;          // grams for this measure
  id: number;
  rank: number;
}

// USDA nutrient IDs for the macros we care about
const NUTRIENT_IDS = {
  calories: 1008,
  protein: 1003,
  fat: 1004,
  carbs: 1005,
  fiber: 1079,
  sugar: 2000,
  sodium: 1093,
} as const;

// ─── Open Food Facts Response Types ──────────────────────────────────────────

interface OFFProduct {
  code: string;
  product_name: string;
  brands?: string;
  serving_size?: string;
  nutriments: {
    'energy-kcal_100g'?: number;
    'energy-kcal_serving'?: number;
    proteins_100g?: number;
    proteins_serving?: number;
    carbohydrates_100g?: number;
    carbohydrates_serving?: number;
    fat_100g?: number;
    fat_serving?: number;
    fiber_100g?: number;
    sugars_100g?: number;
    sodium_100g?: number;
  };
  image_front_small_url?: string;
}

// ─── Common food query expansion ─────────────────────────────────────────────
// USDA is a raw ingredient database — searching "chicken" returns feet, skin, etc.
// This map expands short/generic queries so the most common form appears first.
const QUERY_EXPANSIONS: Record<string, string> = {
  chicken: 'chicken breast',
  beef: 'beef ground',
  pork: 'pork chop',
  turkey: 'turkey breast',
  fish: 'fish fillet',
  steak: 'beef steak',
  rice: 'rice cooked',
  pasta: 'pasta cooked',
  bread: 'bread white',
  milk: 'milk whole',
  cheese: 'cheese cheddar',
  yogurt: 'yogurt plain',
  potato: 'potato baked',
  egg: 'egg whole',
  eggs: 'eggs scrambled',
  shrimp: 'shrimp cooked',
  salmon: 'salmon fillet',
  tuna: 'tuna canned',
  oats: 'oats cooked',
  tofu: 'tofu firm',
};

// Words in descriptions that signal an uncommon/niche cut — deprioritize these
const UNCOMMON_PARTS = new Set([
  'feet', 'foot', 'skin', 'tail', 'back', 'neck', 'gizzard', 'giblet',
  'heart', 'liver', 'kidney', 'tongue', 'tripe', 'brain', 'spleen',
  'meatless', 'spread', 'fat,', 'fat ', 'suet',
]);

// ─── Base-name extraction & deduplication ────────────────────────────────────
// USDA descriptions are comma-separated like:
//   "Chicken, breast, meat only, cooked, roasted"
// We strip cooking/prep qualifiers to get a base food identity ("Chicken Breast")
// so we can group variants and show ONE clean result per food.

const PREP_PARTS = new Set([
  // Cooking methods
  'cooked', 'raw', 'uncooked', 'heated',
  'roasted', 'grilled', 'boiled', 'baked', 'fried', 'sauteed', 'sautéed',
  'steamed', 'broiled', 'braised', 'smoked', 'stewed', 'poached',
  'microwaved', 'toasted', 'barbecued', 'bbq', 'rotisserie',
  'pan-fried', 'deep-fried', 'stir-fried', 'air-fried',
  'scrambled', 'hard-boiled', 'soft-boiled',
  'breaded', 'battered', 'blackened', 'seared',
  // Meat / skin / fat qualifiers
  'meat only', 'meat and skin', 'with skin', 'without skin',
  'skin eaten', 'skin not eaten', 'skin removed',
  'separable lean and fat', 'separable lean only',
  'boneless', 'skinless', 'bone-in',
  'trimmed to 0" fat', 'trimmed to 1/8" fat', 'trimmed to 1/4" fat',
  // Seasoning / state
  'original seasoning', 'seasoned', 'unseasoned', 'marinated', 'plain',
  // USDA-specific category terms not useful for display
  'broiler or fryers', 'broilers or fryers',
]);

/**
 * Extract the base food name by stripping cooking/prep qualifiers.
 * "Chicken, Breast, Meat Only, Cooked, Roasted" → "Chicken Breast"
 */
const extractBaseName = (name: string): string => {
  const parts = name.split(',').map((p) => p.trim());
  const kept = parts.filter((p) => {
    const lower = p.toLowerCase();
    return lower.length > 0 && !PREP_PARTS.has(lower);
  });
  if (kept.length === 0) return capitalize(name.split(',')[0].trim());
  return capitalize(kept.join(' '));
};

/**
 * Deduplicate search results by base food name.
 * Groups items that differ only by cooking method.
 * Returns one representative per group with a clean base name.
 * Branded items pass through ungrouped.
 */
const deduplicateByBaseName = (foods: FoodItem[]): FoodItem[] => {
  const result: FoodItem[] = [];
  const seen = new Map<string, boolean>();

  for (const food of foods) {
    // Don't group branded items
    if (food.brandName) {
      result.push(food);
      continue;
    }

    const baseName = extractBaseName(food.name);
    const key = baseName.toLowerCase();

    if (!seen.has(key)) {
      seen.set(key, true);
      result.push({ ...food, name: baseName });
    }
  }

  return result;
};

// USDA survey qualifiers that are not meaningful cooking methods
const SURVEY_JUNK = new Set([
  'cooked', 'raw', 'uncooked', 'heated',
  'meat only', 'meat and skin', 'with skin', 'without skin',
  'skin eaten', 'skin not eaten', 'skin removed',
  'skin / coating eaten', 'skin / coating not eaten',
  'coating eaten', 'coating not eaten',
  'separable lean and fat', 'separable lean only',
  'ns as to cooking method',
  'ns as to skin eaten', 'ns as to skin',
  'boneless', 'skinless', 'bone-in',
  'broiler or fryers', 'broilers or fryers',
  'broiler', 'broilers',
]);

// Words that signal a different product, not a cooking variant
const NOT_A_VARIANT = [
  'tenders', 'tender', 'nugget', 'nuggets', 'patty', 'patties',
  'roll', 'deli', 'sliced', 'prepackaged', 'prepacked', 'pre-packaged',
  'canned', 'cubed', 'ground', 'strip', 'strips', 'finger', 'fingers',
  'fat-free', 'mesquite', 'honey glazed', 'glazed',
  'sandwich', 'salad', 'soup', 'wrap', 'pie', 'casserole',
  'stuffed', 'drumstick', 'thigh', 'wing', 'leg',
];

/**
 * Extract the cooking/preparation label from a USDA description,
 * stripping the base food name and survey junk to leave only the cooking method.
 *
 * "Chicken breast, rotisserie, skin not eaten"  →  "Rotisserie"
 * "Chicken breast, grilled with sauce, skin eaten"  →  "Grilled With Sauce"
 * "Chicken breast, baked, coated, skin / coating eaten"  →  "Baked, Coated"
 */
export const getVariantLabel = (fullName: string, baseName: string): string => {
  const baseWords = new Set(
    baseName.toLowerCase().split(/[\s,]+/).filter(Boolean),
  );
  const parts = fullName.split(',').map((p) => p.trim());
  const method: string[] = [];

  for (const p of parts) {
    const lower = p.toLowerCase().trim();
    if (!lower) continue;
    // Skip the survey junk
    if (SURVEY_JUNK.has(lower)) continue;
    // Skip parts whose words are all in the base name
    const words = lower.split(/\s+/).filter(Boolean);
    if (words.every((w) => baseWords.has(w))) continue;
    method.push(p);
  }

  if (method.length === 0) return 'Plain / Unseasoned';
  return method.join(', ');
};

// ─── USDA API Calls ──────────────────────────────────────────────────────────

/**
 * Search USDA FoodData Central.
 * Returns generic and branded results separately for sectioned display.
 */
const searchUSDA = async (query: string): Promise<{ generic: FoodItem[]; branded: FoodItem[] }> => {
  const q = query.toLowerCase().trim();

  // Expand short generic queries to their most common form
  const expandedQuery = QUERY_EXPANSIONS[q] ?? query;

  const { data } = await axios.post(
    `${USDA_BASE_URL}/foods/search?api_key=${USDA_API_KEY}`,
    {
      query: expandedQuery,
      pageSize: 25,
      dataType: ['Survey (FNDDS)', 'SR Legacy', 'Foundation', 'Branded'],
    },
  );

  const foods = (data.foods as USDASearchFood[])
    .filter((f) => {
      const cal = getNutrient(f.foodNutrients, NUTRIENT_IDS.calories);
      return cal !== null && cal > 0;
    });

  // ── Sort: generic first, then by relevance to the query ────────────────
  const dataTypePriority: Record<string, number> = {
    'Survey (FNDDS)': 0, // Common prepared foods ("chicken breast, roasted")
    'SR Legacy': 1,      // USDA standard reference
    'Foundation': 2,     // Foundational foods
    'Branded': 3,        // Store brands (Tyson, Giant Eagle, etc.)
  };

  const eq = expandedQuery.toLowerCase();

  foods.sort((a, b) => {
    // 1. Data type tier
    const pa = dataTypePriority[a.dataType] ?? 2;
    const pb = dataTypePriority[b.dataType] ?? 2;
    if (pa !== pb) return pa - pb;

    const da = a.description.toLowerCase();
    const db = b.description.toLowerCase();

    // 2. Penalize uncommon parts (feet, skin, tail, etc.)
    const uncommonA = hasUncommonPart(da) ? 1 : 0;
    const uncommonB = hasUncommonPart(db) ? 1 : 0;
    if (uncommonA !== uncommonB) return uncommonA - uncommonB;

    // 3. Relevance: exact match → starts with → contains
    const relA = da === eq ? 0 : da.startsWith(eq) ? 1 : 2;
    const relB = db === eq ? 0 : db.startsWith(eq) ? 1 : 2;
    if (relA !== relB) return relA - relB;

    // 4. Fewer words = simpler/more common food
    const wordsA = da.split(/[\s,]+/).length;
    const wordsB = db.split(/[\s,]+/).length;
    return wordsA - wordsB;
  });

  const generic = foods.filter((f) => f.dataType !== 'Branded').slice(0, 12).map(mapUSDAFood);
  const branded = foods.filter((f) => f.dataType === 'Branded').slice(0, 8).map(mapUSDAFood);

  return { generic, branded };
};

/** Extract a specific nutrient value from the USDA nutrient array. */
const getNutrient = (nutrients: USDANutrient[], id: number): number | null => {
  const n = nutrients.find((n) => n.nutrientId === id);
  return n ? n.value : null;
};

/** Map a USDA food to our internal FoodItem type. */
const mapUSDAFood = (food: USDASearchFood): FoodItem => {
  const servingLabel =
    food.householdServingFullText ??
    (food.servingSize
      ? `${food.servingSize}${food.servingSizeUnit ?? 'g'}`
      : '100g');

  const isBranded = food.dataType === 'Branded';

  // Parse serving options from foodMeasures
  const servings = (food.foodMeasures ?? [])
    .filter((m) => m.disseminationText && m.gramWeight > 0)
    .filter((m) => !m.disseminationText.toLowerCase().includes('quantity not specified'))
    .sort((a, b) => a.rank - b.rank)
    .map((m) => ({ label: m.disseminationText, gramWeight: m.gramWeight }));

  // Always include "100g" as a baseline option
  if (!servings.some((s) => s.gramWeight === 100 && s.label.toLowerCase().includes('100'))) {
    servings.push({ label: '100 g', gramWeight: 100 });
  }

  return {
    id: `usda-${food.fdcId}`,
    name: isBranded && food.brandName
      ? `${food.brandName} ${capitalize(food.description)}`
      : capitalize(food.description),
    description: servingLabel,
    nutrition: {
      calories: Math.round(getNutrient(food.foodNutrients, NUTRIENT_IDS.calories) ?? 0),
      protein: round1(getNutrient(food.foodNutrients, NUTRIENT_IDS.protein) ?? 0),
      carbs: round1(getNutrient(food.foodNutrients, NUTRIENT_IDS.carbs) ?? 0),
      fat: round1(getNutrient(food.foodNutrients, NUTRIENT_IDS.fat) ?? 0),
      fiber: getNutrient(food.foodNutrients, NUTRIENT_IDS.fiber) ?? undefined,
      sugar: getNutrient(food.foodNutrients, NUTRIENT_IDS.sugar) ?? undefined,
      sodium: getNutrient(food.foodNutrients, NUTRIENT_IDS.sodium) != null
        ? Math.round(getNutrient(food.foodNutrients, NUTRIENT_IDS.sodium)!)
        : undefined,
      servingSize: servingLabel,
      servingWeightGrams: food.servingSize ? Math.round(food.servingSize) : undefined,
    },
    source: 'usda',
    brandName: isBranded ? (food.brandName ?? food.brandOwner ?? undefined) : undefined,
    servings: servings.length > 0 ? servings : undefined,
  };
};

// ─── Open Food Facts API Calls ───────────────────────────────────────────────

/**
 * Search Open Food Facts for branded/packaged foods.
 * Great for items like "Clif Bar" or "Oikos yogurt".
 * No API key required.
 */
const searchOpenFoodFacts = async (query: string): Promise<FoodItem[]> => {
  const { data } = await axios.get(`${OFF_BASE_URL}/cgi/search.pl`, {
    params: {
      search_terms: query,
      search_simple: 1,
      action: 'process',
      json: 1,
      page_size: 20,
      sort_by: 'unique_scans_n', // most-scanned products first (popularity)
      fields: 'code,product_name,brands,serving_size,nutriments,image_front_small_url',
    },
  });

  return (data.products as OFFProduct[])
    .filter((p) => p.product_name && p.nutriments?.['energy-kcal_100g'])
    .map(mapOFFProduct);
};

/** Map an Open Food Facts product to our internal FoodItem type.
 *  Always stores per-100g values so scaleNutrition works correctly.
 *  Adds a serving option from the product's serving_size if available. */
const mapOFFProduct = (product: OFFProduct): FoodItem => {
  const n = product.nutriments;

  // Always use per-100g values — scaleNutrition assumes per-100g base
  const cal100 = n['energy-kcal_100g'] ?? 0;
  const pro100 = n.proteins_100g ?? 0;
  const carb100 = n.carbohydrates_100g ?? 0;
  const fat100 = n.fat_100g ?? 0;

  // Build serving options
  const servings: { label: string; gramWeight: number }[] = [];

  // Parse serving size (e.g. "30 g", "30g", "1 scoop (30g)")
  if (product.serving_size) {
    const gramMatch = product.serving_size.match(/(\d+(?:\.\d+)?)\s*g/i);
    if (gramMatch) {
      const grams = parseFloat(gramMatch[1]);
      if (grams > 0 && grams !== 100) {
        servings.push({ label: `1 serving (${product.serving_size})`, gramWeight: grams });
      }
    }
  }
  servings.push({ label: '100 g', gramWeight: 100 });

  return {
    id: `off-${product.code}`,
    name: product.brands
      ? `${product.brands} ${product.product_name}`
      : product.product_name,
    description: product.serving_size ?? '100g',
    nutrition: {
      calories: Math.round(cal100),
      protein: round1(pro100),
      carbs: round1(carb100),
      fat: round1(fat100),
      fiber: n.fiber_100g != null ? round1(n.fiber_100g) : undefined,
      sugar: n.sugars_100g != null ? round1(n.sugars_100g) : undefined,
      sodium: n.sodium_100g != null ? Math.round(n.sodium_100g * 1000) : undefined, // OFF stores in g, we want mg
      servingSize: product.serving_size ?? '100g',
    },
    source: 'openfoodfacts',
    brandName: product.brands ?? undefined,
    imageUrl: product.image_front_small_url ?? undefined,
    servings: servings.length > 0 ? servings : undefined,
  };
};

// ─── Barcode Lookup (Open Food Facts) ────────────────────────────────────────

/**
 * Look up a food product by barcode using the Open Food Facts API.
 * Returns a FoodItem if the barcode is found and has valid nutrition data,
 * or null if not found / unusable.
 */
export const lookupBarcode = async (barcode: string): Promise<FoodItem | null> => {
  try {
    const { data, status } = await axios.get(`${OFF_BASE_URL}/api/v2/product/${barcode}`, {
      params: {
        fields: 'code,product_name,brands,serving_size,nutriments,image_front_small_url',
      },
      validateStatus: (s) => s === 200 || s === 404,
    });

    if (status === 404 || data.status !== 1 || !data.product) return null;

    const product = data.product as OFFProduct;
    if (!product.product_name || !product.nutriments?.['energy-kcal_100g']) return null;

    return mapOFFProduct(product);
  } catch (e) {
    searchLog.error('barcodeLookup', `Lookup failed: ${e}`);
    return null;
  }
};

// ─── Supplement detection ────────────────────────────────────────────────────

/** Supplement-related keywords — triggers OFF search + uncaps branded results */
const SUPPLEMENT_KEYWORDS = [
  'whey', 'protein powder', 'protein shake', 'mass gainer', 'weight gainer',
  'creatine', 'bcaa', 'pre-workout', 'preworkout', 'post-workout',
  'casein', 'isolate', 'protein bar', 'meal replacement',
  'pea protein', 'soy protein', 'collagen protein', 'plant protein',
  'amino acid', 'glutamine', 'protein supplement',
];

/** Popular supplement brands */
const SUPPLEMENT_BRANDS = [
  'optimum nutrition', 'gold standard', 'myprotein', 'dymatize',
  'muscle milk', 'bsn', 'syntha', 'cellucor', 'quest', 'muscletech',
  'isopure', 'garden of life', 'orgain', 'premier protein',
  'ghost', 'ryse', 'transparent labs', 'legion', 'allmax',
  'rule 1', 'redcon', 'body fortress', 'vega', 'now sports',
  'xtend', 'scivation', 'mutant', 'nitro tech', 'impact whey',
  'iso 100', 'combat', 'animal whey', 'raw nutrition',
];

/** Maps supplement queries to Open Food Facts category tags for targeted search */
const SUPPLEMENT_CATEGORIES: Record<string, string> = {
  whey: 'whey-proteins',
  'whey protein': 'whey-proteins',
  'whey isolate': 'whey-proteins',
  'protein powder': 'protein-powders',
  casein: 'casein-proteins',
  'casein protein': 'casein-proteins',
  'protein bar': 'protein-bars',
  'mass gainer': 'meal-replacements',
  'weight gainer': 'meal-replacements',
  'meal replacement': 'meal-replacements',
  'protein shake': 'protein-shakes',
};

/** Check if a query is supplement-related */
const looksLikeSupplement = (query: string): boolean => {
  const q = query.toLowerCase();
  return SUPPLEMENT_KEYWORDS.some((kw) => q.includes(kw))
    || SUPPLEMENT_BRANDS.some((b) => q.includes(b));
};

/**
 * Get the best OFF category tag for a supplement query.
 * Returns undefined if no category match.
 */
const getSupplementCategory = (query: string): string | undefined => {
  const q = query.toLowerCase().trim();
  // Try longest match first
  const sorted = Object.keys(SUPPLEMENT_CATEGORIES).sort((a, b) => b.length - a.length);
  for (const key of sorted) {
    if (q.includes(key)) return SUPPLEMENT_CATEGORIES[key];
  }
  return undefined;
};

/**
 * Search Open Food Facts by category tag.
 * Used for supplement queries to get more relevant results.
 */
const searchOFFByCategory = async (
  category: string,
  query: string,
): Promise<FoodItem[]> => {
  try {
    const { data } = await axios.get(`${OFF_BASE_URL}/cgi/search.pl`, {
      params: {
        search_terms: query,
        search_simple: 1,
        action: 'process',
        json: 1,
        page_size: 20,
        tagtype_0: 'categories',
        tag_contains_0: 'contains',
        tag_0: category,
        sort_by: 'unique_scans_n',  // sort by popularity
        fields: 'code,product_name,brands,serving_size,nutriments,image_front_small_url',
      },
    });

    return (data.products as OFFProduct[])
      .filter((p) => p.product_name && p.nutriments?.['energy-kcal_100g'])
      .map(mapOFFProduct);
  } catch (err) {
    searchLog.warn('searchFood', `OFF category search error: ${err}`);
    return [];
  }
};

// ─── Query Router — the "super search" logic ─────────────────────────────────

/**
 * Heuristic: does the query look like it refers to a branded/packaged product
 * or supplement? If so we should also hit Open Food Facts.
 */
const looksLikeBranded = (query: string): boolean => {
  const q = query.toLowerCase();
  const brandSignals = [
    "'s", 'mcdonald', 'chipotle', 'subway', 'starbucks', 'wendy',
    'taco bell', 'burger king', 'popeyes', 'kfc', 'chick-fil-a',
    'osmow', 'tim horton', 'pizza hut', 'domino',
    'bar', 'drink', 'soda', 'juice', 'protein shake', 'energy',
    'tyson', 'giant eagle', 'jennie-o', 'perdue', 'kirkland',
    'great value', 'president\'s choice',
  ];
  return brandSignals.some((signal) => q.includes(signal))
    || looksLikeSupplement(q);
};

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Search for food items using natural language query.
 *
 * Pipeline:
 *   1. USDA FoodData Central  — primary source (generic + branded foods, lab-verified macros)
 *   2. Open Food Facts        — always searched for branded products (sorted by popularity)
 *   3. OFF category search    — bonus for supplements (whey-proteins, protein-bars, etc.)
 *
 * Returns { common, branded } sections — like MyFitnessPal.
 */
export const searchFood = async (query: string): Promise<SearchResults> => {
  const done = searchLog.autoStep('searchFood', `"${query}"`);

  if (!isUSDAConfigured()) {
    done({ result: 'no_api_key' });
    return { common: [], branded: [] };
  }

  const isSupplement = looksLikeSupplement(query);

  // Fire ALL sources in parallel for speed:
  // 1. USDA (returns { generic, branded })
  // 2. Open Food Facts general search (always — for branded coverage)
  // 3. OFF category search (only for supplements)
  const usdaPromise = searchUSDA(query).catch((err) => {
    searchLog.warn('searchFood', `USDA error: ${err.message}`);
    return { generic: [] as FoodItem[], branded: [] as FoodItem[] };
  });

  const offPromise = searchOpenFoodFacts(query).catch((err) => {
    searchLog.warn('searchFood', `OFF error (non-critical): ${err.message}`);
    return [] as FoodItem[];
  });

  const suppCategory = isSupplement ? getSupplementCategory(query) : undefined;
  const offCategoryPromise = suppCategory
    ? searchOFFByCategory(suppCategory, query).catch((err) => {
        searchLog.warn('searchFood', `OFF supplement error: ${err.message}`);
        return [] as FoodItem[];
      })
    : Promise.resolve([] as FoodItem[]);

  try {
    const [usdaResult, offResults, offCategoryResults] = await Promise.all([
      usdaPromise, offPromise, offCategoryPromise,
    ]);

    // ── Common section: USDA generic foods, deduplicated by base name ──
    const common = deduplicateByBaseName(usdaResult.generic);

    // ── Branded section: merge USDA branded + OFF + OFF category ───────
    // Deduplicate by product id/code
    const seenIds = new Set<string>();
    const allBranded: FoodItem[] = [];

    // USDA branded first (lab-verified data)
    for (const item of usdaResult.branded) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        allBranded.push(item);
      }
    }
    // OFF category results next (targeted supplement matches)
    for (const item of offCategoryResults) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        allBranded.push(item);
      }
    }
    // OFF general results last
    for (const item of offResults) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        allBranded.push(item);
      }
    }

    // Remove branded items whose names duplicate common results
    const commonNames = new Set(common.map((f) => f.name.toLowerCase()));
    const uniqueBranded = allBranded.filter(
      (f) => !commonNames.has(f.name.toLowerCase()),
    );

    // ── Location-aware brand ranking ───────────────────────────────────
    // Boost brands that are popular in the user's region to the top.
    // getUserLocation is cached, so this adds ~0ms after the first call.
    let rankedBranded = uniqueBranded;
    try {
      const location = await getUserLocation();
      rankedBranded = sortBrandsByRegion(uniqueBranded, location.region);
    } catch (err) {
      searchLog.warn('searchFood', 'Location-aware ranking skipped');
    }

    done({
      common: summarizeFoods(common),
      branded: summarizeFoods(rankedBranded),
      sources: `usda=${usdaResult.generic.length}+${usdaResult.branded.length}, off=${offResults.length}, offCat=${offCategoryResults.length}`,
      isSupplement,
    });
    return { common, branded: rankedBranded };
  } catch (error) {
    const errData = axios.isAxiosError(error)
      ? { status: error.response?.status, url: error.config?.url, message: error.message }
      : { message: String(error) };
    done.error(error, errData);
    return { common: [], branded: [] };
  }
};

/**
 * Instant search / autocomplete.
 * Uses USDA's search endpoint with a small page size for quick suggestions.
 */
export const instantSearch = async (
  query: string,
): Promise<{ common: string[]; branded: string[] }> => {
  if (!isUSDAConfigured()) return { common: [], branded: [] };

  try {
    const q = query.toLowerCase().trim();
    const expandedQ = QUERY_EXPANSIONS[q] ?? query;
    const isBranded = looksLikeBranded(query);

    const { data } = await axios.post(
      `${USDA_BASE_URL}/foods/search?api_key=${USDA_API_KEY}`,
      {
        query: expandedQ,
        pageSize: 10,
        // Only include branded in autocomplete if the query looks branded
        dataType: isBranded
          ? ['Survey (FNDDS)', 'SR Legacy', 'Branded']
          : ['Survey (FNDDS)', 'SR Legacy'],
      },
    );

    const foods = (data.foods as USDASearchFood[])
      .filter((f) => !hasUncommonPart(f.description.toLowerCase()));

    // Sort by simplicity: fewer words = more basic food item
    // "Chicken breast" should rank above "Chicken breast tenders, breaded, uncooked"
    const eq = expandedQ.toLowerCase();
    foods.sort((a, b) => {
      const da = a.description.toLowerCase();
      const db = b.description.toLowerCase();

      // Exact match or starts-with wins
      const relA = da === eq ? 0 : da.startsWith(eq) ? 1 : 2;
      const relB = db === eq ? 0 : db.startsWith(eq) ? 1 : 2;
      if (relA !== relB) return relA - relB;

      // Fewer commas/qualifiers = simpler food
      const wordsA = da.split(/[\s,]+/).filter(Boolean).length;
      const wordsB = db.split(/[\s,]+/).filter(Boolean).length;
      return wordsA - wordsB;
    });

    const common: string[] = [];
    const seenBases = new Set<string>();
    for (const f of foods.filter((x) => x.dataType !== 'Branded')) {
      const base = extractBaseName(capitalize(f.description));
      const key = base.toLowerCase();
      if (!seenBases.has(key)) {
        seenBases.add(key);
        common.push(base);
        if (common.length >= 5) break;
      }
    }
    const branded = isBranded
      ? foods
          .filter((f) => f.dataType === 'Branded')
          .map((f) =>
            f.brandName
              ? `${f.brandName} ${capitalize(f.description)}`
              : capitalize(f.description),
          )
          .slice(0, 3)
      : [];

    return { common, branded };
  } catch {
    return { common: [], branded: [] };
  }
};

/**
 * Get detailed nutrition info for a specific food item.
 * For USDA items, fetches the full food detail with all nutrients.
 */
export const getFoodDetails = async (food: FoodItem): Promise<FoodItem> => {
  if (isUSDAConfigured() && food.source === 'usda') {
    const fdcId = food.id.replace('usda-', '');
    try {
      const { data } = await axios.get(`${USDA_BASE_URL}/food/${fdcId}`, {
        params: { api_key: USDA_API_KEY },
      });
      return mapUSDAFood(data as USDASearchFood);
    } catch (error) {
      searchLog.error('searchFood', `USDA detail fetch error: ${error}`);
    }
  }
  return food;
};

/**
 * Fetch cooking-method variants for a base food.
 * e.g. "Chicken breast" → "Rotisserie", "Grilled", "Sautéed", "Baked", etc.
 *
 * Filters out:
 *  - different products (tenders, roll, deli, sliced, etc.)
 *  - branded items (Oscar Mayer etc.)
 *  - uncommon animal parts
 *
 * Collapses USDA "skin eaten / skin not eaten" duplicates into one entry
 * (preferring "skin not eaten" since most people track skinless).
 *
 * Returns full FoodItem[] with macros so the user can compare and pick.
 */
export const searchVariants = async (baseFoodName: string): Promise<FoodItem[]> => {
  const done = searchLog.autoStep('searchVariants', `"${baseFoodName}"`);

  if (!isUSDAConfigured()) { done({ result: 'no_api_key' }); return []; }

  try {
    const { data } = await axios.post(
      `${USDA_BASE_URL}/foods/search?api_key=${USDA_API_KEY}`,
      {
        query: baseFoodName,
        pageSize: 25,
        dataType: ['Survey (FNDDS)', 'SR Legacy'],
      },
    );

    const baseWords = baseFoodName.toLowerCase().split(/[\s,]+/);

    const foods = (data.foods as USDASearchFood[])
      .filter((f) => {
        const cal = getNutrient(f.foodNutrients, NUTRIENT_IDS.calories);
        if (!cal || cal <= 0) return false;

        const desc = f.description.toLowerCase();

        // Must contain all the base food words
        if (!baseWords.every((w) => desc.includes(w))) return false;

        // Reject branded items
        if (f.brandName || f.brandOwner) return false;

        // Reject items that are a different product, not a cooking variant
        if (NOT_A_VARIANT.some((nv) => desc.includes(nv))) return false;

        return true;
      });

    // Map to FoodItem
    const mapped = foods.map(mapUSDAFood);

    // Collapse duplicates that differ only by "skin eaten" / "skin not eaten".
    // We prefer "skin not eaten" since most calorie trackers mean skinless.
    const byMethod = new Map<string, FoodItem>();

    for (const item of mapped) {
      const label = getVariantLabel(item.name, baseFoodName);
      // Normalize: remove skin qualifiers to find duplicates
      const key = label
        .toLowerCase()
        .replace(/,?\s*(skin eaten|skin not eaten|meat only|meat and skin)/g, '')
        .replace(/^\s*,\s*/, '')
        .replace(/\s*,\s*$/, '')
        .trim() || 'plain';

      const existing = byMethod.get(key);
      if (!existing) {
        byMethod.set(key, item);
      } else {
        const existingHasServings = (existing.servings?.length ?? 0) > 1;
        const newHasServings = (item.servings?.length ?? 0) > 1;

        // Prefer the entry that has real serving options (foodMeasures)
        if (newHasServings && !existingHasServings) {
          byMethod.set(key, item);
        } else if (existingHasServings && !newHasServings) {
          // keep existing
        } else {
          // Both have or lack servings — prefer "skin not eaten" / "meat only"
          const existingDesc = existing.name.toLowerCase();
          const newDesc = item.name.toLowerCase();
          if (newDesc.includes('skin not eaten') || newDesc.includes('meat only')) {
            byMethod.set(key, item);
          } else if (!existingDesc.includes('skin not eaten') && !existingDesc.includes('meat only')) {
            if (item.nutrition.calories < existing.nutrition.calories) {
              byMethod.set(key, item);
            }
          }
        }
      }
    }

    const results = Array.from(byMethod.values());

    // Backfill servings: variants without real measures inherit from a sibling
    const donor = results.find((r) => (r.servings?.length ?? 0) > 1);
    if (donor) {
      for (let i = 0; i < results.length; i++) {
        const s = results[i].servings;
        if (!s || s.length <= 1) {
          results[i] = { ...results[i], servings: donor.servings };
        }
      }
    }

    // Sort: simpler descriptions first
    results.sort((a, b) => {
      const wa = a.name.split(/[\s,]+/).length;
      const wb = b.name.split(/[\s,]+/).length;
      return wa - wb;
    });

    const final = results.slice(0, 10);
    done({ variants: summarizeFoods(final) });
    return final;
  } catch (error) {
    done.error(error);
    return [];
  }
};

// ─── Mock Data (used when no API key is set) ─────────────────────────────────

// ─── Helpers ─────────────────────────────────────────────────────────────────

const capitalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Scale per-100g nutrition values to a given gram weight.
 * Used when the user picks a serving size (e.g. "1 breast" = 120g).
 */
export const scaleNutrition = (base: NutritionInfo, grams: number): NutritionInfo => {
  const factor = grams / 100;
  return {
    calories: Math.round(base.calories * factor),
    protein: round1(base.protein * factor),
    carbs: round1(base.carbs * factor),
    fat: round1(base.fat * factor),
    fiber: base.fiber != null ? round1(base.fiber * factor) : undefined,
    sugar: base.sugar != null ? round1(base.sugar * factor) : undefined,
    sodium: base.sodium != null ? Math.round(base.sodium * factor) : undefined,
    servingSize: `${grams}g`,
    servingWeightGrams: Math.round(grams),
  };
};

/** Check if a food description contains an uncommon animal part or niche item. */
const hasUncommonPart = (desc: string): boolean => {
  const words = desc.split(/[\s,]+/);
  return words.some((w) => UNCOMMON_PARTS.has(w));
};
