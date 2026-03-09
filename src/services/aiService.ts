import axios from 'axios';
import { FoodItem, SearchResults } from '../types/food';
import { searchLog, summarizeFoods } from '../utils/debugLogger';

// ─── Gemini 3 Flash Preview Configuration ────────────────────────────────────
// Model: gemini-3-flash-preview  (verified model string — March 2026)
// Status: PREVIEW — production-ready, billing enabled, ≥2w deprecation notice.
// Stable fallback: gemini-2.5-flash
// Capabilities: structured outputs ✓, 1M input tokens, 65k output tokens
// Docs: https://ai.google.dev/gemini-api/docs/models/gemini-3-flash-preview
const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY || '';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_API_KEY}`;

export const isAIConfigured = (): boolean => GEMINI_API_KEY.length > 0;

// ─── Cache ────────────────────────────────────────────────────────────────────
// Gemini-only in-memory cache. TTL: 5 min. Max: 50 entries (LRU eviction).

interface CacheEntry<T> { data: T; ts: number }
const CACHE_TTL = 5 * 60 * 1000;
const CACHE_MAX = 50;
const geminiCache = new Map<string, CacheEntry<unknown>>();

const getCached = <T>(cache: Map<string, CacheEntry<T>>, key: string): T | null => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) { cache.delete(key); return null; }
  return entry.data;
};

const setCache = <T>(cache: Map<string, CacheEntry<T>>, key: string, data: T): void => {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { data, ts: Date.now() });
};

// ─── App-Side Nutrition Math ──────────────────────────────────────────────────
// Gemini returns raw per-serving data from its training knowledge.
// ALL arithmetic lives here — Gemini never computes per-100g or scaled totals.

const _r0 = (n: number) => Math.round(n);
const _r1 = (n: number) => Math.round(n * 10) / 10;

/** Derive per-100g value from one serving. Pure math — not Gemini's job. */
const per100g = (valuePerServing: number, servingWeightG: number): number =>
  servingWeightG > 0 ? (valuePerServing * 100) / servingWeightG : 0;

// ─── Schemas ──────────────────────────────────────────────────────────────────
// Design contract:
//   Gemini provides → one natural serving description + macros FOR that serving.
//   App computes   → per-100g, rescaling to any weight, serving list UI.

// ── Smart Search ──────────────────────────────────────────────────────────────
const SMART_SEARCH_SCHEMA = {
  type: 'object' as const,
  properties: {
    foods: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          name:               { type: 'string' as const, description: 'Clean display name, e.g. "Osmow\'s Chicken Shawarma Wrap"' },
          servingDescription: { type: 'string' as const, description: 'Natural serving label, e.g. "1 wrap", "1 cup cooked", "1 breast"' },
          servingWeightG:     { type: 'number' as const, description: 'Weight of that one natural serving in grams' },
          calories:           { type: 'number' as const, description: 'Calories for that one natural serving' },
          protein:            { type: 'number' as const, description: 'Protein in grams for that one natural serving' },
          carbs:              { type: 'number' as const, description: 'Total carbohydrates in grams for that one natural serving' },
          fat:                { type: 'number' as const, description: 'Total fat in grams for that one natural serving' },
        },
        required: ['name', 'servingDescription', 'servingWeightG', 'calories', 'protein', 'carbs', 'fat'] as const,
      },
    },
  },
  required: ['foods'] as const,
};

// ── Smart Variants ────────────────────────────────────────────────────────────
const SMART_VARIANTS_SCHEMA = {
  type: 'object' as const,
  properties: {
    variants: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          method:             { type: 'string' as const, description: 'Preparation method label, e.g. "Grilled", "Boiled", "Baked (with skin)"' },
          servingDescription: { type: 'string' as const, description: 'Natural serving for this prep, e.g. "1 breast (174g)", "1 cup cooked (186g)"' },
          servingWeightG:     { type: 'number' as const, description: 'Weight of that one serving in grams' },
          calories:           { type: 'number' as const, description: 'Calories for that one serving' },
          protein:            { type: 'number' as const, description: 'Protein in grams for that one serving' },
          carbs:              { type: 'number' as const, description: 'Total carbohydrates in grams for that one serving' },
          fat:                { type: 'number' as const, description: 'Total fat in grams for that one serving' },
        },
        required: ['method', 'servingDescription', 'servingWeightG', 'calories', 'protein', 'carbs', 'fat'] as const,
      },
    },
  },
  required: ['variants'] as const,
};

// ── One-Hit Wonder ────────────────────────────────────────────────────────────
// Gemini resolves what the user asked for (count/cup/oz → grams uses food knowledge)
// and provides its natural single-serving data.
// The app scales from natural serving to queried weight with its own arithmetic.
const ONE_HIT_SCHEMA = {
  type: 'object' as const,
  properties: {
    name:               { type: 'string' as const, description: 'Clean display name including prep, e.g. "Grilled Chicken Breast"' },
    prepMethod:         { type: 'string' as const, description: 'Cooking/prep method. Empty string if none specified.' },
    queriedWeightG:     { type: 'number' as const, description: 'Total grams the user asked for. Use food knowledge to convert: counts→g, cups→g, oz→g (1oz=28.35g).' },
    unitName:           { type: 'string' as const, description: 'Singular unit if count-based, e.g. "large egg". Empty string for weight queries.' },
    unitWeightG:        { type: 'number' as const, description: 'Weight of one unit in grams (e.g. 50 for large egg). 0 for weight-based queries.' },
    unitCount:          { type: 'number' as const, description: 'Number of units the user specified (e.g. 3 for "3 eggs"). 0 for weight-based queries.' },
    naturalServingDescription: { type: 'string' as const, description: 'Canonical single-serving label, e.g. "1 large egg (50g)", "1 wrap (480g)"' },
    naturalServingWeightG:     { type: 'number' as const, description: 'Weight of that one natural serving in grams' },
    caloriesPerServing: { type: 'number' as const, description: 'Calories for the natural single serving' },
    proteinPerServing:  { type: 'number' as const, description: 'Protein g for the natural single serving' },
    carbsPerServing:    { type: 'number' as const, description: 'Carbs g for the natural single serving' },
    fatPerServing:      { type: 'number' as const, description: 'Fat g for the natural single serving' },
  },
  required: [
    'name', 'prepMethod',
    'queriedWeightG', 'unitName', 'unitWeightG', 'unitCount',
    'naturalServingDescription', 'naturalServingWeightG',
    'caloriesPerServing', 'proteinPerServing', 'carbsPerServing', 'fatPerServing',
  ] as const,
};

// ─── Prompts ──────────────────────────────────────────────────────────────────
// Core rule in every prompt: Gemini provides raw serving-level data from its
// training knowledge. The app performs ALL numeric conversions and scaling.

const SMART_SEARCH_PROMPT = `You are a nutrition data provider for a calorie tracking app. Return accurate food data from your training knowledge.

WHAT YOU RETURN PER FOOD:
1. Clean display name
2. The food's NATURAL serving (what one person eats in one portion)
3. Accurate calories and macros for THAT serving — nothing else

DO NOT return per-100g values. Return raw per-serving data only. The app handles all conversions.

SERVING SIZE GUIDANCE:
Generic whole foods — use the standard single unit:
  • Chicken breast (grilled): 1 breast ≈ 174g → report macros for 174g
  • White rice (cooked): 1 cup cooked ≈ 186g → report macros for 186g
  • Egg (whole): 1 large egg ≈ 50g → report macros for 50g
  • Banana: 1 medium ≈ 118g | Apple: 1 medium ≈ 182g | Salmon fillet ≈ 170g

Restaurant / chain / prepared foods — use the ACTUAL item weight from published nutrition data:
  • Osmow's Chicken Shawarma Wrap ≈ 480g → report macros for the whole wrap
  • McDonald's Big Mac ≈ 214g → report macros for the whole burger
  • Chipotle Chicken Bowl ≈ 540g → report macros for the whole bowl
  • Subway 6-inch Chicken sub ≈ 240g → report macros for the whole sub

Packaged/branded foods — use the printed label serving size.

ACCURACY RULES:
• Use your actual training knowledge of restaurant nutritional data (published values)
• Ingredient modifiers matter: "extra chicken" → add ~30-50g protein portion, adjust calories
• Fix typos: "shwarma" = shawarma, "chiken" = chicken, "potatos" = potato
• Return 3-6 DISTINCT foods (not cooking variants of the same food)
• Order by how commonly a calorie-conscious user would search for them

EXAMPLES:
Query: "osmows chicken shawarma wrap"
→ name:"Osmow's Chicken Shawarma Wrap", servingDescription:"1 wrap", servingWeightG:480, calories:750, protein:52, carbs:68, fat:20

Query: "osmows chicken shawarma wrap extra chicken"
→ name:"Osmow's Chicken Shawarma Wrap (Extra Chicken)", servingDescription:"1 wrap", servingWeightG:530, calories:870, protein:72, carbs:68, fat:22

Query: "chicken breast"
→ name:"Chicken Breast (Grilled)", servingDescription:"1 breast", servingWeightG:174, calories:287, protein:54, carbs:0, fat:6.3

Query: "big mac"
→ name:"McDonald's Big Mac", servingDescription:"1 burger", servingWeightG:214, calories:563, protein:26, carbs:45, fat:33`;

const SMART_VARIANTS_PROMPT = `You are a nutrition data provider for a calorie tracking app. Given a food name, return its most common preparation methods with accurate nutrition data.

WHAT YOU RETURN PER VARIANT:
1. Preparation method label (e.g. "Grilled", "Baked", "Fried")
2. The natural serving size for that specific prep
3. Accurate calories and macros for THAT serving

DO NOT return per-100g values. Return raw per-serving data only. The app handles all conversions.

ACCURACY RULES:
• Cooking method significantly changes macros — be precise:
  - Grilling/baking loses moisture → denser calories per gram vs raw
  - Deep frying absorbs oil → adds ~5-15g fat per serving
  - Boiling/poaching: no fat added
• Return 4-8 distinct methods, most popular first
• For restaurant/branded foods: return the actual menu variants
• Do not duplicate similar methods (pick "Grilled" over both "Grilled" and "BBQ")

EXAMPLES for "Chicken Breast":
method:"Grilled",           servingDescription:"1 breast",  servingWeightG:174, calories:287, protein:54, carbs:0,  fat:6.3
method:"Baked",             servingDescription:"1 breast",  servingWeightG:174, calories:284, protein:53, carbs:0,  fat:6.2
method:"Fried (Breaded)",   servingDescription:"1 piece",   servingWeightG:130, calories:364, protein:33, carbs:13, fat:21
method:"Poached",           servingDescription:"1 breast",  servingWeightG:174, calories:258, protein:52, carbs:0,  fat:4.5
method:"Rotisserie",        servingDescription:"1 breast",  servingWeightG:174, calories:300, protein:55, carbs:0,  fat:8
method:"Raw",               servingDescription:"1 breast",  servingWeightG:174, calories:209, protein:39, carbs:0,  fat:4.5`;

const ONE_HIT_PROMPT = `You are a nutrition data provider for a calorie tracking app. The user typed a specific food query with a quantity.

WHAT YOU PROVIDE:
1. The food's natural single-serving data (from your training knowledge)
2. The interpreted query weight in grams (you convert counts/cups/oz using food knowledge)

THE APP SCALES EVERYTHING — you do NOT multiply or calculate scaled macros.

FIELDS:
name           → clean display name (e.g. "Grilled Chicken Breast")
prepMethod     → cooking method if stated, else ""
queriedWeightG → total grams the user asked for (YOU convert: "3 eggs"→150g, "6oz salmon"→170g, "1 cup rice"→186g, "200g potato"→200g)
unitName       → singular unit for count queries ("large egg", "slice of bread"). Empty "" for weight queries.
unitWeightG    → grams per one unit (50 for large egg). 0 for weight queries.
unitCount      → how many units ("3 eggs" → 3). 0 for weight queries.
naturalServingDescription → standard single-serving label ("1 large egg (50g)", "1 wrap (480g)")
naturalServingWeightG     → grams for that one natural serving
caloriesPerServing → calories for ONE natural serving (NOT for queriedWeightG)
proteinPerServing  → protein g for ONE natural serving
carbsPerServing    → carbs g for ONE natural serving
fatPerServing      → fat g for ONE natural serving

UNIT CONVERSION REFERENCE (use to populate queriedWeightG):
1 oz = 28.35g · 1 lb = 453.6g
1 large egg = 50g · 1 medium egg = 44g · 1 scrambled egg ≈ 61g
1 cup cooked white rice = 186g · 1 cup cooked oats = 234g · 1 cup dry oats = 81g · 1 cup cooked pasta = 140g
1 chicken breast = 174g · 1 chicken thigh = 150g
1 medium banana = 118g · 1 medium apple = 182g
1 slice bread = 30g · 1 flour tortilla = 49g

NATURAL SERVING REFERENCE (these are your per-serving values — not per-100g):
• 1 large egg (50g): 72 cal, 6.3g P, 0.4g C, 5.0g F
• 1 scrambled egg (61g): 91 cal, 6.1g P, 1.0g C, 6.8g F
• 1 hard-boiled egg (50g): 78 cal, 6.3g P, 0.6g C, 5.3g F
• 1 chicken breast grilled (174g): 287 cal, 54g P, 0g C, 6.3g F
• 1 cup cooked white rice (186g): 242 cal, 5g P, 52.5g C, 0.6g F
• 1 medium baked potato (173g): 161 cal, 4.3g P, 36.6g C, 0.2g F
• 1 salmon fillet grilled (170g): 309 cal, 43g P, 0g C, 13.8g F
• Osmow's Chicken Shawarma Wrap (480g): 750 cal, 52g P, 68g C, 20g F

EXAMPLES:
Query "3 scrambled eggs":
  queriedWeightG:183, unitName:"scrambled egg", unitWeightG:61, unitCount:3
  naturalServingDescription:"1 scrambled egg (61g)", naturalServingWeightG:61
  caloriesPerServing:91, proteinPerServing:6.1, carbsPerServing:1.0, fatPerServing:6.8

Query "6 oz grilled salmon":
  queriedWeightG:170, unitName:"", unitWeightG:0, unitCount:0
  naturalServingDescription:"1 fillet, grilled (170g)", naturalServingWeightG:170
  caloriesPerServing:309, proteinPerServing:43, carbsPerServing:0, fatPerServing:13.8

Query "200g baked potato":
  queriedWeightG:200, unitName:"", unitWeightG:0, unitCount:0
  naturalServingDescription:"1 medium baked potato (173g)", naturalServingWeightG:173
  caloriesPerServing:161, proteinPerServing:4.3, carbsPerServing:36.6, fatPerServing:0.2

Return ONLY the structured fields. Do NOT scale macros to queriedWeightG — the app does that.`;

// ─── Response Types ───────────────────────────────────────────────────────────

interface GeminiSearchResponse {
  foods: Array<{
    name: string;
    servingDescription: string;
    servingWeightG: number;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  }>;
}

interface GeminiVariantsResponse {
  variants: Array<{
    method: string;
    servingDescription: string;
    servingWeightG: number;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  }>;
}

interface GeminiOneHitResponse {
  name: string;
  prepMethod: string;
  queriedWeightG: number;
  unitName: string;
  unitWeightG: number;
  unitCount: number;
  naturalServingDescription: string;
  naturalServingWeightG: number;
  caloriesPerServing: number;
  proteinPerServing: number;
  carbsPerServing: number;
  fatPerServing: number;
}

/** Result from a one-hit wonder search — a fully resolved food item */
export interface OneHitResult {
  food: FoodItem;
  /** Total gram weight as interpreted from the query */
  grams: number;
  /** Always false — Gemini data, not USDA-verified */
  isVerified: boolean;
  /** Count of units (e.g. 3 for "3 eggs"). 0 for weight-based queries. */
  count: number;
  /** Singular unit name (e.g. "large egg"). Empty for weight-based queries. */
  unitName: string;
}

// ─── Gemini API Helper ───────────────────────────────────────────────────────

/**
 * Attempt to salvage truncated JSON from Gemini.
 * Gemini sometimes returns incomplete JSON when it hits the token limit.
 * This tries to close any open arrays/objects to make it parseable.
 */
const salvageTruncatedJSON = (text: string): unknown | null => {
  let s = text.trim();
  if (!s) return null;

  // Try parsing as-is first
  try { return JSON.parse(s); } catch { /* continue */ }

  // Strategy 1: Drop the incomplete last array entry and close cleanly.
  // Find the last complete object in the outermost array (last "},")
  const lastCompleteObj = s.lastIndexOf('},');
  if (lastCompleteObj > 0) {
    const truncated = s.slice(0, lastCompleteObj + 1); // keep up to the closing "}"
    // Close any remaining open brackets/braces
    let attempt = truncated;
    const openBrackets = (attempt.match(/\[/g) || []).length - (attempt.match(/\]/g) || []).length;
    const openBraces = (attempt.match(/\{/g) || []).length - (attempt.match(/\}/g) || []).length;
    for (let i = 0; i < openBrackets; i++) attempt += ']';
    for (let i = 0; i < openBraces; i++) attempt += '}';
    attempt = attempt.replace(/,\s*([\]}])/g, '$1');
    try { return JSON.parse(attempt); } catch { /* continue to strategy 2 */ }
  }

  // Strategy 2: Brute-force close all open structures
  s = s.replace(/,\s*$/, '');

  let braces = 0;
  let brackets = 0;
  let inString = false;
  let escape = false;

  for (const ch of s) {
    if (escape) { escape = false; continue; }
    if (ch === '\\') { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
    else if (ch === '[') brackets++;
    else if (ch === ']') brackets--;
  }

  // If we're inside a string, close it
  if (inString) s += '"';

  // Close any open brackets/braces
  while (brackets > 0) { s += ']'; brackets--; }
  while (braces > 0) { s += '}'; braces--; }

  // Strip trailing comma before closing chars (e.g. `[{...},]`)
  s = s.replace(/,\s*([\]}])/g, '$1');

  try { return JSON.parse(s); } catch { return null; }
};

const callGemini = async <T>(
  systemPrompt: string,
  userMessage: string,
  schema: object,
  timeoutMs: number = 15000,
): Promise<T | null> => {
  console.log(`[Gemini] callGemini called for: "${userMessage.slice(0, 80)}"`);
  const done = searchLog.autoStep('callGemini', `"${userMessage.slice(0, 60)}"`, { timeoutMs });

  // Check Gemini cache
  const cacheKey = `${systemPrompt.slice(0, 30)}:${userMessage.toLowerCase().trim()}`;
  const cached = getCached(geminiCache, cacheKey);
  if (cached) {
    console.log(`[Gemini] Cache hit for: "${userMessage.slice(0, 80)}" — returning cached result`);
    console.log(JSON.stringify(cached, null, 2));
    done({ cacheHit: true });
    return cached as T;
  }

  console.log(`[Gemini] No cache hit — sending API request...`);

  try {
    const response = await axios.post(
      GEMINI_URL,
      {
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{ parts: [{ text: userMessage }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          temperature: 0.1,
          maxOutputTokens: 4096,
        },
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: timeoutMs,
      },
    );

    console.log(`[Gemini] HTTP status: ${response.status}`);
    console.log(`[Gemini] Raw candidates:`, JSON.stringify(response.data?.candidates, null, 2));

    const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      console.log(`[Gemini] ERROR: no text in response. Full data:`, JSON.stringify(response.data, null, 2));
      done({ result: 'empty_response' });
      return null;
    }

    // Check if Gemini stopped early (hit token limit or safety filter)
    const finishReason = response.data?.candidates?.[0]?.finishReason;
    if (finishReason === 'MAX_TOKENS') {
      console.log(`[Gemini] WARNING: Response truncated (MAX_TOKENS)`);
      searchLog.warn('callGemini', 'Response truncated (MAX_TOKENS)');
    }

    // Try normal parse first, then salvage truncated JSON
    try {
      const parsed = JSON.parse(text) as T;
      setCache(geminiCache, cacheKey, parsed);
      console.log(`[Gemini] ✓ Response for "${userMessage.slice(0, 60)}":`);
      console.log(JSON.stringify(parsed, null, 2));
      done({ result: 'parsed_ok', responseLength: text.length, finishReason });
      return parsed;
    } catch {
      console.log(`[Gemini] JSON parse failed, raw text:`, text.slice(0, 500));
      searchLog.warn('callGemini', 'JSON parse failed, attempting recovery', { rawLength: text.length, finishReason });
      const salvaged = salvageTruncatedJSON(text);
      if (salvaged) {
        setCache(geminiCache, cacheKey, salvaged);
        console.log(`[Gemini] ✓ Recovered response for "${userMessage.slice(0, 60)}":`);
        console.log(JSON.stringify(salvaged, null, 2));
        done({ result: 'json_recovered', responseLength: text.length, response: salvaged });
        return salvaged as T;
      }
      console.log(`[Gemini] JSON recovery also failed`);
      done.error('JSON recovery failed', { firstChars: text.slice(0, 300) });
      return null;
    }
  } catch (error) {
    const errData = axios.isAxiosError(error)
      ? { status: error.response?.status, message: error.message, data: error.response?.data }
      : { message: String(error) };
    console.log(`[Gemini] API call FAILED:`, JSON.stringify(errData, null, 2));
    done.error(error, errData);
    return null;
  }
};

// ─── FoodItem Builder ────────────────────────────────────────────────────────
// Single source of truth for constructing a FoodItem from Gemini's per-serving
// data. The app derives per-100g here — Gemini never computes it.

const buildFoodItem = (
  id: string,
  name: string,
  servingDesc: string,
  servingWeightG: number,
  cal: number,
  pro: number,
  carb: number,
  fat: number,
  extraServings?: { label: string; gramWeight: number }[],
): FoodItem => {
  const cal100  = _r0(per100g(cal,  servingWeightG));
  const pro100  = _r1(per100g(pro,  servingWeightG));
  const carb100 = _r1(per100g(carb, servingWeightG));
  const fat100  = _r1(per100g(fat,  servingWeightG));

  const servings: { label: string; gramWeight: number }[] = [];
  if (extraServings) servings.push(...extraServings);

  const naturalG = _r0(servingWeightG);
  if (!servings.some(s => Math.abs(s.gramWeight - naturalG) < 1)) {
    servings.push({ label: servingDesc, gramWeight: naturalG });
  }
  if (!servings.some(s => s.gramWeight === 100)) {
    servings.push({ label: '100 g', gramWeight: 100 });
  }

  return {
    id,
    name,
    description: servingDesc,
    nutrition: {
      calories: cal100,
      protein: pro100,
      carbs: carb100,
      fat: fat100,
      servingSize: servingDesc,
      servingWeightGrams: naturalG,
    },
    source: 'ai' as const,
    servings,
  };
};

// ─── Public API ──────────────────────────────────────────────────────────────

export const smartSearchAI = async (
  query: string,
): Promise<SearchResults> => {
  const done = searchLog.autoStep('smartSearchAI', `"${query}"`);

  const geminiResult = await callGemini<GeminiSearchResponse>(
    SMART_SEARCH_PROMPT,
    query,
    SMART_SEARCH_SCHEMA,
  );

  if (!geminiResult?.foods?.length) {
    done({ result: 'gemini_failed', query });
    return { common: [], branded: [] };
  }

  const foods: FoodItem[] = geminiResult.foods.map((f) =>
    buildFoodItem(
      `ai-${f.name.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`,
      f.name,
      f.servingDescription,
      f.servingWeightG,
      f.calories,
      f.protein,
      f.carbs,
      f.fat,
    ),
  );

  done({
    count: foods.length,
    foods: foods.map(f => ({ name: f.name, cal: f.nutrition.calories, srv: f.nutrition.servingWeightGrams })),
  });
  return { common: foods, branded: [] };
};

/**
 * AI-powered variant suggestions — common preparation methods for a food.
 * Calls Gemini with the food name and returns 4-8 prep methods, each with
 * its own natural serving size and accurate per-serving macros.
 * Items carry source='ai' and name = the clean method label (e.g. "Boiled").
 */
export const smartVariantsAI = async (
  foodName: string,
): Promise<FoodItem[]> => {
  const done = searchLog.autoStep('smartVariantsAI', `"${foodName}"`);

  const geminiResult = await callGemini<GeminiVariantsResponse>(
    SMART_VARIANTS_PROMPT,
    foodName,
    SMART_VARIANTS_SCHEMA,
    15000,
  );

  if (!geminiResult?.variants?.length) {
    done({ result: 'gemini_failed', foodName });
    return [];
  }

  const variants: FoodItem[] = geminiResult.variants.map((v) =>
    buildFoodItem(
      `ai-var-${v.method.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`,
      v.method,
      v.servingDescription,
      v.servingWeightG,
      v.calories,
      v.protein,
      v.carbs,
      v.fat,
    ),
  );

  done({
    count: variants.length,
    variants: variants.map(v => ({ name: v.name, cal: v.nutrition.calories, srv: v.nutrition.servingWeightGrams })),
  });
  return variants;
};

// ─── One-Hit Wonder Detection ────────────────────────────────────────────────

/**
 * Weight patterns we recognize in user queries.
 * Matches: "200g", "200 g", "200grams", "6 oz", "1 lb", "1.5 lbs", "1 cup"
 */
const WEIGHT_PATTERN =
  /(\d+(?:\.\d+)?)\s*(?:g(?:rams?)?|oz|ounces?|lb|lbs|pounds?|cup|cups)\b/i;

/**
 * Count patterns (e.g. "3 eggs", "2 slices", "1 piece").
 * Must be followed by a food word, not a weight unit.
 */
const COUNT_PATTERN =
  /^(\d+(?:\.\d+)?)\s+(?!g\b|oz\b|lb|cup|ounce|gram|pound)([a-z])/i;

/**
 * Cooking methods that signal specificity.
 */
const COOKING_METHODS = new Set([
  'baked', 'grilled', 'fried', 'roasted', 'boiled', 'steamed', 'sauteed',
  'sautéed', 'broiled', 'poached', 'scrambled', 'smoked', 'raw',
  'braised', 'stewed', 'toasted', 'pan-fried', 'deep-fried', 'stir-fried',
  'air-fried', 'microwaved', 'blanched', 'mashed', 'creamed',
  'hard-boiled', 'soft-boiled', 'sunny-side', 'over-easy',
  'bbq', 'barbecued', 'blackened', 'seared', 'rotisserie',
  'cooked', 'uncooked', 'dried', 'canned', 'fresh', 'frozen',
]);

/**
 * Detect if a query is specific enough for a one-hit wonder result.
 * Returns true when the query specifies BOTH:
 *   1. A weight/quantity (200g, 6oz, 3 eggs, 1 cup, etc.)
 *   2. A food name (at least one word that isn't a number or unit)
 *
 * Optionally also has a cooking method, which is great but not required.
 *
 * Examples that match:
 *   "Baked 200g white potatoes"     → weight + food + method
 *   "150g grilled chicken breast"   → weight + food + method
 *   "3 scrambled eggs"              → count + food + method
 *   "200g rice"                     → weight + food
 *   "1 cup oats"                    → weight + food
 *   "6 oz salmon"                   → weight + food
 *
 * Examples that DON'T match:
 *   "chicken"                       → no weight
 *   "200g"                          → no food
 *   "baked potatoes"                → no weight
 */
export const isOneHitQuery = (query: string): boolean => {
  const q = query.trim().toLowerCase();
  if (q.length < 4) return false;

  const words = q.split(/\s+/);
  if (words.length < 2) return false;

  // Must have a weight or count
  const hasWeight = WEIGHT_PATTERN.test(q);
  const hasCount = COUNT_PATTERN.test(q);
  if (!hasWeight && !hasCount) return false;

  // Must have at least one food word (not just a number + unit)
  const nonUnitWords = words.filter((w) => {
    if (/^\d+(\.\d+)?$/.test(w)) return false;
    if (/^(g|grams?|oz|ounces?|lb|lbs|pounds?|cup|cups|of|a|an|the)$/i.test(w)) return false;
    return true;
  });

  return nonUnitWords.length >= 1;
};

// ─── One-Hit Wonder Search ───────────────────────────────────────────────────

/**
 * AI-powered "one-hit wonder" search for specific queries.
 *
 * When a user types something precise like "Baked 200g white potatoes",
 * this returns a SINGLE fully-resolved result with macros already scaled
 * to the exact weight — no need for the variant picker or serving picker.
 *
 * Pipeline:
 *   1. Gemini parses the query → name, natural serving macros, queriedWeightG
 *   2. App derives per-100g from the natural serving data
 *   3. buildFoodItem() assembles the FoodItem with serving options
 *
 * Returns null if Gemini fails to parse the query.
 */
export const oneHitSearchAI = async (
  query: string,
): Promise<OneHitResult | null> => {
  const done = searchLog.autoStep('oneHitSearchAI', `"${query}"`);

  const geminiResult = await callGemini<GeminiOneHitResponse>(
    ONE_HIT_PROMPT,
    query,
    ONE_HIT_SCHEMA,
    8000,
  );

  if (!geminiResult?.name || !geminiResult?.queriedWeightG) {
    done({ result: 'gemini_parse_failed' });
    return null;
  }

  const {
    name,
    queriedWeightG,
    unitName: rawUnitName,
    unitWeightG: rawUnitWeightG,
    unitCount,
    naturalServingDescription,
    naturalServingWeightG,
    caloriesPerServing,
    proteinPerServing,
    carbsPerServing,
    fatPerServing,
  } = geminiResult;

  const unitName   = rawUnitName?.trim() || '';
  const unitWeightG = rawUnitWeightG || 0;
  const count      = unitCount || 0;
  const isCountBased = unitName.length > 0 && unitWeightG > 0 && count > 0;

  // App derives per-100g from Gemini's natural serving — Gemini never does this math
  const cal100 = per100g(caloriesPerServing, naturalServingWeightG);

  searchLog.info('oneHitSearchAI', 'Gemini parsed', {
    name, queriedWeightG, naturalServingWeightG, cal100: _r0(cal100),
    scaledCal: _r0(cal100 * queriedWeightG / 100),
    unit: unitName || '(weight)', unitWeightG, count,
  });

  // First serving option: queried weight or unit serving
  const extraServings: { label: string; gramWeight: number }[] = isCountBased
    ? [{ label: `1 ${unitName} (${_r0(unitWeightG)}g)`, gramWeight: _r0(unitWeightG) }]
    : [{ label: `${_r0(queriedWeightG)}g`, gramWeight: _r0(queriedWeightG) }];

  const food = buildFoodItem(
    `ai-onehit-${name.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`,
    name,
    naturalServingDescription,
    naturalServingWeightG,
    caloriesPerServing,
    proteinPerServing,
    carbsPerServing,
    fatPerServing,
    extraServings,
  );

  done({
    result: 'gemini_ok',
    name, queriedWeightG, naturalServingWeightG,
    cal100: _r0(cal100),
    scaledCal: _r0(cal100 * queriedWeightG / 100),
  });

  return {
    food,
    grams: _r0(queriedWeightG),
    isVerified: false,
    count: isCountBased ? count : 0,
    unitName,
  };
};

// ─── AI Query Completion (autocomplete suggestions) ──────────────────────────

const COMPLETION_CACHE_TTL = 30 * 60 * 1000; // 30 min — completions are stable
const completionCache = new Map<string, CacheEntry<string[]>>();

const AI_COMPLETION_SCHEMA = {
  type: 'object' as const,
  properties: {
    suggestions: {
      type: 'array' as const,
      items: { type: 'string' as const },
    },
  },
  required: ['suggestions'] as const,
};

const AI_COMPLETION_PROMPT =
`You are an autocomplete assistant for a calorie tracking app. Given a partial or vague food search query, suggest up to 5 specific food names the user is most likely searching for.

Rules:
1. Return only food NAMES — no descriptions, no calories, no units, no parentheses
2. Be specific: "Greek Yogurt" not "Yogurt", "Chicken Breast" not "Chicken"
3. Handle typos gracefully: "chiken brest" → "Chicken Breast"
4. Handle intent queries: "high protein breakfast" → Eggs, Greek Yogurt, Cottage Cheese, Protein Shake, Turkey Bacon
5. Handle partial words: "broc" → Broccoli, "sal" → Salmon, Salad, Salsa
6. Order by how commonly a calorie-conscious user would search for them
7. Never include brand names unless the query contains a brand name
8. Keep names short: 1-3 words only`;

/**
 * Ask Gemini to suggest up to 5 complete food names from a partial/vague query.
 * Results are cached for 30 minutes per query. Returns [] if AI is not configured
 * or the call fails.
 */
export const aiQueryCompletion = async (query: string): Promise<string[]> => {
  if (!isAIConfigured()) return [];
  const key = `completion:${query.toLowerCase().trim()}`;
  const cached = completionCache.get(key);
  if (cached && Date.now() - cached.ts < COMPLETION_CACHE_TTL) return cached.data;

  try {
    const result = await callGemini<{ suggestions: string[] }>(
      AI_COMPLETION_PROMPT,
      query,
      AI_COMPLETION_SCHEMA,
      6000,
    );
    const suggestions = result?.suggestions?.filter(Boolean).slice(0, 5) ?? [];
    if (suggestions.length > 0) {
      completionCache.set(key, { data: suggestions, ts: Date.now() });
    }
    return suggestions;
  } catch {
    return [];
  }
};

// ─── Nutrition Label Image Analysis ──────────────────────────────────────────

const LABEL_ANALYSIS_SCHEMA = {
  type: 'object' as const,
  properties: {
    productName: { type: 'string' as const, description: 'Product name if visible on the label' },
    servingSize: { type: 'string' as const, description: 'Serving size text from the label, e.g. "1 cup (240ml)" or "30g"' },
    servingWeightGrams: { type: 'number' as const, description: 'Serving size in grams' },
    calories: { type: 'number' as const, description: 'Calories per serving' },
    protein: { type: 'number' as const, description: 'Protein in grams per serving' },
    carbs: { type: 'number' as const, description: 'Total carbohydrates in grams per serving' },
    fat: { type: 'number' as const, description: 'Total fat in grams per serving' },
    fiber: { type: 'number' as const, description: 'Dietary fiber in grams per serving (0 if not visible)' },
    sugar: { type: 'number' as const, description: 'Total sugars in grams per serving (0 if not visible)' },
    sodium: { type: 'number' as const, description: 'Sodium in mg per serving (0 if not visible)' },
  },
  required: ['calories', 'protein', 'carbs', 'fat'] as const,
};

const _round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Analyze a photo of a nutrition label using Gemini Vision to extract macros.
 * Accepts a base64-encoded image and returns a FoodItem, or null on failure.
 */
export const analyzeNutritionLabel = async (
  base64Image: string,
  mimeType: string = 'image/jpeg',
): Promise<FoodItem | null> => {
  if (!isAIConfigured()) return null;

  try {
    const { data } = await axios.post(
      GEMINI_URL,
      {
        contents: [{
          parts: [
            {
              text: 'Read this nutrition facts label. Extract the product name (if visible), serving size, calories, protein, carbs, fat, fiber, sugar, and sodium per serving. Return ONLY the structured data. If this is not a nutrition label, return calories: 0.',
            },
            {
              inlineData: {
                mimeType,
                data: base64Image,
              },
            },
          ],
        }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: LABEL_ANALYSIS_SCHEMA,
          temperature: 0.1,
        },
      },
      { timeout: 15_000 },
    );

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return null;

    const parsed = JSON.parse(text);
    console.log('[Gemini] Label analysis response:');
    console.log(JSON.stringify(parsed, null, 2));
    if (!parsed.calories || parsed.calories === 0) return null;

    // Convert per-serving values to per-100g for consistency with the app's data model
    const servingGrams = parsed.servingWeightGrams || 100;
    const factor = 100 / servingGrams;

    const nutrition = {
      calories: Math.round(parsed.calories * factor),
      protein: _round1(parsed.protein * factor),
      carbs: _round1(parsed.carbs * factor),
      fat: _round1(parsed.fat * factor),
      fiber: parsed.fiber ? _round1(parsed.fiber * factor) : undefined,
      sugar: parsed.sugar ? _round1(parsed.sugar * factor) : undefined,
      sodium: parsed.sodium ? Math.round(parsed.sodium * factor) : undefined,
      servingSize: parsed.servingSize || `${servingGrams}g`,
      servingWeightGrams: servingGrams,
    };

    const servings: { label: string; gramWeight: number }[] = [];
    if (servingGrams !== 100) {
      servings.push({ label: `1 serving (${parsed.servingSize || `${servingGrams}g`})`, gramWeight: servingGrams });
    }
    servings.push({ label: '100 g', gramWeight: 100 });

    return {
      id: `label-${Date.now()}`,
      name: parsed.productName || 'Scanned Label',
      description: parsed.servingSize || `${servingGrams}g per serving`,
      nutrition,
      source: 'ai',
      servings,
    };
  } catch (e) {
    console.error('[AI] Nutrition label analysis failed:', e);
    return null;
  }
};

// ─── Test-only exports ───────────────────────────────────────────────────────
export const __testing__ = {
  buildFoodItem,
  per100g,
  clearCache: () => geminiCache.clear(),
};
