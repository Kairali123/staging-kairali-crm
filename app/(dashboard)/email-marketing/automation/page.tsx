import { redirect } from "next/navigation";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = await searchParams;
  redirect(
    "/email-marketing/scheduler?mode=delivery" +
      (typeof p.id === "string" ? "&id=" + encodeURIComponent(p.id) : ""),
  );
}
