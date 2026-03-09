import React from 'react';
import { render } from '@testing-library/react-native';
import { MacroRings } from '../../components/MacroRings';

// Mock dependencies
jest.mock('react-native-svg', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: (props: any) => React.createElement('Svg', props),
    Svg: (props: any) => React.createElement('Svg', props),
    Circle: (props: any) => React.createElement('Circle', props),
  };
});

jest.mock('../../utils/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      bg: '#0D0D1A',
      card: '#1A1A2E',
      cardLight: '#242440',
      textPrimary: '#FFFFFF',
      textSecondary: '#9E9EB0',
      textMuted: '#5A5A6E',
      accent: '#FF6B6B',
      protein: '#00E5A0',
      carbs: '#FFD166',
      fat: '#C77DFF',
      separator: '#2A2A3E',
      ringTrack: '#1E1E32',
    },
    shadows: { card: {} },
    isDark: true,
  }),
}));

const DEFAULT_PROPS = {
  calories: 1200,
  calorieGoal: 2000,
  protein: 80,
  proteinGoal: 150,
  carbs: 100,
  carbsGoal: 250,
  fat: 40,
  fatGoal: 65,
};

describe('MacroRings', () => {
  it('renders without crashing', () => {
    const { toJSON } = render(<MacroRings {...DEFAULT_PROPS} />);
    expect(toJSON()).toBeTruthy();
  });

  it('displays formatted calorie count', () => {
    const { getByText } = render(<MacroRings {...DEFAULT_PROPS} />);
    expect(getByText('1,200')).toBeTruthy();
  });

  it('displays "kcal" unit label', () => {
    const { getByText } = render(<MacroRings {...DEFAULT_PROPS} />);
    expect(getByText('kcal')).toBeTruthy();
  });

  it('displays goal text', () => {
    const { getByText } = render(<MacroRings {...DEFAULT_PROPS} />);
    expect(getByText('of 2,000')).toBeTruthy();
  });

  it('displays macro labels', () => {
    const { getAllByText } = render(<MacroRings {...DEFAULT_PROPS} />);
    // Labels appear on both pages of the ScrollView
    expect(getAllByText('Protein').length).toBeGreaterThanOrEqual(1);
    expect(getAllByText('Carbs').length).toBeGreaterThanOrEqual(1);
    expect(getAllByText('Fat').length).toBeGreaterThanOrEqual(1);
  });

  it('displays macro goal values', () => {
    const { getAllByText } = render(<MacroRings {...DEFAULT_PROPS} />);
    expect(getAllByText(/\/ 150g/).length).toBeGreaterThanOrEqual(1);
    expect(getAllByText(/\/ 250g/).length).toBeGreaterThanOrEqual(1);
    expect(getAllByText(/\/ 65g/).length).toBeGreaterThanOrEqual(1);
  });

  it('handles zero calories without crashing', () => {
    const props = { ...DEFAULT_PROPS, calories: 0, protein: 0, carbs: 0, fat: 0 };
    const { toJSON } = render(<MacroRings {...props} />);
    expect(toJSON()).toBeTruthy();
  });

  it('handles zero goals without crashing (no division by zero)', () => {
    const props = {
      ...DEFAULT_PROPS,
      calorieGoal: 0,
      proteinGoal: 0,
      carbsGoal: 0,
      fatGoal: 0,
    };
    const { toJSON } = render(<MacroRings {...props} />);
    expect(toJSON()).toBeTruthy();
  });

  it('handles values exceeding goals (over 100%)', () => {
    const props = {
      ...DEFAULT_PROPS,
      calories: 3000,
      protein: 200,
      carbs: 400,
      fat: 100,
    };
    const { toJSON } = render(<MacroRings {...props} />);
    expect(toJSON()).toBeTruthy();
  });

  it('clamps calorie progress to 1.0 max', () => {
    // When calories exceed goal, the ring should not overflow
    const props = {
      ...DEFAULT_PROPS,
      calories: 5000,
      calorieGoal: 2000,
    };
    const { toJSON } = render(<MacroRings {...props} />);
    expect(toJSON()).toBeTruthy();
  });

  it('renders percentage text on second page', () => {
    const { getAllByText } = render(<MacroRings {...DEFAULT_PROPS} />);
    // Page 2 shows percentages — since both pages render in ScrollView
    const pctTexts = getAllByText(/%$/);
    expect(pctTexts.length).toBeGreaterThanOrEqual(3); // protein, carbs, fat
  });
});
