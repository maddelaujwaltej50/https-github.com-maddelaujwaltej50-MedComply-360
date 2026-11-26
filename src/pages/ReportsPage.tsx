import React from 'react';
import {
  AlertOctagon,
  CalendarClock,
  ClipboardCheck,
  Clock,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Gauge,
  GraduationCap,
  Stethoscope,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import {
  computeDowntimeMinutes,
  exportToCSV,
  exportToPDF,
  formatDate,
  formatDateTime,
  formatDurationMinutes,
  formatINR,
} from '../lib/utils';

export function ReportsPage() {
  const { organization } = useAuth();
  const {
    equipment,
    contracts,
    calibrations,
    maintenanceRecords,
    breakdowns,
    complianceTasks,
    staffTraining,
  } = useHospitalData();

  const reports = [
    {
      id: 'equipment',
      title: 'Equipment Inventory Report',
      description: 'Complete biomedical asset register with IDs, categories, serial numbers, departments, purchase cost & status.',
      count: `${equipment.length} assets`,
      icon: Stethoscope,
      onCSV: () =>
        exportToCSV(
          'medcomply_equipment_inventory',
          ['ID', 'Name', 'Category', 'Manufacturer', 'Model', 'Serial', 'Department', 'Cost (INR)', 'Condition', 'Status'],
          equipment.map((e) => [
            e.equipmentCode,
            e.name,
            e.category,
            e.manufacturer,
            e.modelNumber,
            e.serialNumber,
            e.department,
            e.purchaseCost || 0,
            e.condition,
            e.status,
          ])
        ),
      onPDF: () =>
        exportToPDF({
          title: 'Equipment Inventory Report',
          organization,
          filename: 'medcomply_equipment_inventory',
          summaryMetrics: [
            { label: 'Total Assets', value: String(equipment.length) },
            { label: 'Operational', value: String(equipment.filter((e) => e.status === 'Operational').length) },
            { label: 'Breakdown', value: String(equipment.filter((e) => e.status === 'Breakdown').length) },
            { label: 'Total Value', value: formatINR(equipment.reduce((a, e) => a + (e.purchaseCost || 0), 0)) },
          ],
          headers: ['ID', 'Name', 'Category', 'Serial No.', 'Department', 'Cost', 'Status'],
          rows: equipment.map((e) => [
            e.equipmentCode,
            e.name,
            e.category,
            e.serialNumber,
            e.department,
            formatINR(e.purchaseCost || 0),
            e.status,
          ]),
        }),
    },
    {
      id: 'maintenance',
      title: 'Maintenance History Report',
      description: 'Completed preventive maintenance execution logs, spare parts replaced, technicians & service expenditure.',
      count: `${maintenanceRecords.length} service logs`,
      icon: CalendarClock,
      onCSV: () =>
        exportToCSV(
          'medcomply_maintenance_history',
          ['Date', 'Equipment', 'Department', 'Technician', 'Work Summary', 'Spare Parts', 'Cost (INR)'],
          maintenanceRecords.map((m) => [
            m.performedDate,
            m.equipmentName,
            m.department || '',
            m.technicianName,
            m.workSummary,
            m.sparePartsUsed || '',
            m.cost,
          ])
        ),
      onPDF: () =>
        exportToPDF({
          title: 'Preventive Maintenance History Report',
          organization,
          filename: 'medcomply_maintenance_history',
          summaryMetrics: [
            { label: 'Completed PMs', value: String(maintenanceRecords.length) },
            { label: 'Total PM Spend', value: formatINR(maintenanceRecords.reduce((a, m) => a + m.cost, 0)) },
          ],
          headers: ['Date', 'Equipment', 'Technician', 'Work Summary', 'Spare Parts', 'Cost'],
          rows: maintenanceRecords.map((m) => [
            formatDate(m.performedDate),
            m.equipmentName,
            m.technicianName,
            m.workSummary,
            m.sparePartsUsed || '—',
            formatINR(m.cost),
          ]),
        }),
    },
    {
      id: 'breakdowns',
      title: 'Breakdown & Incident Report',
      description: 'All reported equipment faults, priority tiers, assigned technicians, workflow status & repair costs.',
      count: `${breakdowns.length} tickets`,
      icon: AlertOctagon,
      onCSV: () =>
        exportToCSV(
          'medcomply_breakdown_reports',
          ['Ticket', 'Equipment', 'Department', 'Priority', 'Status', 'Reported At', 'Restored At', 'Technician', 'Repair Cost (INR)'],
          breakdowns.map((b) => [
            b.ticketNumber,
            b.equipmentName,
            b.department || '',
            b.priority,
            b.status,
            b.reportedAt,
            b.restoredAt || '',
            b.assignedTechnician || '',
            b.repairCost || 0,
          ])
        ),
      onPDF: () =>
        exportToPDF({
          title: 'Equipment Breakdown & Complaint Report',
          organization,
          filename: 'medcomply_breakdown_reports',
          summaryMetrics: [
            { label: 'Total Tickets', value: String(breakdowns.length) },
            { label: 'Open Tickets', value: String(breakdowns.filter((b) => b.status !== 'Closed' && b.status !== 'Resolved').length) },
            { label: 'Total Repair Cost', value: formatINR(breakdowns.reduce((a, b) => a + (b.repairCost || 0), 0)) },
          ],
          headers: ['Ticket', 'Equipment', 'Priority', 'Status', 'Reported', 'Technician', 'Cost'],
          rows: breakdowns.map((b) => [
            b.ticketNumber,
            b.equipmentName,
            b.priority,
            b.status,
            formatDateTime(b.reportedAt),
            b.assignedTechnician || 'Unassigned',
            formatINR(b.repairCost || 0),
          ]),
        }),
    },
    {
      id: 'downtime',
      title: 'Equipment Downtime Report',
      description: 'Measured downtime duration calculated from recorded breakdown and restoration timestamps per asset.',
      count: formatDurationMinutes(
        breakdowns.reduce((acc, b) => acc + (b.downtimeMinutes ?? computeDowntimeMinutes(b.reportedAt, b.restoredAt)), 0)
      ),
      icon: Clock,
      onCSV: () =>
        exportToCSV(
          'medcomply_downtime_report',
          ['Ticket', 'Equipment', 'Department', 'Reported At', 'Restored At', 'Downtime (Minutes)', 'Formatted Downtime', 'Status'],
          breakdowns.map((b) => {
            const mins = b.downtimeMinutes ?? computeDowntimeMinutes(b.reportedAt, b.restoredAt);
            return [
              b.ticketNumber,
              b.equipmentName,
              b.department || '',
              b.reportedAt,
              b.restoredAt || 'Ongoing',
              mins,
              formatDurationMinutes(mins),
              b.status,
            ];
          })
        ),
      onPDF: () => {
        const totalMins = breakdowns.reduce(
          (acc, b) => acc + (b.downtimeMinutes ?? computeDowntimeMinutes(b.reportedAt, b.restoredAt)),
          0
        );
        exportToPDF({
          title: 'Biomedical Equipment Downtime Analysis Report',
          organization,
          filename: 'medcomply_downtime_report',
          summaryMetrics: [
            { label: 'Incidents Analyzed', value: String(breakdowns.length) },
            { label: 'Cumulative Downtime', value: formatDurationMinutes(totalMins) },
            {
              label: 'Avg Downtime / Incident',
              value: breakdowns.length > 0 ? formatDurationMinutes(Math.round(totalMins / breakdowns.length)) : '0m',
            },
          ],
          headers: ['Ticket', 'Equipment', 'Department', 'Reported', 'Restored', 'Downtime', 'Status'],
          rows: breakdowns.map((b) => {
            const mins = b.downtimeMinutes ?? computeDowntimeMinutes(b.reportedAt, b.restoredAt);
            return [
              b.ticketNumber,
              b.equipmentName,
              b.department || '—',
              formatDateTime(b.reportedAt),
              b.restoredAt ? formatDateTime(b.restoredAt) : 'Ongoing',
              formatDurationMinutes(mins),
              b.status,
            ];
          }),
        });
      },
    },
    {
      id: 'contracts',
      title: 'AMC / CMC Contracts Report',
      description: 'Active, expiring, renewed, and expired vendor service agreements with annual contract value.',
      count: `${contracts.length} contracts`,
      icon: FileCheck2,
      onCSV: () =>
        exportToCSV(
          'medcomply_amc_cmc_report',
          ['Contract No', 'Type', 'Equipment', 'Vendor', 'Start Date', 'Expiry Date', 'Value (INR)', 'Frequency', 'Status'],
          contracts.map((c) => [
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
        ),
      onPDF: () =>
        exportToPDF({
          title: 'AMC / CMC Service Contracts Report',
          organization,
          filename: 'medcomply_amc_cmc_report',
          summaryMetrics: [
            { label: 'Total Contracts', value: String(contracts.length) },
            {
              label: 'Active Value',
              value: formatINR(contracts.filter((c) => c.status === 'Active').reduce((a, c) => a + c.contractValue, 0)),
            },
          ],
          headers: ['Contract No.', 'Type', 'Equipment', 'Vendor', 'Start', 'Expiry', 'Value', 'Status'],
          rows: contracts.map((c) => [
            c.contractNumber,
            c.contractType,
            c.equipmentName,
            c.vendorName,
            formatDate(c.startDate),
            formatDate(c.expiryDate),
            formatINR(c.contractValue),
            c.status,
          ]),
        }),
    },
    {
      id: 'calibration',
      title: 'Calibration Register Report',
      description: 'Calibration dates, next due schedule, accredited agencies, certificate numbers & pass/fail results.',
      count: `${calibrations.length} calibrations`,
      icon: Gauge,
      onCSV: () =>
        exportToCSV(
          'medcomply_calibration_report',
          ['Equipment', 'Department', 'Calibrated On', 'Next Due', 'Agency', 'Certificate No', 'Result', 'Status'],
          calibrations.map((c) => [
            c.equipmentName,
            c.department || '',
            c.calibrationDate,
            c.nextDueDate,
            c.agencyName,
            c.certificateNumber || '',
            c.result || 'Pass',
            c.status,
          ])
        ),
      onPDF: () =>
        exportToPDF({
          title: 'Biomedical Calibration Register Report',
          organization,
          filename: 'medcomply_calibration_report',
          headers: ['Equipment', 'Department', 'Calibrated', 'Next Due', 'Agency', 'Cert No.', 'Status'],
          rows: calibrations.map((c) => [
            c.equipmentName,
            c.department || '—',
            formatDate(c.calibrationDate),
            formatDate(c.nextDueDate),
            c.agencyName,
            c.certificateNumber || '—',
            c.status,
          ]),
        }),
    },
    {
      id: 'compliance',
      title: 'Hospital Compliance Readiness Report',
      description: 'Checklist progress across all 8 hospital compliance domains with evidence status & audit disclaimer.',
      count: `${complianceTasks.length} checklist items`,
      icon: ClipboardCheck,
      onCSV: () =>
        exportToCSV(
          'medcomply_compliance_report',
          ['Code', 'Domain', 'Requirement', 'Department', 'Owner', 'Due Date', 'Evidence Attached', 'Status'],
          complianceTasks.map((t) => [
            t.standardCode || '',
            t.category,
            t.title,
            t.department,
            t.assignedTo || '',
            t.dueDate,
            t.evidenceUrl ? 'Yes' : 'No',
            t.status,
          ])
        ),
      onPDF: () =>
        exportToPDF({
          title: 'Hospital Compliance Readiness Report',
          organization,
          filename: 'medcomply_compliance_report',
          summaryMetrics: [
            { label: 'Total Items', value: String(complianceTasks.length) },
            { label: 'Completed', value: String(complianceTasks.filter((t) => t.status === 'Completed').length) },
            { label: 'Evidence Missing', value: String(complianceTasks.filter((t) => t.status === 'Evidence Missing').length) },
            { label: 'Overdue', value: String(complianceTasks.filter((t) => t.status === 'Overdue').length) },
          ],
          headers: ['Code', 'Domain', 'Requirement', 'Department', 'Due Date', 'Status'],
          rows: complianceTasks.map((t) => [
            t.standardCode || '—',
            t.category,
            t.title,
            t.department,
            formatDate(t.dueDate),
            t.status,
          ]),
          disclaimer:
            'Internal hospital compliance readiness documentation generated from live facility records. Does not guarantee NABH accreditation or regulatory approval.',
        }),
    },
    {
      id: 'training',
      title: 'Staff Training & Competency Report',
      description: 'Clinical and technical staff training attendance, programs completed & certificate expiry tracking.',
      count: `${staffTraining.length} records`,
      icon: GraduationCap,
      onCSV: () =>
        exportToCSV(
          'medcomply_staff_training_report',
          ['Staff Name', 'Employee ID', 'Department', 'Program', 'Trainer', 'Date', 'Cert Expiry', 'Attendance'],
          staffTraining.map((t) => [
            t.staffName,
            t.employeeId || '',
            t.department,
            t.programName,
            t.trainerName || '',
            t.trainingDate,
            t.expiryDate || '',
            t.attendance,
          ])
        ),
      onPDF: () =>
        exportToPDF({
          title: 'Staff Training & Competency Report',
          organization,
          filename: 'medcomply_staff_training_report',
          headers: ['Staff Name', 'Department', 'Program', 'Training Date', 'Cert Expiry', 'Attendance'],
          rows: staffTraining.map((t) => [
            t.staffName,
            t.department,
            t.programName,
            formatDate(t.trainingDate),
            formatDate(t.expiryDate),
            t.attendance,
          ]),
        }),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          Reports &amp; Audit Exports
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Generate live PDF and CSV reports stamped with {organization?.name} details and generation date
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {reports.map((rep) => {
          const Icon = rep.icon;
          return (
            <div
              key={rep.id}
              className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0C1F3D] dark:text-teal-300">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rep.title}
                    </h2>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {rep.count}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {rep.description}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={rep.onPDF}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0C1F3D] dark:bg-teal-600 hover:opacity-90 rounded-lg transition-opacity cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" /> Export PDF
                </button>
                <button
                  type="button"
                  onClick={rep.onCSV}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
