import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Organization } from '../types';

export function formatINR(amount?: number | null): string {
  const num = typeof amount === 'number' && !Number.isNaN(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function daysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function getContractAlertTier(expiryDate: string, status: string): {
  label: string;
  daysLeft: number | null;
  severity: 'critical' | 'warning' | 'info' | 'neutral';
} {
  if (status === 'Cancelled' || status === 'Renewed') {
    return { label: status, daysLeft: null, severity: 'neutral' };
  }
  const days = daysUntil(expiryDate);
  if (days === null) return { label: 'Unknown', daysLeft: null, severity: 'neutral' };
  if (days < 0) return { label: `Expired (${Math.abs(days)}d ago)`, daysLeft: days, severity: 'critical' };
  if (days <= 7) return { label: `Expiring in ${days}d (≤7d)`, daysLeft: days, severity: 'critical' };
  if (days <= 30) return { label: `Expiring in ${days}d (≤30d)`, daysLeft: days, severity: 'warning' };
  if (days <= 60) return { label: `Expiring in ${days}d (≤60d)`, daysLeft: days, severity: 'warning' };
  if (days <= 90) return { label: `Expiring in ${days}d (≤90d)`, daysLeft: days, severity: 'info' };
  return { label: `Active (${days}d left)`, daysLeft: days, severity: 'neutral' };
}

export function computeDowntimeMinutes(reportedAt?: string, restoredAt?: string): number {
  if (!reportedAt) return 0;
  const start = new Date(reportedAt).getTime();
  const end = restoredAt ? new Date(restoredAt).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.round((end - start) / 60000);
}

export function formatDurationMinutes(minutes?: number): string {
  if (!minutes || minutes <= 0) return '0m';
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function advanceDateByFrequency(
  baseDateStr: string,
  frequency: 'Monthly' | 'Quarterly' | 'Semi-Annual' | 'Annual'
): string {
  const base = baseDateStr ? new Date(baseDateStr) : new Date();
  const d = Number.isNaN(base.getTime()) ? new Date() : base;
  const monthsToAdd =
    frequency === 'Monthly'
      ? 1
      : frequency === 'Quarterly'
        ? 3
        : frequency === 'Semi-Annual'
          ? 6
          : 12;
  d.setMonth(d.getMonth() + monthsToAdd);
  return d.toISOString().slice(0, 10);
}

export function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function generateEquipmentCode(department: string, existingCount: number): string {
  const deptCode = (department || 'GEN')
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 3)
    .toUpperCase()
    .padEnd(3, 'X');
  const year = new Date().getFullYear();
  const seq = String(existingCount + 1).padStart(3, '0');
  return `EQ-${deptCode}-${year}-${seq}`;
}

export function generateTicketNumber(existingCount: number): string {
  const year = new Date().getFullYear();
  const seq = String(existingCount + 1).padStart(4, '0');
  return `BRK-${year}-${seq}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'INV-';
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (value: string | number): string => {
    const str = String(value ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToPDF(options: {
  title: string;
  subtitle?: string;
  organization: Organization | null;
  headers: string[];
  rows: (string | number)[][];
  summaryMetrics?: { label: string; value: string }[];
  filename: string;
  disclaimer?: string;
}): void {
  const { title, subtitle, organization, headers, rows, summaryMetrics, filename, disclaimer } = options;
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(12, 31, 61);
  doc.rect(0, 0, pageWidth, 72, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(organization?.name || 'MedComply 360 Healthcare Facility', 36, 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const orgDetails = [
    organization?.facilityType,
    organization?.city && organization?.state ? `${organization.city}, ${organization.state}` : organization?.city,
    organization?.registrationNumber ? `Reg: ${organization.registrationNumber}` : null,
    organization?.nabhRefNumber ? `NABH Ref: ${organization.nabhRefNumber}` : null,
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(orgDetails || 'Hospital Compliance & Biomedical Asset Management', 36, 48);

  doc.setFontSize(8.5);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, pageWidth - 36, 30, { align: 'right' });
  doc.text('MedComply 360', pageWidth - 36, 48, { align: 'right' });

  // Report title
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, 36, 98);

  let startY = 112;
  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(subtitle, 36, 114);
    startY = 128;
  }

  if (summaryMetrics && summaryMetrics.length > 0) {
    const colWidth = (pageWidth - 72) / Math.min(summaryMetrics.length, 4);
    summaryMetrics.slice(0, 4).forEach((m, idx) => {
      const x = 36 + idx * colWidth;
      doc.setFillColor(244, 247, 251);
      doc.roundedRect(x, startY, colWidth - 8, 42, 4, 4, 'F');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(m.label, x + 10, startY + 15);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(m.value, x + 10, startY + 32);
    });
    startY += 56;
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows.length > 0 ? rows.map((r) => r.map((c) => String(c ?? '—'))) : [['No records available in this report']],
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [13, 148, 136],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 36, right: 36 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY + 60;
  if (disclaimer) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(disclaimer, 36, Math.min(finalY + 24, doc.internal.pageSize.getHeight() - 36), {
      maxWidth: pageWidth - 72,
    });
  }

  doc.save(`${filename}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== '') {
      result[k] = v;
    }
  }
  return result;
}
