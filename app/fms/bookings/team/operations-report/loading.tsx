import { Loader2 } from "lucide-react";

export default function OperationsReportLoading() {
  return (
    <div className="min-h-screen bg-[#f5f6fa] flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-8 py-7 shadow-sm border border-slate-200/80">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
        <p className="text-sm font-semibold text-slate-800">Loading KTAHV Operations Report…</p>
        <p className="text-xs text-slate-500">Syncing live bookings, room inventory &amp; collections</p>
      </div>
    </div>
  );
}
