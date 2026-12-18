import React, { useEffect, useMemo, useState } from 'react';
import {
  Factory,
  Package,
  ClipboardList,
  BarChart3,
  ChevronRight,
  ChevronDown,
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
  doesOrderMatchStatusTab,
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

  const LOW_STOCK_THRESHOLD = 5;
  const [stockSpotlightIndex, setStockSpotlightIndex] = useState(0);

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

  const lowOrOutStockItems = useMemo(
    () =>
      stockItems
        .filter((item) => item.quantity <= LOW_STOCK_THRESHOLD)
        .sort((a, b) => {
          if (a.quantity !== b.quantity) return a.quantity - b.quantity;
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        }),
    [stockItems]
  );

  useEffect(() => {
    if (lowOrOutStockItems.length <= 1) {
      setStockSpotlightIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStockSpotlightIndex((prev) => (prev + 1) % lowOrOutStockItems.length);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [lowOrOutStockItems.length]);

  const activeStockAlertIndex =
    lowOrOutStockItems.length > 0 ? stockSpotlightIndex % lowOrOutStockItems.length : 0;
  const activeStockAlert =
    lowOrOutStockItems.length > 0 ? lowOrOutStockItems[activeStockAlertIndex] : null;

  const subsByOrderId = useMemo(() => {
    const map = new Map<string, SubOrderItem[]>();
    subOrders.forEach((s) => {
      const list = map.get(s.orderId);
      if (list) list.push(s);
      else map.set(s.orderId, [s]);
    });
    return map;
  }, [subOrders]);

  const activeOrdersCount = orders.filter((o) =>
    doesOrderMatchStatusTab(o, subsByOrderId.get(o.id) || [], 'Active')
  ).length;
  const completedOrdersCount = orders.filter((o) =>
    doesOrderMatchStatusTab(o, subsByOrderId.get(o.id) || [], 'Completed')
  ).length;
  const deliveredOrdersCount = orders.filter((o) =>
    doesOrderMatchStatusTab(o, subsByOrderId.get(o.id) || [], 'Delivered')
  ).length;
  const finishedOrdersCount = orders.filter(
    (o) => o.status === 'Completed' || o.status === 'Delivered'
  ).length;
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
    hoverBorderClass: string;
    hoverTitleClass: string;
    icon: React.ReactNode;
    iconBoxClass: string;
    metricClass: string;
  }[] = [
    {
      id: 'production',
      title: 'Production',
      subtitle: 'Panel Processing, Solidwood & Cushion machine and assembly floor logs',
      metricValue: `${machines.length + workers.length}`,
      metricLabel: 'Units & Staff',
      secondaryMeta: `${machines.length} Machines/Ops · ${workers.length} Assembly Workers`,
      statusText: machines.length + workers.length > 0 ? 'Floor Active' : 'No Units Yet',
      statusTone: 'text-[#C2410C]',
      hoverBorderClass: 'hover:border-[#EA580C]/55',
      hoverTitleClass: 'group-hover:text-[#C2410C]',
      icon: <Factory className="w-5 h-5" />,
      iconBoxClass: 'bg-orange-50/90 text-[#C2410C] border-orange-200/90',
      metricClass: 'text-[#0F172A]',
    },
    {
      id: 'stock',
      title: 'Stock Inventory',
      subtitle: 'Categories, unit counts, and live stock availability',
      metricValue: '',
      metricLabel: '',
      secondaryMeta: '',
      statusText:
        outOfStockCount > 0
          ? `${outOfStockCount} Out of Stock`
          : lowOrOutStockItems.length > 0
            ? `${lowOrOutStockItems.length} Low Stock`
            : 'Stock Healthy',
      statusTone:
        outOfStockCount > 0
          ? 'text-[#B91C1C]'
          : lowOrOutStockItems.length > 0
            ? 'text-[#C2410C]'
            : 'text-[#15803D]',
      hoverBorderClass: 'hover:border-[#15803D]/50',
      hoverTitleClass: 'group-hover:text-[#15803D]',
      icon: <Package className="w-5 h-5" />,
      iconBoxClass: 'bg-[#F0FDF4]/90 text-[#15803D] border-[#BBF7D0]',
      metricClass: 'text-[#15803D]',
    },
    {
      id: 'orders',
      title: 'Order Tracking & Handover',
      subtitle: 'Main orders, sub-orders, stage handovers & dispatch',
      metricValue: `${activeOrdersCount}`,
      metricLabel: 'Active Orders',
      secondaryMeta: `${completedOrdersCount} Completed · ${deliveredOrdersCount} Delivered · ${subOrders.length} Sub-Orders`,
      statusText: activeOrdersCount > 0 ? `${activeOrdersCount} In Pipeline` : 'Queue Clear',
      statusTone: activeOrdersCount > 0 ? 'text-[#1E293B]' : 'text-[#64748B]',
      hoverBorderClass: 'hover:border-[#334155]/55',
      hoverTitleClass: 'group-hover:text-[#0F172A]',
      icon: <ClipboardList className="w-5 h-5" />,
      iconBoxClass: 'bg-slate-100/90 text-[#1E293B] border-slate-200',
      metricClass: 'text-[#0F172A]',
    },
    {
      id: 'analytics',
      title: 'Analytics & Reports',
      subtitle: 'Completion rates, stage breakdown & top products',
      metricValue: `${completionRate}%`,
      metricLabel: 'Completion Rate',
      secondaryMeta: `${orders.length} Total Orders · ${finishedOrdersCount} Finished`,
      statusText: completionRate >= 70 ? 'On Target' : 'Live Insights',
      statusTone: completionRate >= 70 ? 'text-[#15803D]' : 'text-[#C2410C]',
      hoverBorderClass: 'hover:border-[#EA580C]/55',
      hoverTitleClass: 'group-hover:text-[#C2410C]',
      icon: <BarChart3 className="w-5 h-5" />,
      iconBoxClass: 'bg-orange-50/90 text-[#EA580C] border-orange-200/90',
      metricClass: 'text-[#C2410C]',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Deep Slate Executive Hero Card */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md border border-[#2A3B4D] ring-1 ring-inset ring-white/10 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.55)] p-5 sm:p-6 mb-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-[#E08A3C]/16 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-slate-500/15 blur-3xl"
        />

        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#E08A3C] tracking-wide">
              Workshop Control Panel
            </p>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFC] tracking-tight truncate">
                {session.email}
              </h1>
              <span className="inline-flex items-center gap-1.5 text-[#F4B476] text-xs font-semibold whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5 text-[#E08A3C] shrink-0" />
                {session.role}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300 sm:text-right">
            <span className="inline-flex items-center gap-1.5 text-[#6EE7B7] font-semibold">
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span>Cloud Sync Connected</span>
            </span>
            <span className="text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-300 font-mono text-[11px] truncate max-w-[260px] sm:max-w-[240px]">
              {googleEmail}
            </span>
          </div>
        </div>
      </div>

      {/* Main Module Cards — Frosted Glassmorphism + Sharp Architectural 1px Borders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {cards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.id)}
              className={`group text-left bg-white/80 hover:bg-white/92 backdrop-blur-md border border-slate-200/85 ${card.hoverBorderClass} ring-1 ring-inset ring-white/70 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_14px_30px_-14px_rgba(15,23,42,0.18)] transition-all duration-150 cursor-pointer flex flex-col justify-between min-h-[200px]`}
            >
              {/* Top Row: Architectural Icon Frame + Clean Unboxed Status + Arrow */}
              <div className="flex items-center justify-between gap-3 w-full">
                <div
                  className={`w-10 h-10 rounded-lg border ${card.iconBoxClass} flex items-center justify-center shrink-0`}
                >
                  {card.icon}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${card.statusTone}`}
                  >
                    {card.statusText}
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-slate-100/90 border border-slate-200/90 group-hover:bg-[#131C26] group-hover:border-[#131C26] flex items-center justify-center shrink-0 transition-colors">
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

              {/* Bottom Metric Row: 1px Architectural Divider + Tabular Mono KPI or Rotating Stock Alert */}
              {card.id === 'stock' ? (
                <div className="mt-5 pt-4 border-t border-slate-200/80 w-full">
                  {activeStockAlert ? (
                    <div className="flex items-end justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${
                              activeStockAlert.quantity === 0
                                ? 'text-[#B91C1C]'
                                : 'text-[#C2410C]'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {activeStockAlert.quantity === 0 ? 'Out of Stock' : 'Low Stock'}
                          </span>
                          {lowOrOutStockItems.length > 1 && (
                            <span className="text-[10px] font-mono font-semibold text-[#64748B] tabular-nums">
                              · {activeStockAlertIndex + 1}/{lowOrOutStockItems.length}
                            </span>
                          )}
                        </div>
                        <p className="text-base sm:text-lg font-bold text-[#0F172A] truncate mt-1 tracking-tight">
                          {activeStockAlert.name}
                        </p>
                      </div>
                      <div className="flex items-baseline gap-1.5 shrink-0">
                        <span
                          className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums leading-none tracking-tight ${
                            activeStockAlert.quantity === 0
                              ? 'text-[#B91C1C]'
                              : 'text-[#C2410C]'
                          }`}
                        >
                          {activeStockAlert.quantity}
                        </span>
                        <span className="text-xs font-semibold text-[#64748B]">left</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D]">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        {stockItems.length === 0
                          ? 'No stock items added yet'
                          : 'All items well stocked'}
                      </span>
                      {stockItems.length > 0 && (
                        <span className="text-xs font-mono text-[#64748B] tabular-nums shrink-0">
                          All &gt; {LOW_STOCK_THRESHOLD} units
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-5 pt-4 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-end justify-between gap-2 w-full">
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
              )}
            </button>
        ))}

        {/* Admin-Only Material Calculator Card */}
        {session.role === 'Admin' && (
          <button
            type="button"
            onClick={() => onNavigate('materials')}
            className="group md:col-span-2 text-left bg-white/80 hover:bg-white/92 backdrop-blur-md border border-slate-200/85 hover:border-[#EA580C]/55 ring-1 ring-inset ring-white/70 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_14px_30px_-14px_rgba(15,23,42,0.18)] transition-all duration-150 cursor-pointer flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-3 w-full">
              <div className="w-10 h-10 rounded-lg bg-slate-100/90 text-[#1E293B] border border-slate-200 flex items-center justify-center shrink-0">
                <Calculator className="w-5 h-5" />
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-xs font-semibold text-[#C2410C] whitespace-nowrap">
                  Admin Only
                </span>
                <div className="w-8 h-8 rounded-lg bg-slate-100/90 border border-slate-200/90 group-hover:bg-[#131C26] group-hover:border-[#131C26] flex items-center justify-center shrink-0 transition-colors">
                  <ArrowUpRight className="w-4 h-4 text-[#475569] group-hover:text-[#E08A3C] transition-colors" />
                </div>
              </div>
            </div>

            <div className="mt-4">
              <h2 className="text-lg font-bold text-[#0F172A] group-hover:text-[#C2410C] transition-colors tracking-tight">
                Material Calculator
              </h2>
              <p className="text-xs sm:text-[13px] text-[#475569] mt-1 leading-relaxed">
                Standard furniture sizes, per-unit part materials &amp; quantity multiplier
              </p>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-end justify-between gap-2 w-full">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold font-mono tabular-nums leading-none tracking-tight text-[#0F172A]">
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
          className={`w-full min-h-[54px] px-4 sm:px-5 py-3 rounded-xl bg-white/80 hover:bg-white/92 backdrop-blur-md border ${
            workload.delayedItems.length > 0
              ? 'border-red-300/90 hover:border-[#DC2626]/70'
              : 'border-slate-200/85 hover:border-slate-300'
          } ring-1 ring-inset ring-white/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-14px_rgba(15,23,42,0.1)] transition-all flex items-center justify-between gap-3 cursor-pointer text-left`}
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FEF2F2]/90 text-[#B91C1C] border border-[#FECACA] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <span className="text-sm sm:text-base font-bold text-[#0F172A] tracking-tight">
              Stage Workload &amp; Bottlenecks
            </span>
            {workload.bottleneckStage && (
              <span className="inline-flex items-center gap-1 text-[#B91C1C] font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                · {workload.bottleneckStage.shortLabel}: {workload.bottleneckStage.pendingCount}
              </span>
            )}
            {workload.delayedItems.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[#C2410C] font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                · <AlertTriangle className="w-3 h-3 shrink-0" />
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
          <div className="mt-2.5 bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-5 sm:p-6 shadow-[0_10px_26px_-14px_rgba(15,23,42,0.12)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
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
                  <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                  Delay alert:
                </label>
                <select
                  id="dashboard-aging-threshold"
                  value={agingThresholdHours}
                  onChange={(e) => onChangeAgingThreshold(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-slate-200/90 bg-slate-50/80 text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#EA580C] cursor-pointer"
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
                  className={`rounded-lg p-3.5 text-center transition-all relative border ${
                    st.isBottleneck
                      ? 'bg-[#FEF2F2]/90 border-[#FCA5A5] text-[#0F172A]'
                      : 'bg-slate-50/80 border-slate-200/85 text-[#0F172A]'
                  }`}
                >
                  {st.isBottleneck && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#B91C1C] text-white text-[10px] font-bold tracking-wide mb-1.5">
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
            <div className="mt-4 pt-4 border-t border-slate-200/80">
              {workload.delayedItems.length === 0 ? (
                <div className="flex items-center gap-2 text-xs font-medium text-[#15803D] bg-[#F0FDF4]/90 border border-[#BBF7D0] rounded-lg px-3.5 py-2.5">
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

                  <div className="divide-y divide-slate-200/80 border border-red-200 rounded-lg overflow-hidden bg-white/90">
                    {workload.delayedItems.slice(0, 6).map((item) => (
                      <button
                        key={item.subOrder.id}
                        type="button"
                        onClick={() => onOpenOrderItem(item.subOrder.orderId, item.subOrder.id)}
                        className="w-full px-3.5 py-2.5 hover:bg-[#FEF2F2]/75 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#C2410C] tabular-nums">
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
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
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
                      className="text-xs font-bold text-[#C2410C] hover:text-[#EA580C] cursor-pointer"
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

      {/* Bottom 2x2 Summary Metrics Grid — Frosted Glass + Crisp 1px Dividers */}
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] divide-y lg:divide-y-0 divide-x divide-slate-200/80 overflow-hidden">
        <div className="px-4 sm:px-5 py-4">
          <p className="text-xs font-semibold text-[#64748B]">Active Pipeline</p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">
              {activeOrdersCount}
            </span>
            <span className="text-xs font-mono tabular-nums text-[#C2410C] font-semibold">
              {subOrders.length} items
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-4">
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

        <div className="px-4 sm:px-5 py-4">
          <p className="text-xs font-semibold text-[#64748B]">Live Stock Units</p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">
              {totalStockUnits}
            </span>
            <span
              className={`text-xs font-mono tabular-nums font-semibold ${
                outOfStockCount > 0 ? 'text-[#C2410C]' : 'text-[#15803D]'
              }`}
            >
              {outOfStockCount > 0 ? `${outOfStockCount} empty` : `${stockItems.length} SKUs`}
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-4">
          <p className="text-xs font-semibold text-[#64748B]">
            Stage Delays (&gt;<span className="font-mono">{agingThresholdHours}h</span>)
          </p>
          <div className="flex items-baseline gap-2 mt-1.5">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                workload.delayedItems.length > 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]'
              }`}
            >
              {workload.delayedItems.length}
            </span>
            <span
              className={`text-xs font-semibold ${
                workload.delayedItems.length > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
              }`}
            >
              {workload.delayedItems.length > 0 ? 'Needs review' : 'On schedule'}
            </span>
          </div>
        </div>
      </div>

      {/* Minimal Brand Footer */}
      <div className="mt-5 px-4 sm:px-5 py-3 rounded-xl bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 text-xs flex items-center justify-end">
        <span className="text-[#1E293B] font-bold tracking-tight">SWARAJ FURNITURE</span>
      </div>
    </div>
  );
}
