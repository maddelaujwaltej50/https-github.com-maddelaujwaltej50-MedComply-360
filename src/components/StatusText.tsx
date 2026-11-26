import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileWarning,
  PauseCircle,
  Wrench,
  XCircle,
} from 'lucide-react';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_MAP: Record<string, Tone> = {
  Operational: 'success',
  Completed: 'success',
  Active: 'success',
  Pass: 'success',
  Resolved: 'success',
  Present: 'success',
  Excellent: 'success',
  Good: 'success',
  Renewed: 'info',
  Upcoming: 'warning',
  Pending: 'warning',
  'Under Maintenance': 'warning',
  'Under Review': 'warning',
  'In Progress': 'info',
  Assigned: 'info',
  'Waiting for Parts': 'warning',
  'Pass with Adjustment': 'warning',
  Scheduled: 'info',
  Fair: 'warning',
  'Needs Attention': 'warning',
  Medium: 'warning',
  Low: 'neutral',
  High: 'danger',
  Critical: 'danger',
  Breakdown: 'danger',
  Overdue: 'danger',
  Expired: 'danger',
  Fail: 'danger',
  Absent: 'danger',
  Condemned: 'danger',
  'Evidence Missing': 'danger',
  Reported: 'warning',
  Decommissioned: 'neutral',
  Cancelled: 'neutral',
  Closed: 'neutral',
};

const TONE_CLASSES: Record<Tone, string> = {
  success: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
  danger: 'text-red-700 dark:text-red-400',
  info: 'text-teal-700 dark:text-teal-400',
  neutral: 'text-slate-600 dark:text-slate-400',
};

export function StatusText({ status, tone }: { status: string; tone?: Tone }) {
  const resolvedTone: Tone = tone || TONE_MAP[status] || 'neutral';

  const Icon =
    resolvedTone === 'success'
      ? CheckCircle2
      : resolvedTone === 'danger'
        ? status === 'Evidence Missing'
          ? FileWarning
          : status === 'Fail' || status === 'Expired' || status === 'Absent'
            ? XCircle
            : AlertCircle
        : resolvedTone === 'warning'
          ? status === 'Under Maintenance'
            ? Wrench
            : Clock
          : resolvedTone === 'info'
            ? Clock
            : PauseCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${TONE_CLASSES[resolvedTone]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
