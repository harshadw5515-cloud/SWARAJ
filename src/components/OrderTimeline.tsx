import React from 'react';
import {
  Check,
  Clock,
  Circle,
  User,
  ZoomIn,
  FileText,
  Camera,
} from 'lucide-react';
import {
  FACTORY_ACCOUNTS,
  formatExactDateTime,
  getSubOrderStageCounts,
  type SubOrderItem,
  type SubOrderStage,
  type TimelineEvent,
} from '../types';

interface DisplayTimelineEntry {
  id: string;
  stage: SubOrderStage;
  eventTitle: string;
  timestampText: string;
  actorName: string;
  actorRole: string;
  note: string;
  handoverPhoto: string;
}

interface UpcomingStageItem {
  key: string;
  title: string;
  subtitle: string;
  isNext: boolean;
}

export function isCurrentStageAccepted(
  subOrder: SubOrderItem,
  events: TimelineEvent[]
): boolean {
  if (subOrder.stage === 'Awaiting') return false;
  if (
    subOrder.stage === 'Assembly' ||
    subOrder.stage === 'Completed' ||
    subOrder.stage === 'Delivered'
  ) {
    return true;
  }

  if (subOrder.stageCounts) {
    const counts = getSubOrderStageCounts(subOrder, events);
    if (subOrder.stage === 'Polish') {
      return counts.Polish > 0;
    }
    if (subOrder.stage === 'Cushion') {
      return counts.Cushion > 0;
    }
  }

  const hasAcceptedEvent = events.some(
    (ev) =>
      ev.stage === subOrder.stage &&
      ev.eventTitle.trim().toLowerCase().startsWith('accepted')
  );
  if (hasAcceptedEvent) return true;

  const expectedPhrase =
    subOrder.stage === 'Polish' ? 'accepted into polish' : 'accepted into cushion';

  return subOrder.history.some((h) => h.toLowerCase().includes(expectedPhrase));
}

function getUpcomingStages(
  currentStage: SubOrderStage,
  stageAccepted: boolean
): UpcomingStageItem[] {
  switch (currentStage) {
    case 'Awaiting':
      return [
        {
          key: 'Assembly',
          title: 'Accepted into Production',
          subtitle: 'Production accepts incoming order',
          isNext: true,
        },
        {
          key: 'Polish',
          title: 'Polish',
          subtitle: 'Forward to Polish & accept',
          isNext: false,
        },
        {
          key: 'Cushion',
          title: 'Cushion',
          subtitle: 'Upholstery & fabric (if applicable)',
          isNext: false,
        },
        {
          key: 'Completed',
          title: 'Ready for Dispatch',
          subtitle: 'Final QC & handover to Dispatch',
          isNext: false,
        },
        {
          key: 'Delivered',
          title: 'Dispatched / Delivered',
          subtitle: 'Mark as delivered & dispatched',
          isNext: false,
        },
      ];
    case 'Assembly':
      return [
        {
          key: 'Polish',
          title: 'Polish',
          subtitle: 'Forward to Polish & accept into Polish',
          isNext: true,
        },
        {
          key: 'Cushion',
          title: 'Cushion',
          subtitle: 'Upholstery & fabric (if applicable)',
          isNext: false,
        },
        {
          key: 'Completed',
          title: 'Ready for Dispatch',
          subtitle: 'Final QC & handover to Dispatch',
          isNext: false,
        },
        {
          key: 'Delivered',
          title: 'Dispatched / Delivered',
          subtitle: 'Mark as delivered & dispatched',
          isNext: false,
        },
      ];
    case 'Polish':
      if (!stageAccepted) {
        return [
          {
            key: 'PolishAccept',
            title: 'Accepted into Polish',
            subtitle: 'Polish department accepts incoming item',
            isNext: true,
          },
          {
            key: 'Cushion',
            title: 'Cushion',
            subtitle: 'Optional if item requires upholstery',
            isNext: false,
          },
          {
            key: 'Completed',
            title: 'Ready for Dispatch',
            subtitle: 'Or complete directly from Polish',
            isNext: false,
          },
          {
            key: 'Delivered',
            title: 'Dispatched / Delivered',
            subtitle: 'Mark as delivered & dispatched',
            isNext: false,
          },
        ];
      }
      return [
        {
          key: 'Cushion',
          title: 'Cushion',
          subtitle: 'Forward to Cushion (if applicable)',
          isNext: true,
        },
        {
          key: 'Completed',
          title: 'Ready for Dispatch',
          subtitle: 'Or complete directly from Polish',
          isNext: true,
        },
        {
          key: 'Delivered',
          title: 'Dispatched / Delivered',
          subtitle: 'Mark as delivered & dispatched',
          isNext: false,
        },
      ];
    case 'Cushion':
      if (!stageAccepted) {
        return [
          {
            key: 'CushionAccept',
            title: 'Accepted into Cushion',
            subtitle: 'Cushion department accepts incoming item',
            isNext: true,
          },
          {
            key: 'Completed',
            title: 'Ready for Dispatch',
            subtitle: 'Complete upholstery & forward to Dispatch',
            isNext: false,
          },
          {
            key: 'Delivered',
            title: 'Dispatched / Delivered',
            subtitle: 'Mark as delivered & dispatched',
            isNext: false,
          },
        ];
      }
      return [
        {
          key: 'Completed',
          title: 'Ready for Dispatch',
          subtitle: 'Complete upholstery & forward to Dispatch',
          isNext: true,
        },
        {
          key: 'Delivered',
          title: 'Dispatched / Delivered',
          subtitle: 'Mark as delivered & dispatched',
          isNext: false,
        },
      ];
    case 'Completed':
      return [
        {
          key: 'Delivered',
          title: 'Dispatched / Delivered',
          subtitle: 'Mark as delivered with required handover photo',
          isNext: true,
        },
      ];
    case 'Delivered':
    default:
      return [];
  }
}

function synthesizeLegacyEntries(subOrder: SubOrderItem): DisplayTimelineEntry[] {
  if (!subOrder.history || subOrder.history.length === 0) {
    return [
      {
        id: `legacy-init-${subOrder.id}`,
        stage: subOrder.stage,
        eventTitle: 'Order Created',
        timestampText: formatExactDateTime(subOrder.createdAt),
        actorName: 'Factory Staff',
        actorRole: 'Office',
        note: subOrder.specialNote || '',
        handoverPhoto: subOrder.referencePhoto || '',
      },
    ];
  }

  return subOrder.history.map((raw, idx) => {
    const parts = raw.split('|').map((p) => p.trim());
    const rawTime = parts[0] || '';
    const rawEmail = parts[1] || '';
    const rawAction = parts[2] || raw;

    const matchedAccount = FACTORY_ACCOUNTS.find(
      (a) => a.email.toLowerCase() === rawEmail.toLowerCase()
    );

    let formattedTime = rawTime;
    const parsedDate = rawTime ? new Date(rawTime.replace(' ', 'T')) : null;
    if (parsedDate && !Number.isNaN(parsedDate.getTime())) {
      formattedTime = formatExactDateTime(parsedDate);
    } else if (!formattedTime) {
      formattedTime = formatExactDateTime(subOrder.createdAt);
    }

    let stage: SubOrderStage = subOrder.stage;
    if (rawAction.includes('Awaiting') || rawAction.toLowerCase().includes('created')) {
      stage = 'Awaiting';
    } else if (rawAction.includes('Assembly')) {
      stage = 'Assembly';
    } else if (rawAction.includes('-> Polish')) {
      stage = 'Polish';
    } else if (rawAction.includes('-> Cushion')) {
      stage = 'Cushion';
    } else if (rawAction.includes('Completed')) {
      stage = 'Completed';
    } else if (rawAction.includes('Delivered')) {
      stage = 'Delivered';
    }

    const cleanTitle = rawAction
      .replace(/\s*->\s*(Awaiting|Assembly|Polish|Cushion|Completed|Delivered)$/i, '')
      .replace(/\(Awaiting\)/i, '')
      .trim();

    return {
      id: `legacy-${subOrder.id}-${idx}`,
      stage,
      eventTitle:
        idx === 0 && cleanTitle.toLowerCase().includes('created')
          ? 'Order Created'
          : cleanTitle || 'Stage Updated',
      timestampText: formattedTime,
      actorName: matchedAccount ? matchedAccount.label : rawEmail || 'Factory Staff',
      actorRole: matchedAccount ? matchedAccount.role : 'Staff',
      note: idx === 0 ? subOrder.specialNote || '' : '',
      handoverPhoto: idx === 0 ? subOrder.referencePhoto || '' : '',
    };
  });
}

export interface OrderTimelineProps {
  subOrder: SubOrderItem;
  events: TimelineEvent[];
  onViewPhoto: (photoUrl: string, title: string, subtitle: string) => void;
}

export function OrderTimeline({ subOrder, events, onViewPhoto }: OrderTimelineProps) {
  const rawEntries: DisplayTimelineEntry[] =
    events.length > 0
      ? events.map((ev) => ({
          id: ev.id,
          stage: ev.stage,
          eventTitle: ev.eventTitle,
          timestampText: ev.timestampText || formatExactDateTime(ev.createdAt),
          actorName: ev.actorName || ev.actorEmail,
          actorRole: ev.actorRole,
          note: ev.note,
          handoverPhoto: ev.handoverPhoto,
        }))
      : synthesizeLegacyEntries(subOrder);

  const entries = rawEntries.filter(
    (entry) => entry.eventTitle.trim().toLowerCase() !== 'accepted for dispatch'
  );

  const stageAccepted = isCurrentStageAccepted(subOrder, events);
  const upcomingStages = getUpcomingStages(subOrder.stage, stageAccepted);
  const totalStepsCount = entries.length + upcomingStages.length;

  return (
    <div className="space-y-0">
      {/* Every Separate Recorded Event (Order Created, Accept, Forward, Dispatched) */}
      {entries.map((entry, idx) => {
        const isLastEntry = idx === entries.length - 1;
        const isCurrentActive = isLastEntry && subOrder.stage !== 'Delivered';
        const hasNextItem = idx < totalStepsCount - 1;
        const nextIsPending = isLastEntry && upcomingStages.length > 0;

        return (
          <div key={entry.id} className="relative flex gap-3.5 pb-4 last:pb-0">
            {/* Vertical Connector Line */}
            {hasNextItem && (
              <div
                aria-hidden="true"
                className={`absolute left-[11px] top-6 bottom-0 w-0.5 ${
                  nextIsPending
                    ? 'border-l-2 border-dashed border-slate-300 bg-transparent'
                    : 'bg-[#15803D]/35'
                }`}
              />
            )}

            {/* Timeline Node Dot */}
            <div className="relative z-10 mt-0.5 shrink-0">
              {isCurrentActive ? (
                <div className="w-6 h-6 rounded-full bg-[#EA580C] text-white flex items-center justify-center ring-4 ring-orange-100">
                  <Clock className="w-3.5 h-3.5" />
                </div>
              ) : (
                <div className="w-6 h-6 rounded-full bg-[#15803D] text-white flex items-center justify-center ring-4 ring-[#DCFCE7]">
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                </div>
              )}
            </div>

            {/* Event Row: Action & Actor on Left, Exact Date & Time on Right */}
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-bold text-[#0F172A]">
                      {entry.eventTitle}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide whitespace-nowrap ${
                        isCurrentActive
                          ? 'bg-orange-50 text-[#C2410C] border border-orange-200/80'
                          : 'bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0]'
                      }`}
                    >
                      {isCurrentActive ? 'Latest' : 'Completed'}
                    </span>
                  </div>

                  {/* Actor Name & Role */}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
                    <User className="w-3 h-3 text-[#94A3B8] shrink-0" />
                    <span className="font-semibold text-[#334155]">{entry.actorName}</span>
                    <span className="text-slate-300">·</span>
                    <span>{entry.actorRole}</span>
                  </div>
                </div>

                {/* Exact Date & Time on the Right */}
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#334155] tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                  <Clock className="w-3 h-3 text-[#94A3B8] shrink-0" />
                  {entry.timestampText}
                </span>
              </div>

              {/* Attached Handover Photo & Optional Note */}
              {(entry.note || entry.handoverPhoto) && (
                <div className="mt-2 flex flex-col sm:flex-row sm:items-start gap-2.5">
                  {entry.handoverPhoto && (
                    <button
                      type="button"
                      onClick={() =>
                        onViewPhoto(
                          entry.handoverPhoto,
                          `${subOrder.subOrderCode} · ${entry.eventTitle}`,
                          `${entry.timestampText} · ${entry.actorName} (${entry.actorRole})`
                        )
                      }
                      aria-label={`View handover photo for ${entry.eventTitle}`}
                      className="group relative w-20 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0 cursor-pointer"
                    >
                      <img
                        src={entry.handoverPhoto}
                        alt={`Handover photo for ${entry.eventTitle}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <div className="absolute inset-0 bg-[#0F172A]/0 group-hover:bg-[#0F172A]/45 transition-colors flex items-center justify-center">
                        <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                      <span className="absolute bottom-0.5 right-0.5 px-1 py-0.5 rounded bg-[#0F172A]/80 text-white text-[9px] font-semibold flex items-center gap-0.5">
                        <Camera className="w-2.5 h-2.5" />
                      </span>
                    </button>
                  )}

                  {entry.note && (
                    <div className="flex-1 min-w-0 rounded-lg bg-white border border-slate-200/90 px-2.5 py-2 text-xs text-[#334155] leading-relaxed">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#64748B] uppercase tracking-wider mr-1.5">
                        <FileText className="w-2.5 h-2.5" />
                        Note:
                      </span>
                      <span className="whitespace-pre-wrap break-words">{entry.note}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Pending / Upcoming Stages */}
      {upcomingStages.map((upcoming, uIdx) => {
        const isLastUpcoming = uIdx === upcomingStages.length - 1;

        return (
          <div key={upcoming.key} className="relative flex gap-3.5 pb-3.5 last:pb-0">
            {!isLastUpcoming && (
              <div
                aria-hidden="true"
                className="absolute left-[11px] top-6 bottom-0 border-l-2 border-dashed border-slate-300"
              />
            )}

            <div className="relative z-10 mt-0.5 shrink-0">
              <div
                className={`w-6 h-6 rounded-full border-2 border-dashed flex items-center justify-center bg-white ${
                  upcoming.isNext
                    ? 'border-[#EA580C] text-[#EA580C]'
                    : 'border-slate-300 text-[#94A3B8]'
                }`}
              >
                <Circle className="w-2.5 h-2.5" />
              </div>
            </div>

            <div className="flex-1 min-w-0 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs sm:text-sm font-semibold ${
                    upcoming.isNext ? 'text-[#0F172A]' : 'text-[#64748B]'
                  }`}
                >
                  {upcoming.title}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0 ${
                    upcoming.isNext
                      ? 'bg-orange-50 text-[#C2410C] border border-orange-200/80'
                      : 'bg-slate-100 text-[#64748B]'
                  }`}
                >
                  {upcoming.isNext ? 'Next Step' : 'Pending'}
                </span>
              </div>
              <p className="text-[11px] text-[#64748B] mt-0.5">{upcoming.subtitle}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
