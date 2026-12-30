import { useState, useEffect, useCallback, useMemo } from "react";
import { getBookings, Booking, BookingQueryFilters } from "@/lib/firestore/bookings";

function parseFilterKey(filterKey: string): BookingQueryFilters | undefined {
  if (!filterKey || filterKey === "{}") return undefined;
  return JSON.parse(filterKey) as BookingQueryFilters;
}

export function useBookings(filters?: BookingQueryFilters) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const filterKey = useMemo(() => JSON.stringify(filters ?? {}), [filters]);

  const fetchBookings = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getBookings(parseFilterKey(filterKey));
      setBookings(data);
      setError(null);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err as Error);
      }
    } finally {
      setLoading(false);
    }
  }, [filterKey]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const requestFilters = parseFilterKey(filterKey);

    (async () => {
      try {
        setLoading(true);
        const data = await getBookings(requestFilters, { signal: controller.signal });
        if (!active) return;
        setBookings(data);
        setError(null);
      } catch (err) {
        if (!active || (err as Error).name === "AbortError") return;
        setError(err as Error);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [filterKey]);

  return { bookings, loading, error, refetch: fetchBookings };
}