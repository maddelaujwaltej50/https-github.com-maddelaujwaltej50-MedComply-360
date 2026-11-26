import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCheck,
  Info,
  SlidersHorizontal,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { daysUntil, formatDate } from '../lib/utils';
import { isAdminRole, type AppSection } from '../types';

interface LiveAlert {
  id: string;
  category: string;
  severity: 'Critical' | 'Warning' | 'Info';
  title: string;
  detail: string;
  target: AppSection;
}

export function NotificationsPage({ onNavigate }: { onNavigate: (section: AppSection) => void }) {
  const { organization, effectiveRole, isDemoMode, updateDemoOrganization } = useAuth();
  const {
    contracts,
    calibrations,
    maintenanceSchedules,
    breakdowns,
    documents,
    complianceTasks,
    staffTraining,
    notifications,
    updateOrgDoc,
  } = useHospitalData();

  const canConfigureReminders = isAdminRole(effectiveRole);
  const reminderSettings = organization?.reminderSettings || {
    amcReminderDays: [90, 60, 30, 7],
    calibrationReminderDays: 30,
    maintenanceReminderDays: 14,
    certificateReminderDays: 30,
  };

  const [calLead, setCalLead] = useState(String(reminderSettings.calibrationReminderDays));
  const [pmLead, setPmLead] = useState(String(reminderSettings.maintenanceReminderDays));
  const [certLead, setCertLead] = useState(String(reminderSettings.certificateReminderDays));
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  // Compute live, non-fabricated alerts strictly from real Firestore documents
  const liveAlerts = useMemo<LiveAlert[]>(() => {
    const list: LiveAlert[] = [];

    contracts.forEach((c) => {
      if (c.status === 'Cancelled' || c.status === 'Renewed') return;
      const d = daysUntil(c.expiryDate);
      if (d !== null && d <= 90) {
        list.push({
          id: `con-${c.id}`,
          category: 'AMC / CMC Expiry',
          severity: d <= 7 ? 'Critical' : d <= 30 ? 'Warning' : 'Info',
          title:
            d < 0
              ? `Expired ${c.contractType}: ${c.equipmentName}`
              : `${c.contractType} expiring in ${d}d: ${c.equipmentName}`,
          detail: `Contract #${c.contractNumber} with ${c.vendorName} (Expiry: ${formatDate(c.expiryDate)})`,
          target: 'contracts',
        });
      }
    });

    calibrations.forEach((c) => {
      const d = daysUntil(c.nextDueDate);
      if (d !== null && d <= reminderSettings.calibrationReminderDays) {
        list.push({
          id: `cal-${c.id}`,
          category: 'Calibration',
          severity: d < 0 ? 'Critical' : 'Warning',
          title:
            d < 0
              ? `Overdue Calibration: ${c.equipmentName}`
              : `Calibration due in ${d}d: ${c.equipmentName}`,
          detail: `Agency: ${c.agencyName} · Next due: ${formatDate(c.nextDueDate)}`,
          target: 'calibration',
        });
      }
    });

    maintenanceSchedules.forEach((m) => {
      if (m.status === 'Completed') return;
      const d = daysUntil(m.nextDueDate);
      if (d !== null && d <= reminderSettings.maintenanceReminderDays) {
        list.push({
          id: `pm-${m.id}`,
          category: 'Preventive Maintenance',
          severity: d < 0 ? 'Critical' : 'Warning',
          title:
            d < 0
              ? `Overdue PM: ${m.equipmentName}`
              : `Upcoming PM in ${d}d: ${m.equipmentName}`,
          detail: `${m.title} · Assigned to ${m.assignedTechnician} (Due: ${formatDate(m.nextDueDate)})`,
          target: 'maintenance',
        });
      }
    });

    breakdowns.forEach((b) => {
      if (b.status === 'Resolved' || b.status === 'Closed') return;
      list.push({
        id: `brk-${b.id}`,
        category: 'Equipment Breakdown',
        severity: b.priority === 'Critical' || b.priority === 'High' ? 'Critical' : 'Warning',
        title: `Open ${b.priority} Breakdown: ${b.equipmentName} (${b.ticketNumber})`,
        detail: `${b.status} · ${b.description.slice(0, 140)}`,
        target: 'breakdowns',
      });
    });

    documents.forEach((docItem) => {
      const d = daysUntil(docItem.expiryDate);
      const lead = docItem.reminderDays ?? reminderSettings.certificateReminderDays;
      if (d !== null && d <= lead) {
        list.push({
          id: `doc-${docItem.id}`,
          category: 'Expiring Certificate',
          severity: d < 0 ? 'Critical' : 'Warning',
          title: d < 0 ? `Expired Document: ${docItem.title}` : `Document expiring in ${d}d: ${docItem.title}`,
          detail: `${docItem.category} · Expiry: ${formatDate(docItem.expiryDate)}`,
          target: 'documents',
        });
      }
    });

    complianceTasks.forEach((t) => {
      if (t.status === 'Overdue' || t.status === 'Evidence Missing') {
        list.push({
          id: `cmp-${t.id}`,
          category: 'Compliance',
          severity: t.status === 'Overdue' ? 'Critical' : 'Warning',
          title: `${t.status}: ${t.title}`,
          detail: `${t.category} · ${t.department} · Due ${formatDate(t.dueDate)}`,
          target: 'compliance',
        });
      }
    });

    staffTraining.forEach((s) => {
      const d = daysUntil(s.expiryDate);
      if (d !== null && d <= reminderSettings.certificateReminderDays) {
        list.push({
          id: `trn-${s.id}`,
          category: 'Staff Training Expiry',
          severity: d < 0 ? 'Critical' : 'Warning',
          title:
            d < 0
              ? `Expired Staff Certification: ${s.staffName}`
              : `Staff Certification expiring in ${d}d: ${s.staffName}`,
          detail: `${s.programName} (${s.department}) · Expiry: ${formatDate(s.expiryDate)}`,
          target: 'training',
        });
      }
    });

    const rank = { Critical: 0, Warning: 1, Info: 2 };
    return list.sort((a, b) => rank[a.severity] - rank[b.severity]);
  }, [
    contracts,
    calibrations,
    maintenanceSchedules,
    breakdowns,
    documents,
    complianceTasks,
    staffTraining,
    reminderSettings.calibrationReminderDays,
    reminderSettings.maintenanceReminderDays,
    reminderSettings.certificateReminderDays,
  ]);

  const handleMarkRead = async (id: string, read: boolean) => {
    await updateOrgDoc('notifications', id, { read });
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => updateOrgDoc('notifications', n.id, { read: true })));
  };

  const handleSaveReminderSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization?.id) return;
    setSavingPrefs(true);
    setSavedNotice('');
    const nextSettings = {
      amcReminderDays: [90, 60, 30, 7],
      calibrationReminderDays: Math.max(1, Number(calLead) || 30),
      maintenanceReminderDays: Math.max(1, Number(pmLead) || 14),
      certificateReminderDays: Math.max(1, Number(certLead) || 30),
    };
    try {
      if (isDemoMode) {
        updateDemoOrganization({ reminderSettings: nextSettings });
        setSavedNotice('Reminder threshold preferences updated (Demo Mode).');
        return;
      }
      await updateDoc(doc(db, 'organizations', organization.id), {
        reminderSettings: nextSettings,
        updatedAt: serverTimestamp(),
      });
      setSavedNotice('Reminder threshold preferences updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `organizations/${organization.id}`);
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          Notification &amp; Alert Center
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Real-time compliance and operational alerts computed from your hospital database records
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Live Computed Alerts */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Active Operational &amp; Compliance Alerts ({liveAlerts.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Evaluated in real time against AMC expiry, calibrations, PM, breakdowns &amp; certificates
                </p>
              </div>
            </div>

            {liveAlerts.length === 0 ? (
              <div className="py-12 px-6 text-center space-y-2">
                <Bell className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No active alerts
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All tracked contracts, calibrations, maintenance schedules, and documents are outside alert thresholds.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {liveAlerts.map((alert) => (
                  <div key={alert.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          alert.severity === 'Critical'
                            ? 'text-red-600 dark:text-red-400'
                            : alert.severity === 'Warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-teal-600 dark:text-teal-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {alert.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {alert.category} · {alert.detail}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(alert.target)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md shrink-0 cursor-pointer"
                    >
                      Review <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Persisted Notification History */}
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  In-App Notification History ({notifications.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Logged operational events with read / unread tracking
                </p>
              </div>
              {notifications.some((n) => !n.read) && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-4 h-4" /> Mark all read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 dark:text-slate-400 text-center">
                No event notifications logged yet. Breakdown reports and operational events appear here.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 flex items-start justify-between gap-4 ${
                      !n.read ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {n.type} · {n.read ? 'Read' : 'Unread'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id, !n.read)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-white dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                    >
                      <Check className="w-3 h-3" /> {n.read ? 'Mark Unread' : 'Mark Read'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Configurable Reminder Preferences */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-teal-600" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                In-App Alert Thresholds
              </h2>
            </div>

            <form onSubmit={handleSaveReminderSettings} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  AMC / CMC Expiry Alert Tiers
                </label>
                <p className="text-xs font-mono text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800">
                  90 days · 60 days · 30 days · 7 days
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Calibration Due Alert Window (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={!canConfigureReminders}
                  value={calLead}
                  onChange={(e) => setCalLead(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Preventive Maintenance Alert Window (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  disabled={!canConfigureReminders}
                  value={pmLead}
                  onChange={(e) => setPmLead(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Document &amp; Training Certificate Window (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  disabled={!canConfigureReminders}
                  value={certLead}
                  onChange={(e) => setCertLead(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              {savedNotice && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">{savedNotice}</p>
              )}

              {canConfigureReminders ? (
                <button
                  type="submit"
                  disabled={savingPrefs}
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {savingPrefs ? 'Saving...' : 'Save Reminder Preferences'}
                </button>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Only Hospital Administrators can modify organization-wide alert windows.
                </p>
              )}
            </form>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
              <span>
                In-app alerts are calculated live from Firestore records on every session. External scheduled email/SMS digests require configuring a Cloud Scheduler / Firebase Functions backend job.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
