import type { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'Super Administrator'
  | 'Hospital Administrator'
  | 'Biomedical Engineer'
  | 'Maintenance Technician'
  | 'Compliance Officer'
  | 'Department Manager';

export const USER_ROLES: UserRole[] = [
  'Super Administrator',
  'Hospital Administrator',
  'Biomedical Engineer',
  'Maintenance Technician',
  'Compliance Officer',
  'Department Manager',
];

export const INVITABLE_ROLES: Exclude<UserRole, 'Super Administrator'>[] = [
  'Hospital Administrator',
  'Biomedical Engineer',
  'Maintenance Technician',
  'Compliance Officer',
  'Department Manager',
];

export type FacilityType =
  | 'Government Hospital'
  | 'Multi-Specialty Hospital'
  | 'Nursing Home'
  | 'Diagnostic Centre'
  | 'Specialty Clinic'
  | 'Trauma & Emergency Centre';

export const FACILITY_TYPES: FacilityType[] = [
  'Government Hospital',
  'Multi-Specialty Hospital',
  'Nursing Home',
  'Diagnostic Centre',
  'Specialty Clinic',
  'Trauma & Emergency Centre',
];

export type FacilitySector =
  | 'Government / Public'
  | 'Private'
  | 'Charitable Trust / NGO'
  | 'Public-Private Partnership (PPP)';

export const FACILITY_SECTORS: FacilitySector[] = [
  'Government / Public',
  'Private',
  'Charitable Trust / NGO',
  'Public-Private Partnership (PPP)',
];

export type GovtPortalStatus =
  | 'Not Linked'
  | 'Application Submitted'
  | 'Verified & Connected';

export const GOVT_PORTAL_STATUSES: GovtPortalStatus[] = [
  'Not Linked',
  'Application Submitted',
  'Verified & Connected',
];

export type EquipmentCategory =
  | 'Diagnostic equipment'
  | 'Imaging equipment'
  | 'ICU equipment'
  | 'Operation theatre equipment'
  | 'Laboratory equipment'
  | 'Patient monitoring equipment'
  | 'Life-support equipment'
  | 'General medical equipment';

export const EQUIPMENT_CATEGORIES: EquipmentCategory[] = [
  'Diagnostic equipment',
  'Imaging equipment',
  'ICU equipment',
  'Operation theatre equipment',
  'Laboratory equipment',
  'Patient monitoring equipment',
  'Life-support equipment',
  'General medical equipment',
];

export type EquipmentCondition = 'Excellent' | 'Good' | 'Fair' | 'Needs Attention' | 'Condemned';
export const EQUIPMENT_CONDITIONS: EquipmentCondition[] = [
  'Excellent',
  'Good',
  'Fair',
  'Needs Attention',
  'Condemned',
];

export type EquipmentStatus = 'Operational' | 'Under Maintenance' | 'Breakdown' | 'Decommissioned';
export const EQUIPMENT_STATUSES: EquipmentStatus[] = [
  'Operational',
  'Under Maintenance',
  'Breakdown',
  'Decommissioned',
];

export type ContractType = 'AMC' | 'CMC';
export type ServiceFrequency = 'Monthly' | 'Quarterly' | 'Half-Yearly' | 'Annual';
export type ContractStatus = 'Active' | 'Renewed' | 'Expired' | 'Cancelled';

export type CalibrationResult = 'Pass' | 'Pass with Adjustment' | 'Fail';
export type CalibrationStatus = 'Completed' | 'Upcoming' | 'Overdue';

export type MaintenanceFrequency = 'Monthly' | 'Quarterly' | 'Semi-Annual' | 'Annual';
export type ScheduleStatus = 'Pending' | 'Completed' | 'Overdue';

export type BreakdownPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type BreakdownStatus =
  | 'Reported'
  | 'Assigned'
  | 'In Progress'
  | 'Waiting for Parts'
  | 'Resolved'
  | 'Closed';

export const BREAKDOWN_STATUSES: BreakdownStatus[] = [
  'Reported',
  'Assigned',
  'In Progress',
  'Waiting for Parts',
  'Resolved',
  'Closed',
];

export type DocumentCategory =
  | 'Equipment certificates'
  | 'Calibration certificates'
  | 'AMC/CMC agreements'
  | 'Maintenance reports'
  | 'Purchase invoices'
  | 'Inspection reports'
  | 'Compliance documents'
  | 'Staff training certificates';

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Equipment certificates',
  'Calibration certificates',
  'AMC/CMC agreements',
  'Maintenance reports',
  'Purchase invoices',
  'Inspection reports',
  'Compliance documents',
  'Staff training certificates',
];

export type DocumentAccessLevel = 'All Staff' | 'Engineering & Compliance' | 'Administrators Only';

export type ComplianceCategory =
  | 'Biomedical equipment management'
  | 'Fire safety documentation'
  | 'Electrical safety inspections'
  | 'Equipment maintenance records'
  | 'Calibration documentation'
  | 'Staff training documentation'
  | 'Emergency preparedness'
  | 'Biomedical waste documentation';

export const COMPLIANCE_CATEGORIES: ComplianceCategory[] = [
  'Biomedical equipment management',
  'Fire safety documentation',
  'Electrical safety inspections',
  'Equipment maintenance records',
  'Calibration documentation',
  'Staff training documentation',
  'Emergency preparedness',
  'Biomedical waste documentation',
];

export type ComplianceStatus =
  | 'Completed'
  | 'Pending'
  | 'Overdue'
  | 'Evidence Missing'
  | 'Under Review';

export const COMPLIANCE_STATUSES: ComplianceStatus[] = [
  'Completed',
  'Pending',
  'Overdue',
  'Evidence Missing',
  'Under Review',
];

export type AttendanceStatus = 'Present' | 'Absent' | 'Scheduled';

export type NotificationType =
  | 'AMC Expiry'
  | 'Calibration Overdue'
  | 'Preventive Maintenance'
  | 'Breakdown'
  | 'Certificate Expiry'
  | 'Compliance'
  | 'Staff Training'
  | 'System';

export type NotificationSeverity = 'Info' | 'Warning' | 'Critical';

export interface ReminderSettings {
  amcReminderDays: number[];
  calibrationReminderDays: number;
  maintenanceReminderDays: number;
  certificateReminderDays: number;
}

export interface Organization {
  id: string;
  name: string;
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
  ownerUid: string;
  reminderSettings?: ReminderSettings;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  orgId: string;
  role: UserRole;
  department?: string;
  designation?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrgMember {
  id: string;
  uid: string;
  orgId: string;
  displayName: string;
  role: UserRole;
  department?: string;
  inviteCode?: string;
  active: boolean;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OrgInvitation {
  id: string;
  orgId: string;
  orgName: string;
  email: string;
  role: Exclude<UserRole, 'Super Administrator'>;
  department?: string;
  invitedBy: string;
  status: 'Pending' | 'Accepted' | 'Revoked';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Department {
  id: string;
  orgId: string;
  name: string;
  code?: string;
  headName?: string;
  floor?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Equipment {
  id: string;
  orgId: string;
  equipmentCode: string;
  name: string;
  category: EquipmentCategory;
  manufacturer: string;
  modelNumber: string;
  serialNumber: string;
  purchaseDate?: string;
  installationDate?: string;
  warrantyExpiry?: string;
  department: string;
  location?: string;
  supplierName?: string;
  supplierContact?: string;
  purchaseCost?: number;
  condition: EquipmentCondition;
  status: EquipmentStatus;
  photoUrl?: string;
  invoiceUrl?: string;
  invoiceName?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Vendor {
  id: string;
  orgId: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  gstNumber?: string;
  serviceTypes?: string;
  address?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Contract {
  id: string;
  orgId: string;
  contractNumber: string;
  contractType: ContractType;
  equipmentId: string;
  equipmentName: string;
  equipmentCode?: string;
  vendorName: string;
  vendorContact?: string;
  vendorEmail?: string;
  startDate: string;
  expiryDate: string;
  contractValue: number;
  serviceFrequency: ServiceFrequency;
  status: ContractStatus;
  documentUrl?: string;
  documentName?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CalibrationRecord {
  id: string;
  orgId: string;
  equipmentId: string;
  equipmentName: string;
  equipmentCode?: string;
  department?: string;
  calibrationDate: string;
  nextDueDate: string;
  agencyName: string;
  agencyContact?: string;
  certificateNumber?: string;
  certificateUrl?: string;
  certificateName?: string;
  result?: CalibrationResult;
  status: CalibrationStatus;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MaintenanceSchedule {
  id: string;
  orgId: string;
  equipmentId: string;
  equipmentName: string;
  equipmentCode?: string;
  department?: string;
  title: string;
  frequency: MaintenanceFrequency;
  assignedTechnician: string;
  assignedUid?: string;
  nextDueDate: string;
  lastCompletedDate?: string;
  status: ScheduleStatus;
  checklistSummary?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MaintenanceRecord {
  id: string;
  orgId: string;
  scheduleId?: string;
  equipmentId: string;
  equipmentName: string;
  equipmentCode?: string;
  department?: string;
  performedDate: string;
  technicianName: string;
  workSummary: string;
  sparePartsUsed?: string;
  cost: number;
  reportUrl?: string;
  reportName?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BreakdownReport {
  id: string;
  orgId: string;
  ticketNumber: string;
  equipmentId: string;
  equipmentName: string;
  equipmentCode?: string;
  department?: string;
  description: string;
  priority: BreakdownPriority;
  status: BreakdownStatus;
  reportedByName?: string;
  assignedTechnician?: string;
  reportedAt: string;
  restoredAt?: string;
  downtimeMinutes?: number;
  repairCost?: number;
  resolutionNotes?: string;
  mediaUrl?: string;
  mediaName?: string;
  mediaType?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DocumentRecord {
  id: string;
  orgId: string;
  title: string;
  category: DocumentCategory;
  equipmentId?: string;
  equipmentName?: string;
  fileUrl?: string;
  fileName: string;
  fileSize?: number;
  mimeType?: string;
  expiryDate?: string;
  reminderDays?: number;
  accessLevel: DocumentAccessLevel;
  uploadedByName?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ComplianceTask {
  id: string;
  orgId: string;
  category: ComplianceCategory;
  standardCode?: string;
  title: string;
  description?: string;
  department: string;
  assignedTo?: string;
  dueDate: string;
  status: ComplianceStatus;
  evidenceUrl?: string;
  evidenceName?: string;
  lastReviewedAt?: string;
  reviewedBy?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffTraining {
  id: string;
  orgId: string;
  staffName: string;
  employeeId?: string;
  department: string;
  roleTitle?: string;
  programName: string;
  trainerName?: string;
  trainingDate: string;
  expiryDate?: string;
  attendance: AttendanceStatus;
  certificateUrl?: string;
  certificateName?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  orgId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  relatedModule?: string;
  read: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AiConversationMessage {
  id: string;
  orgId: string;
  userId: string;
  sender: 'user' | 'assistant';
  text: string;
  attachmentName?: string;
  hasImage?: boolean;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  orgId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  module: string;
  targetId?: string;
  details: string;
  createdAt?: Timestamp;
}

export type AppSection =
  | 'dashboard'
  | 'equipment'
  | 'contracts'
  | 'calibration'
  | 'maintenance'
  | 'breakdowns'
  | 'documents'
  | 'compliance'
  | 'training'
  | 'reports'
  | 'notifications'
  | 'settings';

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'Super Administrator' || role === 'Hospital Administrator';
}

export function canManageAssets(role?: UserRole | null): boolean {
  return isAdminRole(role) || role === 'Biomedical Engineer';
}

export function canExecuteMaintenance(role?: UserRole | null): boolean {
  return canManageAssets(role) || role === 'Maintenance Technician';
}

export function canManageCompliance(role?: UserRole | null): boolean {
  return isAdminRole(role) || role === 'Compliance Officer' || role === 'Biomedical Engineer';
}

export function canManageTraining(role?: UserRole | null): boolean {
  return canManageCompliance(role) || role === 'Department Manager';
}

export function canViewAuditLogs(role?: UserRole | null): boolean {
  return isAdminRole(role) || role === 'Compliance Officer';
}

export function allowedDocumentAccessLevels(role?: UserRole | null): DocumentAccessLevel[] {
  if (isAdminRole(role)) {
    return ['All Staff', 'Engineering & Compliance', 'Administrators Only'];
  }
  if (
    role === 'Biomedical Engineer' ||
    role === 'Maintenance Technician' ||
    role === 'Compliance Officer'
  ) {
    return ['All Staff', 'Engineering & Compliance'];
  }
  return ['All Staff'];
}
