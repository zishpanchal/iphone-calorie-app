import { useEffect, useState } from 'react';

/**
 * Debounce a value by the given delay (ms).
 * Useful for delaying API calls until the user stops typing.
 */
export function useDebounce<T>(value: T, delay: number = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
