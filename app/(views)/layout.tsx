import { AppSidebar } from "@/components/shell/app-sidebar";
import { MobileNav } from "@/components/shell/mobile-nav";
import { ProjectSync } from "@/components/shell/project-sync";
import { TopBar } from "@/components/shell/top-bar";

export default function ViewsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex h-screen overflow-hidden bg-[var(--layer-0)]">
      <ProjectSync />
      {/* Desktop, layers 1 and 2: the rail of views, the open view's context panel. */}
      <AppSidebar />
      {/* Layer 3: the view, a raised sheet on desktop (full screen on phones). */}
      <div className="dot-grid view-sheet relative flex min-w-0 flex-1 flex-col">
        <TopBar />
        {/* Phone: room for the tab bar at the bottom. */}
        <main className="relative flex min-h-0 flex-1 max-md:pb-[calc(5rem+env(safe-area-inset-bottom))]">{children}</main>
      </div>
      <MobileNav />
    </div>
  );
}
