"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, Bell, Blocks, Box, CircleHelp, Layers3, Library, ClipboardList, Globe2, House, Inbox, LogOut, Megaphone, Menu, Newspaper, Package, Percent, Crown, Grid3x3, HandCoins, Settings, SlidersHorizontal, Sparkles, Tags, type LucideIcon, Users, X, Images } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getDemoAdminSession, signOutDemoAdmin } from "@/lib/admin-demo-auth";
import { ADMIN_NAV } from "@/lib/admin-nav";
import type { AdminModuleId } from "@/lib/admin-demo-data";

const NAV_ICONS: Record<AdminModuleId, LucideIcon> = {
  dashboard: House,
  orders: ClipboardList,
  products: Package,
  "product-types": Layers3,
  "product-config": Blocks,
  photos: Images,
  posts: Newspaper,
  ads: Megaphone,
  pricing: Tags,
  "price-table": Grid3x3,
  attributes: SlidersHorizontal,
  "attribute-library": Library,
  settlements: HandCoins,
  loyalty: Crown,
  customers: Users,
  inventory: Box,
  promotions: Percent,
  reports: BarChart3,
  messages: Inbox,
  settings: Settings,
};

const NAV: { id: AdminModuleId; label: string; href: string; icon: LucideIcon }[] = ADMIN_NAV.map((entry) => ({
  ...entry,
  icon: NAV_ICONS[entry.id],
}));

export function AdminAvatar({ initials, small = false }: { initials: string; small?: boolean }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#dff5cb] to-[#bfdbff] font-bold text-[#395068] ${small ? "h-7 w-7 text-[8px]" : "h-9 w-9 text-[10px]"}`}>
      {initials}
    </span>
  );
}

export function adminInitials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "AD";
}

export default function AdminShell({
  active,
  title,
  description,
  badge = "ADMIN WORKSPACE",
  actions,
  search,
  children,
}: {
  active: AdminModuleId;
  title: string | ((admin: { name: string }) => string);
  description: string;
  badge?: string;
  actions?: ReactNode;
  search?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const [admin, setAdmin] = useState<{ name: string } | null>(null);
  const [authReady, setAuthReady] = useState(false);
  // The navigation starts hidden behind the menu button on every width, the way a video site's guide does.
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const navButtonRef = useRef<HTMLButtonElement | null>(null);

  // Closed, the sidebar is off-screen (phone) or collapsed to zero width (desktop) but still in the
  // document, so it has to be inert or Tab walks links nobody can see; open, it takes focus and Escape
  // gives it back to the menu button.
  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
    navButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    sidebarRef.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeSidebar();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [sidebarOpen, closeSidebar]);

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const user = data.session?.user;
      if (user) {
        setAdmin({ name: user.user_metadata?.name || user.email || "Admin" });
        setAuthReady(true);
        return;
      }
      // The dashboard is also a preview workspace: the browser-local admin account signs in without
      // Supabase, which is the only way in when the project has no confirmed user yet.
      const demo = getDemoAdminSession();
      if (demo) {
        setAdmin({ name: demo.name });
        setAuthReady(true);
        return;
      }
      // A printed sheet's QR links to `/admin?order=…`; keep that URL so the order opens after sign-in.
      const next = `${window.location.pathname}${window.location.search}`;
      router.replace(next === "/admin" ? "/admin/login" : `/admin/login?next=${encodeURIComponent(next)}`);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      // Supabase reports "no session" on every load; a demo admin must not be bounced by that.
      if (!session?.user && !getDemoAdminSession()) router.replace("/admin/login");
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [router]);

  async function handleSignOut() {
    signOutDemoAdmin();
    await supabase.auth.signOut();
    router.replace("/admin/login");
  }

  if (!authReady || !admin) {
    return <div className="flex min-h-screen items-center justify-center bg-[#f4f6f9] text-[12px] font-medium text-[#66717e]">Checking admin session…</div>;
  }

  const initials = adminInitials(admin.name);
  const heading = typeof title === "string" ? title : title(admin);

  return (
    <div data-admin-dashboard data-admin-module={active} className="admin-dashboard -mb-16 min-h-screen bg-[#f4f6f9] text-[#171c25] md:mb-0">
      {/* The top bar spans the full width and never moves: the sidebar slides underneath it, the way a
          video site's guide does, so the menu button, the brand and the search stay put. */}
      <header className="sticky top-0 z-50 flex h-[64px] items-center gap-2 border-b border-[#e8ebef] bg-white/95 px-3 backdrop-blur sm:gap-3 sm:px-5 lg:px-7">
        <button ref={navButtonRef} type="button" aria-label={sidebarOpen ? "Close navigation" : "Open navigation"} aria-expanded={sidebarOpen} aria-controls="admin-sidebar" data-admin-nav-toggle onClick={() => setSidebarOpen((value) => !value)} className="rounded-xl p-2 text-[#566070] hover:bg-[#f2f4f6]"><Menu size={19} /></button>
        <Link href="/admin" className="flex shrink-0 flex-col leading-none" aria-label="MH Fashion admin dashboard">
          <span className="whitespace-nowrap text-[16px] font-black tracking-tight sm:text-[18px]"><span className="text-[#4cae22]">MH</span> FASHION<span className="text-[#4cae22]">.</span></span>
          <span className="mt-1 hidden whitespace-nowrap text-[9px] font-medium tracking-[0.12em] text-[#8e979e] sm:block">LIVE ADMIN</span>
        </Link>
        <div className="ml-1 min-w-0 flex-1 sm:ml-3">
          {search ?? <div className="hidden truncate text-[11px] font-semibold text-[#7b8492] sm:block">{heading}</div>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button type="button" aria-label="Preview notifications" className="relative rounded-full p-2 text-[#505a68] hover:bg-[#f3f5f7]"><Bell size={18} /><span className="absolute right-1 top-1 h-2 w-2 rounded-full border-2 border-white bg-[#f04452]" /></button>
          <button type="button" aria-label="Help" className="hidden rounded-full p-2 text-[#505a68] hover:bg-[#f3f5f7] sm:block"><CircleHelp size={17} /></button>
          <button type="button" aria-label="Language settings" className="hidden rounded-full p-2 text-[#505a68] hover:bg-[#f3f5f7] md:block"><Globe2 size={17} /></button>
          <div className="hidden h-7 border-l border-[#e8ebef] sm:block" />
          <div className="flex items-center gap-2"><AdminAvatar initials={initials} small /><span className="hidden max-w-[110px] truncate text-[11px] font-bold text-[#27303b] sm:block">{admin.name}</span><button type="button" onClick={handleSignOut} aria-label="Sign out of demo account" className="rounded-lg p-1 text-[#87909c] hover:bg-[#f3f5f7]"><LogOut size={14} /></button></div>
        </div>
      </header>

      {sidebarOpen && <button type="button" aria-label="Close navigation" tabIndex={-1} onClick={closeSidebar} className="fixed bottom-[32px] left-0 right-0 top-[64px] z-[60] bg-[#111820]/50 md:hidden" />}

      <div className="min-h-[calc(100vh-64px)]">
        <aside
          ref={sidebarRef}
          id="admin-sidebar"
          tabIndex={-1}
          inert={!sidebarOpen}
          className={`fixed bottom-[32px] left-0 top-[64px] flex shrink-0 flex-col overflow-hidden border-r border-[#e8ebef] bg-white text-[#27303b] outline-none transition-all duration-200 z-[70] shadow-xl md:z-40 md:shadow-none ${sidebarOpen ? "w-[224px] translate-x-0" : "w-0 -translate-x-full md:translate-x-0"}`}>
          {/* Fixed-width content so the collapse animates the panel instead of reflowing every row. */}
          <div className="flex h-full w-[224px] flex-col">
            <div className="flex justify-end px-2 pt-2 md:hidden">
              <button type="button" aria-label="Close navigation" onClick={closeSidebar} className="rounded-lg p-1.5 text-[#566070] hover:bg-[#f2f4f6]"><X size={18} /></button>
            </div>

            <nav aria-label="Admin navigation" className="admin-scroll min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {NAV.map(({ id, label, href, icon: Icon }) => (
                id === active ? (
                  <Link key={id} href={href} aria-current="page" data-admin-nav={id} onClick={() => setSidebarOpen(false)} className="flex h-10 items-center gap-3 rounded-xl border-l-[3px] border-[#4cae22] bg-[#eef7e3] px-3 text-[12px] font-semibold text-[#3f7d12]">
                    <Icon size={17} />{label}
                  </Link>
                ) : (
                  <Link key={id} href={href} data-admin-nav={id} onClick={() => setSidebarOpen(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-[12px] font-medium text-[#5b6672] transition-colors hover:bg-[#f2f4f6] hover:text-[#171c25]">
                    <Icon size={17} />{label}
                  </Link>
                )
              ))}
            </nav>

          </div>
        </aside>

        {/* The panel is out of flow, so the page keeps its own width and the content slides over instead. */}
        <div className={`min-w-0 transition-[margin] duration-200 ${sidebarOpen ? "md:ml-[224px]" : "md:ml-0"}`}>
          <main className="mx-auto w-full max-w-[1700px] px-3 pb-14 pt-4 sm:px-5 sm:pt-6 lg:px-7">
            <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-[#f2dfab] bg-[#fff9e9] px-2.5 py-1 text-[9px] font-bold tracking-wide text-[#927018]"><Sparkles size={12} /> {badge}</div>
                <h1 className="text-[23px] font-extrabold tracking-tight text-[#171c25] sm:text-[28px]">{heading}</h1>
                <p className="mt-1 text-[11px] text-[#808a97] sm:text-[12px]">{description}</p>
              </div>
              {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
            </div>

            {children}

          </main>
        </div>
      </div>

      {/* One thin bar pinned to the bottom of the viewport: the sidebar stops at its top edge, so nothing
          scrolls past it and the copyright stays put while the page moves. */}
      <footer data-admin-footer className="fixed inset-x-0 bottom-0 z-30 flex h-[32px] items-center justify-between gap-3 border-t border-[#e5e9ee] bg-white px-3 text-[9px] text-[#929ba7] sm:px-5 lg:px-7">
        <p className="min-w-0 truncate"><strong className="text-[#4cae22]">MH FASHION.</strong> <span className="ml-1 hidden sm:inline">Admin workspace</span></p>
        <p className="shrink-0">© {new Date().getFullYear()} MH Fashion. All rights reserved.</p>
      </footer>
    </div>
  );
}
