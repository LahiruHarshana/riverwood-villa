import { useState, useEffect, useCallback } from "react";
import { getRooms, Room } from "@/lib/firestore/rooms";

export function useRooms() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchRooms = useCallback(async () => {
    try {
      setLoading(true);
      const data = await getRooms();
      setRooms(data);
      setError(null);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err as Error);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    (async () => {
      try {
        setLoading(true);
        const response = await fetch("/api/admin/rooms", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Request failed: ${response.status}`);
        const data = (await response.json()) as { rooms: Array<Omit<Room, "createdAt"> & { createdAt: string }> };
        if (!active) return;
        setRooms(
          data.rooms.map((room) => ({
            ...room,
            createdAt: new Date(room.createdAt),
          }))
        );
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
  }, []);

  return { rooms, loading, error, refetch: fetchRooms };
}
