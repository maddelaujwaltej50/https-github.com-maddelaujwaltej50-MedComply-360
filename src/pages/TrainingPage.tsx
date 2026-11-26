import React, { useMemo, useState } from 'react';
import {
  Edit3,
  FileSpreadsheet,
  FileText,
  GraduationCap,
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
import { daysUntil, exportToCSV, exportToPDF, formatDate } from '../lib/utils';
import {
  canManageCompliance,
  canManageTraining,
  type AttendanceStatus,
  type StaffTraining,
} from '../types';

export function TrainingPage() {
  const { organization, effectiveRole } = useAuth();
  const { staffTraining, departments, createOrgDoc, updateOrgDoc, deleteOrgDoc } = useHospitalData();

  const canWrite = canManageTraining(effectiveRole);
  const canDelete = canManageCompliance(effectiveRole);

  const [search, setSearch] = useState('');
  const [attFilter, setAttFilter] = useState<'All' | AttendanceStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffTraining | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StaffTraining | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    staffName: '',
    employeeId: '',
    department: departments[0]?.name || 'Intensive Care Unit (ICU)',
    roleTitle: '',
    programName: '',
    trainerName: '',
    trainingDate: new Date().toISOString().slice(0, 10),
    expiryDate: '',
    attendance: 'Present' as AttendanceStatus,
    certificateUrl: '',
    certificateName: '',
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffTraining.filter((t) => {
      if (attFilter !== 'All' && t.attendance !== attFilter) return false;
      if (!q) return true;
      return (
        t.staffName.toLowerCase().includes(q) ||
        t.programName.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        (t.employeeId || '').toLowerCase().includes(q)
      );
    });
  }, [staffTraining, attFilter, search]);

  const expiringSoon = staffTraining.filter((t) => {
    const d = daysUntil(t.expiryDate);
    return d !== null && d <= 30;
  }).length;

  const openNew = () => {
    setEditing(null);
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    setForm({
      staffName: '',
      employeeId: '',
      department: departments[0]?.name || 'Intensive Care Unit (ICU)',
      roleTitle: 'Staff Nurse',
      programName: '',
      trainerName: '',
      trainingDate: new Date().toISOString().slice(0, 10),
      expiryDate: nextYear.toISOString().slice(0, 10),
      attendance: 'Present',
      certificateUrl: '',
      certificateName: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (t: StaffTraining) => {
    setEditing(t);
    setForm({
      staffName: t.staffName,
      employeeId: t.employeeId || '',
      department: t.department,
      roleTitle: t.roleTitle || '',
      programName: t.programName,
      trainerName: t.trainerName || '',
      trainingDate: t.trainingDate,
      expiryDate: t.expiryDate || '',
      attendance: t.attendance,
      certificateUrl: t.certificateUrl || '',
      certificateName: t.certificateName || '',
      notes: t.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        staffName: form.staffName.trim().slice(0, 120),
        employeeId: form.employeeId.trim().slice(0, 60) || undefined,
        department: form.department.trim().slice(0, 100),
        roleTitle: form.roleTitle.trim().slice(0, 100) || undefined,
        programName: form.programName.trim().slice(0, 180),
        trainerName: form.trainerName.trim().slice(0, 120) || undefined,
        trainingDate: form.trainingDate,
        expiryDate: form.expiryDate || undefined,
        attendance: form.attendance,
        certificateUrl: form.certificateUrl || undefined,
        certificateName: form.certificateName || undefined,
        notes: form.notes.trim().slice(0, 1200) || undefined,
      };
      if (editing) {
        await updateOrgDoc('staff_training', editing.id, payload, {
          action: 'TRAINING_UPDATED',
          module: 'Staff Training',
          details: `Updated training record for ${payload.staffName} (${payload.programName})`,
        });
      } else {
        await createOrgDoc('staff_training', 'TRN', payload, {
          action: 'TRAINING_RECORDED',
          module: 'Staff Training',
          details: `Logged training "${payload.programName}" for ${payload.staffName}`,
        });
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc('staff_training', deleteTarget.id, {
        action: 'TRAINING_DELETED',
        module: 'Staff Training',
        details: `Deleted training record for ${deleteTarget.staffName}`,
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
            Staff Training &amp; Certification
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {staffTraining.length} training logs · {expiringSoon} certifications expiring within 30 days or expired
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportToCSV(
                'medcomply_staff_training',
                ['Staff Name', 'Employee ID', 'Department', 'Role', 'Program', 'Trainer', 'Training Date', 'Cert Expiry', 'Attendance'],
                filtered.map((t) => [
                  t.staffName,
                  t.employeeId || '',
                  t.department,
                  t.roleTitle || '',
                  t.programName,
                  t.trainerName || '',
                  t.trainingDate,
                  t.expiryDate || '',
                  t.attendance,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportToPDF({
                title: 'Hospital Staff Training & Competency Report',
                organization,
                filename: 'medcomply_staff_training',
                summaryMetrics: [
                  { label: 'Total Records', value: String(filtered.length) },
                  { label: 'Present', value: String(filtered.filter((t) => t.attendance === 'Present').length) },
                  { label: 'Scheduled', value: String(filtered.filter((t) => t.attendance === 'Scheduled').length) },
                  { label: 'Expiring ≤30d', value: String(expiringSoon) },
                ],
                headers: ['Staff Name', 'Department', 'Training Program', 'Date', 'Cert Expiry', 'Attendance'],
                rows: filtered.map((t) => [
                  t.staffName,
                  t.department,
                  t.programName,
                  formatDate(t.trainingDate),
                  formatDate(t.expiryDate),
                  t.attendance,
                ]),
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Record Training
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff name, program, department..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
          {(['All', 'Present', 'Scheduled', 'Absent'] as const).map((att) => (
            <button
              key={att}
              type="button"
              onClick={() => setAttFilter(att)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                attFilter === att
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {att}
            </button>
          ))}
        </div>
      </div>

      {/* Training Table */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <GraduationCap className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No staff training records logged yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track biomedical device operation training, fire safety drills, infection control sessions, and certificate renewals.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">Training Program</th>
                  <th className="py-3 px-4">Training Date</th>
                  <th className="py-3 px-4">Cert. Expiry</th>
                  <th className="py-3 px-4">Attendance</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((t) => {
                  const days = daysUntil(t.expiryDate);
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{t.staffName}</p>
                        <p className="text-[11px] text-slate-500">
                          {t.department}
                          {t.roleTitle ? ` · ${t.roleTitle}` : ''}
                          {t.employeeId ? ` · ${t.employeeId}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{t.programName}</p>
                        {t.trainerName && (
                          <p className="text-[11px] text-slate-500">Trainer: {t.trainerName}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        {formatDate(t.trainingDate)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {t.expiryDate ? (
                          <>
                            <p className="font-mono tabular-nums">{formatDate(t.expiryDate)}</p>
                            {days !== null && (
                              <p
                                className={`text-[11px] font-semibold ${
                                  days < 0
                                    ? 'text-red-600 dark:text-red-400'
                                    : days <= 30
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-slate-500'
                                }`}
                              >
                                {days < 0 ? 'Expired' : `${days}d left`}
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={t.attendance} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {t.certificateUrl && (
                            <a
                              href={t.certificateUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="View training certificate"
                              className="p-1.5 text-teal-700 dark:text-teal-400"
                            >
                              <FileText className="w-4 h-4" />
                            </a>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => openEdit(t)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(t)}
                              className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Training Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Staff Training Record' : 'Record Staff Training'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Staff Full Name *
              </label>
              <input
                type="text"
                required
                value={form.staffName}
                onChange={(e) => setForm({ ...form, staffName: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Employee ID
              </label>
              <input
                type="text"
                value={form.employeeId}
                onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Department *
              </label>
              <input
                type="text"
                required
                list="training-depts"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <datalist id="training-depts">
                {departments.map((d) => (
                  <option key={d.id} value={d.name} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Role / Designation
              </label>
              <input
                type="text"
                value={form.roleTitle}
                onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                placeholder="ICU Nurse / OT Technician"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Training Program Name *
              </label>
              <input
                type="text"
                required
                value={form.programName}
                onChange={(e) => setForm({ ...form, programName: e.target.value })}
                placeholder="e.g., ICU Ventilator Operation & Alarm Safety"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Trainer / Organization
              </label>
              <input
                type="text"
                value={form.trainerName}
                onChange={(e) => setForm({ ...form, trainerName: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Attendance Status *
              </label>
              <select
                value={form.attendance}
                onChange={(e) => setForm({ ...form, attendance: e.target.value as AttendanceStatus })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Present">Present</option>
                <option value="Scheduled">Scheduled</option>
                <option value="Absent">Absent</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Training Date *
              </label>
              <input
                type="date"
                required
                value={form.trainingDate}
                onChange={(e) => setForm({ ...form, trainingDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Certification Expiry Date
              </label>
              <input
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {organization?.id && (
            <FileUploader
              orgId={organization.id}
              moduleFolder="training_certificates"
              label="Training Certificate (PDF / Image)"
              accept="application/pdf,image/*"
              currentUrl={form.certificateUrl}
              currentFileName={form.certificateName}
              onUploaded={(res) =>
                setForm({ ...form, certificateUrl: res.url, certificateName: res.fileName })
              }
              onClear={() => setForm({ ...form, certificateUrl: '', certificateName: '' })}
            />
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Training Record'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Training Record"
        message={`Delete training log for ${deleteTarget?.staffName}?`}
      />
    </div>
  );
}
