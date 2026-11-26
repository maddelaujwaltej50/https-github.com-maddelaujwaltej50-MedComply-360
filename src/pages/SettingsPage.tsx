import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  Download,
  History,
  Landmark,
  Plus,
  Shield,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { exportToPDF, generateInviteCode, stripUndefined } from '../lib/utils';
import {
  canViewAuditLogs,
  FACILITY_SECTORS,
  FACILITY_TYPES,
  GOVT_PORTAL_STATUSES,
  INVITABLE_ROLES,
  isAdminRole,
  USER_ROLES,
  type FacilitySector,
  type FacilityType,
  type GovtPortalStatus,
  type UserRole,
} from '../types';

export function SettingsPage() {
  const {
    firebaseUser,
    organization,
    profile,
    effectiveRole,
    isDemoMode,
    updateDemoOrganization,
    eraseCurrentOrganization,
    updateUserProfile,
  } = useAuth();
  const {
    equipment,
    contracts,
    calibrations,
    complianceTasks,
    departments,
    members,
    invitations,
    auditLogs,
    createOrgDoc,
    deleteOrgDoc,
    updateDemoMember,
    createDemoInvite,
    logAudit,
  } = useHospitalData();

  const isAdmin = isAdminRole(effectiveRole);
  const showAudit = canViewAuditLogs(effectiveRole);
  const currentUid = isDemoMode ? profile?.uid : firebaseUser?.uid;

  const [tab, setTab] = useState<'hospital' | 'team' | 'departments' | 'profile' | 'audit'>('hospital');
  const [copiedKey, setCopiedKey] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [eraseModalOpen, setEraseModalOpen] = useState(false);
  const [erasing, setErasing] = useState(false);

  // Hospital Profile Form
  const [orgForm, setOrgForm] = useState({
    name: organization?.name || '',
    facilityType: (organization?.facilityType || 'Multi-Specialty Hospital') as FacilityType,
    sector: (organization?.sector || 'Private') as FacilitySector,
    govtAccessEnabled: Boolean(organization?.govtAccessEnabled),
    abdmHfrId: organization?.abdmHfrId || '',
    pmjayEmpanelmentId: organization?.pmjayEmpanelmentId || '',
    govtDepartment: organization?.govtDepartment || '',
    govtPortalStatus: (organization?.govtPortalStatus || 'Not Linked') as GovtPortalStatus,
    registrationNumber: organization?.registrationNumber || '',
    nabhRefNumber: organization?.nabhRefNumber || '',
    city: organization?.city || '',
    state: organization?.state || '',
    address: organization?.address || '',
    phone: organization?.phone || '',
    email: organization?.email || '',
    bedCount: String(organization?.bedCount ?? 0),
  });

  // Personal Profile Form
  const [userForm, setUserForm] = useState({
    displayName: profile?.displayName || '',
    phone: profile?.phone || '',
    department: profile?.department || '',
    designation: profile?.designation || '',
  });

  useEffect(() => {
    if (!organization) return;
    setOrgForm({
      name: organization.name || '',
      facilityType: (organization.facilityType || 'Multi-Specialty Hospital') as FacilityType,
      sector: (organization.sector || (organization.facilityType === 'Government Hospital' ? 'Government / Public' : 'Private')) as FacilitySector,
      govtAccessEnabled: Boolean(organization.govtAccessEnabled),
      abdmHfrId: organization.abdmHfrId || '',
      pmjayEmpanelmentId: organization.pmjayEmpanelmentId || '',
      govtDepartment: organization.govtDepartment || '',
      govtPortalStatus: (organization.govtPortalStatus || 'Not Linked') as GovtPortalStatus,
      registrationNumber: organization.registrationNumber || '',
      nabhRefNumber: organization.nabhRefNumber || '',
      city: organization.city || '',
      state: organization.state || '',
      address: organization.address || '',
      phone: organization.phone || '',
      email: organization.email || '',
      bedCount: String(organization.bedCount ?? 0),
    });
  }, [organization]);

  useEffect(() => {
    if (!profile) return;
    setUserForm({
      displayName: profile.displayName || '',
      phone: profile.phone || '',
      department: profile.department || '',
      designation: profile.designation || '',
    });
  }, [profile]);

  // Invite Staff Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<UserRole, 'Super Administrator'>>('Biomedical Engineer');
  const [inviteDept, setInviteDept] = useState(departments[0]?.name || 'Biomedical Engineering');

  // New Department Form
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptFloor, setDeptFloor] = useState('');
  const [deptHead, setDeptHead] = useState('');

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleFacilityTypeChange = (nextType: FacilityType) => {
    setOrgForm((prev) => ({
      ...prev,
      facilityType: nextType,
      sector: nextType === 'Government Hospital' ? 'Government / Public' : prev.sector,
      govtAccessEnabled: nextType === 'Government Hospital' ? true : prev.govtAccessEnabled,
      govtPortalStatus:
        nextType === 'Government Hospital' && prev.govtPortalStatus === 'Not Linked'
          ? 'Application Submitted'
          : prev.govtPortalStatus,
    }));
  };

  const handleSaveHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization?.id || !isAdmin) return;
    setBusy(true);
    setStatusMsg('');

    const payload = {
      name: orgForm.name.trim().slice(0, 140),
      facilityType: orgForm.facilityType,
      sector: orgForm.sector,
      govtAccessEnabled: orgForm.govtAccessEnabled,
      abdmHfrId: orgForm.govtAccessEnabled ? orgForm.abdmHfrId.trim().slice(0, 80) : '',
      pmjayEmpanelmentId: orgForm.govtAccessEnabled ? orgForm.pmjayEmpanelmentId.trim().slice(0, 80) : '',
      govtDepartment: orgForm.govtAccessEnabled ? orgForm.govtDepartment.trim().slice(0, 120) : '',
      govtPortalStatus: orgForm.govtAccessEnabled
        ? orgForm.govtPortalStatus === 'Not Linked'
          ? orgForm.abdmHfrId || orgForm.pmjayEmpanelmentId
            ? 'Verified & Connected'
            : 'Application Submitted'
          : orgForm.govtPortalStatus
        : ('Not Linked' as GovtPortalStatus),
      registrationNumber: orgForm.registrationNumber.trim().slice(0, 80),
      nabhRefNumber: orgForm.nabhRefNumber.trim().slice(0, 80),
      city: orgForm.city.trim().slice(0, 80),
      state: orgForm.state.trim().slice(0, 80),
      address: orgForm.address.trim().slice(0, 300),
      phone: orgForm.phone.trim().slice(0, 30),
      email: orgForm.email.trim().slice(0, 120),
      bedCount: Math.max(0, Number(orgForm.bedCount) || 0),
    };

    try {
      if (isDemoMode) {
        updateDemoOrganization(payload);
        void logAudit('HOSPITAL_UPDATED', 'Organization', `Updated hospital profile for ${payload.name}`);
        setStatusMsg('Hospital details and government access configuration updated (Demo Mode).');
        return;
      }

      await updateDoc(
        doc(db, 'organizations', organization.id),
        stripUndefined({
          ...payload,
          govtAccessEnabled: payload.govtAccessEnabled,
          updatedAt: serverTimestamp(),
        })
      );
      void logAudit('HOSPITAL_UPDATED', 'Organization', `Updated hospital profile for ${payload.name}`);
      setStatusMsg('Hospital details and government access configuration updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `organizations/${organization.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportGovtComplianceSummary = () => {
    const operationalCount = equipment.filter((e) => e.status === 'Operational').length;
    const completedCompliance = complianceTasks.filter((t) => t.status === 'Completed').length;
    const compliancePct =
      complianceTasks.length > 0 ? Math.round((completedCompliance / complianceTasks.length) * 100) : 0;

    exportToPDF({
      title: 'Government Health Portal & Regulatory Compliance Summary',
      subtitle: `${orgForm.facilityType} · Sector: ${orgForm.sector} · Govt Portal Status: ${orgForm.govtPortalStatus}`,
      organization,
      summaryMetrics: [
        { label: 'ABDM HFR ID', value: orgForm.abdmHfrId || 'Not Linked' },
        { label: 'PM-JAY Empanelment', value: orgForm.pmjayEmpanelmentId || 'Not Linked' },
        { label: 'Operational Assets', value: `${operationalCount} / ${equipment.length}` },
        { label: 'Compliance Score', value: `${compliancePct}%` },
      ],
      headers: ['Regulatory Field / Indicator', 'Recorded Value / Status'],
      rows: [
        ['Registered Facility Name', orgForm.name || '—'],
        ['Facility Type & Sector', `${orgForm.facilityType} (${orgForm.sector})`],
        ['Clinical Establishment Reg. No.', orgForm.registrationNumber || 'Not recorded'],
        ['NABH / Quality Ref. No.', orgForm.nabhRefNumber || 'Not recorded'],
        ['Government Portal Access', orgForm.govtAccessEnabled ? `Enabled (${orgForm.govtPortalStatus})` : 'Not Linked'],
        ['Controlling Government Department', orgForm.govtDepartment || 'Not specified'],
        ['ABDM Health Facility Registry (HFR)', orgForm.abdmHfrId || 'Pending registration'],
        ['Ayushman Bharat PM-JAY ID', orgForm.pmjayEmpanelmentId || 'Not empaneled'],
        ['Registered Biomedical Equipment', `${equipment.length} total (${operationalCount} operational)`],
        ['Active AMC/CMC Contracts', `${contracts.filter((c) => c.status === 'Active').length} active of ${contracts.length} total`],
        ['Calibration Records Tracked', `${calibrations.length} total (${calibrations.filter((c) => c.status === 'Overdue').length} overdue)`],
        ['Compliance Checklist Progress', `${completedCompliance} / ${complianceTasks.length} completed (${compliancePct}%)`],
      ],
      filename: 'government_compliance_summary',
      disclaimer:
        'Prepared from live MedComply 360 facility records for ABDM HFR, PM-JAY, CEA, and State Health Directorate verification. Official submission must be authorized by the Medical Superintendent / Hospital Administrator.',
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg('');
    try {
      await updateUserProfile(userForm);
      setStatusMsg('Your profile has been updated.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organization?.id || !isAdmin) return;
    if (!isDemoMode && !firebaseUser) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const emailNormalized = inviteEmail.trim().toLowerCase().slice(0, 160);
      if (isDemoMode) {
        const demoCode = createDemoInvite(
          emailNormalized,
          inviteRole,
          inviteDept.trim().slice(0, 100) || undefined
        );
        setInviteEmail('');
        setStatusMsg(`Demo invitation created (${demoCode}) for ${emailNormalized}.`);
        return;
      }
      const code = generateInviteCode();

      await setDoc(
        doc(db, 'organizations', organization.id, 'invitations', code),
        stripUndefined({
          orgId: organization.id,
          orgName: organization.name,
          email: emailNormalized,
          role: inviteRole,
          department: inviteDept.trim().slice(0, 100) || undefined,
          invitedBy: firebaseUser!.uid,
          status: 'Pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      void logAudit(
        'STAFF_INVITED',
        'Team & RBAC',
        `Issued ${inviteRole} invite (${code}) for ${emailNormalized}`
      );
      setInviteEmail('');
      setStatusMsg(`Invitation created (${code}). Share Organization ID and Invite Code with your staff member.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `organizations/${organization.id}/invitations`);
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (memberId: string, nextRole: UserRole, memberName: string) => {
    if (!organization?.id || !isAdmin) return;
    if (isDemoMode) {
      updateDemoMember(memberId, { role: nextRole });
      void logAudit('ROLE_CHANGED', 'Team & RBAC', `Updated role for ${memberName} to ${nextRole}`, memberId);
      return;
    }
    const path = `organizations/${organization.id}/members/${memberId}`;
    try {
      await updateDoc(doc(db, 'organizations', organization.id, 'members', memberId), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      void logAudit('ROLE_CHANGED', 'Team & RBAC', `Updated role for ${memberName} to ${nextRole}`, memberId);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleToggleMemberActive = async (memberId: string, active: boolean, memberName: string) => {
    if (!organization?.id || !isAdmin || memberId === currentUid) return;
    if (isDemoMode) {
      updateDemoMember(memberId, { active });
      void logAudit(
        active ? 'MEMBER_ACTIVATED' : 'MEMBER_SUSPENDED',
        'Team & RBAC',
        `${active ? 'Restored' : 'Suspended'} access for ${memberName}`,
        memberId
      );
      return;
    }
    const path = `organizations/${organization.id}/members/${memberId}`;
    try {
      await updateDoc(doc(db, 'organizations', organization.id, 'members', memberId), {
        active,
        updatedAt: serverTimestamp(),
      });
      void logAudit(
        active ? 'MEMBER_ACTIVATED' : 'MEMBER_SUSPENDED',
        'Team & RBAC',
        `${active ? 'Restored' : 'Suspended'} access for ${memberName}`,
        memberId
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    setBusy(true);
    try {
      await createOrgDoc(
        'departments',
        'DEPT',
        {
          name: deptName.trim().slice(0, 100),
          code: deptCode.trim().toUpperCase().slice(0, 20) || undefined,
          floor: deptFloor.trim().slice(0, 60) || undefined,
          headName: deptHead.trim().slice(0, 100) || undefined,
        },
        {
          action: 'DEPARTMENT_CREATED',
          module: 'Departments',
          details: `Added department "${deptName.trim()}"`,
        }
      );
      setDeptName('');
      setDeptCode('');
      setDeptFloor('');
      setDeptHead('');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEraseWorkspace = async () => {
    setErasing(true);
    try {
      await eraseCurrentOrganization();
      setEraseModalOpen(false);
    } finally {
      setErasing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          Hospital Settings &amp; Access Governance
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Facility details, Government Health Portal linkage, clinical departments, 6-tier RBAC &amp; audit logs
        </p>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-lg overflow-x-auto w-fit max-w-full">
        {[
          { id: 'hospital', label: 'Hospital Profile', icon: Building2 },
          { id: 'team', label: 'Team & Roles', icon: Users },
          { id: 'departments', label: 'Departments', icon: Shield },
          { id: 'profile', label: 'My Profile', icon: User },
          ...(showAudit ? [{ id: 'audit', label: 'Audit Logs', icon: History }] : []),
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id as typeof tab);
                setStatusMsg('');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* TAB 1: HOSPITAL PROFILE */}
      {tab === 'hospital' && (
        <div className="space-y-6 max-w-3xl">
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Organization &amp; Government Portal Details
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Organization ID:{' '}
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                    {organization?.id}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportGovtComplianceSummary}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-950 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Govt Compliance Summary (PDF)
                </button>
                {organization?.id && (
                  <button
                    type="button"
                    onClick={() => copyText('orgId', organization.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {copiedKey === 'orgId' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'orgId' ? 'Copied ID' : 'Copy Org ID'}
                  </button>
                )}
              </div>
            </div>

            <form onSubmit={handleSaveHospital} className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Hospital / Facility Name
                </label>
                <input
                  type="text"
                  required
                  disabled={!isAdmin}
                  value={orgForm.name}
                  onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Facility Type
                </label>
                <select
                  disabled={!isAdmin}
                  value={orgForm.facilityType}
                  onChange={(e) => handleFacilityTypeChange(e.target.value as FacilityType)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                >
                  {FACILITY_TYPES.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Ownership / Sector
                </label>
                <select
                  disabled={!isAdmin}
                  value={orgForm.sector}
                  onChange={(e) => setOrgForm({ ...orgForm, sector: e.target.value as FacilitySector })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                >
                  {FACILITY_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Bed Capacity
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={orgForm.bedCount}
                  onChange={(e) => setOrgForm({ ...orgForm, bedCount: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Registration Number (CEA)
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={orgForm.registrationNumber}
                  onChange={(e) => setOrgForm({ ...orgForm, registrationNumber: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  NABH / Quality Ref. No.
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={orgForm.nabhRefNumber}
                  onChange={(e) => setOrgForm({ ...orgForm, nabhRefNumber: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Contact Phone
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={orgForm.phone}
                  onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  City
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={orgForm.city}
                  onChange={(e) => setOrgForm({ ...orgForm, city: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  State
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={orgForm.state}
                  onChange={(e) => setOrgForm({ ...orgForm, state: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Address
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={orgForm.address}
                  onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                />
              </div>

              {/* Government Health Portal Access Section */}
              <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="p-2 rounded-lg bg-[#0C1F3D]/10 dark:bg-teal-900/40 text-[#0C1F3D] dark:text-teal-300 shrink-0">
                      <Landmark className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Government Health Portal Access &amp; Regulatory Linkage
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Manage ABDM HFR, Ayushman Bharat PM-JAY empanelment, and State Health Department access credentials.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!isAdmin}
                      checked={orgForm.govtAccessEnabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setOrgForm((prev) => ({
                          ...prev,
                          govtAccessEnabled: checked,
                          govtPortalStatus: checked
                            ? prev.govtPortalStatus === 'Not Linked'
                              ? 'Application Submitted'
                              : prev.govtPortalStatus
                            : 'Not Linked',
                        }));
                      }}
                      className="w-4 h-4 accent-teal-600 rounded"
                    />
                    Enabled
                  </label>
                </div>

                {orgForm.govtAccessEnabled && (
                  <div className="grid sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        ABDM HFR Facility ID
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={orgForm.abdmHfrId}
                        onChange={(e) => setOrgForm({ ...orgForm, abdmHfrId: e.target.value })}
                        placeholder="IN2710004829"
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Ayushman Bharat PM-JAY ID
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={orgForm.pmjayEmpanelmentId}
                        onChange={(e) => setOrgForm({ ...orgForm, pmjayEmpanelmentId: e.target.value })}
                        placeholder="PMJAY-MH-2026-0912"
                        className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Controlling Govt. Health Department
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={orgForm.govtDepartment}
                        onChange={(e) => setOrgForm({ ...orgForm, govtDepartment: e.target.value })}
                        placeholder="Directorate of Health Services / MoHFW"
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        Government Portal Status
                      </label>
                      <select
                        disabled={!isAdmin}
                        value={orgForm.govtPortalStatus}
                        onChange={(e) =>
                          setOrgForm({ ...orgForm, govtPortalStatus: e.target.value as GovtPortalStatus })
                        }
                        className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                      >
                        {GOVT_PORTAL_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {isAdmin && (
                <div className="sm:col-span-2 pt-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg cursor-pointer"
                  >
                    {busy ? 'Saving...' : 'Save Facility Details'}
                  </button>
                </div>
              )}
            </form>
          </div>

          {/* Danger Zone: Erase Hospital Data & Reset Workspace */}
          {isAdmin && (
            <div className="bg-white dark:bg-[#0F1B2E] border border-red-200 dark:border-red-900/60 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isDemoMode ? 'Reset Demo Workspace' : 'Erase Hospital Data & Reset Workspace'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isDemoMode
                      ? 'Restore all sample equipment, contracts, calibrations, compliance tasks, and logs to their initial Demo Mode state.'
                      : 'Permanently delete all hospital records, assets, contracts, compliance tasks, and return to fresh Organization Onboarding.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEraseModalOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg shrink-0 cursor-pointer whitespace-nowrap"
              >
                {isDemoMode ? 'Reset Demo Data' : 'Erase & Reset Workspace'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TEAM & ROLES */}
      {tab === 'team' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Active Hospital Staff ({members.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Permissions are enforced in both the workspace and Firestore Security Rules
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {members.map((m) => (
                <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {m.displayName} {m.uid === currentUid ? '(You)' : ''}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {m.department || 'General'} · {m.active ? 'Active' : 'Suspended'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {isAdmin && m.uid !== currentUid ? (
                      <>
                        <select
                          value={m.role}
                          onChange={(e) => void handleRoleChange(m.id, e.target.value as UserRole, m.displayName)}
                          className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                        >
                          {USER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleToggleMemberActive(m.id, !m.active, m.displayName)}
                          className="px-2.5 py-1.5 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {m.active ? 'Suspend' : 'Restore'}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs font-medium text-teal-700 dark:text-teal-400">{m.role}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {isAdmin && (
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Invite Hospital Staff Member
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Generate a role-locked invitation code bound to a colleague&apos;s verified email.
                  </p>
                </div>

                <form onSubmit={handleCreateInvite} className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Staff Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="biomed@hospital.org"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Assigned Role *
                    </label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as Exclude<UserRole, 'Super Administrator'>)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      {INVITABLE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Department
                    </label>
                    <input
                      type="text"
                      value={inviteDept}
                      onChange={(e) => setInviteDept(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Create Invite Code
                  </button>
                </form>

                {invitations.length > 0 && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500">Recent Invitations</p>
                    {invitations.slice(0, 6).map((inv) => (
                      <div
                        key={inv.id}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {inv.id} · {inv.status}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {inv.email} ({inv.role})
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(inv.id, `Org ID: ${organization?.id}\nInvite Code: ${inv.id}`)}
                          className="p-1.5 text-slate-500 hover:text-teal-600 cursor-pointer"
                          title="Copy invite details"
                        >
                          {copiedKey === inv.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DEPARTMENTS */}
      {tab === 'departments' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Hospital Departments ({departments.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {departments.map((d) => (
                <div key={d.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {d.name} {d.code ? <span className="font-mono text-slate-400">({d.code})</span> : null}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {[d.floor, d.headName ? `Head: ${d.headName}` : null].filter(Boolean).join(' · ') || 'Clinical Unit'}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        void deleteOrgDoc('departments', d.id, {
                          action: 'DEPARTMENT_DELETED',
                          module: 'Departments',
                          details: `Deleted department "${d.name}"`,
                        })
                      }
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {isAdmin && (
            <div className="lg:col-span-5 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 h-fit space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Add Clinical Department
              </h2>
              <form onSubmit={handleAddDepartment} className="space-y-3">
                <input
                  type="text"
                  required
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder="Department Name (e.g., Dialysis Unit)"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    placeholder="Code (e.g., DIA)"
                    className="w-full px-3 py-2 text-xs font-mono uppercase bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    value={deptFloor}
                    onChange={(e) => setDeptFloor(e.target.value)}
                    placeholder="Floor / Wing"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <input
                  type="text"
                  value={deptHead}
                  onChange={(e) => setDeptHead(e.target.value)}
                  placeholder="Department Head (Optional)"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
                >
                  Add Department
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MY PROFILE */}
      {tab === 'profile' && (
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-xl space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              My Account Profile
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {profile?.email} · Assigned Role: <strong>{effectiveRole}</strong>
            </p>
          </div>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                required
                value={userForm.displayName}
                onChange={(e) => setUserForm({ ...userForm, displayName: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Phone
                </label>
                <input
                  type="tel"
                  value={userForm.phone}
                  onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Department
                </label>
                <input
                  type="text"
                  value={userForm.department}
                  onChange={(e) => setUserForm({ ...userForm, department: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Designation
              </label>
              <input
                type="text"
                value={userForm.designation}
                onChange={(e) => setUserForm({ ...userForm, designation: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg cursor-pointer"
            >
              {busy ? 'Saving...' : 'Update Profile'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: IMMUTABLE AUDIT LOGS */}
      {tab === 'audit' && showAudit && (
        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Immutable Administrative Audit Trail ({auditLogs.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Append-only security record of asset changes, role updates, and compliance actions
            </p>
          </div>
          {auditLogs.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">No audit entries logged yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor &amp; Role</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {auditLogs.slice(0, 100).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {log.createdAt?.toDate ? log.createdAt.toDate().toLocaleString('en-IN') : '—'}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{log.actorName}</span>
                        <span className="text-slate-400"> · {log.actorRole}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-teal-700 dark:text-teal-400 whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {log.module}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={eraseModalOpen}
        onClose={() => setEraseModalOpen(false)}
        onConfirm={handleConfirmEraseWorkspace}
        title={isDemoMode ? 'Reset Demo Workspace?' : 'Erase All Hospital Data?'}
        message={
          isDemoMode
            ? 'This will restore the Interactive Demo Mode dataset to its default District Government General Hospital records.'
            : `This will permanently delete all biomedical assets, contracts, calibrations, maintenance logs, compliance tasks, documents, staff memberships, and organization details for "${organization?.name || 'this facility'}", and return you to fresh onboarding.`
        }
        confirmLabel={isDemoMode ? 'Reset Demo Data' : 'Erase Everything'}
        busy={erasing}
      />
    </div>
  );
}
