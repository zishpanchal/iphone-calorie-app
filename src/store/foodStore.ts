import { create } from 'zustand';
import { FoodItem, LoggedFood, DailyLog } from '../types/food';

const MAX_RECENT_FOODS = 20;

export interface Goals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type Sex = 'male' | 'female';

export interface BodyStats {
  weight: string;   // lbs
  heightFt: string;
  heightIn: string;
  age: string;
  sex: Sex;
}

export type MealType = 'breakfast' | 'lunch' | 'dinner';

export interface MealPresets {
  breakfast: FoodItem[];
  lunch: FoodItem[];
  dinner: FoodItem[];
}

const DEFAULT_GOALS: Goals = {
  protein: 150, carbs: 250, fat: 65,
  calories: (150 * 4) + (250 * 4) + (65 * 9), // auto-calculated from macros
};
const DEFAULT_BODY_STATS: BodyStats = {
  weight: '', heightFt: '', heightIn: '', age: '', sex: 'male',
};
const DEFAULT_PRESETS: MealPresets = { breakfast: [], lunch: [], dinner: [] };

interface FoodStore {
  dailyLogs: Record<string, DailyLog>; // keyed by date string
  currentDate: string;
  recentFoods: FoodItem[]; // last-added foods for quick re-add
  goals: Goals;
  bodyStats: BodyStats;
  mealPresets: MealPresets;

  // Actions
  addFoodToLog: (food: LoggedFood) => void;
  removeFoodFromLog: (date: string, foodId: string) => void;
  removeFoodByIndex: (index: number) => void;
  setCurrentDate: (date: string) => void;
  getTodayLog: () => DailyLog | undefined;
  addRecentFood: (food: FoodItem) => void;
  removeRecentFood: (foodId: string) => void;
  clearRecentFoods: () => void;
  setGoals: (goals: Goals) => void;
  setBodyStats: (stats: BodyStats) => void;
  setMealPreset: (meal: MealType, foods: FoodItem[]) => void;
  addFoodToPreset: (meal: MealType, food: FoodItem) => void;
  removeFoodFromPreset: (meal: MealType, foodId: string) => void;
}

const getTodayString = () => {
  return new Date().toISOString().split('T')[0];
};

export const useFoodStore = create<FoodStore>((set, get) => ({
  dailyLogs: {},
  currentDate: getTodayString(),
  recentFoods: [],
  goals: DEFAULT_GOALS,
  bodyStats: DEFAULT_BODY_STATS,
  mealPresets: DEFAULT_PRESETS,
  
  addFoodToLog: (food: LoggedFood) => {
    const date = get().currentDate;
    const currentLog = get().dailyLogs[date] || {
      date,
      foods: [],
      totalCalories: 0,
      totalProtein: 0,
      totalCarbs: 0,
      totalFat: 0,
    };
    
    const updatedFoods = [...currentLog.foods, food];
    const totals = updatedFoods.reduce(
      (acc, f) => ({
        calories: acc.calories + f.nutrition.calories * f.quantity,
        protein: acc.protein + f.nutrition.protein * f.quantity,
        carbs: acc.carbs + f.nutrition.carbs * f.quantity,
        fat: acc.fat + f.nutrition.fat * f.quantity,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
    
    set({
      dailyLogs: {
        ...get().dailyLogs,
        [date]: {
          date,
          foods: updatedFoods,
          totalCalories: totals.calories,
          totalProtein: totals.protein,
          totalCarbs: totals.carbs,
          totalFat: totals.fat,
        },
      },
    });
  },
  
  removeFoodFromLog: (date: string, foodId: string) => {
    const log = get().dailyLogs[date];
    if (!log) return;
    
    const updatedFoods = log.foods.filter(f => f.id !== foodId);
    const totals = updatedFoods.reduce(
      (acc, f) => ({
        calories: acc.calories + f.nutrition.calories * f.quantity,
        protein: acc.protein + f.nutrition.protein * f.quantity,
        carbs: acc.carbs + f.nutrition.carbs * f.quantity,
        fat: acc.fat + f.nutrition.fat * f.quantity,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
    
    set({
      dailyLogs: {
        ...get().dailyLogs,
        [date]: {
          date,
          foods: updatedFoods,
          totalCalories: totals.calories,
          totalProtein: totals.protein,
          totalCarbs: totals.carbs,
          totalFat: totals.fat,
        },
      },
    });
  },
  
  removeFoodByIndex: (index: number) => {
    const date = get().currentDate;
    const log = get().dailyLogs[date];
    if (!log) return;

    const updatedFoods = log.foods.filter((_, i) => i !== index);
    const totals = updatedFoods.reduce(
      (acc, f) => ({
        calories: acc.calories + f.nutrition.calories * f.quantity,
        protein: acc.protein + f.nutrition.protein * f.quantity,
        carbs: acc.carbs + f.nutrition.carbs * f.quantity,
        fat: acc.fat + f.nutrition.fat * f.quantity,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );

    set({
      dailyLogs: {
        ...get().dailyLogs,
        [date]: {
          date,
          foods: updatedFoods,
          totalCalories: totals.calories,
          totalProtein: totals.protein,
          totalCarbs: totals.carbs,
          totalFat: totals.fat,
        },
      },
    });
  },

  setCurrentDate: (date: string) => {
    set({ currentDate: date });
  },
  
  getTodayLog: () => {
    return get().dailyLogs[get().currentDate];
  },

  addRecentFood: (food: FoodItem) => {
    const current = get().recentFoods;
    // Remove duplicate if already in recents, then prepend
    const filtered = current.filter((f) => f.id !== food.id);
    set({ recentFoods: [food, ...filtered].slice(0, MAX_RECENT_FOODS) });
  },

  removeRecentFood: (foodId: string) => {
    set({ recentFoods: get().recentFoods.filter((f) => f.id !== foodId) });
  },

  clearRecentFoods: () => {
    set({ recentFoods: [] });
  },

  setGoals: (goals: Goals) => {
    set({ goals });
  },

  setBodyStats: (stats: BodyStats) => {
    set({ bodyStats: stats });
  },

  setMealPreset: (meal: MealType, foods: FoodItem[]) => {
    set({ mealPresets: { ...get().mealPresets, [meal]: foods } });
  },

  addFoodToPreset: (meal: MealType, food: FoodItem) => {
    const current = get().mealPresets[meal];
    if (current.some((f) => f.id === food.id)) return;
    set({ mealPresets: { ...get().mealPresets, [meal]: [...current, food] } });
  },

  removeFoodFromPreset: (meal: MealType, foodId: string) => {
    const current = get().mealPresets[meal];
    set({ mealPresets: { ...get().mealPresets, [meal]: current.filter((f) => f.id !== foodId) } });
  },
}));
