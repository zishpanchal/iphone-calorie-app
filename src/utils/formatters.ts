/**
 * Format a date to YYYY-MM-DD string
 */
export const formatDate = (date: Date): string => {
  return date.toISOString().split('T')[0];
};

/**
 * Get today's date as a YYYY-MM-DD string
 */
export const getTodayString = (): string => {
  return formatDate(new Date());
};

/**
 * Format calories to display with comma separators
 */
export const formatCalories = (calories: number): string => {
  return Math.round(calories).toLocaleString();
};

/**
 * Format macros (protein, carbs, fat) to 1 decimal place
 */
export const formatMacro = (grams: number): string => {
  return grams.toFixed(1);
};
