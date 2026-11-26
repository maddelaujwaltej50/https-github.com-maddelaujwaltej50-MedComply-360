import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FileUploader } from '../components/FileUploader';
import { Modal } from '../components/Modal';
import { StatusText } from '../components/StatusText';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import {
  exportToCSV,
  exportToPDF,
  formatDate,
  formatINR,
  generateEquipmentCode,
} from '../lib/utils';
import {
  canManageAssets,
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_CONDITIONS,
  EQUIPMENT_STATUSES,
  isAdminRole,
  type Equipment,
  type EquipmentCategory,
  type EquipmentCondition,
  type EquipmentStatus,
} from '../types';

interface EquipmentFormState {
  equipmentCode: string;
  name: string;
  category: EquipmentCategory;
  manufacturer: string;
  modelNumber: string;
  serialNumber: string;
  purchaseDate: string;
  installationDate: string;
  warrantyExpiry: string;
  department: string;
  location: string;
  supplierName: string;
  supplierContact: string;
  purchaseCost: string;
  condition: EquipmentCondition;
  status: EquipmentStatus;
  photoUrl: string;
  invoiceUrl: string;
  invoiceName: string;
  notes: string;
}

const emptyForm = (defaultDept: string, count: number): EquipmentFormState => ({
  equipmentCode: generateEquipmentCode(defaultDept, count),
  name: '',
  category: 'ICU equipment',
  manufacturer: '',
  modelNumber: '',
  serialNumber: '',
  purchaseDate: '',
  installationDate: '',
  warrantyExpiry: '',
  department: defaultDept,
  location: '',
  supplierName: '',
  supplierContact: '',
  purchaseCost: '',
  condition: 'Good',
  status: 'Operational',
  photoUrl: '',
  invoiceUrl: '',
  invoiceName: '',
  notes: '',
});

export function EquipmentPage() {
  const { organization, effectiveRole } = useAuth();
  const {
    equipment,
    departments,
    contracts,
    calibrations,
    maintenanceRecords,
    breakdowns,
    createOrgDoc,
    updateOrgDoc,
    deleteOrgDoc,
  } = useHospitalData();

  const canWrite = canManageAssets(effectiveRole);
  const canDelete = isAdminRole(effectiveRole);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [catFilter, setCatFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortField, setSortField] = useState<'name' | 'department' | 'purchaseCost' | 'equipmentCode'>('equipmentCode');
  const [sortAsc, setSortAsc] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Equipment | null>(null);
  const [form, setForm] = useState<EquipmentFormState>(() => emptyForm(departments[0]?.name || 'Intensive Care Unit (ICU)', 0));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [selectedItem, setSelectedItem] = useState<Equipment | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<Equipment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const deptNames = useMemo(() => {
    const set = new Set<string>(departments.map((d) => d.name));
    equipment.forEach((e) => set.add(e.department));
    if (set.size === 0) set.add('Intensive Care Unit (ICU)');
    return Array.from(set).sort();
  }, [departments, equipment]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = equipment.filter((item) => {
      if (deptFilter !== 'All' && item.department !== deptFilter) return false;
      if (catFilter !== 'All' && item.category !== catFilter) return false;
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.equipmentCode.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q) ||
        item.modelNumber.toLowerCase().includes(q) ||
        item.serialNumber.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'purchaseCost') {
        cmp = (a.purchaseCost || 0) - (b.purchaseCost || 0);
      } else {
        cmp = String(a[sortField] || '').localeCompare(String(b[sortField] || ''));
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [equipment, search, deptFilter, catFilter, statusFilter, sortField, sortAsc]);

  useEffect(() => {
    if (!selectedItem) {
      setQrDataUrl('');
      return;
    }
    const payload = JSON.stringify({
      hospital: organization?.name || 'MedComply 360',
      id: selectedItem.equipmentCode,
      name: selectedItem.name,
      serial: selectedItem.serialNumber,
      dept: selectedItem.department,
      location: selectedItem.location || '',
    });
    void QRCode.toDataURL(payload, { width: 220, margin: 1, color: { dark: '#0C1F3D', light: '#FFFFFF' } })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [selectedItem, organization?.name]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormError('');
    setForm(emptyForm(deptNames[0] || 'Intensive Care Unit (ICU)', equipment.length));
    setFormOpen(true);
  };

  const openEditModal = (item: Equipment) => {
    setEditingItem(item);
    setFormError('');
    setForm({
      equipmentCode: item.equipmentCode,
      name: item.name,
      category: item.category,
      manufacturer: item.manufacturer,
      modelNumber: item.modelNumber,
      serialNumber: item.serialNumber,
      purchaseDate: item.purchaseDate || '',
      installationDate: item.installationDate || '',
      warrantyExpiry: item.warrantyExpiry || '',
      department: item.department,
      location: item.location || '',
      supplierName: item.supplierName || '',
      supplierContact: item.supplierContact || '',
      purchaseCost: item.purchaseCost !== undefined ? String(item.purchaseCost) : '',
      condition: item.condition,
      status: item.status,
      photoUrl: item.photoUrl || '',
      invoiceUrl: item.invoiceUrl || '',
      invoiceName: item.invoiceName || '',
      notes: item.notes || '',
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        equipmentCode: form.equipmentCode.trim().slice(0, 60),
        name: form.name.trim().slice(0, 140),
        category: form.category,
        manufacturer: form.manufacturer.trim().slice(0, 120),
        modelNumber: form.modelNumber.trim().slice(0, 100),
        serialNumber: form.serialNumber.trim().slice(0, 100),
        purchaseDate: form.purchaseDate || undefined,
        installationDate: form.installationDate || undefined,
        warrantyExpiry: form.warrantyExpiry || undefined,
        department: form.department.trim().slice(0, 100),
        location: form.location.trim().slice(0, 140) || undefined,
        supplierName: form.supplierName.trim().slice(0, 140) || undefined,
        supplierContact: form.supplierContact.trim().slice(0, 120) || undefined,
        purchaseCost: form.purchaseCost ? Math.max(0, Number(form.purchaseCost)) : undefined,
        condition: form.condition,
        status: form.status,
        photoUrl: form.photoUrl || undefined,
        invoiceUrl: form.invoiceUrl || undefined,
        invoiceName: form.invoiceName || undefined,
        notes: form.notes.trim().slice(0, 2000) || undefined,
      };

      if (editingItem) {
        await updateOrgDoc('equipment', editingItem.id, payload, {
          action: 'EQUIPMENT_UPDATED',
          module: 'Biomedical Assets',
          details: `Updated equipment ${payload.equipmentCode} (${payload.name})`,
        });
      } else {
        await createOrgDoc('equipment', 'EQ', payload, {
          action: 'EQUIPMENT_REGISTERED',
          module: 'Biomedical Assets',
          details: `Registered new equipment ${payload.equipmentCode} (${payload.name}) in ${payload.department}`,
        });
      }
      setFormOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save equipment.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc('equipment', deleteTarget.id, {
        action: 'EQUIPMENT_DELETED',
        module: 'Biomedical Assets',
        details: `Deleted equipment ${deleteTarget.equipmentCode} (${deleteTarget.name})`,
      });
      if (selectedItem?.id === deleteTarget.id) setSelectedItem(null);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCSV = () => {
    exportToCSV(
      'medcomply_equipment_inventory',
      [
        'Equipment ID',
        'Name',
        'Category',
        'Manufacturer',
        'Model',
        'Serial Number',
        'Department',
        'Location',
        'Purchase Date',
        'Warranty Expiry',
        'Purchase Cost (INR)',
        'Condition',
        'Status',
      ],
      filtered.map((e) => [
        e.equipmentCode,
        e.name,
        e.category,
        e.manufacturer,
        e.modelNumber,
        e.serialNumber,
        e.department,
        e.location || '',
        e.purchaseDate || '',
        e.warrantyExpiry || '',
        e.purchaseCost || 0,
        e.condition,
        e.status,
      ])
    );
  };

  const handleExportPDF = () => {
    exportToPDF({
      title: 'Biomedical Equipment Inventory Register',
      subtitle: `Filtered view (${filtered.length} assets)`,
      organization,
      filename: 'medcomply_equipment_inventory',
      summaryMetrics: [
        { label: 'Total Assets', value: String(filtered.length) },
        { label: 'Operational', value: String(filtered.filter((e) => e.status === 'Operational').length) },
        { label: 'Under Maintenance', value: String(filtered.filter((e) => e.status === 'Under Maintenance').length) },
        {
          label: 'Total Asset Value',
          value: formatINR(filtered.reduce((acc, e) => acc + (e.purchaseCost || 0), 0)),
        },
      ],
      headers: ['ID', 'Equipment Name', 'Category', 'Manufacturer / Model', 'Serial No.', 'Department', 'Status'],
      rows: filtered.map((e) => [
        e.equipmentCode,
        e.name,
        e.category,
        `${e.manufacturer} ${e.modelNumber}`,
        e.serialNumber,
        e.department,
        e.status,
      ]),
    });
  };

  const handlePrintQR = () => {
    if (!selectedItem || !qrDataUrl.startsWith('data:image/png;base64,')) return;
    const printArea = document.createElement('iframe');
    printArea.style.position = 'fixed';
    printArea.style.right = '0';
    printArea.style.bottom = '0';
    printArea.style.width = '0';
    printArea.style.height = '0';
    printArea.style.border = '0';
    document.body.appendChild(printArea);
    const doc = printArea.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write('<!doctype html><html><head><title>Asset QR Tag</title></head><body></body></html>');
      doc.close();

      doc.title = `Asset Tag - ${selectedItem.equipmentCode}`;
      const style = doc.createElement('style');
      style.textContent =
        'body { font-family: Arial, sans-serif; padding: 20px; } ' +
        '.tag { border: 2px solid #0C1F3D; border-radius: 8px; padding: 16px; width: 320px; text-align: center; } ' +
        '.hosp { font-size: 12px; font-weight: bold; color: #0C1F3D; margin-bottom: 6px; } ' +
        '.code { font-family: monospace; font-size: 16px; font-weight: bold; margin: 8px 0 4px; } ' +
        '.meta { font-size: 11px; color: #334155; margin: 2px 0; }';
      doc.head.appendChild(style);

      const tag = doc.createElement('div');
      tag.className = 'tag';

      const hosp = doc.createElement('div');
      hosp.className = 'hosp';
      hosp.textContent = organization?.name || 'MedComply 360';
      tag.appendChild(hosp);

      const img = doc.createElement('img');
      img.src = qrDataUrl;
      img.width = 180;
      img.height = 180;
      img.alt = `QR code for ${selectedItem.equipmentCode}`;
      tag.appendChild(img);

      const code = doc.createElement('div');
      code.className = 'code';
      code.textContent = selectedItem.equipmentCode;
      tag.appendChild(code);

      const nameDiv = doc.createElement('div');
      nameDiv.className = 'meta';
      const strong = doc.createElement('strong');
      strong.textContent = selectedItem.name;
      nameDiv.appendChild(strong);
      tag.appendChild(nameDiv);

      const deptDiv = doc.createElement('div');
      deptDiv.className = 'meta';
      deptDiv.textContent = `${selectedItem.department}${selectedItem.location ? ` · ${selectedItem.location}` : ''}`;
      tag.appendChild(deptDiv);

      const serialDiv = doc.createElement('div');
      serialDiv.className = 'meta';
      serialDiv.textContent = `S/N: ${selectedItem.serialNumber}`;
      tag.appendChild(serialDiv);

      doc.body.appendChild(tag);
      printArea.contentWindow?.focus();
      printArea.contentWindow?.print();
      setTimeout(() => {
        if (printArea.parentNode) printArea.parentNode.removeChild(printArea);
      }, 1000);
    }
  };

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Biomedical Equipment Registry
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {equipment.length} registered devices · Asset tagging, QR codes, warranty &amp; lifecycle tracking
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Equipment
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, serial, model..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
        </div>

        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
        >
          <option value="All">All Departments</option>
          {deptNames.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
        >
          <option value="All">All Categories</option>
          {EQUIPMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
        >
          <option value="All">All Operational Statuses</option>
          {EQUIPMENT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Equipment Table */}
      <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {equipment.length === 0 ? 'No biomedical equipment registered yet' : 'No equipment matches your current filters'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {equipment.length === 0
                ? 'Start building your hospital biomedical asset register with auto-generated equipment IDs, serial numbers, warranty dates, and printable QR labels.'
                : 'Clear or adjust your search query, department, category, or status filter.'}
            </p>
            {equipment.length === 0 && canWrite && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Register First Equipment
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">
                    <button type="button" onClick={() => toggleSort('equipmentCode')} className="inline-flex items-center gap-1 cursor-pointer">
                      Equipment ID <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 cursor-pointer">
                      Equipment &amp; Model <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button type="button" onClick={() => toggleSort('department')} className="inline-flex items-center gap-1 cursor-pointer">
                      Department &amp; Location <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Serial No.</th>
                  <th className="py-3 px-4 text-right">
                    <button type="button" onClick={() => toggleSort('purchaseCost')} className="inline-flex items-center gap-1 cursor-pointer">
                      Cost <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0C1F3D] dark:text-teal-300 whitespace-nowrap">
                      {item.equipmentCode}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.manufacturer} · {item.modelNumber} · {item.category}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-800 dark:text-slate-200">{item.department}</p>
                      {item.location && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.location}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {item.serialNumber}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {item.purchaseCost ? formatINR(item.purchaseCost) : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={item.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          title="View details & QR code"
                          className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            title="Edit equipment"
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            title="Delete equipment"
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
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

      {/* Add / Edit Equipment Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingItem ? `Edit Equipment — ${editingItem.equipmentCode}` : 'Register Biomedical Equipment'}
        subtitle="Enter complete biomedical asset specifications for compliance and lifecycle tracking."
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Equipment ID *
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={form.equipmentCode}
                  onChange={(e) => setForm({ ...form, equipmentCode: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                {!editingItem && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        equipmentCode: generateEquipmentCode(form.department, equipment.length),
                      })
                    }
                    className="px-2.5 py-2 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Equipment Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., ICU Mechanical Ventilator"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category *
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as EquipmentCategory })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {EQUIPMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Manufacturer *
              </label>
              <input
                type="text"
                required
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                placeholder="e.g., Dräger / GE / Philips"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Model Number *
              </label>
              <input
                type="text"
                required
                value={form.modelNumber}
                onChange={(e) => setForm({ ...form, modelNumber: e.target.value })}
                placeholder="Evita V600"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Serial Number *
              </label>
              <input
                type="text"
                required
                value={form.serialNumber}
                onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
                placeholder="SN-8842109"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Department *
              </label>
              <select
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {deptNames.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Exact Location / Room
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="ICU Bed 4 / OT-2"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Purchase Date
              </label>
              <input
                type="date"
                value={form.purchaseDate}
                onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Installation Date
              </label>
              <input
                type="date"
                value={form.installationDate}
                onChange={(e) => setForm({ ...form, installationDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Warranty Expiry
              </label>
              <input
                type="date"
                value={form.warrantyExpiry}
                onChange={(e) => setForm({ ...form, warrantyExpiry: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Supplier / Vendor Name
              </label>
              <input
                type="text"
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                placeholder="MedTech Solutions India Pvt Ltd"
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Supplier Contact
              </label>
              <input
                type="text"
                value={form.supplierContact}
                onChange={(e) => setForm({ ...form, supplierContact: e.target.value })}
                placeholder="+91 98... / support@..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Purchase Cost (INR)
              </label>
              <input
                type="number"
                min={0}
                value={form.purchaseCost}
                onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })}
                placeholder="450000"
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Equipment Condition *
              </label>
              <select
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value as EquipmentCondition })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {EQUIPMENT_CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Current Operational Status *
              </label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as EquipmentStatus })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {EQUIPMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {organization?.id && (
            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <FileUploader
                orgId={organization.id}
                moduleFolder="equipment_photos"
                label="Equipment Photograph"
                accept="image/jpeg,image/png,image/webp"
                currentUrl={form.photoUrl}
                currentFileName={form.photoUrl ? 'Equipment photo uploaded' : undefined}
                onUploaded={(res) => setForm({ ...form, photoUrl: res.url })}
                onClear={() => setForm({ ...form, photoUrl: '' })}
              />
              <FileUploader
                orgId={organization.id}
                moduleFolder="purchase_invoices"
                label="Purchase Invoice (PDF / Image)"
                accept="application/pdf,image/jpeg,image/png"
                currentUrl={form.invoiceUrl}
                currentFileName={form.invoiceName}
                onUploaded={(res) =>
                  setForm({ ...form, invoiceUrl: res.url, invoiceName: res.fileName })
                }
                onClear={() => setForm({ ...form, invoiceUrl: '', invoiceName: '' })}
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Technical Notes
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Accessories, voltage requirements, OEM service remarks..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : editingItem ? 'Save Changes' : 'Register Equipment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Equipment Detail & Printable QR Code Modal */}
      <Modal
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem ? `${selectedItem.name} (${selectedItem.equipmentCode})` : ''}
        subtitle={
          selectedItem
            ? `${selectedItem.category} · ${selectedItem.department}${selectedItem.location ? ` · ${selectedItem.location}` : ''}`
            : ''
        }
        size="xl"
      >
        {selectedItem && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-3 gap-6">
              {/* Specifications */}
              <div className="md:col-span-2 grid sm:grid-cols-2 gap-3 text-xs">
                <DetailRow label="Manufacturer" value={selectedItem.manufacturer} />
                <DetailRow label="Model Number" value={selectedItem.modelNumber} />
                <DetailRow label="Serial Number" value={selectedItem.serialNumber} mono />
                <DetailRow label="Operational Status" value={<StatusText status={selectedItem.status} />} />
                <DetailRow label="Condition" value={<StatusText status={selectedItem.condition} />} />
                <DetailRow label="Purchase Cost" value={selectedItem.purchaseCost ? formatINR(selectedItem.purchaseCost) : '—'} mono />
                <DetailRow label="Purchase Date" value={formatDate(selectedItem.purchaseDate)} />
                <DetailRow label="Installation Date" value={formatDate(selectedItem.installationDate)} />
                <DetailRow label="Warranty Expiry" value={formatDate(selectedItem.warrantyExpiry)} />
                <DetailRow label="Supplier" value={selectedItem.supplierName || '—'} />
                <DetailRow label="Supplier Contact" value={selectedItem.supplierContact || '—'} />
                <DetailRow
                  label="Purchase Invoice"
                  value={
                    selectedItem.invoiceUrl ? (
                      <a
                        href={selectedItem.invoiceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-700 dark:text-teal-400 underline"
                      >
                        {selectedItem.invoiceName || 'View Invoice'}
                      </a>
                    ) : (
                      'Not uploaded'
                    )
                  }
                />
              </div>

              {/* QR Asset Label Card */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col items-center justify-between text-center bg-slate-50/70 dark:bg-slate-900/50">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <QrCode className="w-4 h-4 text-teal-600" />
                  Biomedical Asset QR Tag
                </div>
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for ${selectedItem.equipmentCode}`}
                    className="w-40 h-40 my-3 rounded bg-white p-1.5 border border-slate-200"
                  />
                ) : (
                  <div className="w-40 h-40 my-3 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                )}
                <p className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                  {selectedItem.equipmentCode}
                </p>
                <div className="mt-3 flex items-center gap-2 w-full">
                  <button
                    type="button"
                    onClick={handlePrintQR}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0C1F3D] dark:bg-teal-600 rounded-lg hover:opacity-90 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                  {qrDataUrl && (
                    <a
                      href={qrDataUrl}
                      download={`${selectedItem.equipmentCode}_QR.png`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PNG
                    </a>
                  )}
                </div>
              </div>
            </div>

            {selectedItem.photoUrl && (
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Equipment Photograph
                </p>
                <img
                  src={selectedItem.photoUrl}
                  alt={selectedItem.name}
                  referrerPolicy="no-referrer"
                  className="max-h-56 rounded-lg border border-slate-200 dark:border-slate-800 object-cover"
                />
              </div>
            )}

            {/* Linked Lifecycle History */}
            <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                  AMC / CMC Contracts ({contracts.filter((c) => c.equipmentId === selectedItem.id).length})
                </p>
                {contracts.filter((c) => c.equipmentId === selectedItem.id).slice(0, 3).map((c) => (
                  <p key={c.id} className="text-slate-600 dark:text-slate-400">
                    {c.contractType} #{c.contractNumber} · Exp {formatDate(c.expiryDate)}
                  </p>
                ))}
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                  Calibrations ({calibrations.filter((c) => c.equipmentId === selectedItem.id).length})
                </p>
                {calibrations.filter((c) => c.equipmentId === selectedItem.id).slice(0, 3).map((c) => (
                  <p key={c.id} className="text-slate-600 dark:text-slate-400">
                    {formatDate(c.calibrationDate)} · Due {formatDate(c.nextDueDate)}
                  </p>
                ))}
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                  Service &amp; Breakdowns ({maintenanceRecords.filter((m) => m.equipmentId === selectedItem.id).length + breakdowns.filter((b) => b.equipmentId === selectedItem.id).length})
                </p>
                {maintenanceRecords.filter((m) => m.equipmentId === selectedItem.id).slice(0, 2).map((m) => (
                  <p key={m.id} className="text-slate-600 dark:text-slate-400">
                    PM {formatDate(m.performedDate)} · {formatINR(m.cost)}
                  </p>
                ))}
                {breakdowns.filter((b) => b.equipmentId === selectedItem.id).slice(0, 2).map((b) => (
                  <p key={b.id} className="text-red-700 dark:text-red-400">
                    {b.ticketNumber} · {b.status}
                  </p>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Delete Equipment Record"
        message={`Are you sure you want to permanently remove "${deleteTarget?.name}" (${deleteTarget?.equipmentCode}) from your biomedical asset registry? This action is recorded in the hospital audit log.`}
      />
    </div>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="py-1.5 border-b border-slate-100 dark:border-slate-800/70">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
      <div className={`text-xs font-medium text-slate-900 dark:text-slate-100 mt-0.5 ${mono ? 'font-mono tabular-nums' : ''}`}>
        {value}
      </div>
    </div>
  );
}
