import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { MacroRecommendation } from '../../components/MacroRecommendation';

// Mock dependencies
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, ...props }: any) => {
    const React = require('react');
    return React.createElement('Ionicons', { ...props, testID: `icon-${name}` });
  },
}));

jest.mock('../../utils/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      bg: '#0D0D1A',
      card: '#1A1A2E',
      cardLight: '#242440',
      textPrimary: '#FFFFFF',
      textSecondary: '#9E9EB0',
      textMuted: '#5A5A6E',
      accent: '#F59E0B',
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

describe('MacroRecommendation', () => {
  const mockClose = jest.fn();
  const mockApply = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders step 1 when visible', () => {
    const { getByText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    expect(getByText("What's your goal?")).toBeTruthy();
    expect(getByText('Fat Loss')).toBeTruthy();
    expect(getByText('Muscle Gain')).toBeTruthy();
    expect(getByText('Maintenance')).toBeTruthy();
    expect(getByText('Body Recomposition')).toBeTruthy();
  });

  it('disables Continue until a goal is selected', () => {
    const { getByText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    const continueBtn = getByText('Continue');
    // Button should be rendered but pressing it shouldn't advance
    fireEvent.press(continueBtn);
    // Still on step 1
    expect(getByText("What's your goal?")).toBeTruthy();
  });

  it('advances to step 2 after selecting a goal', () => {
    const { getByText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    expect(getByText('Your body stats')).toBeTruthy();
  });

  it('shows sex toggle on step 2', () => {
    const { getByText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Muscle Gain'));
    fireEvent.press(getByText('Continue'));
    expect(getByText('Male')).toBeTruthy();
    expect(getByText('Female')).toBeTruthy();
  });

  it('navigates back from step 2 to step 1', () => {
    const { getByText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    expect(getByText('Your body stats')).toBeTruthy();
    fireEvent.press(getByText('Back'));
    expect(getByText("What's your goal?")).toBeTruthy();
  });

  it('advances through full flow and shows results', () => {
    const { getByText, getByPlaceholderText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );

    // Step 1: Goal
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));

    // Step 2: Body stats
    fireEvent.changeText(getByPlaceholderText('170'), '180');
    fireEvent.changeText(getByPlaceholderText('25'), '28');
    fireEvent.changeText(getByPlaceholderText('5'), '6');
    fireEvent.press(getByText('Continue'));

    // Step 3: Cardio
    fireEvent.press(getByText('Moderate Cardio'));
    fireEvent.press(getByText('See Results'));

    // Step 4: Results
    expect(getByText('Your recommended macros')).toBeTruthy();
    expect(getByText('calories per day')).toBeTruthy();
    expect(getByText('Why these macros?')).toBeTruthy();
    expect(getByText('Apply Macros')).toBeTruthy();
  });

  it('calls onApply with macro goals when Apply is pressed', () => {
    const { getByText, getByPlaceholderText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );

    // Navigate full flow
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    fireEvent.changeText(getByPlaceholderText('170'), '170');
    fireEvent.changeText(getByPlaceholderText('25'), '25');
    fireEvent.changeText(getByPlaceholderText('5'), '5');
    fireEvent.press(getByText('Continue'));
    fireEvent.press(getByText('Moderate Cardio'));
    fireEvent.press(getByText('See Results'));

    // Apply
    fireEvent.press(getByText('Apply Macros'));
    expect(mockApply).toHaveBeenCalledTimes(1);

    const applied = mockApply.mock.calls[0][0];
    expect(applied).toHaveProperty('protein');
    expect(applied).toHaveProperty('carbs');
    expect(applied).toHaveProperty('fat');
    expect(applied).toHaveProperty('calories');
    expect(applied.protein).toBeGreaterThan(0);
    expect(applied.carbs).toBeGreaterThan(0);
    expect(applied.fat).toBeGreaterThan(0);
    expect(applied.calories).toBe(
      applied.protein * 4 + applied.carbs * 4 + applied.fat * 9,
    );
  });

  it('calls onClose when Cancel is pressed', () => {
    const { getByText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Cancel'));
    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('does not render content when not visible', () => {
    const { queryByText } = render(
      <MacroRecommendation visible={false} onClose={mockClose} onApply={mockApply} />,
    );
    expect(queryByText("What's your goal?")).toBeNull();
  });

  it('shows cardio options on step 3', () => {
    const { getByText, getByPlaceholderText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    fireEvent.changeText(getByPlaceholderText('170'), '170');
    fireEvent.changeText(getByPlaceholderText('25'), '25');
    fireEvent.changeText(getByPlaceholderText('5'), '5');
    fireEvent.press(getByText('Continue'));

    expect(getByText('Cardio & calories')).toBeTruthy();
    expect(getByText('I lift weights')).toBeTruthy();
    expect(getByText('No Cardio')).toBeTruthy();
    expect(getByText('Light Cardio')).toBeTruthy();
    expect(getByText('Moderate Cardio')).toBeTruthy();
    expect(getByText('High Cardio')).toBeTruthy();
    expect(getByText('Intense Cardio')).toBeTruthy();
  });

  it('shows lifting toggle on by default', () => {
    const { getByText, getByPlaceholderText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    fireEvent.changeText(getByPlaceholderText('170'), '170');
    fireEvent.changeText(getByPlaceholderText('25'), '25');
    fireEvent.changeText(getByPlaceholderText('5'), '5');
    fireEvent.press(getByText('Continue'));

    // Default description for lifters
    expect(getByText('Resistance training 3+ days/week')).toBeTruthy();
  });

  it('produces lower protein for cardio-only users', () => {
    // First run with lifting ON
    const { getByText, getByPlaceholderText, unmount } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    fireEvent.changeText(getByPlaceholderText('170'), '170');
    fireEvent.changeText(getByPlaceholderText('25'), '25');
    fireEvent.changeText(getByPlaceholderText('5'), '5');
    fireEvent.press(getByText('Continue'));
    fireEvent.press(getByText('Moderate Cardio'));
    fireEvent.press(getByText('See Results'));
    fireEvent.press(getByText('Apply Macros'));
    const liftResult = mockApply.mock.calls[0][0];
    unmount();
    mockApply.mockClear();

    // Second run with lifting OFF
    const { getByText: getByText2, getByPlaceholderText: getByPH2 } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText2('Fat Loss'));
    fireEvent.press(getByText2('Continue'));
    fireEvent.changeText(getByPH2('170'), '170');
    fireEvent.changeText(getByPH2('25'), '25');
    fireEvent.changeText(getByPH2('5'), '5');
    fireEvent.press(getByText2('Continue'));
    // Toggle lifting off
    fireEvent.press(getByText2('I lift weights'));
    fireEvent.press(getByText2('Moderate Cardio'));
    fireEvent.press(getByText2('See Results'));
    fireEvent.press(getByText2('Apply Macros'));
    const noLiftResult = mockApply.mock.calls[0][0];

    // Non-lifter should get less protein
    expect(noLiftResult.protein).toBeLessThan(liftResult.protein);
  });

  it('shows maintenance calories suggestion after selecting cardio', () => {
    const { getByText, getByPlaceholderText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );
    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    fireEvent.changeText(getByPlaceholderText('170'), '170');
    fireEvent.changeText(getByPlaceholderText('25'), '25');
    fireEvent.changeText(getByPlaceholderText('5'), '5');
    fireEvent.press(getByText('Continue'));
    fireEvent.press(getByText('Moderate Cardio'));

    expect(getByText('Maintenance Calories')).toBeTruthy();
    expect(getByText('Leave blank to use our estimate')).toBeTruthy();
  });

  it('uses user-provided maintenance calories override', () => {
    const { getByText, getByPlaceholderText } = render(
      <MacroRecommendation visible={true} onClose={mockClose} onApply={mockApply} />,
    );

    fireEvent.press(getByText('Fat Loss'));
    fireEvent.press(getByText('Continue'));
    fireEvent.changeText(getByPlaceholderText('170'), '170');
    fireEvent.changeText(getByPlaceholderText('25'), '25');
    fireEvent.changeText(getByPlaceholderText('5'), '5');
    fireEvent.press(getByText('Continue'));
    fireEvent.press(getByText('No Cardio'));

    // Enter custom maintenance calories
    // The maintenance input has the suggested TDEE as placeholder
    const maintenanceInput = getByPlaceholderText(/\d{3,4}/);
    fireEvent.changeText(maintenanceInput, '2500');

    fireEvent.press(getByText('See Results'));
    fireEvent.press(getByText('Apply Macros'));

    const applied = mockApply.mock.calls[0][0];
    // With 2500 maintenance and 20% deficit = 2000 target
    // Protein: 170 * 1.1 = 187g, Fat: 2000 * 0.25 / 9 = 56g
    // Carbs: (2000 - 187*4 - 56*9) / 4
    expect(applied.calories).toBeLessThan(2500);
    expect(applied.protein).toBeGreaterThan(0);
  });
});
