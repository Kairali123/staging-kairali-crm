import type { HistoryRow } from "./model";
// Fictional, explicitly labelled preview data. Never counted as actual delivery.
export function demoReports(): HistoryRow[] {
  return Array.from({ length: 12 }, (_, i) => {
    const month = String(7 + Math.floor(i / 2)).padStart(2, "0"),
      recipients = 18000 + i * 1100,
      failed = 220 + i * 7,
      pending = 0,
      delivered = recipients - failed;
    return {
      id: "demo-" + i,
      date: `2026-${month}-${i % 2 ? "20" : "05"}`,
      name: `${["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Math.floor(i / 2)]} · ${i % 2 ? "Seasonal Guide" : "Wellness Journal"}`,
      subject:
        i % 2
          ? "Seasonal care, thoughtfully selected"
          : "Your monthly wellness reading",
      templateUrl: "",
      audience: "Illustrative consented audience",
      sent: recipients,
      recipients,
      pending,
      delivered,
      failed,
      opens: Math.round(delivered * (0.26 + i * 0.007)),
      clicks: Math.round(delivered * (0.036 + i * 0.001)),
      unsubscribed: Math.round(recipients * 0.001),
      complaints: 0,
      sourceRow: i + 1,
      source: "DEMO — fictional figures, no email sent",
    };
  });
}
