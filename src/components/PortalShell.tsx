'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BrandCrest } from './BrandCrest';
import { MaintenanceModeBanner } from './MaintenanceModeBanner';
import { LiveUpdateManager } from './LiveUpdateManager';
import { LogOut, Menu, X, Home, ShieldAlert, ArrowLeftRight } from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
}

export function PortalShell({
  portalLabel,
  userName,
  userSubtitle,
  navItems,
  activeTab,
  onTabChange,
  children,
}: {
  portalLabel: string;
  userName: string;
  userSubtitle?: string;
  navItems: NavItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [impersonation, setImpersonation] = useState<{
    active: boolean;
    targetEmail?: string;
    impersonatorEmail?: string | null;
  }>({ active: false });
  const [exitingImp, setExitingImp] = useState(false);
  const [viewerRole, setViewerRole] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (!d?.authenticated) return;
        setViewerRole(d.user?.role || null);
        if (d.impersonated) {
          setImpersonation({
            active: true,
            targetEmail: d.user?.email,
            impersonatorEmail: d.impersonatorEmail,
          });
        } else if (d.user?.mustChangePassword) {
          router.push('/change-password');
        }
      })
      .catch(() => {});
  }, [router]);

  async function exitImpersonation() {
    setExitingImp(true);
    try {
      const res = await fetch('/api/admin/impersonate/exit', { method: 'POST' });
      const data = await res.json();
      router.push(data.redirectTo || '/admin');
      router.refresh();
    } finally {
      setExitingImp(false);
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  }

  return (
    <div className="min-h-screen flex bg-ivory-100">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-imperial-950 text-ivory-100 flex flex-col border-r border-imperial-800 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 py-4 border-b border-imperial-800">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <BrandCrest className="h-10 w-10 shrink-0" />
            <div className="truncate">
              <div className="font-serif text-sm font-bold tracking-wider text-ivory-50 truncate">IMPERIAL EXPRESS</div>
              <div className="text-[10px] uppercase tracking-[0.18em] text-gold-400 font-semibold">{portalLabel}</div>
            </div>
          </Link>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-ivory-300">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onTabChange(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition text-left ${
                  active
                    ? 'bg-gradient-to-r from-gold-500 to-gold-400 text-imperial-950 shadow-sm'
                    : 'text-imperial-200 hover:bg-imperial-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-imperial-950' : 'text-gold-400'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && Number(item.badge) > 0 && (
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? 'bg-imperial-950 text-gold-300' : 'bg-gold-500/20 text-gold-300'}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-imperial-800 space-y-1.5">
          <Link href="/" className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-imperial-200 hover:bg-imperial-900">
            <Home className="h-4 w-4 text-gold-400" /> Public Website
          </Link>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-950/60"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <MaintenanceModeBanner
          role={viewerRole}
          onManage={
            portalLabel === 'Administration' && viewerRole === 'SUPER_ADMIN'
              ? () => onTabChange('maintenance')
              : undefined
          }
        />
        {impersonation.active && (
          <div className="bg-amber-600 text-white px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold shadow-sm z-40">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                AUDITED IMPERSONATION MODE: Viewing as <b>{impersonation.targetEmail}</b> (Super Admin: {impersonation.impersonatorEmail})
              </span>
            </div>
            <button
              type="button"
              onClick={exitImpersonation}
              disabled={exitingImp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white text-amber-900 hover:bg-amber-50 px-3 py-1 font-bold transition"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {exitingImp ? 'Returning…' : 'Exit & Return to Super Admin'}
            </button>
          </div>
        )}

        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-ivory-300 bg-white/95 backdrop-blur px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden rounded-lg p-1.5 text-imperial-900 hover:bg-ivory-200">
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate">
              <h1 className="font-serif text-xl sm:text-2xl font-bold text-imperial-950 truncate">
                {navItems.find((n) => n.id === activeTab)?.label || portalLabel}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-imperial-950">{userName}</div>
              {userSubtitle && <div className="text-[11px] text-imperial-500">{userSubtitle}</div>}
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-imperial-950 text-gold-300 text-xs font-bold">
              {(userName || 'IE').slice(0, 2).toUpperCase()}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
        <LiveUpdateManager />
      </div>
    </div>
  );
}
