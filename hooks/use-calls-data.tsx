"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LEADS_CACHE_CLEARED_EVENT } from "@/lib/leads-cache-control";
import type { CallsReport, CallsRow, CallsDateGroup } from "@/lib/calls-report";

// Types live in lib/calls-report (shared with the API route); re-exported so existing imports keep working.
export type { CallsEmployeeRow, CallsDateGroup, CallsRow, CallsReport } from "@/lib/calls-report";

interface UseCallsDataReturn {
  callsData: CallsRow[];
  dateGroups: CallsDateGroup[];
  /** True only while there is nothing to show yet. Re-loads do not set it. */
  loading: boolean;
  /** True while a request is in flight, including re-loads of data already on screen. */
  refreshing: boolean;
  error: string | null;
  /** ISO time the data was read from SQL. */
  fetchedAt: string | null;
  refetch: () => void;
}

type Loaded = { report: CallsReport; fetchedAt: string };

// No cache: nothing is kept between visits. Every page open (and every refetch) reads SQL again.
const AUTO_REFRESH_MS = 30 * 60 * 1000;

// Stable references so memoised filters do not re-run while there is no data.
const EMPTY_ROWS: CallsRow[] = [];
const EMPTY_GROUPS: CallsDateGroup[] = [];

async function requestReport(): Promise<Loaded> {
  const res = await fetch("/api/calls-report", { credentials: "same-origin", cache: "no-store" });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || `Request failed (${res.status})`);
  return { report: json.data as CallsReport, fetchedAt: json.fetchedAt as string };
}

export default function useCallsData(): UseCallsDataReturn {
  const [data, setData] = useState<Loaded | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const reqId = useRef(0);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setRefreshing(true);
    setError(null);
    try {
      const next = await requestReport();
      if (alive.current && id === reqId.current) setData(next);
    } catch (err) {
      console.error("Calls API error:", err);
      if (alive.current && id === reqId.current) setError(err instanceof Error ? err.message : "Failed to fetch calls data");
    } finally {
      if (alive.current && id === reqId.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    // Keep the open page current: re-read SQL every 30 min.
    const timer = setInterval(load, AUTO_REFRESH_MS);
    // The header's "Clear Cache" button: re-read SQL.
    const onCacheCleared = () => { load(); };
    window.addEventListener(LEADS_CACHE_CLEARED_EVENT, onCacheCleared);
    return () => { alive.current = false; clearInterval(timer); window.removeEventListener(LEADS_CACHE_CLEARED_EVENT, onCacheCleared); };
  }, [load]);

  return {
    callsData: data?.report.callsData ?? EMPTY_ROWS,
    dateGroups: data?.report.dateGroups ?? EMPTY_GROUPS,
    loading: !data && refreshing,
    refreshing,
    error,
    fetchedAt: data?.fetchedAt ?? null,
    refetch: () => { load(); },
  };
}
