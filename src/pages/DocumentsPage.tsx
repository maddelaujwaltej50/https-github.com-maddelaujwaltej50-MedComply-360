import React, { useMemo, useState } from 'react';
import {
  Download,
  FolderLock,
  Lock,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FileUploader } from '../components/FileUploader';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { daysUntil, formatDate } from '../lib/utils';
import {
  canExecuteMaintenance,
  canManageCompliance,
  DOCUMENT_CATEGORIES,
  isAdminRole,
  type DocumentAccessLevel,
  type DocumentCategory,
  type DocumentRecord,
} from '../types';

export function DocumentsPage() {
  const { organization, profile, effectiveRole } = useAuth();
  const { documents, equipment, createOrgDoc, deleteOrgDoc } = useHospitalData();

  const canUpload = canExecuteMaintenance(effectiveRole) || canManageCompliance(effectiveRole);
  const canDelete = isAdminRole(effectiveRole);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'All' | DocumentCategory>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'Compliance documents' as DocumentCategory,
    equipmentId: '',
    fileUrl: '',
    fileName: '',
    fileSize: 0,
    mimeType: '',
    expiryDate: '',
    reminderDays: '30',
    accessLevel: 'Engineering & Compliance' as DocumentAccessLevel,
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (catFilter !== 'All' && d.category !== catFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.equipmentName || '').toLowerCase().includes(q)
      );
    });
  }, [documents, catFilter, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.fileName) {
      setFormError('Upload a document file before saving to the vault.');
      return;
    }
    setSaving(true);
    try {
      const eq = equipment.find((item) => item.id === form.equipmentId);
      await createOrgDoc(
        'documents',
        'DOC',
        {
          title: form.title.trim().slice(0, 180),
          category: form.category,
          equipmentId: eq?.id || undefined,
          equipmentName: eq?.name || undefined,
          fileUrl: form.fileUrl || undefined,
          fileName: form.fileName.slice(0, 200),
          fileSize: form.fileSize || undefined,
          mimeType: form.mimeType || undefined,
          expiryDate: form.expiryDate || undefined,
          reminderDays: form.reminderDays ? Math.max(0, Number(form.reminderDays)) : undefined,
          accessLevel: form.accessLevel,
          uploadedByName: profile?.displayName || 'Hospital Staff',
          notes: form.notes.trim().slice(0, 1200) || undefined,
        },
        {
          action: 'DOCUMENT_UPLOADED',
          module: 'Document Vault',
          details: `Uploaded "${form.title}" (${form.category}, Access: ${form.accessLevel})`,
        }
      );
      setModalOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save document.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc('documents', deleteTarget.id, {
        action: 'DOCUMENT_DELETED',
        module: 'Document Vault',
        details: `Deleted document "${deleteTarget.title}"`,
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
            Centralized Document Vault
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Role-restricted storage for certificates, contracts, invoices, inspection &amp; compliance records
          </p>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setForm({
                title: '',
                category: 'Compliance documents',
                equipmentId: '',
                fileUrl: '',
                fileName: '',
                fileSize: 0,
                mimeType: '',
                expiryDate: '',
                reminderDays: '30',
                accessLevel: 'Engineering & Compliance',
                notes: '',
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Upload Document
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search document title, filename, equipment..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as 'All' | DocumentCategory)}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
        >
          <option value="All">All Document Categories</option>
          {DOCUMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Document List */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <FolderLock className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No accessible documents found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload calibration certificates, AMC agreements, fire NOCs, and purchase invoices with expiry reminders.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Document Title &amp; File</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Linked Equipment</th>
                  <th className="py-3 px-4">Access Scope</th>
                  <th className="py-3 px-4">Expiry &amp; Renewal</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((docItem) => {
                  const days = daysUntil(docItem.expiryDate);
                  const reminderWindow = docItem.reminderDays ?? 30;
                  return (
                    <tr key={docItem.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{docItem.title}</p>
                        <p className="text-[11px] font-mono text-slate-500 truncate max-w-xs">
                          {docItem.fileName}
                          {docItem.fileSize ? ` · ${(docItem.fileSize / 1024).toFixed(0)} KB` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">{docItem.category}</td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {docItem.equipmentName || 'Facility-wide'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          <Lock className="w-3 h-3 text-slate-400" />
                          {docItem.accessLevel}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {docItem.expiryDate ? (
                          <>
                            <p className="font-mono tabular-nums">{formatDate(docItem.expiryDate)}</p>
                            {days !== null && (
                              <p
                                className={`text-[11px] font-semibold ${
                                  days < 0
                                    ? 'text-red-600 dark:text-red-400'
                                    : days <= reminderWindow
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {days < 0 ? `Expired (${Math.abs(days)}d ago)` : `${days}d remaining`}
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-400">No expiry</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {docItem.fileUrl && (
                            <a
                              href={docItem.fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Download / View document"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-teal-700 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                            >
                              <Download className="w-3.5 h-3.5" /> Open
                            </a>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(docItem)}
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

      {/* Upload Document Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Upload Document to Vault"
        subtitle="Files are secured in Firebase Storage with role-based visibility."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {formError}
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Document Title *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Fire Safety NOC 2026–2027"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category *
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as DocumentCategory })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Role Access Restriction *
              </label>
              <select
                value={form.accessLevel}
                onChange={(e) => setForm({ ...form, accessLevel: e.target.value as DocumentAccessLevel })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="All Staff">All Hospital Staff</option>
                <option value="Engineering & Compliance">Engineering &amp; Compliance Roles</option>
                <option value="Administrators Only">Administrators Only</option>
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Associate with Equipment (Optional)
              </label>
              <select
                value={form.equipmentId}
                onChange={(e) => setForm({ ...form, equipmentId: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Facility-wide / General Document</option>
                {equipment.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    [{eq.equipmentCode}] {eq.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Document Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Renewal Reminder Lead (Days)
              </label>
              <input
                type="number"
                min={0}
                value={form.reminderDays}
                onChange={(e) => setForm({ ...form, reminderDays: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {organization?.id && (
            <FileUploader
              orgId={organization.id}
              moduleFolder="vault"
              label="Select Document File *"
              accept="application/pdf,image/*,.doc,.docx,.csv"
              currentUrl={form.fileUrl}
              currentFileName={form.fileName}
              onUploaded={(res) =>
                setForm({
                  ...form,
                  fileUrl: res.url,
                  fileName: res.fileName,
                  fileSize: res.fileSize,
                  mimeType: res.mimeType,
                })
              }
              onClear={() =>
                setForm({ ...form, fileUrl: '', fileName: '', fileSize: 0, mimeType: '' })
              }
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
              {saving ? 'Saving...' : 'Save to Vault'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Vault Document"
        message={`Remove "${deleteTarget?.title}" from the Document Vault?`}
      />
    </div>
  );
}
