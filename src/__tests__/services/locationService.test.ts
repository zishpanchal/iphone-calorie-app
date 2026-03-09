// Mock expo-location before importing
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  reverseGeocodeAsync: jest.fn(),
  Accuracy: { Low: 1 },
}));

import * as Location from 'expo-location';
import {
  getUserLocation,
  clearLocationCache,
  setManualLocation,
  type UserLocation,
} from '../../services/locationService';

const mockLocation = Location as jest.Mocked<typeof Location>;

beforeEach(() => {
  clearLocationCache();
  jest.clearAllMocks();
});

// ── getUserLocation ──────────────────────────────────────────

describe('getUserLocation', () => {
  it('returns UNKNOWN when permission is denied', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'denied',
    });

    const result = await getUserLocation();
    expect(result.region).toBe('UNKNOWN');
    expect(result.country).toBe('UNKNOWN');
  });

  it('resolves US Northeast for New York', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 40.7128, longitude: -74.006 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'US', region: 'NY', city: 'New York' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('US_NORTHEAST');
    expect(result.country).toBe('US');
    expect(result.state).toBe('NY');
  });

  it('resolves US West for California', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 34.0522, longitude: -118.2437 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'US', region: 'CA', city: 'Los Angeles' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('US_WEST');
    expect(result.country).toBe('US');
  });

  it('resolves US Southwest for Texas', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 30.2672, longitude: -97.7431 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'US', region: 'TX', city: 'Austin' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('US_SOUTHWEST');
  });

  it('resolves CANADA for Canadian location', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 43.6532, longitude: -79.3832 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'CA', region: 'Ontario', city: 'Toronto' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('CANADA');
    expect(result.country).toBe('CA');
  });

  it('resolves UK for British location', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 51.5074, longitude: -0.1278 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'GB', region: 'London', city: 'London' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('UK');
  });

  it('resolves INDIA_SOUTH for Karnataka', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 12.9716, longitude: 77.5946 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'IN', region: 'Karnataka', city: 'Bangalore' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('INDIA_SOUTH');
  });

  it('resolves INDIA_NORTH for Delhi', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 28.6139, longitude: 77.209 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'IN', region: 'Delhi', city: 'New Delhi' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('INDIA_NORTH');
  });

  it('caches the result and does not re-request', async () => {
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 40.7128, longitude: -74.006 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'US', region: 'NY', city: 'New York' },
    ]);

    await getUserLocation();
    await getUserLocation(); // second call should use cache

    expect(mockLocation.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('returns cached value on error after successful detection', async () => {
    // First call: success
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValueOnce({
      coords: { latitude: 40.7128, longitude: -74.006 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValueOnce([
      { isoCountryCode: 'US', region: 'NY', city: 'New York' },
    ]);

    const first = await getUserLocation();
    expect(first.region).toBe('US_NORTHEAST');

    // Clear cache to force re-fetch, but simulate error
    clearLocationCache();
    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockRejectedValueOnce(
      new Error('Location failed'),
    );

    const second = await getUserLocation();
    expect(second.region).toBe('UNKNOWN');
  });
});

// ── setManualLocation ────────────────────────────────────────

describe('setManualLocation', () => {
  it('overrides detected location', async () => {
    const manual: UserLocation = {
      region: 'JAPAN',
      country: 'JP',
      state: 'Tokyo',
      city: 'Tokyo',
    };

    setManualLocation(manual);
    const result = await getUserLocation();

    expect(result.region).toBe('JAPAN');
    expect(result.country).toBe('JP');
    // Should not have called location APIs
    expect(mockLocation.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });
});

// ── clearLocationCache ───────────────────────────────────────

describe('clearLocationCache', () => {
  it('forces re-detection on next call', async () => {
    setManualLocation({ region: 'UK', country: 'GB' });
    clearLocationCache();

    (mockLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValue({
      status: 'granted',
    });
    (mockLocation.getCurrentPositionAsync as jest.Mock).mockResolvedValue({
      coords: { latitude: 35.6762, longitude: 139.6503 },
    });
    (mockLocation.reverseGeocodeAsync as jest.Mock).mockResolvedValue([
      { isoCountryCode: 'JP', region: 'Tokyo', city: 'Tokyo' },
    ]);

    const result = await getUserLocation();
    expect(result.region).toBe('JAPAN');
    expect(mockLocation.requestForegroundPermissionsAsync).toHaveBeenCalled();
  });
});
