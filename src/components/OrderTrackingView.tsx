import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Download,
  Plus,
  Search,
  Trash2,
  History,
  ChevronRight,
  Calendar,
  CheckCircle2,
  ArrowRight,
  Truck,
  X,
  ImagePlus,
  Paintbrush,
  Sofa,
  FileText,
  ZoomIn,
  Clock,
  Camera,
  User,
  RotateCcw,
  AlertCircle,
  AlertTriangle,
  Tag,
  QrCode,
  Lock,
} from 'lucide-react';
import {
  addSubOrderToExistingOrder,
  createOrderWithSubOrders,
  deleteOrderAndSubOrders,
  deleteSingleSubOrder,
  transitionSubOrderStage,
  type NewSubOrderDraft,
} from '../firebase';
import {
  canAdvanceSubOrderStage,
  canCreateOrder,
  canDeleteOrder,
  canModifyExistingOrder,
  formatExactDateTime,
  formatTimestampShort,
  formatTodayDate,
  isPhotoRequiredForTransition,
  type FactorySession,
  type OrderItem,
  type OrderStatus,
  type SubOrderItem,
  type SubOrderStage,
  type TimelineEvent,
} from '../types';
import { compressReferencePhoto } from '../utils/imageCompress';
import { QrCodeImage } from '../utils/codes';
import { computeWorkloadSummary } from '../utils/stageAging';
import { isCurrentStageAccepted, OrderTimeline } from './OrderTimeline';
import { StickerPreviewModal } from './StickerPreviewModal';
import { QrScannerModal } from './QrScannerModal';
import type { ConfirmDialogState } from './Overlays';

interface OrderTrackingViewProps {
  uid: string;
  session: FactorySession;
  orders: OrderItem[];
  subOrders: SubOrderItem[];
  timelineEvents: TimelineEvent[];
  agingThresholdHours: number;
  initialJumpTarget?: { orderId: string; subOrderId?: string } | null;
  onClearJumpTarget?: () => void;
  onBack: () => void;
  onDenied: (reason: string) => void;
  onSuccess: (msg: string) => void;
  onConfirm: (dialog: ConfirmDialogState) => void;
}

const STAGE_COLORS: Record<SubOrderStage, string> = {
  Awaiting: 'bg-[#F2EDE6] text-[#5C534A]',
  Assembly: 'bg-[#F5ECE2] text-[#8C5B2E]',
  Polish: 'bg-[#FEF7E6] text-[#A16207]',
  Cushion: 'bg-[#F0ECE8] text-[#4A3B31]',
  Completed: 'bg-[#EAF4EE] text-[#1F6E4A]',
  Delivered: 'bg-[#1A1613] text-[#F6F3EE]',
};

function createEmptyDraft(): NewSubOrderDraft {
  return {
    itemName: '',
    quantity: 1,
    polishSpec: '',
    cushionSpec: '',
    specialNote: '',
    referencePhoto: '',
  };
}

function getSubOrderSuffix(idx: number): string {
  return String.fromCharCode(65 + (idx % 26)) + (idx >= 26 ? String(Math.floor(idx / 26)) : '');
}

interface SubOrderDraftCardProps {
  codeLabel: string;
  draft: NewSubOrderDraft;
  canRemove: boolean;
  onChange: (next: NewSubOrderDraft) => void;
  onRemove?: () => void;
}

function SubOrderDraftCard({
  codeLabel,
  draft,
  canRemove,
  onChange,
  onRemove,
}: SubOrderDraftCardProps) {
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError('');
    setPhotoBusy(true);
    try {
      const compressed = await compressReferencePhoto(file);
      onChange({ ...draft, referencePhoto: compressed });
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to attach photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <div className="bg-[#FAF8F5] border border-[#E6DFD5] rounded-xl p-4 space-y-3.5">
      {/* Sub-Card Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EAE3D9]">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-[#F5ECE2] text-[#8C5B2E] tabular-nums">
            {codeLabel}
          </span>
          <span className="text-xs font-semibold text-[#6B6259]">Item Specification</span>
        </div>
        {canRemove && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove item ${codeLabel}`}
            className="min-h-[32px] px-2 rounded-lg text-xs font-semibold text-[#8E8377] hover:text-[#B42318] hover:bg-[#FDF0EE] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            Remove
          </button>
        )}
      </div>

      {/* 1. Product Name & Quantity */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-3">
          <label className="block text-[11px] font-bold text-[#4A423B] mb-1">
            PRODUCT NAME *
          </label>
          <input
            type="text"
            required
            maxLength={120}
            value={draft.itemName}
            onChange={(e) => onChange({ ...draft, itemName: e.target.value })}
            placeholder="e.g., Sofa Royal"
            className="w-full h-10 px-3 rounded-xl border border-[#DFD7CC] bg-white text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15"
          />
        </div>
        <div className="sm:col-span-1">
          <label className="block text-[11px] font-bold text-[#4A423B] mb-1">
            QUANTITY *
          </label>
          <input
            type="number"
            min={1}
            max={100000}
            required
            value={draft.quantity}
            onChange={(e) =>
              onChange({
                ...draft,
                quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
              })
            }
            className="w-full h-10 px-3 rounded-xl border border-[#DFD7CC] bg-white text-sm font-mono font-semibold text-center text-[#1A1613] tabular-nums focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15"
          />
        </div>
      </div>

      {/* 2. Polish Specifications & 3. Cushion / Fabric Specifications */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-[#4A423B] mb-1">
            POLISH SPECIFICATIONS
          </label>
          <input
            type="text"
            maxLength={200}
            value={draft.polishSpec}
            onChange={(e) => onChange({ ...draft, polishSpec: e.target.value })}
            placeholder="e.g., Walnut Finish, Matte PU"
            className="w-full h-10 px-3 rounded-xl border border-[#DFD7CC] bg-white text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#4A423B] mb-1">
            CUSHION / FABRIC SPECIFICATIONS
          </label>
          <input
            type="text"
            maxLength={200}
            value={draft.cushionSpec}
            onChange={(e) => onChange({ ...draft, cushionSpec: e.target.value })}
            placeholder="e.g., Royal Blue Velvet, High-Density Foam"
            className="w-full h-10 px-3 rounded-xl border border-[#DFD7CC] bg-white text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15"
          />
        </div>
      </div>

      {/* 4. Special / Customization Note */}
      <div>
        <label className="block text-[11px] font-bold text-[#4A423B] mb-1">
          SPECIAL / CUSTOMIZATION NOTE
        </label>
        <textarea
          rows={2}
          maxLength={600}
          value={draft.specialNote}
          onChange={(e) => onChange({ ...draft, specialNote: e.target.value })}
          placeholder="Enter any custom size, design changes, or special notes for this item..."
          className="w-full p-3 rounded-xl border border-[#DFD7CC] bg-white text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15 resize-none"
        />
      </div>

      {/* 5. Reference Photo Upload (1 Photo per Item) */}
      <div>
        <label className="block text-[11px] font-bold text-[#4A423B] mb-1.5">
          REFERENCE PHOTO (1 PHOTO)
        </label>

        {draft.referencePhoto ? (
          <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[#E6DFD5] bg-white">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={draft.referencePhoto}
                alt={`Reference preview for ${draft.itemName || codeLabel}`}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-lg object-cover border border-[#E6DFD5] shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#1A1613] truncate">
                  Reference Photo Attached
                </p>
                <p className="text-[11px] text-[#6B6259] mt-0.5">
                  Visible to Production, Polish &amp; Cushion teams
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPhotoError('');
                onChange({ ...draft, referencePhoto: '' });
              }}
              aria-label="Remove reference photo"
              className="min-h-[38px] min-w-[38px] rounded-lg border border-[#E6DFD5] text-[#6B6259] hover:text-[#B42318] hover:bg-[#FDF0EE] hover:border-[#F3CBC6] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <label className="flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-dashed border-[#D3C6B4] hover:border-[#B47B44] bg-white hover:bg-[#F5ECE2]/40 text-xs font-bold text-[#8C5B2E] cursor-pointer transition-colors">
            <ImagePlus className="w-4 h-4 shrink-0" />
            <span>{photoBusy ? 'Processing Photo...' : '+ Add Reference Photo'}</span>
            <input
              type="file"
              accept="image/*"
              disabled={photoBusy}
              onChange={handlePhotoSelect}
              className="hidden"
            />
          </label>
        )}

        {photoError && (
          <p className="text-xs font-medium text-[#B42318] mt-1.5">{photoError}</p>
        )}
      </div>
    </div>
  );
}

export function OrderTrackingView({
  uid,
  session,
  orders,
  subOrders,
  timelineEvents,
  agingThresholdHours,
  initialJumpTarget,
  onClearJumpTarget,
  onBack,
  onDenied,
  onSuccess,
  onConfirm,
}: OrderTrackingViewProps) {
  const [activeTab, setActiveTab] = useState<OrderStatus>('Active');
  const [search, setSearch] = useState('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [historySubOrder, setHistorySubOrder] = useState<SubOrderItem | null>(null);
  const [photoLightbox, setPhotoLightbox] = useState<{
    src: string;
    title: string;
    subtitle: string;
  } | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);

  // Sticker Preview Modal & QR Scanner Modal (opened only on explicit click)
  const [stickerPreview, setStickerPreview] = useState<{
    order: OrderItem;
    items: SubOrderItem[];
  } | null>(null);
  const [showScanner, setShowScanner] = useState(false);
  const [highlightedSubId, setHighlightedSubId] = useState<string | null>(null);

  // Stage Handover Modal State (captures optional note & direct camera handover photo + exact timestamp)
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingTransition, setPendingTransition] = useState<{
    sub: SubOrderItem;
    nextStage: SubOrderStage;
    eventTitle: string;
    requiresPhoto: boolean;
  } | null>(null);
  const [handoverNote, setHandoverNote] = useState('');
  const [handoverPhoto, setHandoverPhoto] = useState('');
  const [handoverPhotoBusy, setHandoverPhotoBusy] = useState(false);
  const [handoverPhotoError, setHandoverPhotoError] = useState('');

  // Create New Main Order Modal
  const [showNewOrderModal, setShowNewOrderModal] = useState(false);
  const [orderNo, setOrderNo] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [targetDate, setTargetDate] = useState(formatTodayDate());
  const [draftItems, setDraftItems] = useState<NewSubOrderDraft[]>([createEmptyDraft()]);

  // Add Sub-Order Modal (inside Order Detail)
  const [showAddSubModal, setShowAddSubModal] = useState(false);
  const [newSubDraft, setNewSubDraft] = useState<NewSubOrderDraft>(createEmptyDraft());

  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!initialJumpTarget) return;
    const matchedOrder = orders.find((o) => o.id === initialJumpTarget.orderId);
    if (matchedOrder) {
      setActiveTab(matchedOrder.status);
      setSelectedOrderId(matchedOrder.id);
      if (initialJumpTarget.subOrderId) {
        setHighlightedSubId(initialJumpTarget.subOrderId);
      }
      onClearJumpTarget?.();
    }
  }, [initialJumpTarget, orders, onClearJumpTarget]);

  useEffect(() => {
    if (!highlightedSubId) return;
    const el = document.getElementById(`sub-card-${highlightedSubId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const timer = window.setTimeout(() => setHighlightedSubId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [highlightedSubId, selectedOrderId]);

  // Clean up any open modals whenever switching tabs or order view
  useEffect(() => {
    setPendingTransition(null);
    setHandoverNote('');
    setHandoverPhoto('');
    setHandoverPhotoError('');
    setHistorySubOrder(null);
    setPhotoLightbox(null);
    setShowAddSubModal(false);
    setStickerPreview(null);
  }, [activeTab, selectedOrderId]);

  // Clean up stale detail/modal state if an order or sub-order is deleted
  useEffect(() => {
    if (selectedOrderId && !orders.some((o) => o.id === selectedOrderId)) {
      setSelectedOrderId(null);
    }
  }, [orders, selectedOrderId]);

  useEffect(() => {
    if (historySubOrder && !subOrders.some((s) => s.id === historySubOrder.id)) {
      setHistorySubOrder(null);
    }
    if (pendingTransition && !subOrders.some((s) => s.id === pendingTransition.sub.id)) {
      setPendingTransition(null);
      setHandoverNote('');
      setHandoverPhoto('');
      setHandoverPhotoError('');
    }
  }, [subOrders, historySubOrder, pendingTransition]);

  const handleScanCodeMatch = useCallback(
    (rawCode: string): { ok: boolean; error?: string } => {
      const normalized = rawCode.trim().replace(/^#/, '').toUpperCase();
      if (!normalized) {
        return { ok: false, error: 'Empty code scanned.' };
      }

      // 1. Exact Sub-Order ID match (e.g. "001-A")
      let matchedSub = subOrders.find(
        (s) => s.subOrderCode.trim().toUpperCase() === normalized
      );

      // 2. Fallback: sub-order code contained inside a prefixed QR string
      if (!matchedSub) {
        matchedSub = subOrders.find((s) =>
          normalized.includes(s.subOrderCode.trim().toUpperCase())
        );
      }

      if (matchedSub) {
        const parentOrder = orders.find((o) => o.id === matchedSub!.orderId);
        if (parentOrder) {
          setShowScanner(false);
          setActiveTab(parentOrder.status);
          setSelectedOrderId(parentOrder.id);
          setHighlightedSubId(matchedSub.id);
          onSuccess(`Opened ${matchedSub.subOrderCode} · ${matchedSub.itemName}`);
          return { ok: true };
        }
      }

      // 3. Exact Main Order No match (e.g. "001")
      const matchedOrder = orders.find(
        (o) => o.orderNo.trim().replace(/^#/, '').toUpperCase() === normalized
      );
      if (matchedOrder) {
        setShowScanner(false);
        setActiveTab(matchedOrder.status);
        setSelectedOrderId(matchedOrder.id);
        setHighlightedSubId(null);
        onSuccess(`Opened Order #${matchedOrder.orderNo} · ${matchedOrder.customerName}`);
        return { ok: true };
      }

      return {
        ok: false,
        error: `No order or sub-order found matching "${rawCode}".`,
      };
    },
    [orders, subOrders, onSuccess]
  );

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const selectedOrderSubs = useMemo(
    () => subOrders.filter((s) => s.orderId === selectedOrderId),
    [subOrders, selectedOrderId]
  );

  const timelineEventsBySubId = useMemo(() => {
    const map = new Map<string, TimelineEvent[]>();
    timelineEvents.forEach((ev) => {
      const list = map.get(ev.subOrderId);
      if (list) {
        list.push(ev);
      } else {
        map.set(ev.subOrderId, [ev]);
      }
    });
    return map;
  }, [timelineEvents]);

  // Top Order Counters
  const activeCount = useMemo(
    () => orders.filter((o) => o.status === 'Active').length,
    [orders]
  );
  const completedCount = useMemo(
    () => orders.filter((o) => o.status === 'Completed').length,
    [orders]
  );
  const deliveredCount = useMemo(
    () => orders.filter((o) => o.status === 'Delivered').length,
    [orders]
  );

  // Stage Workload, Bottleneck & Aging Metrics
  const workload = useMemo(
    () => computeWorkloadSummary(subOrders, timelineEvents, agingThresholdHours, nowMs),
    [subOrders, timelineEvents, agingThresholdHours, nowMs]
  );

  // Recent Activity for Notification Bell Drawer
  const recentNotifications = useMemo(() => {
    if (timelineEvents.length > 0) {
      return [...timelineEvents]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 15)
        .map((ev) => {
          const matchedSub = subOrders.find((s) => s.id === ev.subOrderId);
          return {
            id: ev.id,
            code: ev.subOrderCode,
            item: matchedSub
              ? `${matchedSub.itemName} (${matchedSub.customerName})`
              : ev.eventTitle,
            text: `${ev.eventTitle} · ${ev.actorName} (${ev.actorRole}) · ${ev.timestampText}`,
            updatedAt: ev.createdAt.getTime(),
          };
        });
    }

    const entries: { id: string; code: string; item: string; text: string; updatedAt: number }[] = [];
    subOrders.forEach((s) => {
      const lastEntry = s.history[s.history.length - 1];
      if (lastEntry) {
        entries.push({
          id: `${s.id}-${s.history.length}`,
          code: s.subOrderCode,
          item: `${s.itemName} (${s.customerName})`,
          text: lastEntry,
          updatedAt: s.updatedAt.getTime(),
        });
      }
    });
    return entries.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 15);
  }, [timelineEvents, subOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (o.status !== activeTab) return false;
      if (!q) return true;
      const matchingSub = subOrders.some(
        (s) =>
          s.orderId === o.id &&
          (s.itemName.toLowerCase().includes(q) ||
            s.polishSpec.toLowerCase().includes(q) ||
            s.cushionSpec.toLowerCase().includes(q))
      );
      return (
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        matchingSub
      );
    });
  }, [orders, subOrders, activeTab, search]);

  const computeNextOrderNo = () => {
    const nums = orders
      .map((o) => parseInt(o.orderNo.replace(/\D/g, ''), 10))
      .filter((n) => !Number.isNaN(n));
    const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
    return String(maxNum + 1).padStart(3, '0');
  };

  const handleOpenNewOrder = () => {
    if (!canCreateOrder(session.role)) {
      onDenied(`Access Denied: ${session.role} accounts cannot create new orders.`);
      return;
    }
    setOrderNo(computeNextOrderNo());
    setCustomerName('');
    setTargetDate(formatTodayDate());
    setDraftItems([createEmptyDraft()]);
    setShowNewOrderModal(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateOrder(session.role)) {
      onDenied(`Access Denied: ${session.role} accounts cannot create new orders.`);
      return;
    }
    const validItems = draftItems.filter((d) => d.itemName.trim().length > 0);
    if (!orderNo.trim() || !customerName.trim() || validItems.length === 0) return;

    setSaving(true);
    try {
      const now = new Date();
      await createOrderWithSubOrders(
        uid,
        orderNo,
        customerName,
        targetDate,
        validItems,
        session,
        formatTimestampShort(now),
        formatExactDateTime(now)
      );
      setShowNewOrderModal(false);
      setActiveTab('Active');
      onSuccess(`Order ${orderNo} created with ${validItems.length} item(s).`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (!canModifyExistingOrder(session.role)) {
      onDenied(
        `Order Locked: Existing order details and items cannot be edited or added by ${session.role} accounts.`
      );
      return;
    }
    if (!newSubDraft.itemName.trim()) return;
    setSaving(true);
    try {
      const now = new Date();
      await addSubOrderToExistingOrder(
        uid,
        selectedOrder,
        selectedOrderSubs,
        newSubDraft,
        session,
        formatTimestampShort(now),
        formatExactDateTime(now)
      );
      setShowAddSubModal(false);
      setNewSubDraft(createEmptyDraft());
      onSuccess('Sub-order added.');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestStageAction = (
    sub: SubOrderItem,
    nextStage: SubOrderStage,
    eventTitle: string
  ) => {
    if (!canAdvanceSubOrderStage(session.role, sub.stage, nextStage)) {
      onDenied(
        `Access Denied: ${session.role} cannot move "${sub.subOrderCode}" from ${sub.stage} to ${nextStage}.`
      );
      return;
    }
    const requiresPhoto = isPhotoRequiredForTransition(sub.stage, nextStage);
    setHandoverNote('');
    setHandoverPhoto('');
    setHandoverPhotoError('');
    setPendingTransition({ sub, nextStage, eventTitle, requiresPhoto });

    // Open device camera directly on every forward, completion, and dispatch action
    if (requiresPhoto) {
      cameraInputRef.current?.click();
    }
  };

  const handleHandoverPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setHandoverPhotoError('');
    setHandoverPhotoBusy(true);
    try {
      const compressed = await compressReferencePhoto(file);
      setHandoverPhoto(compressed);
    } catch (err) {
      setHandoverPhotoError(err instanceof Error ? err.message : 'Unable to process captured photo.');
    } finally {
      setHandoverPhotoBusy(false);
    }
  };

  const handleConfirmStageTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingTransition) return;
    const { sub, nextStage, eventTitle } = pendingTransition;
    const requiresPhoto = isPhotoRequiredForTransition(sub.stage, nextStage);

    if (!canAdvanceSubOrderStage(session.role, sub.stage, nextStage)) {
      setPendingTransition(null);
      onDenied(
        `Access Denied: ${session.role} cannot move "${sub.subOrderCode}" from ${sub.stage} to ${nextStage}.`
      );
      return;
    }

    if (requiresPhoto && !handoverPhoto.trim()) {
      setHandoverPhotoError(
        'Camera photo is compulsory for all forward, completion, and dispatch actions. Please capture a photo to proceed.'
      );
      return;
    }

    const noteToSave = handoverNote;
    const photoToSave = handoverPhoto;

    // Close handover modal immediately & synchronously before async Firestore sync
    setPendingTransition(null);
    setHandoverNote('');
    setHandoverPhoto('');
    setHandoverPhotoError('');

    setBusyId(sub.id);
    try {
      const now = new Date();
      const siblings = subOrders.filter((s) => s.orderId === sub.orderId);
      await transitionSubOrderStage(
        uid,
        sub,
        siblings,
        nextStage,
        session,
        eventTitle,
        formatTimestampShort(now),
        formatExactDateTime(now),
        noteToSave,
        photoToSave
      );
      onSuccess(`${sub.subOrderCode} · ${eventTitle} logged.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOrder = (order: OrderItem) => {
    if (!canDeleteOrder(session.role)) {
      onDenied(`Access Denied: Only Admin accounts can delete orders.`);
      return;
    }
    const relatedSubIds = subOrders.filter((s) => s.orderId === order.id).map((s) => s.id);
    const relatedEventIds = timelineEvents.filter((e) => e.orderId === order.id).map((e) => e.id);
    onConfirm({
      title: `Delete Order ${order.orderNo}?`,
      message: `This will permanently delete Order ${order.orderNo} (${order.customerName}) and all ${relatedSubIds.length} sub-order item(s).`,
      confirmLabel: 'Delete Order & All Items',
      destructive: true,
      onConfirm: async () => {
        // Immediately clear any open order detail / modal state before background cloud delete
        setPendingTransition(null);
        setHistorySubOrder(null);
        setPhotoLightbox(null);
        setShowAddSubModal(false);
        setStickerPreview(null);
        if (selectedOrderId === order.id) {
          setSelectedOrderId(null);
        }
        await deleteOrderAndSubOrders(order.id, relatedSubIds, relatedEventIds);
        onSuccess(`Order ${order.orderNo} deleted.`);
      },
    });
  };

  const handleDeleteSubOrder = (sub: SubOrderItem) => {
    if (!canDeleteOrder(session.role)) {
      onDenied('Access Denied: Only Admin accounts can delete sub-orders.');
      return;
    }
    const remaining = subOrders.filter((s) => s.orderId === sub.orderId && s.id !== sub.id);
    const relatedEventIds = timelineEvents.filter((e) => e.subOrderId === sub.id).map((e) => e.id);
    onConfirm({
      title: `Delete ${sub.subOrderCode}?`,
      message: `Remove "${sub.itemName}" (${sub.quantity} units) from Order ${sub.orderNo}?`,
      confirmLabel: 'Delete Item',
      destructive: true,
      onConfirm: async () => {
        if (historySubOrder?.id === sub.id) {
          setHistorySubOrder(null);
        }
        if (pendingTransition?.sub.id === sub.id) {
          setPendingTransition(null);
        }
        await deleteSingleSubOrder(sub, remaining, relatedEventIds);
        onSuccess(`${sub.subOrderCode} deleted.`);
      },
    });
  };

  const handleExportCsv = () => {
    const headers = [
      'Order No',
      'Customer',
      'Target Date',
      'Order Status',
      'Sub-Order Code',
      'Item Name',
      'Units',
      'Stage',
      'Polish Specifications',
      'Cushion / Fabric Specifications',
      'Special / Customization Note',
    ];
    const rows: string[][] = [];
    orders.forEach((o) => {
      const subs = subOrders.filter((s) => s.orderId === o.id);
      if (subs.length === 0) {
        rows.push([o.orderNo, o.customerName, o.targetDate, o.status, '-', '-', '0', '-', '', '', '']);
      } else {
        subs.forEach((s) => {
          rows.push([
            o.orderNo,
            o.customerName,
            o.targetDate,
            o.status,
            s.subOrderCode,
            s.itemName,
            String(s.quantity),
            s.stage,
            s.polishSpec,
            s.cushionSpec,
            s.specialNote,
          ]);
        });
      }
    });
    const escapeCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [headers, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `swaraj-orders-${formatTodayDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onSuccess('Orders exported to CSV.');
  };

  // --- SUB-ORDER DETAIL VIEW ---
  if (selectedOrder) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Persistent Direct Camera Capture Input (triggered synchronously on Forward/Retake) */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          disabled={handoverPhotoBusy}
          onChange={handleHandoverPhotoSelect}
          className="hidden"
        />

        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedOrderId(null)}
              aria-label="Back to orders"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] flex items-center justify-center text-[#1A1613] cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#1A1613] tabular-nums">
                  Order <span className="font-mono">#{selectedOrder.orderNo}</span>
                </h1>
                <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-[#F5ECE2] text-[#8C5B2E] whitespace-nowrap">
                  {selectedOrder.status}
                </span>
              </div>
              <p className="text-xs text-[#6B6259] truncate mt-0.5">
                {selectedOrder.customerName} · Target:{' '}
                <span className="font-mono tabular-nums">{selectedOrder.targetDate}</span>
                <span className="hidden sm:inline">
                  {' '}
                  · Created:{' '}
                  <span className="font-mono tabular-nums">
                    {formatExactDateTime(selectedOrder.createdAt)}
                  </span>
                </span>
                {!canModifyExistingOrder(session.role) && (
                  <span className="inline-flex items-center gap-1 ml-2 text-[#8E8377] font-medium">
                    <Lock className="w-3 h-3 shrink-0" />
                    Order Locked
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setStickerPreview({
                  order: selectedOrder,
                  items: selectedOrderSubs,
                })
              }
              className="min-h-[44px] px-3.5 rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] text-[#1A1613] text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Tag className="w-4 h-4 text-[#966332]" />
              <span>Sticker</span>
            </button>

            {canModifyExistingOrder(session.role) && (
              <button
                type="button"
                onClick={() => {
                  if (!canModifyExistingOrder(session.role)) {
                    onDenied(
                      `Order Locked: Existing order details and items cannot be edited or added by ${session.role} accounts.`
                    );
                    return;
                  }
                  setNewSubDraft(createEmptyDraft());
                  setShowAddSubModal(true);
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Add Item
              </button>
            )}
          </div>
        </div>

        {/* Single Main Order QR Code Card */}
        <div className="bg-white border border-[#E6DFD5] rounded-2xl p-4 mb-5 shadow-xs flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#8C5B2E]">
              Order QR Code
            </p>
            <p className="font-mono text-lg sm:text-xl font-bold text-[#1A1613] mt-0.5 tabular-nums">
              Order #{selectedOrder.orderNo}
            </p>
            <p className="text-xs text-[#6B6259] mt-1 truncate">
              {selectedOrder.customerName} · {selectedOrderSubs.length} item
              {selectedOrderSubs.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex flex-col items-center rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] p-2 shrink-0">
            <QrCodeImage value={selectedOrder.orderNo} size={84} />
            <span className="mt-1 font-mono text-[11px] font-bold text-[#1A1613] tabular-nums">
              #{selectedOrder.orderNo}
            </span>
          </div>
        </div>

        {/* Sub-Order Cards */}
        <div className="space-y-4">
          {selectedOrderSubs.length === 0 ? (
            <div className="bg-white border border-[#E6DFD5] rounded-2xl p-8 text-center">
              <p className="text-sm font-semibold text-[#1A1613]">No sub-orders in this order</p>
            </div>
          ) : (
            selectedOrderSubs.map((sub) => {
              const isBusy = busyId === sub.id;
              const hasSpecs = Boolean(
                sub.polishSpec || sub.cushionSpec || sub.specialNote || sub.referencePhoto
              );
              const subEvents = timelineEventsBySubId.get(sub.id) || [];
              const stageAccepted = isCurrentStageAccepted(sub, subEvents);
              const isHighlighted = highlightedSubId === sub.id;
              const aging = workload.agingBySubId.get(sub.id);

              return (
                <div
                  key={sub.id}
                  id={`sub-card-${sub.id}`}
                  className={`bg-white rounded-2xl p-4 sm:p-5 shadow-xs transition-all ${
                    isHighlighted
                      ? 'border-2 border-[#B47B44] ring-4 ring-[#B47B44]/15'
                      : aging?.isDelayed
                        ? 'border border-[#F3CBC6]'
                        : 'border border-[#E6DFD5]'
                  }`}
                >
                  {/* Top Row: Code, Product Name, Units, Stage & Print/History/Delete Controls */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[#966332] tabular-nums">
                          {sub.subOrderCode}
                        </span>
                        <span className="text-base font-bold text-[#1A1613] break-words">
                          {sub.itemName}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-[#6B6259]">
                        <span className="font-mono font-semibold tabular-nums">
                          {sub.quantity} units
                        </span>
                        <span className="text-[#D4CBC0]">·</span>
                        <span
                          className={`px-2 py-0.5 rounded-md font-bold ${STAGE_COLORS[sub.stage]}`}
                        >
                          {sub.stage}
                          {(sub.stage === 'Polish' || sub.stage === 'Cushion') && !stageAccepted
                            ? ' · Awaiting Accept'
                            : ''}
                        </span>
                        {aging && (
                          aging.isDelayed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDF0EE] border border-[#F3CBC6] text-[#B42318] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              Delayed · {aging.durationLabel} (&gt;{agingThresholdHours}h)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-[#EAE3D9] text-[#6B6259] font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap">
                              <Clock className="w-3 h-3 shrink-0 text-[#966332]" />
                              {aging.durationLabel} in stage
                            </span>
                          )
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setStickerPreview({
                            order: selectedOrder,
                            items: [sub],
                          })
                        }
                        className="min-h-[38px] px-2.5 rounded-xl border border-[#E6DFD5] hover:bg-[#F6F3EE] text-xs font-semibold text-[#3A322C] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Tag className="w-3.5 h-3.5 text-[#966332]" />
                        Sticker
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistorySubOrder(sub)}
                        className="min-h-[38px] px-2.5 rounded-xl border border-[#E6DFD5] hover:bg-[#F6F3EE] text-xs font-semibold text-[#3A322C] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <History className="w-3.5 h-3.5 text-[#966332]" />
                        View History
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSubOrder(sub)}
                        aria-label={`Delete ${sub.subOrderCode}`}
                        className="min-h-[38px] min-w-[38px] rounded-xl text-[#9A8F83] hover:text-[#B42318] hover:bg-[#FDF0EE] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Manufacturing Specifications & Reference Photo (Visible across all departments) */}
                  {hasSpecs && (
                    <div className="mt-4 pt-3.5 border-t border-[#EFEAE2] flex flex-col sm:flex-row gap-4">
                      {sub.referencePhoto && (
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoLightbox({
                              src: sub.referencePhoto,
                              title: `${sub.subOrderCode} · ${sub.itemName}`,
                              subtitle: `Reference Photo · ${sub.customerName}`,
                            })
                          }
                          className="group relative w-full sm:w-28 h-40 sm:h-28 rounded-xl overflow-hidden border border-[#E6DFD5] bg-[#FAF8F5] shrink-0 cursor-pointer"
                          aria-label={`View reference photo for ${sub.itemName}`}
                        >
                          <img
                            src={sub.referencePhoto}
                            alt={`Reference photo for ${sub.itemName}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1A1613]/75 to-transparent px-2 py-1.5 flex items-center justify-center gap-1 text-[10px] font-semibold text-white">
                            <ZoomIn className="w-3 h-3" />
                            View Photo
                          </div>
                        </button>
                      )}

                      <div className="flex-1 min-w-0 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {sub.polishSpec && (
                            <div className="rounded-xl bg-[#FAF8F5] border border-[#EFEAE2] px-3 py-2">
                              <p className="text-[11px] font-bold text-[#8C5B2E] flex items-center gap-1.5">
                                <Paintbrush className="w-3 h-3 shrink-0" />
                                Polish Specifications
                              </p>
                              <p className="text-xs sm:text-sm font-medium text-[#1A1613] mt-0.5 break-words">
                                {sub.polishSpec}
                              </p>
                            </div>
                          )}

                          {sub.cushionSpec && (
                            <div className="rounded-xl bg-[#FAF8F5] border border-[#EFEAE2] px-3 py-2">
                              <p className="text-[11px] font-bold text-[#5C4634] flex items-center gap-1.5">
                                <Sofa className="w-3 h-3 shrink-0" />
                                Cushion / Fabric
                              </p>
                              <p className="text-xs sm:text-sm font-medium text-[#1A1613] mt-0.5 break-words">
                                {sub.cushionSpec}
                              </p>
                            </div>
                          )}
                        </div>

                        {sub.specialNote && (
                          <div className="rounded-xl bg-[#FAF8F5] border border-[#EFEAE2] px-3 py-2">
                            <p className="text-[11px] font-bold text-[#6B6259] flex items-center gap-1.5">
                              <FileText className="w-3 h-3 shrink-0" />
                              Special / Customization Note
                            </p>
                            <p className="text-xs sm:text-sm text-[#2C2520] mt-0.5 whitespace-pre-wrap break-words leading-relaxed">
                              {sub.specialNote}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Chronological Order / Sub-Order Timeline */}
                  <div className="mt-4 pt-3.5 border-t border-[#EFEAE2]">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <p className="text-xs font-bold tracking-wide text-[#4A423B] uppercase flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#B47B44]" />
                        Stage Timeline
                      </p>
                      <span className="text-[11px] font-mono font-semibold text-[#8E8377] tabular-nums">
                        {subEvents.length > 0 ? subEvents.length : Math.max(1, sub.history.length)}{' '}
                        logged
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#FCFBF9] border border-[#EFEAE2] p-3.5 sm:p-4">
                      <OrderTimeline
                        subOrder={sub}
                        events={subEvents}
                        onViewPhoto={(src, title, subtitle) =>
                          setPhotoLightbox({ src, title, subtitle })
                        }
                      />
                    </div>
                  </div>

                  {/* Stage Workflow Action Buttons (Always visible for stage, Denied if unauthorized role) */}
                  <div className="mt-4 pt-3.5 border-t border-[#EFEAE2] flex flex-wrap items-center gap-2.5">
                    {sub.stage === 'Awaiting' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleRequestStageAction(sub, 'Assembly', 'Accepted into Production')
                        }
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1A1613] hover:bg-[#2C2520] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#D4A373]" />
                        ACCEPT ORDER
                      </button>
                    )}

                    {sub.stage === 'Assembly' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleRequestStageAction(sub, 'Polish', 'Forwarded to Polish')
                        }
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Camera className="w-4 h-4 shrink-0" />
                        Forward to Polish
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}

                    {sub.stage === 'Polish' &&
                      (!stageAccepted ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleRequestStageAction(sub, 'Polish', 'Accepted into Polish')
                          }
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1A1613] hover:bg-[#2C2520] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4 text-[#D4A373]" />
                          ACCEPT IN POLISH
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleRequestStageAction(sub, 'Cushion', 'Forwarded to Cushion')
                            }
                            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#5C4634] hover:bg-[#493728] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            <Camera className="w-4 h-4 shrink-0" />
                            Forward to Cushion
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleRequestStageAction(
                                sub,
                                'Completed',
                                'Polish Completed · Ready for Dispatch'
                              )
                            }
                            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1F6E4A] hover:bg-[#17573A] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                          >
                            <Camera className="w-4 h-4 shrink-0" />
                            Complete
                          </button>
                        </>
                      ))}

                    {sub.stage === 'Cushion' &&
                      (!stageAccepted ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleRequestStageAction(sub, 'Cushion', 'Accepted into Cushion')
                          }
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1A1613] hover:bg-[#2C2520] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4 text-[#D4A373]" />
                          ACCEPT IN CUSHION
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleRequestStageAction(sub, 'Completed', 'Ready for Dispatch')
                          }
                          className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1F6E4A] hover:bg-[#17573A] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Camera className="w-4 h-4 shrink-0" />
                          Complete
                        </button>
                      ))}

                    {sub.stage === 'Completed' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRequestStageAction(sub, 'Delivered', 'Dispatched')}
                        className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1A1613] hover:bg-[#2C2520] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Camera className="w-4 h-4 text-[#D4A373] shrink-0" />
                        <Truck className="w-4 h-4 text-[#D4A373] shrink-0" />
                        MARK AS DELIVERED
                      </button>
                    )}

                    {sub.stage === 'Delivered' && (
                      <div className="w-full py-2.5 px-3 rounded-xl bg-[#EAF4EE] text-[#1F6E4A] text-xs font-semibold flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Delivered &amp; Dispatched
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Delete Order & All Items */}
        <div className="mt-6 pt-5 border-t border-[#E6DFD5]">
          <button
            type="button"
            onClick={() => handleDeleteOrder(selectedOrder)}
            className="w-full min-h-[46px] rounded-xl border border-[#F3CBC6] bg-[#FDF0EE] hover:bg-[#FADFD9] text-[#B42318] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Delete Order &amp; All Items
          </button>
        </div>

        {/* MODAL: Stage Handover Confirmation (Logs Exact Timestamp, Actor, Note & Handover Photo) */}
        {pendingTransition && (
          <div
            className="fixed inset-0 z-50 bg-[#1A1613]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setPendingTransition(null)}
          >
            <form
              onSubmit={handleConfirmStageTransition}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white border border-[#E6DFD5] rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#EFEAE2] bg-[#FCFBF9] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold text-[#1A1613]">
                    {pendingTransition.eventTitle}
                  </h3>
                  <p className="text-xs text-[#6B6259] mt-0.5 truncate">
                    <span className="font-mono font-bold text-[#966332]">
                      {pendingTransition.sub.subOrderCode}
                    </span>{' '}
                    · {pendingTransition.sub.itemName} ({pendingTransition.sub.quantity} units)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingTransition(null)}
                  aria-label="Close handover modal"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Actor & Auto-Timestamp Summary */}
                <div className="rounded-xl bg-[#FAF8F5] border border-[#EFEAE2] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1A1613]">
                    <User className="w-3.5 h-3.5 text-[#B47B44]" />
                    {session.label} ({session.role})
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#6B6259] tabular-nums">
                    <Clock className="w-3 h-3 text-[#9A8F83]" />
                    {formatExactDateTime()}
                  </span>
                </div>

                {/* Optional Handover Note */}
                <div>
                  <label className="block text-[11px] font-bold text-[#4A423B] mb-1.5">
                    HANDOVER NOTE (OPTIONAL)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={600}
                    value={handoverNote}
                    onChange={(e) => setHandoverNote(e.target.value)}
                    placeholder="Add inspection notes, finishing remarks, or dispatch details..."
                    className="w-full p-3 rounded-xl border border-[#DFD7CC] bg-white text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15 resize-none"
                  />
                </div>

                {/* Handover Photo: Required ONLY when forwarding to next department (Direct Camera Capture) */}
                {pendingTransition.requiresPhoto && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-bold text-[#4A423B]">
                        HANDOVER PHOTO (REQUIRED) <span className="text-[#B42318]">*</span>
                      </label>
                      {handoverPhoto && (
                        <span className="text-[11px] font-semibold text-[#1F6E4A]">
                          Captured
                        </span>
                      )}
                    </div>

                    {handoverPhotoBusy ? (
                      <div className="flex items-center justify-center gap-2 min-h-[52px] px-4 py-3 rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] text-xs font-semibold text-[#6B6259]">
                        <Camera className="w-4 h-4 text-[#B47B44] animate-pulse" />
                        Processing captured photo...
                      </div>
                    ) : handoverPhoto ? (
                      <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[#D4E6DC] bg-[#F5FBF7]">
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoLightbox({
                              src: handoverPhoto,
                              title: `${pendingTransition.sub.subOrderCode} · ${pendingTransition.eventTitle}`,
                              subtitle: 'Captured Handover Photo Preview',
                            })
                          }
                          className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                        >
                          <div className="relative w-14 h-14 rounded-lg overflow-hidden border border-[#C6DEC8] shrink-0">
                            <img
                              src={handoverPhoto}
                              alt="Captured handover preview"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-[#1A1613]/0 group-hover:bg-[#1A1613]/35 flex items-center justify-center transition-colors">
                              <ZoomIn className="w-3.5 h-3.5 text-white opacity-0 group-hover:opacity-100" />
                            </div>
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#1A1613] truncate">
                              Photo Ready for Handover
                            </p>
                            <p className="text-[11px] text-[#4A6B58] mt-0.5">
                              Tap thumbnail to preview full size
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="min-h-[38px] px-3 rounded-lg border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] text-xs font-bold text-[#3A322C] flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#966332]" />
                          Retake
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#F3CBC6] bg-[#FDF6F5] p-3.5 space-y-2.5">
                        <div className="flex items-start gap-2 text-xs text-[#912018]">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#B42318]" />
                          <p className="leading-snug font-medium">
                            A camera photo is compulsory for every forward, completion, and dispatch action before confirmation.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-[#1A1613] hover:bg-[#2C2520] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <Camera className="w-4 h-4 text-[#D4A373]" />
                          Open Camera &amp; Capture Photo
                        </button>
                      </div>
                    )}

                    {handoverPhotoError && (
                      <p className="text-xs font-medium text-[#B42318] mt-1.5">
                        {handoverPhotoError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="px-5 py-4 border-t border-[#EFEAE2] bg-[#FCFBF9] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingTransition(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#F6F3EE] text-sm font-semibold text-[#4A423B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    handoverPhotoBusy ||
                    (pendingTransition.requiresPhoto && !handoverPhoto.trim())
                  }
                  className="min-h-[44px] px-5 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-sm font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
                >
                  {!pendingTransition.requiresPhoto
                    ? 'Confirm Accept'
                    : pendingTransition.nextStage === 'Delivered'
                      ? 'Confirm Dispatch'
                      : pendingTransition.nextStage === 'Completed'
                        ? 'Confirm Complete'
                        : 'Confirm Forward'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL: Full-Size Photo Lightbox Preview (Reference & Handover Photos) */}
        {photoLightbox && (
          <div
            className="fixed inset-0 z-[60] bg-[#1A1613]/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPhotoLightbox(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white border border-[#E6DFD5] rounded-2xl overflow-hidden shadow-2xl"
            >
              <div className="px-5 py-3.5 border-b border-[#EFEAE2] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1A1613] truncate">
                    {photoLightbox.title}
                  </p>
                  <p className="text-xs text-[#6B6259] truncate font-mono">
                    {photoLightbox.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoLightbox(null)}
                  aria-label="Close photo preview"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6B6259] hover:bg-[#F6F3EE] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="bg-[#FAF8F5] p-3 flex items-center justify-center max-h-[75vh]">
                <img
                  src={photoLightbox.src}
                  alt={photoLightbox.title}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[68vh] object-contain rounded-xl"
                />
              </div>
            </div>
          </div>
        )}

        {/* MODAL: View Complete Timeline History */}
        {historySubOrder && (
          <div
            className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setHistorySubOrder(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[88vh] flex flex-col bg-white border border-[#E6DFD5] rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#EFEAE2] bg-[#FCFBF9] flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#1A1613]">
                    Complete Timeline ·{' '}
                    <span className="font-mono">{historySubOrder.subOrderCode}</span>
                  </h3>
                  <p className="text-xs text-[#6B6259] mt-0.5">
                    {historySubOrder.itemName} ({historySubOrder.quantity} units) ·{' '}
                    {historySubOrder.stage}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistorySubOrder(null)}
                  aria-label="Close history modal"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto flex-1">
                <OrderTimeline
                  subOrder={historySubOrder}
                  events={timelineEventsBySubId.get(historySubOrder.id) || []}
                  onViewPhoto={(src, title, subtitle) =>
                    setPhotoLightbox({ src, title, subtitle })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* MODAL: Add Sub-Order (Admin only; existing orders are locked for non-Admin roles) */}
        {showAddSubModal && canModifyExistingOrder(session.role) && (
          <div
            className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowAddSubModal(false)}
          >
            <form
              onSubmit={handleAddSubOrder}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] flex flex-col bg-white border border-[#E6DFD5] rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-[#EFEAE2] flex items-center justify-between shrink-0">
                <h3 className="font-display text-lg font-semibold text-[#1A1613]">
                  Add Sub-Order to #{selectedOrder.orderNo}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddSubModal(false)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto flex-1">
                <SubOrderDraftCard
                  codeLabel={`${selectedOrder.orderNo}-${getSubOrderSuffix(selectedOrderSubs.length)}`}
                  draft={newSubDraft}
                  canRemove={false}
                  onChange={setNewSubDraft}
                />
              </div>

              <div className="px-6 py-4 border-t border-[#EFEAE2] bg-[#FCFBF9] flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAddSubModal(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#E6DFD5] bg-white text-sm font-semibold text-[#4A423B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Adding...' : 'Add Sub-Order'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL: Sticker Preview (Opened only when clicking Sticker) */}
        {stickerPreview && (
          <StickerPreviewModal
            order={stickerPreview.order}
            items={stickerPreview.items}
            onClose={() => setStickerPreview(null)}
          />
        )}
      </div>
    );
  }

  // --- MAIN ORDERS LIST VIEW ---
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to dashboard"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] flex items-center justify-center text-[#1A1613] cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#1A1613] truncate">
              Order Tracking &amp; Handover
            </h1>
            <p className="text-xs text-[#6B6259] truncate mt-0.5">
              Role: {session.role} · Tap any order to manage stages
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            aria-label="Export orders CSV"
            className="min-h-[42px] px-3 rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] text-[#3A322C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4 text-[#8E8377]" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotifications(true)}
            aria-label="Recent handover notifications"
            className="relative min-h-[42px] min-w-[42px] rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] text-[#3A322C] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Bell className="w-4 h-4" />
            {recentNotifications.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B47B44] text-white text-[10px] font-bold flex items-center justify-center font-mono">
                {recentNotifications.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenNewOrder}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-xs sm:text-sm font-bold flex items-center gap-1 shadow-xs cursor-pointer whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            New
          </button>
        </div>
      </div>

      {/* Top 3 Counters */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <div className="bg-white border border-[#E6DFD5] rounded-xl p-3.5 text-center shadow-xs">
          <p className="text-2xl font-bold text-[#966332] font-mono tabular-nums">
            {activeCount}
          </p>
          <p className="text-xs font-semibold text-[#6B6259] mt-0.5">Active</p>
        </div>
        <div className="bg-white border border-[#E6DFD5] rounded-xl p-3.5 text-center shadow-xs">
          <p className="text-2xl font-bold text-[#1F6E4A] font-mono tabular-nums">
            {completedCount}
          </p>
          <p className="text-xs font-semibold text-[#6B6259] mt-0.5">Completed</p>
        </div>
        <div className="bg-white border border-[#E6DFD5] rounded-xl p-3.5 text-center shadow-xs">
          <p className="text-2xl font-bold text-[#1A1613] font-mono tabular-nums">
            {deliveredCount}
          </p>
          <p className="text-xs font-semibold text-[#6B6259] mt-0.5">Delivered</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-[#EAE3D9] rounded-xl mb-4">
        {(
          [
            { key: 'Active', label: 'Active Orders' },
            { key: 'Completed', label: 'Completed' },
            { key: 'Delivered', label: 'Delivered' },
          ] as { key: OrderStatus; label: string }[]
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`min-h-[40px] px-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === tab.key
                ? 'bg-white text-[#1A1613] shadow-xs'
                : 'text-[#6B6259] hover:text-[#1A1613]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search Bar + Live QR/Barcode Scanner Trigger */}
      <div className="flex items-center gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8E8377] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order no, customer, or item..."
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E6DFD5] bg-white text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowScanner(true)}
          className="h-11 px-3.5 sm:px-4 rounded-xl bg-[#1A1613] hover:bg-[#2C2520] text-[#F6F3EE] text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <QrCode className="w-4 h-4 text-[#D4A373]" />
          <span>Scan Code</span>
        </button>
      </div>

      {/* Main Orders List */}
      <div className="space-y-3">
        {filteredOrders.length === 0 ? (
          <div className="bg-white border border-[#E6DFD5] rounded-2xl p-10 text-center shadow-xs">
            <p className="text-sm font-semibold text-[#1A1613]">
              No {activeTab.toLowerCase()} orders found
            </p>
            <p className="text-xs text-[#6B6259] mt-1">
              {activeTab === 'Active'
                ? 'Tap "+ New" to create a new furniture order.'
                : `Orders will appear here automatically once moved to ${activeTab}.`}
            </p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            const subs = subOrders.filter((s) => s.orderId === order.id);
            const delayedSubs = subs
              .map((s) => workload.agingBySubId.get(s.id))
              .filter((info): info is NonNullable<typeof info> => Boolean(info?.isDelayed))
              .sort((a, b) => b.elapsedMs - a.elapsedMs);
            const longestDelayed = delayedSubs[0];

            return (
              <div
                key={order.id}
                className={`bg-white hover:border-[#B47B44] rounded-2xl p-4 sm:p-5 shadow-xs transition-all ${
                  longestDelayed ? 'border border-[#F3CBC6]' : 'border border-[#E6DFD5]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedOrderId(order.id)}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-[#966332] tabular-nums">
                        #{order.orderNo}
                      </span>
                      <span className="text-base font-bold text-[#1A1613] truncate">
                        {order.customerName}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-[#6B6259] font-mono tabular-nums">
                        <Calendar className="w-3.5 h-3.5 text-[#8E8377]" />
                        Target: {order.targetDate}
                      </span>
                      <span className="px-2 py-0.5 rounded-md font-bold bg-[#F5ECE2] text-[#8C5B2E] whitespace-nowrap">
                        {order.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-md font-bold bg-[#F2EDE6] text-[#4A423B] font-mono tabular-nums whitespace-nowrap">
                        {subs.length} item{subs.length === 1 ? '' : 's'}
                      </span>
                      {longestDelayed && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDF0EE] border border-[#F3CBC6] text-[#B42318] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          {delayedSubs.length > 1
                            ? `${delayedSubs.length} Delayed · ${longestDelayed.durationLabel}`
                            : `Delayed · ${longestDelayed.durationLabel}`}
                        </span>
                      )}
                    </div>

                    {subs.length > 0 && (
                      <p className="text-xs text-[#6B6259] mt-2 truncate">
                        {subs.map((s) => `${s.subOrderCode} ${s.itemName} (${s.stage})`).join(' · ')}
                      </p>
                    )}
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-2 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-[#EFEAE2] shrink-0">
                    {/* Single Main Order QR Code */}
                    <button
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      aria-label={`Order #${order.orderNo} QR Code`}
                      className="flex flex-col items-center p-1.5 rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] hover:border-[#B47B44] cursor-pointer shrink-0 transition-colors"
                    >
                      <QrCodeImage value={order.orderNo} size={52} />
                      <span className="mt-1 font-mono text-[10px] font-bold text-[#1A1613] tabular-nums leading-none">
                        #{order.orderNo}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setStickerPreview({
                            order,
                            items: subs,
                          })
                        }
                        aria-label={`Open Sticker for Order ${order.orderNo}`}
                        className="min-h-[40px] px-3 rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] hover:bg-[#F5ECE2] hover:border-[#B47B44] text-xs font-bold text-[#1A1613] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Tag className="w-3.5 h-3.5 text-[#966332]" />
                        <span>Sticker</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOrder(order)}
                        aria-label={`Delete Order ${order.orderNo}`}
                        className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold text-[#B42318] hover:bg-[#FDF0EE] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Delete</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedOrderId(order.id)}
                        aria-label={`Open Order ${order.orderNo}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl text-[#9A8F83] hover:text-[#B47B44] flex items-center justify-center cursor-pointer"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* MODAL: Create New Main Order + Full-Detail Sub-Order Cards */}
      {showNewOrderModal && (
        <div
          className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setShowNewOrderModal(false)}
        >
          <form
            onSubmit={handleCreateOrder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-white border border-[#E6DFD5] rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Modal Sticky Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#EFEAE2] flex items-center justify-between shrink-0 bg-[#FCFBF9]">
              <div>
                <h3 className="font-display text-lg sm:text-xl font-semibold text-[#1A1613]">
                  Create New Order
                </h3>
                <p className="text-xs text-[#6B6259] mt-0.5">
                  {canModifyExistingOrder(session.role)
                    ? 'Add main order details and manufacturing specs for each item'
                    : 'Add all items and specs before saving — existing orders are locked once created'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewOrderModal(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Smoothly Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
              {/* Main Order Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
                    ORDER NO *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={orderNo}
                    onChange={(e) => setOrderNo(e.target.value)}
                    placeholder="001"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm font-mono font-semibold text-[#1A1613] focus:outline-none focus:bg-white focus:border-[#B47B44]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
                    CUSTOMER NAME *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. harshad"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm text-[#1A1613] focus:outline-none focus:bg-white focus:border-[#B47B44]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
                    TARGET DATE *
                  </label>
                  <input
                    type="date"
                    required
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm text-[#1A1613] focus:outline-none focus:bg-white focus:border-[#B47B44]"
                  />
                </div>
              </div>

              {/* SUB-ORDERS / ITEMS Section */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold tracking-wide text-[#4A423B]">
                    SUB-ORDERS / ITEMS ({draftItems.length}) *
                  </label>
                  <span className="text-[11px] text-[#7D7368]">
                    Each item gets its own sub-order ID
                  </span>
                </div>

                <div className="space-y-4">
                  {draftItems.map((draft, idx) => (
                    <SubOrderDraftCard
                      key={idx}
                      codeLabel={`${orderNo.trim() || '001'}-${getSubOrderSuffix(idx)}`}
                      draft={draft}
                      canRemove={draftItems.length > 1}
                      onChange={(updated) =>
                        setDraftItems((prev) =>
                          prev.map((item, i) => (i === idx ? updated : item))
                        )
                      }
                      onRemove={() =>
                        setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                    />
                  ))}
                </div>

                {/* + Add Another Item Button Below Sub-Cards */}
                <button
                  type="button"
                  onClick={() => setDraftItems((prev) => [...prev, createEmptyDraft()])}
                  className="w-full min-h-[44px] rounded-xl border border-dashed border-[#CBBBA6] hover:border-[#B47B44] bg-[#FAF8F5] hover:bg-[#F5ECE2]/50 text-[#8C5B2E] text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Another Item
                </button>
              </div>
            </div>

            {/* Modal Sticky Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-[#EFEAE2] bg-[#FCFBF9] flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-[#6B6259] font-mono tabular-nums">
                {draftItems.length} item{draftItems.length === 1 ? '' : 's'} ·{' '}
                {draftItems.reduce((sum, i) => sum + (i.quantity || 0), 0)} total units
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewOrderModal(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#F6F3EE] text-sm font-semibold text-[#4A423B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Creating...' : 'Create Order'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Handover Notifications */}
      {showNotifications && (
        <div
          className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNotifications(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E6DFD5] rounded-2xl p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-semibold text-[#1A1613]">
                Recent Order Handovers
              </h3>
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {recentNotifications.length === 0 ? (
              <p className="text-xs text-[#6B6259] py-6 text-center">No handover updates yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {recentNotifications.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6DFD5]"
                  >
                    <p className="text-xs font-bold text-[#1A1613]">
                      <span className="font-mono text-[#966332]">{n.code}</span> · {n.item}
                    </p>
                    <p className="text-[11px] text-[#6B6259] mt-1 font-mono">{n.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Sticker Preview (Opened only when clicking Sticker) */}
      {stickerPreview && (
        <StickerPreviewModal
          order={stickerPreview.order}
          items={stickerPreview.items}
          onClose={() => setStickerPreview(null)}
        />
      )}

      {/* MODAL: Live Camera Order QR Scanner */}
      {showScanner && (
        <QrScannerModal
          onCodeDetected={handleScanCodeMatch}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
