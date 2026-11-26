import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createInitialDemoData } from '../lib/demoData';
import {
  auth,
  createGoogleProvider,
  db,
  handleFirestoreError,
  OperationType,
  popupRedirectResolver,
} from '../lib/firebase';
import { DEFAULT_DEPARTMENTS } from '../lib/templates';
import { generateSafeDocId, stripUndefined } from '../lib/utils';
import type {
  FacilitySector,
  FacilityType,
  GovtPortalStatus,
  Organization,
  OrgMember,
  UserProfile,
  UserRole,
} from '../types';

const BOOTSTRAPPED_ADMIN_EMAIL = 'maddelaujwaltej50@gmail.com';

const ORG_SUBCOLLECTIONS_FOR_WIPE = [
  'departments',
  'equipment',
  'vendors',
  'contracts',
  'calibration_records',
  'maintenance_schedules',
  'maintenance_records',
  'breakdown_reports',
  'documents',
  'compliance_tasks',
  'staff_training',
  'notifications',
  'invitations',
  'ai_conversations',
  'audit_logs',
  'members',
] as const;

export interface CreateHospitalInput {
  hospitalName: string;
  facilityType: FacilityType;
  sector?: FacilitySector;
  govtAccessEnabled?: boolean;
  abdmHfrId?: string;
  pmjayEmpanelmentId?: string;
  govtDepartment?: string;
  govtPortalStatus?: GovtPortalStatus;
  registrationNumber?: string;
  nabhRefNumber?: string;
  city?: string;
  state?: string;
  address?: string;
  phone?: string;
  email?: string;
  bedCount?: number;
  userDisplayName: string;
  userPhone?: string;
  userDesignation?: string;
}

interface JoinHospitalInput {
  orgId: string;
  inviteCode: string;
  userDisplayName: string;
  userPhone?: string;
  userDesignation?: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  member: OrgMember | null;
  organization: Organization | null;
  effectiveRole: UserRole | null;
  loading: boolean;
  isWorkspaceReady: boolean;
  isDemoMode: boolean;
  demoResetNonce: number;
  resetNotice: string;
  needsOnboarding: boolean;
  needsEmailVerification: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  resetDemoWorkspace: () => void;
  switchDemoRole: (role: UserRole) => void;
  updateDemoOrganization: (updates: Partial<Organization>) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
  createHospitalOrganization: (input: CreateHospitalInput) => Promise<void>;
  joinHospitalWithInvite: (input: JoinHospitalInput) => Promise<void>;
  eraseCurrentOrganization: () => Promise<void>;
  updateUserProfile: (updates: {
    displayName: string;
    phone?: string;
    department?: string;
    designation?: string;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [member, setMember] = useState<OrgMember | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);

  // Server-confirmation guards to prevent Firestore latency-compensation race conditions
  const [memberServerConfirmed, setMemberServerConfirmed] = useState(false);
  const [onboardingCommitPending, setOnboardingCommitPending] = useState(false);
  const [erasingOrg, setErasingOrg] = useState(false);
  const [resetNotice, setResetNotice] = useState('');

  // Demo Mode state
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoOrg, setDemoOrg] = useState<Organization | null>(null);
  const [demoProfile, setDemoProfile] = useState<UserProfile | null>(null);
  const [demoMember, setDemoMember] = useState<OrgMember | null>(null);
  const [demoResetNonce, setDemoResetNonce] = useState(0);

  const popupInFlightRef = useRef(false);
  const autoEraseAttemptedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthInitialized(true);
      if (!user) {
        setProfile(null);
        setMember(null);
        setOrganization(null);
        setMemberServerConfirmed(false);
        setProfileLoaded(true);
      } else {
        setProfileLoaded(false);
      }
    });
    return () => unsub();
  }, []);

  // Listen to user's private profile once authenticated & email verified
  useEffect(() => {
    if (isDemoMode) return;
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setProfile(null);
      setMember(null);
      setOrganization(null);
      setMemberServerConfirmed(false);
      if (authInitialized) setProfileLoaded(true);
      return;
    }

    const userPath = `users/${firebaseUser.uid}`;
    const unsubProfile = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        // Ignore uncommitted local batch writes until confirmed by server
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        } else {
          setProfile(null);
        }
        setProfileLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, userPath);
      }
    );

    return () => unsubProfile();
  }, [firebaseUser, authInitialized, isDemoMode]);

  // Listen to organization & live RBAC membership doc once profile.orgId is known
  useEffect(() => {
    if (isDemoMode) return;
    if (!firebaseUser || !firebaseUser.emailVerified || !profile?.orgId || erasingOrg) {
      setOrganization(null);
      setMember(null);
      setMemberServerConfirmed(false);
      return;
    }

    const orgId = profile.orgId;
    const orgPath = `organizations/${orgId}`;
    const memberPath = `organizations/${orgId}/members/${firebaseUser.uid}`;

    const unsubOrg = onSnapshot(
      doc(db, 'organizations', orgId),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          setOrganization({ id: snap.id, ...(snap.data() as Omit<Organization, 'id'>) });
        } else {
          setOrganization(null);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, orgPath);
      }
    );

    const unsubMember = onSnapshot(
      doc(db, 'organizations', orgId, 'members', firebaseUser.uid),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          const data = { id: snap.id, ...(snap.data() as Omit<OrgMember, 'id'>) };
          setMember(data);
          setMemberServerConfirmed(Boolean(data.active));
        } else {
          setMember(null);
          setMemberServerConfirmed(false);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, memberPath);
      }
    );

    return () => {
      unsubOrg();
      unsubMember();
    };
  }, [firebaseUser, profile?.orgId, isDemoMode, erasingOrg]);

  const eraseOrganizationById = async (orgId: string, uid: string) => {
    setErasingOrg(true);
    setMemberServerConfirmed(false);
    try {
      // Delete all subcollection documents first (members deleted last so org admin rules stay satisfied)
      for (const colName of ORG_SUBCOLLECTIONS_FOR_WIPE) {
        try {
          const colRef = collection(db, 'organizations', orgId, colName);
          const q = query(colRef, where('orgId', '==', orgId));
          const snap = await getDocs(q);
          for (const docSnap of snap.docs) {
            await deleteDoc(docSnap.ref);
          }
        } catch (subErr) {
          console.warn(`Cleanup skipped/partial for ${colName}:`, subErr);
        }
      }

      // Delete organization root and user profile doc
      try {
        await deleteDoc(doc(db, 'organizations', orgId));
      } catch (orgErr) {
        console.warn('Organization doc delete warning:', orgErr);
      }
      try {
        await deleteDoc(doc(db, 'users', uid));
      } catch (userErr) {
        console.warn('User profile doc delete warning:', userErr);
      }

      setOrganization(null);
      setMember(null);
      setProfile(null);
      setProfileLoaded(true);
    } finally {
      setErasingOrg(false);
    }
  };

  // Automatically erase previously entered "Precious Hearts Multi Speciality Hospital" data upon load
  useEffect(() => {
    if (isDemoMode || erasingOrg || !firebaseUser || !organization) return;
    if (/precious\s*hearts/i.test(organization.name) && !autoEraseAttemptedRef.current.has(organization.id)) {
      autoEraseAttemptedRef.current.add(organization.id);
      void eraseOrganizationById(organization.id, firebaseUser.uid).then(() => {
        setResetNotice(
          'Previous "Precious Hearts Multi Speciality Hospital" records have been completely erased. You can now register a new hospital or launch Demo Mode.'
        );
      });
    }
  }, [organization, firebaseUser, isDemoMode, erasingOrg]);

  const eraseCurrentOrganization = async () => {
    if (isDemoMode) {
      resetDemoWorkspace();
      return;
    }
    if (!firebaseUser || !organization?.id) return;
    const prevName = organization.name;
    await eraseOrganizationById(organization.id, firebaseUser.uid);
    setResetNotice(`All records for "${prevName}" have been erased. Your workspace has been reset.`);
  };

  const enterDemoMode = () => {
    const initial = createInitialDemoData();
    setDemoOrg(initial.organization);
    setDemoProfile(initial.profile);
    setDemoMember(initial.members[0]);
    setIsDemoMode(true);
    setDemoResetNonce((n) => n + 1);
  };

  const exitDemoMode = () => {
    setIsDemoMode(false);
    setDemoOrg(null);
    setDemoProfile(null);
    setDemoMember(null);
  };

  const resetDemoWorkspace = () => {
    const initial = createInitialDemoData();
    setDemoOrg(initial.organization);
    setDemoProfile(initial.profile);
    setDemoMember(initial.members[0]);
    setDemoResetNonce((n) => n + 1);
  };

  const switchDemoRole = (role: UserRole) => {
    setDemoProfile((prev) => (prev ? { ...prev, role } : prev));
    setDemoMember((prev) => (prev ? { ...prev, role } : prev));
  };

  const updateDemoOrganization = (updates: Partial<Organization>) => {
    setDemoOrg((prev) => (prev ? { ...prev, ...updates } : prev));
  };

  const signInWithGoogle = async () => {
    if (popupInFlightRef.current) return;
    popupInFlightRef.current = true;
    try {
      setIsDemoMode(false);
      const provider = createGoogleProvider();
      await signInWithPopup(auth, provider, popupRedirectResolver);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/cancelled-popup-request') {
        return;
      }
      throw err;
    } finally {
      popupInFlightRef.current = false;
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setIsDemoMode(false);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    setIsDemoMode(false);
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await updateProfile(cred.user, { displayName: name.trim() });
    }
    await sendEmailVerification(cred.user);
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshAuthUser = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setFirebaseUser({ ...auth.currentUser } as User);
    }
  };

  const logout = async () => {
    if (isDemoMode) {
      exitDemoMode();
      return;
    }
    await signOut(auth);
  };

  const createHospitalOrganization = async (input: CreateHospitalInput) => {
    if (!auth.currentUser || !auth.currentUser.email) {
      throw new Error('You must be signed in with a verified email to register a hospital.');
    }
    setOnboardingCommitPending(true);
    setResetNotice('');
    try {
      const uid = auth.currentUser.uid;
      const userEmail = auth.currentUser.email;
      const orgId = generateSafeDocId('ORG');
      const assignedRole: UserRole =
        userEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
          ? 'Super Administrator'
          : 'Hospital Administrator';

      const isGovtFacility = input.facilityType === 'Government Hospital';
      const sector: FacilitySector =
        input.sector || (isGovtFacility ? 'Government / Public' : 'Private');
      const govtAccessEnabled =
        input.govtAccessEnabled ?? (isGovtFacility || Boolean(input.abdmHfrId || input.pmjayEmpanelmentId));
      const govtPortalStatus: GovtPortalStatus =
        input.govtPortalStatus ||
        (govtAccessEnabled
          ? input.abdmHfrId || input.pmjayEmpanelmentId
            ? 'Verified & Connected'
            : 'Application Submitted'
          : 'Not Linked');

      const batch = writeBatch(db);
      const orgRef = doc(db, 'organizations', orgId);
      const memberRef = doc(db, 'organizations', orgId, 'members', uid);
      const userRef = doc(db, 'users', uid);

      batch.set(
        orgRef,
        stripUndefined({
          name: input.hospitalName.trim().slice(0, 140),
          facilityType: input.facilityType,
          sector,
          govtAccessEnabled,
          abdmHfrId: input.abdmHfrId?.trim().slice(0, 80),
          pmjayEmpanelmentId: input.pmjayEmpanelmentId?.trim().slice(0, 80),
          govtDepartment: input.govtDepartment?.trim().slice(0, 120),
          govtPortalStatus,
          registrationNumber: input.registrationNumber?.trim().slice(0, 80),
          nabhRefNumber: input.nabhRefNumber?.trim().slice(0, 80),
          city: input.city?.trim().slice(0, 80),
          state: input.state?.trim().slice(0, 80),
          address: input.address?.trim().slice(0, 300),
          phone: input.phone?.trim().slice(0, 30),
          email: (input.email?.trim() || userEmail).slice(0, 120),
          bedCount:
            typeof input.bedCount === 'number' && !Number.isNaN(input.bedCount)
              ? Math.max(0, input.bedCount)
              : undefined,
          ownerUid: uid,
          reminderSettings: {
            amcReminderDays: [90, 60, 30, 7],
            calibrationReminderDays: 30,
            maintenanceReminderDays: 14,
            certificateReminderDays: 30,
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      batch.set(
        memberRef,
        stripUndefined({
          uid,
          orgId,
          displayName: input.userDisplayName.trim().slice(0, 100),
          role: assignedRole,
          department: 'Administration',
          active: true,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      batch.set(
        userRef,
        stripUndefined({
          uid,
          displayName: input.userDisplayName.trim().slice(0, 100),
          email: userEmail.slice(0, 160),
          phone: input.userPhone?.trim().slice(0, 30),
          orgId,
          role: assignedRole,
          department: 'Administration',
          designation: input.userDesignation?.trim().slice(0, 100) || assignedRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `organizations/${orgId}`);
      }

      // Seed standard hospital departments so dropdowns are immediately ready
      const deptBatch = writeBatch(db);
      for (const dept of DEFAULT_DEPARTMENTS) {
        const deptId = generateSafeDocId('DEPT');
        deptBatch.set(doc(db, 'organizations', orgId, 'departments', deptId), {
          orgId,
          name: dept.name,
          code: dept.code,
          floor: dept.floor,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const auditId = generateSafeDocId('AUD');
      deptBatch.set(doc(db, 'organizations', orgId, 'audit_logs', auditId), {
        orgId,
        actorUid: uid,
        actorName: input.userDisplayName.trim().slice(0, 120),
        actorRole: assignedRole,
        action: 'HOSPITAL_REGISTERED',
        module: 'Organization',
        targetId: orgId,
        details: `Registered facility "${input.hospitalName.trim()}" (${input.facilityType}${govtAccessEnabled ? ', Government Portal Access Enabled' : ''})`,
        createdAt: serverTimestamp(),
      });

      try {
        await deptBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `organizations/${orgId}/departments`);
      }
    } finally {
      setOnboardingCommitPending(false);
    }
  };

  const joinHospitalWithInvite = async (input: JoinHospitalInput) => {
    if (!auth.currentUser || !auth.currentUser.email) {
      throw new Error('You must be signed in with a verified email.');
    }
    setOnboardingCommitPending(true);
    setResetNotice('');
    try {
      const uid = auth.currentUser.uid;
      const userEmail = auth.currentUser.email;
      const orgId = input.orgId.trim();
      const inviteCode = input.inviteCode.trim().toUpperCase();

      const inviteRef = doc(db, 'organizations', orgId, 'invitations', inviteCode);
      let inviteSnap;
      try {
        inviteSnap = await getDoc(inviteRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `organizations/${orgId}/invitations/${inviteCode}`);
      }

      if (!inviteSnap.exists()) {
        throw new Error('Invitation not found. Verify the Organization ID and Invite Code with your Hospital Administrator.');
      }
      const invite = inviteSnap.data();
      if (invite.status !== 'Pending') {
        throw new Error(`This invitation is already ${invite.status}.`);
      }
      if (String(invite.email).toLowerCase() !== userEmail.toLowerCase()) {
        throw new Error('This invitation was issued for a different email address.');
      }

      const batch = writeBatch(db);
      batch.update(inviteRef, {
        status: 'Accepted',
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'organizations', orgId, 'members', uid),
        stripUndefined({
          uid,
          orgId,
          displayName: input.userDisplayName.trim().slice(0, 100),
          role: invite.role,
          department: invite.department || 'General',
          inviteCode,
          active: true,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.set(
        doc(db, 'users', uid),
        stripUndefined({
          uid,
          displayName: input.userDisplayName.trim().slice(0, 100),
          email: userEmail.slice(0, 160),
          phone: input.userPhone?.trim().slice(0, 30),
          orgId,
          role: invite.role,
          department: invite.department || 'General',
          designation: input.userDesignation?.trim().slice(0, 100) || invite.role,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `organizations/${orgId}/members/${uid}`);
      }
    } finally {
      setOnboardingCommitPending(false);
    }
  };

  const updateUserProfile = async (updates: {
    displayName: string;
    phone?: string;
    department?: string;
    designation?: string;
  }) => {
    if (isDemoMode) {
      setDemoProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: updates.displayName.trim().slice(0, 100),
              phone: (updates.phone || '').trim().slice(0, 30),
              department: (updates.department || '').trim().slice(0, 100),
              designation: (updates.designation || '').trim().slice(0, 100),
            }
          : prev
      );
      setDemoMember((prev) =>
        prev
          ? {
              ...prev,
              displayName: updates.displayName.trim().slice(0, 100),
              department: (updates.department || '').trim().slice(0, 100),
            }
          : prev
      );
      return;
    }

    if (!auth.currentUser || !profile?.orgId) return;
    const uid = auth.currentUser.uid;
    try {
      await updateDoc(doc(db, 'users', uid), {
        displayName: updates.displayName.trim().slice(0, 100),
        phone: (updates.phone || '').trim().slice(0, 30),
        department: (updates.department || '').trim().slice(0, 100),
        designation: (updates.designation || '').trim().slice(0, 100),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'organizations', profile.orgId, 'members', uid), {
        displayName: updates.displayName.trim().slice(0, 100),
        department: (updates.department || '').trim().slice(0, 100),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const activeProfile = isDemoMode ? demoProfile : profile;
  const activeMember = isDemoMode ? demoMember : member;
  const activeOrganization = isDemoMode ? demoOrg : organization;
  const effectiveRole: UserRole | null = isDemoMode
    ? demoMember?.role || demoProfile?.role || 'Super Administrator'
    : member?.active
      ? member.role
      : profile?.role || null;

  const loading = isDemoMode
    ? false
    : erasingOrg || !authInitialized || (Boolean(firebaseUser) && firebaseUser!.emailVerified && !profileLoaded);
  const needsEmailVerification = !isDemoMode && Boolean(firebaseUser && !firebaseUser.emailVerified);
  const needsOnboarding =
    !isDemoMode && Boolean(firebaseUser && firebaseUser.emailVerified && profileLoaded && !profile && !erasingOrg);

  const isWorkspaceReady = isDemoMode
    ? Boolean(demoOrg && demoProfile && demoMember)
    : Boolean(
        firebaseUser &&
          firebaseUser.emailVerified &&
          organization?.id &&
          member?.active &&
          memberServerConfirmed &&
          !onboardingCommitPending &&
          !erasingOrg &&
          effectiveRole
      );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser: isDemoMode ? null : firebaseUser,
        profile: activeProfile,
        member: activeMember,
        organization: activeOrganization,
        effectiveRole,
        loading,
        isWorkspaceReady,
        isDemoMode,
        demoResetNonce,
        resetNotice,
        needsOnboarding,
        needsEmailVerification,
        enterDemoMode,
        exitDemoMode,
        resetDemoWorkspace,
        switchDemoRole,
        updateDemoOrganization,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        requestPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        logout,
        createHospitalOrganization,
        joinHospitalWithInvite,
        eraseCurrentOrganization,
        updateUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
