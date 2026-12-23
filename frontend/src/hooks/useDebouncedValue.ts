import { useEffect, useState } from "react";

/**
 * The value once it has stopped changing for `delayMs`. Use this, not useDeferredValue, for
 * query variables: Apollo's useQuery changes its query while rendering, so an interrupted
 * background render makes it switch back and forth between the old and new search and send a
 * request each time.
 */
export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return settled;
}
