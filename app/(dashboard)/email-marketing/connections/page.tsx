import { Suspense } from "react";
import Workbench from "@/components/email-marketing/workbench";
export default function Page() {
  return (
    <Suspense fallback={<div className="p-8">Loading email workspace…</div>}>
      <Workbench view="connections" />
    </Suspense>
  );
}
