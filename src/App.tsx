/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Activity, Loader2 } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MediAssistAI } from './components/MediAssistAI';
import { OnboardingScreen } from './components/OnboardingScreen';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HospitalDataProvider } from './context/HospitalDataContext';
import { ThemeProvider } from './context/ThemeContext';
import { BreakdownsPage } from './pages/BreakdownsPage';
import { CalibrationPage } from './pages/CalibrationPage';
import { CompliancePage } from './pages/CompliancePage';
import { ContractsPage } from './pages/ContractsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { EquipmentPage } from './pages/EquipmentPage';
import { MaintenancePage } from './pages/MaintenancePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { TrainingPage } from './pages/TrainingPage';
import type { AppSection } from './types';

function WorkspaceRouter() {
  const {
    firebaseUser,
    loading,
    isDemoMode,
    needsOnboarding,
    needsEmailVerification,
    member,
    logout,
  } = useAuth();
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F7FB] dark:bg-[#09111E] gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#0C1F3D] text-teal-400 flex items-center justify-center">
          <Activity className="w-5 h-5" />
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
          <span>Loading MedComply 360 workspace...</span>
        </div>
      </div>
    );
  }

  if (!isDemoMode && (!firebaseUser || needsEmailVerification)) {
    return <AuthScreen />;
  }

  if (!isDemoMode && needsOnboarding) {
    return <OnboardingScreen />;
  }

  if (!isDemoMode && member && !member.active) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] dark:bg-[#09111E] p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-center">
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Organization Access Suspended
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Your access to this hospital workspace has been suspended by a Hospital Administrator. Contact your administrator to restore access.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0C1F3D] dark:bg-teal-600 rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <HospitalDataProvider>
      <AppShell activeSection={activeSection} onNavigate={setActiveSection}>
        {activeSection === 'dashboard' && <DashboardPage onNavigate={setActiveSection} />}
        {activeSection === 'equipment' && <EquipmentPage />}
        {activeSection === 'contracts' && <ContractsPage />}
        {activeSection === 'calibration' && <CalibrationPage />}
        {activeSection === 'maintenance' && <MaintenancePage />}
        {activeSection === 'breakdowns' && <BreakdownsPage />}
        {activeSection === 'documents' && <DocumentsPage />}
        {activeSection === 'compliance' && <CompliancePage />}
        {activeSection === 'training' && <TrainingPage />}
        {activeSection === 'reports' && <ReportsPage />}
        {activeSection === 'notifications' && <NotificationsPage onNavigate={setActiveSection} />}
        {activeSection === 'settings' && <SettingsPage />}
      </AppShell>
      <MediAssistAI />
    </HospitalDataProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <WorkspaceRouter />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
