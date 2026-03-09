import * as Location from 'expo-location';

// ─── Types ───────────────────────────────────────────────────────────────────

export type Region =
  | 'US_NORTHEAST' | 'US_SOUTHEAST' | 'US_MIDWEST' | 'US_WEST' | 'US_SOUTHWEST'
  | 'CANADA' | 'UK' | 'INDIA_NORTH' | 'INDIA_SOUTH' | 'INDIA_WEST' | 'INDIA_EAST'
  | 'AUSTRALIA' | 'GERMANY' | 'FRANCE' | 'JAPAN' | 'SOUTH_KOREA'
  | 'MEXICO' | 'BRAZIL' | 'MIDDLE_EAST' | 'SOUTHEAST_ASIA' | 'CHINA'
  | 'PAKISTAN' | 'BANGLADESH' | 'UNKNOWN';

export interface UserLocation {
  region: Region;
  country: string;       // ISO 3166-1 alpha-2 (e.g. "US", "IN", "GB")
  state?: string;        // State / province / region name
  city?: string;
}

// ─── Cached location ────────────────────────────────────────────────────────

let cachedLocation: UserLocation | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

// ─── US State → Region mapping ───────────────────────────────────────────────

const US_STATE_REGIONS: Record<string, Region> = {
  // Northeast
  CT: 'US_NORTHEAST', DE: 'US_NORTHEAST', ME: 'US_NORTHEAST', MD: 'US_NORTHEAST',
  MA: 'US_NORTHEAST', NH: 'US_NORTHEAST', NJ: 'US_NORTHEAST', NY: 'US_NORTHEAST',
  PA: 'US_NORTHEAST', RI: 'US_NORTHEAST', VT: 'US_NORTHEAST', DC: 'US_NORTHEAST',
  // Southeast
  AL: 'US_SOUTHEAST', AR: 'US_SOUTHEAST', FL: 'US_SOUTHEAST', GA: 'US_SOUTHEAST',
  KY: 'US_SOUTHEAST', LA: 'US_SOUTHEAST', MS: 'US_SOUTHEAST', NC: 'US_SOUTHEAST',
  SC: 'US_SOUTHEAST', TN: 'US_SOUTHEAST', VA: 'US_SOUTHEAST', WV: 'US_SOUTHEAST',
  // Midwest
  IL: 'US_MIDWEST', IN: 'US_MIDWEST', IA: 'US_MIDWEST', KS: 'US_MIDWEST',
  MI: 'US_MIDWEST', MN: 'US_MIDWEST', MO: 'US_MIDWEST', NE: 'US_MIDWEST',
  ND: 'US_MIDWEST', OH: 'US_MIDWEST', SD: 'US_MIDWEST', WI: 'US_MIDWEST',
  // Southwest
  AZ: 'US_SOUTHWEST', NM: 'US_SOUTHWEST', OK: 'US_SOUTHWEST', TX: 'US_SOUTHWEST',
  // West
  AK: 'US_WEST', CA: 'US_WEST', CO: 'US_WEST', HI: 'US_WEST',
  ID: 'US_WEST', MT: 'US_WEST', NV: 'US_WEST', OR: 'US_WEST',
  UT: 'US_WEST', WA: 'US_WEST', WY: 'US_WEST',
};

// ─── Indian state → region mapping ──────────────────────────────────────────

const INDIA_STATE_REGIONS: Record<string, Region> = {
  // North
  'delhi': 'INDIA_NORTH', 'haryana': 'INDIA_NORTH', 'punjab': 'INDIA_NORTH',
  'uttar pradesh': 'INDIA_NORTH', 'uttarakhand': 'INDIA_NORTH',
  'himachal pradesh': 'INDIA_NORTH', 'jammu and kashmir': 'INDIA_NORTH',
  'rajasthan': 'INDIA_NORTH', 'chandigarh': 'INDIA_NORTH',
  'madhya pradesh': 'INDIA_NORTH', 'chhattisgarh': 'INDIA_NORTH',
  // South
  'tamil nadu': 'INDIA_SOUTH', 'karnataka': 'INDIA_SOUTH',
  'kerala': 'INDIA_SOUTH', 'andhra pradesh': 'INDIA_SOUTH',
  'telangana': 'INDIA_SOUTH', 'puducherry': 'INDIA_SOUTH',
  // West
  'maharashtra': 'INDIA_WEST', 'gujarat': 'INDIA_WEST', 'goa': 'INDIA_WEST',
  // East
  'west bengal': 'INDIA_EAST', 'odisha': 'INDIA_EAST', 'bihar': 'INDIA_EAST',
  'jharkhand': 'INDIA_EAST', 'assam': 'INDIA_EAST', 'sikkim': 'INDIA_EAST',
  'meghalaya': 'INDIA_EAST', 'tripura': 'INDIA_EAST', 'nagaland': 'INDIA_EAST',
  'manipur': 'INDIA_EAST', 'mizoram': 'INDIA_EAST', 'arunachal pradesh': 'INDIA_EAST',
};

// ─── Country → Region mapping ────────────────────────────────────────────────

const COUNTRY_REGIONS: Record<string, Region> = {
  CA: 'CANADA',
  GB: 'UK', IE: 'UK',             // Ireland grouped with UK for brand relevance
  AU: 'AUSTRALIA', NZ: 'AUSTRALIA',
  DE: 'GERMANY', AT: 'GERMANY', CH: 'GERMANY', // German-speaking
  FR: 'FRANCE', BE: 'FRANCE',
  JP: 'JAPAN',
  KR: 'SOUTH_KOREA',
  MX: 'MEXICO',
  BR: 'BRAZIL',
  AE: 'MIDDLE_EAST', SA: 'MIDDLE_EAST', QA: 'MIDDLE_EAST',
  KW: 'MIDDLE_EAST', BH: 'MIDDLE_EAST', OM: 'MIDDLE_EAST',
  TH: 'SOUTHEAST_ASIA', VN: 'SOUTHEAST_ASIA', PH: 'SOUTHEAST_ASIA',
  MY: 'SOUTHEAST_ASIA', SG: 'SOUTHEAST_ASIA', ID: 'SOUTHEAST_ASIA',
  CN: 'CHINA', HK: 'CHINA', TW: 'CHINA',
  PK: 'PAKISTAN',
  BD: 'BANGLADESH',
};

// ─── Region Resolution ───────────────────────────────────────────────────────

const resolveRegion = (country: string, state?: string): Region => {
  const cc = country.toUpperCase();

  if (cc === 'US' && state) {
    // Try abbreviation first, then full name lookup
    const abbr = state.toUpperCase().trim();
    if (US_STATE_REGIONS[abbr]) return US_STATE_REGIONS[abbr];
    // Check if state is a full name
    for (const [k, v] of Object.entries(US_STATE_REGIONS)) {
      if (state.toLowerCase().includes(k.toLowerCase())) return v;
    }
    return 'US_NORTHEAST'; // default US fallback
  }

  if (cc === 'IN' && state) {
    const s = state.toLowerCase().trim();
    for (const [k, v] of Object.entries(INDIA_STATE_REGIONS)) {
      if (s.includes(k)) return v;
    }
    return 'INDIA_NORTH'; // default India fallback
  }

  return COUNTRY_REGIONS[cc] ?? 'UNKNOWN';
};

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Get the user's current location (region-level).
 * Uses expo-location with reverse geocoding.
 * Results are cached for 30 minutes.
 *
 * Falls back gracefully:
 *  1. Cached result if fresh
 *  2. Device location + reverse geocode
 *  3. UNKNOWN region (global defaults)
 */
export const getUserLocation = async (): Promise<UserLocation> => {
  // Return cached if fresh
  if (cachedLocation && Date.now() - cacheTimestamp < CACHE_TTL) {
    return cachedLocation;
  }

  try {
    // Request permission
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      console.log('[Location] Permission denied — using global defaults');
      return { region: 'UNKNOWN', country: 'UNKNOWN' };
    }

    // Get coordinates (low accuracy is fine — we only need country/state)
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Low,
    });

    // Reverse geocode to get country/state
    const [geo] = await Location.reverseGeocodeAsync({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    });

    if (!geo?.isoCountryCode) {
      return { region: 'UNKNOWN', country: 'UNKNOWN' };
    }

    const country = geo.isoCountryCode;
    const state = geo.region ?? undefined;
    const city = geo.city ?? undefined;
    const region = resolveRegion(country, state);

    cachedLocation = { region, country, state, city };
    cacheTimestamp = Date.now();

    console.log(`[Location] Detected: ${region} (${country}${state ? `, ${state}` : ''}${city ? `, ${city}` : ''})`);

    return cachedLocation;
  } catch (error) {
    console.warn('[Location] Detection failed:', error);
    return cachedLocation ?? { region: 'UNKNOWN', country: 'UNKNOWN' };
  }
};

/**
 * Clear cached location — call when user changes settings or for testing.
 */
export const clearLocationCache = () => {
  cachedLocation = null;
  cacheTimestamp = 0;
};

/**
 * Set location manually — useful for testing or user preference override.
 */
export const setManualLocation = (location: UserLocation) => {
  cachedLocation = location;
  cacheTimestamp = Date.now();
};
