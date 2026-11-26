import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FileSpreadsheet,
  FileText,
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
  isAdminRole,
  type CalibrationRecord,
  type CalibrationResult,
  type CalibrationStatus,
} from '../types';

export function CalibrationPage() {
  const { organization, effectiveRole } = useAuth();
  const { calibrations, equipment, createOrgDoc, updateOrgDoc, deleteOrgDoc } = useHospitalData();

  const canWrite = canManageCompliance(effectiveRole);
  const canDelete = isAdminRole(effectiveRole);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'All' | CalibrationStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalibrationRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalibrationRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    equipmentId: '',
    calibrationDate: new Date().toISOString().slice(0, 10),
    nextDueDate: '',
    agencyName: '',
    agencyContact: '',
    certificateNumber: '',
    certificateUrl: '',
    certificateName: '',
    result: 'Pass' as CalibrationResult,
    status: 'Completed' as CalibrationStatus,
    notes: '',
  });

  // Derive real-time effective calibration status from nextDueDate
  const enriched = useMemo(() => {
    return calibrations.map((c) => {
      const days = daysUntil(c.nextDueDate);
      let computedStatus: CalibrationStatus = c.status;
      if (days !== null && days < 0) {
        computedStatus = 'Overdue';
      } else if (days !== null && days <= 30) {
        computedStatus = 'Upcoming';
      }
      return { ...c, computedStatus, daysLeft: days };
    });
  }, [calibrations]);

  const overdueCount = enriched.filter((c) => c.computedStatus === 'Overdue').length;
  const upcomingCount = enriched.filter((c) => c.computedStatus === 'Upcoming').length;
  const completedCount = enriched.filter((c) => c.computedStatus === 'Completed').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((c) => {
      if (filter !== 'All' && c.computedStatus !== filter) return false;
      if (!q) return true;
      return (
        c.equipmentName.toLowerCase().includes(q) ||
        (c.equipmentCode || '').toLowerCase().includes(q) ||
        c.agencyName.toLowerCase().includes(q) ||
        (c.certificateNumber || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, filter, search]);

  const openNew = () => {
    setEditing(null);
    setFormError('');
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    setForm({
      equipmentId: equipment[0]?.id || '',
      calibrationDate: new Date().toISOString().slice(0, 10),
      nextDueDate: nextYear.toISOString().slice(0, 10),
      agencyName: '',
      agencyContact: '',
      certificateNumber: '',
      certificateUrl: '',
      certificateName: '',
      result: 'Pass',
      status: 'Completed',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (c: CalibrationRecord) => {
    setEditing(c);
    setFormError('');
    setForm({
      equipmentId: c.equipmentId,
      calibrationDate: c.calibrationDate,
      nextDueDate: c.nextDueDate,
      agencyName: c.agencyName,
      agencyContact: c.agencyContact || '',
      certificateNumber: c.certificateNumber || '',
      certificateUrl: c.certificateUrl || '',
      certificateName: c.certificateName || '',
      result: c.result || 'Pass',
      status: c.status,
      notes: c.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const eq = equipment.find((item) => item.id === form.equipmentId);
    if (!eq) {
      setFormError('Select a registered equipment item.');
      return;
    }
    setSaving(true);
    try {
      const days = daysUntil(form.nextDueDate);
      const status: CalibrationStatus =
        days !== null && days < 0 ? 'Overdue' : days !== null && days <= 30 ? 'Upcoming' : form.status;

      if (editing) {
        await updateOrgDoc(
          'calibration_records',
          editing.id,
          {
            calibrationDate: form.calibrationDate,
            nextDueDate: form.nextDueDate,
            agencyName: form.agencyName.trim().slice(0, 140),
            agencyContact: form.agencyContact.trim().slice(0, 120) || undefined,
            certificateNumber: form.certificateNumber.trim().slice(0, 100) || undefined,
            certificateUrl: form.certificateUrl || undefined,
            certificateName: form.certificateName || undefined,
            result: form.result,
            status,
            notes: form.notes.trim().slice(0, 1500) || undefined,
          },
          {
            action: 'CALIBRATION_UPDATED',
            module: 'Calibration',
            details: `Updated calibration record for ${eq.name} (Next due: ${form.nextDueDate})`,
          }
        );
      } else {
        await createOrgDoc(
          'calibration_records',
          'CAL',
          {
            equipmentId: eq.id,
            equipmentName: eq.name,
            equipmentCode: eq.equipmentCode,
            department: eq.department,
            calibrationDate: form.calibrationDate,
            nextDueDate: form.nextDueDate,
            agencyName: form.agencyName.trim().slice(0, 140),
            agencyContact: form.agencyContact.trim().slice(0, 120) || undefined,
            certificateNumber: form.certificateNumber.trim().slice(0, 100) || undefined,
            certificateUrl: form.certificateUrl || undefined,
            certificateName: form.certificateName || undefined,
            result: form.result,
            status,
            notes: form.notes.trim().slice(0, 1500) || undefined,
          },
          {
            action: 'CALIBRATION_RECORDED',
            module: 'Calibration',
            details: `Recorded calibration for ${eq.name} by ${form.agencyName}`,
          }
        );
      }
      setModalOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save calibration record.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc('calibration_records', deleteTarget.id, {
        action: 'CALIBRATION_DELETED',
        module: 'Calibration',
        details: `Deleted calibration record for ${deleteTarget.equipmentName}`,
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
            Calibration Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track NABL-traceable calibration dates, due alerts, agencies, and certificates
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportToCSV(
                'medcomply_calibrations',
                ['Equipment ID', 'Equipment', 'Department', 'Calibration Date', 'Next Due', 'Agency', 'Certificate No', 'Result', 'Status'],
                filtered.map((c) => [
                  c.equipmentCode || '',
                  c.equipmentName,
                  c.department || '',
                  c.calibrationDate,
                  c.nextDueDate,
                  c.agencyName,
                  c.certificateNumber || '',
                  c.result || 'Pass',
                  c.computedStatus,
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
                title: 'Biomedical Equipment Calibration Register',
                organization,
                filename: 'medcomply_calibrations',
                summaryMetrics: [
                  { label: 'Total Records', value: String(enriched.length) },
                  { label: 'Completed', value: String(completedCount) },
                  { label: 'Upcoming (≤30d)', value: String(upcomingCount) },
                  { label: 'Overdue', value: String(overdueCount) },
                ],
                headers: ['Equipment', 'Department', 'Calibrated On', 'Next Due', 'Agency', 'Cert No.', 'Status'],
                rows: filtered.map((c) => [
                  c.equipmentName,
                  c.department || '—',
                  formatDate(c.calibrationDate),
                  formatDate(c.nextDueDate),
                  c.agencyName,
                  c.certificateNumber || '—',
                  c.computedStatus,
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
              <Plus className="w-4 h-4" /> Log Calibration
            </button>
          )}
        </div>
      </div>

      {overdueCount > 0 && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-center justify-between gap-4 text-xs text-red-800 dark:text-red-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>
              <strong>{overdueCount} calibration {overdueCount === 1 ? 'record is' : 'records are'} overdue.</strong>{' '}
              Schedule calibration with an authorized agency and upload updated certificates.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFilter('Overdue')}
            className="font-semibold underline cursor-pointer whitespace-nowrap"
          >
            View Overdue
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search equipment, agency, certificate no..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto">
          {(['All', 'Completed', 'Upcoming', 'Overdue'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                filter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st}{' '}
              <span className="font-mono text-[11px] opacity-75">
                ({st === 'All' ? enriched.length : st === 'Completed' ? completedCount : st === 'Upcoming' ? upcomingCount : overdueCount})
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No calibration records found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Register calibration dates and certificates to track upcoming and overdue compliance deadlines.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Equipment</th>
                  <th className="py-3 px-4">Calibration Agency</th>
                  <th className="py-3 px-4">Calibrated On</th>
                  <th className="py-3 px-4">Next Due</th>
                  <th className="py-3 px-4">Result / Cert.</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{c.equipmentName}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {c.equipmentCode ? `${c.equipmentCode} · ` : ''}
                        {c.department || 'General'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-800 dark:text-slate-200">{c.agencyName}</p>
                      {c.agencyContact && (
                        <p className="text-[11px] text-slate-500">{c.agencyContact}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                      {formatDate(c.calibrationDate)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono tabular-nums font-medium">{formatDate(c.nextDueDate)}</p>
                      {c.daysLeft !== null && (
                        <p
                          className={`text-[11px] font-mono ${
                            c.daysLeft < 0
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : c.daysLeft <= 30
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500'
                          }`}
                        >
                          {c.daysLeft < 0 ? `${Math.abs(c.daysLeft)}d overdue` : `${c.daysLeft}d left`}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={c.result || 'Pass'} />
                      {c.certificateNumber && (
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5">{c.certificateNumber}</p>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={c.computedStatus} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {c.certificateUrl && (
                          <a
                            href={c.certificateUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="View calibration certificate"
                            className="p-1.5 text-teal-700 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                          >
                            <FileText className="w-4 h-4" />
                          </a>
                        )}
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-md cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded-md cursor-pointer"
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

      {/* Add / Edit Calibration Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Calibration Record' : 'Register Equipment Calibration'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Equipment *
              </label>
              <select
                required
                disabled={Boolean(editing)}
                value={form.equipmentId}
                onChange={(e) => setForm({ ...form, equipmentId: e.target.value })}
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

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Calibration Date *
              </label>
              <input
                type="date"
                required
                value={form.calibrationDate}
                onChange={(e) => setForm({ ...form, calibrationDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Next Calibration Due Date *
              </label>
              <input
                type="date"
                required
                value={form.nextDueDate}
                onChange={(e) => setForm({ ...form, nextDueDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Calibration Agency *
              </label>
              <input
                type="text"
                required
                value={form.agencyName}
                onChange={(e) => setForm({ ...form, agencyName: e.target.value })}
                placeholder="e.g., NABL Accredited BioCal Labs"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Agency Contact
              </label>
              <input
                type="text"
                value={form.agencyContact}
                onChange={(e) => setForm({ ...form, agencyContact: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Certificate Number
              </label>
              <input
                type="text"
                value={form.certificateNumber}
                onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                placeholder="CAL-2026-4402"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Calibration Result
              </label>
              <select
                value={form.result}
                onChange={(e) => setForm({ ...form, result: e.target.value as CalibrationResult })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Pass">Pass</option>
                <option value="Pass with Adjustment">Pass with Adjustment</option>
                <option value="Fail">Fail</option>
              </select>
            </div>
          </div>

          {organization?.id && (
            <FileUploader
              orgId={organization.id}
              moduleFolder="calibrations"
              label="Calibration Certificate (PDF / Image)"
              accept="application/pdf,image/*"
              currentUrl={form.certificateUrl}
              currentFileName={form.certificateName}
              onUploaded={(res) =>
                setForm({ ...form, certificateUrl: res.url, certificateName: res.fileName })
              }
              onClear={() => setForm({ ...form, certificateUrl: '', certificateName: '' })}
            />
          )}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Observations / Tolerance Notes
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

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
              disabled={saving || equipment.length === 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Calibration'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Calibration Record"
        message={`Delete calibration record for "${deleteTarget?.equipmentName}"?`}
      />
    </div>
  );
}
