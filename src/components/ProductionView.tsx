import React, { useEffect, useMemo, useState } from 'react';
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
  Download,
  FileText,
  Loader2,
  Calculator,
} from 'lucide-react';
import {
  addAssemblyLog,
  addMachine,
  addMachineNote,
  addSolidwoodAssemblyLogWithStockSync,
  addWorker,
  deleteAssemblyLog,
  deleteMachineNote,
  deleteMachineWithNotes,
  deleteWorkerWithLogs,
  updateMachineNote,
} from '../firebase';
import {
  canManageProduction,
  formatTodayDate,
  type AssemblyLog,
  type FactorySession,
  type MachineDivision,
  type MachineItem,
  type MachineNote,
  type MachineType,
  type ProductionDivision,
  type StockItem,
  type WorkerItem,
} from '../types';
import {
  buildProductionExportReport,
  downloadProductionCsv,
  formatParsedQty,
  parseNoteQuantities,
  sumMachineNotesQuantities,
  type ProductionExportScope,
} from '../utils/productionExport';
import { downloadProductionPdf } from '../utils/productionPdfExport';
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
  const [noteText, setNoteText] = useState('');
  const [expandedNoteDates, setExpandedNoteDates] = useState<Record<string, boolean>>({});

  // Add Worker Modal
  const [showAddWorker, setShowAddWorker] = useState(false);
  const [workerName, setWorkerName] = useState('');
  const [workerRoleNote, setWorkerRoleNote] = useState('');

  // Add Assembly Log Modal
  const [showLogModal, setShowLogModal] = useState(false);
  const [logDate, setLogDate] = useState(formatTodayDate());
  const [logUnits, setLogUnits] = useState('1');
  const [logBreakdown, setLogBreakdown] = useState('');
  const [addToMatchingStock, setAddToMatchingStock] = useState(true);
  const [expandedLogDates, setExpandedLogDates] = useState<Record<string, boolean>>({});
  const [selectedSummaryDate, setSelectedSummaryDate] = useState<string>(() =>
    formatYesterdayDate()
  );

  // Custom Date-Range Excel/CSV & A4 PDF Export Modal
  const [exportScope, setExportScope] = useState<ProductionExportScope | null>(null);
  const [exportPreferredFormat, setExportPreferredFormat] = useState<'csv' | 'pdf'>('csv');
  const [exportAllDates, setExportAllDates] = useState(true);
  const [exportFromDate, setExportFromDate] = useState(() => formatMonthStartDate());
  const [exportToDate, setExportToDate] = useState(() => formatTodayDate());
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const [saving, setSaving] = useState(false);

  const canEdit = canManageProduction(session.role);

  useEffect(() => {
    setShowAddMachine(false);
    setShowNoteModal(false);
    setEditingNote(null);
    setShowAddWorker(false);
    setShowLogModal(false);
    setExportScope(null);
    setExpandedNoteDates({});
    setExpandedLogDates({});
    setSelectedSummaryDate(formatYesterdayDate());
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

  // Division-level summary metrics for the 3 main division cards
  const divisionStats = useMemo(() => {
    const compute = (div: ProductionDivision) => {
      const divMachines = div === 'Cushion' ? [] : machines.filter((m) => m.division === div);
      const divMachineIds = new Set(divMachines.map((m) => m.id));
      const divNotesCount =
        div === 'Cushion' ? 0 : machineNotes.filter((n) => divMachineIds.has(n.machineId)).length;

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
    };
  }, [machines, machineNotes, workers, assemblyLogs]);

  // Scoped lists for the currently selected division
  const divisionMachines = useMemo(() => {
    if (!activeDivision || activeDivision === 'Cushion') return [];
    return machines.filter((m) => m.division === activeDivision);
  }, [machines, activeDivision]);

  const divisionMachineNotesCount = useMemo(() => {
    const ids = new Set(divisionMachines.map((m) => m.id));
    return machineNotes.filter((n) => ids.has(n.machineId)).length;
  }, [divisionMachines, machineNotes]);

  const divisionWorkers = useMemo(() => {
    if (!activeDivision) return [];
    return workers.filter((w) => w.division === activeDivision);
  }, [workers, activeDivision]);

  const divisionAssemblyUnits = useMemo(() => {
    const ids = new Set(divisionWorkers.map((w) => w.id));
    return assemblyLogs
      .filter((l) => ids.has(l.workerId))
      .reduce((sum, l) => sum + l.units, 0);
  }, [divisionWorkers, assemblyLogs]);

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

  const yesterdayIsoDate = formatYesterdayDate();
  const todayIsoDate = formatTodayDate();

  const selectedDateAssemblyUnits = useMemo(() => {
    const match = divisionAssemblyDateTotals.find((row) => row.date === selectedSummaryDate);
    return match ? match.totalUnits : 0;
  }, [divisionAssemblyDateTotals, selectedSummaryDate]);

  const latestAssemblyDateRow = divisionAssemblyDateTotals[0] || null;

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) || null,
    [machines, selectedMachineId]
  );

  const currentMachineNotes = useMemo(
    () => machineNotes.filter((n) => n.machineId === selectedMachineId),
    [machineNotes, selectedMachineId]
  );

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
        entries: MachineNote[];
      }
    >();

    currentMachineNotes.forEach((n) => {
      const dateKey = n.date || 'Unknown Date';
      const parsed = parseNoteQuantities(n.note);
      const countForNote = Math.max(1, parsed.lines.length);
      const existing = groups.get(dateKey);
      if (existing) {
        existing.lineCount += countForNote;
        existing.dayTotalQty = Math.round((existing.dayTotalQty + parsed.totalQty) * 1000) / 1000;
        existing.matchedLineCount += parsed.matchedLineCount;
        existing.hasParsedQty = existing.hasParsedQty || parsed.hasParsedQty;
        existing.entries.push(n);
      } else {
        groups.set(dateKey, {
          date: dateKey,
          displayDate: formatDisplayDate(dateKey),
          lineCount: countForNote,
          dayTotalQty: parsed.totalQty,
          matchedLineCount: parsed.matchedLineCount,
          hasParsedQty: parsed.hasParsedQty,
          entries: [n],
        });
      }
    });

    return Array.from(groups.values())
      .map((group) => ({
        ...group,
        entries: [...group.entries].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
        ),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [currentMachineNotes]);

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
    const filename = downloadProductionCsv(exportPreview, exportScope.filenameSlug, {
      allDates: exportAllDates,
      fromDate: exportFromDate,
      toDate: exportToDate,
    });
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
      const filename = await downloadProductionPdf(exportPreview, exportScope.filenameSlug, {
        allDates: exportAllDates,
        fromDate: exportFromDate,
        toDate: exportToDate,
      });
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

  const workerLogsByDate = useMemo(() => {
    const groups = new Map<
      string,
      {
        date: string;
        displayDate: string;
        totalUnits: number;
        entries: AssemblyLog[];
      }
    >();

    currentWorkerLogs.forEach((log) => {
      const dateKey = log.date || 'Unknown Date';
      const existing = groups.get(dateKey);
      if (existing) {
        existing.totalUnits += log.units;
        existing.entries.push(log);
      } else {
        groups.set(dateKey, {
          date: dateKey,
          displayDate: formatDisplayDate(dateKey),
          totalUnits: log.units,
          entries: [log],
        });
      }
    });

    return Array.from(groups.values())
      .map((group) => ({
        ...group,
        entries: [...group.entries].sort(
          (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
        ),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [currentWorkerLogs]);

  const toggleDateGroup = (dateKey: string) => {
    setExpandedLogDates((prev) => ({
      ...prev,
      [dateKey]: !prev[dateKey],
    }));
  };

  const isSolidwoodAssembly =
    activeDivision === 'Solidwood' || selectedWorker?.division === 'Solidwood';

  const matchedSolidwoodStockItem = useMemo(() => {
    if (!isSolidwoodAssembly) return null;
    const normalized = logBreakdown.trim().toLowerCase();
    if (!normalized) return null;
    return stockItems.find((item) => item.name.trim().toLowerCase() === normalized) || null;
  }, [isSolidwoodAssembly, logBreakdown, stockItems]);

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
    if (division === 'Cushion') {
      // Cushion has ONLY Assembly (no Machine / Operator)
      setSubView('assembly');
    } else {
      setSubView('division-home');
    }
  };

  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireEdit()) return;
    if (!machName.trim()) return;
    if (!activeDivision || activeDivision === 'Cushion') return;
    const targetDivision: MachineDivision = activeDivision;
    setSaving(true);
    try {
      await addMachine(uid, machName, machType, machDesc, targetDivision);
      setMachName('');
      setMachDesc('');
      setMachType('Machine');
      setShowAddMachine(false);
      onSuccess(`${machType} added to ${targetDivision}.`);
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

  const openAddNote = () => {
    if (!requireEdit()) return;
    setEditingNote(null);
    setNoteDate(formatTodayDate());
    setNoteText('* ');
    setShowNoteModal(true);
  };

  const openEditNote = (n: MachineNote) => {
    if (!requireEdit()) return;
    setEditingNote(n);
    setNoteDate(n.date);
    setNoteText(n.note);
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
    if (trimmedBefore.length > 0 && noteText.length + 3 <= 500) {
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

    // Close modal immediately and reset inputs
    setShowNoteModal(false);
    setEditingNote(null);
    setNoteText('');

    setSaving(true);
    try {
      if (targetEditing) {
        await updateMachineNote(targetEditing.id, targetDate, cleanedNote);
        onSuccess('Note updated.');
      } else {
        await addMachineNote(uid, targetMachineId, targetDate, cleanedNote);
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
      onSuccess(`${activeDivision} assembly worker added.`);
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

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!requireEdit() || !selectedWorkerId || !logBreakdown.trim()) return;
    const trimmedName = logBreakdown.trim();
    const parsedUnits = Math.max(0, parseInt(logUnits, 10) || 0);
    const submitDate = logDate;
    const submitWorkerId = selectedWorkerId;
    const workerDivision = selectedWorker?.division || activeDivision;
    const workerLabel = selectedWorker?.name || '';
    const shouldAddToStock = addToMatchingStock;

    // Close modal immediately and reset inputs
    setShowLogModal(false);
    setLogDate(formatTodayDate());
    setLogUnits('1');
    setLogBreakdown('');
    setAddToMatchingStock(true);

    setSaving(true);
    try {
      if (workerDivision === 'Solidwood') {
        const normalized = trimmedName.toLowerCase();
        const matchedStock =
          stockItems.find((item) => item.name.trim().toLowerCase() === normalized) || null;

        if (matchedStock && parsedUnits > 0 && shouldAddToStock) {
          const syncResult = await addSolidwoodAssemblyLogWithStockSync(
            uid,
            submitWorkerId,
            workerLabel,
            submitDate,
            parsedUnits,
            trimmedName,
            matchedStock,
            session.email
          );
          onSuccess(
            `Assembly logged & Stock updated: +${syncResult.addedQty} added to "${matchedStock.name}" (${syncResult.previousQty} → ${syncResult.newQty} units).`
          );
          return;
        }

        await addAssemblyLog(uid, submitWorkerId, submitDate, parsedUnits, trimmedName);

        if (matchedStock && !shouldAddToStock) {
          onSuccess(
            `Assembly logged for "${trimmedName}" (${parsedUnits} units) · Skipped Stock (Direct to Polish).`
          );
        } else if (!matchedStock) {
          onNotice(
            'Assembly Saved · No Stock Match',
            `Logged "${trimmedName}" (${parsedUnits} units). No matching item named "${trimmedName}" was found in Stock Inventory — stock quantities were not modified.`
          );
        } else {
          onSuccess('Assembly output logged.');
        }
        return;
      }

      await addAssemblyLog(uid, submitWorkerId, submitDate, parsedUnits, trimmedName);
      onSuccess('Assembly output logged.');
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
    if (subView === 'machine-notes') {
      setSelectedMachineId(null);
      setSubView('machines');
    } else if (subView === 'worker-logs') {
      setSelectedWorkerId(null);
      setSubView('assembly');
    } else if (subView === 'machines') {
      setSubView('division-home');
    } else if (subView === 'assembly') {
      if (activeDivision === 'Cushion') {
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
              {subView === 'division-home' && `${activeDivision} Production`}
              {subView === 'machines' && `${activeDivision} · Machine / Operator`}
              {subView === 'machine-notes' && (selectedMachine?.name || 'Notes')}
              {subView === 'assembly' && `${activeDivision} · Assembly`}
              {subView === 'worker-logs' && (selectedWorker?.name || 'Worker Output')}
            </h1>
            <p className="text-xs text-[#475569] truncate mt-0.5">
              {subView === 'divisions' && 'Select a production division'}
              {subView === 'division-home' &&
                `Manage machines, operators, and assembly for ${activeDivision}`}
              {subView === 'machines' &&
                `${divisionMachines.length} registered machines & operators in ${activeDivision}`}
              {subView === 'machine-notes' &&
                `${activeDivision || ''} · ${selectedMachine?.type || ''} · Date-wise production notes`}
              {subView === 'assembly' &&
                `${divisionWorkers.length} assembly worker${divisionWorkers.length === 1 ? '' : 's'} in ${activeDivision}`}
              {subView === 'worker-logs' &&
                `${activeDivision || ''} · Date-wise output & item breakdown`}
            </p>
          </div>
        </div>

        {/* Contextual Actions (Custom Date-Range Export Excel .csv + Download PDF + Primary Add/Log) */}
        <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2 shrink-0">
          {subView === 'divisions' &&
            renderExportButtons({
              title: 'All Production Units (Machines & Assembly)',
              filenameSlug: 'All-Production-Logs',
              mode: 'all-production',
            })}

          {subView === 'division-home' &&
            activeDivision &&
            renderExportButtons({
              title: `${activeDivision} Unit · All Machines & Assembly`,
              filenameSlug: `${activeDivision}-Production`,
              mode: 'division-all',
              division: activeDivision,
            })}

          {subView === 'machines' && activeDivision && activeDivision !== 'Cushion' && (
            <>
              {renderExportButtons({
                title: `${activeDivision} · All Machines & Operators`,
                filenameSlug: `${activeDivision}-Machines`,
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
                title: `${selectedMachine.name} · ${selectedMachine.division} (${selectedMachine.type})`,
                filenameSlug: `${selectedMachine.division}-${selectedMachine.name}`,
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
                title: `${activeDivision} · All Assembly Workers`,
                filenameSlug: `${activeDivision}-Assembly`,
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
                title: `${selectedWorker.name} · ${selectedWorker.division} (Assembly)`,
                filenameSlug: `${selectedWorker.division}-${selectedWorker.name}`,
                mode: 'single-worker',
                division: selectedWorker.division,
                workerId: selectedWorker.id,
              })}
              <button
                type="button"
                onClick={() => {
                  if (!requireEdit()) return;
                  setLogDate(formatTodayDate());
                  setLogUnits('1');
                  setLogBreakdown('');
                  setAddToMatchingStock(true);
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

      {/* LEVEL 1: PRODUCTION MAIN SCREEN — 3 DIVISION CARDS */}
      {subView === 'divisions' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {/* 1. Particle */}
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
                Particle
              </h2>
              <p className="text-xs sm:text-sm text-[#475569] mt-1 leading-relaxed">
                Machine / Operator &amp; Assembly floor logs for Particle board production
              </p>
            </div>

            <div className="pt-3.5 border-t border-slate-200/80 flex items-end justify-between gap-2">
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] leading-none">
                  {divisionStats.Particle.unitsLogged}
                </p>
                <p className="text-[11px] font-medium text-[#64748B] mt-1">Units logged</p>
              </div>
              <div className="text-right text-[11px] font-mono tabular-nums space-y-0.5">
                <p className="font-semibold text-[#C2410C]">
                  {divisionStats.Particle.machinesCount} Machines · {divisionStats.Particle.notesCount} Notes
                </p>
                <p className="font-semibold text-[#15803D]">
                  {divisionStats.Particle.workersCount} Assembly Workers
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

            <div className="pt-3.5 border-t border-slate-200/80 flex items-end justify-between gap-2">
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] leading-none">
                  {divisionStats.Solidwood.unitsLogged}
                </p>
                <p className="text-[11px] font-medium text-[#64748B] mt-1">Units logged</p>
              </div>
              <div className="text-right text-[11px] font-mono tabular-nums space-y-0.5">
                <p className="font-semibold text-[#C2410C]">
                  {divisionStats.Solidwood.machinesCount} Machines · {divisionStats.Solidwood.notesCount} Notes
                </p>
                <p className="font-semibold text-[#15803D]">
                  {divisionStats.Solidwood.workersCount} Assembly Workers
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
                <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A] leading-none">
                  {divisionStats.Cushion.unitsLogged}
                </p>
                <p className="text-[11px] font-medium text-[#64748B] mt-1">Units logged</p>
              </div>
              <div className="text-right text-[11px] font-mono tabular-nums space-y-0.5">
                <p className="font-semibold text-[#64748B]">Assembly Module Only</p>
                <p className="font-semibold text-[#15803D]">
                  {divisionStats.Cushion.workersCount} Workers Active
                </p>
              </div>
            </div>
          </button>
        </div>
      )}

      {/* LEVEL 2 (Particle & Solidwood): Two Sub-Module Cards */}
      {subView === 'division-home' && activeDivision && activeDivision !== 'Cushion' && (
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
                  Manage {activeDivision} machines, operators, and date-wise work notes
                </p>
                <p className="text-xs font-semibold text-[#C2410C] mt-3 font-mono tabular-nums">
                  {divisionMachines.length} Entries · {divisionMachineNotesCount} Notes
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
                  Track {activeDivision} assembly workers, daily unit output &amp; item breakdowns
                </p>
                <p className="text-xs font-semibold text-[#15803D] mt-3 font-mono tabular-nums">
                  {divisionWorkers.length} Workers · {divisionAssemblyUnits} Units Logged
                </p>
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-slate-100/85 border border-slate-200 group-hover:bg-[#131C26] group-hover:border-[#131C26] text-[#475569] group-hover:text-[#F4B476] flex items-center justify-center shrink-0 transition-colors">
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* MACHINE / OPERATOR LIST (Scoped to Particle or Solidwood) */}
      {subView === 'machines' && activeDivision && activeDivision !== 'Cushion' && (
        <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
          {divisionMachines.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-[#0F172A]">
                No machines or operators in {activeDivision} yet
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                Tap &ldquo;+ Add&rdquo; to register a {activeDivision} machine or operator.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {divisionMachines.map((m) => {
                const mNotes = machineNotes.filter((n) => n.machineId === m.id);
                const count = mNotes.length;
                const qtySummary = sumMachineNotesQuantities(mNotes);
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
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#0F172A] truncate">
                            {m.name}
                          </span>
                          <span className="text-xs font-medium text-[#64748B]">· {m.type}</span>
                        </div>
                        <p className="text-xs text-[#475569] truncate mt-0.5 font-mono tabular-nums">
                          {m.description || 'No description'} · {count} note{count === 1 ? '' : 's'}
                          {qtySummary.hasParsedQty && (
                            <span className="text-[#C2410C] font-bold">
                              {' '}
                              · Qty: {formatParsedQty(qtySummary.totalQty)}
                            </span>
                          )}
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
      )}

      {/* MACHINE / OPERATOR DATE-WISE NOTES */}
      {subView === 'machine-notes' && selectedMachine && (
        <div className="space-y-4">
          {selectedMachine.description && (
            <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl px-4 py-3 text-xs text-[#475569] shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <span className="font-semibold text-[#0F172A]">Description:</span>{' '}
              {selectedMachine.description}
            </div>
          )}

          {/* Machine Previous Day Total Summary Card */}
          {machineNotesByDate.length > 0 && (
            <div className="bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-white border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-4 sm:p-5 shadow-[0_14px_30px_-16px_rgba(15,23,42,0.5)] flex items-center justify-between gap-4">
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
                </div>
                <p className="text-xs text-slate-300 mt-1.5">
                  {previousDayMachineSummary.group
                    ? previousDayMachineSummary.group.hasParsedQty
                      ? `${previousDayMachineSummary.group.matchedLineCount} parsed ${
                          previousDayMachineSummary.group.matchedLineCount === 1 ? 'line' : 'lines'
                        } · ${previousDayMachineSummary.group.lineCount} ${
                          previousDayMachineSummary.group.lineCount === 1 ? 'item' : 'items'
                        } logged on ${previousDayMachineSummary.displayDate}`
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
                  Day Total
                </p>
              </div>
            </div>
          )}

          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {machineNotesByDate.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">No date-wise notes yet</p>
                <p className="text-xs text-[#64748B] mt-1">
                  Tap &ldquo;+ Add&rdquo; to log daily items, quantities, or maintenance notes.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {machineNotesByDate.map((group) => {
                  const isExpanded = Boolean(expandedNoteDates[group.date]);
                  const entryLabel = `${group.entries.length} ${
                    group.entries.length === 1 ? 'entry' : 'entries'
                  }`;
                  const itemLabel = `${group.lineCount} ${
                    group.lineCount === 1 ? 'item' : 'items'
                  }`;
                  return (
                    <div key={group.date}>
                      <button
                        type="button"
                        onClick={() => toggleNoteDateGroup(group.date)}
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
                            <div className="flex items-center gap-2">
                              <Calendar className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                              <span className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                                {group.displayDate}
                              </span>
                            </div>
                            <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
                              {entryLabel} · {itemLabel}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 flex flex-col items-end gap-1">
                          {group.hasParsedQty && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-orange-50/90 border border-orange-200/90 text-[#C2410C] font-mono text-xs sm:text-sm font-bold tabular-nums whitespace-nowrap">
                              Day Total: {formatParsedQty(group.dayTotalQty)}
                            </span>
                          )}
                          <p className="text-[11px] font-semibold text-[#475569]">
                            {isExpanded ? 'Hide entries' : 'View entries'}
                          </p>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-200/80 bg-slate-50/75 divide-y divide-slate-200/80">
                          {group.entries.map((n) => {
                            const entryParsed = parseNoteQuantities(n.note);
                            return (
                              <div
                                key={n.id}
                                className="pl-12 sm:pl-14 pr-4 sm:pr-5 py-3.5 hover:bg-white/85 transition-colors flex items-start justify-between gap-3"
                              >
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <p className="text-sm text-[#0F172A] whitespace-pre-wrap break-words leading-relaxed">
                                    {n.note}
                                  </p>
                                  {entryParsed.hasParsedQty && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[#334155] font-mono text-[11px] font-bold tabular-nums">
                                        <Calculator className="w-3 h-3 text-[#EA580C]" />
                                        {group.entries.length > 1 ? 'Entry Qty:' : 'Parsed Qty:'}{' '}
                                        {formatParsedQty(entryParsed.totalQty)}
                                      </span>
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
                            <div className="pl-12 sm:pl-14 pr-4 sm:pr-5 py-2.5 bg-white/90 flex items-center justify-between gap-3">
                              <span className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                                <Calculator className="w-3.5 h-3.5 text-[#EA580C]" />
                                Day Total ({group.displayDate})
                                <span className="font-mono font-normal text-[#64748B] tabular-nums">
                                  · {group.matchedLineCount}{' '}
                                  {group.matchedLineCount === 1 ? 'line' : 'lines'}
                                </span>
                              </span>
                              <span className="font-mono text-sm font-bold text-[#C2410C] tabular-nums">
                                {formatParsedQty(group.dayTotalQty)}
                              </span>
                            </div>
                          )}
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

      {/* ASSEMBLY WORKERS LIST (Scoped to Particle, Solidwood, or Cushion) */}
      {subView === 'assembly' && activeDivision && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="relative overflow-hidden bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-white border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-4 sm:p-5 shadow-[0_14px_30px_-16px_rgba(15,23,42,0.5)] flex flex-col justify-between">
              <p className="text-xs font-semibold text-[#F4B476] uppercase tracking-wide">
                Total Output ({activeDivision})
              </p>
              <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums mt-1 text-white">
                {divisionAssemblyUnits}
              </p>
              <p className="text-xs text-slate-300 mt-1">Units produced</p>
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

          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {divisionWorkers.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">
                  No assembly workers in {activeDivision} yet
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Tap &ldquo;+ Add&rdquo; to add a {activeDivision} assembly worker.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {divisionWorkers.map((w) => {
                  const logs = assemblyLogs.filter((l) => l.workerId === w.id);
                  const totalUnits = logs.reduce((s, l) => s + l.units, 0);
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
                            {totalUnits} units · {logs.length} entries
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
          <div className="grid grid-cols-2 gap-3.5">
            <div className="bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-white border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-5 shadow-[0_14px_30px_-16px_rgba(15,23,42,0.5)]">
              <p className="text-xs font-semibold text-[#F4B476] uppercase tracking-wide">
                Total Output
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-1.5 text-white">
                {workerTotalOutput}
              </p>
              <p className="text-xs text-slate-300 mt-1">Units produced</p>
            </div>
            <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
              <p className="text-xs font-semibold text-[#64748B] uppercase tracking-wide">
                Total Entries
              </p>
              <p className="text-3xl font-bold text-[#0F172A] font-mono tabular-nums mt-1.5">
                {currentWorkerLogs.length}
              </p>
              <p className="text-xs text-[#475569] mt-1">Logged days/records</p>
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
                            <div className="flex items-center gap-2">
                              <Calendar className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                              <span className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                                {group.displayDate}
                              </span>
                            </div>
                            <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
                              {entryCountLabel}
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
                          {group.entries.map((log) => (
                            <div
                              key={log.id}
                              className="pl-12 sm:pl-14 pr-4 sm:pr-5 py-3 hover:bg-white/85 transition-colors flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#0F172A] break-words">
                                  {log.itemBreakdown}
                                </p>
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
      {showAddMachine && activeDivision && activeDivision !== 'Cushion' && (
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
                  Division: {activeDivision}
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
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0F172A]">
                {editingNote ? 'Edit Note' : 'Add Date-Wise Note'}
              </h3>
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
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

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-[#334155]">
                    ITEM / QUANTITY NOTE *
                  </label>
                  <span className="text-[11px] text-[#64748B]">Press Enter for auto * bullet</span>
                </div>
                <textarea
                  rows={5}
                  required
                  maxLength={500}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  onKeyDown={handleNoteKeyDown}
                  placeholder={'* Chair legs drilled = 94\n* Side patti = 9'}
                  className="w-full p-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] resize-none"
                />

                {/* Live Preview Bar: Current Entry Total & Items Count */}
                <div className="mt-2.5 rounded-lg bg-[#131C26] border border-[#2A3B4D] text-white overflow-hidden shadow-xs">
                  <div className="grid grid-cols-2 divide-x divide-white/15">
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#F4B476] flex items-center gap-1.5 min-w-0">
                        <Calculator className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Current Entry Total</span>
                      </span>
                      <span className="font-mono text-base font-bold text-white tabular-nums shrink-0">
                        {formatParsedQty(liveNoteParsed.totalQty)}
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
                          </strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex items-center justify-end gap-2">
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
                  Add Assembly Worker
                </h3>
                <p className="text-xs text-[#15803D] font-semibold mt-0.5">
                  Division: {activeDivision}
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
                  WORKER NAME *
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
                    activeDivision === 'Cushion'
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

      {/* MODAL: Log Assembly Output */}
      {showLogModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowLogModal(false)}
        >
          <form
            onSubmit={handleSaveLog}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/80 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0F172A]">
                Log Assembly Output
              </h3>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">DATE *</label>
                  <input
                    type="date"
                    required
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-slate-200 bg-slate-50/85 text-sm font-mono text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    UNITS PRODUCED *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    required
                    value={logUnits}
                    onChange={(e) => setLogUnits(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-slate-200 bg-slate-50/85 text-sm font-mono tabular-nums text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  {isSolidwoodAssembly ? 'ITEM NAME (SOLIDWOOD ASSEMBLY) *' : 'ITEM / CHAIR BREAKDOWN *'}
                </label>
                {isSolidwoodAssembly ? (
                  <>
                    <input
                      type="text"
                      required
                      maxLength={300}
                      list="solidwood-stock-item-names"
                      value={logBreakdown}
                      onChange={(e) => setLogBreakdown(e.target.value)}
                      placeholder="e.g. Royal Sofa"
                      className="w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                    />
                    <datalist id="solidwood-stock-item-names">
                      {stockItems.map((item) => (
                        <option key={item.id} value={item.name} />
                      ))}
                    </datalist>
                    {logBreakdown.trim().length > 0 && (
                      matchedSolidwoodStockItem ? (
                        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/85 p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#0F172A] truncate">
                              Stock Match:{' '}
                              <strong className="font-bold text-[#15803D]">
                                {matchedSolidwoodStockItem.name}
                              </strong>
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums shrink-0">
                              Current: {matchedSolidwoodStockItem.quantity}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/80 rounded-lg">
                            <button
                              type="button"
                              onClick={() => setAddToMatchingStock(true)}
                              aria-pressed={addToMatchingStock}
                              className={`min-h-[38px] px-2.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                                addToMatchingStock
                                  ? 'bg-[#15803D] text-white shadow-xs'
                                  : 'text-[#475569] hover:text-[#0F172A]'
                              }`}
                            >
                              Add to Stock: Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddToMatchingStock(false)}
                              aria-pressed={!addToMatchingStock}
                              className={`min-h-[38px] px-2.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                                !addToMatchingStock
                                  ? 'bg-[#131C26] text-white shadow-xs'
                                  : 'text-[#475569] hover:text-[#0F172A]'
                              }`}
                            >
                              Skip Stock (Direct to Polish)
                            </button>
                          </div>

                          {addToMatchingStock ? (
                            <p className="text-xs font-medium text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-2.5 py-1.5">
                              Stock will increase:{' '}
                              <span className="font-mono font-bold tabular-nums">
                                {matchedSolidwoodStockItem.quantity} →{' '}
                                {matchedSolidwoodStockItem.quantity +
                                  Math.max(0, parseInt(logUnits, 10) || 0)}
                              </span>{' '}
                              units on save.
                            </p>
                          ) : (
                            <p className="text-xs font-medium text-[#334155] bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5">
                              Direct to Polish — Assembly will be logged, and Stock Inventory will
                              stay at{' '}
                              <span className="font-mono font-bold tabular-nums">
                                {matchedSolidwoodStockItem.quantity}
                              </span>{' '}
                              units.
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs font-medium text-[#C2410C] bg-orange-50/90 border border-orange-200/90 rounded-lg px-3 py-2">
                          No matching item found in Stock Inventory — this assembly entry will save
                          without modifying stock.
                        </p>
                      )
                    )}
                  </>
                ) : (
                  <textarea
                    rows={3}
                    required
                    maxLength={300}
                    value={logBreakdown}
                    onChange={(e) => setLogBreakdown(e.target.value)}
                    placeholder={
                      activeDivision === 'Cushion'
                        ? 'e.g. 4 Velvet Sofa Cushions, 6 Dining Chair Seats'
                        : 'e.g. 4 Dining Chairs, 2 Accent Chairs'
                    }
                    className="w-full p-3.5 rounded-lg border border-slate-200 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] resize-none"
                  />
                )}
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Logging...' : 'Save Log'}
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
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#334155]">Grand Total Quantity</span>
                  <span className="font-mono text-sm font-bold text-[#C2410C] tabular-nums">
                    {formatParsedQty(exportPreview?.totalQty ?? 0)}
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B] pt-1 leading-snug">
                  Includes report header, date-grouped blocks (Sr., ITEM / NOTE, QTY + Day Total
                  &amp; item counts), Day-wise Summary &amp; Grand Total in both Excel (.csv) and
                  printable A4 PDF.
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
