import React, { useMemo } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileWarning,
  Gauge,
  Stethoscope,
  Wrench,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatusText } from '../components/StatusText';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { daysUntil, formatDate, formatINR } from '../lib/utils';
import type { AppSection } from '../types';

const STATUS_COLORS: Record<string, string> = {
  Operational: '#16A34A',
  'Under Maintenance': '#D97706',
  Breakdown: '#DC2626',
  Decommissioned: '#64748B',
};

const COMPLIANCE_COLORS: Record<string, string> = {
  Completed: '#16A34A',
  'Under Review': '#0D9488',
  Pending: '#D97706',
  'Evidence Missing': '#EA580C',
  Overdue: '#DC2626',
};

export function DashboardPage({ onNavigate }: { onNavigate: (section: AppSection) => void }) {
  const { organization } = useAuth();
  const {
    loadingData,
    equipment,
    contracts,
    calibrations,
    maintenanceSchedules,
    maintenanceRecords,
    breakdowns,
    complianceTasks,
  } = useHospitalData();

  const kpis = useMemo(() => {
    const totalEquipment = equipment.length;
    const operational = equipment.filter((e) => e.status === 'Operational').length;
    const underMaintenance = equipment.filter((e) => e.status === 'Under Maintenance').length;
    const breakdownCount = equipment.filter((e) => e.status === 'Breakdown').length;

    const upcomingMaintenance = maintenanceSchedules.filter((m) => {
      if (m.status === 'Completed') return false;
      const d = daysUntil(m.nextDueDate);
      return d !== null && d <= 30;
    }).length;

    const expiredContracts = contracts.filter((c) => {
      if (c.status === 'Cancelled' || c.status === 'Renewed') return false;
      const d = daysUntil(c.expiryDate);
      return c.status === 'Expired' || (d !== null && d < 0);
    }).length;

    const pendingCalibration = calibrations.filter((c) => {
      const d = daysUntil(c.nextDueDate);
      return c.status === 'Overdue' || c.status === 'Upcoming' || (d !== null && d <= 30);
    }).length;

    const completedCompliance = complianceTasks.filter((t) => t.status === 'Completed').length;
    const compliancePct =
      complianceTasks.length > 0
        ? Math.round((completedCompliance / complianceTasks.length) * 100)
        : 0;

    return {
      totalEquipment,
      operational,
      underMaintenance,
      breakdownCount,
      upcomingMaintenance,
      expiredContracts,
      pendingCalibration,
      compliancePct,
      completedCompliance,
      totalCompliance: complianceTasks.length,
    };
  }, [equipment, contracts, calibrations, maintenanceSchedules, complianceTasks]);

  const statusDistribution = useMemo(() => {
    const counts: Record<string, number> = {
      Operational: 0,
      'Under Maintenance': 0,
      Breakdown: 0,
      Decommissioned: 0,
    };
    equipment.forEach((e) => {
      counts[e.status] = (counts[e.status] || 0) + 1;
    });
    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value, color: STATUS_COLORS[name] || '#64748B' }));
  }, [equipment]);

  const deptDistribution = useMemo(() => {
    const map = new Map<string, number>();
    equipment.forEach((e) => {
      const dept = e.department || 'Unassigned';
      map.set(dept, (map.get(dept) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [equipment]);

  const monthlyMaintenanceTrends = useMemo(() => {
    const map = new Map<string, { month: string; completed: number; spend: number; breakdowns: number }>();
    const ensureMonth = (dateStr?: string) => {
      if (!dateStr || dateStr.length < 7) return null;
      const key = dateStr.slice(0, 7);
      if (!map.has(key)) {
        const d = new Date(`${key}-01`);
        const label = Number.isNaN(d.getTime())
          ? key
          : d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
        map.set(key, { month: label, completed: 0, spend: 0, breakdowns: 0 });
      }
      return map.get(key)!;
    };

    maintenanceRecords.forEach((r) => {
      const bucket = ensureMonth(r.performedDate);
      if (bucket) {
        bucket.completed += 1;
        bucket.spend += Number(r.cost || 0);
      }
    });

    breakdowns.forEach((b) => {
      const bucket = ensureMonth(b.reportedAt);
      if (bucket) {
        bucket.breakdowns += 1;
        bucket.spend += Number(b.repairCost || 0);
      }
    });

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([, v]) => v);
  }, [maintenanceRecords, breakdowns]);

  const breakdownByDept = useMemo(() => {
    const map = new Map<string, number>();
    breakdowns.forEach((b) => {
      const dept = b.department || 'General';
      map.set(dept, (map.get(dept) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([department, tickets]) => ({ department, tickets }))
      .sort((a, b) => b.tickets - a.tickets)
      .slice(0, 6);
  }, [breakdowns]);

  const complianceOverview = useMemo(() => {
    const statuses = ['Completed', 'Under Review', 'Pending', 'Evidence Missing', 'Overdue'];
    return statuses.map((status) => ({
      status,
      count: complianceTasks.filter((t) => t.status === status).length,
      color: COMPLIANCE_COLORS[status],
    }));
  }, [complianceTasks]);

  const upcomingAgenda = useMemo(() => {
    const items: Array<{
      id: string;
      type: 'Preventive Maintenance' | 'Calibration' | 'AMC/CMC Expiry';
      title: string;
      equipmentName: string;
      dueDate: string;
      daysLeft: number | null;
      section: AppSection;
    }> = [];

    maintenanceSchedules.forEach((m) => {
      if (m.status === 'Completed') return;
      const d = daysUntil(m.nextDueDate);
      if (d !== null && d <= 45) {
        items.push({
          id: `pm-${m.id}`,
          type: 'Preventive Maintenance',
          title: m.title,
          equipmentName: m.equipmentName,
          dueDate: m.nextDueDate,
          daysLeft: d,
          section: 'maintenance',
        });
      }
    });

    calibrations.forEach((c) => {
      const d = daysUntil(c.nextDueDate);
      if (d !== null && d <= 45) {
        items.push({
          id: `cal-${c.id}`,
          type: 'Calibration',
          title: `Calibration (${c.agencyName})`,
          equipmentName: c.equipmentName,
          dueDate: c.nextDueDate,
          daysLeft: d,
          section: 'calibration',
        });
      }
    });

    contracts.forEach((c) => {
      if (c.status === 'Cancelled' || c.status === 'Renewed') return;
      const d = daysUntil(c.expiryDate);
      if (d !== null && d <= 90) {
        items.push({
          id: `con-${c.id}`,
          type: 'AMC/CMC Expiry',
          title: `${c.contractType} #${c.contractNumber}`,
          equipmentName: c.equipmentName,
          dueDate: c.expiryDate,
          daysLeft: d,
          section: 'contracts',
        });
      }
    });

    return items
      .sort((a, b) => (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999))
      .slice(0, 8);
  }, [maintenanceSchedules, calibrations, contracts]);

  if (loadingData) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-28 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  const kpiCards: Array<{
    label: string;
    value: string | number;
    subtext: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    target: AppSection;
  }> = [
    {
      label: 'Total Medical Equipment',
      value: kpis.totalEquipment,
      subtext: 'Registered biomedical assets',
      icon: Stethoscope,
      accent: 'text-[#0C1F3D] dark:text-slate-100',
      target: 'equipment',
    },
    {
      label: 'Operational Equipment',
      value: kpis.operational,
      subtext:
        kpis.totalEquipment > 0
          ? `${Math.round((kpis.operational / kpis.totalEquipment) * 100)}% fleet availability`
          : 'No assets registered yet',
      icon: CheckCircle2,
      accent: 'text-emerald-700 dark:text-emerald-400',
      target: 'equipment',
    },
    {
      label: 'Under Maintenance',
      value: kpis.underMaintenance,
      subtext: 'Active servicing or PM',
      icon: Wrench,
      accent: 'text-amber-700 dark:text-amber-400',
      target: 'maintenance',
    },
    {
      label: 'Equipment Breakdown',
      value: kpis.breakdownCount,
      subtext: `${breakdowns.filter((b) => b.status !== 'Closed' && b.status !== 'Resolved').length} open tickets`,
      icon: AlertOctagon,
      accent: 'text-red-700 dark:text-red-400',
      target: 'breakdowns',
    },
    {
      label: 'Upcoming Maintenance',
      value: kpis.upcomingMaintenance,
      subtext: 'Due within 30 days or overdue',
      icon: CalendarClock,
      accent: 'text-teal-700 dark:text-teal-400',
      target: 'maintenance',
    },
    {
      label: 'Expired AMC / CMC',
      value: kpis.expiredContracts,
      subtext: `${contracts.filter((c) => c.status === 'Active').length} active contracts`,
      icon: FileWarning,
      accent: kpis.expiredContracts > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-900 dark:text-slate-100',
      target: 'contracts',
    },
    {
      label: 'Pending Calibration',
      value: kpis.pendingCalibration,
      subtext: 'Upcoming (30d) or overdue',
      icon: Gauge,
      accent: kpis.pendingCalibration > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100',
      target: 'calibration',
    },
    {
      label: 'Compliance Completion',
      value: `${kpis.compliancePct}%`,
      subtext:
        kpis.totalCompliance > 0
          ? `${kpis.completedCompliance} of ${kpis.totalCompliance} tasks completed`
          : 'No checklist tasks added',
      icon: ClipboardCheck,
      accent: 'text-teal-700 dark:text-teal-400',
      target: 'compliance',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Hospital Operations Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {organization?.name} · {organization?.facilityType}
            {organization?.city ? ` · ${organization.city}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('equipment')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Register Equipment
          </button>
          <button
            type="button"
            onClick={() => onNavigate('breakdowns')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-[#0F1B2E] border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            Report Breakdown
          </button>
        </div>
      </div>

      {/* 8 Real KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="text-left bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-teal-500/60 dark:hover:border-teal-500/60 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <Icon className="w-4 h-4 text-slate-400 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors shrink-0" />
              </div>
              <p className={`text-3xl font-bold font-mono tabular-nums mt-2.5 ${card.accent}`}>
                {card.value}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 truncate">
                {card.subtext}
              </p>
            </button>
          );
        })}
      </div>

      {/* Row 1 Charts: Equipment Status Distribution + Department-Wise Distribution */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Equipment Status Distribution
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live operational state across registered fleet
              </p>
            </div>
          </div>

          {statusDistribution.length === 0 ? (
            <EmptyChartState
              message="No biomedical equipment registered yet."
              actionLabel="Add First Equipment"
              onAction={() => onNavigate('equipment')}
            />
          ) : (
            <div className="grid sm:grid-cols-2 gap-4 items-center">
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusDistribution}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {statusDistribution.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5">
                {statusDistribution.map((item) => (
                  <div key={item.name} className="flex items-center justify-between text-xs">
                    <StatusText status={item.name} />
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Department-Wise Equipment Distribution
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registered biomedical devices per clinical unit
              </p>
            </div>
          </div>

          {deptDistribution.length === 0 ? (
            <EmptyChartState
              message="Register equipment with assigned departments to visualize clinical distribution."
              actionLabel="Open Asset Registry"
              onAction={() => onNavigate('equipment')}
            />
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptDistribution} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                  <XAxis dataKey="department" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={48} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Assets" fill="#0D9488" radius={[4, 4, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Row 2 Charts: Monthly Maintenance Trends + Maintenance Expenditure */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Monthly Maintenance &amp; Breakdown Trends
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Completed preventive maintenance vs. reported breakdowns
            </p>
          </div>

          {monthlyMaintenanceTrends.length === 0 ? (
            <EmptyChartState
              message="Completed maintenance records and breakdown tickets will plot monthly trends here."
              actionLabel="Log Maintenance"
              onAction={() => onNavigate('maintenance')}
            />
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyMaintenanceTrends} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="completed"
                    name="PM Completed"
                    stroke="#0D9488"
                    fill="#0D9488"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="breakdowns"
                    name="Breakdowns"
                    stroke="#DC2626"
                    fill="#DC2626"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Maintenance &amp; Repair Expenditure (INR)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Recorded PM expenses and breakdown repair costs by month
            </p>
          </div>

          {monthlyMaintenanceTrends.length === 0 ? (
            <EmptyChartState
              message="Record preventive maintenance costs or breakdown repair expenses to track spend."
              actionLabel="View Maintenance"
              onAction={() => onNavigate('maintenance')}
            />
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyMaintenanceTrends} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip formatter={(value: unknown) => formatINR(Number(value))} />
                  <Bar dataKey="spend" name="Expenditure" fill="#0C1F3D" radius={[4, 4, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Upcoming Maintenance/Calibration/Contract Calendar + Compliance & Breakdown Summary */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Upcoming Maintenance, Calibration &amp; Contract Deadlines
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chronological schedule derived from live hospital records
              </p>
            </div>
          </div>

          {upcomingAgenda.length === 0 ? (
            <EmptyChartState
              message="No upcoming maintenance schedules, calibrations, or expiring contracts found in the next 45–90 days."
              actionLabel="Create PM Schedule"
              onAction={() => onNavigate('maintenance')}
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingAgenda.map((item) => {
                const isOverdue = item.daysLeft !== null && item.daysLeft < 0;
                return (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {item.type} · {item.equipmentName}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <p className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                          {formatDate(item.dueDate)}
                        </p>
                        <p
                          className={`font-mono tabular-nums text-[11px] font-semibold ${
                            isOverdue
                              ? 'text-red-600 dark:text-red-400'
                              : item.daysLeft !== null && item.daysLeft <= 14
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {isOverdue
                            ? `${Math.abs(item.daysLeft!)}d overdue`
                            : `${item.daysLeft}d remaining`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(item.section)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-teal-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        aria-label={`Open ${item.type}`}
                      >
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Compliance Status Overview */}
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Compliance Readiness Overview
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Checklist progress across hospital compliance domains
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('compliance')}
                className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>

            {complianceTasks.length === 0 ? (
              <EmptyChartState
                message="Load configurable NABH-aligned compliance checklists to track audit readiness."
                actionLabel="Open Compliance Module"
                onAction={() => onNavigate('compliance')}
              />
            ) : (
              <div className="space-y-3">
                {complianceOverview.map((row) => {
                  const pct =
                    complianceTasks.length > 0
                      ? Math.round((row.count / complianceTasks.length) * 100)
                      : 0;
                  return (
                    <div key={row.status} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <StatusText status={row.status} />
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: row.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Breakdown Frequency by Department */}
          <div className="bg-white dark:bg-[#0F1B2E] border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Breakdown Frequency by Department
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Recorded breakdown complaints across clinical areas
                </p>
              </div>
            </div>
            {breakdownByDept.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                No breakdown incidents recorded yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {breakdownByDept.map((row) => (
                  <div key={row.department} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 dark:text-slate-300 truncate">
                      {row.department}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-red-700 dark:text-red-400">
                      {row.tickets} {row.tickets === 1 ? 'incident' : 'incidents'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyChartState({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="py-10 px-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
        {message}
      </p>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 border border-teal-600/30 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors cursor-pointer"
      >
        {actionLabel}
      </button>
    </div>
  );
}
