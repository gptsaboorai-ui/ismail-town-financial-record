import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileText,
  Globe,
  HardHat,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import type { NavTab } from '../types/finance';

interface AppShellProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  children: React.ReactNode;
}

export function AppShell({ activeTab, onTabChange, children }: AppShellProps) {
  const { user, role, isAdmin, isFinanceManager, logout } = useAuth();
  const { t, toggleLang, isRtl } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }[] = [
    { id: 'dashboard', label: t('navDashboard'), icon: LayoutDashboard, visible: true },
    { id: 'ledger', label: t('navLedger'), icon: BookOpen, visible: true },
    { id: 'receipts', label: t('navReceipts'), icon: Receipt, visible: true },
    { id: 'contractors', label: t('navContractors'), icon: HardHat, visible: true },
    { id: 'employees', label: t('navEmployees'), icon: Users, visible: isFinanceManager },
    { id: 'balances', label: t('navBalances'), icon: AlertCircle, visible: true },
    { id: 'reports', label: t('navReports'), icon: FileText, visible: true },
    { id: 'settings', label: t('navSettings'), icon: Settings, visible: isAdmin },
  ];

  const visibleItems = navItems.filter((item) => item.visible);
  const mobileBottomItems = visibleItems.slice(0, 5);
  const activeLabel = navItems.find((i) => i.id === activeTab)?.label || t('navDashboard');

  const roleLabel =
    role === 'admin'
      ? t('adminRole')
      : role === 'manager'
      ? t('managerRole')
      : role === 'accountant'
      ? t('accountantRole')
      : t('staffRole');

  const handleSelect = (tab: NavTab) => {
    onTabChange(tab);
    setDrawerOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:start-0 bg-white border-e border-slate-200 z-30 no-print">
        <div className="h-16 flex items-center gap-2.5 px-5 border-b border-slate-100 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-[#0F5132] text-white flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">{t('appName')}</p>
            <p className="text-[11px] text-slate-500 truncate">{t('appSubtitle')}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F5132] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 space-y-3 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 truncate">{user?.displayName || user?.email}</p>
            <p className="text-[11px] text-slate-500 truncate">{roleLabel}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleLang}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              {t('languageToggle')}
            </button>
            <button
              onClick={() => void logout()}
              aria-label={t('signOut')}
              className="inline-flex items-center justify-center p-1.5 text-slate-600 bg-slate-100 hover:bg-red-50 hover:text-red-700 rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div className="fixed inset-0 bg-slate-900/45" onClick={() => setDrawerOpen(false)} />
          <div
            className={`fixed inset-y-0 ${
              isRtl ? 'right-0' : 'left-0'
            } w-72 bg-white flex flex-col border-e border-slate-200`}
          >
            <div className="h-14 flex items-center justify-between px-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#0F5132] text-white flex items-center justify-center">
                  <Landmark className="w-4 h-4" />
                </div>
                <span className="text-sm font-semibold text-slate-900">{t('appFullTitle')}</span>
              </div>
              <button onClick={() => setDrawerOpen(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-[#0F5132] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-100 space-y-3">
              <div>
                <p className="text-xs font-medium text-slate-900 truncate">{user?.email}</p>
                <p className="text-[11px] text-slate-500">{roleLabel}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleLang}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {t('languageToggle')}
                </button>
                <button
                  onClick={() => void logout()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 rounded-lg"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t('signOut')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:ps-64">
        {/* Top Bar (Clean 3-Zone Contract) */}
        <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 -ms-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 truncate whitespace-nowrap">
              {activeLabel}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={toggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              {t('languageToggle')}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 pb-20 lg:pb-8 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation (<= 10% viewport height) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 h-14 flex items-center justify-around px-1 no-print">
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleSelect(item.id)}
              className={`flex flex-col items-center justify-center flex-1 h-full gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-[#0F5132]' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[68px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
