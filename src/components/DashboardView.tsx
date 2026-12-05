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
    icon: React.ReactNode;
    accentBg: string;
    accentText: string;
    accentBorder: string;
    metricTint: string;
    cardTint: string;
  }[] = [
    {
      id: 'production',
      title: 'Production',
      subtitle: 'Particle, Solidwood & Cushion machine & assembly logs',
      metricValue: `${machines.length + workers.length}`,
      metricLabel: 'Units & Staff',
      secondaryMeta: `${machines.length} Machines/Ops · ${workers.length} Assembly Workers`,
      icon: <Factory className="w-5 h-5" />,
      accentBg: 'bg-[#F7EBDC]',
      accentText: 'text-[#8C5B2E]',
      accentBorder: 'border-[#E8D2B8]',
      metricTint: 'text-[#8C5B2E]',
      cardTint: 'from-white via-white to-[#FCF8F2]',
    },
    {
      id: 'stock',
      title: 'Stock Inventory',
      subtitle: 'Categories, unit counts, and live stock availability',
      metricValue: `${totalStockUnits}`,
      metricLabel: 'Total Items',
      secondaryMeta: `${stockItems.length} Categories · ${stockItems.filter((s) => s.quantity === 0).length} Out of Stock`,
      icon: <Package className="w-5 h-5" />,
      accentBg: 'bg-[#E7F4EC]',
      accentText: 'text-[#1A6542]',
      accentBorder: 'border-[#C6E4D2]',
      metricTint: 'text-[#1A6542]',
      cardTint: 'from-white via-white to-[#F4FAF6]',
    },
    {
      id: 'orders',
      title: 'Order Tracking & Handover',
      subtitle: 'Main orders, sub-orders, stage handovers & dispatch',
      metricValue: `${activeOrdersCount}`,
      metricLabel: 'Active Orders',
      secondaryMeta: `${completedOrdersCount} Completed · ${deliveredOrdersCount} Delivered · ${subOrders.length} Sub-Orders`,
      icon: <ClipboardList className="w-5 h-5" />,
      accentBg: 'bg-[#FDF3DC]',
      accentText: 'text-[#9A5B06]',
      accentBorder: 'border-[#F0D9A3]',
      metricTint: 'text-[#9A5B06]',
      cardTint: 'from-white via-white to-[#FFFBF2]',
    },
    {
      id: 'analytics',
      title: 'Analytics & Reports',
      subtitle: 'Completion rates, stage breakdown & top products',
      metricValue: `${completionRate}%`,
      metricLabel: 'Completion Rate',
      secondaryMeta: `${orders.length} Total Orders · ${finishedOrdersCount} Finished`,
      icon: <BarChart3 className="w-5 h-5" />,
      accentBg: 'bg-[#EFE9E2]',
      accentText: 'text-[#3E2F25]',
      accentBorder: 'border-[#DDD2C6]',
      metricTint: 'text-[#1A1613]',
      cardTint: 'from-white via-white to-[#F8F5F0]',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Charcoal-Espresso Architectural Welcome Banner */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#211B16] via-[#1A1613] to-[#130F0C] text-[#F6F3EE] border border-[#352C25] ring-1 ring-inset ring-white/5 rounded-2xl p-6 sm:p-7 shadow-lg shadow-[#1A1613]/15 mb-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-[#B47B44]/12 blur-3xl"
        />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#D4A373] tracking-wide">Welcome back,</p>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <h1 className="font-display text-2xl sm:text-[28px] font-semibold text-white tracking-tight truncate">
                {session.email}
              </h1>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#B47B44] text-white text-xs font-bold shadow-xs whitespace-nowrap">
                {session.role}
              </span>
            </div>
            <p className="text-xs text-[#B3A99E] mt-2.5 flex items-center gap-1.5 truncate">
              <Cloud className="w-3.5 h-3.5 text-[#D4A373] shrink-0" />
              <span className="truncate">
                Swaraj Furniture Dashboard · Cloud Sync: {googleEmail}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onLogout}
              aria-label="Logout"
              className="min-h-[44px] px-4.5 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-sm font-semibold flex items-center gap-2 shadow-sm shadow-black/25 transition-all cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Module Cards — All 4 ALWAYS Visible; Restricted Roles Get Denied on Click */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {cards.map((card) => {
          const allowed = canOpenScreen(session.role, card.id);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.id)}
              className={`group text-left bg-gradient-to-br ${card.cardTint} border border-[#E4DBD0] hover:border-[#C59563] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)] hover:shadow-[0_12px_26px_-10px_rgba(26,22,19,0.16)] hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[184px]`}
            >
              <div className="flex items-start justify-between gap-4 w-full">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-xl border ${card.accentBg} ${card.accentText} ${card.accentBorder} shadow-xs flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-[1.03]`}
                  >
                    {card.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg sm:text-[19px] font-semibold text-[#1A1613] group-hover:text-[#966332] transition-colors">
                        {card.title}
                      </h2>
                      {!allowed && (
                        <Lock
                          className="w-3.5 h-3.5 text-[#9A8F83] shrink-0"
                          aria-label="Restricted role access"
                        />
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-[#6B6259] mt-1 leading-snug">
                      {card.subtitle}
                    </p>
                  </div>
                </div>
                <div className="w-8 h-8 rounded-lg bg-[#F6F2EC] group-hover:bg-[#F5ECE2] flex items-center justify-center shrink-0 mt-0.5 transition-colors">
                  <ChevronRight className="w-4 h-4 text-[#8E8377] group-hover:text-[#966332] group-hover:translate-x-0.5 transition-all" />
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-[#ECE4D9] flex flex-col sm:flex-row sm:items-end justify-between gap-2 w-full">
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-3xl font-bold font-mono tabular-nums leading-none tracking-tight ${card.metricTint}`}
                  >
                    {card.metricValue}
                  </span>
                  <span className="text-xs font-semibold text-[#5C534A]">
                    {card.metricLabel}
                  </span>
                </div>
                <span className="text-xs text-[#7D7368] sm:text-right truncate font-medium">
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
            className="group w-full text-left bg-gradient-to-br from-white via-white to-[#FBF6F0] border border-[#E4DBD0] hover:border-[#C59563] rounded-2xl p-4.5 sm:p-5 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)] hover:shadow-[0_12px_26px_-10px_rgba(26,22,19,0.16)] hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-[#F6EBE3] text-[#7D4B26] border border-[#E5CEBC] shadow-xs flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-[1.03]">
                <Calculator className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-semibold text-[#1A1613] group-hover:text-[#966332] transition-colors">
                    Material Calculator
                  </h2>
                  <span className="text-xs font-semibold text-[#8C5B2E]">· Admin Only</span>
                </div>
                <p className="text-xs sm:text-sm text-[#6B6259] mt-0.5 truncate">
                  Standard furniture sizes, per-unit part materials &amp; quantity multiplier ·{' '}
                  <span className="font-mono font-bold text-[#1A1613] tabular-nums">
                    {materialTemplatesCount}
                  </span>{' '}
                  saved item{materialTemplatesCount === 1 ? '' : 's'}
                </p>
              </div>
            </div>
            <div className="w-8 h-8 rounded-lg bg-[#F6F2EC] group-hover:bg-[#F5ECE2] flex items-center justify-center shrink-0 transition-colors">
              <ChevronRight className="w-4 h-4 text-[#8E8377] group-hover:text-[#966332] group-hover:translate-x-0.5 transition-all" />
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
          className="w-full min-h-[54px] px-4 sm:px-5 py-3 rounded-2xl bg-white border border-[#E4DBD0] hover:border-[#C59563] shadow-[0_2px_10px_-3px_rgba(26,22,19,0.07)] transition-all flex items-center justify-between gap-3 cursor-pointer text-left"
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#F7EBDC] text-[#966332] border border-[#E8D2B8] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <span className="font-display text-sm sm:text-base font-semibold text-[#1A1613]">
              Stage Workload &amp; Bottlenecks
            </span>
            {workload.bottleneckStage && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDF0EE] border border-[#F3CBC6] text-[#B42318] text-[11px] font-bold whitespace-nowrap">
                {workload.bottleneckStage.shortLabel}: {workload.bottleneckStage.pendingCount}
              </span>
            )}
            {workload.delayedItems.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF7E6] border border-[#F3D8A0] text-[#9A5B06] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {workload.delayedItems.length} delayed
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6B6259] shrink-0">
            <span className="hidden sm:inline">{showWorkloadPanel ? 'Hide' : 'View'}</span>
            <ChevronDown
              className={`w-4 h-4 text-[#8E8377] transition-transform duration-200 ${
                showWorkloadPanel ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {showWorkloadPanel && (
          <div className="mt-2.5 bg-white border border-[#E6DFD5] rounded-2xl p-5 sm:p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFEAE2]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base sm:text-lg font-semibold text-[#1A1613]">
                    Department Pending &amp; Delays
                  </h2>
                  {workload.bottleneckStage && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#FDF0EE] border border-[#F3CBC6] text-[#B42318] text-xs font-bold">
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
                <p className="text-xs text-[#6B6259] mt-1">
                  {workload.totalPendingItems} active item
                  {workload.totalPendingItems === 1 ? '' : 's'} across departments ·{' '}
                  {workload.delayedItems.length} exceeding {agingThresholdHours}h threshold
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="dashboard-aging-threshold"
                  className="text-xs font-semibold text-[#6B6259] whitespace-nowrap flex items-center gap-1"
                >
                  <Clock className="w-3.5 h-3.5 text-[#966332]" />
                  Delay alert:
                </label>
                <select
                  id="dashboard-aging-threshold"
                  value={agingThresholdHours}
                  onChange={(e) => onChangeAgingThreshold(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-[#DFD7CC] bg-[#FAF8F5] text-xs font-mono font-bold text-[#1A1613] focus:outline-none focus:border-[#B47B44] cursor-pointer"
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
                  className={`rounded-xl p-3 text-center transition-all relative ${
                    st.isBottleneck
                      ? 'bg-[#FDF5F4] border-2 border-[#B42318] text-[#1A1613] shadow-xs'
                      : `${st.tone} border border-transparent`
                  }`}
                >
                  {st.isBottleneck && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#B42318] text-white text-[10px] font-bold uppercase tracking-wide mb-1.5">
                      <AlertTriangle className="w-2.5 h-2.5" />
                      Bottleneck
                    </span>
                  )}
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums leading-none ${
                      st.isBottleneck ? 'text-[#B42318]' : ''
                    }`}
                  >
                    {st.pendingCount}
                  </p>
                  <p className="text-xs font-bold mt-1 truncate">{st.shortLabel}</p>
                  <p
                    className={`text-[10px] font-mono tabular-nums mt-1 ${
                      st.delayedCount > 0 ? 'text-[#B42318] font-bold' : 'text-[#7D7368]'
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
            <div className="mt-4 pt-4 border-t border-[#EFEAE2]">
              {workload.delayedItems.length === 0 ? (
                <div className="flex items-center gap-2 text-xs font-medium text-[#1F6E4A] bg-[#F2F9F5] border border-[#CFE6D8] rounded-xl px-3.5 py-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    No delayed items — all active items have stayed under the {agingThresholdHours}
                    -hour stage threshold.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#B42318] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Aging / Delayed Items (&gt; {agingThresholdHours}h in stage)
                    </p>
                    <span className="text-[11px] font-mono font-semibold text-[#6B6259] tabular-nums">
                      {workload.delayedItems.length} item
                      {workload.delayedItems.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="divide-y divide-[#EFEAE2] border border-[#F3CBC6] rounded-xl overflow-hidden bg-[#FFFDFC]">
                    {workload.delayedItems.slice(0, 6).map((item) => (
                      <button
                        key={item.subOrder.id}
                        type="button"
                        onClick={() => onOpenOrderItem(item.subOrder.orderId, item.subOrder.id)}
                        className="w-full px-3.5 py-2.5 hover:bg-[#FDF5F4] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#966332] tabular-nums">
                              {item.subOrder.subOrderCode}
                            </span>
                            <span className="text-xs sm:text-sm font-bold text-[#1A1613] truncate">
                              {item.subOrder.itemName}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B6259] truncate mt-0.5">
                            {item.subOrder.customerName} · {item.subOrder.quantity} unit
                            {item.subOrder.quantity === 1 ? '' : 's'} · Stage:{' '}
                            <strong className="text-[#1A1613]">
                              {item.subOrder.stage === 'Completed'
                                ? 'Ready / Dispatch'
                                : item.subOrder.stage}
                            </strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FDF0EE] border border-[#F3CBC6] text-[#B42318] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            {item.durationLabel}
                          </span>
                          <ChevronRight className="w-4 h-4 text-[#A89F95]" />
                        </div>
                      </button>
                    ))}
                  </div>

                  {workload.delayedItems.length > 6 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="text-xs font-bold text-[#966332] hover:text-[#B47B44] cursor-pointer"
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

      {/* Subtle Role Context Strip */}
      <div className="mt-6 px-4 sm:px-5 py-3.5 rounded-2xl bg-white border border-[#E4DBD0] shadow-[0_1px_6px_-2px_rgba(26,22,19,0.06)] text-xs text-[#6B6259] flex flex-wrap items-center justify-between gap-2">
        <span>
          Signed in as <strong className="text-[#1A1613]">{session.role}</strong>
          {session.role === 'Marketing' && ' — Read-Only access to Stock Inventory and Orders'}
          {session.role === 'Office' && ' — Order creation & order viewing enabled'}
          {['Production', 'Polish', 'Cushion', 'Dispatch'].includes(session.role) &&
            ' — Order stage handover actions enabled'}
          {session.role === 'Admin' && ' — Full administrative access across all modules'}
        </span>
        <span className="text-[#966332] font-semibold">Swaraj Furniture Workshop</span>
      </div>
    </div>
  );
}
