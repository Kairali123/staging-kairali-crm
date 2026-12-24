import EmailMarketingNavigation from "@/components/email-marketing/navigation";
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <EmailMarketingNavigation />
      {children}
    </>
  );
}
