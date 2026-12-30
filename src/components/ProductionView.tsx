import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Cog,
  Users,
  Plus,
  Trash2,
  ChevronRight,
  ChevronDown,
  Edit3,
  Calendar,
  Wrench,
  UserCheck,
  X,
  Layers,
  Hammer,
  Sofa,
  Paintbrush,
  Download,
  FileText,
  Loader2,
  Calculator,
  Search,
  Clock,
  TrendingDown,
  TrendingUp,
  BarChart3,
  MapPin,
  Ruler,
} from 'lucide-react';
import {
  addAssemblyLogsBatch,
  addMachine,
  addMachineNote,
  addWorker,
  deleteAssemblyLog,
  deleteMachineNote,
  deleteMachineWithNotes,
  deleteWorkerWithLogs,
  updateAssemblyDateManpower,
  updateMachineNote,
} from '../firebase';
import {
  canManageProduction,
  formatTodayDate,
  getDivisionLabel,
  getSpecialParticleMachineKind,
  getStockBucket,
  getStockSizeEntries,
  getStockSizeQuantity,
  hasNamedStockSizes,
  normalizeStockSizeLabel,
  PANEL_SHIFT_OPTIONS,
  type AssemblyLog,
  type FactorySession,
  type MachineDivision,
  type MachineItem,
  type MachineNote,
  type MachineType,
  type PanelShift,
  type ProductionDivision,
  type StockItem,
  type WorkerItem,
} from '../types';
import {
  buildProductionExportReport,
  computeDailyOutputBenchmark,
  downloadProductionCsv,
  EDGE_BANDING_SUB_MACHINES,
  extractProjectTagFromLine,
  formatParsedQty,
  formatProjectTag,
  parseEdgeBandingSubMachine,
  parseNoteQuantities,
  sanitizeProjectTagValue,
  summarizeEdgeBandingLines,
  summarizeEdgeBandingNotes,
  sumMachineNotesQuantities,
  type EdgeBandingMachineBreakdown,
  type EdgeBandingSubMachine,
  type ProductionExportScope,
} from '../utils/productionExport';
import { downloadProductionPdf } from '../utils/productionPdfExport';
import { handleSmartSizeChange, handleSmartSizeKeyDown } from '../utils/sizeInputFormat';
import type { ConfirmDialogState } from './Overlays';

interface ProductionViewProps {
  uid: string;
  session: FactorySession;
  machines: MachineItem[];
  machineNotes: MachineNote[];
  workers: WorkerItem[];
  assemblyLogs: AssemblyLog[];
  stockItems: StockItem[];
  onBack: () => void;
  onDenied: (reason: string) => void;
  onSuccess: (msg: string) => void;
  onNotice: (title: string, message: string) => void;
  onConfirm: (dialog: ConfirmDialogState) => void;
}

type ProdSubView =
  | 'divisions'
  | 'division-home'
  | 'machines'
  | 'machine-notes'
  | 'assembly'
  | 'worker-logs';

function formatDisplayDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function formatYesterdayDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatOffsetDate(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatMonthStartDate(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}-01`;
}

const HOT_PRESS_SIZES = ['8 x 4', '8 x 6', '6 x 4', 'Custom'] as const;
const HOT_PRESS_THICKNESSES = ['6mm', '9mm', '12mm', '15mm', '18mm', '25mm', 'Custom'] as const;
const BEAM_SAW_SIZES = ['4 x 8', '6 x 4', 'Custom'] as const;
const BEAM_SAW_THICKNESSES = ['9mm', '12mm', '15mm', '17mm', '18mm', '25mm', 'Custom'] as const;

function getShiftBadgeStyle(shift: PanelShift): { badge: string; icon: string; activeBtn: string } {
  if (shift === 'Shift 1') {
    return {
      badge: 'bg-sky-50/90 border-sky-200/90 text-[#0369A1]',
      icon: 'text-[#0284C7]',
      activeBtn: 'bg-[#0369A1] text-white border-[#0369A1] shadow-xs',
    };
  }
  if (shift === 'Shift 2') {
    return {
      badge: 'bg-indigo-50/90 border-indigo-200/90 text-[#4338CA]',
      icon: 'text-[#4F46E5]',
      activeBtn: 'bg-[#4338CA] text-white border-[#4338CA] shadow-xs',
    };
  }
  return {
    badge: 'bg-slate-100 border-slate-300/90 text-[#334155]',
    icon: 'text-[#475569]',
    activeBtn: 'bg-[#131C26] text-white border-[#131C26] shadow-xs',
  };
}

function sortPanelShifts(shifts: Iterable<PanelShift>): PanelShift[] {
  const unique = new Set(shifts);
  return PANEL_SHIFT_OPTIONS.filter((opt) => unique.has(opt));
}

export function ProductionView({
  uid,
  session,
  machines,
  machineNotes,
  workers,
  assemblyLogs,
  stockItems,
  onBack,
  onDenied,
  onSuccess,
  onNotice,
  onConfirm,
}: ProductionViewProps) {
  const [activeDivision, setActiveDivision] = useState<ProductionDivision | null>(null);
  const [subView, setSubView] = useState<ProdSubView>('divisions');
  const [selectedMachineId, setSelectedMachineId] = useState<string | null>(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);

  // Add Machine Modal
  const [showAddMachine, setShowAddMachine] = useState(false);
  const [machName, setMachName] = useState('');
  const [machType, setMachType] = useState<MachineType>('Machine');
  const [machDesc, setMachDesc] = useState('');

  // Add / Edit Machine Note Modal
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [editingNote, setEditingNote] = useState<MachineNote | null>(null);
  const [noteDate, setNoteDate] = useState(formatTodayDate());
  const [noteOperatorName, setNoteOperatorName] = useState('');
  const [noteShift, setNoteShift] = useState<PanelShift | ''>('');
  const [noteProject, setNoteProject] = useState('');
  const [lineProjectOverride, setLineProjectOverride] = useState('');
  const [noteText, setNoteText] = useState('');
  const [expandedNoteDates, setExpandedNoteDates] = useState<Record<string, boolean>>({});

  // Quick-add states for Hot Press, Beam Saw, and Edge Banding
  const [hpSize, setHpSize] = useState<string>('8 x 4');
  const [hpCustomSize, setHpCustomSize] = useState('');
  const [hpThickness, setHpThickness] = useState<string>('18mm');
  const [hpCustomThickness, setHpCustomThickness] = useState('');
  const [hpSide, setHpSide] = useState<'1 Side' | '2 Side'>('2 Side');
  const [hpNote, setHpNote] = useState('');
  const [hpQty, setHpQty] = useState('');

  const [bsSize, setBsSize] = useState<string>('4 x 8');
  const [bsCustomSize, setBsCustomSize] = useState('');
  const [bsThickness, setBsThickness] = useState<string>('18mm');
  const [bsCustomThickness, setBsCustomThickness] = useState('');
  const [bsNote, setBsNote] = useState('');
  const [bsQty, setBsQty] = useState('');

  const [ebMachine, setEbMachine] = useState<EdgeBandingSubMachine>('JADE-340');
  const [ebDetail, setEbDetail] = useState('');
  const [ebRunningMeter, setEbRunningMeter] = useState('');
  const [ebMachineFilter, setEbMachineFilter] = useState<'all' | EdgeBandingSubMachine>('all');

  // Add Worker Modal
  const [showAddWorker, setShowAddWorker] = useState(false);
  const [workerName, setWorkerName] = useState('');
  const [workerRoleNote, setWorkerRoleNote] = useState('');

  // Add Assembly / Polish Log Modal (Single Date & Date Manpower + Multiple Item Rows)
  type AssemblyDraftRow = {
    id: string;
    itemBreakdown: string;
    size: string;
    polish: string;
    customerName: string;
    units: string;
    addToStock: boolean;
    deductFromStock: boolean;
    rowStockSize: string;
    addToPolishStock: boolean;
    polishStockSize: string;
  };
  const createEmptyAssemblyRow = (stickyCustomer = ''): AssemblyDraftRow => ({
    id: `row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    itemBreakdown: '',
    size: '',
    polish: '',
    customerName: stickyCustomer,
    units: '1',
    addToStock: false,
    deductFromStock: false,
    rowStockSize: '',
    addToPolishStock: false,
    polishStockSize: '',
  });
  const resolveSelectedStockSize = (
    item: StockItem | null | undefined,
    explicitSize: string,
    lineSizeInput: string
  ): string => {
    if (!item) return '';
    const entries = getStockSizeEntries(item);
    if (entries.length === 0) return '';
    const explicitClean = normalizeStockSizeLabel(explicitSize).toLowerCase();
    if (explicitClean) {
      const match = entries.find((e) => e.label.toLowerCase() === explicitClean);
      if (match) return match.label;
    }
    const lineClean = normalizeStockSizeLabel(lineSizeInput).toLowerCase();
    if (lineClean) {
      const match = entries.find((e) => e.label.toLowerCase() === lineClean);
      if (match) return match.label;
    }
    return '';
  };
  const [showLogModal, setShowLogModal] = useState(false);
  const [activeSuggestionRowId, setActiveSuggestionRowId] = useState<string | null>(null);
  const [highlightedSuggestionIdx, setHighlightedSuggestionIdx] = useState<number>(-1);
  const [logSizeError, setLogSizeError] = useState('');
  const [logDate, setLogDate] = useState(formatTodayDate());
  const [logManpower, setLogManpower] = useState('');
  const [logShift, setLogShift] = useState<PanelShift | ''>('');
  const [logRows, setLogRows] = useState<AssemblyDraftRow[]>(() => [
    {
      id: 'row_initial',
      itemBreakdown: '',
      size: '',
      polish: '',
      customerName: '',
      units: '1',
      addToStock: false,
      deductFromStock: false,
      rowStockSize: '',
      addToPolishStock: false,
      polishStockSize: '',
    },
  ]);
  const assemblyRowInputRefs = useRef<
    Record<
      string,
      {
        item: HTMLInputElement | null;
        size: HTMLInputElement | null;
        polish: HTMLInputElement | null;
        customer: HTMLInputElement | null;
        qty: HTMLInputElement | null;
      }
    >
  >({});
  const pendingFocusRowIdRef = useRef<string | null>(null);
  const [expandedLogDates, setExpandedLogDates] = useState<Record<string, boolean>>({});
  const [editingManpowerDate, setEditingManpowerDate] = useState<string | null>(null);
  const [editingManpowerValue, setEditingManpowerValue] = useState('');
  const [selectedSummaryDate, setSelectedSummaryDate] = useState<string>(() =>
    formatYesterdayDate()
  );
  const [outputScope, setOutputScope] = useState<'current-month' | 'all-time'>('current-month');
  const [todayIsoDate, setTodayIsoDate] = useState<string>(() => formatTodayDate());

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextToday = formatTodayDate();
      setTodayIsoDate((prev) => (prev === nextToday ? prev : nextToday));
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  // Custom Date-Range Excel/CSV & A4 PDF Export Modal
  const [exportScope, setExportScope] = useState<ProductionExportScope | null>(null);
  const [exportPreferredFormat, setExportPreferredFormat] = useState<'csv' | 'pdf'>('csv');
  const [exportAllDates, setExportAllDates] = useState(true);
  const [exportFromDate, setExportFromDate] = useState(() => formatMonthStartDate());
  const [exportToDate, setExportToDate] = useState(() => formatTodayDate());
  const [exportIncludePeriodSummary, setExportIncludePeriodSummary] = useState(true);
  const [exportIncludeOutputDaySummary, setExportIncludeOutputDaySummary] = useState(false);
  const [exportIncludeProject, setExportIncludeProject] = useState(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const [machineSearch, setMachineSearch] = useState('');
  const [workerSearch, setWorkerSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const canEdit = canManageProduction(session.role);
  const activeDivisionLabel = getDivisionLabel(activeDivision);

  useEffect(() => {
    setShowAddMachine(false);
    setShowNoteModal(false);
    setEditingNote(null);
    setShowAddWorker(false);
    setShowLogModal(false);
    setExportScope(null);
    setExpandedNoteDates({});
    setExpandedLogDates({});
    setMachineSearch('');
    setWorkerSearch('');
    setSelectedSummaryDate(formatYesterdayDate());
    setOutputScope('current-month');
  }, [activeDivision, subView, selectedMachineId, selectedWorkerId]);

  useEffect(() => {
    if (selectedMachineId && !machines.some((m) => m.id === selectedMachineId)) {
      setSelectedMachineId(null);
      if (subView === 'machine-notes') setSubView('machines');
    }
  }, [machines, selectedMachineId, subView]);

  useEffect(() => {
    if (selectedWorkerId && !workers.some((w) => w.id === selectedWorkerId)) {
      setSelectedWorkerId(null);
      if (subView === 'worker-logs') setSubView('assembly');
    }
  }, [workers, selectedWorkerId, subView]);

  // Division-level summary metrics for the 4 main division cards
  const divisionStats = useMemo(() => {
    const compute = (div: ProductionDivision) => {
      const workerOnly = div === 'Cushion' || div === 'Polish';
      const divMachines = workerOnly ? [] : machines.filter((m) => m.division === div);
      const divMachineIds = new Set(divMachines.map((m) => m.id));
      const divNotesCount = workerOnly
        ? 0
        : machineNotes.filter((n) => divMachineIds.has(n.machineId)).length;

      const divWorkers = workers.filter((w) => w.division === div);
      const divWorkerIds = new Set(divWorkers.map((w) => w.id));
      const divLogs = assemblyLogs.filter((l) => divWorkerIds.has(l.workerId));
      const divUnits = divLogs.reduce((sum, l) => sum + l.units, 0);

      return {
        machinesCount: divMachines.length,
        notesCount: divNotesCount,
        workersCount: divWorkers.length,
        logsCount: divLogs.length,
        unitsLogged: divUnits,
      };
    };

    return {
      Particle: compute('Particle'),
      Solidwood: compute('Solidwood'),
      Cushion: compute('Cushion'),
      Polish: compute('Polish'),
    };
  }, [machines, machineNotes, workers, assemblyLogs]);

  // Scoped lists for the currently selected division
  const divisionMachines = useMemo(() => {
    if (!activeDivision || activeDivision === 'Cushion' || activeDivision === 'Polish') return [];
    return machines.filter((m) => m.division === activeDivision);
  }, [machines, activeDivision]);

  const filteredDivisionMachines = useMemo(() => {
    const q = machineSearch.trim().toLowerCase();
    if (!q) return divisionMachines;
    return divisionMachines.filter((m) => {
      if (m.name.toLowerCase().includes(q)) return true;
      if (m.type.toLowerCase().includes(q)) return true;
      if (m.description.toLowerCase().includes(q)) return true;
      return machineNotes.some(
        (n) => n.machineId === m.id && (n.operatorName || '').toLowerCase().includes(q)
      );
    });
  }, [divisionMachines, machineSearch, machineNotes]);

  const divisionMachineNotesCount = useMemo(() => {
    const ids = new Set(divisionMachines.map((m) => m.id));
    return machineNotes.filter((n) => ids.has(n.machineId)).length;
  }, [divisionMachines, machineNotes]);

  const divisionWorkers = useMemo(() => {
    if (!activeDivision) return [];
    return workers.filter((w) => w.division === activeDivision);
  }, [workers, activeDivision]);

  const filteredDivisionWorkers = useMemo(() => {
    const q = workerSearch.trim().toLowerCase();
    if (!q) return divisionWorkers;
    return divisionWorkers.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        (w.roleNote || '').toLowerCase().includes(q)
    );
  }, [divisionWorkers, workerSearch]);

  const currentMonthStartIso = `${todayIsoDate.slice(0, 7)}-01`;
  const currentMonthLabel = useMemo(() => {
    const [year, month] = todayIsoDate.split('-').map(Number);
    const d = new Date(year || new Date().getFullYear(), (month || 1) - 1, 1);
    return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  }, [todayIsoDate]);

  const isDateInCurrentMonth = (isoDate: string) =>
    Boolean(isoDate) && isoDate >= currentMonthStartIso && isoDate <= todayIsoDate;

  const divisionAssemblyAllTimeUnits = useMemo(() => {
    const ids = new Set(divisionWorkers.map((w) => w.id));
    return assemblyLogs
      .filter((l) => ids.has(l.workerId))
      .reduce((sum, l) => sum + l.units, 0);
  }, [divisionWorkers, assemblyLogs]);

  const divisionAssemblyCurrentMonthUnits = useMemo(() => {
    const ids = new Set(divisionWorkers.map((w) => w.id));
    return assemblyLogs
      .filter(
        (l) =>
          ids.has(l.workerId) &&
          Boolean(l.date) &&
          l.date >= currentMonthStartIso &&
          l.date <= todayIsoDate
      )
      .reduce((sum, l) => sum + l.units, 0);
  }, [divisionWorkers, assemblyLogs, currentMonthStartIso, todayIsoDate]);

  const displayedDivisionAssemblyUnits =
    outputScope === 'current-month'
      ? divisionAssemblyCurrentMonthUnits
      : divisionAssemblyAllTimeUnits;

  const divisionAssemblyDateTotals = useMemo(() => {
    const ids = new Set(divisionWorkers.map((w) => w.id));
    const byDate = new Map<string, { date: string; displayDate: string; totalUnits: number }>();

    assemblyLogs.forEach((l) => {
      if (!ids.has(l.workerId)) return;
      const dateKey = l.date || 'Unknown Date';
      const existing = byDate.get(dateKey);
      if (existing) {
        existing.totalUnits += l.units;
      } else {
        byDate.set(dateKey, {
          date: dateKey,
          displayDate: formatDisplayDate(dateKey),
          totalUnits: l.units,
        });
      }
    });

    return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [divisionWorkers, assemblyLogs]);

  const yesterdayIsoDate = useMemo(() => {
    const [year, month, day] = todayIsoDate.split('-').map(Number);
    const d = new Date(year || new Date().getFullYear(), (month || 1) - 1, (day || 1) - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
  }, [todayIsoDate]);

  const selectedDateAssemblyUnits = useMemo(() => {
    const match = divisionAssemblyDateTotals.find((row) => row.date === selectedSummaryDate);
    return match ? match.totalUnits : 0;
  }, [divisionAssemblyDateTotals, selectedSummaryDate]);

  const latestAssemblyDateRow = divisionAssemblyDateTotals[0] || null;

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) || null,
    [machines, selectedMachineId]
  );

  const specialMachineKind = useMemo(
    () => getSpecialParticleMachineKind(selectedMachine),
    [selectedMachine]
  );

  const currentMachineNotes = useMemo(
    () => machineNotes.filter((n) => n.machineId === selectedMachineId),
    [machineNotes, selectedMachineId]
  );

  const lastUsedOperatorName = useMemo(() => {
    const found = currentMachineNotes.find((n) => Boolean(n.operatorName?.trim()));
    return found?.operatorName?.trim() || '';
  }, [currentMachineNotes]);

  const panelProjectSuggestions = useMemo(() => {
    const particleIds = new Set(
      machines.filter((m) => m.division === 'Particle').map((m) => m.id)
    );
    const seen = new Set<string>();
    const list: string[] = [];
    for (const n of machineNotes) {
      if (!particleIds.has(n.machineId)) continue;
      if (n.project?.trim()) {
        const clean = sanitizeProjectTagValue(n.project);
        const key = clean.toLowerCase();
        if (clean && !seen.has(key)) {
          seen.add(key);
          list.push(clean);
        }
      }
      if (list.length >= 8) break;
      const lines = (n.note || '').split(/\r?\n/);
      for (const l of lines) {
        const p = extractProjectTagFromLine(l).project;
        if (!p) continue;
        const key = p.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          list.push(p);
          if (list.length >= 8) break;
        }
      }
      if (list.length >= 8) break;
    }
    return list;
  }, [machines, machineNotes]);

  useEffect(() => {
    setEbMachineFilter('all');
  }, [selectedMachineId]);

  const machineNotesByDate = useMemo(() => {
    const groups = new Map<
      string,
      {
        date: string;
        displayDate: string;
        lineCount: number;
        dayTotalQty: number;
        matchedLineCount: number;
        hasParsedQty: boolean;
        operatorNames: string[];
        shiftsSet: Set<PanelShift>;
        shiftQtyMap: Map<PanelShift, { totalQty: number; hasParsedQty: boolean }>;
        entries: MachineNote[];
        edgeBandingBreakdown: EdgeBandingMachineBreakdown | null;
      }
    >();

    currentMachineNotes.forEach((n) => {
      const dateKey = n.date || 'Unknown Date';
      const parsed = parseNoteQuantities(n.note);
      const countForNote = Math.max(1, parsed.lines.length);
      const cleanOp = (n.operatorName || '').trim();
      const existing = groups.get(dateKey);
      if (existing) {
        existing.lineCount += countForNote;
        existing.dayTotalQty = Math.round((existing.dayTotalQty + parsed.totalQty) * 1000) / 1000;
        existing.matchedLineCount += parsed.matchedLineCount;
        existing.hasParsedQty = existing.hasParsedQty || parsed.hasParsedQty;
        if (
          cleanOp &&
          !existing.operatorNames.some((op) => op.toLowerCase() === cleanOp.toLowerCase())
        ) {
          existing.operatorNames.push(cleanOp);
        }
        if (n.shift) {
          existing.shiftsSet.add(n.shift);
          const prevShift = existing.shiftQtyMap.get(n.shift);
          if (prevShift) {
            prevShift.totalQty = Math.round((prevShift.totalQty + parsed.totalQty) * 1000) / 1000;
            prevShift.hasParsedQty = prevShift.hasParsedQty || parsed.hasParsedQty;
          } else {
            existing.shiftQtyMap.set(n.shift, {
              totalQty: parsed.totalQty,
              hasParsedQty: parsed.hasParsedQty,
            });
          }
        }
        existing.entries.push(n);
      } else {
        const shiftsSet = new Set<PanelShift>();
        const shiftQtyMap = new Map<PanelShift, { totalQty: number; hasParsedQty: boolean }>();
        if (n.shift) {
          shiftsSet.add(n.shift);
          shiftQtyMap.set(n.shift, {
            totalQty: parsed.totalQty,
            hasParsedQty: parsed.hasParsedQty,
          });
        }
        groups.set(dateKey, {
          date: dateKey,
          displayDate: formatDisplayDate(dateKey),
          lineCount: countForNote,
          dayTotalQty: parsed.totalQty,
          matchedLineCount: parsed.matchedLineCount,
          hasParsedQty: parsed.hasParsedQty,
          operatorNames: cleanOp ? [cleanOp] : [],
          shiftsSet,
          shiftQtyMap,
          entries: [n],
          edgeBandingBreakdown: null,
        });
      }
    });

    return Array.from(groups.values())
      .map((group) => {
        const sortedEntries = [...group.entries].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
        );
        const shifts = sortPanelShifts(group.shiftsSet);
        const shiftTotals = shifts.map((shift) => ({
          shift,
          totalQty: group.shiftQtyMap.get(shift)?.totalQty ?? 0,
          hasParsedQty: group.shiftQtyMap.get(shift)?.hasParsedQty ?? false,
        }));
        return {
          date: group.date,
          displayDate: group.displayDate,
          lineCount: group.lineCount,
          dayTotalQty: group.dayTotalQty,
          matchedLineCount: group.matchedLineCount,
          hasParsedQty: group.hasParsedQty,
          operatorNames: group.operatorNames,
          shifts,
          shiftTotals,
          entries: sortedEntries,
          edgeBandingBreakdown:
            specialMachineKind === 'edge-banding'
              ? summarizeEdgeBandingNotes(sortedEntries)
              : null,
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [currentMachineNotes, specialMachineKind]);

  const edgeBandingOverallBreakdown = useMemo(() => {
    if (specialMachineKind !== 'edge-banding') return null;
    return summarizeEdgeBandingNotes(currentMachineNotes);
  }, [currentMachineNotes, specialMachineKind]);

  const displayedMachineNotesByDate = useMemo(() => {
    if (specialMachineKind !== 'edge-banding' || ebMachineFilter === 'all') {
      return machineNotesByDate;
    }
    return machineNotesByDate.filter((group) =>
      group.entries.some((entry) =>
        parseNoteQuantities(entry.note).lines.some(
          (line) => parseEdgeBandingSubMachine(line.cleanLine) === ebMachineFilter
        )
      )
    );
  }, [machineNotesByDate, specialMachineKind, ebMachineFilter]);

  const machineOutputBenchmark = useMemo(() => {
    return computeDailyOutputBenchmark(
      displayedMachineNotesByDate.map((group) => {
        const filteredEbQty =
          specialMachineKind === 'edge-banding' &&
          ebMachineFilter !== 'all' &&
          group.edgeBandingBreakdown
            ? group.edgeBandingBreakdown.byMachine[ebMachineFilter]
            : null;
        return {
          isoDate: group.date,
          displayDate: group.displayDate,
          qty: filteredEbQty !== null ? filteredEbQty : group.dayTotalQty,
          hasQty: filteredEbQty !== null ? true : group.hasParsedQty,
        };
      })
    );
  }, [displayedMachineNotesByDate, specialMachineKind, ebMachineFilter]);

  const previousDayMachineSummary = useMemo(() => {
    const yesterdayGroup =
      machineNotesByDate.find((group) => group.date === yesterdayIsoDate) || null;
    if (yesterdayGroup) {
      return {
        group: yesterdayGroup,
        displayDate: yesterdayGroup.displayDate,
        isYesterday: true,
      };
    }
    const latestPriorGroup =
      machineNotesByDate.find((group) => group.date < todayIsoDate) || null;
    if (latestPriorGroup) {
      return {
        group: latestPriorGroup,
        displayDate: latestPriorGroup.displayDate,
        isYesterday: false,
      };
    }
    return {
      group: null,
      displayDate: formatDisplayDate(yesterdayIsoDate),
      isYesterday: true,
    };
  }, [machineNotesByDate, yesterdayIsoDate, todayIsoDate]);

  const liveNoteParsed = useMemo(() => parseNoteQuantities(noteText), [noteText]);

  const liveEdgeBandingBreakdown = useMemo(() => {
    if (specialMachineKind !== 'edge-banding') return null;
    return summarizeEdgeBandingLines(
      liveNoteParsed.lines.map((line) => ({ text: line.cleanLine, qty: line.parsedQty }))
    );
  }, [liveNoteParsed, specialMachineKind]);

  const sameDayOtherNotesSummary = useMemo(() => {
    if (!showNoteModal || !selectedMachineId || !noteDate) {
      return { totalQty: 0, matchedLineCount: 0, hasParsedQty: false };
    }
    const otherSameDay = currentMachineNotes.filter(
      (n) => n.date === noteDate && (!editingNote || n.id !== editingNote.id)
    );
    return sumMachineNotesQuantities(otherSameDay);
  }, [showNoteModal, selectedMachineId, noteDate, currentMachineNotes, editingNote]);

  const isInvalidExportRange =
    !exportAllDates && Boolean(exportFromDate && exportToDate && exportFromDate > exportToDate);

  const exportPreview = useMemo(() => {
    if (!exportScope || isInvalidExportRange) {
      return null;
    }
    return buildProductionExportReport({
      scope: exportScope,
      filter: {
        allDates: exportAllDates,
        fromDate: exportFromDate,
        toDate: exportToDate,
      },
      machines,
      machineNotes,
      workers,
      assemblyLogs,
    });
  }, [
    exportScope,
    isInvalidExportRange,
    exportAllDates,
    exportFromDate,
    exportToDate,
    machines,
    machineNotes,
    workers,
    assemblyLogs,
  ]);

  const openExportModal = (
    scope: ProductionExportScope,
    preferredFormat: 'csv' | 'pdf' = 'csv'
  ) => {
    setExportScope(scope);
    setExportPreferredFormat(preferredFormat);
    setExportAllDates(true);
    setExportFromDate(formatMonthStartDate());
    setExportToDate(formatTodayDate());
    setExportIncludePeriodSummary(true);
    setExportIncludeOutputDaySummary(false);
    setExportIncludeProject(true);
  };

  const handleConfirmExportCsv = () => {
    if (
      !exportScope ||
      isInvalidExportRange ||
      !exportPreview ||
      exportPreview.totalItemCount === 0 ||
      isGeneratingPdf
    ) {
      return;
    }
    const filename = downloadProductionCsv(
      exportPreview,
      exportScope.filenameSlug,
      {
        allDates: exportAllDates,
        fromDate: exportFromDate,
        toDate: exportToDate,
      },
      { includePeriodSummary: exportIncludePeriodSummary }
    );
    setExportScope(null);
    onSuccess(
      `Exported ${exportPreview.totalItemCount} item(s) across ${exportPreview.uniqueDatesCount} date(s) to ${filename}.`
    );
  };

  const handleConfirmExportPdf = async () => {
    if (
      !exportScope ||
      isInvalidExportRange ||
      !exportPreview ||
      exportPreview.totalItemCount === 0 ||
      isGeneratingPdf
    ) {
      return;
    }
    setIsGeneratingPdf(true);
    try {
      const filename = await downloadProductionPdf(
        exportPreview,
        exportScope.filenameSlug,
        {
          allDates: exportAllDates,
          fromDate: exportFromDate,
          toDate: exportToDate,
        },
        {
          includePeriodSummary: exportIncludePeriodSummary,
          includeOutputDaySummary: exportIncludeOutputDaySummary,
          includeProject: exportIncludeProject && Boolean(exportPreview?.hasAnyProject),
        }
      );
      setExportScope(null);
      onSuccess(
        `Downloaded A4 PDF report (${exportPreview.totalItemCount} item(s) across ${exportPreview.uniqueDatesCount} date(s)) as ${filename}.`
      );
    } catch {
      onNotice(
        'PDF Export Failed',
        'Could not generate the printable A4 PDF on this device. Please try again or use Export Excel (.csv).'
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const renderExportButtons = (scope: ProductionExportScope) => (
    <>
      <button
        type="button"
        onClick={() => openExportModal(scope, 'csv')}
        className="min-h-[40px] sm:min-h-[44px] px-3 sm:px-3.5 rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#EA580C]/60 text-[#0F172A] text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
      >
        <Download className="w-4 h-4 text-[#EA580C] shrink-0" />
        <span>Export Excel (.csv)</span>
      </button>
      <button
        type="button"
        onClick={() => openExportModal(scope, 'pdf')}
        className="min-h-[40px] sm:min-h-[44px] px-3 sm:px-3.5 rounded-lg border border-[#2A3B4D] bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.08)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
      >
        <FileText className="w-4 h-4 text-[#F4B476] shrink-0" />
        <span>Download PDF</span>
      </button>
    </>
  );

  const toggleNoteDateGroup = (dateKey: string) => {
    setExpandedNoteDates((prev) => ({
      ...prev,
      [dateKey]: !prev[dateKey],
    }));
  };

  const selectedWorker = useMemo(
    () => workers.find((w) => w.id === selectedWorkerId) || null,
    [workers, selectedWorkerId]
  );

  const currentWorkerLogs = useMemo(
    () => assemblyLogs.filter((l) => l.workerId === selectedWorkerId),
    [assemblyLogs, selectedWorkerId]
  );

  const workerTotalOutput = useMemo(
    () => currentWorkerLogs.reduce((sum, l) => sum + l.units, 0),
    [currentWorkerLogs]
  );

  const workerCurrentMonthLogs = useMemo(
    () =>
      currentWorkerLogs.filter(
        (l) => Boolean(l.date) && l.date >= currentMonthStartIso && l.date <= todayIsoDate
      ),
    [currentWorkerLogs, currentMonthStartIso, todayIsoDate]
  );

  const workerCurrentMonthOutput = useMemo(
    () => workerCurrentMonthLogs.reduce((sum, l) => sum + l.units, 0),
    [workerCurrentMonthLogs]
  );

  const workerDisplayedOutput =
    outputScope === 'current-month' ? workerCurrentMonthOutput : workerTotalOutput;
  const workerDisplayedEntriesCount =
    outputScope === 'current-month' ? workerCurrentMonthLogs.length : currentWorkerLogs.length;

  const workerLogsByDate = useMemo(() => {
    const groups = new Map<
      string,
      {
        date: string;
        displayDate: string;
        totalUnits: number;
        dayManpower: number | null;
        dayManpowerUpdatedAtMs: number;
        shiftsSet: Set<PanelShift>;
        shiftUnitsMap: Map<PanelShift, number>;
        entries: AssemblyLog[];
      }
    >();

    currentWorkerLogs.forEach((log) => {
      const dateKey = log.date || 'Unknown Date';
      const existing = groups.get(dateKey);
      const hasManpower =
        typeof log.manpower === 'number' && Number.isFinite(log.manpower) && log.manpower > 0;
      const updatedMs = log.updatedAt instanceof Date ? log.updatedAt.getTime() : 0;

      if (existing) {
        existing.totalUnits += log.units;
        existing.entries.push(log);
        if (log.shift) {
          existing.shiftsSet.add(log.shift);
          existing.shiftUnitsMap.set(
            log.shift,
            (existing.shiftUnitsMap.get(log.shift) ?? 0) + log.units
          );
        }
        if (
          hasManpower &&
          (existing.dayManpower === null || updatedMs >= existing.dayManpowerUpdatedAtMs)
        ) {
          existing.dayManpower = log.manpower!;
          existing.dayManpowerUpdatedAtMs = updatedMs;
        }
      } else {
        const shiftsSet = new Set<PanelShift>();
        const shiftUnitsMap = new Map<PanelShift, number>();
        if (log.shift) {
          shiftsSet.add(log.shift);
          shiftUnitsMap.set(log.shift, log.units);
        }
        groups.set(dateKey, {
          date: dateKey,
          displayDate: formatDisplayDate(dateKey),
          totalUnits: log.units,
          dayManpower: hasManpower ? log.manpower! : null,
          dayManpowerUpdatedAtMs: hasManpower ? updatedMs : -1,
          shiftsSet,
          shiftUnitsMap,
          entries: [log],
        });
      }
    });

    return Array.from(groups.values())
      .map((group) => {
        const shifts = sortPanelShifts(group.shiftsSet);
        const shiftTotals = shifts.map((shift) => ({
          shift,
          units: group.shiftUnitsMap.get(shift) ?? 0,
        }));
        return {
          date: group.date,
          displayDate: group.displayDate,
          totalUnits: group.totalUnits,
          dayManpower: group.dayManpower,
          shifts,
          shiftTotals,
          entries: [...group.entries].sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
          ),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [currentWorkerLogs]);

  const workerManpowerByDate = useMemo(() => {
    const map = new Map<string, number>();
    workerLogsByDate.forEach((g) => {
      if (g.dayManpower !== null) {
        map.set(g.date, g.dayManpower);
      }
    });
    return map;
  }, [workerLogsByDate]);

  const selectedLogDateSavedManpower = workerManpowerByDate.get(logDate) ?? null;

  const toggleDateGroup = (dateKey: string) => {
    setExpandedLogDates((prev) => ({
      ...prev,
      [dateKey]: !prev[dateKey],
    }));
  };

  const isPanelProcessingMachine =
    selectedMachine?.division === 'Particle' || activeDivision === 'Particle';
  const isPanelProcessingAssembly =
    activeDivision === 'Particle' || selectedWorker?.division === 'Particle';
  const isSolidwoodAssembly =
    activeDivision === 'Solidwood' || selectedWorker?.division === 'Solidwood';
  const isPolishDivision =
    activeDivision === 'Polish' || selectedWorker?.division === 'Polish';
  const isCushionDivision =
    activeDivision === 'Cushion' || selectedWorker?.division === 'Cushion';

  const rowStockItems = useMemo(
    () => stockItems.filter((item) => getStockBucket(item) === 'row'),
    [stockItems]
  );

  const polishStockItems = useMemo(
    () => stockItems.filter((item) => getStockBucket(item) === 'polish'),
    [stockItems]
  );

  const rowStockItemsByLowerName = useMemo(() => {
    const map = new Map<string, StockItem>();
    rowStockItems.forEach((item) => {
      map.set(item.name.trim().toLowerCase(), item);
    });
    return map;
  }, [rowStockItems]);

  const polishStockItemsByLowerName = useMemo(() => {
    const map = new Map<string, StockItem>();
    polishStockItems.forEach((item) => {
      map.set(item.name.trim().toLowerCase(), item);
    });
    return map;
  }, [polishStockItems]);

  const assemblyStockSuggestions = useMemo(() => {
    const source = isPolishDivision ? [...rowStockItems, ...polishStockItems] : rowStockItems;
    const byKey = new Map<string, { name: string; productCode?: string }>();
    for (const item of source) {
      const name = item.name.trim();
      const key = name.toLowerCase();
      if (!key) continue;
      const code = (item.productCode || '').trim() || undefined;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { name, ...(code ? { productCode: code } : {}) });
      } else if (!existing.productCode && code) {
        byKey.set(key, { ...existing, productCode: code });
      }
    }
    return Array.from(byKey.values());
  }, [isPolishDivision, rowStockItems, polishStockItems]);

  const getFilteredStockSuggestions = (query: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const matches = assemblyStockSuggestions.filter((item) => {
      const nameMatch = item.name.toLowerCase().includes(q);
      const codeMatch = item.productCode ? item.productCode.toLowerCase().includes(q) : false;
      return nameMatch || codeMatch;
    });
    matches.sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      const aCode = (a.productCode || '').toLowerCase();
      const bCode = (b.productCode || '').toLowerCase();
      const aPrefix = aName.startsWith(q) || (aCode.length > 0 && aCode.startsWith(q)) ? 0 : 1;
      const bPrefix = bName.startsWith(q) || (bCode.length > 0 && bCode.startsWith(q)) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      return a.name.localeCompare(b.name);
    });
    return matches;
  };

  const cushionCustomerSuggestions = useMemo(() => {
    const cushionWorkerIds = new Set(
      workers.filter((w) => w.division === 'Cushion').map((w) => w.id)
    );
    const seen = new Set<string>();
    const names: string[] = [];
    for (const log of assemblyLogs) {
      if (!cushionWorkerIds.has(log.workerId)) continue;
      const name = (log.customerName || '').trim();
      const key = name.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      names.push(name);
    }
    return names;
  }, [workers, assemblyLogs]);

  const liveAssemblyDraftSummary = useMemo(() => {
    let validItemCount = 0;
    let totalUnits = 0;
    logRows.forEach((row) => {
      if (row.itemBreakdown.trim().length > 0) {
        validItemCount += 1;
        totalUnits += Math.max(0, parseInt(row.units, 10) || 0);
      }
    });
    return { validItemCount, totalUnits };
  }, [logRows]);

  const requireEdit = (): boolean => {
    if (!canEdit) {
      onDenied('Only Admin accounts can modify Production records.');
      return false;
    }
    return true;
  };

  const handleOpenDivision = (division: ProductionDivision) => {
    setActiveDivision(division);
    setSelectedMachineId(null);
    setSelectedWorkerId(null);
    if (division === 'Cushion' || division === 'Polish') {
      // Cushion and Polish route directly into their worker/team output logs
      setSubView('assembly');
    } else {
      setSubView('division-home');
    }
  };

  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireEdit()) return;
    if (!machName.trim()) return;
    if (!activeDivision || activeDivision === 'Cushion' || activeDivision === 'Polish') return;
    const targetDivision: MachineDivision = activeDivision;
    setSaving(true);
    try {
      await addMachine(uid, machName, machType, machDesc, targetDivision);
      setMachName('');
      setMachDesc('');
      setMachType('Machine');
      setShowAddMachine(false);
      onSuccess(`${machType} added to ${getDivisionLabel(targetDivision)}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMachine = (m: MachineItem) => {
    if (!requireEdit()) return;
    const relatedNoteIds = machineNotes.filter((n) => n.machineId === m.id).map((n) => n.id);
    onConfirm({
      title: `Delete ${m.name}?`,
      message: `This will permanently delete "${m.name}" and its ${relatedNoteIds.length} note(s).`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        setShowNoteModal(false);
        setEditingNote(null);
        if (selectedMachineId === m.id) {
          setSelectedMachineId(null);
          setSubView('machines');
        }
        await deleteMachineWithNotes(m.id, relatedNoteIds);
        onSuccess(`${m.name} deleted.`);
      },
    });
  };

  const resetQuickBuilders = () => {
    setHpSize('8 x 4');
    setHpCustomSize('');
    setHpThickness('18mm');
    setHpCustomThickness('');
    setHpSide('2 Side');
    setHpNote('');
    setHpQty('');
    setBsSize('4 x 8');
    setBsCustomSize('');
    setBsThickness('18mm');
    setBsCustomThickness('');
    setBsNote('');
    setBsQty('');
    setEbMachine('JADE-340');
    setEbDetail('');
    setEbRunningMeter('');
  };

  const appendFormattedNoteLine = (formattedLine: string) => {
    setNoteText((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || trimmed === '*') {
        return `* ${formattedLine}`;
      }
      const cleanedPrev = prev.replace(/(?:^|\n)\s*\*\s*$/, '').trimEnd();
      if (!cleanedPrev) return `* ${formattedLine}`;
      const next = `${cleanedPrev}\n* ${formattedLine}`;
      return next.length <= 2000 ? next : prev;
    });
  };

  const getQuickAddProjectSuffix = (): string => {
    const effective = lineProjectOverride.trim() || noteProject.trim();
    if (!effective) return '';
    const tag = formatProjectTag(effective);
    return tag ? ` ${tag}` : '';
  };

  const handleQuickAddHotPress = () => {
    const resolvedSize = hpSize === 'Custom' ? hpCustomSize.trim() : hpSize;
    const resolvedThickness = hpThickness === 'Custom' ? hpCustomThickness.trim() : hpThickness;
    const qtyNum = Number(hpQty);
    if (!resolvedSize || !resolvedThickness || !Number.isFinite(qtyNum) || qtyNum <= 0) return;

    const parts = [resolvedSize, resolvedThickness, hpSide];
    if (hpNote.trim()) parts.push(hpNote.trim());
    const projectSuffix = getQuickAddProjectSuffix();
    appendFormattedNoteLine(`${parts.join(' | ')}${projectSuffix} = ${formatParsedQty(qtyNum)}`);
    setHpQty('');
    setHpNote('');
    setLineProjectOverride('');
  };

  const handleQuickAddBeamSaw = () => {
    const resolvedSize = bsSize === 'Custom' ? bsCustomSize.trim() : bsSize;
    const resolvedThickness = bsThickness === 'Custom' ? bsCustomThickness.trim() : bsThickness;
    const qtyNum = Number(bsQty);
    if (!resolvedSize || !resolvedThickness || !Number.isFinite(qtyNum) || qtyNum <= 0) return;

    const parts = [resolvedSize, resolvedThickness];
    if (bsNote.trim()) parts.push(bsNote.trim());
    parts.push('Sheets Cut');
    const projectSuffix = getQuickAddProjectSuffix();
    appendFormattedNoteLine(`${parts.join(' | ')}${projectSuffix} = ${formatParsedQty(qtyNum)}`);
    setBsQty('');
    setBsNote('');
    setLineProjectOverride('');
  };

  const handleQuickAddEdgeBanding = () => {
    const qtyNum = Number(ebRunningMeter);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) return;
    const detail = ebDetail.trim();
    const label = detail ? `${ebMachine} | ${detail}` : ebMachine;
    const projectSuffix = getQuickAddProjectSuffix();
    appendFormattedNoteLine(`${label}${projectSuffix} = ${formatParsedQty(qtyNum)}`);
    setEbDetail('');
    setEbRunningMeter('');
    setLineProjectOverride('');
  };

  const openAddNote = () => {
    if (!requireEdit()) return;
    setEditingNote(null);
    setNoteDate(formatTodayDate());
    setNoteOperatorName(specialMachineKind ? lastUsedOperatorName : '');
    setNoteShift(isPanelProcessingMachine ? 'Regular' : '');
    setNoteProject('');
    setLineProjectOverride('');
    setNoteText('* ');
    resetQuickBuilders();
    setShowNoteModal(true);
  };

  const openEditNote = (n: MachineNote) => {
    if (!requireEdit()) return;
    setEditingNote(n);
    setNoteDate(n.date);
    setNoteOperatorName(n.operatorName || '');
    setNoteShift(n.shift || '');
    setNoteProject(n.project || '');
    setLineProjectOverride('');
    setNoteText(n.note);
    resetQuickBuilders();
    setShowNoteModal(true);
  };

  const handleNoteKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;

    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const lineStart = noteText.lastIndexOf('\n', start - 1) + 1;
    const nextNewline = noteText.indexOf('\n', end);
    const lineEnd = nextNewline === -1 ? noteText.length : nextNewline;
    const beforeCursorInLine = noteText.slice(lineStart, start);
    const afterCursorInLine = noteText.slice(end, lineEnd);

    // If pressing Enter on an empty "* " bullet line, remove the trailing "* " cleanly
    if (/^\s*\*\s*$/.test(beforeCursorInLine) && afterCursorInLine.trim() === '') {
      e.preventDefault();
      const updated = noteText.slice(0, lineStart) + noteText.slice(lineEnd);
      setNoteText(updated);
      window.requestAnimationFrame(() => {
        textarea.selectionStart = lineStart;
        textarea.selectionEnd = lineStart;
      });
      return;
    }

    // If on a line starting with "* " (with content) or any non-empty item line, auto-insert "* " on the new line
    const trimmedBefore = beforeCursorInLine.trim();
    if (trimmedBefore.length > 0 && noteText.length + 3 <= 2000) {
      e.preventDefault();
      const insertion = '\n* ';
      const updated = noteText.slice(0, start) + insertion + noteText.slice(end);
      const nextCursor = start + insertion.length;
      setNoteText(updated);
      window.requestAnimationFrame(() => {
        textarea.selectionStart = nextCursor;
        textarea.selectionEnd = nextCursor;
      });
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const cleanedNote = noteText.replace(/(?:^|\n)\s*\*\s*$/g, '').trim();
    if (!requireEdit() || !selectedMachineId || !cleanedNote) return;

    const targetEditing = editingNote;
    const targetMachineId = selectedMachineId;
    const targetDate = noteDate;
    const targetOperator = specialMachineKind ? noteOperatorName.trim() : (editingNote?.operatorName || '').trim();
    const targetShift: PanelShift | '' | undefined = isPanelProcessingMachine
      ? noteShift
      : undefined;

    let targetProject: string | undefined;
    if (isPanelProcessingMachine) {
      const nonEmptyLines = cleanedNote
        .split(/\r?\n/)
        .map((line) => line.replace(/^\s*\*\s*/, '').trim())
        .filter(Boolean);
      const explicitTags: string[] = [];
      let hasUntaggedLine = false;
      for (const line of nonEmptyLines) {
        const tag = extractProjectTagFromLine(line).project;
        if (!tag) {
          hasUntaggedLine = true;
        } else if (!explicitTags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
          explicitTags.push(tag);
        }
      }
      if (!hasUntaggedLine && explicitTags.length === 1) {
        targetProject = explicitTags[0];
      } else if (!hasUntaggedLine && explicitTags.length > 1) {
        targetProject = '';
      } else {
        targetProject = sanitizeProjectTagValue(noteProject);
      }
    }

    // Close modal immediately and reset inputs
    setShowNoteModal(false);
    setEditingNote(null);
    setNoteOperatorName('');
    setNoteShift('');
    setNoteProject('');
    setLineProjectOverride('');
    setNoteText('');

    setSaving(true);
    try {
      if (targetEditing) {
        await updateMachineNote(
          targetEditing.id,
          targetDate,
          cleanedNote,
          specialMachineKind ? targetOperator : undefined,
          targetShift,
          targetProject
        );
        onSuccess('Note updated.');
      } else {
        await addMachineNote(
          uid,
          targetMachineId,
          targetDate,
          cleanedNote,
          targetOperator,
          targetShift,
          targetProject
        );
        onSuccess('Note added.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = (n: MachineNote) => {
    if (!requireEdit()) return;
    onConfirm({
      title: 'Delete Note?',
      message: `Remove note from ${n.date}?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteMachineNote(n.id);
        onSuccess('Note deleted.');
      },
    });
  };

  const handleSaveWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireEdit() || !workerName.trim() || !activeDivision) return;
    setSaving(true);
    try {
      await addWorker(uid, workerName, workerRoleNote, activeDivision);
      setWorkerName('');
      setWorkerRoleNote('');
      setShowAddWorker(false);
      onSuccess(
        activeDivision === 'Polish'
          ? 'Polish worker added.'
          : `${getDivisionLabel(activeDivision)} assembly worker added.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWorker = (w: WorkerItem) => {
    if (!requireEdit()) return;
    const relatedLogIds = assemblyLogs.filter((l) => l.workerId === w.id).map((l) => l.id);
    onConfirm({
      title: `Delete ${w.name}?`,
      message: `This will remove "${w.name}" and ${relatedLogIds.length} output log(s).`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        setShowLogModal(false);
        if (selectedWorkerId === w.id) {
          setSelectedWorkerId(null);
          setSubView('assembly');
        }
        await deleteWorkerWithLogs(w.id, relatedLogIds);
        onSuccess(`${w.name} deleted.`);
      },
    });
  };

  const setAssemblyRowInputRef = (
    rowId: string,
    field: 'item' | 'size' | 'polish' | 'customer' | 'qty',
    el: HTMLInputElement | null
  ) => {
    if (!assemblyRowInputRefs.current[rowId]) {
      assemblyRowInputRefs.current[rowId] = {
        item: null,
        size: null,
        polish: null,
        customer: null,
        qty: null,
      };
    }
    assemblyRowInputRefs.current[rowId][field] = el;
  };

  const focusAssemblyRowField = (
    rowId: string,
    field: 'item' | 'size' | 'polish' | 'customer' | 'qty'
  ) => {
    const target = assemblyRowInputRefs.current[rowId]?.[field];
    if (!target) return;
    target.focus();
    target.scrollIntoView({ block: 'nearest' });
    if (field === 'qty') {
      target.select();
    }
  };

  useEffect(() => {
    const rowId = pendingFocusRowIdRef.current;
    if (!rowId) return;
    const target = assemblyRowInputRefs.current[rowId]?.item;
    if (target) {
      pendingFocusRowIdRef.current = null;
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [logRows]);

  const handleUpdateLogRow = (
    rowId: string,
    patch: Partial<{
      itemBreakdown: string;
      size: string;
      polish: string;
      customerName: string;
      units: string;
      addToStock: boolean;
      deductFromStock: boolean;
      rowStockSize: string;
      addToPolishStock: boolean;
      polishStockSize: string;
    }>
  ) => {
    setLogSizeError('');
    setLogRows((prev) => prev.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  };

  const handleAddLogRow = () => {
    const lastCustomer = isCushionDivision
      ? (logRows[logRows.length - 1]?.customerName || '').trim()
      : '';
    const nextRow = createEmptyAssemblyRow(lastCustomer);
    pendingFocusRowIdRef.current = nextRow.id;
    setLogRows((prev) => [...prev, nextRow]);
  };

  const handleRemoveLogRow = (rowId: string) => {
    delete assemblyRowInputRefs.current[rowId];
    setLogRows((prev) => (prev.length > 1 ? prev.filter((row) => row.id !== rowId) : prev));
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!requireEdit() || !selectedWorkerId) return;

    const preparedItems = logRows
      .map((row) => {
        const itemBreakdown = row.itemBreakdown.trim();
        const size = row.size.trim();
        const polish = isPolishDivision ? row.polish.trim() : '';
        const customerName = isCushionDivision ? row.customerName.trim() : '';
        const units = Math.max(0, parseInt(row.units, 10) || 0);
        const matchedStockItem =
          (isSolidwoodAssembly || isPolishDivision) && itemBreakdown
            ? rowStockItemsByLowerName.get(itemBreakdown.toLowerCase()) || null
            : null;
        const matchedPolishStockItem =
          isPolishDivision && itemBreakdown
            ? polishStockItemsByLowerName.get(itemBreakdown.toLowerCase()) || null
            : null;
        const resolvedRowStockSize = matchedStockItem
          ? resolveSelectedStockSize(matchedStockItem, row.rowStockSize, size)
          : '';
        const resolvedPolishStockSize = matchedPolishStockItem
          ? resolveSelectedStockSize(matchedPolishStockItem, row.polishStockSize, size)
          : '';
        return {
          itemBreakdown,
          ...(size ? { size } : {}),
          ...(polish ? { polish } : {}),
          ...(customerName ? { customerName } : {}),
          units,
          matchedStockItem,
          addToStock: isSolidwoodAssembly ? row.addToStock : false,
          deductFromStock: isPolishDivision ? row.deductFromStock : false,
          ...(resolvedRowStockSize ? { rowStockSize: resolvedRowStockSize } : {}),
          matchedPolishStockItem,
          addToPolishStock: isPolishDivision ? row.addToPolishStock : false,
          ...(resolvedPolishStockSize ? { polishStockSize: resolvedPolishStockSize } : {}),
        };
      })
      .filter((row) => row.itemBreakdown.length > 0);

    if (preparedItems.length === 0) return;

    // Validate size selection for any matched stock item that defines size variants
    for (const item of preparedItems) {
      if (item.units <= 0) continue;
      if (
        isSolidwoodAssembly &&
        item.addToStock &&
        item.matchedStockItem &&
        hasNamedStockSizes(item.matchedStockItem) &&
        !item.rowStockSize
      ) {
        setLogSizeError(
          `Please select a size for "${item.matchedStockItem.name}" before adding to Row Stock.`
        );
        return;
      }
      if (
        isPolishDivision &&
        item.deductFromStock &&
        item.matchedStockItem &&
        hasNamedStockSizes(item.matchedStockItem) &&
        item.matchedStockItem.quantity > 0
      ) {
        if (!item.rowStockSize) {
          setLogSizeError(
            `Please select a size for "${item.matchedStockItem.name}" before deducting from Row Stock.`
          );
          return;
        }
        const availInSz = getStockSizeQuantity(item.matchedStockItem, item.rowStockSize);
        if (availInSz <= 0) {
          setLogSizeError(
            `No Row Stock available in "${item.rowStockSize}" for "${item.matchedStockItem.name}". Pick another size or uncheck Deduct from Row Stock.`
          );
          return;
        }
      }
      if (
        isPolishDivision &&
        item.addToPolishStock &&
        item.matchedPolishStockItem &&
        hasNamedStockSizes(item.matchedPolishStockItem) &&
        !item.polishStockSize
      ) {
        setLogSizeError(
          `Please select a size for "${item.matchedPolishStockItem.name}" before adding to Polish Stock.`
        );
        return;
      }
    }

    const rawManpower = logManpower.trim() ? Number(logManpower) : undefined;
    const parsedManpower =
      typeof rawManpower === 'number' && Number.isFinite(rawManpower) && rawManpower > 0
        ? Math.min(1000, Math.round(rawManpower * 100) / 100)
        : undefined;
    const submitDate = logDate;
    const submitWorkerId = selectedWorkerId;
    const workerDivision = selectedWorker?.division || activeDivision;
    const workerLabel = selectedWorker?.name || '';
    const submitShift: PanelShift | '' | undefined =
      workerDivision === 'Particle' ? logShift : undefined;
    const syncSameDateLogIds =
      parsedManpower !== undefined
        ? currentWorkerLogs
            .filter((l) => l.date === submitDate && l.manpower !== parsedManpower)
            .map((l) => l.id)
        : [];

    // Close modal immediately and reset inputs
    setShowLogModal(false);
    setActiveSuggestionRowId(null);
    setHighlightedSuggestionIdx(-1);
    setLogSizeError('');
    setLogDate(formatTodayDate());
    setLogManpower('');
    setLogShift('');
    setLogRows([createEmptyAssemblyRow()]);

    setSaving(true);
    try {
      const result = await addAssemblyLogsBatch({
        uid,
        workerId: submitWorkerId,
        workerName: workerLabel,
        date: submitDate,
        items: preparedItems,
        actorEmail: session.email,
        manpower: parsedManpower,
        shift: submitShift,
        syncSameDateLogIds,
      });

      if (workerDivision === 'Solidwood') {
        const unmatchedItems = preparedItems.filter((item) => !item.matchedStockItem);
        const skippedStockItems = preparedItems.filter(
          (item) => item.matchedStockItem && !item.addToStock
        );

        if (result.stockUpdates.length === 1 && preparedItems.length === 1) {
          const su = result.stockUpdates[0];
          const szInfo =
            su.size && su.sizePreviousQty !== undefined && su.sizeNewQty !== undefined
              ? ` [${su.size}: ${su.sizePreviousQty} → ${su.sizeNewQty}]`
              : su.size
                ? ` [${su.size}]`
                : '';
          onSuccess(
            `Assembly logged & Row Stock updated: +${su.addedQty} added to "${su.stockItemName}"${szInfo} (${su.previousQty} → ${su.newQty} units).`
          );
          return;
        }

        if (result.stockUpdates.length > 0) {
          const stockSummary = result.stockUpdates
            .map((su) => `+${su.addedQty} ${su.stockItemName}${su.size ? ` (${su.size})` : ''}`)
            .join(', ');
          onSuccess(
            `Logged ${result.savedCount} item${result.savedCount === 1 ? '' : 's'} (${result.totalUnits} units) · Row Stock updated (${stockSummary}).`
          );
          return;
        }

        if (skippedStockItems.length > 0 && unmatchedItems.length === 0) {
          onSuccess(
            `Logged ${result.savedCount} item${result.savedCount === 1 ? '' : 's'} (${result.totalUnits} units) · Skipped Row Stock (Direct to Polish).`
          );
          return;
        }

        if (unmatchedItems.length === preparedItems.length && preparedItems.length === 1) {
          const single = preparedItems[0];
          onNotice(
            'Assembly Saved · No Row Stock Match',
            `Logged "${single.itemBreakdown}" (${single.units} units). No matching item named "${single.itemBreakdown}" was found in Row Stock — stock quantities were not modified.`
          );
          return;
        }

        if (unmatchedItems.length > 0) {
          onNotice(
            'Assembly Saved · No Row Stock Match',
            `Logged ${result.savedCount} item${result.savedCount === 1 ? '' : 's'} (${result.totalUnits} units). ${unmatchedItems.length} item${unmatchedItems.length === 1 ? '' : 's'} did not match Row Stock — stock quantities were not modified.`
          );
          return;
        }

        onSuccess(
          `Logged ${result.savedCount} item${result.savedCount === 1 ? '' : 's'} (${result.totalUnits} units).`
        );
        return;
      }

      if (workerDivision === 'Polish' && result.stockUpdates.length > 0) {
        const rowDeducts = result.stockUpdates.filter(
          (su) => su.stockBucket === 'row' && su.deductedQty > 0
        );
        const polishAdds = result.stockUpdates.filter(
          (su) => su.stockBucket === 'polish' && su.addedQty > 0
        );
        const parts: string[] = [];
        if (rowDeducts.length > 0) {
          parts.push(
            `Row Stock: ${rowDeducts
              .map(
                (su) => `-${su.deductedQty} ${su.stockItemName}${su.size ? ` (${su.size})` : ''}`
              )
              .join(', ')}`
          );
        }
        if (polishAdds.length > 0) {
          parts.push(
            `Polish Stock: ${polishAdds
              .map(
                (su) =>
                  `+${su.addedQty} ${su.stockItemName}${su.size ? ` (${su.size})` : ''}${su.createdNew ? ' (new)' : ''}`
              )
              .join(', ')}`
          );
        }
        if (parts.length > 0) {
          onSuccess(
            `Logged ${result.savedCount} polish item${result.savedCount === 1 ? '' : 's'} (${result.totalUnits} units) · ${parts.join(' · ')}.`
          );
          return;
        }
      }

      onSuccess(
        result.savedCount === 1
          ? workerDivision === 'Polish'
            ? 'Polish output logged.'
            : 'Assembly output logged.'
          : `Logged ${result.savedCount} items (${result.totalUnits} units) for ${formatDisplayDate(submitDate)}.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleStartEditDateManpower = (dateKey: string, currentValue: number | null) => {
    if (!requireEdit()) return;
    setEditingManpowerDate(dateKey);
    setEditingManpowerValue(currentValue !== null ? formatParsedQty(currentValue) : '');
  };

  const handleSaveDateManpower = async (
    dateKey: string,
    displayDate: string,
    entries: AssemblyLog[]
  ) => {
    if (saving || !requireEdit() || entries.length === 0) return;
    const trimmed = editingManpowerValue.trim();
    let parsedManpower: number | undefined;
    if (trimmed) {
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num <= 0 || num > 1000) {
        onNotice('Invalid Manpower', 'Enter a valid headcount between 1 and 1000, or leave blank to clear.');
        return;
      }
      parsedManpower = Math.min(1000, Math.round(num * 100) / 100);
    }

    setSaving(true);
    try {
      await updateAssemblyDateManpower(
        entries.map((entry) => entry.id),
        parsedManpower
      );
      setEditingManpowerDate(null);
      setEditingManpowerValue('');
      onSuccess(
        parsedManpower !== undefined
          ? `Saved Manpower (${formatParsedQty(parsedManpower)}) for ${displayDate}.`
          : `Cleared Manpower for ${displayDate}.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLog = (log: AssemblyLog) => {
    if (!requireEdit()) return;
    const isSolidwood = selectedWorker?.division === 'Solidwood' || activeDivision === 'Solidwood';
    onConfirm({
      title: 'Delete Output Log?',
      message: isSolidwood
        ? `Remove entry (${log.units} units on ${log.date})? Stock Inventory quantities will not be reduced.`
        : `Remove entry (${log.units} units on ${log.date})?`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteAssemblyLog(log.id);
        onSuccess('Log deleted.');
      },
    });
  };

  const handleStepBack = () => {
    setEditingManpowerDate(null);
    if (subView === 'machine-notes') {
      setSelectedMachineId(null);
      setSubView('machines');
    } else if (subView === 'worker-logs') {
      setSelectedWorkerId(null);
      setSubView('assembly');
    } else if (subView === 'machines') {
      setSubView('division-home');
    } else if (subView === 'assembly') {
      if (activeDivision === 'Cushion' || activeDivision === 'Polish') {
        setActiveDivision(null);
        setSubView('divisions');
      } else {
        setSubView('division-home');
      }
    } else if (subView === 'division-home') {
      setActiveDivision(null);
      setSubView('divisions');
    } else {
      onBack();
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Standardized Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleStepBack}
            aria-label="Go back"
            className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#EA580C]/60 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center text-[#0F172A] cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] truncate">
              {subView === 'divisions' && 'Production'}
              {subView === 'division-home' && `${activeDivisionLabel} Production`}
              {subView === 'machines' && `${activeDivisionLabel} · Machine / Operator`}
              {subView === 'machine-notes' && (selectedMachine?.name || 'Notes')}
              {subView === 'assembly' &&
                (activeDivision === 'Polish'
                  ? 'Polish · Work Logs'
                  : `${activeDivisionLabel} · Assembly`)}
              {subView === 'worker-logs' && (selectedWorker?.name || 'Worker Output')}
            </h1>
            <p className="text-xs text-[#475569] truncate mt-0.5">
              {subView === 'divisions' && 'Select a production division'}
              {subView === 'division-home' &&
                `Manage machines, operators, and assembly for ${activeDivisionLabel}`}
              {subView === 'machines' &&
                `${divisionMachines.length} registered machines & operators in ${activeDivisionLabel}`}
              {subView === 'machine-notes' &&
                `${activeDivisionLabel} · ${selectedMachine?.type || ''} · Date-wise production notes`}
              {subView === 'assembly' &&
                (activeDivision === 'Polish'
                  ? `${divisionWorkers.length} polish worker${divisionWorkers.length === 1 ? '' : 's'} / team${divisionWorkers.length === 1 ? '' : 's'}`
                  : `${divisionWorkers.length} assembly worker${divisionWorkers.length === 1 ? '' : 's'} in ${activeDivisionLabel}`)}
              {subView === 'worker-logs' &&
                `${activeDivisionLabel} · Date-wise output & item breakdown`}
            </p>
          </div>
        </div>

        {/* Contextual Actions (Custom Date-Range Export Excel .csv + Download PDF + Primary Add/Log) */}
        <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2 shrink-0">
          {subView === 'divisions' &&
            renderExportButtons({
              title: 'All Production Units (Machines, Assembly & Polish)',
              filenameSlug: 'All-Production-Logs',
              mode: 'all-production',
            })}

          {subView === 'division-home' &&
            activeDivision &&
            renderExportButtons({
              title: `${activeDivisionLabel} Unit · All Machines & Assembly`,
              filenameSlug: `${activeDivisionLabel}-Production`,
              mode: 'division-all',
              division: activeDivision,
            })}

          {subView === 'machines' &&
            activeDivision &&
            activeDivision !== 'Cushion' &&
            activeDivision !== 'Polish' && (
            <>
              {renderExportButtons({
                title: `${activeDivisionLabel} · All Machines & Operators`,
                filenameSlug: `${activeDivisionLabel}-Machines`,
                mode: 'division-machines',
                division: activeDivision,
              })}
              <button
                type="button"
                onClick={() => {
                  if (!requireEdit()) return;
                  setShowAddMachine(true);
                }}
                className="min-h-[40px] sm:min-h-[44px] px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </>
          )}

          {subView === 'machine-notes' && selectedMachine && (
            <>
              {renderExportButtons({
                title: `${selectedMachine.name} · ${getDivisionLabel(selectedMachine.division)} (${selectedMachine.type})`,
                filenameSlug: `${getDivisionLabel(selectedMachine.division)}-${selectedMachine.name}`,
                mode: 'single-machine',
                division: selectedMachine.division,
                machineId: selectedMachine.id,
              })}
              <button
                type="button"
                onClick={openAddNote}
                className="min-h-[40px] sm:min-h-[44px] px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </>
          )}

          {subView === 'assembly' && activeDivision && (
            <>
              {renderExportButtons({
                title:
                  activeDivision === 'Polish'
                    ? 'Polish · All Workers'
                    : `${activeDivisionLabel} · All Assembly Workers`,
                filenameSlug:
                  activeDivision === 'Polish'
                    ? 'Polish-Logs'
                    : `${activeDivisionLabel}-Assembly`,
                mode: 'division-assembly',
                division: activeDivision,
              })}
              <button
                type="button"
                onClick={() => {
                  if (!requireEdit()) return;
                  setShowAddWorker(true);
                }}
                className="min-h-[40px] sm:min-h-[44px] px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </>
          )}

          {subView === 'worker-logs' && selectedWorker && (
            <>
              {renderExportButtons({
                title:
                  selectedWorker.division === 'Polish'
                    ? `${selectedWorker.name} · Polish`
                    : `${selectedWorker.name} · ${getDivisionLabel(selectedWorker.division)} (Assembly)`,
                filenameSlug: `${getDivisionLabel(selectedWorker.division)}-${selectedWorker.name}`,
                mode: 'single-worker',
                division: selectedWorker.division,
                workerId: selectedWorker.id,
              })}
              <button
                type="button"
                onClick={() => {
                  if (!requireEdit()) return;
                  const today = formatTodayDate();
                  const existingManpower = workerManpowerByDate.get(today);
                  setLogDate(today);
                  setLogManpower(
                    existingManpower !== undefined ? formatParsedQty(existingManpower) : ''
                  );
                  setLogShift(isPanelProcessingAssembly ? 'Regular' : '');
                  setLogSizeError('');
                  setLogRows([createEmptyAssemblyRow()]);
                  setShowLogModal(true);
                }}
                className="min-h-[40px] sm:min-h-[44px] px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Log
              </button>
            </>
          )}
        </div>
      </div>

      {/* LEVEL 1: PRODUCTION MAIN SCREEN — 4 DIVISION CARDS */}
      {subView === 'divisions' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {/* 1. Panel Processing */}
          <button
            type="button"
            onClick={() => handleOpenDivision('Particle')}
            className="group text-left bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 hover:bg-white/95 hover:border-[#EA580C]/55 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.16)] transition-all cursor-pointer flex flex-col justify-between gap-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-lg bg-orange-50/90 border border-orange-200/90 text-[#EA580C] flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-orange-50/90 border border-orange-200/90 text-[10px] font-bold uppercase tracking-wider text-[#C2410C]">
                  Board
                </span>
                <span className="w-8 h-8 rounded-lg bg-slate-100/85 border border-slate-200 group-hover:bg-[#131C26] group-hover:border-[#131C26] text-[#475569] group-hover:text-[#F4B476] flex items-center justify-center transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
                Panel Processing
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 leading-relaxed">
                Machine / Operator &amp; Assembly floor logs for Panel Processing production
              </p>
            </div>

            <div className="pt-3.5 border-t border-slate-200/80 grid grid-cols-2 gap-3">
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#C2410C] leading-none">
                  {divisionStats.Particle.machinesCount}
                </p>
                <p className="text-[11px] font-semibold text-[#64748B] mt-1">
                  {divisionStats.Particle.machinesCount === 1
                    ? 'Machine / Operator'
                    : 'Machines / Operators'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold font-mono tabular-nums text-[#15803D] leading-none">
                  {divisionStats.Particle.workersCount}
                </p>
                <p className="text-[11px] font-semibold text-[#64748B] mt-1">
                  {divisionStats.Particle.workersCount === 1
                    ? 'Assembly Worker'
                    : 'Assembly Workers'}
                </p>
              </div>
            </div>
          </button>

          {/* 2. Solidwood */}
          <button
            type="button"
            onClick={() => handleOpenDivision('Solidwood')}
            className="group text-left bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 hover:bg-white/95 hover:border-slate-400/75 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.16)] transition-all cursor-pointer flex flex-col justify-between gap-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-lg bg-slate-100/90 border border-slate-200 text-[#1E293B] flex items-center justify-center shrink-0">
                <Hammer className="w-5 h-5" />
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-slate-100/90 border border-slate-200 text-[10px] font-bold uppercase tracking-wider text-[#334155]">
                  Joinery
                </span>
                <span className="w-8 h-8 rounded-lg bg-slate-100/85 border border-slate-200 group-hover:bg-[#131C26] group-hover:border-[#131C26] text-[#475569] group-hover:text-[#F4B476] flex items-center justify-center transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#0F172A] group-hover:text-[#1E293B] transition-colors">
                Solidwood
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 leading-relaxed">
                Machine / Operator &amp; Assembly floor logs for Solidwood joinery
              </p>
            </div>

            <div className="pt-3.5 border-t border-slate-200/80 grid grid-cols-2 gap-3">
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#C2410C] leading-none">
                  {divisionStats.Solidwood.machinesCount}
                </p>
                <p className="text-[11px] font-semibold text-[#64748B] mt-1">
                  {divisionStats.Solidwood.machinesCount === 1
                    ? 'Machine / Operator'
                    : 'Machines / Operators'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold font-mono tabular-nums text-[#15803D] leading-none">
                  {divisionStats.Solidwood.workersCount}
                </p>
                <p className="text-[11px] font-semibold text-[#64748B] mt-1">
                  {divisionStats.Solidwood.workersCount === 1
                    ? 'Assembly Worker'
                    : 'Assembly Workers'}
                </p>
              </div>
            </div>
          </button>

          {/* 3. Cushion (Assembly Only) */}
          <button
            type="button"
            onClick={() => handleOpenDivision('Cushion')}
            className="group text-left bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 hover:bg-white/95 hover:border-[#15803D]/55 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.16)] transition-all cursor-pointer flex flex-col justify-between gap-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-lg bg-[#F0FDF4]/90 border border-[#BBF7D0] text-[#15803D] flex items-center justify-center shrink-0">
                <Sofa className="w-5 h-5" />
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-[#F0FDF4]/90 border border-[#BBF7D0] text-[10px] font-bold uppercase tracking-wider text-[#15803D]">
                  Assembly
                </span>
                <span className="w-8 h-8 rounded-lg bg-slate-100/85 border border-slate-200 group-hover:bg-[#131C26] group-hover:border-[#131C26] text-[#475569] group-hover:text-[#F4B476] flex items-center justify-center transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#0F172A] group-hover:text-[#15803D] transition-colors">
                Cushion
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 leading-relaxed">
                Assembly worker tracking, daily unit output &amp; upholstery logs
              </p>
            </div>

            <div className="pt-3.5 border-t border-slate-200/80 flex items-end justify-between gap-2">
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#15803D] leading-none">
                  {divisionStats.Cushion.workersCount}
                </p>
                <p className="text-[11px] font-semibold text-[#64748B] mt-1">
                  {divisionStats.Cushion.workersCount === 1
                    ? 'Assembly Worker'
                    : 'Assembly Workers'}
                </p>
              </div>
              <p className="text-[11px] font-semibold text-[#64748B] text-right">
                Assembly Only
              </p>
            </div>
          </button>

          {/* 4. Polish (Work & Finish Logs) */}
          <button
            type="button"
            onClick={() => handleOpenDivision('Polish')}
            className="group text-left bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 hover:bg-white/95 hover:border-amber-500/60 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.16)] transition-all cursor-pointer flex flex-col justify-between gap-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-lg bg-amber-50/90 border border-amber-200/90 text-[#B45309] flex items-center justify-center shrink-0">
                <Paintbrush className="w-5 h-5" />
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-amber-50/90 border border-amber-200/90 text-[10px] font-bold uppercase tracking-wider text-[#92400E]">
                  Finishing
                </span>
                <span className="w-8 h-8 rounded-lg bg-slate-100/85 border border-slate-200 group-hover:bg-[#131C26] group-hover:border-[#131C26] text-[#475569] group-hover:text-[#F4B476] flex items-center justify-center transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-lg font-bold tracking-tight text-[#0F172A] group-hover:text-[#92400E] transition-colors">
                Polish
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 leading-relaxed">
                Polish worker tracking, finish notes &amp; date-wise unit output logs
              </p>
            </div>

            <div className="pt-3.5 border-t border-slate-200/80 flex items-end justify-between gap-2">
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#B45309] leading-none">
                  {divisionStats.Polish.workersCount}
                </p>
                <p className="text-[11px] font-semibold text-[#64748B] mt-1">
                  {divisionStats.Polish.workersCount === 1
                    ? 'Polish Worker'
                    : 'Polish Workers'}
                </p>
              </div>
              <p className="text-[11px] font-semibold text-[#64748B] text-right">
                Polish Work
              </p>
            </div>
          </button>
        </div>
      )}

      {/* LEVEL 2 (Particle & Solidwood): Two Sub-Module Cards */}
      {subView === 'division-home' &&
        activeDivision &&
        activeDivision !== 'Cushion' &&
        activeDivision !== 'Polish' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          <button
            type="button"
            onClick={() => setSubView('machines')}
            className="group text-left bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 hover:bg-white/95 hover:border-[#EA580C]/55 rounded-xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.16)] transition-all cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-lg bg-orange-50/90 border border-orange-200/90 text-[#EA580C] flex items-center justify-center shrink-0">
                <Cog className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[#0F172A] group-hover:text-[#C2410C] transition-colors">
                  Machine / Operator
                </h2>
                <p className="text-xs sm:text-sm text-[#475569] mt-1 leading-relaxed">
                  Manage {activeDivisionLabel} machines, operators, and date-wise work notes
                </p>
                <p className="text-xs font-semibold text-[#C2410C] mt-3 font-mono tabular-nums">
                  {divisionMachines.length}{' '}
                  {divisionMachines.length === 1 ? 'Machine / Operator' : 'Machines / Operators'}
                </p>
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-slate-100/85 border border-slate-200 group-hover:bg-[#131C26] group-hover:border-[#131C26] text-[#475569] group-hover:text-[#F4B476] flex items-center justify-center shrink-0 transition-colors">
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubView('assembly')}
            className="group text-left bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 hover:bg-white/95 hover:border-[#15803D]/55 rounded-xl p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_28px_-14px_rgba(15,23,42,0.16)] transition-all cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-lg bg-[#F0FDF4]/90 border border-[#BBF7D0] text-[#15803D] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold tracking-tight text-[#0F172A] group-hover:text-[#15803D] transition-colors">
                  Assembly
                </h2>
                <p className="text-xs sm:text-sm text-[#475569] mt-1 leading-relaxed">
                  Track {activeDivisionLabel} assembly workers, daily unit output &amp; item breakdowns
                </p>
                <p className="text-xs font-semibold text-[#15803D] mt-3 font-mono tabular-nums">
                  {divisionWorkers.length} {divisionWorkers.length === 1 ? 'Worker' : 'Workers'}
                </p>
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-slate-100/85 border border-slate-200 group-hover:bg-[#131C26] group-hover:border-[#131C26] text-[#475569] group-hover:text-[#F4B476] flex items-center justify-center shrink-0 transition-colors">
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* MACHINE / OPERATOR LIST (Scoped to Panel Processing or Solidwood) */}
      {subView === 'machines' &&
        activeDivision &&
        activeDivision !== 'Cushion' &&
        activeDivision !== 'Polish' && (
        <div className="space-y-3.5">
          {divisionMachines.length > 0 && (
            <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#64748B] shrink-0" />
              <input
                type="text"
                value={machineSearch}
                onChange={(e) => setMachineSearch(e.target.value)}
                placeholder={`Search ${activeDivisionLabel} machines or operators...`}
                aria-label={`Search ${activeDivisionLabel} machines or operators`}
                className="flex-1 min-w-0 bg-transparent text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
              />
              {machineSearch.trim() && (
                <>
                  <span className="text-[11px] font-mono font-semibold text-[#64748B] tabular-nums shrink-0">
                    {filteredDivisionMachines.length}/{divisionMachines.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMachineSearch('')}
                    aria-label="Clear search"
                    className="w-7 h-7 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          )}

          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {divisionMachines.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">
                  No machines or operators in {activeDivisionLabel} yet
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Tap &ldquo;+ Add&rdquo; to register a {activeDivisionLabel} machine or operator.
                </p>
              </div>
            ) : filteredDivisionMachines.length === 0 ? (
              <div className="p-10 text-center space-y-2.5">
                <p className="text-sm font-semibold text-[#0F172A]">
                  No machines or operators match &ldquo;{machineSearch.trim()}&rdquo;
                </p>
                <p className="text-xs text-[#64748B]">
                  Try a different machine or operator name, or clear your search filter.
                </p>
                <button
                  type="button"
                  onClick={() => setMachineSearch('')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#334155] cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear Search
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {filteredDivisionMachines.map((m) => {
                  const mNotes = machineNotes.filter((n) => n.machineId === m.id);
                  const count = mNotes.length;
                  const specialKind = getSpecialParticleMachineKind(m);
                  const displayDesc =
                    specialKind === 'edge-banding'
                      ? 'JADE-340, KDT-665J & Machine 3 · Running meter (R.Mtr) log'
                      : m.description || 'No description';
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMachineId(m.id);
                          setSubView('machine-notes');
                        }}
                        className="flex-1 flex items-center gap-3.5 text-left min-w-0 cursor-pointer py-1"
                      >
                        <div
                          className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                            m.type === 'Machine'
                              ? 'bg-orange-50/90 border-orange-200/90 text-[#EA580C]'
                              : 'bg-slate-100/90 border-slate-200 text-[#1E293B]'
                          }`}
                        >
                          {m.type === 'Machine' ? (
                            <Wrench className="w-5 h-5" />
                          ) : (
                            <UserCheck className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#0F172A] truncate">
                              {m.name}
                            </span>
                            <span className="text-xs font-medium text-[#64748B]">· {m.type}</span>
                            {specialKind === 'edge-banding' && (
                              <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200/90 text-[10px] font-bold text-[#C2410C] uppercase tracking-wider">
                                3 Machines
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#475569] truncate mt-0.5 font-mono tabular-nums">
                            {displayDesc} · {count} note{count === 1 ? '' : 's'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteMachine(m)}
                          aria-label={`Delete ${m.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMachineId(m.id);
                            setSubView('machine-notes');
                          }}
                          aria-label={`Open ${m.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#EA580C] flex items-center justify-center cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MACHINE / OPERATOR DATE-WISE NOTES */}
      {subView === 'machine-notes' && selectedMachine && (
        <div className="space-y-4">
          {selectedMachine.description && (
            <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl px-4 py-3 text-xs text-[#475569] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <span className="font-semibold text-[#0F172A]">Description:</span>{' '}
              {specialMachineKind === 'edge-banding'
                ? 'JADE-340, KDT-665J & Machine 3 · Running meter (R.Mtr) log'
                : selectedMachine.description}
            </div>
          )}

          {/* Machine Previous Day Total Summary Card */}
          {machineNotesByDate.length > 0 && (
            <div className="bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-white border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-4 sm:p-5 shadow-[0_14px_30px_-16px_rgba(15,23,42,0.5)] space-y-3.5">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold text-[#F4B476] uppercase tracking-wide">
                      {previousDayMachineSummary.isYesterday
                        ? 'Previous Day Total'
                        : 'Latest Prior Day Total'}
                    </p>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-mono font-semibold text-slate-200 tabular-nums">
                      <Calendar className="w-3 h-3 text-[#F4B476]" />
                      {previousDayMachineSummary.displayDate}
                    </span>
                    {previousDayMachineSummary.group?.shifts.map((shift) => (
                      <span
                        key={shift}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-semibold text-slate-100"
                      >
                        <Clock className="w-3 h-3 text-[#F4B476] shrink-0" />
                        {shift}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-slate-300 mt-1.5">
                    {previousDayMachineSummary.group
                      ? previousDayMachineSummary.group.hasParsedQty
                        ? `${previousDayMachineSummary.group.matchedLineCount} parsed ${
                            previousDayMachineSummary.group.matchedLineCount === 1 ? 'line' : 'lines'
                          } · ${previousDayMachineSummary.group.lineCount} ${
                            previousDayMachineSummary.group.lineCount === 1 ? 'item' : 'items'
                          } logged on ${previousDayMachineSummary.displayDate}${
                            previousDayMachineSummary.group.operatorNames.length > 0
                              ? ` · Operator: ${previousDayMachineSummary.group.operatorNames.join(', ')}`
                              : ''
                          }`
                        : `Logged on ${previousDayMachineSummary.displayDate} · Add "= qty" on lines to auto-sum`
                      : `No entry logged for ${previousDayMachineSummary.displayDate} or earlier`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums text-white leading-none">
                    {previousDayMachineSummary.group?.hasParsedQty
                      ? formatParsedQty(previousDayMachineSummary.group.dayTotalQty)
                      : '0'}
                  </p>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 mt-1">
                    {specialMachineKind === 'edge-banding'
                      ? 'Day Total (R.Mtr)'
                      : specialMachineKind === 'beam-saw'
                        ? 'Sheets Cut'
                        : 'Day Total'}
                  </p>
                </div>
              </div>

              {specialMachineKind === 'edge-banding' &&
                previousDayMachineSummary.group?.edgeBandingBreakdown?.hasMachineBreakdown && (
                  <div className="pt-3 border-t border-white/12 grid grid-cols-3 gap-2">
                    {EDGE_BANDING_SUB_MACHINES.map((subMachine) => (
                      <div
                        key={subMachine}
                        className="rounded-lg bg-white/8 border border-white/10 px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5"
                      >
                        <span className="text-[11px] font-semibold text-slate-300">
                          {subMachine}
                        </span>
                        <span className="text-xs sm:text-sm font-mono font-bold text-[#F4B476] tabular-nums">
                          {formatParsedQty(
                            previousDayMachineSummary.group?.edgeBandingBreakdown?.byMachine[
                              subMachine
                            ] ?? 0
                          )}{' '}
                          R.Mtr
                        </span>
                      </div>
                    ))}
                  </div>
                )}
            </div>
          )}

          {/* Edge Banding: 3 Separate Machines Summary & Quick Filter */}
          {specialMachineKind === 'edge-banding' && edgeBandingOverallBreakdown && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => setEbMachineFilter('all')}
                className={`text-left rounded-xl px-3.5 py-3 border transition-all cursor-pointer ${
                  ebMachineFilter === 'all'
                    ? 'bg-[#131C26] text-white border-[#131C26] shadow-sm'
                    : 'bg-white/85 backdrop-blur-md text-[#0F172A] border-slate-200/85 hover:border-orange-300'
                }`}
              >
                <p
                  className={`text-[11px] font-bold uppercase tracking-wider ${
                    ebMachineFilter === 'all' ? 'text-[#F4B476]' : 'text-[#64748B]'
                  }`}
                >
                  All 3 Machines
                </p>
                <p className="text-lg font-bold font-mono tabular-nums mt-1 leading-none">
                  {formatParsedQty(edgeBandingOverallBreakdown.totalQty)}
                  <span className="text-[11px] font-semibold ml-1 opacity-80">R.Mtr</span>
                </p>
              </button>

              {EDGE_BANDING_SUB_MACHINES.map((subMachine) => {
                const active = ebMachineFilter === subMachine;
                const machineTotal = edgeBandingOverallBreakdown.byMachine[subMachine];
                return (
                  <button
                    key={subMachine}
                    type="button"
                    onClick={() => setEbMachineFilter(active ? 'all' : subMachine)}
                    className={`text-left rounded-xl px-3.5 py-3 border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#EA580C] text-white border-[#C2410C] shadow-sm'
                        : 'bg-white/85 backdrop-blur-md text-[#0F172A] border-slate-200/85 hover:border-orange-300'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        active ? 'text-orange-100' : 'text-[#64748B]'
                      }`}
                    >
                      {subMachine}
                    </p>
                    <p className="text-lg font-bold font-mono tabular-nums mt-1 leading-none">
                      {formatParsedQty(machineTotal)}
                      <span className="text-[11px] font-semibold ml-1 opacity-80">R.Mtr</span>
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {machineNotesByDate.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">No date-wise notes yet</p>
                <p className="text-xs text-[#64748B] mt-1">
                  {specialMachineKind === 'edge-banding'
                    ? 'Tap "+ Add" to log daily Running Meter (R.Mtr) work for JADE-340, KDT-665J, or Machine 3.'
                    : specialMachineKind === 'hot-press'
                      ? 'Tap "+ Add" to log daily Hot Press size, thickness, side, quantity, and operator name.'
                      : specialMachineKind === 'beam-saw'
                        ? 'Tap "+ Add" to log daily Beam Saw plain sheet size, mm, sheets cut, and operator name.'
                        : 'Tap "+ Add" to log daily items, quantities, or maintenance notes.'}
                </p>
              </div>
            ) : displayedMachineNotesByDate.length === 0 ? (
              <div className="p-10 text-center space-y-2.5">
                <p className="text-sm font-semibold text-[#0F172A]">
                  No Running Meter logs recorded for {ebMachineFilter} yet
                </p>
                <button
                  type="button"
                  onClick={() => setEbMachineFilter('all')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#334155] cursor-pointer transition-colors"
                >
                  Show All 3 Machines
                </button>
              </div>
            ) : (
              <div>
                {machineOutputBenchmark && (
                  <div className="px-4 sm:px-5 py-2.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#334155]">
                        <BarChart3 className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                        Avg Day Total:
                      </span>
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                        {formatParsedQty(machineOutputBenchmark.averageDayTotal)}
                        {specialMachineKind === 'edge-banding' ? ' R.Mtr' : ''}
                      </span>
                      <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                        ({machineOutputBenchmark.daysCount} logged days)
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {machineOutputBenchmark.lowDays.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200/90 text-[11px] font-bold text-[#BE123C] tabular-nums">
                          <TrendingDown className="w-3 h-3 shrink-0" />
                          {machineOutputBenchmark.lowDays.length} Less Work (&lt;50%)
                        </span>
                      )}
                      {machineOutputBenchmark.highDays.length > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/90 text-[11px] font-bold text-[#047857] tabular-nums">
                          <TrendingUp className="w-3 h-3 shrink-0" />
                          {machineOutputBenchmark.highDays.length} High Work (&ge;140%)
                        </span>
                      )}
                    </div>
                  </div>
                )}
                <div className="divide-y divide-slate-200/80">
                {displayedMachineNotesByDate.map((group) => {
                  const isExpanded = Boolean(expandedNoteDates[group.date]);
                  const entryLabel = `${group.entries.length} ${
                    group.entries.length === 1 ? 'entry' : 'entries'
                  }`;
                  const itemLabel = `${group.lineCount} ${
                    group.lineCount === 1 ? 'item' : 'items'
                  }`;
                  const unitSuffix = specialMachineKind === 'edge-banding' ? ' R.Mtr' : '';
                  const filteredEbDayTotal =
                    specialMachineKind === 'edge-banding' &&
                    ebMachineFilter !== 'all' &&
                    group.edgeBandingBreakdown
                      ? group.edgeBandingBreakdown.byMachine[ebMachineFilter]
                      : null;
                  const dayBenchmarkEval = machineOutputBenchmark?.byDate[group.date] ?? null;
                  const isLowWorkDay = dayBenchmarkEval?.level === 'low';
                  const isHighWorkDay = dayBenchmarkEval?.level === 'high';
                  return (
                    <div key={group.date}>
                      <button
                        type="button"
                        onClick={() => toggleNoteDateGroup(group.date)}
                        aria-expanded={isExpanded}
                        className={`w-full px-4 sm:px-5 py-3.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isLowWorkDay ? 'border-l-[3px] border-l-rose-500' : ''
                        } ${
                          isExpanded
                            ? 'bg-slate-50/90'
                            : isLowWorkDay
                              ? 'bg-rose-50/25 hover:bg-rose-50/45'
                              : 'bg-transparent hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-orange-50/90 border border-orange-200/90 text-[#C2410C] flex items-center justify-center shrink-0">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Calendar className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                              <span className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                                {group.displayDate}
                              </span>
                              {isLowWorkDay && dayBenchmarkEval && (
                                <span
                                  title={`${formatParsedQty(dayBenchmarkEval.qty)}${unitSuffix} vs avg ${formatParsedQty(
                                    machineOutputBenchmark?.averageDayTotal ?? 0
                                  )}${unitSuffix} (${dayBenchmarkEval.pctOfAvg}% of average)`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200/90 text-[11px] font-bold text-[#BE123C] whitespace-nowrap"
                                >
                                  <TrendingDown className="w-3 h-3 shrink-0" />
                                  Less Work
                                </span>
                              )}
                              {isHighWorkDay && dayBenchmarkEval && (
                                <span
                                  title={`${formatParsedQty(dayBenchmarkEval.qty)}${unitSuffix} vs avg ${formatParsedQty(
                                    machineOutputBenchmark?.averageDayTotal ?? 0
                                  )}${unitSuffix} (${dayBenchmarkEval.pctOfAvg}% of average)`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/90 text-[11px] font-bold text-[#047857] whitespace-nowrap"
                                >
                                  <TrendingUp className="w-3 h-3 shrink-0" />
                                  High Work
                                </span>
                              )}
                              {group.operatorNames.length > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/90 text-[11px] font-semibold text-[#334155]">
                                  <UserCheck className="w-3 h-3 text-[#EA580C] shrink-0" />
                                  {group.operatorNames.join(', ')}
                                </span>
                              )}
                              {group.shifts.map((shift) => {
                                const style = getShiftBadgeStyle(shift);
                                return (
                                  <span
                                    key={shift}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${style.badge}`}
                                  >
                                    <Clock className={`w-3 h-3 shrink-0 ${style.icon}`} />
                                    {shift}
                                  </span>
                                );
                              })}
                            </div>
                            <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
                              {entryLabel} · {itemLabel}
                              {group.shifts.length > 1 && group.hasParsedQty
                                ? ` · ${group.shiftTotals
                                    .map(
                                      (st) =>
                                        `${st.shift}: ${formatParsedQty(st.totalQty)}${unitSuffix}`
                                    )
                                    .join(' | ')}`
                                : ''}
                            </p>
                            {specialMachineKind === 'edge-banding' &&
                              group.edgeBandingBreakdown?.hasMachineBreakdown && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  {EDGE_BANDING_SUB_MACHINES.map((subMachine) => {
                                    const mQty =
                                      group.edgeBandingBreakdown?.byMachine[subMachine] ?? 0;
                                    const isHighlighted = ebMachineFilter === subMachine;
                                    return (
                                      <span
                                        key={subMachine}
                                        className={`px-2 py-0.5 rounded border text-[11px] font-mono font-semibold tabular-nums ${
                                          isHighlighted
                                            ? 'bg-orange-100 border-orange-300 text-[#9A3412]'
                                            : mQty > 0
                                              ? 'bg-white border-slate-200 text-[#334155]'
                                              : 'bg-slate-50 border-slate-200/70 text-[#94A3B8]'
                                        }`}
                                      >
                                        {subMachine}: {formatParsedQty(mQty)} R.Mtr
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 flex flex-col items-end gap-1">
                          {filteredEbDayTotal !== null ? (
                            <>
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-orange-50/90 border border-orange-200/90 text-[#C2410C] font-mono text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap">
                                {ebMachineFilter}: {formatParsedQty(filteredEbDayTotal)} R.Mtr
                              </span>
                              <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                                Combined: {formatParsedQty(group.dayTotalQty)} R.Mtr
                              </span>
                            </>
                          ) : (
                            group.hasParsedQty && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-orange-50/90 border border-orange-200/90 text-[#C2410C] font-mono text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap">
                                Day Total: {formatParsedQty(group.dayTotalQty)}
                                {unitSuffix}
                              </span>
                            )
                          )}
                          <p className="text-[11px] font-semibold text-[#475569]">
                            {isExpanded ? 'Hide entries' : 'View entries'}
                          </p>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-200/80 bg-slate-50/75 divide-y divide-slate-200/80">
                          {(specialMachineKind === 'edge-banding' && ebMachineFilter !== 'all'
                            ? group.entries.filter((entry) =>
                                parseNoteQuantities(entry.note).lines.some(
                                  (line) =>
                                    parseEdgeBandingSubMachine(line.cleanLine) === ebMachineFilter
                                )
                              )
                            : group.entries
                          ).map((n) => {
                            const entryParsed = parseNoteQuantities(n.note);
                            const entryEbBreakdown =
                              specialMachineKind === 'edge-banding'
                                ? summarizeEdgeBandingLines(
                                    entryParsed.lines.map((l) => ({
                                      text: l.cleanLine,
                                      qty: l.parsedQty,
                                    }))
                                  )
                                : null;
                            const entryProjects: string[] = [];
                            if (n.project?.trim()) {
                              entryProjects.push(n.project.trim());
                            }
                            entryParsed.lines.forEach((l) => {
                              const p = extractProjectTagFromLine(l.cleanLine).project;
                              if (
                                p &&
                                !entryProjects.some((existing) => existing.toLowerCase() === p.toLowerCase())
                              ) {
                                entryProjects.push(p);
                              }
                            });
                            return (
                              <div
                                key={n.id}
                                className="pl-12 sm:pl-14 pr-4 sm:pr-5 py-3.5 hover:bg-white/85 transition-colors flex items-start justify-between gap-3"
                              >
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  {(n.operatorName?.trim() || n.shift || entryProjects.length > 0) && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {n.shift && (
                                        <span
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                                            getShiftBadgeStyle(n.shift).badge
                                          }`}
                                        >
                                          <Clock
                                            className={`w-3 h-3 shrink-0 ${
                                              getShiftBadgeStyle(n.shift).icon
                                            }`}
                                          />
                                          {n.shift}
                                        </span>
                                      )}
                                      {n.operatorName?.trim() && (
                                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-orange-50/85 border border-orange-200/85 text-[11px] font-bold text-[#9A3412]">
                                          <UserCheck className="w-3 h-3 text-[#EA580C] shrink-0" />
                                          Operator: {n.operatorName.trim()}
                                        </span>
                                      )}
                                      {entryProjects.map((proj) => (
                                        <span
                                          key={proj}
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-semibold text-[#334155]"
                                        >
                                          <MapPin className="w-3 h-3 text-[#64748B] shrink-0" />
                                          {proj}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  <p className="text-sm text-[#0F172A] whitespace-pre-wrap break-words leading-relaxed">
                                    {n.note}
                                  </p>
                                  {entryParsed.hasParsedQty && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[#334155] font-mono text-[11px] font-bold tabular-nums">
                                        <Calculator className="w-3 h-3 text-[#EA580C]" />
                                        {group.entries.length > 1 ? 'Entry Qty:' : 'Parsed Qty:'}{' '}
                                        {formatParsedQty(entryParsed.totalQty)}
                                        {unitSuffix}
                                      </span>
                                      {entryEbBreakdown?.hasMachineBreakdown &&
                                        EDGE_BANDING_SUB_MACHINES.filter(
                                          (sm) => entryEbBreakdown.byMachine[sm] > 0
                                        ).map((sm) => (
                                          <span
                                            key={sm}
                                            className="px-2 py-0.5 rounded-md bg-orange-50/80 border border-orange-200/80 text-[#9A3412] font-mono text-[11px] font-semibold tabular-nums"
                                          >
                                            {sm}: {formatParsedQty(entryEbBreakdown.byMachine[sm])}{' '}
                                            R.Mtr
                                          </span>
                                        ))}
                                      <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                                        {entryParsed.matchedLineCount}{' '}
                                        {entryParsed.matchedLineCount === 1 ? 'line' : 'lines'} with =
                                      </span>
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEditNote(n)}
                                    aria-label="Edit note"
                                    className="min-h-[38px] min-w-[38px] rounded-lg text-[#94A3B8] hover:text-[#C2410C] hover:bg-orange-50 flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteNote(n)}
                                    aria-label="Delete note"
                                    className="min-h-[38px] min-w-[38px] rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {group.hasParsedQty && (
                            <div className="pl-12 sm:pl-14 pr-4 sm:pr-5 py-2.5 bg-white/90 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                                <Calculator className="w-3.5 h-3.5 text-[#EA580C]" />
                                Day Total ({group.displayDate})
                                <span className="font-mono font-normal text-[#64748B] tabular-nums">
                                  · {group.matchedLineCount}{' '}
                                  {group.matchedLineCount === 1 ? 'line' : 'lines'}
                                </span>
                              </span>
                              <div className="flex flex-wrap items-center gap-2 ml-auto">
                                {group.shifts.length > 1 &&
                                  group.shiftTotals.map((st) => (
                                    <span
                                      key={st.shift}
                                      className="text-[11px] font-mono font-semibold text-[#475569] tabular-nums"
                                    >
                                      {st.shift}: {formatParsedQty(st.totalQty)}
                                      {unitSuffix}
                                    </span>
                                  ))}
                                {specialMachineKind === 'edge-banding' &&
                                  group.edgeBandingBreakdown?.hasMachineBreakdown &&
                                  EDGE_BANDING_SUB_MACHINES.map((sm) => (
                                    <span
                                      key={sm}
                                      className="text-[11px] font-mono font-semibold text-[#475569] tabular-nums"
                                    >
                                      {sm}:{' '}
                                      {formatParsedQty(
                                        group.edgeBandingBreakdown?.byMachine[sm] ?? 0
                                      )}
                                    </span>
                                  ))}
                                <span className="font-mono text-sm font-bold text-[#C2410C] tabular-nums">
                                  {formatParsedQty(group.dayTotalQty)}
                                  {unitSuffix}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ASSEMBLY WORKERS LIST (Scoped to Particle, Solidwood, or Cushion) */}
      {subView === 'assembly' && activeDivision && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="relative overflow-hidden bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-white border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-4 sm:p-5 shadow-[0_14px_30px_-16px_rgba(15,23,42,0.5)] flex flex-col justify-between gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#F4B476] uppercase tracking-wide">
                  Total Output ({activeDivisionLabel})
                </p>
                <div
                  role="group"
                  aria-label="Output time range"
                  className="inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setOutputScope('current-month')}
                    aria-pressed={outputScope === 'current-month'}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      outputScope === 'current-month'
                        ? 'bg-[#EA580C] text-white shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Current Month
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputScope('all-time')}
                    aria-pressed={outputScope === 'all-time'}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      outputScope === 'all-time'
                        ? 'bg-[#EA580C] text-white shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    All Time
                  </button>
                </div>
              </div>
              <div>
                <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white">
                  {displayedDivisionAssemblyUnits}
                </p>
                <p className="text-xs text-slate-300 mt-1">
                  {outputScope === 'current-month'
                    ? `Units produced · ${currentMonthLabel} (from 1st)`
                    : 'Units produced · All time'}
                </p>
              </div>
            </div>
            <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] flex flex-col justify-between gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#64748B] uppercase tracking-wide">
                  Date-Wise Units
                </p>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex items-center">
                    <Calendar className="w-3.5 h-3.5 text-[#EA580C] pointer-events-none absolute left-2.5" />
                    <input
                      type="date"
                      aria-label="Select date for Date-Wise Units"
                      value={selectedSummaryDate}
                      onChange={(e) => {
                        if (e.target.value) setSelectedSummaryDate(e.target.value);
                      }}
                      className="min-h-[34px] pl-7 pr-2 rounded-lg border border-slate-200 bg-slate-50/85 hover:border-[#EA580C]/60 focus:border-[#EA580C] focus:bg-white focus:outline-none text-xs font-mono tabular-nums font-semibold text-[#0F172A] cursor-pointer"
                    />
                  </div>
                  {selectedSummaryDate !== yesterdayIsoDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedSummaryDate(yesterdayIsoDate)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-orange-200/90 bg-orange-50/90 hover:bg-orange-100 text-[11px] font-bold text-[#C2410C] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Prev Day
                    </button>
                  )}
                </div>
              </div>

              <div>
                <p className="text-2xl sm:text-3xl font-bold text-[#0F172A] font-mono tabular-nums">
                  {selectedDateAssemblyUnits}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
                  <span className="text-[#475569] font-mono tabular-nums">
                    {selectedDateAssemblyUnits === 1 ? 'Unit' : 'Units'} on{' '}
                    <span className="font-semibold text-[#0F172A]">
                      {formatDisplayDate(selectedSummaryDate)}
                    </span>
                    {selectedSummaryDate === yesterdayIsoDate
                      ? ' · Prev Day'
                      : selectedSummaryDate === todayIsoDate
                        ? ' · Today'
                        : ''}
                  </span>
                  {selectedDateAssemblyUnits === 0 &&
                    latestAssemblyDateRow &&
                    latestAssemblyDateRow.date !== selectedSummaryDate && (
                      <button
                        type="button"
                        onClick={() => setSelectedSummaryDate(latestAssemblyDateRow.date)}
                        className="text-[11px] font-semibold text-[#C2410C] hover:text-[#9A3412] underline underline-offset-2 font-mono tabular-nums cursor-pointer"
                      >
                        Latest: {latestAssemblyDateRow.displayDate} (
                        {latestAssemblyDateRow.totalUnits})
                      </button>
                    )}
                </div>
              </div>
            </div>
          </div>

          {divisionWorkers.length > 0 && (
            <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#64748B] shrink-0" />
              <input
                type="text"
                value={workerSearch}
                onChange={(e) => setWorkerSearch(e.target.value)}
                placeholder={
                  activeDivision === 'Polish'
                    ? 'Search Polish workers...'
                    : `Search ${activeDivisionLabel} assembly workers...`
                }
                aria-label={
                  activeDivision === 'Polish'
                    ? 'Search Polish workers'
                    : `Search ${activeDivisionLabel} assembly workers`
                }
                className="flex-1 min-w-0 bg-transparent text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
              />
              {workerSearch.trim() && (
                <>
                  <span className="text-[11px] font-mono font-semibold text-[#64748B] tabular-nums shrink-0">
                    {filteredDivisionWorkers.length}/{divisionWorkers.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWorkerSearch('')}
                    aria-label="Clear search"
                    className="w-7 h-7 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          )}

          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {divisionWorkers.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {activeDivision === 'Polish'
                    ? 'No Polish workers yet'
                    : `No assembly workers in ${activeDivisionLabel} yet`}
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  {activeDivision === 'Polish'
                    ? 'Tap "+ Add" to add a Polish worker or team.'
                    : `Tap "+ Add" to add a ${activeDivisionLabel} assembly worker.`}
                </p>
              </div>
            ) : filteredDivisionWorkers.length === 0 ? (
              <div className="p-10 text-center space-y-2.5">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {activeDivision === 'Polish'
                    ? `No Polish workers match "${workerSearch.trim()}"`
                    : `No assembly workers match "${workerSearch.trim()}"`}
                </p>
                <p className="text-xs text-[#64748B]">
                  Try a different worker name, or clear your search filter.
                </p>
                <button
                  type="button"
                  onClick={() => setWorkerSearch('')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#334155] cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear Search
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {filteredDivisionWorkers.map((w) => {
                  const allWorkerLogs = assemblyLogs.filter((l) => l.workerId === w.id);
                  const scopedLogs =
                    outputScope === 'current-month'
                      ? allWorkerLogs.filter((l) => isDateInCurrentMonth(l.date))
                      : allWorkerLogs;
                  const totalUnits = scopedLogs.reduce((s, l) => s + l.units, 0);
                  return (
                    <div
                      key={w.id}
                      className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedWorkerId(w.id);
                          setSubView('worker-logs');
                        }}
                        className="flex-1 flex items-center gap-3.5 text-left min-w-0 cursor-pointer py-1"
                      >
                        <div className="w-10 h-10 rounded-lg bg-[#F0FDF4]/90 border border-[#BBF7D0] text-[#15803D] flex items-center justify-center font-bold text-sm shrink-0">
                          {w.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0F172A] truncate">{w.name}</p>
                          <p className="text-xs text-[#475569] mt-0.5 font-mono tabular-nums">
                            {totalUnits} units · {scopedLogs.length}{' '}
                            {scopedLogs.length === 1 ? 'entry' : 'entries'}
                            {w.roleNote ? ` · ${w.roleNote}` : ''}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteWorker(w)}
                          aria-label={`Delete ${w.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWorkerId(w.id);
                            setSubView('worker-logs');
                          }}
                          aria-label={`Open ${w.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#EA580C] flex items-center justify-center cursor-pointer"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* WORKER OUTPUT STATS & DATE-WISE LOGS */}
      {subView === 'worker-logs' && selectedWorker && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-white border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-4 sm:p-5 shadow-[0_14px_30px_-16px_rgba(15,23,42,0.5)] flex flex-col justify-between gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#F4B476] uppercase tracking-wide">
                  Total Output
                </p>
                <div
                  role="group"
                  aria-label="Worker output time range"
                  className="inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setOutputScope('current-month')}
                    aria-pressed={outputScope === 'current-month'}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      outputScope === 'current-month'
                        ? 'bg-[#EA580C] text-white shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Current Month
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputScope('all-time')}
                    aria-pressed={outputScope === 'all-time'}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      outputScope === 'all-time'
                        ? 'bg-[#EA580C] text-white shadow-xs'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    All Time
                  </button>
                </div>
              </div>
              <div>
                <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white">
                  {workerDisplayedOutput}
                </p>
                <p className="text-xs text-slate-300 mt-1">
                  {outputScope === 'current-month'
                    ? `Units produced · ${currentMonthLabel} (from 1st)`
                    : 'Units produced · All time'}
                </p>
              </div>
            </div>
            <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] flex flex-col justify-between gap-2">
              <p className="text-xs font-semibold text-[#64748B] uppercase tracking-wide">
                Total Entries
              </p>
              <div>
                <p className="text-2xl sm:text-3xl font-bold text-[#0F172A] font-mono tabular-nums">
                  {workerDisplayedEntriesCount}
                </p>
                <p className="text-xs text-[#475569] mt-1">
                  {outputScope === 'current-month'
                    ? `Logged records · ${currentMonthLabel}`
                    : 'Logged days/records · All time'}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {workerLogsByDate.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">No output entries yet</p>
                <p className="text-xs text-[#64748B] mt-1">
                  Tap &ldquo;+ Log&rdquo; to record daily units produced and chair/item breakdown.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {workerLogsByDate.map((group) => {
                  const isExpanded = Boolean(expandedLogDates[group.date]);
                  const entryCountLabel = `${group.entries.length} ${
                    group.entries.length === 1 ? 'entry' : 'entries'
                  }`;
                  return (
                    <div key={group.date}>
                      <button
                        type="button"
                        onClick={() => toggleDateGroup(group.date)}
                        aria-expanded={isExpanded}
                        className={`w-full px-4 sm:px-5 py-3.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isExpanded ? 'bg-slate-50/90' : 'bg-transparent hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-orange-50/90 border border-orange-200/90 text-[#C2410C] flex items-center justify-center shrink-0">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Calendar className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                              <span className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                                {group.displayDate}
                              </span>
                              {group.dayManpower !== null && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/90 text-[11px] font-mono font-semibold text-[#334155] tabular-nums">
                                  <Users className="w-3 h-3 text-[#64748B]" />
                                  Manpower: {formatParsedQty(group.dayManpower)}
                                </span>
                              )}
                              {group.shifts.map((shift) => {
                                const style = getShiftBadgeStyle(shift);
                                return (
                                  <span
                                    key={shift}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${style.badge}`}
                                  >
                                    <Clock className={`w-3 h-3 shrink-0 ${style.icon}`} />
                                    {shift}
                                  </span>
                                );
                              })}
                            </div>
                            <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
                              {entryCountLabel}
                              {group.shifts.length > 1
                                ? ` · ${group.shiftTotals
                                    .map((st) => `${st.shift}: ${st.units}`)
                                    .join(' | ')}`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-[#C2410C]">
                            {group.totalUnits}{' '}
                            <span className="text-xs font-semibold text-[#475569]">
                              {group.totalUnits === 1 ? 'unit' : 'units'}
                            </span>
                          </p>
                          <p className="text-[11px] font-medium text-[#64748B]">
                            {isExpanded ? 'Hide items' : 'View items'}
                          </p>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-200/80 bg-slate-50/75 divide-y divide-slate-200/80">
                          <div className="pl-12 sm:pl-14 pr-4 sm:pr-5 py-2.5 bg-white/75 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 text-xs text-[#334155]">
                              <Users className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                              <span className="font-semibold">
                                Manpower ({group.displayDate}):
                              </span>
                              {editingManpowerDate !== group.date && (
                                <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                                  {group.dayManpower !== null
                                    ? formatParsedQty(group.dayManpower)
                                    : 'Not set'}
                                </span>
                              )}
                            </div>

                            {editingManpowerDate === group.date ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min={1}
                                  max={1000}
                                  step="any"
                                  value={editingManpowerValue}
                                  onChange={(e) => setEditingManpowerValue(e.target.value)}
                                  placeholder="e.g. 5"
                                  aria-label={`Manpower for ${group.displayDate}`}
                                  className="w-24 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums text-[#0F172A] focus:outline-none focus:border-[#EA580C]"
                                />
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    handleSaveDateManpower(
                                      group.date,
                                      group.displayDate,
                                      group.entries
                                    )
                                  }
                                  className="h-8 px-3 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold cursor-pointer disabled:opacity-60 transition-colors"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingManpowerDate(null);
                                    setEditingManpowerValue('');
                                  }}
                                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#475569] cursor-pointer transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  handleStartEditDateManpower(group.date, group.dayManpower)
                                }
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-[#EA580C]/60 text-xs font-semibold text-[#334155] cursor-pointer transition-colors"
                              >
                                <Edit3 className="w-3 h-3 text-[#EA580C]" />
                                {group.dayManpower !== null ? 'Edit Manpower' : 'Set Manpower'}
                              </button>
                            )}
                          </div>

                          {group.entries.map((log) => (
                            <div
                              key={log.id}
                              className="pl-12 sm:pl-14 pr-4 sm:pr-5 py-3 hover:bg-white/85 transition-colors flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <p className="text-sm font-semibold text-[#0F172A] break-words">
                                    {log.itemBreakdown}
                                  </p>
                                  {log.size && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-orange-50/90 border border-orange-200/80 text-[11px] font-mono font-semibold text-[#C2410C]">
                                      Size: {log.size}
                                    </span>
                                  )}
                                  {isPolishDivision && log.polish && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50/90 border border-amber-200/80 text-[11px] font-semibold text-[#92400E]">
                                      Polish: {log.polish}
                                    </span>
                                  )}
                                  {isCushionDivision && log.customerName && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50/90 border border-sky-200/80 text-[11px] font-semibold text-[#0369A1]">
                                      Customer: {log.customerName}
                                    </span>
                                  )}
                                  {log.shift && (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                                        getShiftBadgeStyle(log.shift).badge
                                      }`}
                                    >
                                      <Clock
                                        className={`w-3 h-3 shrink-0 ${
                                          getShiftBadgeStyle(log.shift).icon
                                        }`}
                                      />
                                      {log.shift}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-mono font-semibold text-[#475569] tabular-nums mt-0.5">
                                  {log.units} {log.units === 1 ? 'unit' : 'units'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteLog(log)}
                                aria-label="Delete log"
                                className="min-h-[38px] min-w-[38px] rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Add Machine / Operator */}
      {showAddMachine &&
        activeDivision &&
        activeDivision !== 'Cushion' &&
        activeDivision !== 'Polish' && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAddMachine(false)}
        >
          <form
            onSubmit={handleSaveMachine}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">
                  Add Machine / Operator
                </h3>
                <p className="text-xs text-[#C2410C] font-semibold mt-0.5">
                  Division: {activeDivisionLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMachine(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  NAME *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={machName}
                  onChange={(e) => setMachName(e.target.value)}
                  placeholder="e.g. CNC Router 1 or Rajesh"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">TYPE</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  {(['Machine', 'Operator'] as MachineType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMachType(t)}
                      className={`min-h-[40px] rounded-md text-sm font-semibold transition-colors cursor-pointer ${
                        machType === t
                          ? 'bg-[#131C26] text-white shadow-xs'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  DESCRIPTION
                </label>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={machDesc}
                  onChange={(e) => setMachDesc(e.target.value)}
                  placeholder="Optional bay, model, or shift details"
                  className="w-full p-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] resize-none"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddMachine(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Add / Edit Machine Note */}
      {showNoteModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNoteModal(false)}
        >
          <form
            onSubmit={handleSaveNote}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${
              specialMachineKind ? 'max-w-lg' : 'max-w-md'
            } max-h-[92vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-xl overflow-hidden shadow-2xl`}
          >
            <div className="px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-[#0F172A] truncate">
                  {editingNote ? 'Edit Note' : 'Add Date-Wise Note'}
                </h3>
                {selectedMachine && specialMachineKind && (
                  <p className="text-xs font-semibold text-[#C2410C] mt-0.5">
                    {selectedMachine.name} ·{' '}
                    {specialMachineKind === 'edge-banding'
                      ? 'Running Meter (R.Mtr)'
                      : specialMachineKind === 'hot-press'
                        ? 'Size · Thickness · Side'
                        : 'Plain Sheet Size · mm · Sheets Cut'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div
                className={
                  specialMachineKind
                    ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'
                    : ''
                }
              >
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">DATE *</label>
                  <input
                    type="date"
                    required
                    value={noteDate}
                    onChange={(e) => setNoteDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm font-mono text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                </div>

                {specialMachineKind && (
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1.5">
                      OPERATOR / NAME
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={noteOperatorName}
                      onChange={(e) => setNoteOperatorName(e.target.value)}
                      placeholder="e.g. Operator Name"
                      className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                    />
                  </div>
                )}
              </div>

              {/* Panel Processing Shift Selector */}
              {isPanelProcessingMachine && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                      SHIFT
                    </label>
                    {noteShift && (
                      <button
                        type="button"
                        onClick={() => setNoteShift('')}
                        className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {PANEL_SHIFT_OPTIONS.map((shiftOpt) => {
                      const active = noteShift === shiftOpt;
                      const style = getShiftBadgeStyle(shiftOpt);
                      return (
                        <button
                          key={shiftOpt}
                          type="button"
                          onClick={() => setNoteShift(shiftOpt)}
                          className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? style.activeBtn
                              : 'bg-slate-50/85 text-[#334155] border-slate-200 hover:bg-white hover:border-slate-300'
                          }`}
                        >
                          {shiftOpt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Optional Site / Project (Sticky only when filled) */}
              {isPanelProcessingMachine && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="panel-note-project-input"
                      className="text-xs font-bold text-[#334155] flex items-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5 text-[#EA580C]" />
                      SITE / PROJECT
                      <span className="font-normal text-[#64748B]">(Optional)</span>
                    </label>
                    {noteProject && (
                      <button
                        type="button"
                        onClick={() => {
                          setNoteProject('');
                          setLineProjectOverride('');
                        }}
                        className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    id="panel-note-project-input"
                    type="text"
                    maxLength={100}
                    value={noteProject}
                    onChange={(e) => setNoteProject(e.target.value)}
                    placeholder="Leave blank if not needed (e.g. Project A)"
                    className="w-full h-10 px-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                  {noteProject.trim() && (
                    <p className="text-[11px] text-[#64748B] mt-1">
                      Sticky for consecutive lines. Leave blank or click Clear to skip project tags.
                    </p>
                  )}
                  {panelProjectSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {panelProjectSuggestions.map((proj) => {
                        const isSelected =
                          noteProject.trim().toLowerCase() === proj.toLowerCase();
                        return (
                          <button
                            key={proj}
                            type="button"
                            onClick={() => {
                              setNoteProject(isSelected ? '' : proj);
                              setLineProjectOverride('');
                            }}
                            className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#131C26] text-white border-[#131C26]'
                                : 'bg-white text-[#475569] border-slate-200 hover:border-[#EA580C]/60'
                            }`}
                          >
                            {proj}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* HOT PRESS: Ready Customizable Quick-Add Builder */}
              {specialMachineKind === 'hot-press' && (
                <div className="rounded-lg border border-orange-200/85 bg-orange-50/45 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                      Quick Add · Hot Press Line
                    </span>
                    <span className="text-[11px] font-mono text-[#64748B]">
                      Size | Thickness | Side = Qty
                    </span>
                  </div>

                  {/* Size */}
                  <div>
                    <p className="text-[11px] font-bold text-[#334155] mb-1">SIZE</p>
                    <div className="flex flex-wrap gap-1.5">
                      {HOT_PRESS_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setHpSize(sz)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                            hpSize === sz
                              ? 'bg-[#131C26] text-white border-[#131C26]'
                              : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]/60'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                    {hpSize === 'Custom' && (
                      <input
                        type="text"
                        maxLength={40}
                        value={hpCustomSize}
                        onKeyDown={(e) => handleSmartSizeKeyDown(e, hpCustomSize, setHpCustomSize)}
                        onChange={(e) => handleSmartSizeChange(e, hpCustomSize, setHpCustomSize)}
                        placeholder="Enter custom size (e.g. 7 x 4)"
                        className="mt-2 w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    )}
                  </div>

                  {/* Thickness */}
                  <div>
                    <p className="text-[11px] font-bold text-[#334155] mb-1">THICKNESS</p>
                    <div className="flex flex-wrap gap-1.5">
                      {HOT_PRESS_THICKNESSES.map((th) => (
                        <button
                          key={th}
                          type="button"
                          onClick={() => setHpThickness(th)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-bold font-mono border transition-colors cursor-pointer ${
                            hpThickness === th
                              ? 'bg-[#131C26] text-white border-[#131C26]'
                              : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]/60'
                          }`}
                        >
                          {th}
                        </button>
                      ))}
                    </div>
                    {hpThickness === 'Custom' && (
                      <input
                        type="text"
                        maxLength={30}
                        value={hpCustomThickness}
                        onChange={(e) => setHpCustomThickness(e.target.value)}
                        placeholder="Enter custom thickness (e.g. 19mm)"
                        className="mt-2 w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    )}
                  </div>

                  {/* Side + Qty + Optional Note */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <p className="text-[11px] font-bold text-[#334155] mb-1">SIDE</p>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-white border border-slate-200 rounded-md">
                        {(['1 Side', '2 Side'] as const).map((side) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() => setHpSide(side)}
                            className={`h-8 rounded-sm text-xs font-bold transition-colors cursor-pointer ${
                              hpSide === side
                                ? 'bg-[#EA580C] text-white'
                                : 'text-[#475569] hover:text-[#0F172A]'
                            }`}
                          >
                            {side}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[11px] font-bold text-[#334155] mb-1">QTY</p>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={hpQty}
                        onChange={(e) => setHpQty(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddHotPress();
                          }
                        }}
                        placeholder="e.g. 20"
                        className="w-full h-10 px-3 rounded-md border border-slate-200 bg-white text-sm font-mono font-bold text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                  </div>

                  {noteProject.trim() && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#9A3412] shrink-0">
                        Line Override:
                      </span>
                      <input
                        type="text"
                        maxLength={100}
                        value={lineProjectOverride}
                        onChange={(e) => setLineProjectOverride(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddHotPress();
                          }
                        }}
                        placeholder={`Same as ${noteProject.trim()}`}
                        className="flex-1 h-8 px-2.5 rounded-md border border-orange-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                      {lineProjectOverride && (
                        <button
                          type="button"
                          onClick={() => setLineProjectOverride('')}
                          className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer shrink-0"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={60}
                      value={hpNote}
                      onChange={(e) => setHpNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleQuickAddHotPress();
                        }
                      }}
                      placeholder="Optional laminate / colour note"
                      className="flex-1 h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddHotPress}
                      disabled={
                        !hpQty ||
                        Number(hpQty) <= 0 ||
                        (hpSize === 'Custom' && !hpCustomSize.trim()) ||
                        (hpThickness === 'Custom' && !hpCustomThickness.trim())
                      }
                      className="h-9 px-3.5 rounded-md bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Line
                    </button>
                  </div>
                </div>
              )}

              {/* BEAM SAW: Ready Customizable Quick-Add Builder */}
              {specialMachineKind === 'beam-saw' && (
                <div className="rounded-lg border border-orange-200/85 bg-orange-50/45 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                      Quick Add · Beam Saw Line
                    </span>
                    <span className="text-[11px] font-mono text-[#64748B]">
                      Plain Sheet | mm | Sheets Cut
                    </span>
                  </div>

                  {/* Plain Sheet Size */}
                  <div>
                    <p className="text-[11px] font-bold text-[#334155] mb-1">PLAIN SHEET SIZE</p>
                    <div className="flex flex-wrap gap-1.5">
                      {BEAM_SAW_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setBsSize(sz)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-bold border transition-colors cursor-pointer ${
                            bsSize === sz
                              ? 'bg-[#131C26] text-white border-[#131C26]'
                              : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]/60'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                    {bsSize === 'Custom' && (
                      <input
                        type="text"
                        maxLength={40}
                        value={bsCustomSize}
                        onKeyDown={(e) => handleSmartSizeKeyDown(e, bsCustomSize, setBsCustomSize)}
                        onChange={(e) => handleSmartSizeChange(e, bsCustomSize, setBsCustomSize)}
                        placeholder="Enter custom plain sheet size (e.g. 8 x 6)"
                        className="mt-2 w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    )}
                  </div>

                  {/* mm Thickness */}
                  <div>
                    <p className="text-[11px] font-bold text-[#334155] mb-1">THICKNESS (MM)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {BEAM_SAW_THICKNESSES.map((mm) => (
                        <button
                          key={mm}
                          type="button"
                          onClick={() => setBsThickness(mm)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-bold font-mono border transition-colors cursor-pointer ${
                            bsThickness === mm
                              ? 'bg-[#131C26] text-white border-[#131C26]'
                              : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]/60'
                          }`}
                        >
                          {mm}
                        </button>
                      ))}
                    </div>
                    {bsThickness === 'Custom' && (
                      <input
                        type="text"
                        maxLength={30}
                        value={bsCustomThickness}
                        onChange={(e) => setBsCustomThickness(e.target.value)}
                        placeholder="Enter custom mm (e.g. 16mm)"
                        className="mt-2 w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    )}
                  </div>

                  {noteProject.trim() && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#9A3412] shrink-0">
                        Line Override:
                      </span>
                      <input
                        type="text"
                        maxLength={100}
                        value={lineProjectOverride}
                        onChange={(e) => setLineProjectOverride(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddBeamSaw();
                          }
                        }}
                        placeholder={`Same as ${noteProject.trim()}`}
                        className="flex-1 h-8 px-2.5 rounded-md border border-orange-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                      {lineProjectOverride && (
                        <button
                          type="button"
                          onClick={() => setLineProjectOverride('')}
                          className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer shrink-0"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  )}

                  {/* Sheets Cut + Optional Note */}
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_auto] gap-2 items-end">
                    <div>
                      <p className="text-[11px] font-bold text-[#334155] mb-1">
                        SHEET / JOB NOTE (OPTIONAL)
                      </p>
                      <input
                        type="text"
                        maxLength={60}
                        value={bsNote}
                        onChange={(e) => setBsNote(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddBeamSaw();
                          }
                        }}
                        placeholder="e.g. Pre-lam White"
                        className="w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold text-[#334155] mb-1">SHEETS CUT</p>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={bsQty}
                        onChange={(e) => setBsQty(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddBeamSaw();
                          }
                        }}
                        placeholder="e.g. 12"
                        className="w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-sm font-mono font-bold text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickAddBeamSaw}
                      disabled={
                        !bsQty ||
                        Number(bsQty) <= 0 ||
                        (bsSize === 'Custom' && !bsCustomSize.trim()) ||
                        (bsThickness === 'Custom' && !bsCustomThickness.trim())
                      }
                      className="h-9 px-3.5 rounded-md bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Line
                    </button>
                  </div>
                </div>
              )}

              {/* EDGE BANDING: Machine 1 / 2 / 3 Running Meter Only Quick-Add */}
              {specialMachineKind === 'edge-banding' && (
                <div className="rounded-lg border border-orange-200/85 bg-orange-50/45 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                      Running Meter Entry (R.Mtr Only)
                    </span>
                    <span className="text-[11px] font-mono text-[#64748B]">
                      Machine | Note = R.Mtr
                    </span>
                  </div>

                  <div>
                    <p className="text-[11px] font-bold text-[#334155] mb-1.5">
                      SELECT EDGE BANDING MACHINE
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {EDGE_BANDING_SUB_MACHINES.map((subMachine) => (
                        <button
                          key={subMachine}
                          type="button"
                          onClick={() => setEbMachine(subMachine)}
                          className={`h-9 rounded-md border text-xs font-bold transition-colors cursor-pointer ${
                            ebMachine === subMachine
                              ? 'bg-[#131C26] text-white border-[#131C26]'
                              : 'bg-white text-[#334155] border-slate-200 hover:border-orange-300'
                          }`}
                        >
                          {subMachine}
                        </button>
                      ))}
                    </div>
                  </div>

                  {noteProject.trim() && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-[#9A3412] shrink-0">
                        Line Override:
                      </span>
                      <input
                        type="text"
                        maxLength={100}
                        value={lineProjectOverride}
                        onChange={(e) => setLineProjectOverride(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddEdgeBanding();
                          }
                        }}
                        placeholder={`Same as ${noteProject.trim()}`}
                        className="flex-1 h-8 px-2.5 rounded-md border border-orange-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                      {lineProjectOverride && (
                        <button
                          type="button"
                          onClick={() => setLineProjectOverride('')}
                          className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer shrink-0"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_124px_auto] gap-2 items-end">
                    <div>
                      <p className="text-[11px] font-bold text-[#334155] mb-1">
                        WORK / DETAIL (OPT.)
                      </p>
                      <input
                        type="text"
                        maxLength={80}
                        value={ebDetail}
                        onChange={(e) => setEbDetail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddEdgeBanding();
                          }
                        }}
                        placeholder="Optional note (e.g. 2mm PVC White)"
                        className="w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold text-[#334155] mb-1">RUNNING METER</p>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={ebRunningMeter}
                        onChange={(e) => setEbRunningMeter(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddEdgeBanding();
                          }
                        }}
                        placeholder="e.g. 120"
                        className="w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-sm font-mono font-bold text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickAddEdgeBanding}
                      disabled={!ebRunningMeter || Number(ebRunningMeter) <= 0}
                      className="h-9 px-3.5 rounded-md bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-[#334155]">
                    {specialMachineKind === 'edge-banding'
                      ? 'RUNNING METER NOTES (R.Mtr) *'
                      : 'ITEM / QUANTITY NOTE *'}
                  </label>
                  <span className="text-[11px] text-[#64748B]">Press Enter for auto * bullet</span>
                </div>
                <textarea
                  rows={5}
                  required
                  maxLength={2000}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  onKeyDown={handleNoteKeyDown}
                  placeholder={
                    specialMachineKind === 'edge-banding'
                      ? '* JADE-340 | 2mm PVC White = 120\n* KDT-665J = 85\n* Machine 3 = 110'
                      : specialMachineKind === 'hot-press'
                        ? '* 8 x 4 | 18mm | 2 Side = 20\n* 8 x 6 | 12mm | 1 Side = 14'
                        : specialMachineKind === 'beam-saw'
                          ? '* 4 x 8 | 18mm | Sheets Cut = 12\n* 6 x 4 | 12mm | Sheets Cut = 8'
                          : '* Chair legs drilled = 94\n* Side patti = 9'
                  }
                  className="w-full p-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] resize-none"
                />

                {/* Live Preview Bar: Current Entry Total & Items Count */}
                <div className="mt-2.5 rounded-lg bg-[#131C26] border border-[#2A3B4D] text-white overflow-hidden shadow-xs">
                  <div className="grid grid-cols-2 divide-x divide-white/15">
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#F4B476] flex items-center gap-1.5 min-w-0">
                        <Calculator className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {specialMachineKind === 'edge-banding'
                            ? 'Running Meter Total'
                            : 'Current Entry Total'}
                        </span>
                      </span>
                      <span className="font-mono text-base font-bold text-white tabular-nums shrink-0">
                        {formatParsedQty(liveNoteParsed.totalQty)}
                        {specialMachineKind === 'edge-banding' ? ' R.Mtr' : ''}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-300 truncate">
                        Items Count
                      </span>
                      <span className="font-mono text-base font-bold text-white tabular-nums shrink-0">
                        {liveNoteParsed.lines.length}
                      </span>
                    </div>
                  </div>

                  {specialMachineKind === 'edge-banding' &&
                    liveEdgeBandingBreakdown?.hasMachineBreakdown && (
                      <div className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 bg-white/5">
                        {EDGE_BANDING_SUB_MACHINES.map((subMachine) => (
                          <div
                            key={subMachine}
                            className="px-2.5 py-1.5 flex items-center justify-between gap-1 text-[11px]"
                          >
                            <span className="text-slate-300 font-medium truncate">
                              {subMachine}
                            </span>
                            <span className="font-mono font-bold text-[#F4B476] tabular-nums shrink-0">
                              {formatParsedQty(liveEdgeBandingBreakdown.byMachine[subMachine])}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                  {(sameDayOtherNotesSummary.hasParsedQty ||
                    liveNoteParsed.lines.length > liveNoteParsed.matchedLineCount) && (
                    <div className="px-3.5 py-1.5 bg-white/5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      {liveNoteParsed.lines.length > liveNoteParsed.matchedLineCount ? (
                        <span className="text-[#F4B476] font-medium">
                          {liveNoteParsed.lines.length - liveNoteParsed.matchedLineCount}{' '}
                          {liveNoteParsed.lines.length - liveNoteParsed.matchedLineCount === 1
                            ? 'line'
                            : 'lines'}{' '}
                          without &ldquo;= qty&rdquo;
                        </span>
                      ) : (
                        <span className="text-slate-300">
                          All {liveNoteParsed.matchedLineCount} lines parsed
                        </span>
                      )}

                      {sameDayOtherNotesSummary.hasParsedQty && (
                        <span className="text-slate-200 font-mono tabular-nums ml-auto">
                          Day Total ({formatDisplayDate(noteDate)}):{' '}
                          <strong className="text-white">
                            {formatParsedQty(
                              sameDayOtherNotesSummary.totalQty + liveNoteParsed.totalQty
                            )}
                            {specialMachineKind === 'edge-banding' ? ' R.Mtr' : ''}
                          </strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Add Assembly Worker */}
      {showAddWorker && activeDivision && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAddWorker(false)}
        >
          <form
            onSubmit={handleSaveWorker}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">
                  {activeDivision === 'Polish'
                    ? 'Add Polish Worker / Team'
                    : 'Add Assembly Worker'}
                </h3>
                <p
                  className={`text-xs font-semibold mt-0.5 ${
                    activeDivision === 'Polish' ? 'text-[#B45309]' : 'text-[#15803D]'
                  }`}
                >
                  Division: {activeDivisionLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddWorker(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  WORKER / TEAM NAME *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="e.g. Suresh Patil"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  SPECIALTY / NOTE
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={workerRoleNote}
                  onChange={(e) => setWorkerRoleNote(e.target.value)}
                  placeholder={
                    activeDivision === 'Polish'
                      ? 'e.g. PU Matte, Melamine & Teak Polish'
                      : activeDivision === 'Cushion'
                        ? 'e.g. Sofa Upholstery & Foam Fitting'
                        : 'e.g. Dining Chairs & Sofas'
                  }
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddWorker(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Log Assembly / Polish Output */}
      {showLogModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowLogModal(false)}
        >
          <form
            onSubmit={handleSaveLog}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">
                  {isPolishDivision ? 'Log Polish Output' : 'Log Assembly Output'}
                </h3>
                {selectedWorker && (
                  <p className="text-xs font-semibold text-[#64748B] mt-0.5">
                    {selectedWorker.name} ·{' '}
                    {selectedWorker.division === 'Polish'
                      ? 'Polish Work'
                      : `${getDivisionLabel(selectedWorker.division)} Assembly`}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {/* Single Date & Date Manpower for all entered items */}
              <div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1.5">
                      DATE *
                    </label>
                    <input
                      type="date"
                      required
                      value={logDate}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                        }
                      }}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setLogDate(nextDate);
                        const saved = workerManpowerByDate.get(nextDate);
                        setLogManpower(saved !== undefined ? formatParsedQty(saved) : '');
                      }}
                      className="w-full h-11 px-3 rounded-lg border border-slate-200 bg-slate-50/85 text-sm font-mono text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#334155] mb-1.5">
                      DATE MANPOWER
                    </label>
                    <input
                      type="number"
                      enterKeyHint="next"
                      min={1}
                      max={1000}
                      step="any"
                      value={logManpower}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (logRows[0]) {
                            focusAssemblyRowField(logRows[0].id, 'item');
                          }
                        }
                      }}
                      onChange={(e) => setLogManpower(e.target.value)}
                      placeholder="e.g. 8"
                      className="w-full h-11 px-3 rounded-lg border border-slate-200 bg-slate-50/85 text-sm font-mono tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-[#64748B] mt-1.5">
                  {selectedLogDateSavedManpower !== null
                    ? `Saved headcount for ${formatDisplayDate(logDate)}: ${formatParsedQty(selectedLogDateSavedManpower)} · Applies once for this date (not summed per item).`
                    : 'Total people working on this date (applied once for the date, not summed across items).'}
                </p>
              </div>

              {/* Panel Processing Shift Selector */}
              {isPanelProcessingAssembly && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                      SHIFT
                    </label>
                    {logShift && (
                      <button
                        type="button"
                        onClick={() => setLogShift('')}
                        className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {PANEL_SHIFT_OPTIONS.map((shiftOpt) => {
                      const active = logShift === shiftOpt;
                      const style = getShiftBadgeStyle(shiftOpt);
                      return (
                        <button
                          key={shiftOpt}
                          type="button"
                          onClick={() => setLogShift(shiftOpt)}
                          className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                            active
                              ? style.activeBtn
                              : 'bg-slate-50/85 text-[#334155] border-slate-200 hover:bg-white hover:border-slate-300'
                          }`}
                        >
                          {shiftOpt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Multiple Item Rows (ITEM NAME -> SIZE (OPT.) -> POLISH (OPT.) -> QTY) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-[#334155]">
                    {isSolidwoodAssembly
                      ? 'ITEMS PRODUCED (SOLIDWOOD ASSEMBLY) *'
                      : isPolishDivision
                        ? 'POLISH WORK ITEMS *'
                        : 'ITEMS PRODUCED *'}
                  </label>
                  <button
                    type="button"
                    onClick={handleAddLogRow}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-orange-200 bg-orange-50/90 hover:bg-orange-100/90 text-xs font-bold text-[#C2410C] cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Item
                  </button>
                </div>

                {isCushionDivision && (
                  <datalist id="cushion-customer-names">
                    {cushionCustomerSuggestions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                )}

                <div
                  className={`hidden sm:grid items-center gap-2 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B] ${
                    isPolishDivision
                      ? 'sm:grid-cols-[20px_minmax(0,1fr)_96px_118px_72px_auto]'
                      : isCushionDivision
                        ? 'sm:grid-cols-[20px_minmax(0,1fr)_96px_124px_72px_auto]'
                        : 'sm:grid-cols-[20px_minmax(0,1fr)_116px_76px_auto]'
                  }`}
                >
                  <span className="text-center">#</span>
                  <span>Item Name</span>
                  <span>Size (Opt.)</span>
                  {isPolishDivision && <span>Polish (Opt.)</span>}
                  {isCushionDivision && <span>Customer (Opt.)</span>}
                  <span>Qty</span>
                  {logRows.length > 1 && <span className="w-9" />}
                </div>

                <div className="space-y-2.5">
                  {logRows.map((row, idx) => {
                    const hasMiddleCol = isPolishDivision || isCushionDivision;
                    const trimmedItem = row.itemBreakdown.trim();
                    const matchedStock =
                      (isSolidwoodAssembly || isPolishDivision) && trimmedItem
                        ? rowStockItemsByLowerName.get(trimmedItem.toLowerCase()) || null
                        : null;
                    const matchedPolishStock =
                      isPolishDivision && trimmedItem
                        ? polishStockItemsByLowerName.get(trimmedItem.toLowerCase()) || null
                        : null;
                    const rowStockSizeEntries = matchedStock ? getStockSizeEntries(matchedStock) : [];
                    const selectedRowStockSize = resolveSelectedStockSize(
                      matchedStock,
                      row.rowStockSize,
                      row.size
                    );
                    const polishStockSizeEntries = matchedPolishStock
                      ? getStockSizeEntries(matchedPolishStock)
                      : [];
                    const selectedPolishStockSize = resolveSelectedStockSize(
                      matchedPolishStock,
                      row.polishStockSize,
                      row.size
                    );
                    const rowQty = Math.max(0, parseInt(row.units, 10) || 0);

                    return (
                      <div
                        key={row.id}
                        className="rounded-lg border border-slate-200/90 bg-slate-50/70 p-2.5 space-y-2"
                      >
                        <div
                          className={`grid items-end sm:items-center gap-2 ${
                            isPolishDivision
                              ? 'grid-cols-[20px_minmax(0,1fr)_minmax(0,1fr)_72px] sm:grid-cols-[20px_minmax(0,1fr)_96px_118px_72px_auto]'
                              : isCushionDivision
                                ? 'grid-cols-[20px_minmax(0,1fr)_minmax(0,1fr)_72px] sm:grid-cols-[20px_minmax(0,1fr)_96px_124px_72px_auto]'
                                : 'grid-cols-[20px_minmax(0,1fr)_76px] sm:grid-cols-[20px_minmax(0,1fr)_116px_76px_auto]'
                          }`}
                        >
                          <span className="col-start-1 row-start-1 text-center text-[11px] font-mono font-bold text-[#94A3B8] self-center">
                            {idx + 1}.
                          </span>

                          <div
                            className={`relative col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto min-w-0 ${
                              hasMiddleCol
                                ? logRows.length > 1
                                  ? 'col-span-2 sm:col-span-1'
                                  : 'col-span-3 sm:col-span-1'
                                : logRows.length > 1
                                  ? 'col-span-1'
                                  : 'col-span-2 sm:col-span-1'
                            }`}
                          >
                            <span className="block sm:hidden text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                              Item Name
                            </span>
                            {(() => {
                              const canAutocomplete = isSolidwoodAssembly || isPolishDivision;
                              const filteredSuggestions =
                                canAutocomplete &&
                                activeSuggestionRowId === row.id &&
                                trimmedItem.length >= 1
                                  ? getFilteredStockSuggestions(row.itemBreakdown)
                                  : [];
                              const exactMatchOnly =
                                filteredSuggestions.length === 1 &&
                                filteredSuggestions[0].name.toLowerCase() ===
                                  trimmedItem.toLowerCase();
                              const showSuggestions =
                                canAutocomplete &&
                                activeSuggestionRowId === row.id &&
                                trimmedItem.length >= 1 &&
                                filteredSuggestions.length > 0 &&
                                !exactMatchOnly;

                              const applySuggestion = (name: string) => {
                                handleUpdateLogRow(row.id, {
                                  itemBreakdown: name,
                                  addToStock: false,
                                  rowStockSize: '',
                                  polishStockSize: '',
                                });
                                setActiveSuggestionRowId(null);
                                setHighlightedSuggestionIdx(-1);
                              };

                              return (
                                <>
                                  <input
                                    ref={(el) => setAssemblyRowInputRef(row.id, 'item', el)}
                                    type="text"
                                    autoComplete="off"
                                    enterKeyHint="next"
                                    required={idx === 0}
                                    maxLength={300}
                                    value={row.itemBreakdown}
                                    role={canAutocomplete ? 'combobox' : undefined}
                                    aria-autocomplete={canAutocomplete ? 'list' : undefined}
                                    aria-expanded={canAutocomplete ? showSuggestions : undefined}
                                    aria-controls={
                                      canAutocomplete ? `stock-suggestions-${row.id}` : undefined
                                    }
                                    onFocus={() => {
                                      if (canAutocomplete && row.itemBreakdown.trim().length >= 1) {
                                        setActiveSuggestionRowId(row.id);
                                        setHighlightedSuggestionIdx(-1);
                                      }
                                    }}
                                    onBlur={() => {
                                      setActiveSuggestionRowId((prev) =>
                                        prev === row.id ? null : prev
                                      );
                                      setHighlightedSuggestionIdx(-1);
                                    }}
                                    onKeyDown={(e) => {
                                      if (showSuggestions && e.key === 'ArrowDown') {
                                        e.preventDefault();
                                        setHighlightedSuggestionIdx((prev) =>
                                          prev + 1 >= filteredSuggestions.length ? 0 : prev + 1
                                        );
                                        return;
                                      }
                                      if (showSuggestions && e.key === 'ArrowUp') {
                                        e.preventDefault();
                                        setHighlightedSuggestionIdx((prev) =>
                                          prev <= 0 ? filteredSuggestions.length - 1 : prev - 1
                                        );
                                        return;
                                      }
                                      if (showSuggestions && e.key === 'Escape') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setActiveSuggestionRowId(null);
                                        setHighlightedSuggestionIdx(-1);
                                        return;
                                      }
                                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                        e.preventDefault();
                                        if (
                                          showSuggestions &&
                                          highlightedSuggestionIdx >= 0 &&
                                          filteredSuggestions[highlightedSuggestionIdx]
                                        ) {
                                          applySuggestion(
                                            filteredSuggestions[highlightedSuggestionIdx].name
                                          );
                                          return;
                                        }
                                        setActiveSuggestionRowId(null);
                                        setHighlightedSuggestionIdx(-1);
                                        focusAssemblyRowField(row.id, 'size');
                                      }
                                    }}
                                    onChange={(e) => {
                                      const nextVal = e.target.value;
                                      handleUpdateLogRow(row.id, {
                                        itemBreakdown: nextVal,
                                        addToStock: false,
                                        rowStockSize: '',
                                        polishStockSize: '',
                                      });
                                      if (canAutocomplete && nextVal.trim().length >= 1) {
                                        setActiveSuggestionRowId(row.id);
                                      } else {
                                        setActiveSuggestionRowId(null);
                                      }
                                      setHighlightedSuggestionIdx(-1);
                                    }}
                                    placeholder={
                                      isSolidwoodAssembly
                                        ? 'e.g. Royal Sofa'
                                        : isPolishDivision
                                          ? 'e.g. Dining Chair, Bed'
                                          : isCushionDivision
                                            ? 'e.g. Velvet Sofa Cushion'
                                            : 'e.g. Mandir, Wardrobe'
                                    }
                                    className="w-full h-10 px-2.5 sm:px-3 rounded-lg border border-slate-200 bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                                  />
                                  {showSuggestions && (
                                    <ul
                                      id={`stock-suggestions-${row.id}`}
                                      role="listbox"
                                      className="absolute left-0 right-0 top-full mt-1 z-30 max-h-[216px] overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white py-1 shadow-lg divide-y divide-slate-100"
                                    >
                                      {filteredSuggestions.map((suggestion, sIdx) => {
                                        const isActive = sIdx === highlightedSuggestionIdx;
                                        return (
                                          <li
                                            key={suggestion.name}
                                            role="option"
                                            aria-selected={isActive}
                                          >
                                            <button
                                              type="button"
                                              onMouseDown={(e) => {
                                                e.preventDefault();
                                                applySuggestion(suggestion.name);
                                              }}
                                              onMouseEnter={() =>
                                                setHighlightedSuggestionIdx(sIdx)
                                              }
                                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                                isActive
                                                  ? 'bg-orange-50 text-[#C2410C]'
                                                  : 'text-[#0F172A] hover:bg-slate-50'
                                              }`}
                                            >
                                              <span className="font-semibold truncate">
                                                {suggestion.name}
                                              </span>
                                              {suggestion.productCode && (
                                                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/90 text-[#475569] shrink-0">
                                                  {suggestion.productCode}
                                                </span>
                                              )}
                                            </button>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  )}
                                </>
                              );
                            })()}
                          </div>

                          <div className="col-start-2 row-start-2 sm:col-start-auto sm:row-start-auto min-w-0">
                            <span className="block sm:hidden text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                              Size (Opt.)
                            </span>
                            <input
                              ref={(el) => setAssemblyRowInputRef(row.id, 'size', el)}
                              type="text"
                              enterKeyHint="next"
                              maxLength={100}
                              value={row.size}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                  e.preventDefault();
                                  focusAssemblyRowField(
                                    row.id,
                                    isPolishDivision
                                      ? 'polish'
                                      : isCushionDivision
                                        ? 'customer'
                                        : 'qty'
                                  );
                                  return;
                                }
                                handleSmartSizeKeyDown(e, row.size, (nextSize) =>
                                  handleUpdateLogRow(row.id, {
                                    size: nextSize,
                                    rowStockSize: '',
                                    polishStockSize: '',
                                  })
                                );
                              }}
                              onChange={(e) =>
                                handleSmartSizeChange(e, row.size, (nextSize) =>
                                  handleUpdateLogRow(row.id, {
                                    size: nextSize,
                                    rowStockSize: '',
                                    polishStockSize: '',
                                  })
                                )
                              }
                              placeholder="e.g. 6 x 3"
                              aria-label={`Size for item ${idx + 1} (optional)`}
                              className="w-full h-10 px-2.5 rounded-lg border border-slate-200 bg-white text-sm font-mono text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                            />
                          </div>

                          {isPolishDivision && (
                            <div className="col-start-3 row-start-2 sm:col-start-auto sm:row-start-auto min-w-0">
                              <span className="block sm:hidden text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                                Polish (Opt.)
                              </span>
                              <input
                                ref={(el) => setAssemblyRowInputRef(row.id, 'polish', el)}
                                type="text"
                                enterKeyHint="next"
                                maxLength={100}
                                value={row.polish}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    focusAssemblyRowField(row.id, 'qty');
                                  }
                                }}
                                onChange={(e) =>
                                  handleUpdateLogRow(row.id, { polish: e.target.value })
                                }
                                placeholder="e.g. Matte, PU"
                                aria-label={`Polish for item ${idx + 1} (optional)`}
                                className="w-full h-10 px-2.5 rounded-lg border border-slate-200 bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                              />
                            </div>
                          )}

                          {isCushionDivision && (
                            <div className="col-start-3 row-start-2 sm:col-start-auto sm:row-start-auto min-w-0">
                              <span className="block sm:hidden text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                                Customer (Opt.)
                              </span>
                              <input
                                ref={(el) => setAssemblyRowInputRef(row.id, 'customer', el)}
                                type="text"
                                enterKeyHint="next"
                                maxLength={120}
                                list="cushion-customer-names"
                                value={row.customerName}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                    e.preventDefault();
                                    focusAssemblyRowField(row.id, 'qty');
                                  }
                                }}
                                onChange={(e) =>
                                  handleUpdateLogRow(row.id, { customerName: e.target.value })
                                }
                                placeholder="e.g. Sharma Ji"
                                aria-label={`Customer name for item ${idx + 1} (optional)`}
                                className="w-full h-10 px-2.5 rounded-lg border border-slate-200 bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C]"
                              />
                            </div>
                          )}

                          <div
                            className={`${
                              hasMiddleCol ? 'col-start-4' : 'col-start-3'
                            } row-start-2 sm:col-start-auto sm:row-start-auto min-w-0`}
                          >
                            <span className="block sm:hidden text-[10px] font-bold uppercase tracking-wider text-[#64748B] mb-1">
                              Qty
                            </span>
                            <input
                              ref={(el) => setAssemblyRowInputRef(row.id, 'qty', el)}
                              type="number"
                              enterKeyHint="next"
                              min={0}
                              max={100000}
                              required={idx === 0 || trimmedItem.length > 0}
                              value={row.units}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                  e.preventDefault();
                                  if (idx < logRows.length - 1) {
                                    focusAssemblyRowField(logRows[idx + 1].id, 'item');
                                  } else {
                                    handleAddLogRow();
                                  }
                                }
                              }}
                              onChange={(e) =>
                                handleUpdateLogRow(row.id, { units: e.target.value })
                              }
                              aria-label={`Quantity for item ${idx + 1}`}
                              className="w-full h-10 px-2 rounded-lg border border-slate-200 bg-white text-sm font-mono tabular-nums text-[#0F172A] focus:outline-none focus:border-[#EA580C]"
                            />
                          </div>

                          {logRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveLogRow(row.id)}
                              aria-label={`Remove item ${idx + 1}`}
                              className={`${
                                hasMiddleCol ? 'col-start-4' : 'col-start-3'
                              } row-start-1 justify-self-end sm:col-start-auto sm:row-start-auto sm:justify-self-auto w-9 h-10 rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center cursor-pointer transition-colors shrink-0`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Solidwood Assembly 1-Click Row Stock Add / Skip per matched row */}
                        {isSolidwoodAssembly && trimmedItem.length > 0 && (
                          matchedStock ? (() => {
                            const hasRowSizes = rowStockSizeEntries.length > 0;
                            const selectedRowSizeQty =
                              hasRowSizes && selectedRowStockSize
                                ? getStockSizeQuantity(matchedStock, selectedRowStockSize)
                                : 0;
                            return (
                              <div className="ml-7 rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="font-semibold text-[#0F172A] flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">
                                      Row Stock Match:{' '}
                                      <strong className="font-bold text-[#15803D]">
                                        {matchedStock.name}
                                      </strong>
                                    </span>
                                    {matchedStock.productCode && (
                                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/90 text-[#475569] shrink-0">
                                        {matchedStock.productCode}
                                      </span>
                                    )}
                                  </span>
                                  <span
                                    className={`font-mono font-semibold tabular-nums shrink-0 ${
                                      row.addToStock && hasRowSizes && !selectedRowStockSize
                                        ? 'text-[#C2410C]'
                                        : 'text-[#475569]'
                                    }`}
                                  >
                                    {row.addToStock
                                      ? hasRowSizes
                                        ? selectedRowStockSize
                                          ? `${selectedRowStockSize}: ${selectedRowSizeQty} → ${selectedRowSizeQty + rowQty} · Row: ${matchedStock.quantity} → ${matchedStock.quantity + rowQty}`
                                          : 'Select size below'
                                        : `Row: ${matchedStock.quantity} → ${matchedStock.quantity + rowQty}`
                                      : `Row stays ${matchedStock.quantity}`}
                                  </span>
                                </div>

                                {row.addToStock && hasRowSizes && (
                                  <div className="space-y-1.5 pt-0.5">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                                      <Ruler className="w-3 h-3 text-[#EA580C]" />
                                      Size
                                      {!selectedRowStockSize && (
                                        <span className="normal-case tracking-normal font-semibold text-[#C2410C] ml-1">
                                          · pick one
                                        </span>
                                      )}
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {rowStockSizeEntries.map((entry) => {
                                        const isPicked = selectedRowStockSize === entry.label;
                                        return (
                                          <button
                                            key={entry.label}
                                            type="button"
                                            onClick={() =>
                                              handleUpdateLogRow(row.id, {
                                                addToStock: true,
                                                rowStockSize: entry.label,
                                              })
                                            }
                                            aria-pressed={isPicked}
                                            className={`min-h-[30px] px-2.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                                              isPicked
                                                ? 'bg-[#15803D] border-[#15803D] text-white shadow-xs'
                                                : 'bg-slate-50 border-slate-200/90 text-[#0F172A] hover:border-[#15803D]/60'
                                            }`}
                                          >
                                            <span
                                              className={
                                                entry.isGeneral ? 'italic font-semibold' : 'font-mono'
                                              }
                                            >
                                              {entry.label}
                                            </span>
                                            <span
                                              className={`font-mono text-[10px] tabular-nums ${
                                                isPicked ? 'text-emerald-100' : 'text-[#64748B]'
                                              }`}
                                            >
                                              ({entry.quantity})
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/75 rounded-lg">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateLogRow(row.id, { addToStock: true })
                                    }
                                    aria-pressed={row.addToStock}
                                    className={`min-h-[32px] px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                                      row.addToStock
                                        ? 'bg-[#15803D] text-white shadow-xs'
                                        : 'text-[#475569] hover:text-[#0F172A]'
                                    }`}
                                  >
                                    Add to Row Stock: Yes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateLogRow(row.id, { addToStock: false })
                                    }
                                    aria-pressed={!row.addToStock}
                                    className={`min-h-[32px] px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                                      !row.addToStock
                                        ? 'bg-[#131C26] text-white shadow-xs'
                                        : 'text-[#475569] hover:text-[#0F172A]'
                                    }`}
                                  >
                                    Skip Stock (Direct to Polish)
                                  </button>
                                </div>
                              </div>
                            );
                          })() : (
                            <p className="ml-7 text-[11px] font-medium text-[#C2410C] bg-orange-50/90 border border-orange-200/90 rounded-md px-2.5 py-1">
                              No Row Stock match — saves Assembly only without modifying Row Stock.
                            </p>
                          )
                        )}

                        {/* Polish Output Optional Row Stock Deduct + Polish Stock Add */}
                        {isPolishDivision && trimmedItem.length > 0 && (
                          <div className="ml-7 space-y-1.5">
                            {matchedStock && (() => {
                              const availableQty = Math.max(0, Math.floor(matchedStock.quantity));
                              const hasRowSizes = rowStockSizeEntries.length > 0;
                              const selectedSizeAvail =
                                hasRowSizes && selectedRowStockSize
                                  ? getStockSizeQuantity(matchedStock, selectedRowStockSize)
                                  : 0;
                              const nextQty = Math.max(0, availableQty - rowQty);
                              const actualDeduct = Math.max(0, availableQty - nextQty);
                              const nextSizeQty = Math.max(0, selectedSizeAvail - rowQty);
                              const actualSizeDeduct = Math.max(0, selectedSizeAvail - nextSizeQty);
                              const nextTotalAfterSizeDeduct = Math.max(
                                0,
                                availableQty - actualSizeDeduct
                              );
                              const isChecked = row.deductFromStock && availableQty > 0;
                              return (
                                <div
                                  className={`rounded-lg border px-2.5 py-2 transition-colors space-y-2 ${
                                    availableQty === 0
                                      ? 'border-slate-200 bg-slate-100/80 opacity-75'
                                      : isChecked
                                        ? 'border-orange-300 bg-orange-50/85'
                                        : 'border-slate-200 bg-white hover:border-orange-200'
                                  }`}
                                >
                                  <label
                                    className={`flex flex-wrap items-center justify-between gap-2 ${
                                      availableQty === 0 ? 'cursor-not-allowed' : 'cursor-pointer'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <input
                                        type="checkbox"
                                        disabled={availableQty === 0}
                                        checked={isChecked}
                                        onChange={(e) =>
                                          handleUpdateLogRow(row.id, {
                                            deductFromStock: e.target.checked,
                                          })
                                        }
                                        className="w-4 h-4 rounded border-slate-300 text-[#EA580C] accent-[#EA580C] cursor-pointer disabled:cursor-not-allowed shrink-0"
                                      />
                                      <span className="text-[11px] font-bold text-[#0F172A] flex items-center gap-1.5 min-w-0">
                                        <span className="truncate">
                                          Deduct from Row Stock
                                          <span className="font-semibold text-[#64748B]">
                                            {' '}
                                            · {matchedStock.name}
                                          </span>
                                        </span>
                                        {matchedStock.productCode && (
                                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/90 text-[#475569] shrink-0">
                                            {matchedStock.productCode}
                                          </span>
                                        )}
                                      </span>
                                    </span>
                                    <span
                                      className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                                        isChecked ? 'text-[#C2410C]' : 'text-[#475569]'
                                      }`}
                                    >
                                      {availableQty === 0
                                        ? 'Row Stock: 0 available'
                                        : isChecked
                                          ? hasRowSizes
                                            ? selectedRowStockSize
                                              ? `${selectedRowStockSize}: ${selectedSizeAvail} → ${nextSizeQty} · Total: ${nextTotalAfterSizeDeduct}`
                                              : 'Select size below'
                                            : `Row: ${availableQty} → ${nextQty} (-${actualDeduct})`
                                          : `Row Available: ${availableQty}`}
                                    </span>
                                  </label>

                                  {hasRowSizes && availableQty > 0 && (
                                    <div className="space-y-1 pt-1.5 border-t border-slate-200/70">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                                        <Ruler className="w-3 h-3 text-[#EA580C]" />
                                        Size
                                        {isChecked && !selectedRowStockSize && (
                                          <span className="normal-case tracking-normal font-semibold text-[#C2410C] ml-1">
                                            · pick one
                                          </span>
                                        )}
                                        {isChecked && selectedRowStockSize && selectedSizeAvail === 0 && (
                                          <span className="normal-case tracking-normal font-semibold text-[#B91C1C] ml-1">
                                            · 0 available in {selectedRowStockSize}
                                          </span>
                                        )}
                                      </p>
                                      <div className="flex flex-wrap gap-1.5">
                                        {rowStockSizeEntries.map((entry) => {
                                          const isPicked = selectedRowStockSize === entry.label;
                                          const isEmpty = entry.quantity <= 0;
                                          return (
                                            <button
                                              key={entry.label}
                                              type="button"
                                              disabled={isEmpty}
                                              onClick={() =>
                                                handleUpdateLogRow(row.id, {
                                                  deductFromStock: true,
                                                  rowStockSize: entry.label,
                                                })
                                              }
                                              aria-pressed={isChecked && isPicked}
                                              className={`min-h-[30px] px-2.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                                isChecked && isPicked
                                                  ? 'bg-[#EA580C] border-[#EA580C] text-white shadow-xs'
                                                  : isPicked
                                                    ? 'bg-orange-100/80 border-orange-300 text-[#9A3412]'
                                                    : 'bg-slate-50 border-slate-200/90 text-[#0F172A] hover:border-[#EA580C]/60'
                                              }`}
                                            >
                                              <span
                                                className={
                                                  entry.isGeneral
                                                    ? 'italic font-semibold'
                                                    : 'font-mono'
                                                }
                                              >
                                                {entry.label}
                                              </span>
                                              <span
                                                className={`font-mono text-[10px] tabular-nums ${
                                                  isChecked && isPicked
                                                    ? 'text-orange-100'
                                                    : 'text-[#64748B]'
                                                }`}
                                              >
                                                ({entry.quantity})
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {(() => {
                              const currentPolishQty = matchedPolishStock
                                ? Math.max(0, Math.floor(matchedPolishStock.quantity))
                                : 0;
                              const hasPolishSizes = polishStockSizeEntries.length > 0;
                              const selectedPolishSizeQty =
                                matchedPolishStock && hasPolishSizes && selectedPolishStockSize
                                  ? getStockSizeQuantity(matchedPolishStock, selectedPolishStockSize)
                                  : 0;
                              const nextPolishQty = currentPolishQty + rowQty;
                              const isPolishChecked = row.addToPolishStock;
                              return (
                                <div
                                  className={`rounded-lg border px-2.5 py-2 transition-colors space-y-2 ${
                                    isPolishChecked
                                      ? 'border-emerald-300 bg-emerald-50/85'
                                      : 'border-slate-200 bg-white hover:border-emerald-200'
                                  }`}
                                >
                                  <label className="flex flex-wrap items-center justify-between gap-2 cursor-pointer">
                                    <span className="flex items-center gap-2 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={isPolishChecked}
                                        onChange={(e) =>
                                          handleUpdateLogRow(row.id, {
                                            addToPolishStock: e.target.checked,
                                          })
                                        }
                                        className="w-4 h-4 rounded border-slate-300 text-[#15803D] accent-[#15803D] cursor-pointer shrink-0"
                                      />
                                      <span className="text-[11px] font-bold text-[#0F172A] flex items-center gap-1.5 min-w-0">
                                        <span className="truncate">
                                          Add to Polish Stock
                                          <span className="font-semibold text-[#64748B]">
                                            {matchedPolishStock
                                              ? ` · ${matchedPolishStock.name}`
                                              : ' · New item'}
                                          </span>
                                        </span>
                                        {matchedPolishStock?.productCode && (
                                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/90 text-[#475569] shrink-0">
                                            {matchedPolishStock.productCode}
                                          </span>
                                        )}
                                      </span>
                                    </span>
                                    <span
                                      className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                                        isPolishChecked && hasPolishSizes && !selectedPolishStockSize
                                          ? 'text-[#C2410C]'
                                          : isPolishChecked
                                            ? 'text-[#15803D]'
                                            : 'text-[#475569]'
                                      }`}
                                    >
                                      {matchedPolishStock
                                        ? isPolishChecked
                                          ? hasPolishSizes
                                            ? selectedPolishStockSize
                                              ? `${selectedPolishStockSize}: ${selectedPolishSizeQty} → ${selectedPolishSizeQty + rowQty} · Total: ${nextPolishQty}`
                                              : 'Select size below'
                                            : `Polish: ${currentPolishQty} → ${nextPolishQty} (+${rowQty})`
                                          : `Polish Current: ${currentPolishQty}`
                                        : isPolishChecked
                                          ? `New: 0 → ${rowQty} (+${rowQty})`
                                          : 'Optional'}
                                    </span>
                                  </label>

                                  {matchedPolishStock && hasPolishSizes && (
                                    <div className="space-y-1 pt-1.5 border-t border-slate-200/70">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                                        <Ruler className="w-3 h-3 text-[#15803D]" />
                                        Size
                                        {isPolishChecked && !selectedPolishStockSize && (
                                          <span className="normal-case tracking-normal font-semibold text-[#C2410C] ml-1">
                                            · pick one
                                          </span>
                                        )}
                                      </p>
                                      <div className="flex flex-wrap gap-1.5">
                                        {polishStockSizeEntries.map((entry) => {
                                          const isPicked = selectedPolishStockSize === entry.label;
                                          return (
                                            <button
                                              key={entry.label}
                                              type="button"
                                              onClick={() =>
                                                handleUpdateLogRow(row.id, {
                                                  addToPolishStock: true,
                                                  polishStockSize: entry.label,
                                                })
                                              }
                                              aria-pressed={isPolishChecked && isPicked}
                                              className={`min-h-[30px] px-2.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                                                isPolishChecked && isPicked
                                                  ? 'bg-[#15803D] border-[#15803D] text-white shadow-xs'
                                                  : isPicked
                                                    ? 'bg-emerald-100/80 border-emerald-300 text-[#166534]'
                                                    : 'bg-slate-50 border-slate-200/90 text-[#0F172A] hover:border-[#15803D]/60'
                                              }`}
                                            >
                                              <span
                                                className={
                                                  entry.isGeneral
                                                    ? 'italic font-semibold'
                                                    : 'font-mono'
                                                }
                                              >
                                                {entry.label}
                                              </span>
                                              <span
                                                className={`font-mono text-[10px] tabular-nums ${
                                                  isPolishChecked && isPicked
                                                    ? 'text-emerald-100'
                                                    : 'text-[#64748B]'
                                                }`}
                                              >
                                                ({entry.quantity})
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleAddLogRow}
                  className="w-full h-10 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 hover:bg-orange-50/50 hover:border-[#EA580C]/60 text-xs font-bold text-[#475569] hover:text-[#C2410C] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Another Item Row
                </button>
              </div>

              {/* Live Total Units Summary Preview */}
              <div className="rounded-lg bg-[#131C26] text-white border border-[#2A3B4D] overflow-hidden">
                <div className="grid grid-cols-2 divide-x divide-white/10">
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#F4B476] truncate">
                      Total Units
                    </span>
                    <span className="font-mono text-base font-bold text-white tabular-nums shrink-0">
                      {liveAssemblyDraftSummary.totalUnits}
                    </span>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-300 truncate">
                      Items Count
                    </span>
                    <span className="font-mono text-base font-bold text-white tabular-nums shrink-0">
                      {liveAssemblyDraftSummary.validItemCount}
                    </span>
                  </div>
                </div>
                {logManpower.trim() && Number(logManpower) > 0 && (
                  <div className="px-3.5 py-1.5 bg-white/5 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-200">
                    <span>Date Manpower ({formatDisplayDate(logDate)})</span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {formatParsedQty(Number(logManpower))}
                    </span>
                  </div>
                )}
              </div>

              {logSizeError && (
                <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C]">
                  {logSizeError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || liveAssemblyDraftSummary.validItemCount === 0}
                className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving
                  ? 'Logging...'
                  : liveAssemblyDraftSummary.validItemCount > 1
                    ? `Save ${liveAssemblyDraftSummary.validItemCount} Items`
                    : 'Save Log'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Custom Date-Range Excel/CSV & Printable A4 PDF Export */}
      {exportScope && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => {
            if (!isGeneratingPdf) setExportScope(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 sm:px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-[#0F172A] flex items-center gap-2">
                  {exportPreferredFormat === 'pdf' ? (
                    <FileText className="w-4 h-4 text-[#EA580C] shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 text-[#EA580C] shrink-0" />
                  )}
                  <span>Export Production Log</span>
                </h3>
                <p className="text-xs text-[#475569] mt-0.5 truncate">{exportScope.title}</p>
              </div>
              <button
                type="button"
                disabled={isGeneratingPdf}
                onClick={() => setExportScope(null)}
                aria-label="Close export modal"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer shrink-0 transition-colors disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {/* Quick Date Range Presets */}
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-2">
                  QUICK RANGE
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportAllDates(true)}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      exportAllDates
                        ? 'bg-[#131C26] text-white border-[#131C26]'
                        : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]'
                    }`}
                  >
                    All Dates
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const t = formatTodayDate();
                      setExportAllDates(false);
                      setExportFromDate(t);
                      setExportToDate(t);
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      !exportAllDates &&
                      exportFromDate === formatTodayDate() &&
                      exportToDate === formatTodayDate()
                        ? 'bg-[#131C26] text-white border-[#131C26]'
                        : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportAllDates(false);
                      setExportFromDate(formatOffsetDate(-6));
                      setExportToDate(formatTodayDate());
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      !exportAllDates &&
                      exportFromDate === formatOffsetDate(-6) &&
                      exportToDate === formatTodayDate()
                        ? 'bg-[#131C26] text-white border-[#131C26]'
                        : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]'
                    }`}
                  >
                    Last 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportAllDates(false);
                      setExportFromDate(formatMonthStartDate());
                      setExportToDate(formatTodayDate());
                    }}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      !exportAllDates &&
                      exportFromDate === formatMonthStartDate() &&
                      exportToDate === formatTodayDate()
                        ? 'bg-[#131C26] text-white border-[#131C26]'
                        : 'bg-white text-[#334155] border-slate-200 hover:border-[#EA580C]'
                    }`}
                  >
                    This Month
                  </button>
                </div>
              </div>

              {/* Custom From / To Date Pickers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="prod-export-from-date"
                    className="block text-xs font-bold text-[#334155] mb-1.5"
                  >
                    FROM DATE
                  </label>
                  <input
                    id="prod-export-from-date"
                    type="date"
                    value={exportFromDate}
                    onChange={(e) => {
                      setExportFromDate(e.target.value);
                      setExportAllDates(false);
                    }}
                    className={`w-full h-11 px-3 rounded-lg border text-sm font-mono tabular-nums focus:outline-none focus:bg-white focus:border-[#EA580C] ${
                      exportAllDates
                        ? 'border-slate-200 bg-slate-50/70 text-[#64748B]'
                        : 'border-slate-300 bg-white text-[#0F172A]'
                    }`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="prod-export-to-date"
                    className="block text-xs font-bold text-[#334155] mb-1.5"
                  >
                    TO DATE
                  </label>
                  <input
                    id="prod-export-to-date"
                    type="date"
                    value={exportToDate}
                    onChange={(e) => {
                      setExportToDate(e.target.value);
                      setExportAllDates(false);
                    }}
                    className={`w-full h-11 px-3 rounded-lg border text-sm font-mono tabular-nums focus:outline-none focus:bg-white focus:border-[#EA580C] ${
                      exportAllDates
                        ? 'border-slate-200 bg-slate-50/70 text-[#64748B]'
                        : 'border-slate-300 bg-white text-[#0F172A]'
                    }`}
                  />
                </div>
              </div>

              {isInvalidExportRange && (
                <p className="text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                  From Date cannot be later than To Date.
                </p>
              )}

              {/* Live Export Summary */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/90 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#475569]">Date Range</span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                    {exportAllDates
                      ? 'All Dates'
                      : `${exportFromDate ? formatDisplayDate(exportFromDate) : 'Start'} → ${
                          exportToDate ? formatDisplayDate(exportToDate) : 'End'
                        }`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#475569]">Matching Records</span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                    {exportPreview?.totalItemCount ?? 0}{' '}
                    {(exportPreview?.totalItemCount ?? 0) === 1 ? 'item' : 'items'} ·{' '}
                    {exportPreview?.uniqueDatesCount ?? 0}{' '}
                    {(exportPreview?.uniqueDatesCount ?? 0) === 1 ? 'date' : 'dates'}
                  </span>
                </div>
                {exportPreview?.categorySummary &&
                  exportPreview.categorySummary.categories.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/80">
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={exportIncludePeriodSummary}
                          onChange={(e) => setExportIncludePeriodSummary(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#EA580C] focus:ring-[#EA580C] accent-[#EA580C] cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#0F172A]">Include Period Summary</span>
                            <span className="font-mono font-bold text-[#475569] tabular-nums">
                              {exportPreview.categorySummary.totalCategoriesCount}{' '}
                              {exportPreview.categorySummary.totalCategoriesCount === 1
                                ? 'category'
                                : 'categories'}{' '}
                              · {exportPreview.categorySummary.totalUniqueItemsCount}{' '}
                              {exportPreview.categorySummary.totalUniqueItemsCount === 1
                                ? 'model'
                                : 'models'}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#64748B] leading-snug mt-0.5">
                            Compact category breakdown for items with Qty &gt; 1 in the selected period.
                          </p>
                        </div>
                      </label>
                    </div>
                  )}
                {exportPreview?.outputBenchmark &&
                  exportPreview.outputBenchmark.entities.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/80">
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={exportIncludeOutputDaySummary}
                          onChange={(e) => setExportIncludeOutputDaySummary(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#EA580C] focus:ring-[#EA580C] accent-[#EA580C] cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#0F172A]">
                              Include Low / High Output Day Summary
                            </span>
                            <span className="font-mono font-bold text-[#475569] tabular-nums">
                              {exportPreview.outputBenchmark.entities.length === 1
                                ? `Avg ${formatParsedQty(
                                    exportPreview.outputBenchmark.entities[0].benchmark
                                      .averageDayTotal
                                  )}/day · ${exportPreview.outputBenchmark.totalLowDays} less · ${
                                    exportPreview.outputBenchmark.totalHighDays
                                  } high`
                                : `${exportPreview.outputBenchmark.totalLowDays} less · ${exportPreview.outputBenchmark.totalHighDays} high`}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#64748B] leading-snug mt-0.5">
                            Optional PDF summary highlighting Less Work (&lt;50% avg) &amp; High
                            Work (&ge;140% avg) dates.
                          </p>
                        </div>
                      </label>
                    </div>
                  )}
                {exportPreview?.hasAnyProject && (
                  <div className="pt-2 border-t border-slate-200/80">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={exportIncludeProject}
                        onChange={(e) => setExportIncludeProject(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#EA580C] focus:ring-[#EA580C] accent-[#EA580C] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#0F172A]">Include Project / Site</span>
                          <span className="font-mono font-bold text-[#475569] tabular-nums">
                            {exportPreview.projectNames.length}{' '}
                            {exportPreview.projectNames.length === 1 ? 'project' : 'projects'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] leading-snug mt-0.5">
                          Auto-enabled when projects exist. Shows Project in date/shift header when
                          uniform, or a compact PROJECT / SITE column when mixed (PDF).
                        </p>
                      </div>
                    </label>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#334155]">Grand Total Quantity</span>
                  <span className="font-mono text-sm font-bold text-[#C2410C] tabular-nums">
                    {formatParsedQty(exportPreview?.totalQty ?? 0)}
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] pt-1 leading-snug">
                  Includes report header, date &amp; shift-separated blocks (Sr., ITEM / NOTE, SIZE,
                  QTY + totals),{' '}
                  {exportIncludePeriodSummary &&
                  exportPreview?.categorySummary &&
                  exportPreview.categorySummary.categories.length > 0
                    ? 'Category-wise Period Summary, '
                    : ''}
                  {exportIncludeOutputDaySummary &&
                  exportPreview?.outputBenchmark &&
                  exportPreview.outputBenchmark.entities.length > 0
                    ? 'Low/High Output Day Summary (PDF), '
                    : ''}
                  {exportIncludeProject && exportPreview?.hasAnyProject
                    ? 'Project / Site (PDF), '
                    : ''}
                  &amp; Grand Total in printable A4 PDF and Excel (.csv).
                </p>
              </div>
            </div>

            <div className="px-5 sm:px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isGeneratingPdf}
                onClick={() => setExportScope(null)}
                className="min-h-[44px] px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={
                    isInvalidExportRange ||
                    !exportPreview ||
                    exportPreview.totalItemCount === 0 ||
                    isGeneratingPdf
                  }
                  onClick={handleConfirmExportCsv}
                  className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap ${
                    exportPreferredFormat === 'csv'
                      ? 'bg-[#EA580C] hover:bg-[#C2410C] text-white'
                      : 'border border-slate-300 bg-white hover:bg-slate-100 text-[#0F172A]'
                  }`}
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Export Excel (.csv)</span>
                </button>
                <button
                  type="button"
                  disabled={
                    isInvalidExportRange ||
                    !exportPreview ||
                    exportPreview.totalItemCount === 0 ||
                    isGeneratingPdf
                  }
                  onClick={handleConfirmExportPdf}
                  className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap ${
                    exportPreferredFormat === 'pdf'
                      ? 'bg-[#EA580C] hover:bg-[#C2410C] text-white'
                      : 'bg-[#131C26] hover:bg-[#1E2D3D] text-white'
                  }`}
                >
                  {isGeneratingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 shrink-0" />
                  )}
                  <span>{isGeneratingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
