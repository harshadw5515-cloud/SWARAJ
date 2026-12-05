import React, { useEffect, useMemo, useState } from 'react';
import {
  Factory,
  Package,
  ClipboardList,
  BarChart3,
  ChevronRight,
  ChevronDown,
  LogOut,
  Lock,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Flame,
  Calculator,
  Cloud,
  ShieldCheck,
  ArrowUpRight,
} from 'lucide-react';
import {
  canOpenScreen,
  type AppScreen,
  type FactorySession,
  type MachineItem,
  type OrderItem,
  type StockItem,
  type SubOrderItem,
  type TimelineEvent,
  type WorkerItem,
} from '../types';
import {
  AGING_THRESHOLD_PRESETS,
  computeWorkloadSummary,
} from '../utils/stageAging';

interface DashboardViewProps {
  session: FactorySession;
  googleEmail: string;
  machines: MachineItem[];
  workers: WorkerItem[];
  stockItems: StockItem[];
  orders: OrderItem[];
  subOrders: SubOrderItem[];
  timelineEvents: TimelineEvent[];
  materialTemplatesCount: number;
  agingThresholdHours: number;
  onChangeAgingThreshold: (hours: number) => void;
  onOpenOrderItem: (orderId: string, subOrderId?: string) => void;
  onNavigate: (screen: AppScreen) => void;
  onLogout: () => void;
}

export function DashboardView({
  session,
  googleEmail,
  machines,
  workers,
  stockItems,
  orders,
  subOrders,
  timelineEvents,
  materialTemplatesCount,
  agingThresholdHours,
  onChangeAgingThreshold,
  onOpenOrderItem,
  onNavigate,
  onLogout,
}: DashboardViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showWorkloadPanel, setShowWorkloadPanel] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const workload = useMemo(
    () => computeWorkloadSummary(subOrders, timelineEvents, agingThresholdHours, nowMs),
    [subOrders, timelineEvents, agingThresholdHours, nowMs]
  );

  const totalStockUnits = stockItems.reduce((sum, s) => sum + s.quantity, 0);
  const outOfStockCount = stockItems.filter((s) => s.quantity === 0).length;
  const activeOrdersCount = orders.filter((o) => o.status === 'Active').length;
  const completedOrdersCount = orders.filter((o) => o.status === 'Completed').length;
  const deliveredOrdersCount = orders.filter((o) => o.status === 'Delivered').length;
  const finishedOrdersCount = completedOrdersCount + deliveredOrdersCount;
  const completionRate =
    orders.length > 0 ? Math.round((finishedOrdersCount / orders.length) * 100) : 0;

  const cards: {
    id: AppScreen;
    title: string;
    subtitle: string;
    metricValue: string;
    metricLabel: string;
    secondaryMeta: string;
    statusText: string;
    statusTone: string;
    icon: React.ReactNode;
    iconBoxClass: string;
    metricClass: string;
    topGlowClass: string;
  }[] = [
    {
      id: 'production',
      title: 'Production',
      subtitle: 'Particle, Solidwood & Cushion machine & assembly logs',
      metricValue: `${machines.length + workers.length}`,
      metricLabel: 'Units & Staff',
      secondaryMeta: `${machines.length} Machines/Ops · ${workers.length} Assembly Workers`,
      statusText: machines.length + workers.length > 0 ? 'Floor Active' : 'No Units Yet',
      statusTone: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
      icon: <Factory className="w-5 h-5" />,
      iconBoxClass: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
      metricClass: 'text-slate-950',
      topGlowClass: 'group-hover:border-indigo-300',
    },
    {
      id: 'stock',
      title: 'Stock Inventory',
      subtitle: 'Categories, unit counts, and live stock availability',
      metricValue: `${totalStockUnits}`,
      metricLabel: 'Total Units',
      secondaryMeta: `${stockItems.length} Categories · ${outOfStockCount} Out of Stock`,
      statusText: outOfStockCount > 0 ? `${outOfStockCount} Out of Stock` : 'Stock Healthy',
      statusTone:
        outOfStockCount > 0
          ? 'bg-amber-50 text-amber-700 border-amber-200/80'
          : 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
      icon: <Package className="w-5 h-5" />,
      iconBoxClass: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
      metricClass: 'text-emerald-700',
      topGlowClass: 'group-hover:border-emerald-300',
    },
    {
      id: 'orders',
      title: 'Order Tracking & Handover',
      subtitle: 'Main orders, sub-orders, stage handovers & dispatch',
      metricValue: `${activeOrdersCount}`,
      metricLabel: 'Active Orders',
      secondaryMeta: `${completedOrdersCount} Completed · ${deliveredOrdersCount} Delivered · ${subOrders.length} Sub-Orders`,
      statusText: activeOrdersCount > 0 ? `${activeOrdersCount} In Pipeline` : 'Queue Clear',
      statusTone:
        activeOrdersCount > 0
          ? 'bg-amber-50 text-amber-700 border-amber-200/80'
          : 'bg-slate-100 text-slate-600 border-slate-200',
      icon: <ClipboardList className="w-5 h-5" />,
      iconBoxClass: 'bg-amber-50 text-amber-600 border-amber-200/80',
      metricClass: 'text-amber-700',
      topGlowClass: 'group-hover:border-amber-300',
    },
    {
      id: 'analytics',
      title: 'Analytics & Reports',
      subtitle: 'Completion rates, stage breakdown & top products',
      metricValue: `${completionRate}%`,
      metricLabel: 'Completion Rate',
      secondaryMeta: `${orders.length} Total Orders · ${finishedOrdersCount} Finished`,
      statusText: completionRate >= 70 ? 'On Target' : 'Live Insights',
      statusTone:
        completionRate >= 70
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
          : 'bg-sky-50 text-sky-700 border-sky-200/80',
      icon: <BarChart3 className="w-5 h-5" />,
      iconBoxClass: 'bg-sky-50 text-sky-600 border-sky-200/80',
      metricClass: 'text-slate-950',
      topGlowClass: 'group-hover:border-sky-300',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Executive Control Panel Top Welcome & Status Bar (Single Clean Logout) */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1120] via-[#111827] to-[#1E293B] border border-slate-800 ring-1 ring-inset ring-white/10 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.45)] p-5 sm:p-7 mb-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 w-72 h-72 rounded-full bg-indigo-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-sky-500/10 blur-3xl"
        />

        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-sans text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
                {session.email}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/35 text-indigo-200 text-xs font-semibold whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                {session.role}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span>Cloud Sync Connected</span>
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-400 truncate max-w-[260px] sm:max-w-none">
                {googleEmail}
              </span>
            </div>
          </div>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onLogout}
              aria-label="Logout"
              className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 text-slate-300" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Module Control Tiles — All 4 ALWAYS Visible; Restricted Roles Get Denied on Click */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {cards.map((card) => {
          const allowed = canOpenScreen(session.role, card.id);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.id)}
              className={`group text-left bg-white border border-slate-200/90 ${card.topGlowClass} rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-10px_rgba(15,23,42,0.08)] hover:shadow-[0_14px_28px_-14px_rgba(15,23,42,0.16)] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col justify-between min-h-[188px]`}
            >
              <div className="flex items-start justify-between gap-3 w-full">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl border ${card.iconBoxClass} flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-[1.03]`}
                  >
                    {card.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-sans text-base sm:text-lg font-bold text-slate-950 group-hover:text-indigo-700 transition-colors tracking-tight">
                        {card.title}
                      </h2>
                      {!allowed && (
                        <Lock
                          className="w-3.5 h-3.5 text-slate-400 shrink-0"
                          aria-label="Restricted role access"
                        />
                      )}
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-500 mt-1 leading-snug">
                      {card.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                      allowed
                        ? card.statusTone
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {allowed ? card.statusText : 'Restricted'}
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/80 group-hover:bg-slate-900 group-hover:border-slate-900 flex items-center justify-center shrink-0 transition-colors">
                    <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-white transition-colors" />
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-2 w-full">
                <div className="flex items-baseline gap-2.5">
                  <span
                    className={`text-3xl font-bold font-mono tabular-nums leading-none tracking-tight ${card.metricClass}`}
                  >
                    {card.metricValue}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {card.metricLabel}
                  </span>
                </div>
                <span className="text-xs text-slate-500 sm:text-right truncate font-medium">
                  {card.secondaryMeta}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Admin-Only Material Calculator Entry (Hidden for all non-Admin roles) */}
      {session.role === 'Admin' && (
        <div className="mt-4 sm:mt-5">
          <button
            type="button"
            onClick={() => onNavigate('materials')}
            className="group w-full text-left bg-white border border-slate-200/90 hover:border-violet-300 rounded-2xl p-4.5 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-10px_rgba(15,23,42,0.08)] hover:shadow-[0_14px_28px_-14px_rgba(15,23,42,0.16)] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-violet-50 text-violet-600 border border-violet-200/80 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-[1.03]">
                <Calculator className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-sans text-base sm:text-lg font-bold text-slate-950 group-hover:text-violet-700 transition-colors tracking-tight">
                    Material Calculator
                  </h2>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200/80 text-violet-700 text-[11px] font-semibold whitespace-nowrap">
                    Admin Only
                  </span>
                </div>
                <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5 truncate">
                  Standard furniture sizes, per-unit part materials &amp; quantity multiplier ·{' '}
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {materialTemplatesCount}
                  </span>{' '}
                  saved item{materialTemplatesCount === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200/80 group-hover:bg-slate-900 group-hover:border-slate-900 flex items-center justify-center shrink-0 transition-colors">
              <ArrowUpRight className="w-4 h-4 text-slate-500 group-hover:text-white transition-colors" />
            </div>
          </button>
        </div>
      )}

      {/* Compact Collapsed Toggle for Stage Workload & Bottlenecks */}
      <section className="mt-5">
        <button
          type="button"
          onClick={() => setShowWorkloadPanel((prev) => !prev)}
          aria-expanded={showWorkloadPanel}
          className="w-full min-h-[54px] px-4 sm:px-5 py-3 rounded-2xl bg-white border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all flex items-center justify-between gap-3 cursor-pointer text-left"
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 border border-rose-200/80 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <span className="font-sans text-sm sm:text-base font-bold text-slate-950 tracking-tight">
              Stage Workload &amp; Bottlenecks
            </span>
            {workload.bottleneckStage && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold whitespace-nowrap">
                {workload.bottleneckStage.shortLabel}: {workload.bottleneckStage.pendingCount}
              </span>
            )}
            {workload.delayedItems.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {workload.delayedItems.length} delayed
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
            <span className="hidden sm:inline">{showWorkloadPanel ? 'Hide' : 'Inspect'}</span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                showWorkloadPanel ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {showWorkloadPanel && (
          <div className="mt-2.5 bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_4px_18px_-8px_rgba(15,23,42,0.08)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-sans text-base sm:text-lg font-bold text-slate-950 tracking-tight">
                    Department Pending &amp; Delays
                  </h2>
                  {workload.bottleneckStage && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                      <Flame className="w-3.5 h-3.5 shrink-0" />
                      Bottleneck: {workload.bottleneckStage.shortLabel} (
                      {workload.bottleneckStage.pendingCount} pending
                      {workload.bottleneckStage.delayedCount > 0
                        ? ` · ${workload.bottleneckStage.delayedCount} delayed`
                        : ''}
                      )
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {workload.totalPendingItems} active item
                  {workload.totalPendingItems === 1 ? '' : 's'} across departments ·{' '}
                  {workload.delayedItems.length} exceeding {agingThresholdHours}h threshold
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="dashboard-aging-threshold"
                  className="text-xs font-semibold text-slate-600 whitespace-nowrap flex items-center gap-1"
                >
                  <Clock className="w-3.5 h-3.5 text-indigo-600" />
                  Delay alert:
                </label>
                <select
                  id="dashboard-aging-threshold"
                  value={agingThresholdHours}
                  onChange={(e) => onChangeAgingThreshold(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  {AGING_THRESHOLD_PRESETS.map((hrs) => (
                    <option key={hrs} value={hrs}>
                      &gt; {hrs}h
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Pending Count Grid per Stage with Bottleneck Highlight */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-4">
              {workload.stageStats.map((st) => (
                <div
                  key={st.stage}
                  className={`rounded-xl p-3.5 text-center transition-all relative border ${
                    st.isBottleneck
                      ? 'bg-rose-50/70 border-rose-400 text-slate-950 shadow-xs'
                      : 'bg-slate-50/80 border-slate-200/80 text-slate-900'
                  }`}
                >
                  {st.isBottleneck && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold tracking-wide mb-1.5">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      Bottleneck
                    </span>
                  )}
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums leading-none ${
                      st.isBottleneck ? 'text-rose-700' : 'text-slate-950'
                    }`}
                  >
                    {st.pendingCount}
                  </p>
                  <p className="text-xs font-semibold mt-1.5 truncate text-slate-700">
                    {st.shortLabel}
                  </p>
                  <p
                    className={`text-[11px] font-mono tabular-nums mt-1 ${
                      st.delayedCount > 0 ? 'text-rose-600 font-bold' : 'text-slate-500'
                    }`}
                  >
                    {st.delayedCount > 0
                      ? `${st.delayedCount} > ${agingThresholdHours}h`
                      : st.pendingCount > 0
                        ? 'On schedule'
                        : 'Clear'}
                  </p>
                </div>
              ))}
            </div>

            {/* Aging / Delayed Items Alert List */}
            <div className="mt-4 pt-4 border-t border-slate-100">
              {workload.delayedItems.length === 0 ? (
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50/80 border border-emerald-200/80 rounded-xl px-3.5 py-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    No delayed items — all active items have stayed under the {agingThresholdHours}
                    -hour stage threshold.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Aging / Delayed Items (&gt; {agingThresholdHours}h in stage)
                    </p>
                    <span className="text-[11px] font-mono font-semibold text-slate-500 tabular-nums">
                      {workload.delayedItems.length} item
                      {workload.delayedItems.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-100 border border-rose-200/80 rounded-xl overflow-hidden bg-white">
                    {workload.delayedItems.slice(0, 6).map((item) => (
                      <button
                        key={item.subOrder.id}
                        type="button"
                        onClick={() => onOpenOrderItem(item.subOrder.orderId, item.subOrder.id)}
                        className="w-full px-3.5 py-2.5 hover:bg-rose-50/60 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-indigo-700 tabular-nums">
                              {item.subOrder.subOrderCode}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold text-slate-950 truncate">
                              {item.subOrder.itemName}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {item.subOrder.customerName} · {item.subOrder.quantity} unit
                            {item.subOrder.quantity === 1 ? '' : 's'} · Stage:{' '}
                            <strong className="text-slate-800">
                              {item.subOrder.stage === 'Completed'
                                ? 'Ready / Dispatch'
                                : item.subOrder.stage}
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-50 border border-rose-200 text-rose-700 font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {item.durationLabel}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </button>
                    ))}
                  </div>

                  {workload.delayedItems.length > 6 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      View all {workload.delayedItems.length} delayed items in Order Tracking &rarr;
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Compact Executive Live Snapshot Ribbon (Bottom Summary Metrics) */}
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] divide-y lg:divide-y-0 divide-x divide-slate-100 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4">
          <p className="text-xs font-medium text-slate-500">Active Pipeline</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
              {activeOrdersCount}
            </span>
            <span className="text-xs font-mono tabular-nums text-amber-600 font-semibold">
              {subOrders.length} items
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 sm:py-4">
          <p className="text-xs font-medium text-slate-500">Order Completion</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {completionRate}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {finishedOrdersCount}/{orders.length} done
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 sm:py-4">
          <p className="text-xs font-medium text-slate-500">Live Stock Units</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-950">
              {totalStockUnits}
            </span>
            <span
              className={`text-xs font-mono tabular-nums font-semibold ${
                outOfStockCount > 0 ? 'text-amber-600' : 'text-emerald-600'
              }`}
            >
              {outOfStockCount > 0 ? `${outOfStockCount} empty` : `${stockItems.length} SKUs`}
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3.5 sm:py-4">
          <p className="text-xs font-medium text-slate-500">Stage Delays (&gt;{agingThresholdHours}h)</p>
          <div className="flex items-baseline gap-2 mt-1">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                workload.delayedItems.length > 0 ? 'text-rose-600' : 'text-slate-950'
              }`}
            >
              {workload.delayedItems.length}
            </span>
            <span
              className={`text-xs font-semibold ${
                workload.delayedItems.length > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {workload.delayedItems.length > 0 ? 'Needs review' : 'On schedule'}
            </span>
          </div>
        </div>
      </div>

      {/* Clean Executive Role Context Footer */}
      <div className="mt-5 px-4 sm:px-5 py-3.5 rounded-xl bg-white border border-slate-200/90 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          Signed in as <strong className="text-slate-900">{session.role}</strong>
          {session.role === 'Marketing' && ' — Read-Only access to Stock Inventory and Orders'}
          {session.role === 'Office' && ' — Order creation & order viewing enabled'}
          {['Production', 'Polish', 'Cushion', 'Dispatch'].includes(session.role) &&
            ' — Order stage handover actions enabled'}
          {session.role === 'Admin' && ' — Full administrative access across all modules'}
        </span>
        <span className="text-slate-900 font-semibold tracking-tight">SWARAJ FURNITURE</span>
      </div>
    </div>
  );
}
