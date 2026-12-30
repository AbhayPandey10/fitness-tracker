import { TabBar } from "@/components/tab-bar";
import { requireUser } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <>
      <main className="mx-auto max-w-lg px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)] lg:max-w-3xl lg:pb-12">{children}</main>
      <TabBar />
    </>
  );
}
