import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  Factory,
  Gauge,
  PackageCheck,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import type {
  AssemblyLog,
  MachineItem,
  MachineNote,
  MaterialPart,
  MaterialTemplate,
  OrderItem,
  ProductionDivision,
  StockLog,
  SubOrderItem,
  WorkerItem,
} from '../types';

interface AnalyticsViewProps {
  orders: OrderItem[];
  subOrders: SubOrderItem[];
  stockLogs: StockLog[];
  machines: MachineItem[];
  machineNotes: MachineNote[];
  workers: WorkerItem[];
  assemblyLogs: AssemblyLog[];
  materialTemplates: MaterialTemplate[];
  materialParts: MaterialPart[];
  onBack: () => void;
}

type DateFilter = 'today' | 'week' | 'month' | 'all';

type WorkMaterialCategory = 'Solid Wood' | 'Particle / Board' | 'Cushion / Fabric';

function parseIsoDateLocal(dateStr: string): Date | null {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function isWithinFilter(date: Date, filter: DateFilter): boolean {
  if (filter === 'all') return true;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (filter === 'today') {
    return date >= startOfToday;
  }
  if (filter === 'week') {
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setDate(startOfToday.getDate() - 6);
    return date >= startOfWeek;
  }
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  return date >= startOfMonth;
}

function classifyTextCategories(text: string): Set<WorkMaterialCategory> {
  const lower = text.toLowerCase();
  const hits = new Set<WorkMaterialCategory>();

  if (
    /\b(solid\s*wood|solidwood|teak|sagwan|sheesham|shisham|sal\s*wood|oak|walnut|mahogany|mango\s*wood|rubber\s*wood|wooden\s*leg|wood\s*frame|dining\s*table|chair|bed\s*frame|patti)\b/.test(
      lower
    )
  ) {
    hits.add('Solid Wood');
  }
  if (
    /\b(particle|board|ply|plywood|mdf|hdf|prelam|laminate|mica|sunmica|veneer|wardrobe|cupboard|almirah|tv\s*unit|study\s*table|cabinet|modular|sheet)\b/.test(
      lower
    )
  ) {
    hits.add('Particle / Board');
  }
  if (
    /\b(cushion|fabric|foam|velvet|leather|leatherette|rexine|upholster|sofa|recliner|mattress|headboard|tufted|diwan|pouf|ottoman)\b/.test(
      lower
    )
  ) {
    hits.add('Cushion / Fabric');
  }

  return hits;
}

export function AnalyticsView({
  orders,
  subOrders,
  stockLogs,
  machines,
  machineNotes,
  workers,
  assemblyLogs,
  materialTemplates,
  materialParts,
  onBack,
}: AnalyticsViewProps) {
  const [filter, setFilter] = useState<DateFilter>('month');

  // --- Filtered Orders & Sub-Orders ---
  const filteredOrders = useMemo(
    () => orders.filter((o) => isWithinFilter(o.createdAt, filter)),
    [orders, filter]
  );

  const filteredOrderIds = useMemo(
    () => new Set(filteredOrders.map((o) => o.id)),
    [filteredOrders]
  );

  const filteredSubOrders = useMemo(
    () => subOrders.filter((s) => filteredOrderIds.has(s.orderId)),
    [subOrders, filteredOrderIds]
  );

  // --- Filtered Production Logs & Machine Notes ---
  const filteredAssemblyLogs = useMemo(
    () =>
      assemblyLogs.filter((log) => {
        const d = parseIsoDateLocal(log.date) || log.createdAt;
        return isWithinFilter(d, filter);
      }),
    [assemblyLogs, filter]
  );

  const filteredMachineNotes = useMemo(
    () =>
      machineNotes.filter((note) => {
        const d = parseIsoDateLocal(note.date) || note.createdAt;
        return isWithinFilter(d, filter);
      }),
    [machineNotes, filter]
  );

  // --- Filtered Stock Deductions / Dispatches ---
  const filteredStockDispatches = useMemo(
    () =>
      stockLogs.filter(
        (log) => log.action === 'dispatch' && isWithinFilter(log.createdAt, filter)
      ),
    [stockLogs, filter]
  );

  const totalStockDeductedUnits = useMemo(
    () => filteredStockDispatches.reduce((sum, l) => sum + l.changeAmount, 0),
    [filteredStockDispatches]
  );

  // --- Existing Summary Metrics ---
  const totalOrders = filteredOrders.length;
  const completedOrders = filteredOrders.filter(
    (o) => o.status === 'Completed' || o.status === 'Delivered'
  ).length;
  const pendingOrders = filteredOrders.filter((o) => o.status === 'Active').length;
  const completionRate =
    totalOrders > 0 ? Math.round((completedOrders / totalOrders) * 100) : 0;

  // --- Production Volume Metrics ---
  const totalUnitsOrdered = useMemo(
    () => filteredSubOrders.reduce((sum, s) => sum + s.quantity, 0),
    [filteredSubOrders]
  );

  const finishedUnitsOrdered = useMemo(
    () =>
      filteredSubOrders
        .filter((s) => s.stage === 'Completed' || s.stage === 'Delivered')
        .reduce((sum, s) => sum + s.quantity, 0),
    [filteredSubOrders]
  );

  const totalAssemblyUnitsLogged = useMemo(
    () => filteredAssemblyLogs.reduce((sum, l) => sum + l.units, 0),
    [filteredAssemblyLogs]
  );

  const unitCompletionRate =
    totalUnitsOrdered > 0 ? Math.round((finishedUnitsOrdered / totalUnitsOrdered) * 100) : 0;

  // --- Lookup Maps for Templates & Production Divisions ---
  const partsByTemplateId = useMemo(() => {
    const map = new Map<string, MaterialPart[]>();
    materialParts.forEach((p) => {
      const list = map.get(p.templateId);
      if (list) list.push(p);
      else map.set(p.templateId, [p]);
    });
    return map;
  }, [materialParts]);

  const templateByLowerName = useMemo(() => {
    const map = new Map<string, MaterialTemplate>();
    materialTemplates.forEach((t) => {
      const key = t.itemName.trim().toLowerCase();
      if (key) map.set(key, t);
    });
    return map;
  }, [materialTemplates]);

  const workerById = useMemo(() => {
    const map = new Map<string, WorkerItem>();
    workers.forEach((w) => map.set(w.id, w));
    return map;
  }, [workers]);

  const machineById = useMemo(() => {
    const map = new Map<string, MachineItem>();
    machines.forEach((m) => map.set(m.id, m));
    return map;
  }, [machines]);

  // --- Classify Each Sub-Order Into Material / Work Categories ---
  const classifySubOrder = useMemo(() => {
    return (sub: SubOrderItem): WorkMaterialCategory[] => {
      const matchedTemplate = templateByLowerName.get(sub.itemName.trim().toLowerCase());
      const tplParts = matchedTemplate ? partsByTemplateId.get(matchedTemplate.id) || [] : [];
      const combinedText = [
        sub.itemName,
        sub.polishSpec,
        sub.cushionSpec,
        sub.specialNote,
        matchedTemplate?.category || '',
        matchedTemplate?.notes || '',
        ...tplParts.map((p) => `${p.partName} ${p.materialName}`),
      ].join(' ');

      const cats = classifyTextCategories(combinedText);

      // Direct workflow/spec signals
      if (sub.cushionSpec.trim().length > 0 || sub.stage === 'Cushion') {
        cats.add('Cushion / Fabric');
      }
      if (sub.polishSpec.trim().length > 0 && cats.size === 0) {
        cats.add('Solid Wood');
      }

      return Array.from(cats);
    };
  }, [templateByLowerName, partsByTemplateId]);

  // --- Material / Work Breakdown (Solid Wood, Particle / Board, Cushion / Fabric) ---
  const materialWorkBreakdown = useMemo(() => {
    const divisions: {
      category: WorkMaterialCategory;
      division: ProductionDivision;
      barColor: string;
      accentText: string;
      floorUnits: number;
      logEntries: number;
      workerCount: number;
      machineCount: number;
      machineNotesCount: number;
      orderedUnits: number;
      orderedItems: number;
    }[] = [
      {
        category: 'Solid Wood',
        division: 'Solidwood',
        barColor: 'bg-[#8C5B2E]',
        accentText: 'text-[#8C5B2E]',
        floorUnits: 0,
        logEntries: 0,
        workerCount: 0,
        machineCount: 0,
        machineNotesCount: 0,
        orderedUnits: 0,
        orderedItems: 0,
      },
      {
        category: 'Particle / Board',
        division: 'Particle',
        barColor: 'bg-[#4A3B31]',
        accentText: 'text-[#4A3B31]',
        floorUnits: 0,
        logEntries: 0,
        workerCount: 0,
        machineCount: 0,
        machineNotesCount: 0,
        orderedUnits: 0,
        orderedItems: 0,
      },
      {
        category: 'Cushion / Fabric',
        division: 'Cushion',
        barColor: 'bg-[#1F6E4A]',
        accentText: 'text-[#1F6E4A]',
        floorUnits: 0,
        logEntries: 0,
        workerCount: 0,
        machineCount: 0,
        machineNotesCount: 0,
        orderedUnits: 0,
        orderedItems: 0,
      },
    ];

    const byDivision = new Map(divisions.map((d) => [d.division, d]));
    const byCategory = new Map(divisions.map((d) => [d.category, d]));

    workers.forEach((w) => {
      const target = byDivision.get(w.division);
      if (target) target.workerCount += 1;
    });

    machines.forEach((m) => {
      const target = byDivision.get(m.division);
      if (target) target.machineCount += 1;
    });

    filteredAssemblyLogs.forEach((log) => {
      const worker = workerById.get(log.workerId);
      const div: ProductionDivision = worker?.division || 'Particle';
      const target = byDivision.get(div);
      if (target) {
        target.floorUnits += log.units;
        target.logEntries += 1;
      }
    });

    filteredMachineNotes.forEach((note) => {
      const machine = machineById.get(note.machineId);
      const div: ProductionDivision = machine?.division || 'Particle';
      const target = byDivision.get(div);
      if (target) {
        target.machineNotesCount += 1;
      }
    });

    filteredSubOrders.forEach((sub) => {
      const cats = classifySubOrder(sub);
      cats.forEach((cat) => {
        const target = byCategory.get(cat);
        if (target) {
          target.orderedUnits += sub.quantity;
          target.orderedItems += 1;
        }
      });
    });

    const totalFloor = divisions.reduce((s, d) => s + d.floorUnits, 0);
    const totalMatchedOrderUnits = divisions.reduce((s, d) => s + d.orderedUnits, 0);

    return {
      rows: divisions,
      totalFloor,
      totalMatchedOrderUnits,
    };
  }, [
    workers,
    machines,
    filteredAssemblyLogs,
    filteredMachineNotes,
    filteredSubOrders,
    workerById,
    machineById,
    classifySubOrder,
  ]);

  // --- Department / Spec Work Mix ---
  const specMix = useMemo(() => {
    let polishUnits = 0;
    let polishLines = 0;
    let cushionUnits = 0;
    let cushionLines = 0;
    let customNoteLines = 0;

    filteredSubOrders.forEach((sub) => {
      if (sub.polishSpec.trim() || sub.stage === 'Polish') {
        polishUnits += sub.quantity;
        polishLines += 1;
      }
      if (sub.cushionSpec.trim() || sub.stage === 'Cushion') {
        cushionUnits += sub.quantity;
        cushionLines += 1;
      }
      if (sub.specialNote.trim()) {
        customNoteLines += 1;
      }
    });

    return { polishUnits, polishLines, cushionUnits, cushionLines, customNoteLines };
  }, [filteredSubOrders]);

  // --- Existing Stage Breakdown (Enhanced with unit counts + dispatch/delivered visibility) ---
  const stageBreakdown = useMemo(() => {
    const assemblySubs = filteredSubOrders.filter(
      (s) => s.stage === 'Awaiting' || s.stage === 'Assembly'
    );
    const polishSubs = filteredSubOrders.filter((s) => s.stage === 'Polish');
    const cushionSubs = filteredSubOrders.filter((s) => s.stage === 'Cushion');
    const readySubs = filteredSubOrders.filter((s) => s.stage === 'Completed');
    const deliveredSubs = filteredSubOrders.filter((s) => s.stage === 'Delivered');

    const sumUnits = (list: SubOrderItem[]) => list.reduce((acc, s) => acc + s.quantity, 0);

    return [
      {
        label: 'Assembly',
        subtitle: 'Awaiting or in Progress',
        count: assemblySubs.length,
        units: sumUnits(assemblySubs),
      },
      {
        label: 'Polish',
        subtitle: 'Awaiting or in Progress',
        count: polishSubs.length,
        units: sumUnits(polishSubs),
      },
      {
        label: 'Cushion',
        subtitle: 'Awaiting or in Progress',
        count: cushionSubs.length,
        units: sumUnits(cushionSubs),
      },
      {
        label: 'Ready / Dispatch',
        subtitle: 'Completed & awaiting delivery',
        count: readySubs.length,
        units: sumUnits(readySubs),
      },
      {
        label: 'Delivered',
        subtitle: 'Dispatched to customer',
        count: deliveredSubs.length,
        units: sumUnits(deliveredSubs),
      },
    ];
  }, [filteredSubOrders]);

  // --- Best-Selling Items & Top Products (Ranked by Ordered Units + Stock Deducted Units) ---
  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        orderedUnits: number;
        stockDeductedUnits: number;
        finishedUnits: number;
        orderIds: Set<string>;
        dispatchEvents: number;
        categories: Set<WorkMaterialCategory>;
      }
    >();

    filteredSubOrders.forEach((s) => {
      const key = s.itemName.trim().toLowerCase();
      if (!key) return;
      const cats = classifySubOrder(s);
      const isFinished = s.stage === 'Completed' || s.stage === 'Delivered';
      const existing = map.get(key);
      if (existing) {
        existing.orderedUnits += s.quantity;
        if (isFinished) existing.finishedUnits += s.quantity;
        existing.orderIds.add(s.orderId);
        cats.forEach((c) => existing.categories.add(c));
      } else {
        map.set(key, {
          name: s.itemName.trim(),
          orderedUnits: s.quantity,
          stockDeductedUnits: 0,
          finishedUnits: isFinished ? s.quantity : 0,
          orderIds: new Set([s.orderId]),
          dispatchEvents: 0,
          categories: new Set(cats),
        });
      }
    });

    filteredStockDispatches.forEach((log) => {
      const key = log.itemName.trim().toLowerCase();
      if (!key || log.changeAmount <= 0) return;
      const tpl = templateByLowerName.get(key);
      const tplParts = tpl ? partsByTemplateId.get(tpl.id) || [] : [];
      const cats = classifyTextCategories(
        [
          log.itemName,
          tpl?.category || '',
          tpl?.notes || '',
          ...tplParts.map((p) => `${p.partName} ${p.materialName}`),
        ].join(' ')
      );

      const existing = map.get(key);
      if (existing) {
        existing.stockDeductedUnits += log.changeAmount;
        existing.dispatchEvents += 1;
        cats.forEach((c) => existing.categories.add(c));
      } else {
        map.set(key, {
          name: log.itemName.trim(),
          orderedUnits: 0,
          stockDeductedUnits: log.changeAmount,
          finishedUnits: 0,
          orderIds: new Set(),
          dispatchEvents: 1,
          categories: new Set(cats),
        });
      }
    });

    const combinedTotalUnits = totalUnitsOrdered + totalStockDeductedUnits;

    return Array.from(map.values())
      .map((entry) => {
        const totalUnits = entry.orderedUnits + entry.stockDeductedUnits;
        return {
          name: entry.name,
          orderedUnits: entry.orderedUnits,
          stockDeductedUnits: entry.stockDeductedUnits,
          totalUnits,
          finishedUnits: entry.finishedUnits,
          orderCount: entry.orderIds.size,
          dispatchEvents: entry.dispatchEvents,
          sharePct:
            combinedTotalUnits > 0 ? Math.round((totalUnits / combinedTotalUnits) * 100) : 0,
          categories: Array.from(entry.categories),
        };
      })
      .sort(
        (a, b) =>
          b.totalUnits - a.totalUnits ||
          b.orderedUnits - a.orderedUnits ||
          b.stockDeductedUnits - a.stockDeductedUnits ||
          b.orderCount - a.orderCount
      )
      .slice(0, 8);
  }, [
    filteredSubOrders,
    filteredStockDispatches,
    classifySubOrder,
    templateByLowerName,
    partsByTemplateId,
    totalUnitsOrdered,
    totalStockDeductedUnits,
  ]);

  const maxProductUnits =
    topProducts.length > 0 ? Math.max(...topProducts.map((p) => p.totalUnits)) : 1;
  const bestSeller = topProducts[0] || null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Header */}
      <div className="flex items-center gap-3.5 mb-5">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to dashboard"
          className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E4DBD0] bg-white hover:bg-[#FAF8F5] shadow-[0_2px_8px_-3px_rgba(26,22,19,0.08)] flex items-center justify-center text-[#1A1613] cursor-pointer shrink-0 transition-all"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#1A1613] tracking-tight">
            Analytics &amp; Reports
          </h1>
          <p className="text-xs sm:text-sm text-[#6B6259] mt-0.5">
            Production volume, best-selling items, stage flow &amp; material/work breakdown
          </p>
        </div>
      </div>

      {/* Filter Tabs: Today / This Week / This Month / All Time */}
      <div className="grid grid-cols-4 gap-1 p-1.5 bg-[#E9E1D6] border border-[#DDD3C5] rounded-2xl mb-6 shadow-inner">
        {(
          [
            { key: 'today', label: 'Today' },
            { key: 'week', label: 'This Week' },
            { key: 'month', label: 'This Month' },
            { key: 'all', label: 'All Time' },
          ] as { key: DateFilter; label: string }[]
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
              filter === tab.key
                ? 'bg-white text-[#1A1613] shadow-[0_2px_8px_-2px_rgba(26,22,19,0.12)]'
                : 'text-[#6B6259] hover:text-[#1A1613]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. Summary Metrics (Tinted Elevation Cards with Status Indicators) */}
      <section className="mb-7">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#1A1613]">
            Summary Metrics
          </h2>
          <span className="text-xs font-medium text-[#7D7368]">Order completion snapshot</span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <div className="bg-gradient-to-br from-white via-white to-[#FAF6F0] border border-[#E4DBD0] rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#5C534A]">Total Orders</p>
              <div className="w-8 h-8 rounded-lg bg-[#F7EBDC] text-[#8C5B2E] border border-[#E8D2B8] flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold text-[#1A1613] font-mono tabular-nums mt-3 leading-none">
              {totalOrders}
            </p>
            <div className="mt-2.5 pt-2.5 border-t border-[#EFE8DE] flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-[#6B6259]">
              <span>{filteredSubOrders.length} line item{filteredSubOrders.length === 1 ? '' : 's'}</span>
              <span className="font-sans font-semibold text-[#8C5B2E]">Tracked</span>
            </div>
          </div>

          <div className="bg-gradient-to-br from-white via-white to-[#F2FAF5] border border-[#CFE5D8] rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(31,110,74,0.08)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#2E5D46]">Completed</p>
              <div className="w-8 h-8 rounded-lg bg-[#E6F4EC] text-[#1F6E4A] border border-[#C6E4D2] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold text-[#1F6E4A] font-mono tabular-nums mt-3 leading-none">
              {completedOrders}
            </p>
            <div className="mt-2.5 pt-2.5 border-t border-[#DFEFE6] flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-[#456B58]">
              <span>{finishedUnitsOrdered} finished</span>
              <span className="font-sans font-semibold text-[#1F6E4A]">Done</span>
            </div>
          </div>

          <div className="bg-gradient-to-br from-white via-white to-[#FFFBF2] border border-[#F0DEC0] rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(161,98,7,0.08)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#7A5415]">Pending</p>
              <div className="w-8 h-8 rounded-lg bg-[#FDF3DC] text-[#A16207] border border-[#F0D9A3] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold text-[#A16207] font-mono tabular-nums mt-3 leading-none">
              {pendingOrders}
            </p>
            <div className="mt-2.5 pt-2.5 border-t border-[#F4E6CA] flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-[#7D6333]">
              <span>{Math.max(0, totalUnitsOrdered - finishedUnitsOrdered)} active</span>
              <span className="font-sans font-semibold text-[#A16207]">In Progress</span>
            </div>
          </div>

          <div className="bg-gradient-to-br from-[#211B16] via-[#1A1613] to-[#130F0C] text-[#F6F3EE] border border-[#352C25] ring-1 ring-inset ring-white/5 rounded-2xl p-4 sm:p-5 shadow-md shadow-[#1A1613]/15 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#D4A373]">Completion Rate</p>
              <div className="w-8 h-8 rounded-lg bg-[#2C241E] text-[#D4A373] border border-[#3E332B] flex items-center justify-center shrink-0">
                <Gauge className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold font-mono tabular-nums mt-3 leading-none text-white">
              {completionRate}%
            </p>
            <div className="mt-2.5 pt-2.5 border-t border-[#2E2722]">
              <div className="h-1.5 w-full rounded-full bg-[#2E2722] overflow-hidden mb-1.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D4A373] to-[#B47B44] transition-all duration-300"
                  style={{ width: `${completionRate}%` }}
                />
              </div>
              <p className="text-[11px] text-[#B3A99E] font-mono tabular-nums">
                {unitCompletionRate}% by unit volume
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Production Volume Overview */}
      <section className="mb-7">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#1A1613]">
            Production Volume Overview
          </h2>
          <span className="text-xs font-medium text-[#7D7368]">Orders &amp; factory floor output</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 mb-4">
          <div className="bg-gradient-to-br from-white to-[#FCF8F2] border border-[#E4DBD0] rounded-2xl p-4 sm:p-4.5 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#5C534A]">Ordered Units</p>
              <div className="w-8 h-8 rounded-lg bg-[#F7EBDC] text-[#966332] border border-[#E8D2B8] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-[26px] font-bold text-[#1A1613] font-mono tabular-nums mt-2.5 leading-none">
              {totalUnitsOrdered}
            </p>
            <p className="text-[11px] text-[#7D7368] mt-1.5">Furniture units in orders</p>
          </div>

          <div className="bg-gradient-to-br from-white to-[#FBF6F0] border border-[#E4DBD0] rounded-2xl p-4 sm:p-4.5 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#5C534A]">Assembly Output</p>
              <div className="w-8 h-8 rounded-lg bg-[#F5ECE2] text-[#8C5B2E] border border-[#E5D3BE] flex items-center justify-center shrink-0">
                <Factory className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-[26px] font-bold text-[#8C5B2E] font-mono tabular-nums mt-2.5 leading-none">
              {totalAssemblyUnitsLogged}
            </p>
            <p className="text-[11px] text-[#7D7368] mt-1.5 font-mono tabular-nums">
              {filteredAssemblyLogs.length} floor log{filteredAssemblyLogs.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="bg-gradient-to-br from-white to-[#F3FAF6] border border-[#D4E7DC] rounded-2xl p-4 sm:p-4.5 shadow-[0_2px_10px_-3px_rgba(31,110,74,0.07)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#2E5D46]">Delivered / Ready</p>
              <div className="w-8 h-8 rounded-lg bg-[#E6F4EC] text-[#1F6E4A] border border-[#C6E4D2] flex items-center justify-center shrink-0">
                <PackageCheck className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-[26px] font-bold text-[#1F6E4A] font-mono tabular-nums mt-2.5 leading-none">
              {finishedUnitsOrdered}
            </p>
            <p className="text-[11px] text-[#557A67] mt-1.5">Finished or dispatched</p>
          </div>

          <div className="bg-gradient-to-br from-white to-[#F8F5F1] border border-[#E4DBD0] rounded-2xl p-4 sm:p-4.5 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#5C534A]">Machine / Op Logs</p>
              <div className="w-8 h-8 rounded-lg bg-[#EFE9E2] text-[#4A3B31] border border-[#DDD2C6] flex items-center justify-center shrink-0">
                <Wrench className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-[26px] font-bold text-[#1A1613] font-mono tabular-nums mt-2.5 leading-none">
              {filteredMachineNotes.length}
            </p>
            <p className="text-[11px] text-[#7D7368] mt-1.5 font-mono tabular-nums">
              {machines.length} machines · {workers.length} workers
            </p>
          </div>
        </div>

        {/* Compact Horizontal Volume Comparison Bar Chart */}
        {(() => {
          const volumeBars = [
            {
              label: 'Ordered Units',
              value: totalUnitsOrdered,
              barClass: 'bg-gradient-to-r from-[#C68B50] to-[#966332]',
              pillClass: 'bg-[#F7EBDC] text-[#8C5B2E] border-[#E8D2B8]',
            },
            {
              label: 'Assembly Output Logged',
              value: totalAssemblyUnitsLogged,
              barClass: 'bg-gradient-to-r from-[#7A5438] to-[#4A3B31]',
              pillClass: 'bg-[#EFE9E2] text-[#4A3B31] border-[#DDD2C6]',
            },
            {
              label: 'Delivered / Ready',
              value: finishedUnitsOrdered,
              barClass: 'bg-gradient-to-r from-[#2D8B60] to-[#1F6E4A]',
              pillClass: 'bg-[#E6F4EC] text-[#1F6E4A] border-[#C6E4D2]',
            },
            {
              label: 'Stock Deducted',
              value: totalStockDeductedUnits,
              barClass: 'bg-gradient-to-r from-[#3E352E] to-[#1A1613]',
              pillClass: 'bg-[#F2EDE6] text-[#2C2520] border-[#DFD7CC]',
            },
          ];
          const maxVol = Math.max(1, ...volumeBars.map((b) => b.value));

          return (
            <div className="bg-white border border-[#E4DBD0] rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <p className="text-xs font-bold text-[#3A322C]">
                  Volume Distribution Comparison
                </p>
                <span className="text-[11px] font-mono text-[#7D7368] tabular-nums">
                  {totalUnitsOrdered + totalAssemblyUnitsLogged + totalStockDeductedUnits} combined activity units
                </span>
              </div>
              <div className="space-y-3">
                {volumeBars.map((bar) => {
                  const pct = bar.value > 0 ? Math.max(4, Math.round((bar.value / maxVol) * 100)) : 0;
                  return (
                    <div
                      key={bar.label}
                      className="grid grid-cols-1 sm:grid-cols-[175px_1fr_auto] items-center gap-1.5 sm:gap-3.5"
                    >
                      <div className="flex items-center justify-between sm:justify-start gap-2">
                        <span className="text-xs font-semibold text-[#4A423B] truncate">
                          {bar.label}
                        </span>
                        <span
                          className={`sm:hidden inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-mono font-bold tabular-nums ${bar.pillClass}`}
                        >
                          {bar.value} units
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#F1ECE4] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${bar.barClass} transition-all duration-300`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span
                        className={`hidden sm:inline-flex items-center justify-end min-w-[82px] px-2.5 py-0.5 rounded-md border text-[11px] font-mono font-bold tabular-nums ${bar.pillClass}`}
                      >
                        {bar.value} units
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </section>

      {/* 3. Material & Work Breakdown (Solid Wood, Particle/Board, Cushion/Fabric) */}
      <section className="mb-7">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#1A1613]">
            Material &amp; Work Breakdown
          </h2>
          <span className="text-xs font-medium text-[#7D7368]">
            Solid Wood · Particle / Board · Cushion / Fabric
          </span>
        </div>

        <div className="bg-white border border-[#E4DBD0] rounded-2xl p-5 sm:p-6 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)] space-y-5">
          {/* Compact Stacked Horizontal Distribution Strip */}
          {(() => {
            const basisTotal =
              materialWorkBreakdown.totalFloor > 0
                ? materialWorkBreakdown.totalFloor
                : materialWorkBreakdown.totalMatchedOrderUnits;
            const basisLabel =
              materialWorkBreakdown.totalFloor > 0
                ? 'Floor assembly share'
                : 'Matched order share';

            return (
              <div className="pb-4 border-b border-[#EFEAE2]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold text-[#3A322C]">
                    Overall Work Mix Distribution
                  </span>
                  <span className="text-[11px] font-mono text-[#7D7368] tabular-nums">
                    {basisLabel} · {basisTotal} units
                  </span>
                </div>
                <div className="h-3.5 w-full rounded-full bg-[#EFEAE2] overflow-hidden flex gap-0.5 p-0.5">
                  {basisTotal > 0 ? (
                    materialWorkBreakdown.rows.map((row) => {
                      const val =
                        materialWorkBreakdown.totalFloor > 0 ? row.floorUnits : row.orderedUnits;
                      if (val <= 0) return null;
                      const pct = (val / basisTotal) * 100;
                      return (
                        <div
                          key={row.category}
                          title={`${row.category}: ${Math.round(pct)}% (${val} units)`}
                          className={`h-full first:rounded-l-full last:rounded-r-full ${row.barColor} transition-all duration-300`}
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      );
                    })
                  ) : (
                    <div className="h-full w-full rounded-full bg-[#E6DFD5]" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2.5 text-[11px] font-semibold text-[#5C534A]">
                  {materialWorkBreakdown.rows.map((row) => {
                    const val =
                      materialWorkBreakdown.totalFloor > 0 ? row.floorUnits : row.orderedUnits;
                    const pct = basisTotal > 0 ? Math.round((val / basisTotal) * 100) : 0;
                    return (
                      <span key={row.category} className="inline-flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-xs ${row.barColor}`} />
                        <span>{row.category}</span>
                        <span className="font-mono text-[#7D7368] tabular-nums">({pct}%)</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Individual Division Bars with Percentage & Unit Pills */}
          <div className="space-y-4">
            {materialWorkBreakdown.rows.map((row) => {
              const basisTotal =
                materialWorkBreakdown.totalFloor > 0
                  ? materialWorkBreakdown.totalFloor
                  : materialWorkBreakdown.totalMatchedOrderUnits;
              const basisValue =
                materialWorkBreakdown.totalFloor > 0 ? row.floorUnits : row.orderedUnits;
              const sharePct =
                basisTotal > 0 ? Math.round((basisValue / basisTotal) * 100) : 0;

              const pillStyle =
                row.division === 'Solidwood'
                  ? 'bg-[#F7EBDC] text-[#8C5B2E] border-[#E8D2B8]'
                  : row.division === 'Particle'
                    ? 'bg-[#EFE9E2] text-[#4A3B31] border-[#DDD2C6]'
                    : 'bg-[#E6F4EC] text-[#1F6E4A] border-[#C6E4D2]';

              return (
                <div key={row.category}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-sm font-bold ${row.accentText}`}>
                        {row.category}
                      </span>
                      <span className="text-xs text-[#7D7368]">
                        {row.workerCount} worker{row.workerCount === 1 ? '' : 's'}
                        {row.division !== 'Cushion'
                          ? ` · ${row.machineCount} machine${row.machineCount === 1 ? '' : 's'}/op`
                          : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E6DFD5] text-[#4A423B]">
                        <strong className="text-[#1A1613]">{row.floorUnits}</strong> floor
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E6DFD5] text-[#4A423B]">
                        <strong className="text-[#1A1613]">{row.orderedUnits}</strong> ordered
                      </span>
                      {row.machineNotesCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E6DFD5] text-[#6B6259]">
                          {row.machineNotesCount} logs
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${pillStyle}`}>
                        {sharePct}%
                      </span>
                    </div>
                  </div>

                  <div className="h-3 w-full rounded-full bg-[#F1ECE4] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.barColor} transition-all duration-300`}
                      style={{ width: `${basisValue > 0 ? Math.max(4, sharePct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Finishing & Work Spec Mix */}
          <div className="pt-4 border-t border-[#EFEAE2] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-[#FAF7F2] border border-[#E8E0D5] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-[#4A423B]">Polish Work Items</span>
              <span className="font-mono font-bold text-[#8C5B2E] tabular-nums">
                {specMix.polishUnits} units · {specMix.polishLines} lines
              </span>
            </div>
            <div className="rounded-xl bg-[#F4FAF6] border border-[#D4E7DC] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-[#2E5D46]">Cushion / Fabric Specs</span>
              <span className="font-mono font-bold text-[#1F6E4A] tabular-nums">
                {specMix.cushionUnits} units · {specMix.cushionLines} lines
              </span>
            </div>
            <div className="rounded-xl bg-[#F8F5F1] border border-[#E6DFD5] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-[#4A423B]">Custom Spec Orders</span>
              <span className="font-mono font-bold text-[#1A1613] tabular-nums">
                {specMix.customNoteLines} line{specMix.customNoteLines === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Stage Breakdown (Pipeline Flow with Proportional Bars) */}
      <section className="mb-7">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-base sm:text-lg font-semibold text-[#1A1613]">
            Stage Breakdown
          </h2>
          <span className="text-xs font-medium text-[#7D7368] font-mono tabular-nums">
            {filteredSubOrders.length} item{filteredSubOrders.length === 1 ? '' : 's'} · {totalUnitsOrdered} units
          </span>
        </div>
        <div className="bg-white border border-[#E4DBD0] rounded-2xl divide-y divide-[#EFEAE2] shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)] overflow-hidden">
          {stageBreakdown.map((row, idx) => {
            const totalStageItems = filteredSubOrders.length;
            const stagePct =
              totalStageItems > 0 ? Math.round((row.count / totalStageItems) * 100) : 0;
            const barColors = [
              'bg-[#B47B44]',
              'bg-[#C48B28]',
              'bg-[#5C4634]',
              'bg-[#1F6E4A]',
              'bg-[#1A1613]',
            ];
            const barColor = barColors[idx] || 'bg-[#B47B44]';

            return (
              <div
                key={row.label}
                className="px-4 sm:px-5 py-3.5 hover:bg-[#FCFBF9] transition-colors"
              >
                <div className="flex items-center justify-between gap-4 mb-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1A1613]">{row.label}</p>
                    <p className="text-xs text-[#6B6259] mt-0.5">{row.subtitle}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E6DFD5] text-[11px] font-mono font-semibold text-[#5C534A] tabular-nums">
                      {row.units} unit{row.units === 1 ? '' : 's'}
                    </span>
                    <div className="text-right min-w-[44px]">
                      <p className="text-lg font-bold text-[#1A1613] font-mono tabular-nums leading-none">
                        {row.count}
                      </p>
                      <p className="text-[10px] font-mono text-[#7D7368] tabular-nums mt-0.5">
                        {stagePct}%
                      </p>
                    </div>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-[#F1ECE4] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor} transition-all duration-300`}
                    style={{ width: `${row.count > 0 ? Math.max(4, stagePct) : 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Best-Selling Items & Top Products (Ordered Units + Stock Deducted Units) */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-[#1A1613]">
              Best-Selling Items &amp; Top Products
            </h2>
            <p className="text-xs text-[#6B6259] mt-0.5">
              Ranked by highest ordered units and stock deducted units in this period
            </p>
          </div>
          {bestSeller && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F7EBDC] border border-[#E8D2B8] text-xs font-semibold text-[#8C5B2E]">
              <Award className="w-3.5 h-3.5 shrink-0" />
              Top Seller: {bestSeller.name} ({bestSeller.totalUnits} total)
            </span>
          )}
        </div>

        <div className="bg-white border border-[#E4DBD0] rounded-2xl p-4 sm:p-6 shadow-[0_2px_10px_-3px_rgba(26,22,19,0.08)]">
          {topProducts.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm font-semibold text-[#1A1613]">No product data in this period</p>
              <p className="text-xs text-[#6B6259] mt-1">
                Create orders or record stock dispatches to see live best-seller rankings.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-4 border-b border-[#EFEAE2] text-[11px] font-semibold text-[#5C534A]">
                <span>Combined Demand Ranking</span>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#B47B44]" />
                    Ordered Units ({totalUnitsOrdered})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#3A322C]" />
                    Stock Deducted ({totalStockDeductedUnits})
                  </span>
                </div>
              </div>

              <div className="space-y-4">
                {topProducts.map((prod, idx) => {
                  const totalWidthPct = Math.max(
                    8,
                    Math.round((prod.totalUnits / maxProductUnits) * 100)
                  );
                  const orderedPartPct =
                    prod.totalUnits > 0
                      ? Math.round((prod.orderedUnits / prod.totalUnits) * 100)
                      : 0;
                  const stockPartPct = Math.max(0, 100 - orderedPartPct);

                  return (
                    <div key={prod.name}>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-sm mb-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-[11px] font-mono font-bold shrink-0 ${
                              idx === 0
                                ? 'bg-[#1A1613] text-[#E8C097]'
                                : 'bg-[#F2EDE6] text-[#5C534A]'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="font-bold text-[#1A1613] truncate">
                            {prod.name}
                          </span>
                          {idx === 0 && (
                            <span className="text-[11px] font-bold text-[#966332]">
                              Best Seller
                            </span>
                          )}
                          {prod.categories.length > 0 && (
                            <span className="text-xs text-[#7D7368]">
                              · {prod.categories.join(' / ')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-semibold tabular-nums shrink-0">
                          <span className="px-2 py-0.5 rounded-md bg-[#F7EBDC] border border-[#E8D2B8] text-[#8C5B2E]">
                            <strong>{prod.orderedUnits}</strong> ordered
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#EFE9E2] border border-[#DDD2C6] text-[#2C2520]">
                            <strong>{prod.stockDeductedUnits}</strong> stock deducted
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E6DFD5] text-[#1A1613] font-bold">
                            {prod.totalUnits} total ({prod.sharePct}%)
                          </span>
                        </div>
                      </div>
                      <div className="h-3 w-full rounded-full bg-[#F1ECE4] overflow-hidden">
                        <div
                          className="h-full rounded-full flex overflow-hidden transition-all duration-300"
                          style={{ width: `${totalWidthPct}%` }}
                        >
                          {prod.orderedUnits > 0 && (
                            <div
                              className="h-full bg-[#B47B44]"
                              style={{ width: `${orderedPartPct}%` }}
                            />
                          )}
                          {prod.stockDeductedUnits > 0 && (
                            <div
                              className="h-full bg-[#3A322C]"
                              style={{ width: `${stockPartPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
