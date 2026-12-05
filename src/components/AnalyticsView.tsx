import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  Factory,
  Gauge,
  Package,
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
  StockItem,
  StockLog,
  SubOrderItem,
  WorkerItem,
} from '../types';

interface AnalyticsViewProps {
  orders: OrderItem[];
  subOrders: SubOrderItem[];
  stockItems: StockItem[];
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
type BarChartMode = 'selected' | 'compare';
type WorkMaterialCategory = 'Solid Wood' | 'Particle / Board' | 'Cushion / Fabric';

const FILTER_OPTIONS: { key: DateFilter; label: string; shortLabel: string }[] = [
  { key: 'today', label: 'Today', shortLabel: 'Today' },
  { key: 'week', label: 'This Week', shortLabel: 'Week' },
  { key: 'month', label: 'This Month', shortLabel: 'Month' },
  { key: 'all', label: 'All Time', shortLabel: 'All' },
];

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

function niceAxisMax(rawMax: number): number {
  if (rawMax <= 4) return 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  if (normalized <= 1.2) return Math.ceil(1.2 * magnitude);
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 4) return 4 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  if (normalized <= 8) return 8 * magnitude;
  return 10 * magnitude;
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
  stockItems,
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
  const [barChartMode, setBarChartMode] = useState<BarChartMode>('selected');
  const [hoveredStageIdx, setHoveredStageIdx] = useState<number | null>(null);
  const [hoveredBarKey, setHoveredBarKey] = useState<string | null>(null);

  const totalLiveStockUnits = useMemo(
    () => stockItems.reduce((sum, item) => sum + item.quantity, 0),
    [stockItems]
  );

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

  // --- Summary Metrics ---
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

  // --- Multi-Period Grouped Bar Chart Data (Today, This Week, This Month, All Time) ---
  const multiPeriodVolume = useMemo(() => {
    return FILTER_OPTIONS.map((opt) => {
      const pOrders = orders.filter((o) => isWithinFilter(o.createdAt, opt.key));
      const pOrderIds = new Set(pOrders.map((o) => o.id));
      const pSubs = subOrders.filter((s) => pOrderIds.has(s.orderId));
      const ordered = pSubs.reduce((sum, s) => sum + s.quantity, 0);
      const delivered = pSubs
        .filter((s) => s.stage === 'Completed' || s.stage === 'Delivered')
        .reduce((sum, s) => sum + s.quantity, 0);
      const assembly = assemblyLogs
        .filter((log) => {
          const d = parseIsoDateLocal(log.date) || log.createdAt;
          return isWithinFilter(d, opt.key);
        })
        .reduce((sum, l) => sum + l.units, 0);
      const stockDeducted = stockLogs
        .filter((log) => log.action === 'dispatch' && isWithinFilter(log.createdAt, opt.key))
        .reduce((sum, l) => sum + l.changeAmount, 0);

      return {
        key: opt.key,
        label: opt.label,
        shortLabel: opt.shortLabel,
        ordered,
        assembly,
        delivered,
        stockDeducted,
      };
    });
  }, [orders, subOrders, assemblyLogs, stockLogs]);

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
      hex: string;
      lightHex: string;
      barColor: string;
      accentText: string;
      pillClass: string;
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
        hex: '#D97706',
        lightHex: '#FDE68A',
        barColor: 'bg-amber-600',
        accentText: 'text-amber-700',
        pillClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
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
        hex: '#4F46E5',
        lightHex: '#C7D2FE',
        barColor: 'bg-indigo-600',
        accentText: 'text-indigo-700',
        pillClass: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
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
        hex: '#059669',
        lightHex: '#A7F3D0',
        barColor: 'bg-emerald-600',
        accentText: 'text-emerald-700',
        pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200/80',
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

  // --- Stage Breakdown with Distinct Chart Colors ---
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
        subtitle: 'Awaiting or in progress',
        count: assemblySubs.length,
        units: sumUnits(assemblySubs),
        color: '#4F46E5',
        barClass: 'bg-indigo-600',
        dotClass: 'bg-indigo-600',
      },
      {
        label: 'Polish',
        subtitle: 'Surface finishing queue',
        count: polishSubs.length,
        units: sumUnits(polishSubs),
        color: '#D97706',
        barClass: 'bg-amber-500',
        dotClass: 'bg-amber-500',
      },
      {
        label: 'Cushion',
        subtitle: 'Upholstery & foam work',
        count: cushionSubs.length,
        units: sumUnits(cushionSubs),
        color: '#7C3AED',
        barClass: 'bg-violet-600',
        dotClass: 'bg-violet-600',
      },
      {
        label: 'Ready / Dispatch',
        subtitle: 'Completed & awaiting delivery',
        count: readySubs.length,
        units: sumUnits(readySubs),
        color: '#0284C7',
        barClass: 'bg-sky-600',
        dotClass: 'bg-sky-600',
      },
      {
        label: 'Delivered',
        subtitle: 'Dispatched to customer',
        count: deliveredSubs.length,
        units: sumUnits(deliveredSubs),
        color: '#059669',
        barClass: 'bg-emerald-600',
        dotClass: 'bg-emerald-600',
      },
    ];
  }, [filteredSubOrders]);

  // --- Donut Chart Arc Geometry ---
  const donutRadius = 74;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const totalStageItems = filteredSubOrders.length;

  const donutSegments = useMemo(() => {
    if (totalStageItems === 0) return [];
    let cumulativeFraction = 0;
    return stageBreakdown
      .map((stage, idx) => {
        const fraction = stage.count / totalStageItems;
        const segmentLength = fraction * donutCircumference;
        const dashOffset = -cumulativeFraction * donutCircumference;
        cumulativeFraction += fraction;
        return {
          ...stage,
          idx,
          pct: Math.round(fraction * 100),
          segmentLength,
          dashOffset,
        };
      })
      .filter((seg) => seg.count > 0);
  }, [stageBreakdown, totalStageItems, donutCircumference]);

  const activeStageHover =
    hoveredStageIdx !== null ? stageBreakdown[hoveredStageIdx] || null : null;
  const activeStageHoverPct =
    activeStageHover && totalStageItems > 0
      ? Math.round((activeStageHover.count / totalStageItems) * 100)
      : 0;

  // --- Best-Selling Items & Top Products (Ordered Units + Stock Deducted Units) ---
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
  const activeFilterLabel =
    FILTER_OPTIONS.find((f) => f.key === filter)?.label || 'This Month';

  // --- Single-Period Vertical Bar Series ---
  const selectedPeriodBars = useMemo(
    () => [
      {
        key: 'ordered',
        label: 'Ordered Units',
        shortLabel: 'Ordered',
        value: totalUnitsOrdered,
        colorTop: '#6366F1',
        colorBottom: '#4338CA',
        badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        note: `${filteredSubOrders.length} line item${filteredSubOrders.length === 1 ? '' : 's'}`,
      },
      {
        key: 'assembly',
        label: 'Assembly Output',
        shortLabel: 'Assembly',
        value: totalAssemblyUnitsLogged,
        colorTop: '#38BDF8',
        colorBottom: '#0284C7',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
        note: `${filteredAssemblyLogs.length} floor log${filteredAssemblyLogs.length === 1 ? '' : 's'}`,
      },
      {
        key: 'delivered',
        label: 'Delivered / Ready',
        shortLabel: 'Delivered',
        value: finishedUnitsOrdered,
        colorTop: '#34D399',
        colorBottom: '#059669',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        note: `${unitCompletionRate}% of ordered`,
      },
      {
        key: 'stockDeducted',
        label: 'Stock Deducted',
        shortLabel: 'Stock Out',
        value: totalStockDeductedUnits,
        colorTop: '#FBBF24',
        colorBottom: '#D97706',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        note: `${filteredStockDispatches.length} dispatch${filteredStockDispatches.length === 1 ? '' : 'es'}`,
      },
    ],
    [
      totalUnitsOrdered,
      totalAssemblyUnitsLogged,
      finishedUnitsOrdered,
      totalStockDeductedUnits,
      filteredSubOrders.length,
      filteredAssemblyLogs.length,
      unitCompletionRate,
      filteredStockDispatches.length,
    ]
  );

  // --- SVG Vertical Bar Chart Scaling ---
  const chartW = 640;
  const chartH = 264;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 32;
  const padBottom = 42;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  const rawMaxForBars =
    barChartMode === 'selected'
      ? Math.max(0, ...selectedPeriodBars.map((b) => b.value))
      : Math.max(
          0,
          ...multiPeriodVolume.flatMap((p) => [
            p.ordered,
            p.assembly,
            p.delivered,
            p.stockDeducted,
          ])
        );
  const axisMax = niceAxisMax(rawMaxForBars);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(axisMax * t));

  const hoveredPeriodObj =
    barChartMode === 'compare' && hoveredBarKey
      ? multiPeriodVolume.find((p) => p.key === hoveredBarKey) || null
      : null;

  // --- Department Horizontal SVG Bar Scaling ---
  const maxDeptUnits = Math.max(
    1,
    ...materialWorkBreakdown.rows.flatMap((r) => [r.floorUnits, r.orderedUnits])
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Sleek High-Contrast Executive Header & Integrated Time Filter */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1120] via-[#111827] to-[#1E293B] border border-slate-800 ring-1 ring-inset ring-white/10 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.45)] p-5 sm:p-6 mb-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-indigo-500/15 blur-3xl"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to dashboard"
              className="min-h-[42px] min-w-[42px] rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 flex items-center justify-center text-white cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-sans text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
                Analytics &amp; Reports
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5 truncate">
                Executive performance display · {activeFilterLabel} · Live Firestore data
              </p>
            </div>
          </div>

          {/* Segmented Time Filter: Today / This Week / This Month / All Time */}
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900/90 border border-slate-700/80 rounded-xl shrink-0">
            {FILTER_OPTIONS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`min-h-[38px] px-2.5 sm:px-3.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filter === tab.key
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 1. Executive Summary Metrics Strip */}
      <section className="mb-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500">Total Orders</p>
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-200/80 flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold text-slate-950 font-mono tabular-nums mt-3 leading-none">
              {totalOrders}
            </p>
            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-slate-500">
              <span>
                {filteredSubOrders.length} item{filteredSubOrders.length === 1 ? '' : 's'}
              </span>
              <span className="font-sans font-semibold text-indigo-600">Tracked</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500">Completed</p>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200/80 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold text-emerald-700 font-mono tabular-nums mt-3 leading-none">
              {completedOrders}
            </p>
            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-slate-500">
              <span>{finishedUnitsOrdered} units</span>
              <span className="font-sans font-semibold text-emerald-600">Done</span>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500">Pending</p>
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 border border-amber-200/80 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold text-amber-600 font-mono tabular-nums mt-3 leading-none">
              {pendingOrders}
            </p>
            <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-slate-500">
              <span>{Math.max(0, totalUnitsOrdered - finishedUnitsOrdered)} active</span>
              <span className="font-sans font-semibold text-amber-600">In Progress</span>
            </div>
          </div>

          <div className="bg-gradient-to-br from-[#0B1120] via-[#111827] to-[#1E293B] text-white border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-md shadow-slate-900/15 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-indigo-300">Completion Rate</p>
              <div className="w-8 h-8 rounded-lg bg-white/10 text-indigo-300 border border-white/15 flex items-center justify-center shrink-0">
                <Gauge className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl sm:text-[32px] font-bold font-mono tabular-nums mt-3 leading-none text-white">
              {completionRate}%
            </p>
            <div className="mt-3 pt-2.5 border-t border-slate-800">
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden mb-1.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${completionRate}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                {unitCompletionRate}% by unit volume
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Primary Visual Analytics Grid: Donut Chart (Order Completion & Stage Progress) + Vertical/Grouped Bar Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
        {/* Donut / Ring Chart: Order Completion & Stage Progress */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h2 className="font-sans text-base font-bold text-slate-950 tracking-tight">
                Order Completion &amp; Stage Progress
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pipeline distribution across {totalStageItems} item
                {totalStageItems === 1 ? '' : 's'} ({totalUnitsOrdered} units)
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-6 my-auto">
            {/* Interactive SVG Donut Ring */}
            <div className="relative w-48 h-48 shrink-0 flex items-center justify-center">
              <svg
                viewBox="0 0 200 200"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label={`Order completion rate ${completionRate}% across ${totalStageItems} items`}
              >
                <circle
                  cx="100"
                  cy="100"
                  r={donutRadius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="20"
                />
                {donutSegments.map((seg) => {
                  const isHovered = hoveredStageIdx === seg.idx;
                  const dimmed = hoveredStageIdx !== null && !isHovered;
                  return (
                    <circle
                      key={seg.label}
                      cx="100"
                      cy="100"
                      r={donutRadius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHovered ? 24 : 20}
                      strokeDasharray={`${Math.max(2, seg.segmentLength - 2)} ${donutCircumference}`}
                      strokeDashoffset={seg.dashOffset}
                      strokeLinecap="butt"
                      opacity={dimmed ? 0.35 : 1}
                      className="transition-all duration-200 cursor-pointer"
                      onMouseEnter={() => setHoveredStageIdx(seg.idx)}
                      onMouseLeave={() => setHoveredStageIdx(null)}
                    />
                  );
                })}
              </svg>

              {/* Center Percentage Readout */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                {activeStageHover ? (
                  <>
                    <span className="text-3xl font-bold font-mono tabular-nums text-slate-950 leading-none">
                      {activeStageHoverPct}%
                    </span>
                    <span className="text-[11px] font-bold text-slate-700 mt-1.5 truncate max-w-[110px]">
                      {activeStageHover.label}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                      {activeStageHover.count} items · {activeStageHover.units}u
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-3xl font-bold font-mono tabular-nums text-slate-950 leading-none">
                      {completionRate}%
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 mt-1.5">
                      Completion
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-emerald-700 font-semibold mt-0.5">
                      {completedOrders}/{totalOrders} orders
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Stage Breakdown Legend & Progress Bars */}
            <div className="w-full flex-1 space-y-2.5">
              {stageBreakdown.map((stage, idx) => {
                const pct =
                  totalStageItems > 0 ? Math.round((stage.count / totalStageItems) * 100) : 0;
                const isActive = hoveredStageIdx === idx;
                return (
                  <div
                    key={stage.label}
                    onMouseEnter={() => setHoveredStageIdx(idx)}
                    onMouseLeave={() => setHoveredStageIdx(null)}
                    className={`rounded-xl px-2.5 py-2 transition-colors cursor-default ${
                      isActive ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-xs shrink-0 ${stage.dotClass}`}
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-slate-800 truncate">
                          {stage.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                        <span className="text-[11px] text-slate-500">{stage.units}u</span>
                        <span className="font-bold text-slate-950 min-w-[20px] text-right">
                          {stage.count}
                        </span>
                        <span className="text-[11px] text-slate-500 min-w-[30px] text-right">
                          {pct}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden mt-1.5">
                      <div
                        className={`h-full rounded-full ${stage.barClass} transition-all duration-300`}
                        style={{ width: `${stage.count > 0 ? Math.max(4, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Grouped / Vertical Bar Chart: Ordered, Assembly Output, Delivered/Ready & Stock */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-sans text-base font-bold text-slate-950 tracking-tight">
                Production &amp; Stock Volume
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {barChartMode === 'selected'
                  ? `Comparing units in ${activeFilterLabel} · Live stock on hand: ${totalLiveStockUnits} units`
                  : 'Grouped comparison across Today, This Week, This Month & All Time'}
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 border border-slate-200/80 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setBarChartMode('selected');
                  setHoveredBarKey(null);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  barChartMode === 'selected'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {activeFilterLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setBarChartMode('compare');
                  setHoveredBarKey(null);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  barChartMode === 'compare'
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Compare Periods
              </button>
            </div>
          </div>

          {/* Crisp Responsive SVG Vertical / Grouped Bar Chart */}
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-auto min-w-[340px]"
              role="img"
              aria-label="Production and stock volume bar chart"
            >
              <defs>
                <linearGradient id="grad-ordered" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366F1" />
                  <stop offset="100%" stopColor="#4338CA" />
                </linearGradient>
                <linearGradient id="grad-assembly" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#0284C7" />
                </linearGradient>
                <linearGradient id="grad-delivered" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34D399" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
                <linearGradient id="grad-stock" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FBBF24" />
                  <stop offset="100%" stopColor="#D97706" />
                </linearGradient>
              </defs>

              {/* Horizontal Dashed Gridlines & Y-Axis Ticks */}
              {yTicks.map((tickVal, idx) => {
                const yPos = padTop + plotH - (tickVal / axisMax) * plotH;
                return (
                  <g key={`${tickVal}-${idx}`}>
                    <line
                      x1={padLeft}
                      y1={yPos}
                      x2={chartW - padRight}
                      y2={yPos}
                      stroke={idx === 0 ? '#CBD5E1' : '#E2E8F0'}
                      strokeDasharray={idx === 0 ? undefined : '4 4'}
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 10}
                      y={yPos + 4}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="11"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {barChartMode === 'selected'
                ? /* Single-Period 4 Vertical Bars */
                  selectedPeriodBars.map((bar, idx) => {
                    const slotW = plotW / selectedPeriodBars.length;
                    const barW = Math.min(72, slotW * 0.48);
                    const xCenter = padLeft + slotW * idx + slotW / 2;
                    const barX = xCenter - barW / 2;
                    const barH =
                      bar.value > 0 ? Math.max(6, (bar.value / axisMax) * plotH) : 2;
                    const barY = padTop + plotH - barH;
                    const fillUrl =
                      bar.key === 'ordered'
                        ? 'url(#grad-ordered)'
                        : bar.key === 'assembly'
                          ? 'url(#grad-assembly)'
                          : bar.key === 'delivered'
                            ? 'url(#grad-delivered)'
                            : 'url(#grad-stock)';
                    const isHovered = hoveredBarKey === bar.key;

                    return (
                      <g
                        key={bar.key}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredBarKey(bar.key)}
                        onMouseLeave={() => setHoveredBarKey(null)}
                      >
                        {isHovered && (
                          <rect
                            x={padLeft + slotW * idx + 8}
                            y={padTop - 8}
                            width={slotW - 16}
                            height={plotH + 12}
                            rx="10"
                            fill="#F8FAFC"
                          />
                        )}
                        <rect
                          x={barX}
                          y={barY}
                          width={barW}
                          height={barH}
                          rx="7"
                          fill={bar.value > 0 ? fillUrl : '#E2E8F0'}
                          opacity={hoveredBarKey && !isHovered ? 0.5 : 1}
                          className="transition-all duration-200"
                        />
                        <text
                          x={xCenter}
                          y={barY - 9}
                          textAnchor="middle"
                          fill="#0F172A"
                          fontSize="13"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {bar.value}
                        </text>
                        <text
                          x={xCenter}
                          y={chartH - 16}
                          textAnchor="middle"
                          fill="#334155"
                          fontSize="12"
                          fontWeight="600"
                        >
                          {bar.label}
                        </text>
                      </g>
                    );
                  })
                : /* Multi-Period Grouped Vertical Bar Chart */
                  multiPeriodVolume.map((group, gIdx) => {
                    const groupW = plotW / multiPeriodVolume.length;
                    const groupX = padLeft + groupW * gIdx;
                    const isActivePeriod = group.key === filter;
                    const isHovered = hoveredBarKey === group.key;
                    const innerBars = [
                      { k: 'ordered', val: group.ordered, fill: 'url(#grad-ordered)' },
                      { k: 'assembly', val: group.assembly, fill: 'url(#grad-assembly)' },
                      { k: 'delivered', val: group.delivered, fill: 'url(#grad-delivered)' },
                      { k: 'stock', val: group.stockDeducted, fill: 'url(#grad-stock)' },
                    ];
                    const singleW = Math.min(20, (groupW - 28) / 4);
                    const clusterW = singleW * 4 + 3 * 4;
                    const clusterStart = groupX + (groupW - clusterW) / 2;

                    return (
                      <g
                        key={group.key}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredBarKey(group.key)}
                        onMouseLeave={() => setHoveredBarKey(null)}
                        onClick={() => setFilter(group.key)}
                      >
                        {(isHovered || isActivePeriod) && (
                          <rect
                            x={groupX + 6}
                            y={padTop - 8}
                            width={groupW - 12}
                            height={plotH + 12}
                            rx="10"
                            fill={isActivePeriod ? '#EEF2FF' : '#F8FAFC'}
                            opacity={isActivePeriod ? 0.65 : 1}
                          />
                        )}
                        {innerBars.map((b, bIdx) => {
                          const bx = clusterStart + bIdx * (singleW + 4);
                          const bh =
                            b.val > 0 ? Math.max(4, (b.val / axisMax) * plotH) : 2;
                          const by = padTop + plotH - bh;
                          return (
                            <rect
                              key={b.k}
                              x={bx}
                              y={by}
                              width={singleW}
                              height={bh}
                              rx="4"
                              fill={b.val > 0 ? b.fill : '#E2E8F0'}
                              opacity={hoveredBarKey && !isHovered ? 0.55 : 1}
                            />
                          );
                        })}
                        <text
                          x={groupX + groupW / 2}
                          y={chartH - 16}
                          textAnchor="middle"
                          fill={isActivePeriod ? '#4338CA' : '#334155'}
                          fontSize="12"
                          fontWeight={isActivePeriod ? '700' : '600'}
                        >
                          {group.label}
                        </text>
                      </g>
                    );
                  })}
            </svg>
          </div>

          {/* Chart Legend & Live Hover Readout Footer */}
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600" />
                Ordered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-600" />
                Assembly
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                Delivered / Ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                Stock Deducted
              </span>
            </div>

            {hoveredPeriodObj ? (
              <span className="font-mono tabular-nums text-slate-700 font-semibold">
                {hoveredPeriodObj.label}: {hoveredPeriodObj.ordered} ord ·{' '}
                {hoveredPeriodObj.assembly} asm · {hoveredPeriodObj.delivered} del ·{' '}
                {hoveredPeriodObj.stockDeducted} stk
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-700 font-semibold">
                <Package className="w-3.5 h-3.5 text-emerald-600" />
                Stock On Hand: {totalLiveStockUnits} units ({stockItems.length} SKUs)
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Secondary Volume KPI Row (4 Compact Executive Stat Tiles) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 mb-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">Ordered Units</p>
            <TrendingUp className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-slate-950 font-mono tabular-nums mt-2 leading-none">
            {totalUnitsOrdered}
          </p>
          <p className="text-[11px] text-slate-500 mt-1.5">Furniture units in orders</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">Assembly Output</p>
            <Factory className="w-4 h-4 text-sky-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-sky-700 font-mono tabular-nums mt-2 leading-none">
            {totalAssemblyUnitsLogged}
          </p>
          <p className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
            {filteredAssemblyLogs.length} floor log{filteredAssemblyLogs.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">Delivered / Ready</p>
            <PackageCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-2 leading-none">
            {finishedUnitsOrdered}
          </p>
          <p className="text-[11px] text-slate-500 mt-1.5">Finished or dispatched</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">Machine / Op Logs</p>
            <Wrench className="w-4 h-4 text-slate-600 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-slate-950 font-mono tabular-nums mt-2 leading-none">
            {filteredMachineNotes.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
            {machines.length} machines · {workers.length} workers
          </p>
        </div>
      </section>

      {/* 3. Department & Material Breakdown Chart (Solid Wood, Particle/Board, Cushion/Fabric) */}
      <section className="mb-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div>
              <h2 className="font-sans text-base font-bold text-slate-950 tracking-tight">
                Department &amp; Material Breakdown
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Solid Wood · Particle / Board · Cushion / Fabric output vs ordered volume
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-900" />
                Floor Assembly
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                Ordered Units
              </span>
            </div>
          </div>

          {/* Stacked Share Overview Bar */}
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
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Overall Department Mix
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {basisLabel} · {basisTotal} units
                  </span>
                </div>
                <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5 p-0.5">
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
                    <div className="h-full w-full rounded-full bg-slate-200" />
                  )}
                </div>
              </div>
            );
          })()}

          {/* Horizontal Dual-Bar Department Comparison Chart + Percentage/Unit Pills */}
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

              const floorBarPct =
                row.floorUnits > 0 ? Math.max(4, Math.round((row.floorUnits / maxDeptUnits) * 100)) : 0;
              const orderBarPct =
                row.orderedUnits > 0
                  ? Math.max(4, Math.round((row.orderedUnits / maxDeptUnits) * 100))
                  : 0;

              return (
                <div
                  key={row.category}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 sm:p-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: row.hex }}
                      />
                      <span className="text-sm font-bold text-slate-950">{row.category}</span>
                      <span className="text-xs text-slate-500">
                        {row.workerCount} worker{row.workerCount === 1 ? '' : 's'}
                        {row.division !== 'Cushion'
                          ? ` · ${row.machineCount} machine${row.machineCount === 1 ? '' : 's'}/op`
                          : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                        <strong className="text-slate-950">{row.floorUnits}</strong> floor
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                        <strong className="text-slate-950">{row.orderedUnits}</strong> ordered
                      </span>
                      {row.machineNotesCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                          {row.machineNotesCount} logs
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-md border font-bold ${row.pillClass}`}>
                        {sharePct}%
                      </span>
                    </div>
                  </div>

                  {/* Dual Horizontal Comparison Bars */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-[62px_1fr] items-center gap-2.5">
                      <span className="text-[11px] font-semibold text-slate-500">Floor</span>
                      <div className="h-2.5 w-full rounded-full bg-slate-200/70 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${floorBarPct}%`,
                            backgroundColor: row.hex,
                          }}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-[62px_1fr] items-center gap-2.5">
                      <span className="text-[11px] font-semibold text-slate-500">Ordered</span>
                      <div className="h-2 w-full rounded-full bg-slate-200/70 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${orderBarPct}%`,
                            backgroundColor: row.lightHex,
                            boxShadow: `inset 0 0 0 1px ${row.hex}55`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Finishing & Work Spec Mix */}
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-amber-50/60 border border-amber-200/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">Polish Work Items</span>
              <span className="font-mono font-bold text-amber-800 tabular-nums">
                {specMix.polishUnits}u · {specMix.polishLines} lines
              </span>
            </div>
            <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/70 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">Cushion / Fabric Specs</span>
              <span className="font-mono font-bold text-emerald-800 tabular-nums">
                {specMix.cushionUnits}u · {specMix.cushionLines} lines
              </span>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">Custom Spec Orders</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {specMix.customNoteLines} line{specMix.customNoteLines === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Best-Selling Items & Top Products (Ordered Units + Stock Deducted Units) */}
      <section>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-100">
            <div>
              <h2 className="font-sans text-base font-bold text-slate-950 tracking-tight">
                Best-Selling Items &amp; Top Products
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ranked by highest ordered units and stock deducted units in {activeFilterLabel}
              </p>
            </div>
            {bestSeller && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 border border-indigo-200/80 text-xs font-semibold text-indigo-700">
                <Award className="w-3.5 h-3.5 shrink-0" />
                Top Seller: {bestSeller.name} ({bestSeller.totalUnits} total)
              </span>
            )}
          </div>

          {topProducts.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-slate-900">
                No product data in this period
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Create orders or record stock dispatches to see live best-seller rankings.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-[11px] font-semibold text-slate-500">
                <span>Combined Demand Ranking</span>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-indigo-600" />
                    Ordered Units ({totalUnitsOrdered})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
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
                                ? 'bg-slate-950 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <span className="font-bold text-slate-950 truncate">{prod.name}</span>
                          {idx === 0 && (
                            <span className="text-[11px] font-semibold text-indigo-600">
                              Best Seller
                            </span>
                          )}
                          {prod.categories.length > 0 && (
                            <span className="text-xs text-slate-500">
                              · {prod.categories.join(' / ')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-semibold tabular-nums shrink-0">
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200/80 text-indigo-700">
                            <strong>{prod.orderedUnits}</strong> ordered
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200/80 text-amber-800">
                            <strong>{prod.stockDeductedUnits}</strong> stock deducted
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-900 font-bold">
                            {prod.totalUnits} total ({prod.sharePct}%)
                          </span>
                        </div>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full flex overflow-hidden transition-all duration-300"
                          style={{ width: `${totalWidthPct}%` }}
                        >
                          {prod.orderedUnits > 0 && (
                            <div
                              className="h-full bg-indigo-600"
                              style={{ width: `${orderedPartPct}%` }}
                            />
                          )}
                          {prod.stockDeductedUnits > 0 && (
                            <div
                              className="h-full bg-amber-500"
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
