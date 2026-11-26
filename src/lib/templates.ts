import type { ComplianceCategory } from '../types';

export interface ComplianceTemplateItem {
  category: ComplianceCategory;
  standardCode: string;
  title: string;
  description: string;
  department: string;
  defaultDaysFromNow: number;
}

export const DEFAULT_DEPARTMENTS = [
  { name: 'Intensive Care Unit (ICU)', code: 'ICU', floor: '2nd Floor' },
  { name: 'Operation Theatre (OT)', code: 'OT', floor: '3rd Floor' },
  { name: 'Emergency & Casualty', code: 'ER', floor: 'Ground Floor' },
  { name: 'Radiology & Imaging', code: 'RAD', floor: 'Ground Floor' },
  { name: 'Pathology & Laboratory', code: 'LAB', floor: '1st Floor' },
  { name: 'Cardiology & Diagnostics', code: 'CARD', floor: '1st Floor' },
  { name: 'Biomedical Engineering', code: 'BME', floor: 'Basement / Utility' },
  { name: 'General Ward', code: 'WARD', floor: '4th Floor' },
];

/**
 * Configurable NABH-aligned hospital readiness checklist template.
 * Administrators can modify, delete, or expand items to match current applicable standards.
 * Note: Completing checklist items assists internal documentation readiness and does not guarantee accreditation.
 */
export const CONFIGURABLE_NABH_TEMPLATES: ComplianceTemplateItem[] = [
  {
    category: 'Biomedical equipment management',
    standardCode: 'FMS.5.a',
    title: 'Maintain updated hospital-wide biomedical equipment asset inventory',
    description: 'Ensure all critical, semi-critical, and general medical devices have unique asset IDs, serial numbers, and department tags.',
    department: 'Biomedical Engineering',
    defaultDaysFromNow: 15,
  },
  {
    category: 'Biomedical equipment management',
    standardCode: 'FMS.5.c',
    title: 'Verify active AMC/CMC coverage for life-support and ICU equipment',
    description: 'Audit active vendor contracts for ventilators, defibrillators, anaesthesia machines, and multipara monitors.',
    department: 'Intensive Care Unit (ICU)',
    defaultDaysFromNow: 20,
  },
  {
    category: 'Equipment maintenance records',
    standardCode: 'FMS.5.d',
    title: 'Quarterly Preventive Maintenance (PM) log verification',
    description: 'Compile signed preventive maintenance checklists and service reports for all scheduled biomedical equipment.',
    department: 'Biomedical Engineering',
    defaultDaysFromNow: 30,
  },
  {
    category: 'Calibration documentation',
    standardCode: 'FMS.5.e',
    title: 'NABL-traceable calibration certificates for critical measurement devices',
    description: 'Verify current calibration certificates for infusion pumps, patient monitors, ECG machines, and laboratory analyzers.',
    department: 'Pathology & Laboratory',
    defaultDaysFromNow: 14,
  },
  {
    category: 'Fire safety documentation',
    standardCode: 'FMS.4.a',
    title: 'Fire NOC validity and monthly fire extinguisher inspection register',
    description: 'Verify valid Fire Safety NOC, pressure gauge checks, hydrant testing, and smoke detector audit logs.',
    department: 'Emergency & Casualty',
    defaultDaysFromNow: 25,
  },
  {
    category: 'Electrical safety inspections',
    standardCode: 'FMS.6.b',
    title: 'Earth pit resistance, UPS backup, and DG load-test inspection report',
    description: 'Document periodic electrical safety testing for ICU, OT, and imaging power supply circuits and isolation panels.',
    department: 'Operation Theatre (OT)',
    defaultDaysFromNow: 30,
  },
  {
    category: 'Staff training documentation',
    standardCode: 'HRM.6.a',
    title: 'Clinical staff hands-on training on critical medical device operation',
    description: 'Maintain attendance registers and competency certificates for nursing and OT staff trained on life-support equipment.',
    department: 'Intensive Care Unit (ICU)',
    defaultDaysFromNow: 21,
  },
  {
    category: 'Emergency preparedness',
    standardCode: 'FMS.4.c',
    title: 'Mock fire & disaster evacuation drill report (Code Red / Code Blue)',
    description: 'Record semi-annual emergency drill observations, response times, and corrective action items.',
    department: 'Emergency & Casualty',
    defaultDaysFromNow: 45,
  },
  {
    category: 'Biomedical waste documentation',
    standardCode: 'HIC.5.a',
    title: 'BMW authorization, daily barcode segregation log & CBWTF manifests',
    description: 'Verify active Pollution Control Board BMW authorization and monthly biomedical waste handover manifests.',
    department: 'Pathology & Laboratory',
    defaultDaysFromNow: 10,
  },
];
