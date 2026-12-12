import { AppSidebar } from "@/components/shell/app-sidebar";
import { MobileNav } from "@/components/shell/mobile-nav";
import { ProjectSync } from "@/components/shell/project-sync";
import { TopBar } from "@/components/shell/top-bar";

export default function ViewsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="dot-grid relative flex h-screen overflow-hidden">
      <ProjectSync />
      {/* Desktop: the menu and the open view's content, full height on the left. */}
      <AppSidebar />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <TopBar />
        {/* Phone: room for the tab bar at the bottom. */}
        <main className="relative flex min-h-0 flex-1 max-md:pb-[calc(5rem+env(safe-area-inset-bottom))]">{children}</main>
      </div>
      <MobileNav />
    </div>
  );
}
