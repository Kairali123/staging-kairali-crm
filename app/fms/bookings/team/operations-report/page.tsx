"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useBookings } from "@/hooks/use-fms-bookings";
import { useAuth } from "@/hooks/use-auth";
import { normalizeUserName } from "@/lib/utils";
import KtahvOperationsReportView from "@/components/fms/bookings/ktahv-operations-report-view";
import type { RoomMasterItem } from "@/lib/ktahv-operations-report";

export default function KtahvTeamOperationsReportPage() {
  const { bookings, nameAliases, loading, error, refetch } = useBookings();
  const { user, hasActionPermission } = useAuth();
  const [rooms, setRooms] = useState<RoomMasterItem[]>([]);

  const fetchRooms = useCallback(async () => {
    try {
      const res = await fetch("/api/ktahv-bookings/rooms", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && Array.isArray(json.rooms)) {
        setRooms(json.rooms);
      }
    } catch (err) {
      console.warn("Failed to fetch KTAHV rooms master:", err);
    }
  }, []);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  const aliasLookup = useMemo(() => {
    const map: Record<string, string> = {};
    const src = nameAliases ?? {};
    for (const key in src) {
      const k = normalizeUserName(key).toLowerCase();
      if (k) map[k] = src[key];
    }
    return map;
  }, [nameAliases]);

  const canonicalName = useCallback(
    (name?: string) => {
      const n = normalizeUserName(name);
      if (!n) return "";
      return aliasLookup[n.toLowerCase()] ?? n;
    },
    [aliasLookup]
  );

  // Enforce the exact same viewAll / viewSelf permission scope as /fms/bookings/team
  const visibleBookings = useMemo(() => {
    if (!user) return [];
    if (user.permissions?.includes("all")) return bookings;
    if (hasActionPermission("ktahvPage", "viewAll")) return bookings;
    if (hasActionPermission("ktahvPage", "viewSelf")) {
      const me = canonicalName(user.name);
      if (!me) return [];
      return bookings.filter((b) => canonicalName(b.assignedTo) === me);
    }
    return [];
  }, [bookings, user, hasActionPermission, canonicalName]);

  const handleRefresh = useCallback(() => {
    refetch();
    fetchRooms();
  }, [refetch, fetchRooms]);

  return (
    <KtahvOperationsReportView
      bookings={visibleBookings}
      rooms={rooms}
      loading={loading}
      error={error}
      onRefresh={handleRefresh}
    />
  );
}
