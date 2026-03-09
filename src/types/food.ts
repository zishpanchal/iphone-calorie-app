// Food item types

export interface NutritionInfo {
  calories: number;
  protein: number; // grams
  carbs: number; // grams
  fat: number; // grams
  fiber?: number; // grams
  sugar?: number; // grams
  sodium?: number; // mg
  servingSize?: string;
  servingWeightGrams?: number;
}

/** A single serving option (e.g. "1 breast", "1 cup, diced", "100g") */
export interface ServingOption {
  label: string;       // "1 breast", "1 cup, cooked, diced"
  gramWeight: number;  // grams for this serving
}

export interface FoodItem {
  id: string;
  name: string;
  description?: string;
  nutrition: NutritionInfo; // per-100g base values for USDA items
  source: 'usda' | 'openfoodfacts' | 'custom' | 'ai';
  brandName?: string;
  /** Food thumbnail URL (Open Food Facts) */
  imageUrl?: string;
  /** Available serving sizes from the API (USDA foodMeasures) */
  servings?: ServingOption[];
}

/** Sectioned search results — like MFP's Common / Branded split */
export interface SearchResults {
  common: FoodItem[];
  branded: FoodItem[];
}

export interface LoggedFood extends FoodItem {
  loggedAt: Date;
  quantity: number;
}

export interface DailyLog {
  date: string; // YYYY-MM-DD format
  foods: LoggedFood[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
}

/** Discriminated union for the two types of autocomplete suggestion */
export type SuggestionItem =
  | { type: 'history';       query: string; icon: 'time-outline' }
  | { type: 'ai-completion'; query: string; icon: 'sparkles' };
