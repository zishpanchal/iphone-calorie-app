import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { SparkButton } from '../../components/SparkButton';

// Mock dependencies
jest.mock('react-native-svg', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: (props: any) => React.createElement('Svg', props),
    Svg: (props: any) => React.createElement('Svg', props),
    Circle: (props: any) => React.createElement('Circle', props),
    Path: (props: any) => React.createElement('Path', props),
    Defs: (props: any) => React.createElement('Defs', props),
    RadialGradient: (props: any) => React.createElement('RadialGradient', props),
    Stop: (props: any) => React.createElement('Stop', props),
    LinearGradient: (props: any) => React.createElement('LinearGradient', props),
    Rect: (props: any) => React.createElement('Rect', props),
  };
});

jest.mock('expo-blur', () => ({
  BlurView: ({ children, ...props }: any) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(View, props, children);
  },
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: (props: any) => {
    const React = require('react');
    return React.createElement('Ionicons', props);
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

describe('SparkButton', () => {
  it('renders without crashing', () => {
    const { toJSON } = render(<SparkButton onPress={jest.fn()} />);
    expect(toJSON()).toBeTruthy();
  });

  it('displays "Tell AI what you ate" text', () => {
    const { getByText } = render(<SparkButton onPress={jest.fn()} />);
    expect(getByText('Tell AI what you ate')).toBeTruthy();
  });

  it('calls onPress when pressed', () => {
    const mockOnPress = jest.fn();
    const { getByText } = render(<SparkButton onPress={mockOnPress} />);
    fireEvent.press(getByText('Tell AI what you ate'));
    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('does not call onPress without interaction', () => {
    const mockOnPress = jest.fn();
    render(<SparkButton onPress={mockOnPress} />);
    expect(mockOnPress).not.toHaveBeenCalled();
  });
});
