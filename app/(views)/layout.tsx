import { ProjectSync } from "@/components/shell/project-sync";
import { MobileNav } from "@/components/shell/mobile-nav";
import { TopBar } from "@/components/shell/top-bar";

export default function ViewsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="dot-grid relative flex h-screen flex-col overflow-hidden">
      <ProjectSync />
      <TopBar />
      {/* Phone: room for the tab bar at the bottom. */}
      <main className="relative flex min-h-0 flex-1 max-md:pb-[calc(3.5rem+env(safe-area-inset-bottom))]">{children}</main>
      <MobileNav />
    </div>
  );
}
