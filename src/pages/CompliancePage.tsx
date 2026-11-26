import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ClipboardCheck,
  Edit3,
  FileText,
  Layers,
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
import { CONFIGURABLE_NABH_TEMPLATES } from '../lib/templates';
import { exportToPDF, formatDate } from '../lib/utils';
import {
  canManageCompliance,
  COMPLIANCE_CATEGORIES,
  COMPLIANCE_STATUSES,
  type ComplianceCategory,
  type ComplianceStatus,
  type ComplianceTask,
} from '../types';

export function CompliancePage() {
  const { organization, profile, effectiveRole } = useAuth();
  const { complianceTasks, departments, createOrgDoc, updateOrgDoc, deleteOrgDoc } = useHospitalData();

  const canManage = canManageCompliance(effectiveRole);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | ComplianceCategory>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ComplianceStatus>('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ComplianceTask | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ComplianceTask | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    category: 'Biomedical equipment management' as ComplianceCategory,
    standardCode: '',
    title: '',
    description: '',
    department: departments[0]?.name || 'Biomedical Engineering',
    assignedTo: '',
    dueDate: new Date().toISOString().slice(0, 10),
    status: 'Pending' as ComplianceStatus,
    evidenceUrl: '',
    evidenceName: '',
    notes: '',
  });

  const stats = useMemo(() => {
    const total = complianceTasks.length;
    const completed = complianceTasks.filter((t) => t.status === 'Completed').length;
    const pending = complianceTasks.filter((t) => t.status === 'Pending').length;
    const overdue = complianceTasks.filter((t) => t.status === 'Overdue').length;
    const missing = complianceTasks.filter((t) => t.status === 'Evidence Missing').length;
    const review = complianceTasks.filter((t) => t.status === 'Under Review').length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, overdue, missing, review, pct };
  }, [complianceTasks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complianceTasks.filter((t) => {
      if (catFilter !== 'All' && t.category !== catFilter) return false;
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.standardCode || '').toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        (t.assignedTo || '').toLowerCase().includes(q)
      );
    });
  }, [complianceTasks, catFilter, statusFilter, search]);

  const handleLoadConfigurableTemplate = async () => {
    setLoadingTemplate(true);
    try {
      const existingTitles = new Set(complianceTasks.map((t) => t.title.toLowerCase()));
      for (const tpl of CONFIGURABLE_NABH_TEMPLATES) {
        if (existingTitles.has(tpl.title.toLowerCase())) continue;
        const due = new Date();
        due.setDate(due.getDate() + tpl.defaultDaysFromNow);
        await createOrgDoc('compliance_tasks', 'CMP', {
          category: tpl.category,
          standardCode: tpl.standardCode,
          title: tpl.title,
          description: tpl.description,
          department: tpl.department,
          assignedTo: profile?.displayName || 'Compliance Officer',
          dueDate: due.toISOString().slice(0, 10),
          status: 'Evidence Missing',
        });
      }
    } finally {
      setLoadingTemplate(false);
    }
  };

  const openNew = () => {
    setEditing(null);
    setForm({
      category: 'Biomedical equipment management',
      standardCode: '',
      title: '',
      description: '',
      department: departments[0]?.name || 'Biomedical Engineering',
      assignedTo: profile?.displayName || '',
      dueDate: new Date().toISOString().slice(0, 10),
      status: 'Pending',
      evidenceUrl: '',
      evidenceName: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (t: ComplianceTask) => {
    setEditing(t);
    setForm({
      category: t.category,
      standardCode: t.standardCode || '',
      title: t.title,
      description: t.description || '',
      department: t.department,
      assignedTo: t.assignedTo || '',
      dueDate: t.dueDate,
      status: t.status,
      evidenceUrl: t.evidenceUrl || '',
      evidenceName: t.evidenceName || '',
      notes: t.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        category: form.category,
        standardCode: form.standardCode.trim().slice(0, 60) || undefined,
        title: form.title.trim().slice(0, 200),
        description: form.description.trim().slice(0, 1500) || undefined,
        department: form.department.trim().slice(0, 100),
        assignedTo: form.assignedTo.trim().slice(0, 120) || undefined,
        dueDate: form.dueDate,
        status: form.status,
        evidenceUrl: form.evidenceUrl || undefined,
        evidenceName: form.evidenceName || undefined,
        lastReviewedAt: form.status === 'Completed' || form.status === 'Under Review' ? new Date().toISOString() : undefined,
        reviewedBy: form.status === 'Completed' || form.status === 'Under Review' ? profile?.displayName : undefined,
        notes: form.notes.trim().slice(0, 1500) || undefined,
      };
      if (editing) {
        await updateOrgDoc(
          'compliance_tasks',
          editing.id,
          canManage
            ? payload
            : {
                evidenceUrl: payload.evidenceUrl,
                evidenceName: payload.evidenceName,
                notes: payload.notes,
                status: form.status === 'Completed' ? 'Under Review' : form.status,
              },
          {
            action: 'COMPLIANCE_TASK_UPDATED',
            module: 'Compliance',
            details: `Updated compliance item "${payload.title}" -> ${payload.status}`,
          }
        );
      } else {
        await createOrgDoc('compliance_tasks', 'CMP', payload, {
          action: 'COMPLIANCE_TASK_CREATED',
          module: 'Compliance',
          details: `Created compliance checklist item "${payload.title}"`,
        });
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExportPDF = () => {
    exportToPDF({
      title: 'Hospital Compliance Documentation Readiness Report',
      subtitle: `${stats.completed} Completed · ${stats.pending} Pending · ${stats.overdue} Overdue · ${stats.missing} Evidence Missing · ${stats.review} Under Review`,
      organization,
      filename: 'medcomply_compliance_readiness',
      summaryMetrics: [
        { label: 'Completion Rate', value: `${stats.pct}%` },
        { label: 'Completed', value: String(stats.completed) },
        { label: 'Evidence Missing', value: String(stats.missing) },
        { label: 'Overdue', value: String(stats.overdue) },
      ],
      headers: ['Code', 'Category', 'Requirement', 'Department', 'Due Date', 'Evidence', 'Status'],
      rows: filtered.map((t) => [
        t.standardCode || '—',
        t.category,
        t.title,
        t.department,
        formatDate(t.dueDate),
        t.evidenceUrl ? 'Attached' : 'Missing',
        t.status,
      ]),
      disclaimer:
        'Notice: This internal compliance readiness report reflects hospital-entered records and documentation tracking only. It does not constitute official NABH accreditation or a guarantee of regulatory compliance.',
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc('compliance_tasks', deleteTarget.id, {
        action: 'COMPLIANCE_TASK_DELETED',
        module: 'Compliance',
        details: `Deleted compliance item "${deleteTarget.title}"`,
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
            Hospital Compliance Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Configurable NABH-aligned checklists, evidence verification &amp; audit readiness tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" /> Audit Report PDF
          </button>
          {canManage && (
            <>
              <button
                type="button"
                disabled={loadingTemplate}
                onClick={() => void handleLoadConfigurableTemplate()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-teal-600" />
                {loadingTemplate ? 'Loading Template...' : 'Load NABH Starter Template'}
              </button>
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Add Checklist Item
              </button>
            </>
          )}
        </div>
      </div>

      {/* Explicit Regulatory Disclaimer */}
      <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
        <AlertCircle className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Documentation Readiness Notice:</strong> MedComply 360 provides configurable checklists to help organize hospital compliance evidence and audit records. Checklist templates can be customized by administrators to match current applicable standards. Completing tasks in this module does <strong>not</strong> constitute automatic NABH accreditation or guaranteed regulatory compliance.
        </p>
      </div>

      {/* 5-State Status Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <StatusSummaryTile label="Completed" count={stats.completed} color="text-emerald-700 dark:text-emerald-400" />
        <StatusSummaryTile label="Under Review" count={stats.review} color="text-teal-700 dark:text-teal-400" />
        <StatusSummaryTile label="Pending" count={stats.pending} color="text-amber-700 dark:text-amber-400" />
        <StatusSummaryTile label="Evidence Missing" count={stats.missing} color="text-orange-700 dark:text-orange-400" />
        <StatusSummaryTile label="Overdue" count={stats.overdue} color="text-red-700 dark:text-red-400" />
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search checklist item, code, owner..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as 'All' | ComplianceCategory)}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
        >
          <option value="All">All 8 Compliance Domains</option>
          {COMPLIANCE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | ComplianceStatus)}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
        >
          <option value="All">All Statuses</option>
          {COMPLIANCE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Compliance Checklist Table */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No compliance checklist items configured yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Load the configurable NABH starter checklist covering all 8 safety &amp; biomedical compliance domains, or create custom items tailored to your facility.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => void handleLoadConfigurableTemplate()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
              >
                <Layers className="w-4 h-4" /> Load Configurable Starter Template
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Requirement &amp; Domain</th>
                  <th className="py-3 px-4">Department / Owner</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Evidence</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 max-w-md">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {t.standardCode ? <span className="font-mono text-teal-700 dark:text-teal-400 mr-1.5">[{t.standardCode}]</span> : null}
                        {t.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{t.category}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-800 dark:text-slate-200">{t.department}</p>
                      <p className="text-[11px] text-slate-500">{t.assignedTo || 'Unassigned'}</p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                      {formatDate(t.dueDate)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {t.evidenceUrl ? (
                        <a
                          href={t.evidenceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 underline"
                        >
                          <FileText className="w-3.5 h-3.5" /> {t.evidenceName || 'View File'}
                        </a>
                      ) : (
                        <span className="text-slate-400">No file attached</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={t.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(t)}
                          title="Update task / upload evidence"
                          className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            title="Delete task"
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

      {/* Add / Edit Compliance Task Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Update Compliance Checklist Item' : 'Add Compliance Checklist Item'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Compliance Domain *
              </label>
              <select
                disabled={!canManage && Boolean(editing)}
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as ComplianceCategory })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              >
                {COMPLIANCE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Standard / Clause Code (Configurable)
              </label>
              <input
                type="text"
                disabled={!canManage && Boolean(editing)}
                value={form.standardCode}
                onChange={(e) => setForm({ ...form, standardCode: e.target.value })}
                placeholder="e.g., FMS.5.a / HIC.5.a"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Checklist Requirement Title *
              </label>
              <input
                type="text"
                required
                disabled={!canManage && Boolean(editing)}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Responsible Department *
              </label>
              <input
                type="text"
                required
                disabled={!canManage && Boolean(editing)}
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Assigned Officer / Staff
              </label>
              <input
                type="text"
                disabled={!canManage && Boolean(editing)}
                value={form.assignedTo}
                onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Due Date *
              </label>
              <input
                type="date"
                required
                disabled={!canManage && Boolean(editing)}
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Verification Status *
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as ComplianceStatus })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {(canManage
                  ? COMPLIANCE_STATUSES
                  : (['Pending', 'Evidence Missing', 'Under Review'] as ComplianceStatus[])
                ).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Audit Criteria / Notes
              </label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {organization?.id && (
            <FileUploader
              orgId={organization.id}
              moduleFolder="compliance_evidence"
              label="Supporting Evidence Document (PDF / Photo / Inspection Log)"
              accept="application/pdf,image/*,.doc,.docx"
              currentUrl={form.evidenceUrl}
              currentFileName={form.evidenceName}
              onUploaded={(res) =>
                setForm({
                  ...form,
                  evidenceUrl: res.url,
                  evidenceName: res.fileName,
                  status: form.status === 'Evidence Missing' ? 'Under Review' : form.status,
                })
              }
              onClear={() => setForm({ ...form, evidenceUrl: '', evidenceName: '' })}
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
              {saving ? 'Saving...' : 'Save Checklist Item'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Compliance Item"
        message={`Remove "${deleteTarget?.title}" from the compliance checklist?`}
      />
    </div>
  );
}

function StatusSummaryTile({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${color}`}>{count}</p>
    </div>
  );
}
