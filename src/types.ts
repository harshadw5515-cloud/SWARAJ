export type FactoryRole =
  | 'Admin'
  | 'Office'
  | 'Production'
  | 'Polish'
  | 'Cushion'
  | 'Dispatch'
  | 'Marketing';

export interface FactoryAccount {
  email: string;
  password: string;
  role: FactoryRole;
  label: string;
}

export const FACTORY_ACCOUNTS: FactoryAccount[] = [
  { email: 'Admin1@swaraj.com', password: 'Admin@1122', role: 'Admin', label: 'Admin 1' },
  { email: 'Admin2@swaraj.com', password: 'Admin@3344', role: 'Admin', label: 'Admin 2' },
  { email: 'Admin3@swaraj.com', password: 'Admin@5566', role: 'Admin', label: 'Admin 3' },
  { email: 'Admin4@swaraj.com', password: 'Admin@7788', role: 'Admin', label: 'Admin 4' },
  { email: 'Office@swaraj.com', password: 'Office@123', role: 'Office', label: 'Office Desk' },
  { email: 'Production@swaraj.com', password: 'Production@123', role: 'Production', label: 'Production Floor' },
  { email: 'Polish@swaraj.com', password: 'Polish@123', role: 'Polish', label: 'Polish Dept' },
  { email: 'Cushion@swaraj.com', password: 'Cushion@123', role: 'Cushion', label: 'Cushion Dept' },
  { email: 'Dispatch@swaraj.com', password: 'Dispatch@123', role: 'Dispatch', label: 'Dispatch Bay' },
  { email: 'Marketing1@swaraj.com', password: 'Marketing@123', role: 'Marketing', label: 'Marketing 1' },
  { email: 'Marketing2@swaraj.com', password: 'Marketing@123', role: 'Marketing', label: 'Marketing 2' },
];

export type AppScreen =
  | 'dashboard'
  | 'production'
  | 'stock'
  | 'orders'
  | 'analytics'
  | 'materials';

export type MachineType = 'Machine' | 'Operator';

export type ProductionDivision = 'Particle' | 'Solidwood' | 'Cushion' | 'Polish';
export type MachineDivision = 'Particle' | 'Solidwood';

export function getDivisionLabel(
  division: ProductionDivision | MachineDivision | null | undefined
): string {
  if (!division) return '';
  if (division === 'Particle') return 'Panel Processing';
  return division;
}

export const PANEL_SHIFT_OPTIONS = [
  'Regular',
  'Shift 1',
  'Shift 2',
] as const;

export type PanelShift = (typeof PANEL_SHIFT_OPTIONS)[number];

export function normalizePanelShift(value: unknown): PanelShift | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if ((PANEL_SHIFT_OPTIONS as readonly string[]).includes(trimmed)) {
    return trimmed as PanelShift;
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'regular (9 to 5)' || lower === 'regular') return 'Regular';
  if (lower === 'shift 1 (7 to 3)' || lower === 'shift 1') return 'Shift 1';
  if (lower === 'shift 2 (3 to 11)' || lower === 'shift 2') return 'Shift 2';
  return undefined;
}

export interface MachineItem {
  id: string;
  workspaceId: string;
  division: MachineDivision;
  name: string;
  type: MachineType;
  description: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export type SpecialParticleMachineKind = 'hot-press' | 'edge-banding' | 'beam-saw';

export function getSpecialParticleMachineKind(
  machine: Pick<MachineItem, 'division' | 'name'> | null | undefined
): SpecialParticleMachineKind | null {
  if (!machine || machine.division !== 'Particle') return null;
  const normalized = machine.name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (normalized === 'hot press' || normalized === 'hotpress') return 'hot-press';
  if (normalized === 'edge banding' || normalized === 'edgebanding') return 'edge-banding';
  if (normalized === 'beam saw' || normalized === 'beamsaw') return 'beam-saw';
  return null;
}

export interface MachineNote {
  id: string;
  workspaceId: string;
  machineId: string;
  date: string;
  note: string;
  operatorName?: string;
  shift?: PanelShift;
  project?: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkerItem {
  id: string;
  workspaceId: string;
  division: ProductionDivision;
  name: string;
  roleNote: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssemblyLog {
  id: string;
  workspaceId: string;
  workerId: string;
  date: string;
  units: number;
  itemBreakdown: string;
  size?: string;
  polish?: string;
  customerName?: string;
  shift?: PanelShift;
  manpower?: number;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export type StockBucket = 'row' | 'polish';

export function getStockBucket(
  item: { stockBucket?: StockBucket } | null | undefined
): StockBucket {
  return item?.stockBucket === 'polish' ? 'polish' : 'row';
}

export function getStockBucketLabel(bucket: StockBucket): string {
  return bucket === 'polish' ? 'Polish Stock' : 'Row Stock';
}

export const STOCK_GENERAL_SIZE = 'General / Unspecified';
export const MAX_STOCK_SIZE_VARIANTS = 25;

export function normalizeStockSizeLabel(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(\d)\s*[xX×]\s*(\d)/g, '$1x$2')
    .slice(0, 40);
  if (!cleaned) return '';
  if (
    cleaned.toLowerCase() === 'general' ||
    cleaned.toLowerCase() === 'unspecified' ||
    cleaned.toLowerCase() === 'general / unspecified' ||
    cleaned.toLowerCase() === 'general/unspecified'
  ) {
    return STOCK_GENERAL_SIZE;
  }
  return cleaned;
}

export function normalizeProductCode(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 40);
}

export function normalizeStockCategoryName(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 60);
}

export interface StockCategory {
  id: string;
  workspaceId: string;
  name: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export function sanitizeStockSizeCounts(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const result: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_STOCK_SIZE_VARIANTS) break;
    const label = normalizeStockSizeLabel(k);
    if (!label) continue;
    const qty =
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.min(1000000, Math.floor(v)))
        : 0;
    result[label] = (result[label] ?? 0) + qty;
    count += 1;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function hasNamedStockSizes(
  item: { sizeCounts?: Record<string, number> } | null | undefined
): boolean {
  if (!item?.sizeCounts) return false;
  return Object.keys(item.sizeCounts).some(
    (k) => normalizeStockSizeLabel(k) !== '' && normalizeStockSizeLabel(k) !== STOCK_GENERAL_SIZE
  );
}

export interface StockSizeEntry {
  label: string;
  quantity: number;
  isGeneral: boolean;
}

/**
 * Returns a consistent list of size buckets whose quantities add up to `item.quantity`.
 * Any existing/unassigned stock not covered by named sizes is placed in `General / Unspecified`.
 */
export function getStockSizeEntries(
  item: { quantity: number; sizeCounts?: Record<string, number> } | null | undefined
): StockSizeEntry[] {
  if (!item) return [];
  const totalQty = Math.max(0, Math.floor(item.quantity || 0));
  const counts = sanitizeStockSizeCounts(item.sizeCounts);
  if (!counts) return [];

  const namedEntries: StockSizeEntry[] = [];
  let generalQty = 0;
  let namedSum = 0;

  for (const [label, qty] of Object.entries(counts)) {
    const cleanQty = Math.max(0, Math.min(1000000, Math.floor(qty)));
    if (label === STOCK_GENERAL_SIZE) {
      generalQty += cleanQty;
    } else {
      namedEntries.push({ label, quantity: cleanQty, isGeneral: false });
      namedSum += cleanQty;
    }
  }

  namedEntries.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

  const unassigned = Math.max(0, totalQty - namedSum);
  const finalGeneral = namedSum < totalQty ? Math.max(generalQty, unassigned) : 0;

  if (namedEntries.length === 0) {
    return [];
  }

  // Keep general bucket whenever it has remaining stock
  if (finalGeneral > 0) {
    // Reconcile if totalQty != namedSum + generalQty so displayed sum always matches totalQty
    const adjustedGeneral = Math.max(0, totalQty - namedSum);
    if (adjustedGeneral > 0) {
      namedEntries.push({
        label: STOCK_GENERAL_SIZE,
        quantity: adjustedGeneral,
        isGeneral: true,
      });
    }
  }

  return namedEntries;
}

export function getStockSizeQuantity(
  item: { quantity: number; sizeCounts?: Record<string, number> } | null | undefined,
  sizeLabel: string
): number {
  if (!item) return 0;
  const target = normalizeStockSizeLabel(sizeLabel) || STOCK_GENERAL_SIZE;
  const entries = getStockSizeEntries(item);
  if (entries.length === 0) {
    return Math.max(0, Math.floor(item.quantity || 0));
  }
  const found = entries.find((e) => e.label === target);
  return found ? found.quantity : 0;
}

export interface StockItem {
  id: string;
  workspaceId: string;
  name: string;
  productCode?: string;
  categoryId?: string;
  quantity: number;
  stockBucket?: StockBucket;
  sizeCounts?: Record<string, number>;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export type StockLogAction = 'add' | 'dispatch';

export interface StockLog {
  id: string;
  workspaceId: string;
  stockItemId: string;
  itemName: string;
  action: StockLogAction;
  stockBucket?: StockBucket;
  size?: string;
  sizePreviousQty?: number;
  sizeNewQty?: number;
  changeAmount: number;
  previousQty: number;
  newQty: number;
  note: string;
  actorEmail: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export type OrderStatus = 'Active' | 'Completed' | 'Delivered';

export interface OrderItem {
  id: string;
  workspaceId: string;
  orderNo: string;
  customerName: string;
  targetDate: string;
  status: OrderStatus;
  itemCount: number;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export type SubOrderStage =
  | 'Awaiting'
  | 'Assembly'
  | 'Polish'
  | 'Cushion'
  | 'Completed'
  | 'Delivered';

export type SubOrderBatchBucket =
  | 'Awaiting'
  | 'Assembly'
  | 'PolishPending'
  | 'Polish'
  | 'CushionPending'
  | 'Cushion'
  | 'Completed'
  | 'Delivered';

export type SubOrderStageCounts = Record<SubOrderBatchBucket, number>;

export interface SubOrderItem {
  id: string;
  workspaceId: string;
  orderId: string;
  orderNo: string;
  customerName: string;
  subOrderCode: string;
  productId: string;
  itemName: string;
  size: string;
  woodType: string;
  quantity: number;
  stage: SubOrderStage;
  stageDoneQty?: number;
  stageCounts?: SubOrderStageCounts;
  history: string[];
  polishSpec: string;
  cushionSpec: string;
  fabricBody: string;
  fabricSeat: string;
  fabricPillow: string;
  fabricLoad: string;
  specialNote: string;
  referencePhoto: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export function isFabricNA(value: string | undefined | null): boolean {
  const cleaned = (value || '').trim().toUpperCase();
  return cleaned.length === 0 || cleaned === 'N/A' || cleaned === 'NA' || cleaned === '-';
}

export function normalizeFabricValue(value: string | undefined | null): string {
  const cleaned = (value || '').trim();
  if (!cleaned || cleaned.toUpperCase() === 'NA' || cleaned.toUpperCase() === 'N/A') {
    return 'N/A';
  }
  return cleaned;
}

export function buildFabricSummary(sub: {
  fabricBody?: string;
  fabricSeat?: string;
  fabricPillow?: string;
  fabricLoad?: string;
  cushionSpec?: string;
}): string {
  const parts: string[] = [];
  if (!isFabricNA(sub.fabricBody)) parts.push(`Body: ${sub.fabricBody!.trim()}`);
  if (!isFabricNA(sub.fabricSeat)) parts.push(`Seat: ${sub.fabricSeat!.trim()}`);
  if (!isFabricNA(sub.fabricPillow)) parts.push(`Pillow: ${sub.fabricPillow!.trim()}`);
  if (!isFabricNA(sub.fabricLoad)) parts.push(`Load: ${sub.fabricLoad!.trim()}`);
  if (parts.length > 0) return parts.join(' | ');
  if (sub.cushionSpec && !isFabricNA(sub.cushionSpec)) return sub.cushionSpec.trim();
  return '';
}

export function hasActiveFabricSpec(sub: {
  fabricBody?: string;
  fabricSeat?: string;
  fabricPillow?: string;
  fabricLoad?: string;
  cushionSpec?: string;
}): boolean {
  return buildFabricSummary(sub).length > 0;
}

export interface TimelineEvent {
  id: string;
  workspaceId: string;
  orderId: string;
  subOrderId: string;
  subOrderCode: string;
  stage: SubOrderStage;
  eventTitle: string;
  timestampText: string;
  actorName: string;
  actorEmail: string;
  actorRole: FactoryRole;
  note: string;
  handoverPhoto: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export type MaterialScaleMode = 'length' | 'width' | 'both' | 'fixed';

export type MeasurementUnit = 'ft' | 'inch' | 'mm';

export interface MaterialTemplate {
  id: string;
  workspaceId: string;
  itemName: string;
  category: string;
  standardSize: string;
  baseDim1?: number;
  baseDim1Unit?: MeasurementUnit;
  baseDim2?: number;
  baseDim2Unit?: MeasurementUnit;
  dimUnit?: string;
  notes: string;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MaterialPart {
  id: string;
  workspaceId: string;
  templateId: string;
  partName: string;
  materialName: string;
  sizeSpec: string;
  cutDim1?: number;
  cutDim1Unit?: MeasurementUnit;
  cutDim2?: number;
  cutDim2Unit?: MeasurementUnit;
  qtyPerUnit: number;
  unit: string;
  scaleMode: MaterialScaleMode;
  sortOrder: number;
  createdByUid: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface FactorySession {
  email: string;
  role: FactoryRole;
  label: string;
  rememberMe: boolean;
}

// --- Centralized Role Access Rules ("Visible But Denied on Click") ---

export function canOpenScreen(role: FactoryRole, screen: AppScreen): boolean {
  if (role === 'Admin') return true;
  if (screen === 'dashboard') return true;
  if (screen === 'orders') {
    return ['Office', 'Production', 'Polish', 'Cushion', 'Dispatch', 'Marketing'].includes(role);
  }
  if (screen === 'stock') {
    return role === 'Marketing';
  }
  // production & analytics are Admin only
  return false;
}

export function canManageProduction(role: FactoryRole): boolean {
  return role === 'Admin';
}

export function canManageStock(role: FactoryRole): boolean {
  return role === 'Admin';
}

export function canManageMaterials(role: FactoryRole): boolean {
  return role === 'Admin';
}

export function canCreateOrder(role: FactoryRole): boolean {
  return role === 'Admin' || role === 'Office';
}

export function canModifyExistingOrder(role: FactoryRole): boolean {
  return role === 'Admin';
}

export function canDeleteOrder(role: FactoryRole): boolean {
  return role === 'Admin';
}

export function canAdvanceSubOrderStage(
  role: FactoryRole,
  fromStage: SubOrderStage,
  toStage: SubOrderStage
): boolean {
  if (role === 'Admin') return true;
  if (role === 'Marketing' || role === 'Office') return false;
  if (role === 'Production') {
    return (
      (fromStage === 'Awaiting' && toStage === 'Assembly') ||
      (fromStage === 'Assembly' && toStage === 'Polish')
    );
  }
  if (role === 'Polish') {
    return (
      fromStage === 'Polish' &&
      (toStage === 'Polish' || toStage === 'Cushion' || toStage === 'Completed')
    );
  }
  if (role === 'Cushion') {
    return fromStage === 'Cushion' && (toStage === 'Cushion' || toStage === 'Completed');
  }
  if (role === 'Dispatch') {
    return fromStage === 'Completed' && toStage === 'Delivered';
  }
  return false;
}

export function isPhotoRequiredForTransition(
  fromStage: SubOrderStage,
  toStage: SubOrderStage
): boolean {
  // Accept actions do not require a mandatory photo
  if (fromStage === 'Awaiting' && toStage === 'Assembly') return false;
  if (fromStage === toStage) return false;
  // Every forward, completion, and dispatch transition strictly requires a photo
  return true;
}

export function createEmptyStageCounts(): SubOrderStageCounts {
  return {
    Awaiting: 0,
    Assembly: 0,
    PolishPending: 0,
    Polish: 0,
    CushionPending: 0,
    Cushion: 0,
    Completed: 0,
    Delivered: 0,
  };
}

export function getSubOrderStageCounts(
  sub: Pick<SubOrderItem, 'quantity' | 'stage' | 'stageDoneQty' | 'stageCounts' | 'history'>,
  events?: Pick<TimelineEvent, 'stage' | 'eventTitle'>[]
): SubOrderStageCounts {
  const totalQty = Math.max(1, Math.floor(sub.quantity || 1));
  if (sub.stageCounts) {
    const c = sub.stageCounts;
    const normalized: SubOrderStageCounts = {
      Awaiting: Math.max(0, Math.floor(c.Awaiting || 0)),
      Assembly: Math.max(0, Math.floor(c.Assembly || 0)),
      PolishPending: Math.max(0, Math.floor(c.PolishPending || 0)),
      Polish: Math.max(0, Math.floor(c.Polish || 0)),
      CushionPending: Math.max(0, Math.floor(c.CushionPending || 0)),
      Cushion: Math.max(0, Math.floor(c.Cushion || 0)),
      Completed: Math.max(0, Math.floor(c.Completed || 0)),
      Delivered: Math.max(0, Math.floor(c.Delivered || 0)),
    };
    const sum =
      normalized.Awaiting +
      normalized.Assembly +
      normalized.PolishPending +
      normalized.Polish +
      normalized.CushionPending +
      normalized.Cushion +
      normalized.Completed +
      normalized.Delivered;
    if (sum === totalQty) {
      return normalized;
    }
  }

  // Backward-compatible derivation for docs without explicit stageCounts
  const counts = createEmptyStageCounts();
  const rawDone =
    typeof sub.stageDoneQty === 'number' && Number.isFinite(sub.stageDoneQty)
      ? Math.floor(sub.stageDoneQty)
      : 0;
  const done = Math.max(0, Math.min(totalQty - 1, rawDone));
  const left = totalQty - done;

  switch (sub.stage) {
    case 'Awaiting':
      counts.Awaiting = totalQty;
      break;
    case 'Assembly':
      counts.Assembly = left;
      counts.PolishPending = done;
      break;
    case 'Polish': {
      const acceptedByEvent = Boolean(
        events?.some(
          (ev) =>
            ev.stage === 'Polish' &&
            ev.eventTitle.trim().toLowerCase().startsWith('accepted')
        )
      );
      const acceptedByHistory = sub.history.some((h) =>
        h.toLowerCase().includes('accepted into polish')
      );
      if (done === 0 && !acceptedByEvent && !acceptedByHistory) {
        counts.PolishPending = totalQty;
      } else {
        counts.Polish = left;
        if (done > 0) {
          const toCushion =
            events?.some(
              (ev) =>
                ev.eventTitle.toLowerCase().includes('forwarded to cushion')
            ) || sub.history.some((h) => h.toLowerCase().includes('forwarded to cushion'));
          if (toCushion) counts.CushionPending = done;
          else counts.Completed = done;
        }
      }
      break;
    }
    case 'Cushion': {
      const acceptedByEvent = Boolean(
        events?.some(
          (ev) =>
            ev.stage === 'Cushion' &&
            ev.eventTitle.trim().toLowerCase().startsWith('accepted')
        )
      );
      const acceptedByHistory = sub.history.some((h) =>
        h.toLowerCase().includes('accepted into cushion')
      );
      if (done === 0 && !acceptedByEvent && !acceptedByHistory) {
        counts.CushionPending = totalQty;
      } else {
        counts.Cushion = left;
        counts.Completed = done;
      }
      break;
    }
    case 'Completed':
      counts.Completed = left;
      counts.Delivered = done;
      break;
    case 'Delivered':
    default:
      counts.Delivered = totalQty;
      break;
  }

  return counts;
}

export function deriveStageFromCounts(counts: SubOrderStageCounts): {
  stage: SubOrderStage;
  stageDoneQty: number;
} {
  const totalQty =
    counts.Awaiting +
    counts.Assembly +
    counts.PolishPending +
    counts.Polish +
    counts.CushionPending +
    counts.Cushion +
    counts.Completed +
    counts.Delivered;

  if (counts.Awaiting > 0) {
    return {
      stage: 'Awaiting',
      stageDoneQty: Math.max(0, totalQty - counts.Awaiting),
    };
  }
  if (counts.Assembly > 0) {
    return {
      stage: 'Assembly',
      stageDoneQty: Math.max(0, totalQty - counts.Assembly),
    };
  }
  if (counts.PolishPending > 0 || counts.Polish > 0) {
    const downstream =
      counts.CushionPending + counts.Cushion + counts.Completed + counts.Delivered;
    return {
      stage: 'Polish',
      stageDoneQty: downstream,
    };
  }
  if (counts.CushionPending > 0 || counts.Cushion > 0) {
    return {
      stage: 'Cushion',
      stageDoneQty: counts.Completed + counts.Delivered,
    };
  }
  if (counts.Completed > 0) {
    return {
      stage: 'Completed',
      stageDoneQty: counts.Delivered,
    };
  }
  return {
    stage: 'Delivered',
    stageDoneQty: 0,
  };
}

export function getSubOrderDoneQty(sub: Pick<SubOrderItem, 'quantity' | 'stageDoneQty'>): number {
  const qty = Math.max(1, Math.floor(sub.quantity || 1));
  const raw =
    typeof sub.stageDoneQty === 'number' && Number.isFinite(sub.stageDoneQty)
      ? Math.floor(sub.stageDoneQty)
      : 0;
  return Math.max(0, Math.min(qty - 1, raw));
}

export function getSubOrderRemainingQty(
  sub: Pick<SubOrderItem, 'quantity' | 'stageDoneQty'>
): number {
  const qty = Math.max(1, Math.floor(sub.quantity || 1));
  return Math.max(1, qty - getSubOrderDoneQty(sub));
}

export function getSubOrderStatusBucket(stage: SubOrderStage): OrderStatus {
  if (stage === 'Delivered') return 'Delivered';
  if (stage === 'Completed') return 'Completed';
  return 'Active';
}

export function doesSubOrderMatchTab(sub: SubOrderItem, tab: OrderStatus): boolean {
  const counts = getSubOrderStageCounts(sub);
  if (tab === 'Completed') return counts.Completed > 0;
  if (tab === 'Delivered') return counts.Delivered > 0;
  return (
    counts.Awaiting +
      counts.Assembly +
      counts.PolishPending +
      counts.Polish +
      counts.CushionPending +
      counts.Cushion >
    0
  );
}

export function getSubsForOrderTab(
  orderSubs: SubOrderItem[],
  tab: OrderStatus
): SubOrderItem[] {
  return orderSubs.filter((s) => doesSubOrderMatchTab(s, tab));
}

export function doesOrderMatchStatusTab(
  order: OrderItem,
  orderSubs: SubOrderItem[],
  tab: OrderStatus
): boolean {
  if (orderSubs.length === 0) return order.status === tab;
  return orderSubs.some((s) => doesSubOrderMatchTab(s, tab));
}

export function formatTodayDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTimestampShort(d: Date = new Date()): string {
  const date = formatTodayDate(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${date} ${hh}:${mm}`;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatExactDateTime(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mon = MONTH_NAMES[date.getMonth()] || 'Jan';
  const yyyy = date.getFullYear();
  let hours = date.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  const hh = String(hours).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${dd} ${mon} ${yyyy}, ${hh}:${mm} ${ampm}`;
}
