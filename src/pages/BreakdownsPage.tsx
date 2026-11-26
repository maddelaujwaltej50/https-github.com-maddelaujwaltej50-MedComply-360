import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  Clock,
  Edit3,
  ExternalLink,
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
  computeDowntimeMinutes,
  formatDateTime,
  formatDurationMinutes,
  formatINR,
  generateTicketNumber,
} from '../lib/utils';
import {
  BREAKDOWN_STATUSES,
  canExecuteMaintenance,
  isAdminRole,
  type BreakdownPriority,
  type BreakdownReport,
  type BreakdownStatus,
} from '../types';

export function BreakdownsPage() {
  const { organization, profile, effectiveRole } = useAuth();
  const { breakdowns, equipment, members, createOrgDoc, updateOrgDoc, deleteOrgDoc } = useHospitalData();

  const canUpdateTickets = canExecuteMaintenance(effectiveRole);
  const canDelete = isAdminRole(effectiveRole);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | BreakdownStatus>('All');

  // Create Breakdown Modal
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [rForm, setRForm] = useState({
    equipmentId: '',
    description: '',
    priority: 'High' as BreakdownPriority,
    assignedTechnician: '',
    mediaUrl: '',
    mediaName: '',
    mediaType: '',
    markEquipmentBreakdown: true,
  });

  // Update Progress Modal
  const [updateTarget, setUpdateTarget] = useState<BreakdownReport | null>(null);
  const [uForm, setUForm] = useState({
    status: 'In Progress' as BreakdownStatus,
    priority: 'High' as BreakdownPriority,
    assignedTechnician: '',
    restoredAt: '',
    repairCost: '0',
    resolutionNotes: '',
    restoreEquipmentOperational: true,
  });

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<BreakdownReport | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return breakdowns.filter((b) => {
      if (statusFilter !== 'All' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.ticketNumber.toLowerCase().includes(q) ||
        b.equipmentName.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        (b.assignedTechnician || '').toLowerCase().includes(q)
      );
    });
  }, [breakdowns, statusFilter, search]);

  const totalOpen = breakdowns.filter((b) => b.status !== 'Resolved' && b.status !== 'Closed').length;
  const totalDowntimeMins = breakdowns.reduce(
    (acc, b) => acc + (b.downtimeMinutes ?? computeDowntimeMinutes(b.reportedAt, b.restoredAt)),
    0
  );
  const totalRepairCost = breakdowns.reduce((acc, b) => acc + (b.repairCost || 0), 0);

  const openReportModal = () => {
    setFormError('');
    setRForm({
      equipmentId: equipment[0]?.id || '',
      description: '',
      priority: 'High',
      assignedTechnician: '',
      mediaUrl: '',
      mediaName: '',
      mediaType: '',
      markEquipmentBreakdown: true,
    });
    setReportModalOpen(true);
  };

  const openUpdateModal = (ticket: BreakdownReport) => {
    setUpdateTarget(ticket);
    setFormError('');
    setUForm({
      status: ticket.status,
      priority: ticket.priority,
      assignedTechnician: ticket.assignedTechnician || '',
      restoredAt: ticket.restoredAt ? ticket.restoredAt.slice(0, 16) : '',
      repairCost: String(ticket.repairCost || 0),
      resolutionNotes: ticket.resolutionNotes || '',
      restoreEquipmentOperational: true,
    });
  };

  const handleReportBreakdown = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const eq = equipment.find((item) => item.id === rForm.equipmentId);
    if (!eq) {
      setFormError('Select the affected medical equipment.');
      return;
    }
    setSaving(true);
    try {
      const ticketNumber = generateTicketNumber(breakdowns.length);
      const nowIso = new Date().toISOString();
      await createOrgDoc(
        'breakdown_reports',
        'BRK',
        {
          ticketNumber,
          equipmentId: eq.id,
          equipmentName: eq.name,
          equipmentCode: eq.equipmentCode,
          department: eq.department,
          description: rForm.description.trim().slice(0, 2000),
          priority: rForm.priority,
          status: rForm.assignedTechnician.trim() ? 'Assigned' : 'Reported',
          reportedByName: profile?.displayName || 'Hospital Staff',
          assignedTechnician: rForm.assignedTechnician.trim().slice(0, 120) || undefined,
          reportedAt: nowIso,
          repairCost: 0,
          mediaUrl: rForm.mediaUrl || undefined,
          mediaName: rForm.mediaName || undefined,
          mediaType: rForm.mediaType || undefined,
        },
        {
          action: 'BREAKDOWN_REPORTED',
          module: 'Breakdowns',
          details: `Reported ${rForm.priority} breakdown ${ticketNumber} on ${eq.name} (${eq.department})`,
        }
      );

      // Update equipment operational status if user has engineering/admin rights
      if (rForm.markEquipmentBreakdown && canUpdateTickets) {
        await updateOrgDoc('equipment', eq.id, { status: 'Breakdown' });
      }

      // Create operational notification for team visibility
      await createOrgDoc('notifications', 'NTF', {
        type: 'Breakdown',
        severity: rForm.priority === 'Critical' || rForm.priority === 'High' ? 'Critical' : 'Warning',
        title: `${rForm.priority} Breakdown: ${eq.name}`,
        message: `Ticket ${ticketNumber} reported in ${eq.department}: ${rForm.description.trim().slice(0, 200)}`,
        relatedModule: 'breakdowns',
        read: false,
      });

      setReportModalOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit breakdown report.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateTarget) return;
    setFormError('');
    setSaving(true);
    try {
      const isClosingOrResolved = uForm.status === 'Resolved' || uForm.status === 'Closed';
      const restoredIso = uForm.restoredAt
        ? new Date(uForm.restoredAt).toISOString()
        : isClosingOrResolved
          ? new Date().toISOString()
          : undefined;

      const downtimeMinutes = restoredIso
        ? computeDowntimeMinutes(updateTarget.reportedAt, restoredIso)
        : computeDowntimeMinutes(updateTarget.reportedAt);

      await updateOrgDoc(
        'breakdown_reports',
        updateTarget.id,
        {
          status: uForm.status,
          priority: uForm.priority,
          assignedTechnician: uForm.assignedTechnician.trim().slice(0, 120) || undefined,
          restoredAt: restoredIso,
          downtimeMinutes,
          repairCost: Math.max(0, Number(uForm.repairCost) || 0),
          resolutionNotes: uForm.resolutionNotes.trim().slice(0, 2000) || undefined,
        },
        {
          action: 'BREAKDOWN_UPDATED',
          module: 'Breakdowns',
          details: `Updated ${updateTarget.ticketNumber} to ${uForm.status} (Downtime: ${formatDurationMinutes(downtimeMinutes)})`,
        }
      );

      if (isClosingOrResolved && uForm.restoreEquipmentOperational && canUpdateTickets) {
        await updateOrgDoc('equipment', updateTarget.equipmentId, { status: 'Operational' });
      } else if (uForm.status === 'In Progress' && canUpdateTickets) {
        await updateOrgDoc('equipment', updateTarget.equipmentId, { status: 'Under Maintenance' });
      }

      setUpdateTarget(null);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to update breakdown ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc('breakdown_reports', deleteTarget.id, {
        action: 'BREAKDOWN_DELETED',
        module: 'Breakdowns',
        details: `Deleted breakdown ticket ${deleteTarget.ticketNumber}`,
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
            Breakdown &amp; Complaint Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Incident ticketing, media evidence, technician dispatch, repair costs &amp; live downtime calculation
          </p>
        </div>

        <button
          type="button"
          onClick={openReportModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Report Breakdown
        </button>
      </div>

      {/* Live Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Open Breakdown Tickets</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-1">
            {totalOpen}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Cumulative Recorded Downtime</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatDurationMinutes(totalDowntimeMins)}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Repair Expenditure</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatINR(totalRepairCost)}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket ID, equipment, issue, technician..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto">
          {(['All', ...BREAKDOWN_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Tickets Table */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <AlertOctagon className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No breakdown tickets recorded
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clinical and biomedical staff can report equipment faults with photo/video evidence and automatic downtime tracking.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Ticket &amp; Equipment</th>
                  <th className="py-3 px-4">Problem Description</th>
                  <th className="py-3 px-4">Priority / Status</th>
                  <th className="py-3 px-4">Technician</th>
                  <th className="py-3 px-4">Downtime</th>
                  <th className="py-3 px-4 text-right">Repair Cost</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((b) => {
                  const mins =
                    b.restoredAt && b.downtimeMinutes !== undefined
                      ? b.downtimeMinutes
                      : computeDowntimeMinutes(b.reportedAt, b.restoredAt);
                  const isLockedForNonAdmin = b.status === 'Closed' && !canDelete;

                  return (
                    <tr key={b.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {b.ticketNumber}
                        </p>
                        <p className="font-medium text-slate-800 dark:text-slate-200">{b.equipmentName}</p>
                        <p className="text-[11px] text-slate-500">{b.department || 'General'}</p>
                      </td>
                      <td className="py-3 px-4 max-w-sm">
                        <p className="text-slate-800 dark:text-slate-200 line-clamp-2">{b.description}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Reported {formatDateTime(b.reportedAt)} by {b.reportedByName || 'Staff'}
                        </p>
                        {b.mediaUrl && (
                          <a
                            href={b.mediaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-teal-700 dark:text-teal-400 underline mt-1"
                          >
                            <ExternalLink className="w-3 h-3" /> {b.mediaName || 'View Media'}
                          </a>
                        )}
                      </td>
                      <td className="py-3 px-4 space-y-1 whitespace-nowrap">
                        <div>
                          <StatusText status={b.priority} />
                        </div>
                        <div>
                          <StatusText status={b.status} />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {b.assignedTechnician || 'Unassigned'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {formatDurationMinutes(mins)}
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {b.restoredAt ? `Restored ${formatDateTime(b.restoredAt)}` : 'Ongoing'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatINR(b.repairCost || 0)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canUpdateTickets && !isLockedForNonAdmin && (
                            <button
                              type="button"
                              onClick={() => openUpdateModal(b)}
                              title="Update repair progress"
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded-md cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(b)}
                              title="Delete breakdown report"
                              className="p-1.5 text-slate-500 hover:text-red-600 rounded-md cursor-pointer"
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

      {/* Report Breakdown Modal */}
      <Modal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        title="Report Equipment Breakdown"
        subtitle="Breakdown timestamp is automatically recorded for downtime analytics."
        size="lg"
      >
        <form onSubmit={handleReportBreakdown} className="space-y-4">
          {formError && (
            <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {formError}
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Affected Equipment *
              </label>
              <select
                required
                value={rForm.equipmentId}
                onChange={(e) => setRForm({ ...rForm, equipmentId: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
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
                Priority *
              </label>
              <select
                value={rForm.priority}
                onChange={(e) => setRForm({ ...rForm, priority: e.target.value as BreakdownPriority })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical (Life-Support / Emergency)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Assign Technician (Optional)
              </label>
              <input
                type="text"
                list="breakdown-techs"
                value={rForm.assignedTechnician}
                onChange={(e) => setRForm({ ...rForm, assignedTechnician: e.target.value })}
                placeholder="Leave blank to assign later"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <datalist id="breakdown-techs">
                {members.map((m) => (
                  <option key={m.id} value={m.displayName} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Problem Description *
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={rForm.description}
                onChange={(e) => setRForm({ ...rForm, description: e.target.value })}
                placeholder="Describe visible fault codes, alarm messages, or physical damage..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {organization?.id && (
            <FileUploader
              orgId={organization.id}
              moduleFolder="breakdowns"
              label="Upload Photograph or Short Video (Max 25 MB)"
              accept="image/*,video/mp4,video/webm,video/quicktime"
              maxMb={25}
              currentUrl={rForm.mediaUrl}
              currentFileName={rForm.mediaName}
              onUploaded={(res) =>
                setRForm({
                  ...rForm,
                  mediaUrl: res.url,
                  mediaName: res.fileName,
                  mediaType: res.mimeType,
                })
              }
              onClear={() => setRForm({ ...rForm, mediaUrl: '', mediaName: '', mediaType: '' })}
            />
          )}

          {canUpdateTickets && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rForm.markEquipmentBreakdown}
                onChange={(e) => setRForm({ ...rForm, markEquipmentBreakdown: e.target.checked })}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              Automatically update equipment status to &ldquo;Breakdown&rdquo;
            </label>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setReportModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || equipment.length === 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Submitting...' : 'Submit Breakdown Report'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Update Repair Progress Modal */}
      <Modal
        open={Boolean(updateTarget)}
        onClose={() => setUpdateTarget(null)}
        title={updateTarget ? `Update Ticket ${updateTarget.ticketNumber}` : ''}
        subtitle={updateTarget ? `${updateTarget.equipmentName} · Reported ${formatDateTime(updateTarget.reportedAt)}` : ''}
        size="lg"
      >
        <form onSubmit={handleUpdateProgress} className="space-y-4">
          {formError && (
            <p className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {formError}
            </p>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Repair Workflow Status *
              </label>
              <select
                value={uForm.status}
                onChange={(e) => setUForm({ ...uForm, status: e.target.value as BreakdownStatus })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {BREAKDOWN_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Priority
              </label>
              <select
                value={uForm.priority}
                onChange={(e) => setUForm({ ...uForm, priority: e.target.value as BreakdownPriority })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Assigned Technician
              </label>
              <input
                type="text"
                value={uForm.assignedTechnician}
                onChange={(e) => setUForm({ ...uForm, assignedTechnician: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Repair Cost (INR)
              </label>
              <input
                type="number"
                min={0}
                value={uForm.repairCost}
                onChange={(e) => setUForm({ ...uForm, repairCost: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Restoration Timestamp (for exact downtime calculation)
              </label>
              <input
                type="datetime-local"
                value={uForm.restoredAt}
                onChange={(e) => setUForm({ ...uForm, restoredAt: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Root Cause &amp; Resolution Notes
              </label>
              <textarea
                rows={3}
                value={uForm.resolutionNotes}
                onChange={(e) => setUForm({ ...uForm, resolutionNotes: e.target.value })}
                placeholder="Parts replaced, vendor engineer verification, post-repair safety check..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {(uForm.status === 'Resolved' || uForm.status === 'Closed') && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={uForm.restoreEquipmentOperational}
                onChange={(e) => setUForm({ ...uForm, restoreEquipmentOperational: e.target.checked })}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              Restore equipment status to &ldquo;Operational&rdquo; after qualified verification
            </label>
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setUpdateTarget(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Updating...' : 'Save Progress'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Breakdown Ticket"
        message={`Permanently delete breakdown ticket ${deleteTarget?.ticketNumber}?`}
      />
    </div>
  );
}
