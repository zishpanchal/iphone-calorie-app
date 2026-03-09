import { useFoodStore, type Goals, type MealType } from '../../store/foodStore';
import { FoodItem, LoggedFood, NutritionInfo } from '../../types/food';

// ── Test Fixtures ─────────────────────────────────────────────

const makeNutrition = (overrides?: Partial<NutritionInfo>): NutritionInfo => ({
  calories: 200,
  protein: 25,
  carbs: 10,
  fat: 8,
  ...overrides,
});

const makeFoodItem = (overrides?: Partial<FoodItem>): FoodItem => ({
  id: `food-${Math.random().toString(36).slice(2, 8)}`,
  name: 'Test Food',
  nutrition: makeNutrition(),
  source: 'usda',
  ...overrides,
});

const makeLoggedFood = (overrides?: Partial<LoggedFood>): LoggedFood => ({
  ...makeFoodItem(),
  loggedAt: new Date(),
  quantity: 1,
  ...overrides,
});

// ── Reset store between tests ─────────────────────────────────

beforeEach(() => {
  useFoodStore.setState({
    dailyLogs: {},
    currentDate: '2025-03-15',
    recentFoods: [],
    goals: { calories: 2000, protein: 150, carbs: 250, fat: 65 },
    mealPresets: { breakfast: [], lunch: [], dinner: [] },
  });
});

// ── Tests ─────────────────────────────────────────────────────

describe('foodStore - initial state', () => {
  it('has empty daily logs', () => {
    expect(useFoodStore.getState().dailyLogs).toEqual({});
  });

  it('has default goals', () => {
    expect(useFoodStore.getState().goals).toEqual({
      calories: 2000, protein: 150, carbs: 250, fat: 65,
    });
  });

  it('has empty recent foods', () => {
    expect(useFoodStore.getState().recentFoods).toHaveLength(0);
  });

  it('has empty meal presets', () => {
    const presets = useFoodStore.getState().mealPresets;
    expect(presets.breakfast).toHaveLength(0);
    expect(presets.lunch).toHaveLength(0);
    expect(presets.dinner).toHaveLength(0);
  });
});

describe('foodStore - addFoodToLog', () => {
  it('adds a food item to the current date log', () => {
    const food = makeLoggedFood({ id: 'food-1', quantity: 1 });
    useFoodStore.getState().addFoodToLog(food);

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log).toBeDefined();
    expect(log.foods).toHaveLength(1);
    expect(log.foods[0].id).toBe('food-1');
  });

  it('computes correct totals for a single food', () => {
    const food = makeLoggedFood({
      nutrition: makeNutrition({ calories: 300, protein: 30, carbs: 20, fat: 10 }),
      quantity: 1,
    });
    useFoodStore.getState().addFoodToLog(food);

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log.totalCalories).toBe(300);
    expect(log.totalProtein).toBe(30);
    expect(log.totalCarbs).toBe(20);
    expect(log.totalFat).toBe(10);
  });

  it('computes correct totals for multiple foods', () => {
    const food1 = makeLoggedFood({
      id: 'f1',
      nutrition: makeNutrition({ calories: 200, protein: 20, carbs: 10, fat: 5 }),
      quantity: 1,
    });
    const food2 = makeLoggedFood({
      id: 'f2',
      nutrition: makeNutrition({ calories: 300, protein: 10, carbs: 40, fat: 15 }),
      quantity: 1,
    });
    useFoodStore.getState().addFoodToLog(food1);
    useFoodStore.getState().addFoodToLog(food2);

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log.totalCalories).toBe(500);
    expect(log.totalProtein).toBe(30);
    expect(log.totalCarbs).toBe(50);
    expect(log.totalFat).toBe(20);
  });

  it('scales totals by quantity', () => {
    const food = makeLoggedFood({
      nutrition: makeNutrition({ calories: 100, protein: 10, carbs: 5, fat: 3 }),
      quantity: 3,
    });
    useFoodStore.getState().addFoodToLog(food);

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log.totalCalories).toBe(300);
    expect(log.totalProtein).toBe(30);
    expect(log.totalCarbs).toBe(15);
    expect(log.totalFat).toBe(9);
  });

  it('creates a new log entry when none exists for the date', () => {
    expect(useFoodStore.getState().dailyLogs['2025-03-15']).toBeUndefined();
    useFoodStore.getState().addFoodToLog(makeLoggedFood());
    expect(useFoodStore.getState().dailyLogs['2025-03-15']).toBeDefined();
  });
});

describe('foodStore - removeFoodFromLog', () => {
  it('removes a food by id', () => {
    const food = makeLoggedFood({ id: 'remove-me', quantity: 1 });
    useFoodStore.getState().addFoodToLog(food);
    expect(useFoodStore.getState().dailyLogs['2025-03-15'].foods).toHaveLength(1);

    useFoodStore.getState().removeFoodFromLog('2025-03-15', 'remove-me');
    expect(useFoodStore.getState().dailyLogs['2025-03-15'].foods).toHaveLength(0);
  });

  it('recalculates totals after removal', () => {
    const food1 = makeLoggedFood({
      id: 'keep',
      nutrition: makeNutrition({ calories: 200, protein: 20, carbs: 10, fat: 5 }),
      quantity: 1,
    });
    const food2 = makeLoggedFood({
      id: 'remove',
      nutrition: makeNutrition({ calories: 300, protein: 10, carbs: 40, fat: 15 }),
      quantity: 1,
    });
    useFoodStore.getState().addFoodToLog(food1);
    useFoodStore.getState().addFoodToLog(food2);

    useFoodStore.getState().removeFoodFromLog('2025-03-15', 'remove');

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log.totalCalories).toBe(200);
    expect(log.totalProtein).toBe(20);
    expect(log.totalCarbs).toBe(10);
    expect(log.totalFat).toBe(5);
  });

  it('does nothing for non-existent date', () => {
    useFoodStore.getState().removeFoodFromLog('2000-01-01', 'nonexistent');
    expect(useFoodStore.getState().dailyLogs['2000-01-01']).toBeUndefined();
  });

  it('does nothing for non-existent food id', () => {
    useFoodStore.getState().addFoodToLog(makeLoggedFood({ id: 'existing' }));
    useFoodStore.getState().removeFoodFromLog('2025-03-15', 'nonexistent-id');
    expect(useFoodStore.getState().dailyLogs['2025-03-15'].foods).toHaveLength(1);
  });
});

describe('foodStore - removeFoodByIndex', () => {
  it('removes a food by its index from the current date', () => {
    const food1 = makeLoggedFood({ id: 'first', quantity: 1 });
    const food2 = makeLoggedFood({ id: 'second', quantity: 1 });
    useFoodStore.getState().addFoodToLog(food1);
    useFoodStore.getState().addFoodToLog(food2);

    useFoodStore.getState().removeFoodByIndex(0);

    const foods = useFoodStore.getState().dailyLogs['2025-03-15'].foods;
    expect(foods).toHaveLength(1);
    expect(foods[0].id).toBe('second');
  });

  it('recalculates totals after index removal', () => {
    const food1 = makeLoggedFood({
      id: 'f1',
      nutrition: makeNutrition({ calories: 100, protein: 10, carbs: 5, fat: 3 }),
      quantity: 1,
    });
    const food2 = makeLoggedFood({
      id: 'f2',
      nutrition: makeNutrition({ calories: 500, protein: 50, carbs: 60, fat: 20 }),
      quantity: 1,
    });
    useFoodStore.getState().addFoodToLog(food1);
    useFoodStore.getState().addFoodToLog(food2);

    useFoodStore.getState().removeFoodByIndex(1);

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log.totalCalories).toBe(100);
    expect(log.totalProtein).toBe(10);
  });

  it('does nothing if no log exists for current date', () => {
    useFoodStore.setState({ currentDate: '1999-01-01' });
    useFoodStore.getState().removeFoodByIndex(0);
    expect(useFoodStore.getState().dailyLogs['1999-01-01']).toBeUndefined();
  });
});

describe('foodStore - setCurrentDate', () => {
  it('updates the current date', () => {
    useFoodStore.getState().setCurrentDate('2025-12-25');
    expect(useFoodStore.getState().currentDate).toBe('2025-12-25');
  });

  it('persists logs across date changes', () => {
    useFoodStore.getState().addFoodToLog(makeLoggedFood({ id: 'day1-food' }));
    useFoodStore.getState().setCurrentDate('2025-03-16');
    useFoodStore.getState().addFoodToLog(makeLoggedFood({ id: 'day2-food' }));

    expect(useFoodStore.getState().dailyLogs['2025-03-15'].foods[0].id).toBe('day1-food');
    expect(useFoodStore.getState().dailyLogs['2025-03-16'].foods[0].id).toBe('day2-food');
  });
});

describe('foodStore - getTodayLog', () => {
  it('returns undefined when no foods logged', () => {
    expect(useFoodStore.getState().getTodayLog()).toBeUndefined();
  });

  it('returns the log for the current date', () => {
    useFoodStore.getState().addFoodToLog(makeLoggedFood({ id: 'today' }));
    const log = useFoodStore.getState().getTodayLog();
    expect(log).toBeDefined();
    expect(log!.foods[0].id).toBe('today');
  });
});

describe('foodStore - recentFoods', () => {
  it('adds a food to recents', () => {
    const food = makeFoodItem({ id: 'recent-1' });
    useFoodStore.getState().addRecentFood(food);
    expect(useFoodStore.getState().recentFoods).toHaveLength(1);
    expect(useFoodStore.getState().recentFoods[0].id).toBe('recent-1');
  });

  it('prepends new food to the front (most recent first)', () => {
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'first' }));
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'second' }));
    expect(useFoodStore.getState().recentFoods[0].id).toBe('second');
    expect(useFoodStore.getState().recentFoods[1].id).toBe('first');
  });

  it('deduplicates by id (moves to front)', () => {
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'dup' }));
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'other' }));
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'dup', name: 'Dup Updated' }));

    const recents = useFoodStore.getState().recentFoods;
    expect(recents).toHaveLength(2);
    expect(recents[0].id).toBe('dup');
    expect(recents[0].name).toBe('Dup Updated');
  });

  it('caps at MAX_RECENT_FOODS (20)', () => {
    for (let i = 0; i < 25; i++) {
      useFoodStore.getState().addRecentFood(makeFoodItem({ id: `food-${i}` }));
    }
    expect(useFoodStore.getState().recentFoods).toHaveLength(20);
    // Most recently added should be first
    expect(useFoodStore.getState().recentFoods[0].id).toBe('food-24');
  });

  it('removes a food from recents by id', () => {
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'remove-me' }));
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'keep-me' }));

    useFoodStore.getState().removeRecentFood('remove-me');

    const recents = useFoodStore.getState().recentFoods;
    expect(recents).toHaveLength(1);
    expect(recents[0].id).toBe('keep-me');
  });

  it('clears all recents', () => {
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'a' }));
    useFoodStore.getState().addRecentFood(makeFoodItem({ id: 'b' }));

    useFoodStore.getState().clearRecentFoods();
    expect(useFoodStore.getState().recentFoods).toHaveLength(0);
  });
});

describe('foodStore - goals', () => {
  it('sets custom goals', () => {
    const customGoals: Goals = { calories: 2500, protein: 200, carbs: 300, fat: 80 };
    useFoodStore.getState().setGoals(customGoals);
    expect(useFoodStore.getState().goals).toEqual(customGoals);
  });

  it('allows zero goals', () => {
    const zeroGoals: Goals = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    useFoodStore.getState().setGoals(zeroGoals);
    expect(useFoodStore.getState().goals).toEqual(zeroGoals);
  });

  it('preserves goals across food operations', () => {
    const customGoals: Goals = { calories: 3000, protein: 180, carbs: 350, fat: 90 };
    useFoodStore.getState().setGoals(customGoals);
    useFoodStore.getState().addFoodToLog(makeLoggedFood());
    expect(useFoodStore.getState().goals).toEqual(customGoals);
  });
});

describe('foodStore - mealPresets', () => {
  it('sets an entire meal preset', () => {
    const foods = [makeFoodItem({ id: 'egg' }), makeFoodItem({ id: 'toast' })];
    useFoodStore.getState().setMealPreset('breakfast', foods);
    expect(useFoodStore.getState().mealPresets.breakfast).toHaveLength(2);
  });

  it('adds a food to a preset', () => {
    useFoodStore.getState().addFoodToPreset('lunch', makeFoodItem({ id: 'salad' }));
    expect(useFoodStore.getState().mealPresets.lunch).toHaveLength(1);
    expect(useFoodStore.getState().mealPresets.lunch[0].id).toBe('salad');
  });

  it('does not add duplicates to preset', () => {
    const food = makeFoodItem({ id: 'dup-preset' });
    useFoodStore.getState().addFoodToPreset('dinner', food);
    useFoodStore.getState().addFoodToPreset('dinner', food);
    expect(useFoodStore.getState().mealPresets.dinner).toHaveLength(1);
  });

  it('removes a food from a preset', () => {
    useFoodStore.getState().addFoodToPreset('breakfast', makeFoodItem({ id: 'oatmeal' }));
    useFoodStore.getState().addFoodToPreset('breakfast', makeFoodItem({ id: 'banana' }));
    useFoodStore.getState().removeFoodFromPreset('breakfast', 'oatmeal');
    expect(useFoodStore.getState().mealPresets.breakfast).toHaveLength(1);
    expect(useFoodStore.getState().mealPresets.breakfast[0].id).toBe('banana');
  });

  it('does not affect other meal types when modifying a preset', () => {
    useFoodStore.getState().addFoodToPreset('breakfast', makeFoodItem({ id: 'eggs' }));
    useFoodStore.getState().addFoodToPreset('lunch', makeFoodItem({ id: 'salad' }));

    useFoodStore.getState().removeFoodFromPreset('breakfast', 'eggs');
    expect(useFoodStore.getState().mealPresets.lunch).toHaveLength(1);
  });
});

describe('foodStore - data integrity', () => {
  it('multiple foods with quantity > 1 compute correct totals', () => {
    const food1 = makeLoggedFood({
      id: 'eggs',
      nutrition: makeNutrition({ calories: 78, protein: 6, carbs: 0.6, fat: 5 }),
      quantity: 3,
    });
    const food2 = makeLoggedFood({
      id: 'toast',
      nutrition: makeNutrition({ calories: 79, protein: 2.7, carbs: 14.9, fat: 1 }),
      quantity: 2,
    });
    useFoodStore.getState().addFoodToLog(food1);
    useFoodStore.getState().addFoodToLog(food2);

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log.totalCalories).toBeCloseTo(78 * 3 + 79 * 2, 5);
    expect(log.totalProtein).toBeCloseTo(6 * 3 + 2.7 * 2, 5);
    expect(log.totalCarbs).toBeCloseTo(0.6 * 3 + 14.9 * 2, 5);
    expect(log.totalFat).toBeCloseTo(5 * 3 + 1 * 2, 5);
  });

  it('removing all foods resets totals to zero', () => {
    const food = makeLoggedFood({ id: 'only-food', quantity: 1 });
    useFoodStore.getState().addFoodToLog(food);
    useFoodStore.getState().removeFoodFromLog('2025-03-15', 'only-food');

    const log = useFoodStore.getState().dailyLogs['2025-03-15'];
    expect(log.totalCalories).toBe(0);
    expect(log.totalProtein).toBe(0);
    expect(log.totalCarbs).toBe(0);
    expect(log.totalFat).toBe(0);
  });
});
