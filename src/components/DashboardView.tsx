import React, { useEffect, useMemo, useState } from 'react';
import {
  Factory,
  Package,
  ClipboardList,
  BarChart3,
  ChevronRight,
  ChevronDown,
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
    leftAccentClass: string;
    hoverTitleClass: string;
    icon: React.ReactNode;
    iconBoxClass: string;
    metricClass: string;
  }[] = [
    {
      id: 'production',
      title: 'Production',
      subtitle: 'Particle, Solidwood & Cushion machine and assembly floor logs',
      metricValue: `${machines.length + workers.length}`,
      metricLabel: 'Units & Staff',
      secondaryMeta: `${machines.length} Machines/Ops · ${workers.length} Assembly Workers`,
      statusText: machines.length + workers.length > 0 ? 'Floor Active' : 'No Units Yet',
      statusTone: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
      leftAccentClass: 'border-l-4 border-l-[#D97706]',
      hoverTitleClass: 'group-hover:text-[#B45309]',
      icon: <Factory className="w-5 h-5" />,
      iconBoxClass: 'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A]',
      metricClass: 'text-[#0F172A]',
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
          ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
          : 'bg-[#CCFBF1] text-[#0F766E] border-[#99F6E4]',
      leftAccentClass: 'border-l-4 border-l-[#0F766E]',
      hoverTitleClass: 'group-hover:text-[#0F766E]',
      icon: <Package className="w-5 h-5" />,
      iconBoxClass: 'bg-[#CCFBF1] text-[#0F766E] border-[#99F6E4]',
      metricClass: 'text-[#0F766E]',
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
          ? 'bg-[#E0E7FF] text-[#3730A3] border-[#C7D2FE]'
          : 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
      leftAccentClass: 'border-l-4 border-l-[#3730A3]',
      hoverTitleClass: 'group-hover:text-[#3730A3]',
      icon: <ClipboardList className="w-5 h-5" />,
      iconBoxClass: 'bg-[#E0E7FF] text-[#3730A3] border-[#C7D2FE]',
      metricClass: 'text-[#3730A3]',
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
          ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
          : 'bg-[#FFEDD5] text-[#B45309] border-[#FED7AA]',
      leftAccentClass: 'border-l-4 border-l-[#B45309]',
      hoverTitleClass: 'group-hover:text-[#B45309]',
      icon: <BarChart3 className="w-5 h-5" />,
      iconBoxClass: 'bg-[#FFEDD5] text-[#B45309] border-[#FED7AA]',
      metricClass: 'text-[#B45309]',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Deep Charcoal-Indigo to Slate-Teal Top Executive Hero Card */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#131C26] via-[#182534] to-[#1E2D3D] border border-[#2A3B4D] ring-1 ring-inset ring-white/5 shadow-[0_16px_38px_-16px_rgba(15,23,42,0.55)] p-5 sm:p-6 mb-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-[#E08A3C]/16 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#0F766E]/18 blur-3xl"
        />

        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#E08A3C] tracking-wide uppercase">
              Workshop Control Panel
            </p>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
                {session.email}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#E08A3C]/20 border border-[#E08A3C]/45 text-[#F6BE84] text-xs font-semibold whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5 text-[#E08A3C] shrink-0" />
                {session.role}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#CBD5E1] sm:text-right">
            <span className="inline-flex items-center gap-1.5 text-[#34D399] font-semibold">
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span>Cloud Sync Connected</span>
            </span>
            <span className="text-[#475569]" aria-hidden="true">
              ·
            </span>
            <span className="text-[#94A3B8] font-mono text-[11px] truncate max-w-[260px] sm:max-w-[240px]">
              {googleEmail}
            </span>
          </div>
        </div>
      </div>

      {/* Main Module Cards — Crisp White with 4px Module-Specific Colored Left Accent Bars */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {cards.map((card) => {
          const allowed = canOpenScreen(session.role, card.id);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.id)}
              className={`group text-left bg-white border border-[#CBD5E1] ${card.leftAccentClass} hover:border-[#94A3B8] rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)] hover:shadow-[0_16px_30px_-14px_rgba(15,23,42,0.2)] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col justify-between min-h-[204px]`}
            >
              {/* Top Row: Icon Badge + Status Pill + Arrow */}
              <div className="flex items-center justify-between gap-3 w-full">
                <div
                  className={`w-11 h-11 rounded-xl border ${card.iconBoxClass} flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-[1.03]`}
                >
                  {card.icon}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                      allowed
                        ? card.statusTone
                        : 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]'
                    }`}
                  >
                    {!allowed && <Lock className="w-3 h-3 shrink-0" />}
                    {allowed ? card.statusText : 'Restricted'}
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-[#F1F5F9] border border-[#CBD5E1] group-hover:bg-[#131C26] group-hover:border-[#131C26] flex items-center justify-center shrink-0 transition-colors">
                    <ArrowUpRight className="w-4 h-4 text-[#475569] group-hover:text-[#E08A3C] transition-colors" />
                  </div>
                </div>
              </div>

              {/* Middle Row: Title & Concise Description */}
              <div className="mt-4">
                <h2
                  className={`text-lg font-bold text-[#0F172A] ${card.hoverTitleClass} transition-colors tracking-tight`}
                >
                  {card.title}
                </h2>
                <p className="text-xs sm:text-[13px] text-[#475569] mt-1 leading-relaxed">
                  {card.subtitle}
                </p>
              </div>

              {/* Bottom Metric Row: Large Tabular JetBrains Mono KPI + Secondary Stats */}
              <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-end justify-between gap-2 w-full">
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-bold font-mono tabular-nums leading-none tracking-tight ${card.metricClass}`}
                  >
                    {card.metricValue}
                  </span>
                  <span className="text-xs font-semibold text-[#64748B]">
                    {card.metricLabel}
                  </span>
                </div>
                <span className="text-xs text-[#64748B] sm:text-right truncate font-mono tabular-nums">
                  {card.secondaryMeta}
                </span>
              </div>
            </button>
          );
        })}

        {/* Admin-Only Material Calculator Card (Slate-Teal 4px left accent bar) */}
        {session.role === 'Admin' && (
          <button
            type="button"
            onClick={() => onNavigate('materials')}
            className="group md:col-span-2 text-left bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] hover:border-[#94A3B8] rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)] hover:shadow-[0_16px_30px_-14px_rgba(15,23,42,0.2)] hover:-translate-y-0.5 transition-all duration-150 cursor-pointer flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="w-11 h-11 rounded-xl bg-[#CCFBF1] text-[#0F766E] border border-[#99F6E4] flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-[1.03]">
                <Calculator className="w-5 h-5" />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#E0E7FF] border border-[#C7D2FE] text-[#3730A3] text-[11px] font-semibold whitespace-nowrap">
                  Admin Only
                </span>
                <div className="w-8 h-8 rounded-lg bg-[#F1F5F9] border border-[#CBD5E1] group-hover:bg-[#131C26] group-hover:border-[#131C26] flex items-center justify-center shrink-0 transition-colors">
                  <ArrowUpRight className="w-4 h-4 text-[#475569] group-hover:text-[#E08A3C] transition-colors" />
                </div>
              </div>
            </div>

            <div className="mt-4">
              <h2 className="text-lg font-bold text-[#0F172A] group-hover:text-[#0F766E] transition-colors tracking-tight">
                Material Calculator
              </h2>
              <p className="text-xs sm:text-[13px] text-[#475569] mt-1 leading-relaxed">
                Standard furniture sizes, per-unit part materials &amp; quantity multiplier
              </p>
            </div>

            <div className="mt-5 pt-4 border-t border-[#E2E8F0] flex flex-col sm:flex-row sm:items-end justify-between gap-2 w-full">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold font-mono tabular-nums leading-none tracking-tight text-[#0F766E]">
                  {materialTemplatesCount}
                </span>
                <span className="text-xs font-semibold text-[#64748B]">
                  Saved Item{materialTemplatesCount === 1 ? '' : 's'}
                </span>
              </div>
              <span className="text-xs text-[#64748B] sm:text-right font-medium">
                Single item &amp; multi-item batch estimating
              </span>
            </div>
          </button>
        )}
      </div>

      {/* Compact Collapsed Toggle for Stage Workload & Bottlenecks */}
      <section className="mt-5">
        <button
          type="button"
          onClick={() => setShowWorkloadPanel((prev) => !prev)}
          aria-expanded={showWorkloadPanel}
          className={`w-full min-h-[54px] px-4 sm:px-5 py-3 rounded-2xl bg-white border border-[#CBD5E1] border-l-4 ${
            workload.delayedItems.length > 0 ? 'border-l-[#DC2626]' : 'border-l-[#334155]'
          } hover:border-[#94A3B8] shadow-[0_1px_2px_rgba(15,23,42,0.05),0_8px_22px_-12px_rgba(15,23,42,0.1)] transition-all flex items-center justify-between gap-3 cursor-pointer text-left`}
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <span className="text-sm sm:text-base font-bold text-[#0F172A] tracking-tight">
              Stage Workload &amp; Bottlenecks
            </span>
            {workload.bottleneckStage && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                {workload.bottleneckStage.shortLabel}: {workload.bottleneckStage.pendingCount}
              </span>
            )}
            {workload.delayedItems.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#FDE68A] text-[#B45309] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {workload.delayedItems.length} delayed
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#475569] shrink-0">
            <span className="hidden sm:inline">{showWorkloadPanel ? 'Hide' : 'Inspect'}</span>
            <ChevronDown
              className={`w-4 h-4 text-[#64748B] transition-transform duration-200 ${
                showWorkloadPanel ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {showWorkloadPanel && (
          <div className="mt-2.5 bg-white border border-[#CBD5E1] border-l-4 border-l-[#3730A3] rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.12)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-[#0F172A] tracking-tight">
                    Department Pending &amp; Delays
                  </h2>
                  {workload.bottleneckStage && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold">
                      <Flame className="w-3.5 h-3.5 shrink-0" />
                      Bottleneck: {workload.bottleneckStage.shortLabel} (
                      <span className="font-mono">{workload.bottleneckStage.pendingCount}</span> pending
                      {workload.bottleneckStage.delayedCount > 0
                        ? ` · ${workload.bottleneckStage.delayedCount} delayed`
                        : ''}
                      )
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#475569] mt-1 font-mono tabular-nums">
                  {workload.totalPendingItems} active item
                  {workload.totalPendingItems === 1 ? '' : 's'} across departments ·{' '}
                  {workload.delayedItems.length} exceeding {agingThresholdHours}h threshold
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="dashboard-aging-threshold"
                  className="text-xs font-semibold text-[#334155] whitespace-nowrap flex items-center gap-1"
                >
                  <Clock className="w-3.5 h-3.5 text-[#D97706]" />
                  Delay alert:
                </label>
                <select
                  id="dashboard-aging-threshold"
                  value={agingThresholdHours}
                  onChange={(e) => onChangeAgingThreshold(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#3730A3] cursor-pointer"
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
                      ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#0F172A]'
                      : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A]'
                  }`}
                >
                  {st.isBottleneck && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#DC2626] text-white text-[10px] font-bold tracking-wide mb-1.5">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      Bottleneck
                    </span>
                  )}
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums leading-none ${
                      st.isBottleneck ? 'text-[#B91C1C]' : 'text-[#0F172A]'
                    }`}
                  >
                    {st.pendingCount}
                  </p>
                  <p className="text-xs font-semibold mt-1.5 truncate text-[#334155]">
                    {st.shortLabel}
                  </p>
                  <p
                    className={`text-[11px] font-mono tabular-nums mt-1 ${
                      st.delayedCount > 0 ? 'text-[#B91C1C] font-bold' : 'text-[#64748B]'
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
            <div className="mt-4 pt-4 border-t border-[#E2E8F0]">
              {workload.delayedItems.length === 0 ? (
                <div className="flex items-center gap-2 text-xs font-medium text-[#15803D] bg-[#DCFCE7] border border-[#BBF7D0] rounded-xl px-3.5 py-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    No delayed items — all active items have stayed under the {agingThresholdHours}
                    -hour stage threshold.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#B91C1C] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Aging / Delayed Items (&gt; {agingThresholdHours}h in stage)
                    </p>
                    <span className="text-[11px] font-mono font-semibold text-[#475569] tabular-nums">
                      {workload.delayedItems.length} item
                      {workload.delayedItems.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] border border-[#FECACA] rounded-xl overflow-hidden bg-white">
                    {workload.delayedItems.slice(0, 6).map((item) => (
                      <button
                        key={item.subOrder.id}
                        type="button"
                        onClick={() => onOpenOrderItem(item.subOrder.orderId, item.subOrder.id)}
                        className="w-full px-3.5 py-2.5 hover:bg-[#FEF2F2] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#3730A3] tabular-nums">
                              {item.subOrder.subOrderCode}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold text-[#0F172A] truncate">
                              {item.subOrder.itemName}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#475569] truncate mt-0.5 tabular-nums">
                            {item.subOrder.customerName} ·{' '}
                            <span className="font-mono">{item.subOrder.quantity}</span> unit
                            {item.subOrder.quantity === 1 ? '' : 's'} · Stage:{' '}
                            <strong className="text-[#0F172A]">
                              {item.subOrder.stage === 'Completed'
                                ? 'Ready / Dispatch'
                                : item.subOrder.stage}
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {item.durationLabel}
                          </span>
                          <ChevronRight className="w-4 h-4 text-[#94A3B8]" />
                        </div>
                      </button>
                    ))}
                  </div>

                  {workload.delayedItems.length > 6 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="text-xs font-bold text-[#3730A3] hover:text-[#4F46E5] cursor-pointer"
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

      {/* Bottom 2x2 Summary Metrics Grid (Placed below all module cards) */}
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#CBD5E1] border-l-4 border-l-[#131C26] rounded-2xl shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)] divide-y lg:divide-y-0 divide-x divide-[#E2E8F0] overflow-hidden">
        <div className="px-4 sm:px-5 py-4 bg-white">
          <p className="text-xs font-semibold text-[#64748B]">Active Pipeline</p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#3730A3]">
              {activeOrdersCount}
            </span>
            <span className="text-xs font-mono tabular-nums text-[#D97706] font-semibold">
              {subOrders.length} items
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-4 bg-white">
          <p className="text-xs font-semibold text-[#64748B]">Order Completion</p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#15803D]">
              {completionRate}%
            </span>
            <span className="text-xs font-mono tabular-nums text-[#64748B]">
              {finishedOrdersCount}/{orders.length} done
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-4 bg-white">
          <p className="text-xs font-semibold text-[#64748B]">Live Stock Units</p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#0F766E]">
              {totalStockUnits}
            </span>
            <span
              className={`text-xs font-mono tabular-nums font-semibold ${
                outOfStockCount > 0 ? 'text-[#B45309]' : 'text-[#0F766E]'
              }`}
            >
              {outOfStockCount > 0 ? `${outOfStockCount} empty` : `${stockItems.length} SKUs`}
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-4 bg-white">
          <p className="text-xs font-semibold text-[#64748B]">
            Stage Delays (&gt;<span className="font-mono">{agingThresholdHours}h</span>)
          </p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                workload.delayedItems.length > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'
              }`}
            >
              {workload.delayedItems.length}
            </span>
            <span
              className={`text-xs font-semibold ${
                workload.delayedItems.length > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'
              }`}
            >
              {workload.delayedItems.length > 0 ? 'Needs review' : 'On schedule'}
            </span>
          </div>
        </div>
      </div>

      {/* Unified Role Context Footer */}
      <div className="mt-5 px-4 sm:px-5 py-3.5 rounded-2xl bg-white border border-[#CBD5E1] text-xs text-[#475569] flex flex-wrap items-center justify-between gap-2 shadow-xs">
        <span>
          Signed in as <strong className="text-[#0F172A]">{session.role}</strong>
          {session.role === 'Marketing' && ' — Read-Only access to Stock Inventory and Orders'}
          {session.role === 'Office' && ' — Order creation & order viewing enabled'}
          {['Production', 'Polish', 'Cushion', 'Dispatch'].includes(session.role) &&
            ' — Order stage handover actions enabled'}
          {session.role === 'Admin' && ' — Full administrative access across all modules'}
        </span>
        <span className="text-[#0F172A] font-bold tracking-tight">SWARAJ FURNITURE</span>
      </div>
    </div>
  );
}
