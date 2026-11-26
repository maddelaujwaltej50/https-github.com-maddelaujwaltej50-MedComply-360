import React, { useState } from 'react';
import { Activity, Building2, CheckCircle2, KeyRound, Landmark, Loader2, LogOut, Play } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  FACILITY_SECTORS,
  FACILITY_TYPES,
  GOVT_PORTAL_STATUSES,
  type FacilitySector,
  type FacilityType,
  type GovtPortalStatus,
} from '../types';

export function OnboardingScreen() {
  const {
    firebaseUser,
    resetNotice,
    enterDemoMode,
    createHospitalOrganization,
    joinHospitalWithInvite,
    logout,
  } = useAuth();
  const [tab, setTab] = useState<'register' | 'join'>('register');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Register Hospital state
  const [hospitalName, setHospitalName] = useState('');
  const [facilityType, setFacilityType] = useState<FacilityType>('Multi-Specialty Hospital');
  const [sector, setSector] = useState<FacilitySector>('Private');
  const [govtAccessEnabled, setGovtAccessEnabled] = useState(false);
  const [abdmHfrId, setAbdmHfrId] = useState('');
  const [pmjayEmpanelmentId, setPmjayEmpanelmentId] = useState('');
  const [govtDepartment, setGovtDepartment] = useState('');
  const [govtPortalStatus, setGovtPortalStatus] = useState<GovtPortalStatus>('Not Linked');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [nabhRefNumber, setNabhRefNumber] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [bedCount, setBedCount] = useState('100');
  const [userDisplayName, setUserDisplayName] = useState(firebaseUser?.displayName || '');
  const [userDesignation, setUserDesignation] = useState('Hospital Administrator');

  // Join Existing Hospital state
  const [orgId, setOrgId] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  const handleFacilityTypeChange = (nextType: FacilityType) => {
    setFacilityType(nextType);
    if (nextType === 'Government Hospital') {
      setSector('Government / Public');
      setGovtAccessEnabled(true);
      if (govtPortalStatus === 'Not Linked') {
        setGovtPortalStatus('Application Submitted');
      }
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await createHospitalOrganization({
        hospitalName,
        facilityType,
        sector,
        govtAccessEnabled,
        abdmHfrId: govtAccessEnabled ? abdmHfrId : undefined,
        pmjayEmpanelmentId: govtAccessEnabled ? pmjayEmpanelmentId : undefined,
        govtDepartment: govtAccessEnabled ? govtDepartment : undefined,
        govtPortalStatus: govtAccessEnabled
          ? govtPortalStatus === 'Not Linked'
            ? abdmHfrId || pmjayEmpanelmentId
              ? 'Verified & Connected'
              : 'Application Submitted'
            : govtPortalStatus
          : 'Not Linked',
        registrationNumber,
        nabhRefNumber,
        city,
        state: stateName,
        address,
        phone,
        email: firebaseUser?.email || '',
        bedCount: Number(bedCount) || 0,
        userDisplayName: userDisplayName || firebaseUser?.email?.split('@')[0] || 'Administrator',
        userPhone: phone,
        userDesignation,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to register hospital organization.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await joinHospitalWithInvite({
        orgId,
        inviteCode,
        userDisplayName: userDisplayName || firebaseUser?.email?.split('@')[0] || 'Staff Member',
        userDesignation,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to join organization.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#09111E] py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#0C1F3D] text-teal-400 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">MedComply 360</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Signed in as {firebaseUser?.email}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={enterDemoMode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0C1F3D] dark:bg-teal-600 rounded-lg hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Try Demo Mode
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {resetNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            <span>{resetNotice}</span>
          </div>
        )}

        <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Organization Onboarding
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Register a Government or Private healthcare facility, or join an existing hospital with an invite code.
              </p>
            </div>
            <div className="inline-flex p-1 bg-slate-100 dark:bg-slate-900 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Register Facility
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('join');
                  setError('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'join'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Join with Invite
              </button>
            </div>
          </div>

          <div className="p-6">
            {error && (
              <div className="mb-5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {tab === 'register' ? (
              <form onSubmit={handleRegister} className="space-y-5">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Hospital / Healthcare Facility Name *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={140}
                      value={hospitalName}
                      onChange={(e) => setHospitalName(e.target.value)}
                      placeholder="e.g., District Government General Hospital or Sahyadri Multi-Specialty Hospital"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Facility Type *
                    </label>
                    <select
                      value={facilityType}
                      onChange={(e) => handleFacilityTypeChange(e.target.value as FacilityType)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    >
                      {FACILITY_TYPES.map((ft) => (
                        <option key={ft} value={ft}>
                          {ft}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Ownership / Sector
                    </label>
                    <select
                      value={sector}
                      onChange={(e) => setSector(e.target.value as FacilitySector)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    >
                      {FACILITY_SECTORS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Total Bed Capacity
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={bedCount}
                      onChange={(e) => setBedCount(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Clinical Establishment / Reg. No.
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={registrationNumber}
                      onChange={(e) => setRegistrationNumber(e.target.value)}
                      placeholder="CEA/MH/2026/0142"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      NABH / Quality Ref. No. (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={nabhRefNumber}
                      onChange={(e) => setNabhRefNumber(e.target.value)}
                      placeholder="H-2026-0891"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Contact Phone
                    </label>
                    <input
                      type="tel"
                      maxLength={30}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98200 12345"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      City
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Pune"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      State
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Maharashtra"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Facility Address
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Plot 14, Medical Square, Sector 5"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  {/* Government Health Portal Access & Linkage */}
                  <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <div className="p-2 rounded-lg bg-[#0C1F3D]/10 dark:bg-teal-900/40 text-[#0C1F3D] dark:text-teal-300 shrink-0">
                          <Landmark className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Government Health Portal &amp; Regulatory Access
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Link registered hospital credentials for ABDM Health Facility Registry (HFR), Ayushman Bharat PM-JAY, and State Directorate of Health Services reporting.
                          </p>
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={govtAccessEnabled}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setGovtAccessEnabled(checked);
                            if (checked && govtPortalStatus === 'Not Linked') {
                              setGovtPortalStatus('Application Submitted');
                            } else if (!checked) {
                              setGovtPortalStatus('Not Linked');
                            }
                          }}
                          className="w-4 h-4 accent-teal-600 rounded"
                        />
                        Enable
                      </label>
                    </div>

                    {govtAccessEnabled && (
                      <div className="grid sm:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            ABDM Health Facility Registry (HFR) ID
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={abdmHfrId}
                            onChange={(e) => setAbdmHfrId(e.target.value)}
                            placeholder="IN2710004829"
                            className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            Ayushman Bharat PM-JAY Empanelment ID
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={pmjayEmpanelmentId}
                            onChange={(e) => setPmjayEmpanelmentId(e.target.value)}
                            placeholder="PMJAY-MH-2026-0912"
                            className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            Controlling Govt. Health Department / Authority
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={govtDepartment}
                            onChange={(e) => setGovtDepartment(e.target.value)}
                            placeholder="Directorate of Health Services / MoHFW"
                            className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                            Government Portal Sync Status
                          </label>
                          <select
                            value={govtPortalStatus}
                            onChange={(e) => setGovtPortalStatus(e.target.value as GovtPortalStatus)}
                            className="w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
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

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Your Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={userDisplayName}
                      onChange={(e) => setUserDisplayName(e.target.value)}
                      placeholder="Dr. Ananya Deshmukh"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Your Designation
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={userDesignation}
                      onChange={(e) => setUserDesignation(e.target.value)}
                      placeholder="Medical Superintendent / Hospital Administrator"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Building2 className="w-4 h-4" />}
                    Create Hospital Workspace
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleJoin} className="space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Ask your Hospital Administrator for your Organization ID and your personal Invite Code issued to{' '}
                  <strong className="text-slate-700 dark:text-slate-200">{firebaseUser?.email}</strong>.
                </p>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Organization ID *
                    </label>
                    <input
                      type="text"
                      required
                      value={orgId}
                      onChange={(e) => setOrgId(e.target.value)}
                      placeholder="ORG_..."
                      className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Invite Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="INV-XXXXXXXX"
                      className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Your Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={userDisplayName}
                      onChange={(e) => setUserDisplayName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Designation
                    </label>
                    <input
                      type="text"
                      value={userDesignation}
                      onChange={(e) => setUserDesignation(e.target.value)}
                      placeholder="Senior Biomedical Engineer"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/40"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                    Verify &amp; Join Hospital
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
