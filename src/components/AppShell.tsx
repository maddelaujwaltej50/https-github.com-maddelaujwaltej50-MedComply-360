import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bell,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileCheck2,
  FolderLock,
  Gauge,
  GraduationCap,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RotateCcw,
  Settings,
  Stethoscope,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { useTheme } from '../context/ThemeContext';
import { daysUntil } from '../lib/utils';
import { USER_ROLES, type AppSection, type UserRole } from '../types';

interface NavItem {
  id: AppSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Operations' | 'Governance' | 'Administration';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Operations' },
  { id: 'equipment', label: 'Biomedical Assets', icon: Stethoscope, group: 'Operations' },
  { id: 'contracts', label: 'AMC / CMC Contracts', icon: FileCheck2, group: 'Operations' },
  { id: 'calibration', label: 'Calibration', icon: Gauge, group: 'Operations' },
  { id: 'maintenance', label: 'Preventive Maintenance', icon: CalendarClock, group: 'Operations' },
  { id: 'breakdowns', label: 'Breakdowns', icon: AlertOctagon, group: 'Operations' },
  { id: 'compliance', label: 'Compliance', icon: ClipboardCheck, group: 'Governance' },
  { id: 'documents', label: 'Document Vault', icon: FolderLock, group: 'Governance' },
  { id: 'training', label: 'Staff Training', icon: GraduationCap, group: 'Governance' },
  { id: 'reports', label: 'Reports & Export', icon: BarChart3, group: 'Governance' },
  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'Administration' },
  { id: 'settings', label: 'Hospital Settings', icon: Settings, group: 'Administration' },
];

interface AppShellProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  children: React.ReactNode;
}

export function AppShell({ activeSection, onNavigate, children }: AppShellProps) {
  const {
    organization,
    profile,
    effectiveRole,
    isDemoMode,
    switchDemoRole,
    resetDemoWorkspace,
    exitDemoMode,
    logout,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { contracts, calibrations, breakdowns, notifications, complianceTasks } = useHospitalData();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Live alert badge count from real database records
  const activeAlertCount = useMemo(() => {
    let count = notifications.filter((n) => !n.read).length;
    count += contracts.filter((c) => {
      if (c.status === 'Cancelled' || c.status === 'Renewed') return false;
      const d = daysUntil(c.expiryDate);
      return d !== null && d <= 30;
    }).length;
    count += calibrations.filter((c) => {
      const d = daysUntil(c.nextDueDate);
      return c.status === 'Overdue' || (d !== null && d < 0);
    }).length;
    count += breakdowns.filter((b) => b.status !== 'Resolved' && b.status !== 'Closed').length;
    count += complianceTasks.filter((t) => t.status === 'Overdue' || t.status === 'Evidence Missing').length;
    return count;
  }, [notifications, contracts, calibrations, breakdowns, complianceTasks]);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];

  const renderNavGroups = (isMobile = false) => {
    const groups: Array<NavItem['group']> = ['Operations', 'Governance', 'Administration'];
    return (
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5" aria-label="Primary Navigation">
        {groups.map((group) => (
          <div key={group} className="space-y-1">
            {(!collapsed || isMobile) && (
              <p className="px-3 pb-1 text-[11px] font-semibold text-slate-400 tracking-wide">
                {group}
              </p>
            )}
            {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={collapsed && !isMobile ? item.label : undefined}
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  {(!collapsed || isMobile) && item.id === 'notifications' && activeAlertCount > 0 && (
                    <span className="ml-auto text-[11px] font-mono tabular-nums font-semibold text-teal-200">
                      {activeAlertCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F4F7FB] dark:bg-[#09111E] text-slate-900 dark:text-slate-100">
      {/* Desktop Navy Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#0C1F3D] text-white border-r border-slate-800/80 transition-[width] duration-200 sticky top-0 h-screen ${
          collapsed ? 'w-[72px]' : 'w-[256px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'justify-center w-full' : ''}`}>
            <div className="w-8 h-8 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300 shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            {!collapsed && (
              <span className="font-bold text-base tracking-tight text-white truncate">
                MedComply 360
              </span>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="px-3 pt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {renderNavGroups(false)}

        <div className="p-3 border-t border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => void logout()}
            title={isDemoMode ? 'Exit Demo Mode' : 'Sign out'}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer ${
              collapsed ? 'justify-center px-2' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{isDemoMode ? 'Exit Demo Mode' : 'Sign Out'}</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0C1F3D] text-white flex flex-col h-full shadow-2xl z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-teal-500/20 border border-teal-400/30 flex items-center justify-center text-teal-300">
                  <Activity className="w-4 h-4" />
                </div>
                <span className="font-bold text-base text-white">MedComply 360</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavGroups(true)}
            <div className="p-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{isDemoMode ? 'Exit Demo Mode' : 'Sign Out'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Interactive Demo Mode Control Strip */}
        {isDemoMode && (
          <div className="bg-teal-700 dark:bg-teal-900/95 text-white px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs border-b border-teal-600/60">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold whitespace-nowrap">Interactive Demo Mode</span>
              <span className="hidden md:inline text-teal-100 truncate">
                — All modules, exports &amp; MediAssist AI active in an isolated sandbox
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-teal-100">
                <span className="hidden sm:inline">Test Role:</span>
                <select
                  aria-label="Switch demo role"
                  value={effectiveRole || 'Super Administrator'}
                  onChange={(e) => switchDemoRole(e.target.value as UserRole)}
                  className="px-2 py-1 text-xs font-medium bg-white/15 hover:bg-white/20 text-white border border-white/25 rounded-md focus:outline-none cursor-pointer"
                >
                  {USER_ROLES.map((role) => (
                    <option key={role} value={role} className="text-slate-900">
                      {role}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={resetDemoWorkspace}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white/15 hover:bg-white/25 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Demo
              </button>
              <button
                type="button"
                onClick={exitDemoMode}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white text-teal-900 hover:bg-teal-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Exit Demo / Sign In
              </button>
            </div>
          </div>
        )}

        {/* Top Bar Contract: Breadcrumb on left, concise utility controls on right */}
        <header className="h-16 sticky top-0 z-30 bg-white/95 dark:bg-[#0F1B2E]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                {organization?.name || 'Hospital Workspace'}
              </span>
              {organization?.govtAccessEnabled && (
                <span
                  title={`Government Portal Access: ${organization.govtPortalStatus || 'Linked'}${organization.abdmHfrId ? ` · HFR ${organization.abdmHfrId}` : ''}`}
                  className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-md whitespace-nowrap"
                >
                  <Landmark className="w-3 h-3" />
                  Govt Portal
                </span>
              )}
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              aria-label="Open notifications"
              className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {activeAlertCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-mono tabular-nums font-semibold flex items-center justify-center">
                  {activeAlertCount > 99 ? '99+' : activeAlertCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="flex items-center gap-2.5 pl-2 pr-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
            >
              <div className="w-7 h-7 rounded-full bg-[#0C1F3D] dark:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(profile?.displayName || 'U').slice(0, 1).toUpperCase()}
              </div>
              <div className="hidden md:block leading-tight">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[140px] truncate">
                  {profile?.displayName || 'Staff Member'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[140px] truncate">
                  {effectiveRole || 'Member'}
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
