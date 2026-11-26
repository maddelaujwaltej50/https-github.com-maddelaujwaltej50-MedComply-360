import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { createInitialDemoData, DEMO_ORG_ID, DEMO_USER_UID } from '../lib/demoData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateSafeDocId, stripUndefined } from '../lib/utils';
import {
  allowedDocumentAccessLevels,
  canViewAuditLogs,
  isAdminRole,
  type AiConversationMessage,
  type AuditLog,
  type BreakdownReport,
  type CalibrationRecord,
  type ComplianceTask,
  type Contract,
  type Department,
  type DocumentRecord,
  type Equipment,
  type MaintenanceRecord,
  type MaintenanceSchedule,
  type NotificationItem,
  type OrgInvitation,
  type OrgMember,
  type StaffTraining,
  type UserRole,
  type Vendor,
} from '../types';
import { useAuth } from './AuthContext';

interface HospitalDataContextValue {
  loadingData: boolean;
  departments: Department[];
  members: OrgMember[];
  invitations: OrgInvitation[];
  equipment: Equipment[];
  vendors: Vendor[];
  contracts: Contract[];
  calibrations: CalibrationRecord[];
  maintenanceSchedules: MaintenanceSchedule[];
  maintenanceRecords: MaintenanceRecord[];
  breakdowns: BreakdownReport[];
  documents: DocumentRecord[];
  complianceTasks: ComplianceTask[];
  staffTraining: StaffTraining[];
  notifications: NotificationItem[];
  aiMessages: AiConversationMessage[];
  auditLogs: AuditLog[];
  createOrgDoc: (
    colName: string,
    idPrefix: string,
    payload: Record<string, unknown>,
    auditInfo?: { action: string; module: string; details: string }
  ) => Promise<string>;
  updateOrgDoc: (
    colName: string,
    docId: string,
    updates: Record<string, unknown>,
    auditInfo?: { action: string; module: string; details: string }
  ) => Promise<void>;
  deleteOrgDoc: (
    colName: string,
    docId: string,
    auditInfo?: { action: string; module: string; details: string }
  ) => Promise<void>;
  logAudit: (action: string, module: string, details: string, targetId?: string) => Promise<void>;
  appendDemoAiMessage: (msg: Omit<AiConversationMessage, 'id' | 'orgId' | 'userId' | 'createdAt'>) => void;
  clearDemoAiMessages: () => void;
  updateDemoMember: (memberId: string, updates: Partial<OrgMember>) => void;
  createDemoInvite: (email: string, role: Exclude<UserRole, 'Super Administrator'>, department?: string) => string;
}

const HospitalDataContext = createContext<HospitalDataContextValue | null>(null);

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return bMs - aMs;
  });
}

export function HospitalDataProvider({ children }: { children: React.ReactNode }) {
  const {
    firebaseUser,
    profile,
    organization,
    effectiveRole,
    isWorkspaceReady,
    isDemoMode,
    demoResetNonce,
  } = useAuth();

  const [loadingData, setLoadingData] = useState(true);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [invitations, setInvitations] = useState<OrgInvitation[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [calibrations, setCalibrations] = useState<CalibrationRecord[]>([]);
  const [maintenanceSchedules, setMaintenanceSchedules] = useState<MaintenanceSchedule[]>([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState<MaintenanceRecord[]>([]);
  const [breakdowns, setBreakdowns] = useState<BreakdownReport[]>([]);
  const [allDemoDocuments, setAllDemoDocuments] = useState<DocumentRecord[]>([]);
  const [liveDocuments, setLiveDocuments] = useState<DocumentRecord[]>([]);
  const [complianceTasks, setComplianceTasks] = useState<ComplianceTask[]>([]);
  const [staffTraining, setStaffTraining] = useState<StaffTraining[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [aiMessages, setAiMessages] = useState<AiConversationMessage[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const orgId = organization?.id || profile?.orgId || null;

  // Hydrate Demo Mode state whenever Demo Mode starts or resets
  useEffect(() => {
    if (!isDemoMode) return;
    const demo = createInitialDemoData();
    setDepartments(demo.departments);
    setMembers(demo.members);
    setInvitations(demo.invitations);
    setEquipment(demo.equipment);
    setVendors(demo.vendors);
    setContracts(demo.contracts);
    setCalibrations(demo.calibrations);
    setMaintenanceSchedules(demo.maintenanceSchedules);
    setMaintenanceRecords(demo.maintenanceRecords);
    setBreakdowns(demo.breakdowns);
    setAllDemoDocuments(demo.documents);
    setComplianceTasks(demo.complianceTasks);
    setStaffTraining(demo.staffTraining);
    setNotifications(demo.notifications);
    setAiMessages(demo.aiMessages);
    setAuditLogs(demo.auditLogs);
    setLoadingData(false);
  }, [isDemoMode, demoResetNonce]);

  // Live Firestore subscriptions (strictly gated on server-confirmed membership)
  useEffect(() => {
    if (isDemoMode) return;

    if (!isWorkspaceReady || !orgId || !firebaseUser || !effectiveRole) {
      setDepartments([]);
      setMembers([]);
      setInvitations([]);
      setEquipment([]);
      setVendors([]);
      setContracts([]);
      setCalibrations([]);
      setMaintenanceSchedules([]);
      setMaintenanceRecords([]);
      setBreakdowns([]);
      setLiveDocuments([]);
      setComplianceTasks([]);
      setStaffTraining([]);
      setNotifications([]);
      setAiMessages([]);
      setAuditLogs([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const unsubs: Array<() => void> = [];

    const subscribeOrgCollection = <T extends { id: string; createdAt?: { toMillis?: () => number } }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      onFirstLoad?: () => void
    ) => {
      const path = `organizations/${orgId}/${colName}`;
      const q = query(collection(db, 'organizations', orgId, colName), where('orgId', '==', orgId));
      let loaded = false;
      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) })) as T[];
          setter(sortByCreatedDesc(rows));
          if (!loaded) {
            loaded = true;
            onFirstLoad?.();
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, path);
        }
      );
      unsubs.push(unsub);
    };

    subscribeOrgCollection<Department>('departments', setDepartments);
    subscribeOrgCollection<OrgMember>('members', setMembers);
    subscribeOrgCollection<Equipment>('equipment', setEquipment, () => setLoadingData(false));
    subscribeOrgCollection<Vendor>('vendors', setVendors);
    subscribeOrgCollection<Contract>('contracts', setContracts);
    subscribeOrgCollection<CalibrationRecord>('calibration_records', setCalibrations);
    subscribeOrgCollection<MaintenanceSchedule>('maintenance_schedules', setMaintenanceSchedules);
    subscribeOrgCollection<MaintenanceRecord>('maintenance_records', setMaintenanceRecords);
    subscribeOrgCollection<BreakdownReport>('breakdown_reports', setBreakdowns);
    subscribeOrgCollection<ComplianceTask>('compliance_tasks', setComplianceTasks);
    subscribeOrgCollection<StaffTraining>('staff_training', setStaffTraining);
    subscribeOrgCollection<NotificationItem>('notifications', setNotifications);

    // Role-scoped Document Vault query matching Firestore Security Rules
    const allowedLevels = allowedDocumentAccessLevels(effectiveRole);
    const docQuery = query(
      collection(db, 'organizations', orgId, 'documents'),
      where('orgId', '==', orgId),
      where('accessLevel', 'in', allowedLevels)
    );
    unsubs.push(
      onSnapshot(
        docQuery,
        (snap) => {
          const rows = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DocumentRecord, 'id'>),
          }));
          setLiveDocuments(sortByCreatedDesc(rows));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `organizations/${orgId}/documents`)
      )
    );

    // User-scoped AI conversations query matching Firestore Security Rules
    const aiQuery = query(
      collection(db, 'organizations', orgId, 'ai_conversations'),
      where('orgId', '==', orgId),
      where('userId', '==', firebaseUser.uid)
    );
    unsubs.push(
      onSnapshot(
        aiQuery,
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AiConversationMessage, 'id'>) }))
            .sort((a, b) => {
              const aMs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
              const bMs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
              return aMs - bMs;
            });
          setAiMessages(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `organizations/${orgId}/ai_conversations`)
      )
    );

    if (isAdminRole(effectiveRole)) {
      subscribeOrgCollection<OrgInvitation>('invitations', setInvitations);
    } else {
      setInvitations([]);
    }

    if (canViewAuditLogs(effectiveRole)) {
      subscribeOrgCollection<AuditLog>('audit_logs', setAuditLogs);
    } else {
      setAuditLogs([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isDemoMode, isWorkspaceReady, orgId, firebaseUser, effectiveRole]);

  // Apply RBAC filtering in Demo Mode too so Role Switcher faithfully reflects permissions
  const visibleDocuments = isDemoMode
    ? allDemoDocuments.filter((d) => allowedDocumentAccessLevels(effectiveRole).includes(d.accessLevel))
    : liveDocuments;
  const visibleInvitations = isDemoMode && !isAdminRole(effectiveRole) ? [] : invitations;
  const visibleAuditLogs = isDemoMode && !canViewAuditLogs(effectiveRole) ? [] : auditLogs;

  const logAudit = async (action: string, module: string, details: string, targetId?: string) => {
    if (isDemoMode) {
      const entry: AuditLog = {
        id: generateSafeDocId('AUD'),
        orgId: DEMO_ORG_ID,
        actorUid: DEMO_USER_UID,
        actorName: profile?.displayName || 'Demo Admin',
        actorRole: effectiveRole || 'Super Administrator',
        action: action.slice(0, 80),
        module: module.slice(0, 60),
        targetId,
        details: details.slice(0, 1000),
        createdAt: Timestamp.now(),
      };
      setAuditLogs((prev) => [entry, ...prev]);
      return;
    }

    if (!orgId || !firebaseUser || !effectiveRole) return;
    const logId = generateSafeDocId('AUD');
    const path = `organizations/${orgId}/audit_logs/${logId}`;
    try {
      await setDoc(
        doc(db, 'organizations', orgId, 'audit_logs', logId),
        stripUndefined({
          orgId,
          actorUid: firebaseUser.uid,
          actorName: (profile?.displayName || firebaseUser.displayName || firebaseUser.email || 'Staff').slice(0, 120),
          actorRole: effectiveRole,
          action: action.slice(0, 80),
          module: module.slice(0, 60),
          targetId: targetId?.slice(0, 128),
          details: details.slice(0, 1000),
          createdAt: serverTimestamp(),
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getDemoSetter = (colName: string): React.Dispatch<React.SetStateAction<any[]>> | null => {
    switch (colName) {
      case 'departments':
        return setDepartments;
      case 'members':
        return setMembers;
      case 'invitations':
        return setInvitations;
      case 'equipment':
        return setEquipment;
      case 'vendors':
        return setVendors;
      case 'contracts':
        return setContracts;
      case 'calibration_records':
        return setCalibrations;
      case 'maintenance_schedules':
        return setMaintenanceSchedules;
      case 'maintenance_records':
        return setMaintenanceRecords;
      case 'breakdown_reports':
        return setBreakdowns;
      case 'documents':
        return setAllDemoDocuments;
      case 'compliance_tasks':
        return setComplianceTasks;
      case 'staff_training':
        return setStaffTraining;
      case 'notifications':
        return setNotifications;
      default:
        return null;
    }
  };

  const createOrgDoc = async (
    colName: string,
    idPrefix: string,
    payload: Record<string, unknown>,
    auditInfo?: { action: string; module: string; details: string }
  ): Promise<string> => {
    const docId = generateSafeDocId(idPrefix);

    if (isDemoMode) {
      const setter = getDemoSetter(colName);
      if (setter) {
        const now = Timestamp.now();
        const record = {
          id: docId,
          ...stripUndefined(payload),
          orgId: DEMO_ORG_ID,
          createdBy: DEMO_USER_UID,
          createdAt: now,
          updatedAt: now,
        };
        setter((prev) => [record, ...prev]);
      }
      if (auditInfo) {
        void logAudit(auditInfo.action, auditInfo.module, auditInfo.details, docId);
      }
      return docId;
    }

    if (!orgId || !firebaseUser) {
      throw new Error('Active hospital session required.');
    }
    const path = `organizations/${orgId}/${colName}/${docId}`;
    const data = stripUndefined({
      ...payload,
      orgId,
      createdBy: firebaseUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await setDoc(doc(db, 'organizations', orgId, colName, docId), data);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    if (auditInfo) {
      void logAudit(auditInfo.action, auditInfo.module, auditInfo.details, docId);
    }
    return docId;
  };

  const updateOrgDoc = async (
    colName: string,
    docId: string,
    updates: Record<string, unknown>,
    auditInfo?: { action: string; module: string; details: string }
  ): Promise<void> => {
    if (isDemoMode) {
      const setter = getDemoSetter(colName);
      if (setter) {
        const cleaned: Record<string, unknown> = { updatedAt: Timestamp.now() };
        for (const [k, v] of Object.entries(updates)) {
          if (v !== undefined) cleaned[k] = v;
        }
        setter((prev) => prev.map((item) => (item.id === docId ? { ...item, ...cleaned } : item)));
      }
      if (auditInfo) {
        void logAudit(auditInfo.action, auditInfo.module, auditInfo.details, docId);
      }
      return;
    }

    if (!orgId || !firebaseUser) {
      throw new Error('Active hospital session required.');
    }
    const path = `organizations/${orgId}/${colName}/${docId}`;
    const cleaned: Record<string, unknown> = { updatedAt: serverTimestamp() };
    for (const [k, v] of Object.entries(updates)) {
      if (v !== undefined) {
        cleaned[k] = v;
      }
    }
    try {
      await updateDoc(doc(db, 'organizations', orgId, colName, docId), cleaned);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    if (auditInfo) {
      void logAudit(auditInfo.action, auditInfo.module, auditInfo.details, docId);
    }
  };

  const deleteOrgDoc = async (
    colName: string,
    docId: string,
    auditInfo?: { action: string; module: string; details: string }
  ): Promise<void> => {
    if (isDemoMode) {
      const setter = getDemoSetter(colName);
      if (setter) {
        setter((prev) => prev.filter((item) => item.id !== docId));
      }
      if (auditInfo) {
        void logAudit(auditInfo.action, auditInfo.module, auditInfo.details, docId);
      }
      return;
    }

    if (!orgId || !firebaseUser) {
      throw new Error('Active hospital session required.');
    }
    const path = `organizations/${orgId}/${colName}/${docId}`;
    try {
      await deleteDoc(doc(db, 'organizations', orgId, colName, docId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
    if (auditInfo) {
      void logAudit(auditInfo.action, auditInfo.module, auditInfo.details, docId);
    }
  };

  const appendDemoAiMessage = (msg: Omit<AiConversationMessage, 'id' | 'orgId' | 'userId' | 'createdAt'>) => {
    const item: AiConversationMessage = {
      id: generateSafeDocId('AI'),
      orgId: DEMO_ORG_ID,
      userId: DEMO_USER_UID,
      ...msg,
      createdAt: Timestamp.now(),
    };
    setAiMessages((prev) => [...prev, item]);
  };

  const clearDemoAiMessages = () => {
    setAiMessages([]);
  };

  const updateDemoMember = (memberId: string, updates: Partial<OrgMember>) => {
    setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, ...updates } : m)));
  };

  const createDemoInvite = (
    email: string,
    role: Exclude<UserRole, 'Super Administrator'>,
    department?: string
  ): string => {
    const code = `INV-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    const inv: OrgInvitation = {
      id: code,
      orgId: DEMO_ORG_ID,
      orgName: organization?.name || 'Demo Hospital',
      email: email.trim().toLowerCase(),
      role,
      department,
      invitedBy: DEMO_USER_UID,
      status: 'Pending',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
    setInvitations((prev) => [inv, ...prev]);
    return code;
  };

  return (
    <HospitalDataContext.Provider
      value={{
        loadingData,
        departments,
        members,
        invitations: visibleInvitations,
        equipment,
        vendors,
        contracts,
        calibrations,
        maintenanceSchedules,
        maintenanceRecords,
        breakdowns,
        documents: visibleDocuments,
        complianceTasks,
        staffTraining,
        notifications,
        aiMessages,
        auditLogs: visibleAuditLogs,
        createOrgDoc,
        updateOrgDoc,
        deleteOrgDoc,
        logAudit,
        appendDemoAiMessage,
        clearDemoAiMessages,
        updateDemoMember,
        createDemoInvite,
      }}
    >
      {children}
    </HospitalDataContext.Provider>
  );
}

export function useHospitalData() {
  const ctx = useContext(HospitalDataContext);
  if (!ctx) throw new Error('useHospitalData must be used within HospitalDataProvider');
  return ctx;
}
