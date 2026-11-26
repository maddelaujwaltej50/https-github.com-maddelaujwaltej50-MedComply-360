import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  RefreshCw,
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
  daysUntil,
  exportToCSV,
  exportToPDF,
  formatDate,
  formatINR,
  getContractAlertTier,
} from '../lib/utils';
import {
  canManageAssets,
  isAdminRole,
  type Contract,
  type ContractStatus,
  type ContractType,
  type ServiceFrequency,
  type Vendor,
} from '../types';

export function ContractsPage() {
  const { organization, effectiveRole } = useAuth();
  const { contracts, vendors, equipment, createOrgDoc, updateOrgDoc, deleteOrgDoc } = useHospitalData();

  const canWrite = canManageAssets(effectiveRole);
  const canDelete = isAdminRole(effectiveRole);

  const [tab, setTab] = useState<'contracts' | 'vendors'>('contracts');
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | 'expiring90' | 'expiring30' | 'expired'>('all');

  // Contract modal
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<Contract | null>(null);
  const [cForm, setCForm] = useState({
    contractNumber: '',
    contractType: 'AMC' as ContractType,
    equipmentId: '',
    vendorName: '',
    vendorContact: '',
    vendorEmail: '',
    startDate: new Date().toISOString().slice(0, 10),
    expiryDate: '',
    contractValue: '',
    serviceFrequency: 'Quarterly' as ServiceFrequency,
    status: 'Active' as ContractStatus,
    documentUrl: '',
    documentName: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Vendor modal
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [vForm, setVForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    gstNumber: '',
    serviceTypes: '',
    address: '',
  });

  const [deleteTarget, setDeleteTarget] = useState<{ type: 'contracts' | 'vendors'; id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const expiryAlerts = useMemo(() => {
    const active = contracts.filter((c) => c.status !== 'Cancelled' && c.status !== 'Renewed');
    return {
      expired: active.filter((c) => {
        const d = daysUntil(c.expiryDate);
        return d !== null && d < 0;
      }).length,
      d7: active.filter((c) => {
        const d = daysUntil(c.expiryDate);
        return d !== null && d >= 0 && d <= 7;
      }).length,
      d30: active.filter((c) => {
        const d = daysUntil(c.expiryDate);
        return d !== null && d > 7 && d <= 30;
      }).length,
      d60: active.filter((c) => {
        const d = daysUntil(c.expiryDate);
        return d !== null && d > 30 && d <= 60;
      }).length,
      d90: active.filter((c) => {
        const d = daysUntil(c.expiryDate);
        return d !== null && d > 60 && d <= 90;
      }).length,
    };
  }, [contracts]);

  const filteredContracts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contracts.filter((c) => {
      const d = daysUntil(c.expiryDate);
      if (tierFilter === 'expired' && !(d !== null && d < 0 && c.status !== 'Renewed' && c.status !== 'Cancelled')) {
        return false;
      }
      if (tierFilter === 'expiring30' && !(d !== null && d >= 0 && d <= 30 && c.status === 'Active')) {
        return false;
      }
      if (tierFilter === 'expiring90' && !(d !== null && d >= 0 && d <= 90 && c.status === 'Active')) {
        return false;
      }
      if (!q) return true;
      return (
        c.contractNumber.toLowerCase().includes(q) ||
        c.equipmentName.toLowerCase().includes(q) ||
        c.vendorName.toLowerCase().includes(q) ||
        c.contractType.toLowerCase().includes(q)
      );
    });
  }, [contracts, search, tierFilter]);

  const openNewContract = () => {
    setEditingContract(null);
    setFormError('');
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    setCForm({
      contractNumber: `AMC-${new Date().getFullYear()}-${String(contracts.length + 1).padStart(3, '0')}`,
      contractType: 'AMC',
      equipmentId: equipment[0]?.id || '',
      vendorName: vendors[0]?.name || '',
      vendorContact: vendors[0]?.phone || '',
      vendorEmail: vendors[0]?.email || '',
      startDate: new Date().toISOString().slice(0, 10),
      expiryDate: nextYear.toISOString().slice(0, 10),
      contractValue: '',
      serviceFrequency: 'Quarterly',
      status: 'Active',
      documentUrl: '',
      documentName: '',
      notes: '',
    });
    setContractModalOpen(true);
  };

  const openEditContract = (c: Contract) => {
    setEditingContract(c);
    setFormError('');
    setCForm({
      contractNumber: c.contractNumber,
      contractType: c.contractType,
      equipmentId: c.equipmentId,
      vendorName: c.vendorName,
      vendorContact: c.vendorContact || '',
      vendorEmail: c.vendorEmail || '',
      startDate: c.startDate,
      expiryDate: c.expiryDate,
      contractValue: String(c.contractValue),
      serviceFrequency: c.serviceFrequency,
      status: c.status,
      documentUrl: c.documentUrl || '',
      documentName: c.documentName || '',
      notes: c.notes || '',
    });
    setContractModalOpen(true);
  };

  const handleRenewContract = async (c: Contract) => {
    setSaving(true);
    try {
      await updateOrgDoc('contracts', c.id, { status: 'Renewed' }, {
        action: 'CONTRACT_RENEWED',
        module: 'AMC/CMC Contracts',
        details: `Marked ${c.contractNumber} as Renewed`,
      });
      const newStart = c.expiryDate;
      const exp = new Date(c.expiryDate);
      exp.setFullYear((Number.isNaN(exp.getTime()) ? new Date().getFullYear() : exp.getFullYear()) + 1);
      await createOrgDoc(
        'contracts',
        'CON',
        {
          contractNumber: `${c.contractNumber}-R`,
          contractType: c.contractType,
          equipmentId: c.equipmentId,
          equipmentName: c.equipmentName,
          equipmentCode: c.equipmentCode,
          vendorName: c.vendorName,
          vendorContact: c.vendorContact,
          vendorEmail: c.vendorEmail,
          startDate: newStart,
          expiryDate: exp.toISOString().slice(0, 10),
          contractValue: c.contractValue,
          serviceFrequency: c.serviceFrequency,
          status: 'Active',
          notes: `Renewed from ${c.contractNumber}`,
        },
        {
          action: 'CONTRACT_CREATED',
          module: 'AMC/CMC Contracts',
          details: `Created renewed contract ${c.contractNumber}-R for ${c.equipmentName}`,
        }
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const eq = equipment.find((item) => item.id === cForm.equipmentId);
    if (!eq) {
      setFormError('Select a registered biomedical equipment item before saving a contract.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        contractNumber: cForm.contractNumber.trim().slice(0, 80),
        contractType: cForm.contractType,
        equipmentId: eq.id,
        equipmentName: eq.name,
        equipmentCode: eq.equipmentCode,
        vendorName: cForm.vendorName.trim().slice(0, 140),
        vendorContact: cForm.vendorContact.trim().slice(0, 120) || undefined,
        vendorEmail: cForm.vendorEmail.trim().slice(0, 140) || undefined,
        startDate: cForm.startDate,
        expiryDate: cForm.expiryDate,
        contractValue: Math.max(0, Number(cForm.contractValue) || 0),
        serviceFrequency: cForm.serviceFrequency,
        status: cForm.status,
        documentUrl: cForm.documentUrl || undefined,
        documentName: cForm.documentName || undefined,
        notes: cForm.notes.trim().slice(0, 1500) || undefined,
      };
      if (editingContract) {
        await updateOrgDoc('contracts', editingContract.id, payload, {
          action: 'CONTRACT_UPDATED',
          module: 'AMC/CMC Contracts',
          details: `Updated ${payload.contractType} contract ${payload.contractNumber}`,
        });
      } else {
        await createOrgDoc('contracts', 'CON', payload, {
          action: 'CONTRACT_CREATED',
          module: 'AMC/CMC Contracts',
          details: `Registered ${payload.contractType} contract ${payload.contractNumber} for ${eq.name}`,
        });
      }
      setContractModalOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save contract.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: vForm.name.trim().slice(0, 140),
        contactPerson: vForm.contactPerson.trim().slice(0, 100) || undefined,
        phone: vForm.phone.trim().slice(0, 30) || undefined,
        email: vForm.email.trim().slice(0, 140) || undefined,
        gstNumber: vForm.gstNumber.trim().slice(0, 40) || undefined,
        serviceTypes: vForm.serviceTypes.trim().slice(0, 200) || undefined,
        address: vForm.address.trim().slice(0, 300) || undefined,
      };
      if (editingVendor) {
        await updateOrgDoc('vendors', editingVendor.id, payload, {
          action: 'VENDOR_UPDATED',
          module: 'Vendors',
          details: `Updated vendor ${payload.name}`,
        });
      } else {
        await createOrgDoc('vendors', 'VEN', payload, {
          action: 'VENDOR_CREATED',
          module: 'Vendors',
          details: `Added biomedical vendor ${payload.name}`,
        });
      }
      setVendorModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrgDoc(deleteTarget.type, deleteTarget.id, {
        action: deleteTarget.type === 'contracts' ? 'CONTRACT_DELETED' : 'VENDOR_DELETED',
        module: 'AMC/CMC Contracts',
        details: `Deleted ${deleteTarget.name}`,
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportContractsCSV = () => {
    exportToCSV(
      'medcomply_amc_cmc_contracts',
      ['Contract No', 'Type', 'Equipment', 'Vendor', 'Start Date', 'Expiry Date', 'Value (INR)', 'Frequency', 'Status'],
      filteredContracts.map((c) => [
        c.contractNumber,
        c.contractType,
        c.equipmentName,
        c.vendorName,
        c.startDate,
        c.expiryDate,
        c.contractValue,
        c.serviceFrequency,
        c.status,
      ])
    );
  };

  const handleExportContractsPDF = () => {
    exportToPDF({
      title: 'AMC / CMC Service Contract Register',
      organization,
      filename: 'medcomply_amc_cmc_contracts',
      summaryMetrics: [
        { label: 'Total Contracts', value: String(filteredContracts.length) },
        { label: 'Expired', value: String(expiryAlerts.expired) },
        { label: 'Expiring ≤30d', value: String(expiryAlerts.d7 + expiryAlerts.d30) },
        {
          label: 'Active Value',
          value: formatINR(
            filteredContracts
              .filter((c) => c.status === 'Active')
              .reduce((acc, c) => acc + c.contractValue, 0)
          ),
        },
      ],
      headers: ['Contract No.', 'Type', 'Equipment', 'Vendor', 'Start', 'Expiry', 'Value', 'Status'],
      rows: filteredContracts.map((c) => [
        c.contractNumber,
        c.contractType,
        c.equipmentName,
        c.vendorName,
        formatDate(c.startDate),
        formatDate(c.expiryDate),
        formatINR(c.contractValue),
        c.status,
      ]),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            AMC &amp; CMC Contract Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track annual &amp; comprehensive maintenance contracts with automated 90 / 60 / 30 / 7-day expiry tiers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('contracts')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === 'contracts'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Contracts ({contracts.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('vendors')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === 'vendors'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Vendors ({vendors.length})
            </button>
          </div>

          {tab === 'contracts' && (
            <>
              <button
                type="button"
                onClick={handleExportContractsCSV}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={handleExportContractsPDF}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" /> PDF
              </button>
              {canWrite && (
                <button
                  type="button"
                  onClick={openNewContract}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" /> Register Contract
                </button>
              )}
            </>
          )}

          {tab === 'vendors' && canWrite && (
            <button
              type="button"
              onClick={() => {
                setEditingVendor(null);
                setVForm({
                  name: '',
                  contactPerson: '',
                  phone: '',
                  email: '',
                  gstNumber: '',
                  serviceTypes: '',
                  address: '',
                });
                setVendorModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Add Vendor
            </button>
          )}
        </div>
      </div>

      {tab === 'contracts' ? (
        <>
          {/* Automated 90 / 60 / 30 / 7-Day Expiry Alert Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <AlertTierTile label="Expired" count={expiryAlerts.expired} tone="danger" />
            <AlertTierTile label="Expiring ≤ 7 Days" count={expiryAlerts.d7} tone="danger" />
            <AlertTierTile label="Expiring 8–30 Days" count={expiryAlerts.d30} tone="warning" />
            <AlertTierTile label="Expiring 31–60 Days" count={expiryAlerts.d60} tone="warning" />
            <AlertTierTile label="Expiring 61–90 Days" count={expiryAlerts.d90} tone="info" />
          </div>

          {/* Search & Tier Filter */}
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row gap-3 justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search contract number, equipment, vendor..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg overflow-x-auto">
              {[
                { id: 'all', label: 'All' },
                { id: 'expired', label: 'Expired' },
                { id: 'expiring30', label: 'Due ≤30d' },
                { id: 'expiring90', label: 'Due ≤90d' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTierFilter(opt.id as typeof tierFilter)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    tierFilter === opt.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Contracts Table */}
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {filteredContracts.length === 0 ? (
              <div className="py-16 px-6 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No AMC/CMC contracts recorded
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Link annual or comprehensive maintenance contracts to your registered medical equipment to activate automated 90, 60, 30, and 7-day renewal alerts.
                </p>
                {canWrite && (
                  <button
                    type="button"
                    onClick={openNewContract}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Register First Contract
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">Contract</th>
                      <th className="py-3 px-4">Equipment</th>
                      <th className="py-3 px-4">Vendor</th>
                      <th className="py-3 px-4">Validity &amp; Renewal Alert</th>
                      <th className="py-3 px-4 text-right">Value</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredContracts.map((c) => {
                      const tier = getContractAlertTier(c.expiryDate, c.status);
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {c.contractNumber}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {c.contractType} · {c.serviceFrequency}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {c.equipmentName}
                            </p>
                            {c.equipmentCode && (
                              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                {c.equipmentCode}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-slate-800 dark:text-slate-200">{c.vendorName}</p>
                            {c.vendorContact && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {c.vendorContact}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                              {formatDate(c.startDate)} → {formatDate(c.expiryDate)}
                            </p>
                            <p
                              className={`text-[11px] font-semibold mt-0.5 ${
                                tier.severity === 'critical'
                                  ? 'text-red-600 dark:text-red-400'
                                  : tier.severity === 'warning'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : tier.severity === 'info'
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {tier.label}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {formatINR(c.contractValue)}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText status={c.status} />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {c.documentUrl && (
                                <a
                                  href={c.documentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="View contract document"
                                  className="p-1.5 rounded-md text-teal-700 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <FileText className="w-4 h-4" />
                                </a>
                              )}
                              {canWrite && c.status !== 'Renewed' && c.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleRenewContract(c)}
                                  title="Renew contract for 1 year"
                                  className="p-1.5 rounded-md text-slate-500 hover:text-teal-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <RefreshCw className="w-4 h-4" />
                                </button>
                              )}
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => openEditContract(c)}
                                  title="Edit contract"
                                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'contracts',
                                      id: c.id,
                                      name: c.contractNumber,
                                    })
                                  }
                                  title="Delete contract"
                                  className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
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
        </>
      ) : (
        /* Vendors Directory Tab */
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {vendors.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No biomedical service vendors added yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Maintain your OEM and third-party AMC/CMC vendor contacts and GST details here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Vendor Name</th>
                    <th className="py-3 px-4">Contact Person</th>
                    <th className="py-3 px-4">Phone / Email</th>
                    <th className="py-3 px-4">Service Scope</th>
                    <th className="py-3 px-4">GSTIN</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {vendors.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {v.name}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {v.contactPerson || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        <div>{v.phone || '—'}</div>
                        <div className="text-[11px] text-slate-500">{v.email || ''}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {v.serviceTypes || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                        {v.gstNumber || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVendor(v);
                              setVForm({
                                name: v.name,
                                contactPerson: v.contactPerson || '',
                                phone: v.phone || '',
                                email: v.email || '',
                                gstNumber: v.gstNumber || '',
                                serviceTypes: v.serviceTypes || '',
                                address: v.address || '',
                              });
                              setVendorModalOpen(true);
                            }}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'vendors', id: v.id, name: v.name })}
                            className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Register / Edit Contract Modal */}
      <Modal
        open={contractModalOpen}
        onClose={() => setContractModalOpen(false)}
        title={editingContract ? 'Edit AMC / CMC Contract' : 'Register AMC / CMC Contract'}
        size="lg"
      >
        <form onSubmit={handleSaveContract} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          {equipment.length === 0 && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Register at least one medical equipment item in Biomedical Assets before creating a contract.
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Contract Number *
              </label>
              <input
                type="text"
                required
                value={cForm.contractNumber}
                onChange={(e) => setCForm({ ...cForm, contractNumber: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Contract Type *
              </label>
              <select
                value={cForm.contractType}
                onChange={(e) => setCForm({ ...cForm, contractType: e.target.value as ContractType })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="AMC">AMC (Annual Maintenance Contract)</option>
                <option value="CMC">CMC (Comprehensive Maintenance Contract)</option>
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Covered Medical Equipment *
              </label>
              <select
                required
                value={cForm.equipmentId}
                onChange={(e) => setCForm({ ...cForm, equipmentId: e.target.value })}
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
                Vendor Name *
              </label>
              <input
                type="text"
                required
                list="vendor-suggestions"
                value={cForm.vendorName}
                onChange={(e) => setCForm({ ...cForm, vendorName: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
              <datalist id="vendor-suggestions">
                {vendors.map((v) => (
                  <option key={v.id} value={v.name} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Vendor Contact Phone
              </label>
              <input
                type="text"
                value={cForm.vendorContact}
                onChange={(e) => setCForm({ ...cForm, vendorContact: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Start Date *
              </label>
              <input
                type="date"
                required
                value={cForm.startDate}
                onChange={(e) => setCForm({ ...cForm, startDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Expiry Date *
              </label>
              <input
                type="date"
                required
                value={cForm.expiryDate}
                onChange={(e) => setCForm({ ...cForm, expiryDate: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Contract Value (INR) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={cForm.contractValue}
                onChange={(e) => setCForm({ ...cForm, contractValue: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Service Visit Frequency *
              </label>
              <select
                value={cForm.serviceFrequency}
                onChange={(e) => setCForm({ ...cForm, serviceFrequency: e.target.value as ServiceFrequency })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Monthly">Monthly</option>
                <option value="Quarterly">Quarterly</option>
                <option value="Half-Yearly">Half-Yearly</option>
                <option value="Annual">Annual</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Contract Status
              </label>
              <select
                value={cForm.status}
                onChange={(e) => setCForm({ ...cForm, status: e.target.value as ContractStatus })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Active">Active</option>
                <option value="Renewed">Renewed</option>
                <option value="Expired">Expired</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {organization?.id && (
            <FileUploader
              orgId={organization.id}
              moduleFolder="contracts"
              label="Signed AMC / CMC Agreement Document"
              accept="application/pdf,image/*"
              currentUrl={cForm.documentUrl}
              currentFileName={cForm.documentName}
              onUploaded={(res) => setCForm({ ...cForm, documentUrl: res.url, documentName: res.fileName })}
              onClear={() => setCForm({ ...cForm, documentUrl: '', documentName: '' })}
            />
          )}

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setContractModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || equipment.length === 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : editingContract ? 'Update Contract' : 'Save Contract'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Vendor Modal */}
      <Modal
        open={vendorModalOpen}
        onClose={() => setVendorModalOpen(false)}
        title={editingVendor ? 'Edit Vendor' : 'Add Service Vendor'}
        size="md"
      >
        <form onSubmit={handleSaveVendor} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Vendor / OEM Name *
            </label>
            <input
              type="text"
              required
              value={vForm.name}
              onChange={(e) => setVForm({ ...vForm, name: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Contact Person
              </label>
              <input
                type="text"
                value={vForm.contactPerson}
                onChange={(e) => setVForm({ ...vForm, contactPerson: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Phone
              </label>
              <input
                type="text"
                value={vForm.phone}
                onChange={(e) => setVForm({ ...vForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email
              </label>
              <input
                type="email"
                value={vForm.email}
                onChange={(e) => setVForm({ ...vForm, email: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                GST Number
              </label>
              <input
                type="text"
                value={vForm.gstNumber}
                onChange={(e) => setVForm({ ...vForm, gstNumber: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Service Specializations
            </label>
            <input
              type="text"
              value={vForm.serviceTypes}
              onChange={(e) => setVForm({ ...vForm, serviceTypes: e.target.value })}
              placeholder="ICU Ventilators, Imaging, Calibration"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setVendorModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Vendor'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        busy={deleting}
        title="Confirm Deletion"
        message={`Remove ${deleteTarget?.name} permanently from hospital records?`}
      />
    </div>
  );
}

function AlertTierTile({
  label,
  count,
  tone,
}: {
  label: string;
  count: number;
  tone: 'danger' | 'warning' | 'info';
}) {
  const color =
    count === 0
      ? 'text-slate-900 dark:text-slate-100'
      : tone === 'danger'
        ? 'text-red-600 dark:text-red-400'
        : tone === 'warning'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-teal-700 dark:text-teal-400';

  return (
    <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${color}`}>{count}</p>
    </div>
  );
}
