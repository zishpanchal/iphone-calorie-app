import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { CameraTagReader } from '../../components/CameraTagReader';

// ── Mocks ──────────────────────────────────────────────

let mockPermission = { granted: true };
const mockRequestPermission = jest.fn();

jest.mock('expo-camera', () => {
  const React = require('react');
  return {
    CameraView: React.forwardRef((props: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({
        takePictureAsync: jest.fn().mockResolvedValue({ base64: 'mockBase64Data', uri: 'file://mock.jpg' }),
      }));
      return React.createElement('CameraView', {
        ...props,
        ref,
        testID: 'camera-view',
      }, props.children);
    }),
    useCameraPermissions: () => [mockPermission, mockRequestPermission],
  };
});

jest.mock('@expo/vector-icons', () => ({
  Ionicons: (props: any) => {
    const React = require('react');
    return React.createElement('Ionicons', props);
  },
}));

jest.mock('../../utils/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      bg: '#0A0B0D',
      card: '#16171A',
      cardLight: '#1E2025',
      textPrimary: '#F5F5F7',
      textSecondary: '#8A919E',
      textMuted: '#505664',
      accent: '#0052FF',
      protein: '#05C168',
      carbs: '#FFB237',
      fat: '#A36EFD',
      separator: '#1E2025',
      ringTrack: '#1E2025',
      success: '#05C168',
      danger: '#CF202F',
    },
    shadows: { card: {} },
    isDark: true,
  }),
}));

jest.mock('../../services/foodService', () => ({
  lookupBarcode: jest.fn(),
}));

jest.mock('../../services/aiService', () => ({
  isAIConfigured: jest.fn().mockReturnValue(true),
  analyzeNutritionLabel: jest.fn(),
}));

const { lookupBarcode } = require('../../services/foodService');
const { analyzeNutritionLabel } = require('../../services/aiService');

const mockFood = {
  id: 'off-123',
  name: 'Test Cereal',
  description: '30g per serving',
  nutrition: { calories: 120, protein: 3, carbs: 25, fat: 1 },
  source: 'openfoodfacts' as const,
  brandName: 'TestBrand',
};

// ── Tests ──────────────────────────────────────────────

describe('CameraTagReader', () => {
  const onFoodFound = jest.fn();
  const onToggle = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockPermission = { granted: true };
  });

  it('renders toggle bar when permission is granted', () => {
    const { getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={false} onToggle={onToggle} />
    );
    expect(getByText('Scan barcode or label')).toBeTruthy();
  });

  it('shows "Camera Active" text when expanded', () => {
    const { getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );
    expect(getByText('Camera Active')).toBeTruthy();
  });

  it('calls onToggle when toggle bar is pressed', () => {
    const { getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={false} onToggle={onToggle} />
    );
    fireEvent.press(getByText('Scan barcode or label'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('shows permission button when camera access is not granted', () => {
    mockPermission = { granted: false };
    const { getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );
    expect(getByText('Enable camera to scan labels')).toBeTruthy();
  });

  it('requests permission when permission button is pressed', () => {
    mockPermission = { granted: false };
    const { getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );
    fireEvent.press(getByText('Enable camera to scan labels'));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('renders camera viewfinder when expanded and permission granted', () => {
    const { getByTestId } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );
    expect(getByTestId('camera-view')).toBeTruthy();
  });

  it('shows hint text in expanded camera view', () => {
    const { getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );
    expect(getByText('Point at barcode or nutrition label')).toBeTruthy();
  });

  it('shows "Read Label" button when AI is configured', () => {
    const { getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );
    expect(getByText('Read Label')).toBeTruthy();
  });

  it('calls lookupBarcode when barcode is scanned', async () => {
    lookupBarcode.mockResolvedValueOnce(mockFood);

    const { getByTestId } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );

    const camera = getByTestId('camera-view');
    // Simulate barcode scan
    fireEvent(camera, 'onBarcodeScanned', { data: '1234567890', type: 'ean13' });

    await waitFor(() => {
      expect(lookupBarcode).toHaveBeenCalledWith('1234567890');
    });
  });

  it('calls onFoodFound after successful barcode lookup', async () => {
    lookupBarcode.mockResolvedValueOnce(mockFood);

    const { getByTestId } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );

    const camera = getByTestId('camera-view');
    fireEvent(camera, 'onBarcodeScanned', { data: '1234567890', type: 'ean13' });

    await waitFor(() => {
      expect(onFoodFound).toHaveBeenCalledWith(mockFood);
    }, { timeout: 3000 });
  });

  it('shows "Product not found" when barcode lookup returns null', async () => {
    lookupBarcode.mockResolvedValueOnce(null);

    const { getByTestId, getByText } = render(
      <CameraTagReader onFoodFound={onFoodFound} expanded={true} onToggle={onToggle} />
    );

    const camera = getByTestId('camera-view');
    fireEvent(camera, 'onBarcodeScanned', { data: '0000000000', type: 'ean13' });

    await waitFor(() => {
      expect(getByText('Product not found — try another angle')).toBeTruthy();
    });
    expect(onFoodFound).not.toHaveBeenCalled();
  });
});
