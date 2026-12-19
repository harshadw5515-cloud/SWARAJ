import {
  getDivisionLabel,
  getSpecialParticleMachineKind,
  PANEL_SHIFT_OPTIONS,
  type AssemblyLog,
  type MachineItem,
  type MachineNote,
  type PanelShift,
  type ProductionDivision,
  type WorkerItem,
} from '../types';

export const EDGE_BANDING_SUB_MACHINES = ['JADE-340', 'KDT-665J', 'Machine 3'] as const;
export type EdgeBandingSubMachine = (typeof EDGE_BANDING_SUB_MACHINES)[number];

export interface EdgeBandingMachineBreakdown {
  byMachine: Record<EdgeBandingSubMachine, number>;
  unassignedQty: number;
  totalQty: number;
  hasMachineBreakdown: boolean;
}

export interface ParsedNoteLine {
  rawLine: string;
  cleanLine: string;
  parsedQty: number | null;
}

export interface ParsedNoteSummary {
  lines: ParsedNoteLine[];
  totalQty: number;
  matchedLineCount: number;
  hasParsedQty: boolean;
}

/**
 * Formats an ISO date string (YYYY-MM-DD) into DD-MM-YYYY for UI display.
 */
export function formatProductionDisplayDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate || '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * Formats an ISO date string (YYYY-MM-DD) into DD/MM/YYYY for CSV report headers and date blocks.
 */
export function formatProductionSlashDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate || '';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Formats parsed numeric quantities cleanly (integers stay integers; decimals trim trailing zeros).
 */
export function formatParsedQty(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

const LINE_PROJECT_TAG_REGEX = /\[\s*(?:project|site)\s*:\s*([^\]]+)\]/i;

/**
 * Normalizes a Site / Project name so it can be safely stored inside an optional line tag.
 */
export function sanitizeProjectTagValue(raw: string): string {
  return (raw || '')
    .replace(/[[\]\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 100);
}

/**
 * Formats an optional `[Project: <name>]` tag, returning empty string when blank.
 */
export function formatProjectTag(raw: string): string {
  const clean = sanitizeProjectTagValue(raw);
  return clean ? `[Project: ${clean}]` : '';
}

/**
 * Extracts an optional `[Project: <name>]` or `[Site: <name>]` tag from a note line
 * and returns the cleaned line without the tag.
 */
export function extractProjectTagFromLine(rawLine: string): {
  cleanLine: string;
  project?: string;
} {
  const text = rawLine || '';
  const match = LINE_PROJECT_TAG_REGEX.exec(text);
  if (!match) {
    return { cleanLine: text };
  }
  const project = sanitizeProjectTagValue(match[1]);
  const cleanLine = text
    .replace(/\[\s*(?:project|site)\s*:\s*[^\]]+\]/gi, ' ')
    .replace(/\|\s*(?==|$)/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return project ? { cleanLine, project } : { cleanLine };
}

function summarizeProjectsForLines(lines: Array<{ project?: string }>): {
  projectNames: string[];
  hasAnyProject: boolean;
  hasMixedProjects: boolean;
  uniformProject?: string;
} {
  const projectNames: string[] = [];
  let hasBlankLine = false;
  for (const l of lines) {
    const p = (l.project || '').trim();
    if (!p) {
      hasBlankLine = true;
      continue;
    }
    if (!projectNames.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
      projectNames.push(p);
    }
  }
  const hasAnyProject = projectNames.length > 0;
  const hasMixedProjects =
    projectNames.length > 1 || (projectNames.length === 1 && hasBlankLine);
  const uniformProject =
    projectNames.length === 1 && !hasBlankLine ? projectNames[0] : undefined;
  return {
    projectNames,
    hasAnyProject,
    hasMixedProjects,
    ...(uniformProject ? { uniformProject } : {}),
  };
}

/**
 * Parses numeric values placed after `=` in a single note line (e.g., "= 94", "=94", "= 9", "= 12.5").
 * Sums all `= <number>` occurrences on the line and returns null if none are found.
 */
export function parseLineEqualsQty(line: string): number | null {
  const stripped = extractProjectTagFromLine(line).cleanLine;
  const regex = /=\s*(\d+(?:\.\d+)?)/g;
  let match: RegExpExecArray | null;
  let sum = 0;
  let found = false;

  while ((match = regex.exec(stripped)) !== null) {
    const num = Number(match[1]);
    if (Number.isFinite(num)) {
      sum += num;
      found = true;
    }
  }

  return found ? Math.round(sum * 1000) / 1000 : null;
}

/**
 * Parses a multi-line machine/production note and computes per-line quantities and total quantity.
 */
export function parseNoteQuantities(noteText: string): ParsedNoteSummary {
  const rawLines = (noteText || '').split(/\r?\n/);
  const lines: ParsedNoteLine[] = [];
  let totalQty = 0;
  let matchedLineCount = 0;

  for (const rawLine of rawLines) {
    const cleanLine = rawLine.replace(/^\s*\*\s*/, '').trim();
    if (!cleanLine) continue;

    const parsedQty = parseLineEqualsQty(cleanLine);
    if (parsedQty !== null) {
      totalQty += parsedQty;
      matchedLineCount += 1;
    }

    lines.push({
      rawLine,
      cleanLine,
      parsedQty,
    });
  }

  return {
    lines,
    totalQty: Math.round(totalQty * 1000) / 1000,
    matchedLineCount,
    hasParsedQty: matchedLineCount > 0,
  };
}

/**
 * Computes combined parsed quantity summary across multiple MachineNote entries (e.g. a full day).
 */
export function sumMachineNotesQuantities(notes: MachineNote[]): {
  totalQty: number;
  matchedLineCount: number;
  hasParsedQty: boolean;
} {
  let totalQty = 0;
  let matchedLineCount = 0;

  for (const n of notes) {
    const parsed = parseNoteQuantities(n.note);
    totalQty += parsed.totalQty;
    matchedLineCount += parsed.matchedLineCount;
  }

  return {
    totalQty: Math.round(totalQty * 1000) / 1000,
    matchedLineCount,
    hasParsedQty: matchedLineCount > 0,
  };
}

/**
 * Extracts `JADE-340`, `KDT-665J`, or `Machine 3` from the start of an Edge Banding note line.
 * Supports both new names ("JADE-340 | ...", "KDT-665J = 85") and legacy prefixes ("Machine 1", "Machine 2", "M1", "M2", "EB 3").
 */
export function parseEdgeBandingSubMachine(line: string): EdgeBandingSubMachine | null {
  const cleaned = (line || '').replace(/^\s*\*\s*/, '').trim();
  if (!cleaned) return null;

  if (/^(?:edge\s*banding\s*[-:|/]?\s*)?jade[\s\-_]*340(?=$|[\s|:\-=,/])/i.test(cleaned)) {
    return 'JADE-340';
  }
  if (/^(?:edge\s*banding\s*[-:|/]?\s*)?kdt[\s\-_]*665\s*j(?=$|[\s|:\-=,/])/i.test(cleaned)) {
    return 'KDT-665J';
  }

  const match = /^(?:edge\s*banding\s*[-:|/]?\s*)?(?:machine\s*|eb\s*|m)([123])(?=$|[\s|:\-=,/])/i.exec(
    cleaned
  );
  if (!match) return null;
  if (match[1] === '1') return 'JADE-340';
  if (match[1] === '2') return 'KDT-665J';
  if (match[1] === '3') return 'Machine 3';
  return null;
}

/**
 * Normalizes legacy `Machine 1` / `Machine 2` prefixes in Edge Banding lines to `JADE-340` / `KDT-665J`
 * while keeping `Machine 3` and any item details intact.
 */
export function normalizeEdgeBandingLineDisplay(line: string): string {
  const trimmed = (line || '').trim();
  if (!trimmed) return '';
  if (/^(?:edge\s*banding\s*[-:|/]?\s*)?(?:machine\s*|eb\s*|m)1(?=$|[\s|:\-=,/])/i.test(trimmed)) {
    return trimmed.replace(
      /^(?:edge\s*banding\s*[-:|/]?\s*)?(?:machine\s*|eb\s*|m)1/i,
      'JADE-340'
    );
  }
  if (/^(?:edge\s*banding\s*[-:|/]?\s*)?(?:machine\s*|eb\s*|m)2(?=$|[\s|:\-=,/])/i.test(trimmed)) {
    return trimmed.replace(
      /^(?:edge\s*banding\s*[-:|/]?\s*)?(?:machine\s*|eb\s*|m)2/i,
      'KDT-665J'
    );
  }
  return trimmed;
}

function roundQty(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function createEmptyEdgeBandingBreakdown(): EdgeBandingMachineBreakdown {
  return {
    byMachine: {
      'JADE-340': 0,
      'KDT-665J': 0,
      'Machine 3': 0,
    },
    unassignedQty: 0,
    totalQty: 0,
    hasMachineBreakdown: false,
  };
}

/**
 * Computes separate Running Meter totals for Machine 1, Machine 2, and Machine 3 plus combined total.
 */
export function summarizeEdgeBandingLines(
  lines: Array<{ text: string; qty: number | null }>
): EdgeBandingMachineBreakdown {
  const result = createEmptyEdgeBandingBreakdown();

  for (const line of lines) {
    const subMachine = parseEdgeBandingSubMachine(line.text);
    const qty = typeof line.qty === 'number' && Number.isFinite(line.qty) ? line.qty : 0;

    if (subMachine) {
      result.hasMachineBreakdown = true;
      result.byMachine[subMachine] = roundQty(result.byMachine[subMachine] + qty);
      result.totalQty = roundQty(result.totalQty + qty);
    } else if (line.qty !== null && Number.isFinite(line.qty)) {
      result.unassignedQty = roundQty(result.unassignedQty + qty);
      result.totalQty = roundQty(result.totalQty + qty);
    }
  }

  return result;
}

/**
 * Aggregates Edge Banding Machine 1 / 2 / 3 Running Meter breakdown across multiple MachineNote docs.
 */
export function summarizeEdgeBandingNotes(notes: MachineNote[]): EdgeBandingMachineBreakdown {
  const flatLines: Array<{ text: string; qty: number | null }> = [];
  for (const n of notes) {
    const parsed = parseNoteQuantities(n.note);
    for (const line of parsed.lines) {
      flatLines.push({ text: line.cleanLine, qty: line.parsedQty });
    }
  }
  return summarizeEdgeBandingLines(flatLines);
}

export function mergeEdgeBandingBreakdowns(
  breakdowns: Array<EdgeBandingMachineBreakdown | null | undefined>
): EdgeBandingMachineBreakdown {
  const merged = createEmptyEdgeBandingBreakdown();
  for (const b of breakdowns) {
    if (!b) continue;
    if (b.hasMachineBreakdown) merged.hasMachineBreakdown = true;
    for (const key of EDGE_BANDING_SUB_MACHINES) {
      merged.byMachine[key] = roundQty(merged.byMachine[key] + b.byMachine[key]);
    }
    merged.unassignedQty = roundQty(merged.unassignedQty + b.unassignedQty);
    merged.totalQty = roundQty(merged.totalQty + b.totalQty);
  }
  return merged;
}

export function formatEdgeBandingBreakdownInline(
  breakdown: EdgeBandingMachineBreakdown
): string {
  const parts = EDGE_BANDING_SUB_MACHINES.map(
    (m) => `${m}: ${formatParsedQty(breakdown.byMachine[m])} R.Mtr`
  );
  if (breakdown.unassignedQty > 0) {
    parts.push(`Other: ${formatParsedQty(breakdown.unassignedQty)} R.Mtr`);
  }
  return parts.join(' | ');
}

export function formatShiftBreakdownInline(
  shiftTotals: Array<{ shift: PanelShift; qty: number }>,
  isEdgeBanding = false
): string {
  const suffix = isEdgeBanding ? ' R.Mtr' : '';
  return shiftTotals
    .map((entry) => `${entry.shift}: ${formatParsedQty(entry.qty)}${suffix}`)
    .join(' | ');
}

export interface ProductionExportItemLine {
  sr: number;
  itemNote: string;
  size?: string;
  polish?: string;
  customerName?: string;
  shift?: PanelShift;
  project?: string;
  qty: number | null;
}

export interface ProductionShiftSubBlock {
  shift?: PanelShift;
  shiftLabel: string;
  operatorNames: string[];
  projectNames: string[];
  hasMixedProjects: boolean;
  uniformProject?: string;
  lines: ProductionExportItemLine[];
  entriesCount: number;
  subtotalQty: number;
  hasAnyQty: boolean;
  edgeBandingBreakdown: EdgeBandingMachineBreakdown | null;
}

export interface ProductionDateBlock {
  isoDate: string;
  displayDate: string;
  unit: string;
  category: string;
  isAssemblyBlock: boolean;
  isPolishBlock: boolean;
  isCushionBlock: boolean;
  isEdgeBandingBlock: boolean;
  hasSizeColumn: boolean;
  hasCustomerColumn: boolean;
  edgeBandingBreakdown: EdgeBandingMachineBreakdown | null;
  dayManpower: number | null;
  machineOrOperator: string;
  operatorNames: string[];
  projectNames: string[];
  hasAnyProject: boolean;
  hasMixedProjects: boolean;
  uniformProject?: string;
  shifts: PanelShift[];
  shiftTotals: Array<{ shift: PanelShift; qty: number }>;
  shiftBlocks: ProductionShiftSubBlock[];
  lines: ProductionExportItemLine[];
  dayTotal: number;
  hasAnyQty: boolean;
}

export interface ProductionExportReportMetadata {
  unitLabel: string;
  sectionLabel: string;
  entityNameLabel: string;
  dateRangeLabel: string;
  isMultiEntity: boolean;
  includeUnitInBlockHeader: boolean;
}

export interface ProductionEntityGroup {
  entityKey: string;
  unit: string;
  category: string;
  machineOrOperator: string;
  isEdgeBandingGroup: boolean;
  edgeBandingBreakdown: EdgeBandingMachineBreakdown | null;
  blocks: ProductionDateBlock[];
  totalItemsCount: number;
  totalQty: number;
  hasAnyQty: boolean;
}

export interface ProductionDailySummaryRow {
  isoDate: string;
  displayDate: string;
  itemsCount: number;
  dayTotal: number;
  hasAnyQty: boolean;
}

export interface ProductionCategorySummaryItem {
  key: string;
  displayName: string;
  entriesCount: number;
  totalQty: number;
}

export interface ProductionCategorySummaryGroup {
  category: string;
  items: ProductionCategorySummaryItem[];
  uniqueItemsCount: number;
  entriesCount: number;
  totalQty: number;
}

export interface ProductionCategoryPeriodSummary {
  categories: ProductionCategorySummaryGroup[];
  totalCategoriesCount: number;
  totalUniqueItemsCount: number;
  totalEntriesCount: number;
  totalQty: number;
}

export const LOW_OUTPUT_DAY_RATIO = 0.5;
export const HIGH_OUTPUT_DAY_RATIO = 1.4;

export type DailyOutputLevel = 'low' | 'normal' | 'high';

export interface DailyOutputDayEval {
  isoDate: string;
  displayDate: string;
  qty: number;
  pctOfAvg: number;
  level: DailyOutputLevel;
}

export interface DailyOutputBenchmark {
  daysCount: number;
  totalQty: number;
  averageDayTotal: number;
  lowThreshold: number;
  highThreshold: number;
  byDate: Record<string, DailyOutputDayEval>;
  lowDays: DailyOutputDayEval[];
  highDays: DailyOutputDayEval[];
}

export interface EntityOutputBenchmark {
  entityKey: string;
  unit: string;
  category: string;
  machineOrOperator: string;
  isEdgeBanding: boolean;
  benchmark: DailyOutputBenchmark;
}

export interface ProductionOutputBenchmarkSummary {
  entities: EntityOutputBenchmark[];
  totalLowDays: number;
  totalHighDays: number;
}

export interface ProductionExportReport {
  metadata: ProductionExportReportMetadata;
  blocks: ProductionDateBlock[];
  entityGroups: ProductionEntityGroup[];
  dailySummary: ProductionDailySummaryRow[];
  edgeBandingSummary: EdgeBandingMachineBreakdown | null;
  categorySummary: ProductionCategoryPeriodSummary | null;
  outputBenchmark: ProductionOutputBenchmarkSummary | null;
  hasAnyProject: boolean;
  projectNames: string[];
  totalItemCount: number;
  uniqueDatesCount: number;
  totalQty: number;
  hasAnyQty: boolean;
}

export interface ProductionExportScope {
  title: string;
  filenameSlug: string;
  mode:
    | 'single-machine'
    | 'division-machines'
    | 'single-worker'
    | 'division-assembly'
    | 'division-all'
    | 'all-production';
  division?: ProductionDivision;
  machineId?: string;
  workerId?: string;
}

export interface DateRangeFilter {
  allDates: boolean;
  fromDate: string;
  toDate: string;
}

function isIsoDateInRange(isoDate: string, filter: DateRangeFilter): boolean {
  if (filter.allDates) return true;
  const d = (isoDate || '').trim();
  if (!d) return false;
  if (filter.fromDate && d < filter.fromDate) return false;
  if (filter.toDate && d > filter.toDate) return false;
  return true;
}

function resolveReportMetadata(params: {
  scope: ProductionExportScope;
  filter: DateRangeFilter;
  machineMap: Map<string, MachineItem>;
  workerMap: Map<string, WorkerItem>;
  firstIsoDate: string | null;
  lastIsoDate: string | null;
}): ProductionExportReportMetadata {
  const { scope, filter, machineMap, workerMap, firstIsoDate, lastIsoDate } = params;

  const selectedMachine = scope.machineId ? machineMap.get(scope.machineId) : undefined;
  const selectedWorker = scope.workerId ? workerMap.get(scope.workerId) : undefined;

  let unitLabel = 'All (Panel Processing / Solidwood / Cushion / Polish)';
  if (scope.mode === 'single-machine' && selectedMachine) {
    unitLabel = getDivisionLabel(selectedMachine.division);
  } else if (scope.mode === 'single-worker' && selectedWorker) {
    unitLabel = getDivisionLabel(selectedWorker.division);
  } else if (scope.division) {
    unitLabel = getDivisionLabel(scope.division);
  }

  let sectionLabel = 'All';
  if (scope.mode === 'single-machine' || scope.mode === 'division-machines') {
    sectionLabel = 'Machine / Operator';
  } else if (scope.mode === 'single-worker' || scope.mode === 'division-assembly') {
    const targetDiv =
      scope.mode === 'single-worker' ? selectedWorker?.division || scope.division : scope.division;
    sectionLabel = targetDiv === 'Polish' ? 'Polish' : 'Assembly';
  }

  let entityNameLabel = 'All';
  if (scope.mode === 'single-machine' && selectedMachine) {
    entityNameLabel = selectedMachine.name;
  } else if (scope.mode === 'single-worker' && selectedWorker) {
    entityNameLabel = selectedWorker.name;
  }

  let dateRangeLabel: string;
  if (filter.allDates) {
    if (firstIsoDate && lastIsoDate) {
      dateRangeLabel = `${formatProductionSlashDate(firstIsoDate)} to ${formatProductionSlashDate(
        lastIsoDate
      )} (All Dates)`;
    } else {
      dateRangeLabel = 'All Dates';
    }
  } else {
    const fromLabel = filter.fromDate
      ? formatProductionSlashDate(filter.fromDate)
      : firstIsoDate
        ? formatProductionSlashDate(firstIsoDate)
        : 'Start';
    const toLabel = filter.toDate
      ? formatProductionSlashDate(filter.toDate)
      : lastIsoDate
        ? formatProductionSlashDate(lastIsoDate)
        : 'End';
    dateRangeLabel = `${fromLabel} to ${toLabel}`;
  }

  const isMultiEntity = scope.mode !== 'single-machine' && scope.mode !== 'single-worker';
  const includeUnitInBlockHeader = scope.mode === 'all-production';

  return {
    unitLabel,
    sectionLabel,
    entityNameLabel,
    dateRangeLabel,
    isMultiEntity,
    includeUnitInBlockHeader,
  };
}

/**
 * Strips trailing `= <number>` (including surrounding spaces and trailing unit text right after `=`)
 * from an item/note line so CSV `ITEM / NOTE` shows only the item description and dimensions.
 */
export function stripEqualsQtyFromItemNote(line: string): string {
  const cleaned = (line || '').replace(/^\s*\*\s*/, '').trim();
  if (!cleaned) return '';

  const matches = cleaned.match(/=\s*\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) {
    return cleaned;
  }

  let stripped: string;
  if (matches.length === 1) {
    stripped = cleaned.replace(/\s*=\s*\d+(?:\.\d+)?[^=]*$/, '').trim();
    if (stripped === cleaned) {
      stripped = cleaned.replace(/\s*=\s*\d+(?:\.\d+)?/, '').replace(/\s{2,}/g, ' ').trim();
    }
  } else {
    stripped = cleaned
      .replace(/\s*=\s*\d+(?:\.\d+)?/g, '')
      .replace(/\s+,/g, ',')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return stripped || cleaned;
}

const MACHINE_DIMENSION_REGEX =
  /(^|[\s|(/,;:-])((\d+(?:\.\d+)?)\s*(['"]?)\s*[xX\u00D7*]\s*(\d+(?:\.\d+)?)\s*(['"]?)(?:\s*[xX\u00D7*]\s*(\d+(?:\.\d+)?)\s*(['"]?))?)(?=$|[\s|)/,;:-]|\b(?:mm|cm|ft|in|mtr)\b)/i;

/**
 * Splits dimension tokens (e.g. "4 x 8", "8x6", "8 x 4") out of machine note lines into a dedicated
 * `size` column and strips trailing/standalone `Sheets Cut` text so `ITEM / NOTE` stays concise.
 */
export function splitMachineNoteSizeAndCleanText(rawLine: string): {
  itemNote: string;
  size?: string;
} {
  let working = (rawLine || '')
    .replace(/^\s*\*\s*/, '')
    .replace(/\bsheets?\s*cut\b/gi, ' ')
    .trim();

  let extractedSize: string | undefined;
  const match = MACHINE_DIMENSION_REGEX.exec(working);
  if (match) {
    const p1 = `${match[3]}${match[4] || ''}`;
    const p2 = `${match[5]}${match[6] || ''}`;
    const p3 = match[7] ? `${match[7]}${match[8] || ''}` : '';
    extractedSize = p3 ? `${p1} x ${p2} x ${p3}` : `${p1} x ${p2}`;

    const dimStart = match.index + match[1].length;
    const dimEnd = dimStart + match[2].length;
    working = `${working.slice(0, dimStart)} ${working.slice(dimEnd)}`;
  }

  working = working.replace(/\(\s*\)/g, ' ');

  const cleanSegments = working
    .split('|')
    .map((seg) =>
      seg
        .replace(/^[\s\-/:,;]+|[\s\-/:,;]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim()
    )
    .filter(Boolean);

  const cleanedText = cleanSegments.join(' | ');
  return {
    itemNote: cleanedText || '-',
    ...(extractedSize ? { size: extractedSize } : {}),
  };
}

/**
 * Builds a clean, date-grouped production report ready for Excel (.csv) export.
 */
export function buildProductionExportReport(params: {
  scope: ProductionExportScope;
  filter: DateRangeFilter;
  machines: MachineItem[];
  machineNotes: MachineNote[];
  workers: WorkerItem[];
  assemblyLogs: AssemblyLog[];
}): ProductionExportReport {
  const { scope, filter, machines, machineNotes, workers, assemblyLogs } = params;

  const includeMachines =
    scope.mode === 'single-machine' ||
    scope.mode === 'division-machines' ||
    scope.mode === 'division-all' ||
    scope.mode === 'all-production';

  const includeAssembly =
    scope.mode === 'single-worker' ||
    scope.mode === 'division-assembly' ||
    scope.mode === 'division-all' ||
    scope.mode === 'all-production';

  const machineMap = new Map<string, MachineItem>();
  machines.forEach((m) => machineMap.set(m.id, m));

  const workerMap = new Map<string, WorkerItem>();
  workers.forEach((w) => workerMap.set(w.id, w));

  interface GroupedBucket {
    entityKey: string;
    isoDate: string;
    unit: string;
    category: string;
    machineOrOperator: string;
    isEdgeBanding: boolean;
    isCushion: boolean;
    operatorNames: string[];
    shiftsSet: Set<PanelShift>;
    shiftQtyMap: Map<PanelShift, number>;
    dayManpower: number | null;
    dayManpowerUpdatedAtMs: number;
    lines: {
      itemNote: string;
      size?: string;
      polish?: string;
      customerName?: string;
      shift?: PanelShift;
      operatorName?: string;
      project?: string;
      qty: number | null;
    }[];
    dayTotal: number;
    hasAnyQty: boolean;
  }

  const buckets = new Map<string, GroupedBucket>();

  if (includeMachines) {
    const filteredNotes = machineNotes
      .filter((note) => {
        const machine = machineMap.get(note.machineId);
        if (!machine) return false;
        if (scope.mode === 'single-machine' && machine.id !== scope.machineId) return false;
        if (
          (scope.mode === 'division-machines' || scope.mode === 'division-all') &&
          scope.division &&
          machine.division !== scope.division
        ) {
          return false;
        }
        return isIsoDateInRange(note.date, filter);
      })
      .sort((a, b) => {
        const dateCmp = a.date.localeCompare(b.date);
        if (dateCmp !== 0) return dateCmp;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });

    for (const note of filteredNotes) {
      const machine = machineMap.get(note.machineId);
      if (!machine) continue;

      const parsed = parseNoteQuantities(note.note);
      const isEdgeBanding = getSpecialParticleMachineKind(machine) === 'edge-banding';
      const entityKey = `M|${machine.division}|${machine.id}`;
      const bucketKey = `${entityKey}|${note.date}`;
      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          entityKey,
          isoDate: note.date,
          unit: getDivisionLabel(machine.division),
          category: machine.type,
          machineOrOperator: machine.name,
          isEdgeBanding,
          isCushion: false,
          operatorNames: [],
          shiftsSet: new Set<PanelShift>(),
          shiftQtyMap: new Map<PanelShift, number>(),
          dayManpower: null,
          dayManpowerUpdatedAtMs: -1,
          lines: [],
          dayTotal: 0,
          hasAnyQty: false,
        };
        buckets.set(bucketKey, bucket);
      }

      const cleanOperator = (note.operatorName || '').trim();
      if (
        cleanOperator &&
        !bucket.operatorNames.some((existing) => existing.toLowerCase() === cleanOperator.toLowerCase())
      ) {
        bucket.operatorNames.push(cleanOperator);
      }

      if (note.shift) {
        bucket.shiftsSet.add(note.shift);
      }

      const noteLevelProject = sanitizeProjectTagValue(note.project || '');

      if (parsed.lines.length === 0) {
        const extracted = extractProjectTagFromLine(note.note);
        const lineProject = extracted.project || noteLevelProject;
        const fallbackText = stripEqualsQtyFromItemNote(extracted.cleanLine);
        if (fallbackText) {
          if (isEdgeBanding) {
            bucket.lines.push({
              itemNote: normalizeEdgeBandingLineDisplay(fallbackText),
              ...(note.shift ? { shift: note.shift } : {}),
              ...(cleanOperator ? { operatorName: cleanOperator } : {}),
              ...(lineProject ? { project: lineProject } : {}),
              qty: null,
            });
          } else {
            const { itemNote, size } = splitMachineNoteSizeAndCleanText(fallbackText);
            bucket.lines.push({
              itemNote,
              ...(size ? { size } : {}),
              ...(note.shift ? { shift: note.shift } : {}),
              ...(cleanOperator ? { operatorName: cleanOperator } : {}),
              ...(lineProject ? { project: lineProject } : {}),
              qty: null,
            });
          }
        }
      } else {
        for (const line of parsed.lines) {
          const extracted = extractProjectTagFromLine(line.cleanLine);
          const lineProject = extracted.project || noteLevelProject;
          const strippedNote = stripEqualsQtyFromItemNote(extracted.cleanLine);
          if (isEdgeBanding) {
            bucket.lines.push({
              itemNote: normalizeEdgeBandingLineDisplay(strippedNote),
              ...(note.shift ? { shift: note.shift } : {}),
              ...(cleanOperator ? { operatorName: cleanOperator } : {}),
              ...(lineProject ? { project: lineProject } : {}),
              qty: line.parsedQty,
            });
          } else {
            const { itemNote, size } = splitMachineNoteSizeAndCleanText(strippedNote);
            bucket.lines.push({
              itemNote,
              ...(size ? { size } : {}),
              ...(note.shift ? { shift: note.shift } : {}),
              ...(cleanOperator ? { operatorName: cleanOperator } : {}),
              ...(lineProject ? { project: lineProject } : {}),
              qty: line.parsedQty,
            });
          }
          if (line.parsedQty !== null) {
            bucket.dayTotal += line.parsedQty;
            bucket.hasAnyQty = true;
            if (note.shift) {
              bucket.shiftQtyMap.set(
                note.shift,
                roundQty((bucket.shiftQtyMap.get(note.shift) ?? 0) + line.parsedQty)
              );
            }
          }
        }
      }
    }
  }

  if (includeAssembly) {
    const filteredLogs = assemblyLogs
      .filter((log) => {
        const worker = workerMap.get(log.workerId);
        if (!worker) return false;
        if (scope.mode === 'single-worker' && worker.id !== scope.workerId) return false;
        if (
          (scope.mode === 'division-assembly' || scope.mode === 'division-all') &&
          scope.division &&
          worker.division !== scope.division
        ) {
          return false;
        }
        return isIsoDateInRange(log.date, filter);
      })
      .sort((a, b) => {
        const dateCmp = a.date.localeCompare(b.date);
        if (dateCmp !== 0) return dateCmp;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });

    for (const log of filteredLogs) {
      const worker = workerMap.get(log.workerId);
      if (!worker) continue;

      const entityKey = `A|${worker.division}|${worker.id}`;
      const bucketKey = `${entityKey}|${log.date}`;
      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          entityKey,
          isoDate: log.date,
          unit: getDivisionLabel(worker.division),
          category: worker.division === 'Polish' ? 'Polish' : 'Assembly',
          machineOrOperator: worker.name,
          isEdgeBanding: false,
          isCushion: worker.division === 'Cushion',
          operatorNames: [],
          shiftsSet: new Set<PanelShift>(),
          shiftQtyMap: new Map<PanelShift, number>(),
          dayManpower: null,
          dayManpowerUpdatedAtMs: -1,
          lines: [],
          dayTotal: 0,
          hasAnyQty: false,
        };
        buckets.set(bucketKey, bucket);
      }

      if (typeof log.manpower === 'number' && Number.isFinite(log.manpower) && log.manpower > 0) {
        const updatedMs = log.updatedAt instanceof Date ? log.updatedAt.getTime() : 0;
        if (bucket.dayManpower === null || updatedMs >= bucket.dayManpowerUpdatedAtMs) {
          bucket.dayManpower = log.manpower;
          bucket.dayManpowerUpdatedAtMs = updatedMs;
        }
      }

      const qty = Number.isFinite(log.units) ? log.units : 0;
      const cleanBreakdown = stripEqualsQtyFromItemNote(log.itemBreakdown || '');
      const cleanSize = (log.size || '').trim();
      const cleanPolish = worker.division === 'Polish' ? (log.polish || '').trim() : '';
      const cleanCustomerName =
        worker.division === 'Cushion' ? (log.customerName || '').trim() : '';
      if (log.shift) {
        bucket.shiftsSet.add(log.shift);
        bucket.shiftQtyMap.set(
          log.shift,
          roundQty((bucket.shiftQtyMap.get(log.shift) ?? 0) + qty)
        );
      }
      bucket.lines.push({
        itemNote: cleanBreakdown || (worker.division === 'Polish' ? 'Polish Output' : 'Assembly Output'),
        ...(cleanSize ? { size: cleanSize } : {}),
        ...(cleanPolish ? { polish: cleanPolish } : {}),
        ...(cleanCustomerName ? { customerName: cleanCustomerName } : {}),
        ...(log.shift ? { shift: log.shift } : {}),
        qty,
      });
      bucket.dayTotal += qty;
      bucket.hasAnyQty = true;
    }
  }

  const isMultiEntity = scope.mode !== 'single-machine' && scope.mode !== 'single-worker';

  const sortedBuckets = Array.from(buckets.values())
    .filter((b) => b.lines.length > 0)
    .sort((a, b) => {
      if (isMultiEntity) {
        const unitCmp = a.unit.localeCompare(b.unit);
        if (unitCmp !== 0) return unitCmp;
        const aIsWorkerCat = a.category === 'Assembly' || a.category === 'Polish';
        const bIsWorkerCat = b.category === 'Assembly' || b.category === 'Polish';
        const sectionCmp = (aIsWorkerCat ? 1 : 0) - (bIsWorkerCat ? 1 : 0);
        if (sectionCmp !== 0) return sectionCmp;
        const nameCmp = a.machineOrOperator.localeCompare(b.machineOrOperator, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        if (nameCmp !== 0) return nameCmp;
        const keyCmp = a.entityKey.localeCompare(b.entityKey);
        if (keyCmp !== 0) return keyCmp;
        return a.isoDate.localeCompare(b.isoDate);
      }
      return a.isoDate.localeCompare(b.isoDate);
    });

  const blocks: ProductionDateBlock[] = [];
  const entityGroupMap = new Map<string, ProductionEntityGroup>();
  const dailySummaryMap = new Map<string, ProductionDailySummaryRow>();
  let totalItemCount = 0;
  let totalQty = 0;
  let hasAnyQty = false;

  for (const bucket of sortedBuckets) {
    const roundedDayTotal = Math.round(bucket.dayTotal * 1000) / 1000;
    if (bucket.hasAnyQty) {
      totalQty += roundedDayTotal;
      hasAnyQty = true;
    }

    const numberedLines: ProductionExportItemLine[] = bucket.lines.map((line, index) => ({
      sr: index + 1,
      itemNote: line.itemNote,
      ...(line.size ? { size: line.size } : {}),
      ...(line.polish ? { polish: line.polish } : {}),
      ...(line.customerName ? { customerName: line.customerName } : {}),
      ...(line.shift ? { shift: line.shift } : {}),
      ...(line.project ? { project: line.project } : {}),
      qty: line.qty,
    }));

    const displayDate = formatProductionSlashDate(bucket.isoDate);
    totalItemCount += numberedLines.length;

    const existingSummary = dailySummaryMap.get(bucket.isoDate);
    if (existingSummary) {
      existingSummary.itemsCount += numberedLines.length;
      if (bucket.hasAnyQty) {
        existingSummary.dayTotal =
          Math.round((existingSummary.dayTotal + roundedDayTotal) * 1000) / 1000;
        existingSummary.hasAnyQty = true;
      }
    } else {
      dailySummaryMap.set(bucket.isoDate, {
        isoDate: bucket.isoDate,
        displayDate,
        itemsCount: numberedLines.length,
        dayTotal: bucket.hasAnyQty ? roundedDayTotal : 0,
        hasAnyQty: bucket.hasAnyQty,
      });
    }

    const edgeBandingBreakdown = bucket.isEdgeBanding
      ? summarizeEdgeBandingLines(
          numberedLines.map((line) => ({ text: line.itemNote, qty: line.qty }))
        )
      : null;

    const shifts = PANEL_SHIFT_OPTIONS.filter((opt) => bucket.shiftsSet.has(opt));
    const shiftTotals = shifts.map((shift) => ({
      shift,
      qty: roundQty(bucket.shiftQtyMap.get(shift) ?? 0),
    }));

    // Build separate per-shift sub-blocks (keeping each shift's own operators & rows cleanly grouped)
    const rawShiftMap = new Map<string, typeof bucket.lines>();
    for (const rawLine of bucket.lines) {
      const sKey = rawLine.shift ?? '__none__';
      const arr = rawShiftMap.get(sKey);
      if (arr) {
        arr.push(rawLine);
      } else {
        rawShiftMap.set(sKey, [rawLine]);
      }
    }
    const orderedShiftKeys: string[] = [
      ...PANEL_SHIFT_OPTIONS.filter((opt) => rawShiftMap.has(opt)),
      ...(rawShiftMap.has('__none__') ? ['__none__'] : []),
    ];
    const shiftBlocks: ProductionShiftSubBlock[] = orderedShiftKeys.map((sKey) => {
      const sLines = rawShiftMap.get(sKey) || [];
      const sOps: string[] = [];
      let sQty = 0;
      let sHasQty = false;
      for (const l of sLines) {
        const op = (l.operatorName || '').trim();
        if (op && !sOps.some((existing) => existing.toLowerCase() === op.toLowerCase())) {
          sOps.push(op);
        }
        if (l.qty !== null && Number.isFinite(l.qty)) {
          sQty += l.qty;
          sHasQty = true;
        }
      }
      const numberedShiftLines: ProductionExportItemLine[] = sLines.map((l, idx) => ({
        sr: idx + 1,
        itemNote: l.itemNote,
        ...(l.size ? { size: l.size } : {}),
        ...(l.polish ? { polish: l.polish } : {}),
        ...(l.customerName ? { customerName: l.customerName } : {}),
        ...(l.shift ? { shift: l.shift } : {}),
        ...(l.project ? { project: l.project } : {}),
        qty: l.qty,
      }));
      const shiftProjSummary = summarizeProjectsForLines(numberedShiftLines);
      const sEbBreakdown = bucket.isEdgeBanding
        ? summarizeEdgeBandingLines(
            numberedShiftLines.map((l) => ({ text: l.itemNote, qty: l.qty }))
          )
        : null;
      const shiftVal = sKey === '__none__' ? undefined : (sKey as PanelShift);
      return {
        ...(shiftVal ? { shift: shiftVal } : {}),
        shiftLabel: shiftVal || 'Regular',
        operatorNames: sOps,
        projectNames: shiftProjSummary.projectNames,
        hasMixedProjects: shiftProjSummary.hasMixedProjects,
        ...(shiftProjSummary.uniformProject ? { uniformProject: shiftProjSummary.uniformProject } : {}),
        lines: numberedShiftLines,
        entriesCount: numberedShiftLines.length,
        subtotalQty: roundQty(sQty),
        hasAnyQty: sHasQty,
        edgeBandingBreakdown:
          sEbBreakdown && sEbBreakdown.hasMachineBreakdown ? sEbBreakdown : null,
      };
    });

    const isAssemblyBlock = bucket.category === 'Assembly' || bucket.category === 'Polish';
    const blockProjSummary = summarizeProjectsForLines(numberedLines);
    const dateBlock: ProductionDateBlock = {
      isoDate: bucket.isoDate,
      displayDate,
      unit: bucket.unit,
      category: bucket.category,
      isAssemblyBlock,
      isPolishBlock: bucket.category === 'Polish',
      isCushionBlock: bucket.isCushion,
      isEdgeBandingBlock: bucket.isEdgeBanding,
      hasSizeColumn: isAssemblyBlock || numberedLines.some((l) => Boolean(l.size)),
      hasCustomerColumn:
        bucket.isCushion && numberedLines.some((l) => Boolean(l.customerName)),
      edgeBandingBreakdown,
      dayManpower: bucket.dayManpower,
      machineOrOperator: bucket.machineOrOperator,
      operatorNames: bucket.operatorNames,
      projectNames: blockProjSummary.projectNames,
      hasAnyProject: blockProjSummary.hasAnyProject,
      hasMixedProjects: blockProjSummary.hasMixedProjects,
      ...(blockProjSummary.uniformProject ? { uniformProject: blockProjSummary.uniformProject } : {}),
      shifts,
      shiftTotals,
      shiftBlocks,
      lines: numberedLines,
      dayTotal: roundedDayTotal,
      hasAnyQty: bucket.hasAnyQty,
    };
    blocks.push(dateBlock);

    let entityGroup = entityGroupMap.get(bucket.entityKey);
    if (!entityGroup) {
      entityGroup = {
        entityKey: bucket.entityKey,
        unit: bucket.unit,
        category: bucket.category,
        machineOrOperator: bucket.machineOrOperator,
        isEdgeBandingGroup: bucket.isEdgeBanding,
        edgeBandingBreakdown: null,
        blocks: [],
        totalItemsCount: 0,
        totalQty: 0,
        hasAnyQty: false,
      };
      entityGroupMap.set(bucket.entityKey, entityGroup);
    }
    entityGroup.blocks.push(dateBlock);
    entityGroup.totalItemsCount += numberedLines.length;
    if (bucket.hasAnyQty) {
      entityGroup.totalQty = Math.round((entityGroup.totalQty + roundedDayTotal) * 1000) / 1000;
      entityGroup.hasAnyQty = true;
    }
  }

  // Keep consistent SIZE and CUSTOMER columns across every date block belonging to the same machine/worker
  for (const group of entityGroupMap.values()) {
    const groupHasSize = group.blocks.some((b) => b.hasSizeColumn);
    if (groupHasSize) {
      for (const b of group.blocks) {
        b.hasSizeColumn = true;
      }
    }
    const groupHasCustomer = group.blocks.some((b) => b.hasCustomerColumn);
    if (groupHasCustomer) {
      for (const b of group.blocks) {
        b.hasCustomerColumn = true;
      }
    }
  }

  const entityGroups = Array.from(entityGroupMap.values()).map((group) => {
    if (!group.isEdgeBandingGroup) return group;
    const merged = mergeEdgeBandingBreakdowns(group.blocks.map((b) => b.edgeBandingBreakdown));
    return {
      ...group,
      edgeBandingBreakdown: merged.hasMachineBreakdown ? merged : null,
    };
  });

  const edgeBandingBlocks = blocks.filter((b) => b.isEdgeBandingBlock);
  const mergedReportEdgeBanding =
    !isMultiEntity && edgeBandingBlocks.length > 0
      ? mergeEdgeBandingBreakdowns(edgeBandingBlocks.map((b) => b.edgeBandingBreakdown))
      : null;
  const edgeBandingSummary =
    mergedReportEdgeBanding && mergedReportEdgeBanding.hasMachineBreakdown
      ? mergedReportEdgeBanding
      : null;

  const dailySummary = Array.from(dailySummaryMap.values()).sort((a, b) =>
    a.isoDate.localeCompare(b.isoDate)
  );

  const categorySummary = buildCategoryPeriodSummary(blocks);
  const outputBenchmark = buildProductionOutputBenchmark(entityGroups);

  const firstIsoDate = dailySummary.length > 0 ? dailySummary[0].isoDate : null;
  const lastIsoDate =
    dailySummary.length > 0 ? dailySummary[dailySummary.length - 1].isoDate : null;

  const metadata = resolveReportMetadata({
    scope,
    filter,
    machineMap,
    workerMap,
    firstIsoDate,
    lastIsoDate,
  });

  const reportProjectNames: string[] = [];
  blocks.forEach((b) => {
    b.projectNames.forEach((p) => {
      if (!reportProjectNames.some((existing) => existing.toLowerCase() === p.toLowerCase())) {
        reportProjectNames.push(p);
      }
    });
  });

  return {
    metadata,
    blocks,
    entityGroups,
    dailySummary,
    edgeBandingSummary,
    categorySummary,
    outputBenchmark,
    hasAnyProject: reportProjectNames.length > 0,
    projectNames: reportProjectNames,
    totalItemCount,
    uniqueDatesCount: dailySummary.length,
    totalQty: Math.round(totalQty * 1000) / 1000,
    hasAnyQty,
  };
}



/**
 * Computes the average Day Total across logged days and flags low-output ("Less Work", <50% of avg)
 * and high-output ("High Work", >=140% of avg) days. Requires at least 2 logged days with numeric totals.
 */
export function computeDailyOutputBenchmark(
  days: Array<{ isoDate: string; displayDate: string; qty: number; hasQty: boolean }>
): DailyOutputBenchmark | null {
  const validDays = days.filter(
    (day) => day.hasQty && Number.isFinite(day.qty) && day.qty >= 0
  );
  if (validDays.length < 2) return null;

  const totalQty = roundQty(validDays.reduce((sum, day) => sum + day.qty, 0));
  const rawAvg = totalQty / validDays.length;
  if (!Number.isFinite(rawAvg) || rawAvg <= 0) return null;

  const averageDayTotal = Math.round(rawAvg * 10) / 10;
  const lowCutoff = rawAvg * LOW_OUTPUT_DAY_RATIO;
  const highCutoff = rawAvg * HIGH_OUTPUT_DAY_RATIO;
  const lowThreshold = Math.round(lowCutoff * 10) / 10;
  const highThreshold = Math.round(highCutoff * 10) / 10;

  const byDate: Record<string, DailyOutputDayEval> = {};
  const lowDays: DailyOutputDayEval[] = [];
  const highDays: DailyOutputDayEval[] = [];

  for (const day of validDays) {
    const pctOfAvg = Math.round((day.qty / rawAvg) * 100);
    let level: DailyOutputLevel = 'normal';
    if (day.qty < lowCutoff) {
      level = 'low';
    } else if (day.qty >= highCutoff) {
      level = 'high';
    }
    const evaluated: DailyOutputDayEval = {
      isoDate: day.isoDate,
      displayDate: day.displayDate,
      qty: roundQty(day.qty),
      pctOfAvg,
      level,
    };
    byDate[day.isoDate] = evaluated;
    if (level === 'low') lowDays.push(evaluated);
    if (level === 'high') highDays.push(evaluated);
  }

  lowDays.sort((a, b) => a.isoDate.localeCompare(b.isoDate));
  highDays.sort((a, b) => a.isoDate.localeCompare(b.isoDate));

  return {
    daysCount: validDays.length,
    totalQty,
    averageDayTotal,
    lowThreshold,
    highThreshold,
    byDate,
    lowDays,
    highDays,
  };
}

function buildProductionOutputBenchmark(
  entityGroups: ProductionEntityGroup[]
): ProductionOutputBenchmarkSummary | null {
  const entities: EntityOutputBenchmark[] = [];
  let totalLowDays = 0;
  let totalHighDays = 0;

  for (const group of entityGroups) {
    const benchmark = computeDailyOutputBenchmark(
      group.blocks.map((block) => ({
        isoDate: block.isoDate,
        displayDate: block.displayDate,
        qty: block.dayTotal,
        hasQty: block.hasAnyQty,
      }))
    );
    if (!benchmark) continue;
    entities.push({
      entityKey: group.entityKey,
      unit: group.unit,
      category: group.category,
      machineOrOperator: group.machineOrOperator,
      isEdgeBanding: group.isEdgeBandingGroup,
      benchmark,
    });
    totalLowDays += benchmark.lowDays.length;
    totalHighDays += benchmark.highDays.length;
  }

  if (entities.length === 0) return null;

  return {
    entities,
    totalLowDays,
    totalHighDays,
  };
}

// =========================================================================
// SMART ITEM-NAME NORMALIZATION & CATEGORY-WISE PERIOD SUMMARY
// =========================================================================

const SINGULAR_FURNITURE_NOUNS: Record<string, string> = {
  chairs: 'chair',
  sofas: 'sofa',
  tables: 'table',
  beds: 'bed',
  stools: 'stool',
  benches: 'bench',
  baithaks: 'baithak',
  bethaks: 'baithak',
  cabinets: 'cabinet',
  wardrobes: 'wardrobe',
  mandirs: 'mandir',
  temples: 'temple',
  cushions: 'cushion',
  pillows: 'pillow',
  frames: 'frame',
  units: 'unit',
  racks: 'rack',
  shelves: 'shelf',
  doors: 'door',
  drawers: 'drawer',
  swings: 'swing',
  jhulas: 'jhula',
  jhoolas: 'jhula',
  almirahs: 'almirah',
  cupboards: 'cupboard',
  poufs: 'pouf',
  pouffes: 'pouf',
  ottomans: 'ottoman',
  loungers: 'lounger',
  recliners: 'recliner',
  diwans: 'diwan',
  divans: 'diwan',
  settees: 'settee',
  consoles: 'console',
  sideboards: 'sideboard',
  crockeries: 'crockery',
  chests: 'chest',
  desks: 'desk',
  mirrors: 'mirror',
  dressers: 'dresser',
  teapoys: 'teapoy',
  sets: 'set',
  legs: 'leg',
  handles: 'handle',
  bases: 'base',
};

const UPPERCASE_DISPLAY_TOKENS = new Set([
  'tv',
  'pu',
  'mdf',
  'hdf',
  'pvc',
  'ss',
  'ms',
  'led',
  'cnc',
  'wpc',
  'ac',
  'xl',
  'xxl',
  'ii',
  'iii',
  'iv',
]);

const HEAD_NOUN_WORDS = new Set([
  'table',
  'chair',
  'sofa',
  'bed',
  'stool',
  'bench',
  'baithak',
  'cabinet',
  'wardrobe',
  'mandir',
  'temple',
  'cushion',
  'unit',
  'rack',
  'shelf',
  'swing',
  'jhula',
  'almirah',
  'cupboard',
  'diwan',
  'settee',
  'lounger',
  'recliner',
  'console',
  'sideboard',
  'desk',
  'dresser',
  'mirror',
  'teapoy',
  'dining',
  'set',
  'pouf',
  'ottoman',
]);

const FURNITURE_CATEGORY_RULES: Array<{ category: string; pattern: RegExp }> = [
  { category: 'Other', pattern: /\b(leg|handle|base)\b/ },
  { category: 'Cushion', pattern: /\b(cushion|pillow|bolster|mattress|gaddi|upholstery)\b/ },
  {
    category: 'Centre Table',
    pattern: /\b(centre table|coffee table|tea table|teapoy|tipoi)\b/,
  },
  {
    category: 'Side Table',
    pattern: /\b(side table|bedside|nightstand|end table|corner table|lamp table|console table|console)\b/,
  },
  { category: 'Dressing Table', pattern: /\b(dressing table|dresser|vanity|mirror)\b/ },
  { category: 'TV Unit', pattern: /\b(tv unit|tv stand|tv cabinet|media unit|entertainment unit|led unit)\b/ },
  {
    category: 'Sofa / Baithak / Bench',
    pattern: /\b(sofa|couch|diwan|lounger|sectional|loveseat|dewan|baithak|bethak|bench|settee)\b/,
  },
  { category: 'Dining', pattern: /\b(dining table|dining set)\b/ },
  { category: 'Chair', pattern: /\b(chair|armchair|rocker|recliner|stool|pouf|ottoman)\b/ },
  { category: 'Dining', pattern: /\bdining\b/ },
  { category: 'Bed', pattern: /\b(bed|cot|bunk|headboard|palang)\b/ },
  { category: 'Wardrobe', pattern: /\b(wardrobe|almirah|cupboard|closet)\b/ },
  {
    category: 'Cabinet & Storage',
    pattern: /\b(cabinet|crockery|chest|drawer|sideboard|buffet|shoe rack|bookshelf|bookcase|shelf|rack)\b/,
  },
  { category: 'Mandir', pattern: /\b(mandir|temple|pooja|puja)\b/ },
  { category: 'Swing / Jhula', pattern: /\b(swing|jhula|zula|hammock)\b/ },
  { category: 'Table & Desk', pattern: /\b(table|desk|study)\b/ },
];

function expandFurnitureShorthand(raw: string): {
  expandedText: string;
  usedShorthand: boolean;
} {
  let text = raw.toLowerCase().trim();
  let usedShorthand = false;
  let impliedSofa = false;

  const replaceWithFlag = (regex: RegExp, replacement: string, markShorthand: boolean) => {
    text = text.replace(regex, (...args) => {
      if (markShorthand) usedShorthand = true;
      // Support capture groups like $1
      return replacement.replace(/\$(\d+)/g, (_, idx) => String(args[Number(idx)] ?? ''));
    });
  };

  // Dotted & compact abbreviations before stripping punctuation
  replaceWithFlag(/\bc\s*\.\s*t\.?(?=\s|$|[^a-z0-9])/g, ' centre table ', true);
  replaceWithFlag(/\bd\s*\.\s*t\.?(?=\s|$|[^a-z0-9])/g, ' dining table ', true);
  replaceWithFlag(/\bd\s*\.\s*c\.?(?=\s|$|[^a-z0-9])/g, ' dining chair ', true);
  replaceWithFlag(/\bs\s*\.\s*t\.?(?=\s|$|[^a-z0-9])/g, ' side table ', true);
  replaceWithFlag(/\bt\s*\.\s*v\.?(?=\s|$|[^a-z0-9])/g, ' tv ', true);

  // Sofa seating set shorthand with explicit `+` (e.g., 3+1+1, 3+2+1, 2+1+1, 3+2)
  text = text.replace(
    /\b(?:3\s*\+\s*1\s*\+\s*1|3\s*\+\s*2\s*\+\s*1|2\s*\+\s*1\s*\+\s*1|3\s*\+\s*2\s*\+\s*2|3\s*\+\s*2)\b/g,
    () => {
      usedShorthand = true;
      impliedSofa = true;
      return ' ';
    }
  );

  // Normalize punctuation/separators into spaces
  text = text
    .replace(/[&+]/g, ' ')
    .replace(/[-_/.,()[\]{}:;|'"`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Space-separated sofa seating set configurations (e.g., "Royal 3 1 1", "Classic 3 2 1")
  text = text.replace(/\b(?:3\s+1\s+1|3\s+2\s+1|2\s+1\s+1|3\s+2\s+2)\b/g, () => {
    usedShorthand = true;
    impliedSofa = true;
    return ' ';
  });

  // Compound variants, spelling variants (Dinning / Leodinning / Bethak) & standalone abbreviations
  replaceWithFlag(/\bdin+ingtables?\b/g, 'dining table', true);
  replaceWithFlag(/\bdin+ingchairs?\b/g, 'dining chair', true);
  replaceWithFlag(/\b([a-z]{2,})din+ing\b/g, '$1 dining', true);
  replaceWithFlag(/\bdinning\b/g, 'dining', true);
  replaceWithFlag(/\bbethak\b/g, 'baithak', true);
  replaceWithFlag(/\bcentretables?\b/g, 'centre table', true);
  replaceWithFlag(/\bcentertables?\b/g, 'centre table', true);
  replaceWithFlag(/\b(?:center|centre)\s+tables?\b/g, 'centre table', false);
  replaceWithFlag(/\bct\b/g, 'centre table', true);
  replaceWithFlag(/\bdt\b/g, 'dining table', true);
  replaceWithFlag(/\bdc\b/g, 'dining chair', true);
  replaceWithFlag(/\bst\b/g, 'side table', true);
  replaceWithFlag(/\btv\s+units?\b/g, 'tv unit', false);
  replaceWithFlag(/\bward\s+robes?\b/g, 'wardrobe', false);
  replaceWithFlag(/\bbook\s+shel(?:f|ves)\b/g, 'bookshelf', false);
  replaceWithFlag(/\bbed\s+side\b/g, 'bedside', false);
  replaceWithFlag(/\barm\s+chairs?\b/g, 'armchair', false);
  replaceWithFlag(/\bcenter\b/g, 'centre', false);

  text = text.replace(/\s+/g, ' ').trim();

  if (
    impliedSofa &&
    !/\b(sofa|baithak|bethak|bench|diwan|dewan|settee|couch|lounger)\b/.test(text)
  ) {
    text = text ? `${text} sofa` : 'sofa';
  }

  return { expandedText: text, usedShorthand };
}

function formatCanonicalDisplayName(tokens: string[]): string {
  return tokens
    .map((tok) => {
      if (tok.length === 1 && /^[a-z]$/.test(tok)) {
        return tok.toUpperCase();
      }
      if (UPPERCASE_DISPLAY_TOKENS.has(tok)) {
        return tok.toUpperCase();
      }
      if (/^\d+[a-z]+$/.test(tok)) {
        return tok.toUpperCase();
      }
      return tok.charAt(0).toUpperCase() + tok.slice(1);
    })
    .join(' ');
}

function inferFurnitureCategory(expandedNormalizedText: string): string {
  for (const rule of FURNITURE_CATEGORY_RULES) {
    if (rule.pattern.test(expandedNormalizedText)) {
      return rule.category;
    }
  }
  return 'Other';
}

function damerauLevenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = best;
    }
  }
  return dp[m][n];
}

function areSimilarFurnitureTokens(tokensA: string[], tokensB: string[]): boolean {
  if (tokensA.length !== tokensB.length || tokensA.length === 0) return false;

  // Match exact tokens first (preserving multiplicity)
  const remainingB = [...tokensB];
  const unmatchedA: string[] = [];

  for (const tokA of tokensA) {
    const exactIdx = remainingB.indexOf(tokA);
    if (exactIdx !== -1) {
      remainingB.splice(exactIdx, 1);
    } else {
      unmatchedA.push(tokA);
    }
  }

  if (unmatchedA.length === 0 && remainingB.length === 0) return true;
  if (unmatchedA.length !== 1 || remainingB.length !== 1) return false;

  const wA = unmatchedA[0];
  const wB = remainingB[0];

  // Never fuzzily merge numeric/size tokens (e.g., 2 vs 3 seater, 6x6 vs 6x5)
  if (/\d/.test(wA) || /\d/.test(wB)) return false;

  const minLen = Math.min(wA.length, wB.length);
  const maxLen = Math.max(wA.length, wB.length);

  // Protect short model codes/names (e.g., X vs Y, Leo vs Neo, King vs Ring)
  if (minLen < 5) return false;
  if (wA[0] !== wB[0]) return false;

  const dist = damerauLevenshteinDistance(wA, wB);
  if (dist <= 1) return true;
  if (dist === 2 && maxLen >= 8 && minLen >= 6 && wA.slice(0, 2) === wB.slice(0, 2)) {
    return true;
  }
  return false;
}

export function normalizeFurnitureItemForSummary(rawName: string): {
  canonicalKey: string;
  sortedTokens: string[];
  displayCandidate: string;
  category: string;
  usedShorthand: boolean;
  endsWithHeadNoun: boolean;
} {
  const cleaned = rawName.trim();
  if (!cleaned) {
    return {
      canonicalKey: 'unnamed item',
      sortedTokens: ['item', 'unnamed'],
      displayCandidate: 'Unnamed Item',
      category: 'Other',
      usedShorthand: false,
      endsWithHeadNoun: false,
    };
  }

  const { expandedText, usedShorthand: shorthandExpanded } = expandFurnitureShorthand(cleaned);
  let usedShorthand = shorthandExpanded;

  const singularTokens = expandedText
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => SINGULAR_FURNITURE_NOUNS[token] ?? token);

  // Deduplicate accidental consecutive repeated tokens (e.g., "sofa sofa")
  const dedupedTokens = singularTokens.filter(
    (tok, idx) => idx === 0 || tok !== singularTokens[idx - 1]
  );

  // Strip non-model status prefix "new" when a full item name follows (e.g., "New Round Centre Table" -> "Round Centre Table")
  const withoutNew = dedupedTokens.filter((tok) => tok !== 'new');
  const rawTokens =
    withoutNew.length !== dedupedTokens.length && withoutNew.length >= 2
      ? ((usedShorthand = true), withoutNew)
      : dedupedTokens;

  if (rawTokens.length === 0) {
    return {
      canonicalKey: cleaned.toLowerCase(),
      sortedTokens: [cleaned.toLowerCase()],
      displayCandidate: cleaned,
      category: 'Other',
      usedShorthand,
      endsWithHeadNoun: false,
    };
  }

  const normalizedPhrase = rawTokens.join(' ');
  const sortedTokens = [...rawTokens].sort((a, b) => a.localeCompare(b));
  const sortedKey = sortedTokens.join(' ');
  const category = inferFurnitureCategory(normalizedPhrase);
  const lastToken = rawTokens[rawTokens.length - 1] || '';
  const endsWithHeadNoun = HEAD_NOUN_WORDS.has(lastToken);

  return {
    canonicalKey: sortedKey,
    sortedTokens,
    displayCandidate: formatCanonicalDisplayName(rawTokens),
    category,
    usedShorthand,
    endsWithHeadNoun,
  };
}

function buildCategoryPeriodSummary(
  blocks: ProductionDateBlock[]
): ProductionCategoryPeriodSummary | null {
  const assemblyBlocks = blocks.filter((b) => b.isAssemblyBlock);
  if (assemblyBlocks.length === 0) return null;

  interface MutableItemBucket {
    key: string;
    sortedTokens: string[];
    category: string;
    entriesCount: number;
    totalQty: number;
    candidates: Map<
      string,
      { count: number; nonShorthandCount: number; endsWithHeadNoun: boolean }
    >;
  }

  const categoryBucketsMap = new Map<string, MutableItemBucket[]>();

  for (const block of assemblyBlocks) {
    for (const line of block.lines) {
      const normalized = normalizeFurnitureItemForSummary(line.itemNote);
      const lineQty = line.qty !== null && Number.isFinite(line.qty) ? line.qty : 0;

      let catBuckets = categoryBucketsMap.get(normalized.category);
      if (!catBuckets) {
        catBuckets = [];
        categoryBucketsMap.set(normalized.category, catBuckets);
      }

      // 1. Exact canonical key match first, then safe fuzzy spelling match within the same category
      let itemBucket =
        catBuckets.find((b) => b.key === normalized.canonicalKey) ??
        catBuckets.find((b) => areSimilarFurnitureTokens(b.sortedTokens, normalized.sortedTokens));

      if (!itemBucket) {
        itemBucket = {
          key: normalized.canonicalKey,
          sortedTokens: normalized.sortedTokens,
          category: normalized.category,
          entriesCount: 0,
          totalQty: 0,
          candidates: new Map(),
        };
        catBuckets.push(itemBucket);
      }

      itemBucket.entriesCount += 1;
      itemBucket.totalQty = roundQty(itemBucket.totalQty + lineQty);

      const cand = itemBucket.candidates.get(normalized.displayCandidate);
      if (cand) {
        cand.count += 1;
        if (!normalized.usedShorthand) cand.nonShorthandCount += 1;
      } else {
        itemBucket.candidates.set(normalized.displayCandidate, {
          count: 1,
          nonShorthandCount: normalized.usedShorthand ? 0 : 1,
          endsWithHeadNoun: normalized.endsWithHeadNoun,
        });
      }
    }
  }

  if (categoryBucketsMap.size === 0) return null;

  const categories: ProductionCategorySummaryGroup[] = Array.from(categoryBucketsMap.entries())
    .map(([category, buckets]) => {
      const items: ProductionCategorySummaryItem[] = buckets
        .map((bucket) => {
          // Pick the cleanest canonical display name among observed spellings/word orders
          let bestDisplay = bucket.key;
          let bestScore = -1;
          for (const [candidate, stats] of bucket.candidates.entries()) {
            const score =
              (stats.endsWithHeadNoun ? 10000 : 0) +
              stats.nonShorthandCount * 100 +
              stats.count * 10 +
              Math.min(candidate.length, 40) * 0.05;
            if (
              score > bestScore ||
              (score === bestScore && candidate.localeCompare(bestDisplay) < 0)
            ) {
              bestScore = score;
              bestDisplay = candidate;
            }
          }
          return {
            key: bucket.key,
            displayName: bestDisplay,
            entriesCount: bucket.entriesCount,
            totalQty: roundQty(bucket.totalQty),
          };
        })
        // Show ONLY items whose summed period quantity is strictly greater than 1 (> 1)
        .filter((item) => item.totalQty > 1)
        .sort((a, b) => {
          if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
          return a.displayName.localeCompare(b.displayName, undefined, {
            numeric: true,
            sensitivity: 'base',
          });
        });

      const entriesCount = items.reduce((sum, item) => sum + item.entriesCount, 0);
      const totalQty = roundQty(items.reduce((sum, item) => sum + item.totalQty, 0));
      return {
        category,
        items,
        uniqueItemsCount: items.length,
        entriesCount,
        totalQty,
      };
    })
    // Omit the Other catch-all category from the Period Summary (all entries still count in Grand Total)
    .filter((cat) => cat.category !== 'Other' && cat.items.length > 0)
    .sort((a, b) => {
      if (b.totalQty !== a.totalQty) return b.totalQty - a.totalQty;
      return a.category.localeCompare(b.category);
    });

  if (categories.length === 0) return null;

  const totalUniqueItemsCount = categories.reduce((sum, c) => sum + c.uniqueItemsCount, 0);
  const totalEntriesCount = categories.reduce((sum, c) => sum + c.entriesCount, 0);
  const totalQty = roundQty(categories.reduce((sum, c) => sum + c.totalQty, 0));

  return {
    categories,
    totalCategoriesCount: categories.length,
    totalUniqueItemsCount,
    totalEntriesCount,
    totalQty,
  };
}

function escapeCsvCell(value: string, isNumeric = false): string {
  const safeValue =
    !isNumeric && /^[=+\-@\t\r]/.test(value) ? ` ${value}` : value;
  if (/[",\r\n]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}

function formatCsvRow(cells: Array<{ value: string; isNumeric?: boolean }>): string {
  return cells.map((cell) => escapeCsvCell(cell.value, Boolean(cell.isNumeric))).join(',');
}

export function sanitizeFilenameSegment(input: string): string {
  return (
    input
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'production-logs'
  );
}

/**
 * Generates and downloads a UTF-8 BOM Excel (.csv) file in a clean, date-grouped block format:
 *
 * Row 1: SWARAJ FURNITURE - PRODUCTION LOG REPORT
 * Row 2: Unit / Department: <Unit>
 * Row 3: Section: <Section>
 * Row 4: Machine / Worker Name: <Name or All>
 * Row 5: Date Range: <From> to <To>
 * (blank row)
 * DATE: <DD/MM/YYYY>
 * [Machine / Worker: <Name>]  (when exporting multiple machines/workers)
 * Sr.,ITEM / NOTE,QTY
 * 1,<Item / Note>,<Qty>
 * ...
 * ,Day Total,Items: <count>,<Day Total>
 * (blank row)
 * ...
 * DAY-WISE SUMMARY
 * Date,Items Count,Day Total
 * <DD/MM/YYYY>,<count>,<Day Total>
 * Grand Total,<Total Items>,<Grand Total>
 */
export function downloadProductionCsv(
  report: ProductionExportReport,
  filenameSlug: string,
  filter: DateRangeFilter,
  options?: { includePeriodSummary?: boolean }
): string {
  const includePeriodSummary = options?.includePeriodSummary ?? true;
  const {
    metadata,
    blocks,
    entityGroups,
    dailySummary,
    edgeBandingSummary,
    categorySummary,
    totalItemCount,
    totalQty,
    hasAnyQty,
  } = report;
  const csvLines: string[] = [];

  // 1. Top Report Summary Header
  csvLines.push(escapeCsvCell('SWARAJ FURNITURE - PRODUCTION LOG REPORT'));
  csvLines.push(escapeCsvCell(`Unit / Department: ${metadata.unitLabel}`));
  csvLines.push(escapeCsvCell(`Section: ${metadata.sectionLabel}`));
  csvLines.push(escapeCsvCell(`Machine / Worker Name: ${metadata.entityNameLabel}`));
  csvLines.push(escapeCsvCell(`Date Range: ${metadata.dateRangeLabel}`));
  csvLines.push('');

  const pushDateBlock = (block: ProductionDateBlock) => {
    const isMultiShift = block.shiftBlocks.length > 1;
    csvLines.push(escapeCsvCell(`DATE: ${block.displayDate}`));
    if (!isMultiShift && block.operatorNames.length > 0) {
      csvLines.push(escapeCsvCell(`Operator: ${block.operatorNames.join(', ')}`));
    }
    if (block.isAssemblyBlock && block.dayManpower !== null) {
      csvLines.push(escapeCsvCell(`Manpower: ${formatParsedQty(block.dayManpower)}`));
    }
    if (!isMultiShift && block.shifts.length > 0) {
      csvLines.push(escapeCsvCell(`Shift: ${block.shifts.join(', ')}`));
    }
    if (!isMultiShift && block.isEdgeBandingBlock && block.edgeBandingBreakdown?.hasMachineBreakdown) {
      csvLines.push(
        escapeCsvCell(
          `Machine Breakdown: ${formatEdgeBandingBreakdownInline(block.edgeBandingBreakdown)}`
        )
      );
    }

    const pushLineRows = (
      lines: ProductionExportItemLine[],
      totalLabel: string,
      totalVal: number,
      totalHasQty: boolean
    ) => {
      if (block.isPolishBlock) {
        csvLines.push(
          formatCsvRow([
            { value: 'Sr.' },
            { value: 'ITEM NAME' },
            { value: 'SIZE' },
            { value: 'POLISH' },
            { value: 'QTY' },
          ])
        );
        lines.forEach((line) => {
          csvLines.push(
            formatCsvRow([
              { value: String(line.sr), isNumeric: true },
              { value: line.itemNote },
              { value: line.size || '' },
              { value: line.polish || '' },
              {
                value: line.qty !== null ? formatParsedQty(line.qty) : '',
                isNumeric: line.qty !== null,
              },
            ])
          );
        });
        csvLines.push(
          formatCsvRow([
            { value: '' },
            { value: totalLabel },
            { value: '' },
            { value: `Items: ${lines.length}` },
            { value: totalHasQty ? formatParsedQty(totalVal) : '0', isNumeric: true },
          ])
        );
      } else if (block.isCushionBlock && block.hasCustomerColumn) {
        csvLines.push(
          formatCsvRow([
            { value: 'Sr.' },
            { value: 'ITEM NAME' },
            { value: 'SIZE' },
            { value: 'CUSTOMER' },
            { value: 'QTY' },
          ])
        );
        lines.forEach((line) => {
          csvLines.push(
            formatCsvRow([
              { value: String(line.sr), isNumeric: true },
              { value: line.itemNote },
              { value: line.size || '' },
              { value: line.customerName || '' },
              {
                value: line.qty !== null ? formatParsedQty(line.qty) : '',
                isNumeric: line.qty !== null,
              },
            ])
          );
        });
        csvLines.push(
          formatCsvRow([
            { value: '' },
            { value: totalLabel },
            { value: '' },
            { value: `Items: ${lines.length}` },
            { value: totalHasQty ? formatParsedQty(totalVal) : '0', isNumeric: true },
          ])
        );
      } else if (block.hasSizeColumn) {
        csvLines.push(
          formatCsvRow([
            { value: 'Sr.' },
            { value: block.isAssemblyBlock ? 'ITEM NAME' : 'ITEM / NOTE' },
            { value: 'SIZE' },
            { value: block.isEdgeBandingBlock ? 'QTY (R.Mtr)' : 'QTY' },
          ])
        );
        lines.forEach((line) => {
          csvLines.push(
            formatCsvRow([
              { value: String(line.sr), isNumeric: true },
              { value: line.itemNote },
              { value: line.size || '' },
              {
                value: line.qty !== null ? formatParsedQty(line.qty) : '',
                isNumeric: line.qty !== null,
              },
            ])
          );
        });
        csvLines.push(
          formatCsvRow([
            { value: '' },
            { value: totalLabel },
            { value: `Items: ${lines.length}` },
            { value: totalHasQty ? formatParsedQty(totalVal) : '0', isNumeric: true },
          ])
        );
      } else {
        csvLines.push(
          formatCsvRow([
            { value: 'Sr.' },
            { value: 'ITEM / NOTE' },
            { value: block.isEdgeBandingBlock ? 'QTY (R.Mtr)' : 'QTY' },
          ])
        );
        lines.forEach((line) => {
          csvLines.push(
            formatCsvRow([
              { value: String(line.sr), isNumeric: true },
              { value: line.itemNote },
              {
                value: line.qty !== null ? formatParsedQty(line.qty) : '',
                isNumeric: line.qty !== null,
              },
            ])
          );
        });
        csvLines.push(
          formatCsvRow([
            { value: '' },
            { value: totalLabel },
            { value: `Items: ${lines.length}` },
            { value: totalHasQty ? formatParsedQty(totalVal) : '0', isNumeric: true },
          ])
        );
      }
    };

    if (isMultiShift) {
      block.shiftBlocks.forEach((sb) => {
        const opStr = sb.operatorNames.length > 0 ? ` | Operator: ${sb.operatorNames.join(', ')}` : '';
        csvLines.push(escapeCsvCell(`Shift: ${sb.shiftLabel}${opStr}`));
        pushLineRows(
          sb.lines,
          block.isEdgeBandingBlock
            ? `${sb.shiftLabel} Subtotal (R.Mtr)`
            : `${sb.shiftLabel} Subtotal`,
          sb.subtotalQty,
          sb.hasAnyQty
        );
      });
      csvLines.push(
        formatCsvRow([
          { value: '' },
          { value: block.isEdgeBandingBlock ? 'Day Total (All Shifts - R.Mtr)' : 'Day Total (All Shifts)' },
          { value: `Items: ${block.lines.length}` },
          { value: block.hasAnyQty ? formatParsedQty(block.dayTotal) : '0', isNumeric: true },
        ])
      );
    } else {
      pushLineRows(
        block.lines,
        block.isEdgeBandingBlock ? 'Day Total (R.Mtr)' : 'Day Total',
        block.dayTotal,
        block.hasAnyQty
      );
    }

    // Blank separator row after each date block
    csvLines.push('');
  };

  // 2. Grouped Blocks:
  //    - For "All" / department exports: Machine/Operator first, then chronological Dates + subtotal
  //    - For single Machine/Operator exports: chronological Date blocks directly
  if (metadata.isMultiEntity) {
    entityGroups.forEach((group) => {
      const entityDetail = metadata.includeUnitInBlockHeader
        ? `${group.machineOrOperator} (${group.unit} · ${group.category})`
        : `${group.machineOrOperator} (${group.category})`;
      csvLines.push(escapeCsvCell(`Machine / Worker: ${entityDetail}`));

      group.blocks.forEach((block) => {
        pushDateBlock(block);
      });

      if (group.isEdgeBandingGroup && group.edgeBandingBreakdown?.hasMachineBreakdown) {
        csvLines.push(
          escapeCsvCell(
            `Edge Banding Machine Totals: ${formatEdgeBandingBreakdownInline(
              group.edgeBandingBreakdown
            )}`
          )
        );
      }

      csvLines.push(
        formatCsvRow([
          { value: '' },
          {
            value: group.isEdgeBandingGroup
              ? `Subtotal (${group.machineOrOperator} - R.Mtr)`
              : `Subtotal (${group.machineOrOperator})`,
          },
          { value: `Items: ${group.totalItemsCount}` },
          {
            value: group.hasAnyQty ? formatParsedQty(group.totalQty) : '0',
            isNumeric: true,
          },
        ])
      );
      csvLines.push('');
    });
  } else {
    blocks.forEach((block) => {
      pushDateBlock(block);
    });
  }

  // Optional Edge Banding Machine Summary (Machine 1 / 2 / 3) before DAY-WISE SUMMARY
  if (edgeBandingSummary?.hasMachineBreakdown) {
    csvLines.push(escapeCsvCell('EDGE BANDING MACHINE SUMMARY (R.Mtr)'));
    csvLines.push(
      formatCsvRow([
        { value: 'Machine' },
        { value: 'Running Meter (R.Mtr)' },
      ])
    );
    EDGE_BANDING_SUB_MACHINES.forEach((subMachine) => {
      csvLines.push(
        formatCsvRow([
          { value: subMachine },
          { value: formatParsedQty(edgeBandingSummary.byMachine[subMachine]), isNumeric: true },
        ])
      );
    });
    if (edgeBandingSummary.unassignedQty > 0) {
      csvLines.push(
        formatCsvRow([
          { value: 'Other / Untagged' },
          { value: formatParsedQty(edgeBandingSummary.unassignedQty), isNumeric: true },
        ])
      );
    }
    csvLines.push(
      formatCsvRow([
        { value: 'Combined Total' },
        { value: formatParsedQty(edgeBandingSummary.totalQty), isNumeric: true },
      ])
    );
    csvLines.push('');
  }

  // 2C. Category-Wise Period Summary for Assembly & Polish reports
  if (includePeriodSummary && categorySummary && categorySummary.categories.length > 0) {
    csvLines.push(
      escapeCsvCell(`CATEGORY-WISE PERIOD SUMMARY (${metadata.dateRangeLabel})`)
    );
    csvLines.push(
      formatCsvRow([
        { value: 'Category' },
        { value: 'Item Name' },
        { value: 'Entries' },
        { value: 'Total Qty' },
      ])
    );

    categorySummary.categories.forEach((catGroup) => {
      catGroup.items.forEach((item) => {
        csvLines.push(
          formatCsvRow([
            { value: catGroup.category },
            { value: item.displayName },
            { value: String(item.entriesCount), isNumeric: true },
            { value: formatParsedQty(item.totalQty), isNumeric: true },
          ])
        );
      });

      csvLines.push(
        formatCsvRow([
          { value: '' },
          {
            value: `Category Total (${catGroup.category}) — ${catGroup.uniqueItemsCount} ${
              catGroup.uniqueItemsCount === 1 ? 'Model' : 'Models'
            }`,
          },
          { value: String(catGroup.entriesCount), isNumeric: true },
          { value: formatParsedQty(catGroup.totalQty), isNumeric: true },
        ])
      );
      csvLines.push('');
    });

    csvLines.push(
      formatCsvRow([
        { value: 'CATEGORY SUMMARY TOTAL' },
        {
          value: `${categorySummary.totalCategoriesCount} ${
            categorySummary.totalCategoriesCount === 1 ? 'Category' : 'Categories'
          } · ${categorySummary.totalUniqueItemsCount} ${
            categorySummary.totalUniqueItemsCount === 1 ? 'Model' : 'Models'
          }`,
        },
        { value: String(categorySummary.totalEntriesCount), isNumeric: true },
        { value: formatParsedQty(categorySummary.totalQty), isNumeric: true },
      ])
    );
    csvLines.push('');
  }

  // 3. Day-wise Summary / Comparison Section followed by Grand Total
  csvLines.push(escapeCsvCell('DAY-WISE SUMMARY'));
  csvLines.push(
    formatCsvRow([
      { value: 'Date' },
      { value: 'Items Count' },
      { value: 'Day Total' },
    ])
  );

  dailySummary.forEach((day) => {
    csvLines.push(
      formatCsvRow([
        { value: day.displayDate },
        { value: String(day.itemsCount), isNumeric: true },
        { value: day.hasAnyQty ? formatParsedQty(day.dayTotal) : '0', isNumeric: true },
      ])
    );
  });

  csvLines.push(
    formatCsvRow([
      { value: 'Grand Total' },
      { value: String(totalItemCount), isNumeric: true },
      { value: hasAnyQty ? formatParsedQty(totalQty) : '0', isNumeric: true },
    ])
  );

  const csvContent = '\uFEFF' + csvLines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const rangeSuffix = filter.allDates
    ? 'All-Dates'
    : `${filter.fromDate || 'Start'}-to-${filter.toDate || 'End'}`;
  const filename = `Swaraj-${sanitizeFilenameSegment(filenameSlug)}-${rangeSuffix}.csv`;

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
