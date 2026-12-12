import type { SubOrderItem, TimelineEvent } from '../types';

export const AGING_THRESHOLD_STORAGE_KEY = 'swaraj_aging_threshold_hours_v1';
export const DEFAULT_AGING_THRESHOLD_HOURS = 24;
export const AGING_THRESHOLD_PRESETS = [6, 12, 24, 48, 72] as const;

export type ActiveWorkloadStage = 'Awaiting' | 'Assembly' | 'Polish' | 'Cushion' | 'Completed';

export const ACTIVE_WORKLOAD_STAGES: {
  stage: ActiveWorkloadStage;
  label: string;
  shortLabel: string;
  tone: string;
}[] = [
  {
    stage: 'Awaiting',
    label: 'Awaiting',
    shortLabel: 'Awaiting',
    tone: 'text-[#475569] bg-slate-100',
  },
  {
    stage: 'Assembly',
    label: 'Assembly',
    shortLabel: 'Assembly',
    tone: 'text-[#C2410C] bg-orange-50',
  },
  {
    stage: 'Polish',
    label: 'Polish',
    shortLabel: 'Polish',
    tone: 'text-[#B45309] bg-amber-50',
  },
  {
    stage: 'Cushion',
    label: 'Cushion',
    shortLabel: 'Cushion',
    tone: 'text-[#1E293B] bg-slate-200/80',
  },
  {
    stage: 'Completed',
    label: 'Ready / Dispatch',
    shortLabel: 'Dispatch',
    tone: 'text-[#15803D] bg-[#F0FDF4]',
  },
];

export function readStoredAgingThreshold(): number {
  try {
    const raw = localStorage.getItem(AGING_THRESHOLD_STORAGE_KEY);
    if (!raw) return DEFAULT_AGING_THRESHOLD_HOURS;
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 720) {
      return parsed;
    }
  } catch {
    // Ignore storage access failures
  }
  return DEFAULT_AGING_THRESHOLD_HOURS;
}

export function saveStoredAgingThreshold(hours: number): void {
  try {
    localStorage.setItem(AGING_THRESHOLD_STORAGE_KEY, String(hours));
  } catch {
    // Ignore storage access failures
  }
}

export interface SubOrderAgingInfo {
  subOrder: SubOrderItem;
  enteredAt: Date;
  elapsedMs: number;
  elapsedHours: number;
  durationLabel: string;
  isDelayed: boolean;
}

export interface StageWorkloadStat {
  stage: ActiveWorkloadStage;
  label: string;
  shortLabel: string;
  tone: string;
  pendingCount: number;
  delayedCount: number;
  maxElapsedHours: number;
  isBottleneck: boolean;
}

export function formatElapsedDuration(elapsedMs: number): string {
  const safeMs = Math.max(0, elapsedMs);
  const totalMinutes = Math.floor(safeMs / 60000);
  if (totalMinutes < 1) return '< 1m';
  if (totalMinutes < 60) return `${totalMinutes}m`;

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours}h ${remMinutes}m` : `${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

/**
 * Finds the exact timestamp when an active sub-order entered or was accepted into its current stage.
 */
export function getStageEnteredAt(
  sub: SubOrderItem,
  eventsForSub: TimelineEvent[] | undefined
): Date {
  if (eventsForSub && eventsForSub.length > 0) {
    // Timeline events are ordered chronologically; pick the most recent event matching current stage
    for (let i = eventsForSub.length - 1; i >= 0; i -= 1) {
      if (eventsForSub[i].stage === sub.stage) {
        return eventsForSub[i].createdAt;
      }
    }
    return eventsForSub[eventsForSub.length - 1].createdAt;
  }

  if (sub.stage === 'Awaiting') {
    return sub.createdAt;
  }
  return sub.updatedAt || sub.createdAt;
}

export function computeWorkloadSummary(
  subOrders: SubOrderItem[],
  timelineEvents: TimelineEvent[],
  thresholdHours: number,
  nowMs: number
): {
  stageStats: StageWorkloadStat[];
  bottleneckStage: StageWorkloadStat | null;
  agingBySubId: Map<string, SubOrderAgingInfo>;
  delayedItems: SubOrderAgingInfo[];
  totalPendingItems: number;
} {
  const eventsBySubId = new Map<string, TimelineEvent[]>();
  for (const ev of timelineEvents) {
    const list = eventsBySubId.get(ev.subOrderId);
    if (list) list.push(ev);
    else eventsBySubId.set(ev.subOrderId, [ev]);
  }
  eventsBySubId.forEach((list) => {
    list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  });

  const agingBySubId = new Map<string, SubOrderAgingInfo>();
  const delayedItems: SubOrderAgingInfo[] = [];

  const statsMap = new Map<ActiveWorkloadStage, StageWorkloadStat>();
  for (const def of ACTIVE_WORKLOAD_STAGES) {
    statsMap.set(def.stage, {
      stage: def.stage,
      label: def.label,
      shortLabel: def.shortLabel,
      tone: def.tone,
      pendingCount: 0,
      delayedCount: 0,
      maxElapsedHours: 0,
      isBottleneck: false,
    });
  }

  let totalPendingItems = 0;

  for (const sub of subOrders) {
    if (sub.stage === 'Delivered') continue;
    const enteredAt = getStageEnteredAt(sub, eventsBySubId.get(sub.id));
    const elapsedMs = Math.max(0, nowMs - enteredAt.getTime());
    const elapsedHours = elapsedMs / 3600000;
    const isDelayed = elapsedHours >= thresholdHours;

    const info: SubOrderAgingInfo = {
      subOrder: sub,
      enteredAt,
      elapsedMs,
      elapsedHours,
      durationLabel: formatElapsedDuration(elapsedMs),
      isDelayed,
    };

    agingBySubId.set(sub.id, info);
    totalPendingItems += 1;
    if (isDelayed) {
      delayedItems.push(info);
    }

    const bucket = statsMap.get(sub.stage as ActiveWorkloadStage);
    if (bucket) {
      bucket.pendingCount += 1;
      if (isDelayed) bucket.delayedCount += 1;
      if (elapsedHours > bucket.maxElapsedHours) {
        bucket.maxElapsedHours = elapsedHours;
      }
    }
  }

  delayedItems.sort((a, b) => b.elapsedMs - a.elapsedMs);

  // Determine the highest pending / delayed bottleneck stage
  const stageStats = Array.from(statsMap.values());
  const nonEmptyStages = stageStats.filter((s) => s.pendingCount > 0);
  let bottleneckStage: StageWorkloadStat | null = null;

  if (nonEmptyStages.length > 0) {
    const anyDelayed = nonEmptyStages.some((s) => s.delayedCount > 0);
    const ranked = [...nonEmptyStages].sort((a, b) => {
      if (anyDelayed) {
        const scoreA = a.delayedCount * 2 + a.pendingCount;
        const scoreB = b.delayedCount * 2 + b.pendingCount;
        if (scoreB !== scoreA) return scoreB - scoreA;
        if (b.delayedCount !== a.delayedCount) return b.delayedCount - a.delayedCount;
      }
      if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
      return b.maxElapsedHours - a.maxElapsedHours;
    });
    bottleneckStage = ranked[0];
    bottleneckStage.isBottleneck = true;
  }

  return {
    stageStats,
    bottleneckStage,
    agingBySubId,
    delayedItems,
    totalPendingItems,
  };
}
