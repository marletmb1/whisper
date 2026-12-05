import { BottomTabs, MobileHeader, Sidebar } from "@/components/layout/nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader />
        <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 pt-5 pb-28 sm:px-6 md:pt-6 md:pb-10 lg:px-10">
          {children}
        </main>
      </div>
      <BottomTabs />
    </div>
  );
}
