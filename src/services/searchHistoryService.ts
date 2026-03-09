import AsyncStorage from '@react-native-async-storage/async-storage';

const HISTORY_KEY = '@search_history';
const FREQUENT_KEY = '@frequent_foods';
const MAX_QUERIES = 30;
const MAX_FREQUENT = 50;

// ── In-memory caches (populated once via preloadHistory, then kept in sync) ──
let _historyCache: string[] | null = null;
let _frequentCache: Record<string, number> | null = null;

// ── Levenshtein distance (for typo-tolerant matching on short queries) ────────
const levenshtein = (a: string, b: string): number => {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (__, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
};

const normalize = (s: string) => s.toLowerCase().trim();

/** Returns true if `candidate` matches `q` with start/includes/fuzzy logic. */
const matchesQuery = (q: string, candidate: string): boolean => {
  const nq = normalize(q);
  const nc = normalize(candidate);
  if (nc.startsWith(nq)) return true;
  if (nc.includes(nq)) return true;
  // Levenshtein for short queries (3-8 chars) — catches single typos
  if (nq.length >= 3 && nq.length <= 8) {
    const words = nc.split(' ');
    return words.some((w) => levenshtein(nq, w.slice(0, nq.length)) <= 1);
  }
  return false;
};

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Call once on SearchScreen mount to fill in-memory caches from AsyncStorage.
 * Subsequent synchronous getters rely on these caches being populated.
 */
export const preloadHistory = async (): Promise<void> => {
  try {
    const [historyRaw, frequentRaw] = await Promise.all([
      AsyncStorage.getItem(HISTORY_KEY),
      AsyncStorage.getItem(FREQUENT_KEY),
    ]);
    _historyCache = historyRaw ? (JSON.parse(historyRaw) as string[]) : [];
    _frequentCache = frequentRaw ? (JSON.parse(frequentRaw) as Record<string, number>) : {};
  } catch {
    _historyCache = [];
    _frequentCache = {};
  }
};

/**
 * Save a search query to history (dedup + newest-first, max 30).
 * Fire-and-forget — do NOT await in UI handlers.
 */
export const saveSearchQuery = async (query: string): Promise<void> => {
  const q = normalize(query);
  if (!q || q.length < 2) return;
  try {
    const current = _historyCache ?? [];
    const filtered = current.filter((s) => normalize(s) !== q);
    const updated = [query.trim(), ...filtered].slice(0, MAX_QUERIES);
    _historyCache = updated;
    await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch { /* silent */ }
};

/**
 * Increment the log-frequency count for a food name.
 * Fire-and-forget — do NOT await in UI handlers.
 */
export const saveLoggedFood = async (foodName: string): Promise<void> => {
  const key = normalize(foodName);
  if (!key) return;
  try {
    const current = _frequentCache ?? {};
    const updated = { ...current, [key]: (current[key] ?? 0) + 1 };
    // Trim to MAX_FREQUENT by dropping lowest-count entries
    const entries = Object.entries(updated).sort((a, b) => b[1] - a[1]).slice(0, MAX_FREQUENT);
    _frequentCache = Object.fromEntries(entries);
    await AsyncStorage.setItem(FREQUENT_KEY, JSON.stringify(_frequentCache));
  } catch { /* silent */ }
};

/**
 * Synchronously return up to 3 history queries that match the current input.
 * Requires preloadHistory() to have been called first; returns [] before that.
 */
export const getMatchingHistory = (query: string): string[] => {
  if (!_historyCache || query.trim().length < 2) return [];
  const results: string[] = [];
  for (const item of _historyCache) {
    if (results.length >= 3) break;
    if (matchesQuery(query, item)) results.push(item);
  }
  return results;
};

/**
 * Synchronously return up to 2 frequently-logged food names that match the input,
 * sorted by frequency descending.
 * Requires preloadHistory() to have been called first; returns [] before that.
 */
export const getMatchingFrequentFoods = (query: string): string[] => {
  if (!_frequentCache || query.trim().length < 2) return [];
  return Object.entries(_frequentCache)
    .filter(([name]) => matchesQuery(query, name))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name]) => name);
};

/**
 * Synchronously return the full set of frequently-logged food names (lowercased).
 * Used to promote frequent foods to the top of USDA results.
 */
export const getFrequentFoodNames = (): Set<string> => {
  if (!_frequentCache) return new Set();
  return new Set(Object.keys(_frequentCache));
};
