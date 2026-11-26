import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileText,
  History,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FileUploader } from '../components/FileUploader';
import { Modal } from '../components/Modal';
import { StatusText } from '../components/StatusText';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import {
  advanceDateByFrequency,
  daysUntil,
  formatDate,
  formatINR,
} from '../lib/utils';
import {
  canExecuteMaintenance,
  canManageAssets,
  isAdminRole,
  type MaintenanceFrequency,
  type MaintenanceSchedule,
} from '../types';

export function MaintenancePage() {
  const { organization, profile, effectiveRole } = useAuth();
  const {
    maintenanceSchedules,
    maintenanceRecords,
    equipment,
    members,
    createOrgDoc,
    updateOrgDoc,
    deleteOrgDoc,
  } = useHospitalData();

  const canCreateSchedule = canManageAssets(effectiveRole);
  const canLogService = canExecuteMaintenance(effectiveRole);
  const canDelete = isAdminRole(effectiveRole);

  const [tab, setTab] = useState<'schedules' | 'history'>('schedules');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Overdue' | 'Completed'>('All');

  // Schedule form
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<MaintenanceSchedule | null>(null);
  const [sForm, setSForm] = useState({
    equipmentId: '',
    title: '',
    frequency: 'Quarterly' as MaintenanceFrequency,
    assignedTechnician: '',
    nextDueDate: new Date().toISOString().slice(0, 10),
    checklistSummary: '',
  });

  // Complete PM / Log Service Modal
  const [completeTarget, setCompleteTarget] = useState<MaintenanceSchedule | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [rForm, setRForm] = useState({
    equipmentId: '',
    performedDate: new Date().toISOString().slice(0, 10),
    technicianName: profile?.displayName || '',
    workSummary: '',
    sparePartsUsed: '',
    cost: '0',
    reportUrl: '',
    reportName: '',
  });

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ col: string; id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const enrichedSchedules = useMemo(() => {
    return maintenanceSchedules.map((s) => {
      const days = daysUntil(s.nextDueDate);
      const effectiveStatus =
        s.status === 'Completed'
          ? 'Completed'
          : days !== null && days < 0
            ? 'Overdue'
            : 'Pending';
      return { ...s, effectiveStatus, daysLeft: days };
    });
  }, [maintenanceSchedules]);

  const filteredSchedules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedSchedules.filter((s) => {
      if (statusFilter !== 'All' && s.effectiveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.equipmentName.toLowerCase().includes(q) ||
        s.assignedTechnician.toLowerCase().includes(q)
      );
    });
  }, [enrichedSchedules, statusFilter, search]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return maintenanceRecords.filter((r) => {
      if (!q) return true;
      return (
        r.equipmentName.toLowerCase().includes(q) ||
        r.technicianName.toLowerCase().includes(q) ||
        r.workSummary.toLowerCase().includes(q) ||
        (r.sparePartsUsed || '').toLowerCase().includes(q)
      );
    });
  }, [maintenanceRecords, search]);

  const openNewSchedule = () => {
    setEditingSchedule(null);
    setFormError('');
    setSForm({
      equipmentId: equipment[0]?.id || '',
      title: 'Quarterly Preventive Maintenance & Safety Check',
      frequency: 'Quarterly',
      assignedTechnician: members[0]?.displayName || profile?.displayName || '',
      nextDueDate: new Date().toISOString().slice(0, 10),
      checklistSummary: '',
    });
    setScheduleModalOpen(true);
  };

  const openCompleteSchedule = (schedule: MaintenanceSchedule) => {
    setCompleteTarget(schedule);
    setFormError('');
    setRForm({
      equipmentId: schedule.equipmentId,
      performedDate: new Date().toISOString().slice(0, 10),
      technicianName: schedule.assignedTechnician || profile?.displayName || '',
      workSummary: `Completed ${schedule.title}`,
      sparePartsUsed: '',
      cost: '0',
      reportUrl: '',
      reportName: '',
    });
    setLogModalOpen(true);
  };

  const openStandaloneLog = () => {
    setCompleteTarget(null);
    setFormError('');
    setRForm({
      equipmentId: equipment[0]?.id || '',
      performedDate: new Date().toISOString().slice(0, 10),
      technicianName: profile?.displayName || '',
      workSummary: '',
      sparePartsUsed: '',
      cost: '0',
      reportUrl: '',
      reportName: '',
    });
    setLogModalOpen(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const eq = equipment.find((item) => item.id === sForm.equipmentId);
    if (!eq) {
      setFormError('Please select a registered equipment item.');
      return;
    }
    setSaving(true);
    try {
      const days = daysUntil(sForm.nextDueDate);
      const status = days !== null && days < 0 ? 'Overdue' : 'Pending';
      if (editingSchedule) {
        await updateOrgDoc(
          'maintenance_schedules',
          editingSchedule.id,
          {
            title: sForm.title.trim().slice(0, 160),
            frequency: sForm.frequency,
            assignedTechnician: sForm.assignedTechnician.trim().slice(0, 120),
            nextDueDate: sForm.nextDueDate,
            status,
            checklistSummary: sForm.checklistSummary.trim().slice(0, 1500) || undefined,
          },
          {
            action: 'PM_SCHEDULE_UPDATED',
            module: 'Preventive Maintenance',
            details: `Updated PM schedule "${sForm.title}" for ${eq.name}`,
          }
        );
      } else {
        await createOrgDoc(
          'maintenance_schedules',
          'PMS',
          {
            equipmentId: eq.id,
            equipmentName: eq.name,
            equipmentCode: eq.equipmentCode,
            department: eq.department,
            title: sForm.title.trim().slice(0, 160),
            frequency: sForm.frequency,
            assignedTechnician: sForm.assignedTechnician.trim().slice(0, 120),
            nextDueDate: sForm.nextDueDate,
            status,
            checklistSummary: sForm.checklistSummary.trim().slice(0, 1500) || undefined,
          },
          {
            action: 'PM_SCHEDULE_CREATED',
            module: 'Preventive Maintenance',
            details: `Created ${sForm.frequency} PM schedule for ${eq.name}`,
          }
        );
      }
      setScheduleModalOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMaintenanceRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const eq = equipment.find((item) => item.id === rForm.equipmentId);
    if (!eq) {
      setFormError('Please select an equipment item.');
      return;
    }
    setSaving(true);
    try {
      await createOrgDoc(
        'maintenance_records',
        'PMR',
        {
          scheduleId: completeTarget?.id || undefined,
          equipmentId: eq.id,
          equipmentName: eq.name,
          equipmentCode: eq.equipmentCode,
          department: eq.department,
          performedDate: rForm.performedDate,
          technicianName: rForm.technicianName.trim().slice(0, 120),
          workSummary: rForm.workSummary.trim().slice(0, 2000),
          sparePartsUsed: rForm.sparePartsUsed.trim().slice(0, 1000) || undefined,
          cost: Math.max(0, Number(rForm.cost) || 0),
          reportUrl: rForm.reportUrl || undefined,
          reportName: rForm.reportName || undefined,
        },
        {
          action: 'PM_COMPLETED',
          module: 'Preventive Maintenance',
          details: `Logged maintenance for ${eq.name} by ${rForm.technicianName} (${formatINR(Number(rForm.cost) || 0)})`,
        }
      );

      // Advance the recurring schedule to its next cycle automatically
      if (completeTarget) {
        const nextDue = advanceDateByFrequency(rForm.performedDate, completeTarget.frequency);
        await updateOrgDoc('maintenance_schedules', completeTarget.id, {
          lastCompletedDate: rForm.performedDate,
          nextDueDate: nextDue,
          status: 'Pending',
        });
      }
      setLogModalOpen(false);
      setCompleteTarget(null);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to log maintenance record.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc(deleteTarget.col, deleteTarget.id, {
        action: 'MAINTENANCE_DELETED',
        module: 'Preventive Maintenance',
        details: `Deleted ${deleteTarget.label}`,
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Preventive Maintenance Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Recurring PM schedules, technician assignments, spare parts, expenses &amp; service history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('schedules')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === 'schedules'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" /> Schedules ({maintenanceSchedules.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === 'history'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Service Logs ({maintenanceRecords.length})
            </button>
          </div>

          {canLogService && (
            <button
              type="button"
              onClick={openStandaloneLog}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" /> Log Service
            </button>
          )}
          {canCreateSchedule && (
            <button
              type="button"
              onClick={openNewSchedule}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> New PM Schedule
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search equipment, technician, work summary..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        {tab === 'schedules' && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
            {(['All', 'Pending', 'Overdue', 'Completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'schedules' ? (
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {filteredSchedules.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No preventive maintenance schedules configured
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create recurring Monthly, Quarterly, Semi-Annual, or Annual schedules and assign technicians.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Equipment &amp; Task</th>
                    <th className="py-3 px-4">Frequency</th>
                    <th className="py-3 px-4">Assigned Technician</th>
                    <th className="py-3 px-4">Next Due Date</th>
                    <th className="py-3 px-4">Last Completed</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredSchedules.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{s.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {s.equipmentName}
                          {s.equipmentCode ? ` · ${s.equipmentCode}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{s.frequency}</td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{s.assignedTechnician}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono tabular-nums font-medium">{formatDate(s.nextDueDate)}</p>
                        {s.daysLeft !== null && (
                          <p
                            className={`text-[11px] font-mono ${
                              s.daysLeft < 0
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : s.daysLeft <= 14
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-500'
                            }`}
                          >
                            {s.daysLeft < 0 ? `${Math.abs(s.daysLeft)}d overdue` : `${s.daysLeft}d left`}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatDate(s.lastCompletedDate)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={s.effectiveStatus} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canLogService && (
                            <button
                              type="button"
                              onClick={() => openCompleteSchedule(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-md hover:bg-teal-100 dark:hover:bg-teal-900/50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                            </button>
                          )}
                          {canCreateSchedule && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSchedule(s);
                                setSForm({
                                  equipmentId: s.equipmentId,
                                  title: s.title,
                                  frequency: s.frequency,
                                  assignedTechnician: s.assignedTechnician,
                                  nextDueDate: s.nextDueDate,
                                  checklistSummary: s.checklistSummary || '',
                                });
                                setScheduleModalOpen(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  col: 'maintenance_schedules',
                                  id: s.id,
                                  label: s.title,
                                })
                              }
                              className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {filteredRecords.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No completed maintenance records logged yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete a scheduled PM task or log a standalone service visit to build your equipment service history.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Equipment</th>
                    <th className="py-3 px-4">Technician</th>
                    <th className="py-3 px-4">Work Summary &amp; Spare Parts</th>
                    <th className="py-3 px-4 text-right">Expense</th>
                    <th className="py-3 px-4 text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        {formatDate(r.performedDate)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{r.equipmentName}</p>
                        <p className="text-[11px] text-slate-500">{r.department || 'General'}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{r.technicianName}</td>
                      <td className="py-3 px-4 max-w-md">
                        <p className="text-slate-800 dark:text-slate-200">{r.workSummary}</p>
                        {r.sparePartsUsed && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Parts: {r.sparePartsUsed}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatINR(r.cost)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {r.reportUrl ? (
                          <a
                            href={r.reportUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline"
                          >
                            <FileText className="w-3.5 h-3.5" /> View
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Schedule Modal */}
      <Modal
        open={scheduleModalOpen}
        onClose={() => setScheduleModalOpen(false)}
        title={editingSchedule ? 'Edit Preventive Maintenance Schedule' : 'Create Preventive Maintenance Schedule'}
        size="lg"
      >
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          {formError && (
            <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {formError}
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Equipment *
              </label>
              <select
                required
                disabled={Boolean(editingSchedule)}
                value={sForm.equipmentId}
                onChange={(e) => setSForm({ ...sForm, equipmentId: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              >
                <option value="">Select equipment...</option>
                {equipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    [{eq.equipmentCode}] {eq.name} — {eq.department}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Maintenance Task Title *
              </label>
              <input
                type="text"
                required
                value={sForm.title}
                onChange={(e) => setSForm({ ...sForm, title: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Recurring Frequency *
              </label>
              <select
                value={sForm.frequency}
                onChange={(e) => setSForm({ ...sForm, frequency: e.target.value as MaintenanceFrequency })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Monthly">Monthly</option>
                <option value="Quarterly">Quarterly</option>
                <option value="Semi-Annual">Semi-Annual</option>
                <option value="Annual">Annual</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Next Due Date *
              </label>
              <input
                type="date"
                required
                value={sForm.nextDueDate}
                onChange={(e) => setSForm({ ...sForm, nextDueDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Assigned Technician / Engineer *
              </label>
              <input
                type="text"
                required
                list="staff-list"
                value={sForm.assignedTechnician}
                onChange={(e) => setSForm({ ...sForm, assignedTechnician: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <datalist id="staff-list">
                {members.map((m) => (
                  <option key={m.id} value={m.displayName} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                PM Checklist Instructions
              </label>
              <textarea
                rows={3}
                value={sForm.checklistSummary}
                onChange={(e) => setSForm({ ...sForm, checklistSummary: e.target.value })}
                placeholder="Inspect battery backup, clean filters, verify alarm thresholds, electrical safety check..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setScheduleModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || equipment.length === 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Schedule'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Complete PM / Log Service Record Modal */}
      <Modal
        open={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title={completeTarget ? `Complete PM — ${completeTarget.equipmentName}` : 'Log Equipment Maintenance Service'}
        subtitle={
          completeTarget
            ? `Logging this completion automatically advances the ${completeTarget.frequency} schedule.`
            : 'Record work summary, spare parts used, maintenance expense, and upload signed service report.'
        }
        size="lg"
      >
        <form onSubmit={handleSaveMaintenanceRecord} className="space-y-4">
          {formError && (
            <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {formError}
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Equipment *
              </label>
              <select
                required
                disabled={Boolean(completeTarget)}
                value={rForm.equipmentId}
                onChange={(e) => setRForm({ ...rForm, equipmentId: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              >
                <option value="">Select equipment...</option>
                {equipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    [{eq.equipmentCode}] {eq.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Date Performed *
              </label>
              <input
                type="date"
                required
                value={rForm.performedDate}
                onChange={(e) => setRForm({ ...rForm, performedDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Technician / Service Engineer *
              </label>
              <input
                type="text"
                required
                value={rForm.technicianName}
                onChange={(e) => setRForm({ ...rForm, technicianName: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Maintenance Expense (INR)
              </label>
              <input
                type="number"
                min={0}
                value={rForm.cost}
                onChange={(e) => setRForm({ ...rForm, cost: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Spare Parts Used
              </label>
              <input
                type="text"
                value={rForm.sparePartsUsed}
                onChange={(e) => setRForm({ ...rForm, sparePartsUsed: e.target.value })}
                placeholder="e.g., O2 sensor cell, HEPA intake filter"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Work Summary &amp; Verification Notes *
              </label>
              <textarea
                rows={3}
                required
                value={rForm.workSummary}
                onChange={(e) => setRForm({ ...rForm, workSummary: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {organization?.id && (
            <FileUploader
              orgId={organization.id}
              moduleFolder="maintenance_reports"
              label="Maintenance Service Report (PDF / Image)"
              accept="application/pdf,image/*"
              currentUrl={rForm.reportUrl}
              currentFileName={rForm.reportName}
              onUploaded={(res) => setRForm({ ...rForm, reportUrl: res.url, reportName: res.fileName })}
              onClear={() => setRForm({ ...rForm, reportUrl: '', reportName: '' })}
            />
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setLogModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Recording...' : 'Save Service Record'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Maintenance Record"
        message={`Delete "${deleteTarget?.label}"?`}
      />
    </div>
  );
}
