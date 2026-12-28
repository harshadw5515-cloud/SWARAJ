import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Download,
  Plus,
  Search,
  Trash2,
  History,
  ChevronDown,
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
  Pencil,
  Ruler,
  Trees,
  MessageSquare,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import { handleSmartSizeChange, handleSmartSizeKeyDown } from '../utils/sizeInputFormat';
import {
  addSubOrderToExistingOrder,
  createOrderWithSubOrders,
  deleteOrderAndSubOrders,
  deleteSingleSubOrder,
  transitionSubOrderStage,
  updateSubOrderSpecs,
  type NewSubOrderDraft,
} from '../firebase';
import {
  buildFabricSummary,
  canAdvanceSubOrderStage,
  canCreateOrder,
  canDeleteOrder,
  canModifyExistingOrder,
  doesOrderMatchStatusTab,
  formatExactDateTime,
  formatTimestampShort,
  formatTodayDate,
  getSubOrderDoneQty,
  getSubOrderRemainingQty,
  getSubOrderStageCounts,
  getSubOrderStatusBucket,
  getSubsForOrderTab,
  hasActiveFabricSpec,
  isFabricNA,
  isPhotoRequiredForTransition,
  normalizeFabricValue,
  type FactorySession,
  type OrderItem,
  type OrderStatus,
  type SubOrderBatchBucket,
  type SubOrderItem,
  type SubOrderStage,
  type TimelineEvent,
} from '../types';
import { compressReferencePhoto } from '../utils/imageCompress';
import { QrCodeImage } from '../utils/codes';
import { computeWorkloadSummary } from '../utils/stageAging';
import { isCurrentStageAccepted, OrderTimeline } from './OrderTimeline';
import { StickerPreviewModal } from './StickerPreviewModal';
import { OrderFormModal } from './OrderFormModal';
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
  Awaiting: 'bg-slate-100 text-[#475569]',
  Assembly: 'bg-orange-50 text-[#C2410C]',
  Polish: 'bg-amber-50 text-[#B45309]',
  Cushion: 'bg-slate-200/80 text-[#1E293B]',
  Completed: 'bg-[#F0FDF4] text-[#15803D]',
  Delivered: 'bg-[#131C26] text-white',
};

const SIZE_QUICK_OPTIONS = ['REGULAR', '3x2 FT', '6x4 FT', 'KING', 'QUEEN'];
const WOOD_QUICK_OPTIONS = ['BEECHWOOD', 'TEAK', 'PLYWOOD', 'MDF', 'N/A'];

function createEmptyDraft(): NewSubOrderDraft {
  return {
    productId: '',
    itemName: '',
    size: 'REGULAR',
    woodType: '',
    quantity: 1,
    polishSpec: '',
    fabricBody: '',
    fabricSeat: '',
    fabricPillow: '',
    fabricLoad: '',
    specialNote: '',
    referencePhoto: '',
  };
}

function subOrderToDraft(sub: SubOrderItem): NewSubOrderDraft {
  const hasStructuredFabric = Boolean(
    sub.fabricBody || sub.fabricSeat || sub.fabricPillow || sub.fabricLoad
  );
  return {
    productId: sub.productId || '',
    itemName: sub.itemName || '',
    size: sub.size || '',
    woodType: sub.woodType || '',
    quantity: Math.max(1, sub.quantity || 1),
    polishSpec: sub.polishSpec || '',
    fabricBody: hasStructuredFabric ? sub.fabricBody || 'N/A' : sub.cushionSpec || '',
    fabricSeat: hasStructuredFabric ? sub.fabricSeat || 'N/A' : '',
    fabricPillow: hasStructuredFabric ? sub.fabricPillow || 'N/A' : '',
    fabricLoad: hasStructuredFabric ? sub.fabricLoad || 'N/A' : '',
    cushionSpec: sub.cushionSpec || '',
    specialNote: sub.specialNote || '',
    referencePhoto: sub.referencePhoto || '',
  };
}

function buildWhatsAppOrderSummary(order: OrderItem, subs: SubOrderItem[]): string {
  const totalQty = subs.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
  const lines: string[] = [
    `*SWARAJ FURNITURE — ORDER ALERT*`,
    `*Order No:* #${order.orderNo}`,
    `*Customer:* ${order.customerName}`,
    `*Target Date:* ${order.targetDate}`,
    `*Status:* ${order.status} | *Items:* ${subs.length} | *Total Qty:* ${totalQty}`,
  ];

  if (subs.length === 0) {
    lines.push('', '_No sub-order items listed._');
  } else {
    subs.forEach((sub, idx) => {
      const idPrefix = sub.productId.trim() ? `[${sub.productId.trim()}] ` : '';
      lines.push('');
      lines.push(`*${idx + 1}. ${sub.subOrderCode} · ${idPrefix}${sub.itemName}* (Qty: ${sub.quantity})`);
      if (sub.productId.trim()) lines.push(`• Product ID: ${sub.productId.trim()}`);
      if (sub.size.trim()) lines.push(`• Size: ${sub.size.trim()}`);
      if (sub.woodType.trim()) lines.push(`• Type of Wood: ${sub.woodType.trim()}`);
      if (sub.polishSpec.trim()) lines.push(`• Polish: ${sub.polishSpec.trim()}`);

      const hasStructuredFabric = Boolean(
        sub.fabricBody || sub.fabricSeat || sub.fabricPillow || sub.fabricLoad
      );
      if (hasStructuredFabric) {
        const allNa =
          isFabricNA(sub.fabricBody) &&
          isFabricNA(sub.fabricSeat) &&
          isFabricNA(sub.fabricPillow) &&
          isFabricNA(sub.fabricLoad);
        if (allNa) {
          lines.push(`• Cushion / Fabric: All N/A`);
        } else {
          lines.push(
            `• Fabric — Body: ${normalizeFabricValue(sub.fabricBody)} | Seat: ${normalizeFabricValue(sub.fabricSeat)} | Pillow: ${normalizeFabricValue(sub.fabricPillow)} | Load: ${normalizeFabricValue(sub.fabricLoad)}`
          );
        }
      } else if (sub.cushionSpec.trim()) {
        lines.push(`• Cushion / Fabric: ${sub.cushionSpec.trim()}`);
      } else {
        lines.push(`• Cushion / Fabric: N/A`);
      }

      if (sub.specialNote.trim()) {
        lines.push(`• Note: ${sub.specialNote.trim()}`);
      }
      lines.push(`• Stage: ${sub.stage}`);
    });
  }

  return lines.join('\n');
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

  const isFieldNA = (val: string) => val.trim().toUpperCase() === 'N/A';
  const allFabricsAreNA =
    isFieldNA(draft.fabricBody) &&
    isFieldNA(draft.fabricSeat) &&
    isFieldNA(draft.fabricPillow) &&
    isFieldNA(draft.fabricLoad);

  const toggleAllFabricNA = () => {
    if (allFabricsAreNA) {
      onChange({
        ...draft,
        fabricBody: '',
        fabricSeat: '',
        fabricPillow: '',
        fabricLoad: '',
      });
    } else {
      onChange({
        ...draft,
        fabricBody: 'N/A',
        fabricSeat: 'N/A',
        fabricPillow: 'N/A',
        fabricLoad: 'N/A',
      });
    }
  };

  const toggleSingleFabricNA = (
    field: 'fabricBody' | 'fabricSeat' | 'fabricPillow' | 'fabricLoad'
  ) => {
    onChange({
      ...draft,
      [field]: isFieldNA(draft[field]) ? '' : 'N/A',
    });
  };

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

  const fabricFields: {
    key: 'fabricBody' | 'fabricSeat' | 'fabricPillow' | 'fabricLoad';
    label: string;
    placeholder: string;
  }[] = [
    { key: 'fabricBody', label: 'Fabric - Body', placeholder: 'e.g., Cream Velvet or N/A' },
    { key: 'fabricSeat', label: 'Fabric - Seat', placeholder: 'e.g., DOVE-02 or N/A' },
    { key: 'fabricPillow', label: 'Fabric - Pillow', placeholder: 'e.g., Cushion Print or N/A' },
    { key: 'fabricLoad', label: 'Fabric - Load', placeholder: 'e.g., Bolster Fabric or N/A' },
  ];

  return (
    <div className="bg-slate-50/85 border border-slate-200 rounded-xl p-4 space-y-3.5">
      {/* Sub-Card Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-orange-50 border border-orange-200/80 text-[#C2410C] tabular-nums">
            {codeLabel}
          </span>
          <span className="text-xs font-semibold text-[#475569]">Production Sheet Spec</span>
        </div>
        {canRemove && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove item ${codeLabel}`}
            className="min-h-[32px] px-2 rounded-lg text-xs font-semibold text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            Remove
          </button>
        )}
      </div>

      {/* 1. Product ID, Product Name & Qty. */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-3">
          <label className="block text-[11px] font-bold text-[#334155] mb-1">
            PRODUCT ID
          </label>
          <input
            type="text"
            maxLength={60}
            value={draft.productId}
            onChange={(e) => onChange({ ...draft, productId: e.target.value })}
            placeholder="e.g., CH-31"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono font-semibold text-[#0F172A] placeholder:text-[#94A3B8] placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
          />
        </div>
        <div className="sm:col-span-7">
          <label className="block text-[11px] font-bold text-[#334155] mb-1">
            PRODUCT NAME *
          </label>
          <input
            type="text"
            required
            maxLength={120}
            value={draft.itemName}
            onChange={(e) => onChange({ ...draft, itemName: e.target.value })}
            placeholder="e.g., DUSTER CHAIR"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-[#0F172A] placeholder:text-[#94A3B8] placeholder:font-normal focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-bold text-[#334155] mb-1">
            QTY. *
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
            className="w-full h-10 px-2.5 rounded-lg border border-slate-300 bg-white text-sm font-mono font-bold text-center text-[#0F172A] tabular-nums focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
          />
        </div>
      </div>

      {/* 2. Size, Type of Wood & Polish */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-[#334155] mb-1">
            SIZE
          </label>
          <input
            type="text"
            maxLength={120}
            value={draft.size}
            onKeyDown={(e) =>
              handleSmartSizeKeyDown(e, draft.size, (nextSize) =>
                onChange({ ...draft, size: nextSize })
              )
            }
            onChange={(e) =>
              handleSmartSizeChange(e, draft.size, (nextSize) =>
                onChange({ ...draft, size: nextSize })
              )
            }
            placeholder="e.g., REGULAR or 6 x 4 FT"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
          />
          <div className="flex flex-wrap gap-1 mt-1.5">
            {SIZE_QUICK_OPTIONS.map((opt) => {
              const active = draft.size.trim().toUpperCase() === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChange({ ...draft, size: opt })}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#131C26] text-white border-[#131C26]'
                      : 'bg-white text-[#475569] border-slate-300 hover:border-[#EA580C] hover:text-[#EA580C]'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#334155] mb-1">
            TYPE OF WOOD
          </label>
          <input
            type="text"
            maxLength={80}
            value={draft.woodType}
            onChange={(e) => onChange({ ...draft, woodType: e.target.value })}
            placeholder="e.g., BEECHWOOD"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
          />
          <div className="flex flex-wrap gap-1 mt-1.5">
            {WOOD_QUICK_OPTIONS.map((opt) => {
              const active = draft.woodType.trim().toUpperCase() === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChange({ ...draft, woodType: opt })}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EA580C] text-white border-[#EA580C]'
                      : 'bg-white text-[#475569] border-slate-300 hover:border-[#EA580C] hover:text-[#C2410C]'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#334155] mb-1">
            POLISH
          </label>
          <input
            type="text"
            maxLength={200}
            value={draft.polishSpec}
            onChange={(e) => onChange({ ...draft, polishSpec: e.target.value })}
            placeholder="e.g., WALNUT"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
          />
        </div>
      </div>

      {/* 3. Dedicated Cushion / Fabric Specifications Sub-Box */}
      <div className="rounded-lg bg-white border border-slate-200 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-1.5">
            <Sofa className="w-3.5 h-3.5 text-[#334155] shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#0F172A]">
              Cushion / Fabric Specifications
            </span>
          </div>
          <button
            type="button"
            onClick={toggleAllFabricNA}
            className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
              allFabricsAreNA
                ? 'bg-[#131C26] text-white border-[#131C26]'
                : 'bg-slate-50 text-[#334155] border-slate-300 hover:border-[#EA580C] hover:text-[#EA580C]'
            }`}
          >
            {allFabricsAreNA ? 'All Fabric: N/A ✓' : 'All Fabric N/A'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {fabricFields.map(({ key, label, placeholder }) => {
            const naActive = isFieldNA(draft[key]);
            return (
              <div key={key}>
                <label className="block text-[11px] font-bold text-[#334155] mb-1 uppercase">
                  {label}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    maxLength={120}
                    value={draft[key]}
                    onChange={(e) => onChange({ ...draft, [key]: e.target.value })}
                    placeholder={placeholder}
                    className={`flex-1 min-w-0 h-9 px-3 rounded-lg border text-xs sm:text-sm focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15 ${
                      naActive
                        ? 'border-slate-300 bg-slate-100 text-[#64748B] font-mono font-semibold'
                        : 'border-slate-300 bg-white text-[#0F172A] placeholder:text-[#94A3B8]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => toggleSingleFabricNA(key)}
                    aria-label={`Toggle N/A for ${label}`}
                    className={`h-9 px-2.5 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer shrink-0 ${
                      naActive
                        ? 'bg-[#1E293B] text-white border-[#1E293B]'
                        : 'bg-slate-50 text-[#475569] border-slate-300 hover:border-[#1E293B] hover:text-[#1E293B]'
                    }`}
                  >
                    N/A
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-[#64748B]">
          Tap <span className="font-mono font-bold text-[#334155]">N/A</span> beside any unused fabric part or leave blank — empty fabric fields automatically save as <span className="font-mono font-bold text-[#334155]">N/A</span>.
        </p>
      </div>

      {/* 4. Special / Customization Note */}
      <div>
        <label className="block text-[11px] font-bold text-[#334155] mb-1">
          SPECIAL / CUSTOMIZATION NOTE
        </label>
        <textarea
          rows={2}
          maxLength={600}
          value={draft.specialNote}
          onChange={(e) => onChange({ ...draft, specialNote: e.target.value })}
          placeholder="Enter any custom size, design changes, or special notes for this item..."
          className="w-full p-3 rounded-lg border border-slate-300 bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15 resize-none"
        />
      </div>

      {/* 5. Reference Photo Upload (1 Photo per Item) */}
      <div>
        <label className="block text-[11px] font-bold text-[#334155] mb-1.5">
          REFERENCE PHOTO (1 PHOTO)
        </label>

        {draft.referencePhoto ? (
          <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-300 bg-white">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={draft.referencePhoto}
                alt={`Reference preview for ${draft.itemName || codeLabel}`}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#0F172A] truncate">
                  Reference Photo Attached
                </p>
                <p className="text-[11px] text-[#475569] mt-0.5">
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
              className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-300 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] hover:border-[#FECACA] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <label className="flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-dashed border-slate-300 hover:border-[#EA580C] bg-white hover:bg-orange-50/60 text-xs font-bold text-[#EA580C] cursor-pointer transition-colors">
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
          <p className="text-xs font-medium text-[#DC2626] mt-1.5">{photoError}</p>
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

  // Sticker Preview Modal, Order Form Modal & QR Scanner Modal (opened only on explicit click)
  const [stickerPreview, setStickerPreview] = useState<{
    order: OrderItem;
    items: SubOrderItem[];
  } | null>(null);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [highlightedSubId, setHighlightedSubId] = useState<string | null>(null);
  const [expandedSubOrderIds, setExpandedSubOrderIds] = useState<Record<string, boolean>>({});

  // Stage Handover Modal State (captures optional note & direct camera handover photo + exact timestamp)
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingTransition, setPendingTransition] = useState<{
    sub: SubOrderItem;
    fromStage: SubOrderStage;
    fromBucket: SubOrderBatchBucket;
    nextStage: SubOrderStage;
    eventTitle: string;
    requiresPhoto: boolean;
    maxQty: number;
    isSplitBatch: boolean;
  } | null>(null);
  const [handoverNote, setHandoverNote] = useState('');
  const [handoverQtyInput, setHandoverQtyInput] = useState('1');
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

  // Edit Sub-Order Modal (Admin-only inside Order Detail)
  const [editingSubOrder, setEditingSubOrder] = useState<SubOrderItem | null>(null);
  const [editSubDraft, setEditSubDraft] = useState<NewSubOrderDraft>(createEmptyDraft());

  // WhatsApp Order Alert Modal (Copy or open via wa.me link)
  const [whatsappPreview, setWhatsappPreview] = useState<{
    order: OrderItem;
    items: SubOrderItem[];
  } | null>(null);
  const [whatsappCopied, setWhatsappCopied] = useState(false);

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
      const matchedSub = initialJumpTarget.subOrderId
        ? subOrders.find((s) => s.id === initialJumpTarget.subOrderId)
        : undefined;
      setActiveTab(matchedSub ? getSubOrderStatusBucket(matchedSub.stage) : matchedOrder.status);
      setSelectedOrderId(matchedOrder.id);
      if (initialJumpTarget.subOrderId) {
        setHighlightedSubId(initialJumpTarget.subOrderId);
      }
      onClearJumpTarget?.();
    }
  }, [initialJumpTarget, orders, subOrders, onClearJumpTarget]);

  useEffect(() => {
    if (!highlightedSubId) return;
    setExpandedSubOrderIds((prev) => ({ ...prev, [highlightedSubId]: true }));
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
    setHandoverQtyInput('1');
    setHandoverPhoto('');
    setHandoverPhotoError('');
    setHistorySubOrder(null);
    setPhotoLightbox(null);
    setShowAddSubModal(false);
    setEditingSubOrder(null);
    setStickerPreview(null);
    setShowOrderForm(false);
    setWhatsappPreview(null);
    setWhatsappCopied(false);
    setExpandedSubOrderIds({});
  }, [activeTab, selectedOrderId]);

  // Clean up stale detail/modal state if an order or sub-order is deleted
  useEffect(() => {
    if (selectedOrderId && !orders.some((o) => o.id === selectedOrderId)) {
      setSelectedOrderId(null);
    }
    if (whatsappPreview && !orders.some((o) => o.id === whatsappPreview.order.id)) {
      setWhatsappPreview(null);
    }
  }, [orders, selectedOrderId, whatsappPreview]);

  useEffect(() => {
    if (historySubOrder && !subOrders.some((s) => s.id === historySubOrder.id)) {
      setHistorySubOrder(null);
    }
    if (editingSubOrder && !subOrders.some((s) => s.id === editingSubOrder.id)) {
      setEditingSubOrder(null);
    }
    if (pendingTransition && !subOrders.some((s) => s.id === pendingTransition.sub.id)) {
      setPendingTransition(null);
      setHandoverNote('');
      setHandoverQtyInput('1');
      setHandoverPhoto('');
      setHandoverPhotoError('');
    }
  }, [subOrders, historySubOrder, editingSubOrder, pendingTransition]);

  const handleScanCodeMatch = useCallback(
    (rawCode: string): { ok: boolean; error?: string } => {
      const normalized = rawCode
        .trim()
        .replace(/^(ORDER\s*)?#?\s*/i, '')
        .trim()
        .toUpperCase();
      if (!normalized) {
        return { ok: false, error: 'Empty code scanned.' };
      }

      // 1. Exact Sub-Order ID match (e.g. "001-A")
      const exactSub = subOrders.find(
        (s) => s.subOrderCode.trim().toUpperCase() === normalized
      );
      if (exactSub) {
        const parentOrder = orders.find((o) => o.id === exactSub.orderId);
        if (parentOrder) {
          setShowScanner(false);
          setActiveTab(getSubOrderStatusBucket(exactSub.stage));
          setSelectedOrderId(parentOrder.id);
          setHighlightedSubId(exactSub.id);
          onSuccess(`Opened ${exactSub.subOrderCode} · ${exactSub.itemName}`);
          return { ok: true };
        }
      }

      // 2. Exact Main Order No match (e.g. "001" or "#001" from consolidated sticker QR/barcode)
      const exactOrder = orders.find(
        (o) => o.orderNo.trim().replace(/^#/, '').toUpperCase() === normalized
      );
      if (exactOrder) {
        setShowScanner(false);
        setActiveTab(exactOrder.status);
        setSelectedOrderId(exactOrder.id);
        setHighlightedSubId(null);
        onSuccess(`Opened Order #${exactOrder.orderNo} · ${exactOrder.customerName}`);
        return { ok: true };
      }

      // 3. Fallback: sub-order code contained inside a prefixed QR string
      const fallbackSub = subOrders.find((s) =>
        normalized.includes(s.subOrderCode.trim().toUpperCase())
      );
      if (fallbackSub) {
        const parentOrder = orders.find((o) => o.id === fallbackSub.orderId);
        if (parentOrder) {
          setShowScanner(false);
          setActiveTab(getSubOrderStatusBucket(fallbackSub.stage));
          setSelectedOrderId(parentOrder.id);
          setHighlightedSubId(fallbackSub.id);
          onSuccess(`Opened ${fallbackSub.subOrderCode} · ${fallbackSub.itemName}`);
          return { ok: true };
        }
      }

      // 4. Fallback: main order number contained inside a prefixed string
      const fallbackOrder = orders.find((o) => {
        const code = o.orderNo.trim().replace(/^#/, '').toUpperCase();
        return code.length > 0 && normalized.includes(code);
      });
      if (fallbackOrder) {
        setShowScanner(false);
        setActiveTab(fallbackOrder.status);
        setSelectedOrderId(fallbackOrder.id);
        setHighlightedSubId(null);
        onSuccess(`Opened Order #${fallbackOrder.orderNo} · ${fallbackOrder.customerName}`);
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

  const subsByOrderId = useMemo(() => {
    const map = new Map<string, SubOrderItem[]>();
    subOrders.forEach((s) => {
      const list = map.get(s.orderId);
      if (list) list.push(s);
      else map.set(s.orderId, [s]);
    });
    return map;
  }, [subOrders]);

  // Top Order Counters (reflect individual Completed / Delivered sub-orders even when sibling sub-orders are Active)
  const activeCount = useMemo(
    () =>
      orders.filter((o) =>
        doesOrderMatchStatusTab(o, subsByOrderId.get(o.id) || [], 'Active')
      ).length,
    [orders, subsByOrderId]
  );
  const completedCount = useMemo(
    () =>
      orders.filter((o) =>
        doesOrderMatchStatusTab(o, subsByOrderId.get(o.id) || [], 'Completed')
      ).length,
    [orders, subsByOrderId]
  );
  const deliveredCount = useMemo(
    () =>
      orders.filter((o) =>
        doesOrderMatchStatusTab(o, subsByOrderId.get(o.id) || [], 'Delivered')
      ).length,
    [orders, subsByOrderId]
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
      const orderSubs = subsByOrderId.get(o.id) || [];
      if (!doesOrderMatchStatusTab(o, orderSubs, activeTab)) return false;
      if (!q) return true;
      const matchingSub = orderSubs.some(
        (s) =>
          s.itemName.toLowerCase().includes(q) ||
          s.productId.toLowerCase().includes(q) ||
          s.size.toLowerCase().includes(q) ||
          s.woodType.toLowerCase().includes(q) ||
          s.polishSpec.toLowerCase().includes(q) ||
          s.cushionSpec.toLowerCase().includes(q) ||
          s.fabricBody.toLowerCase().includes(q) ||
          s.fabricSeat.toLowerCase().includes(q) ||
          s.fabricPillow.toLowerCase().includes(q) ||
          s.fabricLoad.toLowerCase().includes(q)
      );
      return (
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        matchingSub
      );
    });
  }, [orders, subsByOrderId, activeTab, search]);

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

  const handleOpenEditSubOrder = (sub: SubOrderItem) => {
    if (!canModifyExistingOrder(session.role)) {
      onDenied(
        `Order Locked: Existing order details and items cannot be edited by ${session.role} accounts.`
      );
      return;
    }
    setEditSubDraft(subOrderToDraft(sub));
    setEditingSubOrder(sub);
  };

  const handleSaveEditSubOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubOrder) return;
    if (!canModifyExistingOrder(session.role)) {
      setEditingSubOrder(null);
      onDenied(
        `Order Locked: Existing order details and items cannot be edited by ${session.role} accounts.`
      );
      return;
    }
    if (!editSubDraft.itemName.trim()) return;

    const targetSub = editingSubOrder;
    const draftToSave = editSubDraft;
    // Close modal immediately & synchronously before background Firestore sync
    setEditingSubOrder(null);
    setSaving(true);
    try {
      await updateSubOrderSpecs(targetSub, draftToSave, session);
      onSuccess(`${targetSub.subOrderCode} specifications updated.`);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyWhatsAppSummary = async (order: OrderItem, items: SubOrderItem[]) => {
    const text = buildWhatsAppOrderSummary(order, items);
    try {
      await navigator.clipboard.writeText(text);
      setWhatsappCopied(true);
      onSuccess(`WhatsApp summary copied for Order #${order.orderNo}.`);
      window.setTimeout(() => setWhatsappCopied(false), 2500);
    } catch {
      onDenied('Unable to copy automatically. Select and copy the summary text below.');
    }
  };

  const handleRequestStageAction = (
    sub: SubOrderItem,
    fromStage: SubOrderStage,
    fromBucket: SubOrderBatchBucket,
    nextStage: SubOrderStage,
    eventTitle: string,
    availableQty: number,
    isSplitBatch: boolean
  ) => {
    if (!canAdvanceSubOrderStage(session.role, fromStage, nextStage)) {
      onDenied(
        `Access Denied: ${session.role} cannot move "${sub.subOrderCode}" from ${fromStage} to ${nextStage}.`
      );
      return;
    }
    const requiresPhoto = isPhotoRequiredForTransition(fromStage, nextStage);
    const safeAvailable = Math.max(1, Math.floor(availableQty || 1));
    setHandoverNote('');
    setHandoverQtyInput(String(safeAvailable));
    setHandoverPhoto('');
    setHandoverPhotoError('');
    setPendingTransition({
      sub,
      fromStage,
      fromBucket,
      nextStage,
      eventTitle,
      requiresPhoto,
      maxQty: safeAvailable,
      isSplitBatch,
    });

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
    const { sub, fromStage, fromBucket, nextStage, eventTitle, maxQty } = pendingTransition;
    const requiresPhoto = isPhotoRequiredForTransition(fromStage, nextStage);

    if (!canAdvanceSubOrderStage(session.role, fromStage, nextStage)) {
      setPendingTransition(null);
      onDenied(
        `Access Denied: ${session.role} cannot move "${sub.subOrderCode}" from ${fromStage} to ${nextStage}.`
      );
      return;
    }

    const isPendingAcceptAction =
      fromBucket === 'PolishPending' || fromBucket === 'CushionPending';
    const allowQtyInput = maxQty > 1 && (requiresPhoto || isPendingAcceptAction);
    const parsedQty = parseInt(handoverQtyInput.trim(), 10);
    if (allowQtyInput) {
      if (!Number.isFinite(parsedQty) || parsedQty < 1 || parsedQty > maxQty) {
        return;
      }
    }
    const unitsToCompleteNow = allowQtyInput
      ? Math.max(1, Math.min(maxQty, parsedQty))
      : maxQty;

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
    setHandoverQtyInput('1');
    setHandoverPhoto('');
    setHandoverPhotoError('');

    setBusyId(sub.id);
    try {
      const now = new Date();
      const siblings = subOrders.filter((s) => s.orderId === sub.orderId);
      const result = await transitionSubOrderStage(
        uid,
        sub,
        siblings,
        nextStage,
        session,
        eventTitle,
        formatTimestampShort(now),
        formatExactDateTime(now),
        noteToSave,
        photoToSave,
        unitsToCompleteNow,
        {
          fromStage,
          fromBucket,
          events: timelineEventsBySubId.get(sub.id) || [],
        }
      );
      if (isPendingAcceptAction) {
        onSuccess(
          `${sub.subOrderCode} · Accepted ${result.movedQty} unit${result.movedQty === 1 ? '' : 's'} into ${nextStage}.`
        );
      } else if (result.isPartial) {
        onSuccess(
          `${sub.subOrderCode} · ${result.doneQty} / ${result.totalQty} Done (${result.totalQty - result.doneQty} Left).`
        );
      } else {
        onSuccess(`${sub.subOrderCode} · ${eventTitle} logged.`);
      }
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
        setEditingSubOrder(null);
        setStickerPreview(null);
        setShowOrderForm(false);
        setWhatsappPreview(null);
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
        if (editingSubOrder?.id === sub.id) {
          setEditingSubOrder(null);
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
      'Product ID',
      'Product Name',
      'Size',
      'Type of Wood',
      'Polish',
      'Qty.',
      'Fabric - Body',
      'Fabric - Seat',
      'Fabric - Pillow',
      'Fabric - Load',
      'Stage',
      'Special / Customization Note',
    ];
    const rows: string[][] = [];
    orders.forEach((o) => {
      const subs = subOrders.filter((s) => s.orderId === o.id);
      if (subs.length === 0) {
        rows.push([
          o.orderNo,
          o.customerName,
          o.targetDate,
          o.status,
          '-',
          '',
          '-',
          '',
          '',
          '',
          '0',
          'N/A',
          'N/A',
          'N/A',
          'N/A',
          '-',
          '',
        ]);
      } else {
        subs.forEach((s) => {
          const hasStructuredFabric = Boolean(
            s.fabricBody || s.fabricSeat || s.fabricPillow || s.fabricLoad
          );
          rows.push([
            o.orderNo,
            o.customerName,
            o.targetDate,
            o.status,
            s.subOrderCode,
            s.productId || '',
            s.itemName,
            s.size || '',
            s.woodType || '',
            s.polishSpec || '',
            String(s.quantity),
            hasStructuredFabric
              ? normalizeFabricValue(s.fabricBody)
              : s.cushionSpec.trim() || 'N/A',
            hasStructuredFabric ? normalizeFabricValue(s.fabricSeat) : 'N/A',
            hasStructuredFabric ? normalizeFabricValue(s.fabricPillow) : 'N/A',
            hasStructuredFabric ? normalizeFabricValue(s.fabricLoad) : 'N/A',
            s.stage,
            s.specialNote || '',
          ]);
        });
      }
    });
    const escapeCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `swaraj-orders-${formatTodayDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onSuccess('Orders exported to CSV / Excel.');
  };

  // --- SUB-ORDER DETAIL VIEW ---
  if (selectedOrder) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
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

        {/* Standardized Detail Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 mb-5">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setSelectedOrderId(null)}
              aria-label="Back to orders"
              className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] rounded-lg border border-slate-200/85 bg-white/85 backdrop-blur-md hover:bg-white hover:border-[#EA580C]/60 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center text-[#0F172A] cursor-pointer shrink-0 whitespace-nowrap transition-colors"
            >
              <ArrowLeft className="w-5 h-5 shrink-0" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] tabular-nums whitespace-nowrap">
                  Order <span className="font-mono text-[#EA580C]">#{selectedOrder.orderNo}</span>
                </h1>
                <span className="px-2.5 py-0.5 rounded-md text-[11px] sm:text-xs font-bold bg-orange-50/95 border border-orange-200/90 text-[#C2410C] whitespace-nowrap shrink-0">
                  {selectedOrder.status}
                </span>
                {!canModifyExistingOrder(session.role) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-[#64748B] text-[11px] font-semibold whitespace-nowrap">
                    <Lock className="w-3 h-3 shrink-0" />
                    Order Locked
                  </span>
                )}
              </div>
              <p className="text-xs text-[#475569] mt-1 leading-snug sm:truncate">
                <span className="font-semibold text-[#334155]">{selectedOrder.customerName}</span>
                <span className="mx-1.5 text-slate-300" aria-hidden="true">
                  ·
                </span>
                Target:{' '}
                <span className="font-mono font-medium tabular-nums whitespace-nowrap text-[#0F172A]">
                  {selectedOrder.targetDate}
                </span>
                <span className="hidden sm:inline">
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  Created:{' '}
                  <span className="font-mono tabular-nums">
                    {formatExactDateTime(selectedOrder.createdAt)}
                  </span>
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-start lg:justify-end gap-2 w-full lg:w-auto shrink-0 pt-1 lg:pt-0">
            <button
              type="button"
              onClick={() => {
                setWhatsappCopied(false);
                setWhatsappPreview({
                  order: selectedOrder,
                  items: selectedOrderSubs,
                });
              }}
              aria-label="Share on WhatsApp"
              title="Share on WhatsApp"
              className="min-h-[40px] sm:min-h-[42px] px-3 py-1.5 sm:px-3.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4]/95 backdrop-blur-md hover:bg-[#DCFCE7] text-[#15803D] text-xs sm:text-sm font-bold shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <MessageSquare className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">WhatsApp</span>
            </button>

            <button
              type="button"
              onClick={() => setShowOrderForm(true)}
              className="min-h-[40px] sm:min-h-[42px] px-3 py-1.5 sm:px-3.5 rounded-lg border border-slate-200/90 bg-white/85 backdrop-blur-md hover:bg-white hover:border-[#EA580C]/60 text-[#0F172A] text-xs sm:text-sm font-bold shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <FileText className="w-4 h-4 text-[#EA580C] shrink-0" />
              <span>Order Form</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setStickerPreview({
                  order: selectedOrder,
                  items: selectedOrderSubs,
                })
              }
              className="min-h-[40px] sm:min-h-[42px] px-3 py-1.5 sm:px-3.5 rounded-lg border border-slate-200/90 bg-white/85 backdrop-blur-md hover:bg-white hover:border-[#EA580C]/60 text-[#0F172A] text-xs sm:text-sm font-bold shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Tag className="w-4 h-4 text-[#334155] shrink-0" />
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
                className="min-h-[40px] sm:min-h-[42px] px-3.5 py-1.5 sm:px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold shadow-[0_1px_2px_rgba(15,23,42,0.14)] flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Add Item</span>
              </button>
            )}
          </div>
        </div>

        {/* Single Main Order QR Code Card */}
        <div className="bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-white border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-4 sm:p-6 mb-6 shadow-[0_14px_32px_-18px_rgba(15,23,42,0.45)] flex items-center justify-between gap-4 sm:gap-6">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-[#F4B476]">
              Order QR Code
            </p>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <p className="font-mono text-2xl sm:text-3xl font-bold tracking-tight text-white tabular-nums leading-none">
                #{selectedOrder.orderNo}
              </p>
              <span className="hidden sm:inline text-white/25 text-lg font-light" aria-hidden="true">
                |
              </span>
              <p className="text-base sm:text-xl font-bold text-slate-50 leading-snug break-words">
                {selectedOrder.customerName}
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap">
                <Calendar className="w-3.5 h-3.5 text-[#F4B476] shrink-0" />
                Target: <span className="text-white font-semibold">{selectedOrder.targetDate}</span>
              </span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                <span className="text-white font-semibold">{selectedOrderSubs.length}</span>{' '}
                item{selectedOrderSubs.length === 1 ? '' : 's'}
              </span>
              <span className="font-mono tabular-nums whitespace-nowrap">
                <span className="text-white font-semibold">
                  {selectedOrderSubs.reduce((sum, s) => sum + (s.quantity || 0), 0)}
                </span>{' '}
                units
              </span>
            </div>
          </div>
          <div className="flex flex-col items-center rounded-xl border border-white/15 bg-white p-2 sm:p-2.5 shadow-sm shrink-0">
            <QrCodeImage value={selectedOrder.orderNo} size={86} />
            <span className="mt-1.5 font-mono text-[11px] font-bold text-[#0F172A] tabular-nums leading-none">
              #{selectedOrder.orderNo}
            </span>
          </div>
        </div>

        {/* Sub-Order Cards (Compact One-by-One with Expandable Specs & Timeline) */}
        {(() => {
          const allExpanded =
            selectedOrderSubs.length > 0 &&
            selectedOrderSubs.every((s) => Boolean(expandedSubOrderIds[s.id]));
          const totalUnits = selectedOrderSubs.reduce((sum, s) => sum + (s.quantity || 0), 0);

          const toggleSubExpanded = (subId: string) => {
            setExpandedSubOrderIds((prev) => ({
              ...prev,
              [subId]: !prev[subId],
            }));
          };

          const handleToggleAllSubCards = () => {
            if (allExpanded) {
              setExpandedSubOrderIds({});
            } else {
              const next: Record<string, boolean> = {};
              selectedOrderSubs.forEach((s) => {
                next[s.id] = true;
              });
              setExpandedSubOrderIds(next);
            }
          };

          return (
            <div className="space-y-3">
              {selectedOrderSubs.length > 0 && (
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <p className="text-xs font-semibold text-[#475569] tabular-nums">
                    <span className="font-bold text-[#0F172A]">Sub-Orders</span>
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono">{selectedOrderSubs.length}</span>{' '}
                    {selectedOrderSubs.length === 1 ? 'item' : 'items'}
                    <span className="mx-1.5 text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono">{totalUnits}</span>{' '}
                    {totalUnits === 1 ? 'unit' : 'units'}
                  </p>
                  {selectedOrderSubs.length > 1 && (
                    <button
                      type="button"
                      onClick={handleToggleAllSubCards}
                      className="text-xs font-semibold text-[#475569] hover:text-[#EA580C] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {allExpanded ? 'Collapse All' : 'Expand All'}
                    </button>
                  )}
                </div>
              )}

              {selectedOrderSubs.length === 0 ? (
                <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-8 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    No sub-orders in this order
                  </p>
                </div>
              ) : (
                selectedOrderSubs.map((sub) => {
                  const isBusy = busyId === sub.id;
                  const isExpanded = Boolean(expandedSubOrderIds[sub.id]);
                  const hasStructuredFabric = Boolean(
                    sub.fabricBody || sub.fabricSeat || sub.fabricPillow || sub.fabricLoad
                  );
                  const allFabricNA =
                    hasStructuredFabric &&
                    isFabricNA(sub.fabricBody) &&
                    isFabricNA(sub.fabricSeat) &&
                    isFabricNA(sub.fabricPillow) &&
                    isFabricNA(sub.fabricLoad);
                  const hasCoreSpecs = Boolean(
                    sub.size ||
                      sub.woodType ||
                      sub.polishSpec ||
                      hasStructuredFabric ||
                      sub.cushionSpec
                  );
                  const hasExtraDetails = Boolean(sub.referencePhoto || sub.specialNote);
                  const subEvents = timelineEventsBySubId.get(sub.id) || [];
                  const stageAccepted = isCurrentStageAccepted(sub, subEvents);
                  const counts = getSubOrderStageCounts(sub, subEvents);
                  const activeBatchPills: {
                    key: SubOrderBatchBucket;
                    label: string;
                    colorClass: string;
                  }[] = [];
                  if (counts.Awaiting > 0) {
                    activeBatchPills.push({
                      key: 'Awaiting',
                      label: `Awaiting · ${counts.Awaiting}`,
                      colorClass: STAGE_COLORS.Awaiting,
                    });
                  }
                  if (counts.Assembly > 0) {
                    activeBatchPills.push({
                      key: 'Assembly',
                      label: `Assembly · ${counts.Assembly}`,
                      colorClass: STAGE_COLORS.Assembly,
                    });
                  }
                  if (counts.PolishPending > 0) {
                    activeBatchPills.push({
                      key: 'PolishPending',
                      label: `Polish · ${counts.PolishPending} Awaiting Accept`,
                      colorClass: STAGE_COLORS.Polish,
                    });
                  }
                  if (counts.Polish > 0) {
                    activeBatchPills.push({
                      key: 'Polish',
                      label: `Polish · ${counts.Polish}`,
                      colorClass: STAGE_COLORS.Polish,
                    });
                  }
                  if (counts.CushionPending > 0) {
                    activeBatchPills.push({
                      key: 'CushionPending',
                      label: `Cushion · ${counts.CushionPending} Awaiting Accept`,
                      colorClass: STAGE_COLORS.Cushion,
                    });
                  }
                  if (counts.Cushion > 0) {
                    activeBatchPills.push({
                      key: 'Cushion',
                      label: `Cushion · ${counts.Cushion}`,
                      colorClass: STAGE_COLORS.Cushion,
                    });
                  }
                  if (counts.Completed > 0) {
                    activeBatchPills.push({
                      key: 'Completed',
                      label: `Completed · ${counts.Completed}`,
                      colorClass: STAGE_COLORS.Completed,
                    });
                  }
                  if (counts.Delivered > 0) {
                    activeBatchPills.push({
                      key: 'Delivered',
                      label: `Delivered · ${counts.Delivered}`,
                      colorClass: STAGE_COLORS.Delivered,
                    });
                  }
                  const isSplitBatch = activeBatchPills.length > 1;
                  const isHighlighted = highlightedSubId === sub.id;
                  const aging = workload.agingBySubId.get(sub.id);
                  const loggedCount =
                    subEvents.length > 0 ? subEvents.length : Math.max(1, sub.history.length);

                  return (
                    <div
                      key={sub.id}
                      id={`sub-card-${sub.id}`}
                      className={`bg-white/85 backdrop-blur-md ring-1 ring-inset ring-white/70 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] overflow-hidden transition-all ${
                        isHighlighted
                          ? 'border-2 border-[#EA580C] ring-4 ring-[#EA580C]/15'
                          : aging?.isDelayed
                            ? 'border border-[#FCA5A5] hover:border-[#DC2626]/70'
                            : 'border border-slate-200/85 hover:border-slate-300'
                      }`}
                    >
                      {/* Compact Summary Row (Click anywhere on summary to expand/collapse full specs & timeline) */}
                      <div className="p-4 sm:p-5">
                        <button
                          type="button"
                          onClick={() => toggleSubExpanded(sub.id)}
                          aria-expanded={isExpanded}
                          aria-label={`${isExpanded ? 'Collapse' : 'Expand'} details for ${sub.subOrderCode}`}
                          className="w-full min-w-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 text-left cursor-pointer group"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <span
                              className={`mt-0.5 w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                                isExpanded
                                  ? 'bg-[#131C26] border-[#131C26] text-[#F4B476]'
                                  : 'bg-slate-50 border-slate-200 text-[#475569] group-hover:border-[#EA580C]/60 group-hover:text-[#EA580C]'
                              }`}
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                                <span className="font-mono text-sm sm:text-[15px] font-bold text-[#EA580C] tabular-nums shrink-0">
                                  {sub.subOrderCode}
                                </span>
                                <span className="text-base sm:text-[17px] font-bold text-[#0F172A] leading-snug break-words group-hover:text-[#C2410C] transition-colors">
                                  {sub.itemName}
                                </span>
                              </div>
                              {(sub.productId || aging) && (
                                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                                  {sub.productId && (
                                    <span className="font-mono text-[11px] font-semibold text-[#64748B] tabular-nums">
                                      Code: {sub.productId}
                                    </span>
                                  )}
                                  {aging &&
                                    (aging.isDelayed ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                                        <AlertTriangle className="w-3 h-3 shrink-0" />
                                        Delayed · {aging.durationLabel}
                                      </span>
                                    ) : (
                                      <span className="font-mono text-[11px] font-medium text-[#64748B] tabular-nums whitespace-nowrap">
                                        In stage: {aging.durationLabel}
                                      </span>
                                    ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2 pl-10 sm:pl-0 shrink-0">
                            <span className="px-2.5 py-1 rounded-md bg-slate-100/95 border border-slate-200/85 font-mono text-xs sm:text-[13px] font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                              Qty: {sub.quantity}
                            </span>
                            {getSubOrderDoneQty(sub) > 0 && (
                              <span className="px-2.5 py-1 rounded-md bg-orange-50 border border-orange-200/90 text-[#C2410C] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                                {getSubOrderDoneQty(sub)} / {sub.quantity} Done ·{' '}
                                {getSubOrderRemainingQty(sub)} Left
                              </span>
                            )}
                            {!isSplitBatch ? (
                              <span
                                className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap ${STAGE_COLORS[sub.stage]}`}
                              >
                                {sub.stage}
                                {(sub.stage === 'Polish' || sub.stage === 'Cushion') &&
                                !stageAccepted
                                  ? ' · Awaiting Accept'
                                  : ''}
                              </span>
                            ) : (
                              activeBatchPills.map((pill) => (
                                <span
                                  key={pill.key}
                                  className={`px-2 py-1 rounded-md text-[11px] font-bold font-mono tabular-nums whitespace-nowrap ${pill.colorClass}`}
                                >
                                  {pill.label}
                                </span>
                              ))
                            )}
                          </div>
                        </button>

                        {/* Always-Visible Core Specifications: Size, Type of Wood, Polish & Cushion / Fabric */}
                        {hasCoreSpecs && (
                          <div className="mt-3.5 rounded-lg border border-slate-200/80 bg-slate-50/75 overflow-hidden divide-y divide-slate-200/75">
                            {(sub.size || sub.woodType || sub.polishSpec) && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/75">
                                {sub.size && (
                                  <div className="px-3.5 py-2.5 min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                                      <Ruler className="w-3 h-3 text-[#475569] shrink-0" />
                                      Size
                                    </p>
                                    <p className="font-mono text-xs sm:text-[13px] font-bold text-[#0F172A] mt-1 tabular-nums break-words leading-snug">
                                      {sub.size}
                                    </p>
                                  </div>
                                )}

                                {sub.woodType && (
                                  <div className="px-3.5 py-2.5 min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#C2410C] flex items-center gap-1.5">
                                      <Trees className="w-3 h-3 shrink-0" />
                                      Type of Wood
                                    </p>
                                    <p className="text-xs sm:text-[13px] font-bold text-[#0F172A] mt-1 break-words leading-snug">
                                      {sub.woodType}
                                    </p>
                                  </div>
                                )}

                                {sub.polishSpec && (
                                  <div className="px-3.5 py-2.5 min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#C2410C] flex items-center gap-1.5">
                                      <Paintbrush className="w-3 h-3 shrink-0" />
                                      Polish
                                    </p>
                                    <p className="text-xs sm:text-[13px] font-bold text-[#0F172A] mt-1 break-words leading-snug">
                                      {sub.polishSpec}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}

                            {(hasStructuredFabric || sub.cushionSpec) && (
                              <div className="px-3.5 py-2.5">
                                {hasStructuredFabric ? (
                                  allFabricNA ? (
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569] flex items-center gap-1.5">
                                        <Sofa className="w-3.5 h-3.5 shrink-0" />
                                        Cushion / Fabric
                                      </span>
                                      <span className="font-mono text-[11px] font-semibold text-[#64748B]">
                                        All N/A
                                      </span>
                                    </div>
                                  ) : (
                                    <div>
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#475569] flex items-center gap-1.5 mb-2">
                                        <Sofa className="w-3.5 h-3.5 shrink-0" />
                                        Cushion / Fabric
                                      </p>
                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2">
                                        {[
                                          {
                                            label: 'Body',
                                            value: normalizeFabricValue(sub.fabricBody),
                                          },
                                          {
                                            label: 'Seat',
                                            value: normalizeFabricValue(sub.fabricSeat),
                                          },
                                          {
                                            label: 'Pillow',
                                            value: normalizeFabricValue(sub.fabricPillow),
                                          },
                                          {
                                            label: 'Load',
                                            value: normalizeFabricValue(sub.fabricLoad),
                                          },
                                        ].map((f) => {
                                          const isNa = isFabricNA(f.value);
                                          return (
                                            <div key={f.label} className="min-w-0">
                                              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                                                {f.label}
                                              </p>
                                              <p
                                                className={`text-xs sm:text-[13px] mt-0.5 break-words leading-snug ${
                                                  isNa
                                                    ? 'font-mono font-medium text-[#94A3B8]'
                                                    : 'font-bold text-[#0F172A]'
                                                }`}
                                              >
                                                {f.value}
                                              </p>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )
                                ) : (
                                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#475569] inline-flex items-center gap-1.5 shrink-0">
                                      <Sofa className="w-3.5 h-3.5 shrink-0" />
                                      Cushion / Fabric
                                    </span>
                                    <span className="text-xs sm:text-[13px] font-bold text-[#0F172A] break-words">
                                      {sub.cushionSpec}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Quick Stage Workflow Action Bar (Always accessible on main card; exposes per-batch actions when split) */}
                        <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                          {(() => {
                            if (!isSplitBatch) {
                              if (sub.stage === 'Awaiting') {
                                return (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Awaiting',
                                        'Awaiting',
                                        'Assembly',
                                        'Accepted into Production',
                                        counts.Awaiting,
                                        false
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Accept Order
                                  </button>
                                );
                              }
                              if (sub.stage === 'Assembly') {
                                return (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Assembly',
                                        'Assembly',
                                        'Polish',
                                        'Forwarded to Polish',
                                        counts.Assembly,
                                        false
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 shrink-0" />
                                    Forward to Polish
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                  </button>
                                );
                              }
                              if (sub.stage === 'Polish') {
                                return !stageAccepted ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Polish',
                                        'PolishPending',
                                        'Polish',
                                        'Accepted into Polish',
                                        counts.PolishPending || sub.quantity,
                                        false
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Accept into Polish
                                  </button>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        handleRequestStageAction(
                                          sub,
                                          'Polish',
                                          'Polish',
                                          'Cushion',
                                          'Forwarded to Cushion',
                                          counts.Polish,
                                          false
                                        )
                                      }
                                      className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                    >
                                      <Camera className="w-4 h-4 shrink-0" />
                                      Forward to Cushion
                                      <ArrowRight className="w-4 h-4 shrink-0" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        handleRequestStageAction(
                                          sub,
                                          'Polish',
                                          'Polish',
                                          'Completed',
                                          'Polish Completed · Ready for Dispatch',
                                          counts.Polish,
                                          false
                                        )
                                      }
                                      className="flex-1 sm:flex-initial min-h-[40px] px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                    >
                                      <Camera className="w-4 h-4 shrink-0" />
                                      Complete
                                    </button>
                                  </>
                                );
                              }
                              if (sub.stage === 'Cushion') {
                                return !stageAccepted ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Cushion',
                                        'CushionPending',
                                        'Cushion',
                                        'Accepted into Cushion',
                                        counts.CushionPending || sub.quantity,
                                        false
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Accept in Cushion
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Cushion',
                                        'Cushion',
                                        'Completed',
                                        'Ready for Dispatch',
                                        counts.Cushion,
                                        false
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 shrink-0" />
                                    Complete
                                  </button>
                                );
                              }
                              if (sub.stage === 'Completed') {
                                return (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Completed',
                                        'Completed',
                                        'Delivered',
                                        'Dispatched',
                                        counts.Completed,
                                        false
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    <Truck className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Mark as Delivered
                                  </button>
                                );
                              }
                              return (
                                <div className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap">
                                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                                  Delivered &amp; Dispatched
                                </div>
                              );
                            }

                            // Split-batch multi-stage action bar: expose all active batch actions with current role's actions ordered first
                            const batchActions: {
                              key: string;
                              allowed: boolean;
                              render: () => React.ReactNode;
                            }[] = [];

                            if (counts.PolishPending > 0) {
                              batchActions.push({
                                key: 'accept-polish',
                                allowed: canAdvanceSubOrderStage(session.role, 'Polish', 'Polish'),
                                render: () => (
                                  <button
                                    key="accept-polish"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Polish',
                                        'PolishPending',
                                        'Polish',
                                        'Accepted into Polish',
                                        counts.PolishPending,
                                        true
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Accept into Polish ({counts.PolishPending})
                                  </button>
                                ),
                              });
                            }
                            if (counts.Polish > 0) {
                              batchActions.push({
                                key: 'polish-to-cushion',
                                allowed: canAdvanceSubOrderStage(session.role, 'Polish', 'Cushion'),
                                render: () => (
                                  <button
                                    key="polish-to-cushion"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Polish',
                                        'Polish',
                                        'Cushion',
                                        'Forwarded to Cushion',
                                        counts.Polish,
                                        true
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 shrink-0" />
                                    Forward to Cushion ({counts.Polish})
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                  </button>
                                ),
                              });
                              batchActions.push({
                                key: 'polish-complete',
                                allowed: canAdvanceSubOrderStage(session.role, 'Polish', 'Completed'),
                                render: () => (
                                  <button
                                    key="polish-complete"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Polish',
                                        'Polish',
                                        'Completed',
                                        'Polish Completed · Ready for Dispatch',
                                        counts.Polish,
                                        true
                                      )
                                    }
                                    className="flex-1 sm:flex-initial min-h-[40px] px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 shrink-0" />
                                    Complete ({counts.Polish})
                                  </button>
                                ),
                              });
                            }
                            if (counts.CushionPending > 0) {
                              batchActions.push({
                                key: 'accept-cushion',
                                allowed: canAdvanceSubOrderStage(session.role, 'Cushion', 'Cushion'),
                                render: () => (
                                  <button
                                    key="accept-cushion"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Cushion',
                                        'CushionPending',
                                        'Cushion',
                                        'Accepted into Cushion',
                                        counts.CushionPending,
                                        true
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Accept in Cushion ({counts.CushionPending})
                                  </button>
                                ),
                              });
                            }
                            if (counts.Cushion > 0) {
                              batchActions.push({
                                key: 'cushion-complete',
                                allowed: canAdvanceSubOrderStage(session.role, 'Cushion', 'Completed'),
                                render: () => (
                                  <button
                                    key="cushion-complete"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Cushion',
                                        'Cushion',
                                        'Completed',
                                        'Ready for Dispatch',
                                        counts.Cushion,
                                        true
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 shrink-0" />
                                    Complete ({counts.Cushion})
                                  </button>
                                ),
                              });
                            }
                            if (counts.Completed > 0) {
                              batchActions.push({
                                key: 'deliver-completed',
                                allowed: canAdvanceSubOrderStage(session.role, 'Completed', 'Delivered'),
                                render: () => (
                                  <button
                                    key="deliver-completed"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Completed',
                                        'Completed',
                                        'Delivered',
                                        'Dispatched',
                                        counts.Completed,
                                        true
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    <Truck className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Mark as Delivered ({counts.Completed})
                                  </button>
                                ),
                              });
                            }
                            if (counts.Assembly > 0) {
                              batchActions.push({
                                key: 'assembly-to-polish',
                                allowed: canAdvanceSubOrderStage(session.role, 'Assembly', 'Polish'),
                                render: () => (
                                  <button
                                    key="assembly-to-polish"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Assembly',
                                        'Assembly',
                                        'Polish',
                                        'Forwarded to Polish',
                                        counts.Assembly,
                                        true
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <Camera className="w-4 h-4 shrink-0" />
                                    Forward to Polish ({counts.Assembly} Left)
                                    <ArrowRight className="w-4 h-4 shrink-0" />
                                  </button>
                                ),
                              });
                            }
                            if (counts.Awaiting > 0) {
                              batchActions.push({
                                key: 'accept-awaiting',
                                allowed: canAdvanceSubOrderStage(session.role, 'Awaiting', 'Assembly'),
                                render: () => (
                                  <button
                                    key="accept-awaiting"
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestStageAction(
                                        sub,
                                        'Awaiting',
                                        'Awaiting',
                                        'Assembly',
                                        'Accepted into Production',
                                        counts.Awaiting,
                                        true
                                      )
                                    }
                                    className="flex-1 min-h-[40px] px-3.5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-4 h-4 text-[#F4B476] shrink-0" />
                                    Accept Order ({counts.Awaiting})
                                  </button>
                                ),
                              });
                            }

                            const ordered = [
                              ...batchActions.filter((a) => a.allowed),
                              ...batchActions.filter((a) => !a.allowed),
                            ];
                            return ordered.map((a) => a.render());
                          })()}

                          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
                            <button
                              type="button"
                              onClick={() => toggleSubExpanded(sub.id)}
                              aria-expanded={isExpanded}
                              className="min-h-[38px] px-3 rounded-lg border border-slate-200/90 bg-slate-50/90 hover:bg-slate-100 text-xs font-semibold text-[#334155] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                            >
                              <span>
                                {isExpanded
                                  ? 'Hide Details'
                                  : hasExtraDetails
                                    ? 'Details & Timeline'
                                    : 'Timeline'}
                              </span>
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                              )}
                            </button>

                            <span className="hidden sm:block w-px h-5 bg-slate-200 mx-0.5" aria-hidden="true" />

                            {canModifyExistingOrder(session.role) && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditSubOrder(sub)}
                                aria-label={`Edit ${sub.subOrderCode}`}
                                title="Edit item"
                                className="min-h-[38px] min-w-[38px] sm:px-2.5 rounded-lg border border-slate-200/85 bg-white hover:bg-orange-50/80 hover:border-[#EA580C]/60 text-xs font-semibold text-[#334155] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                                <span className="hidden sm:inline">Edit</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setStickerPreview({
                                  order: selectedOrder,
                                  items: selectedOrderSubs,
                                })
                              }
                              aria-label={`Sticker for ${sub.subOrderCode}`}
                              title="Order Sticker"
                              className="min-h-[38px] min-w-[38px] sm:px-2.5 rounded-lg border border-slate-200/85 bg-white hover:bg-slate-50 hover:border-[#EA580C]/60 text-xs font-semibold text-[#334155] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                            >
                              <Tag className="w-3.5 h-3.5 text-[#334155] shrink-0" />
                              <span className="hidden sm:inline">Sticker</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistorySubOrder(sub)}
                              aria-label={`History for ${sub.subOrderCode}`}
                              title="View History"
                              className="min-h-[38px] min-w-[38px] sm:px-2.5 rounded-lg border border-slate-200/85 bg-white hover:bg-slate-50 hover:border-[#EA580C]/60 text-xs font-semibold text-[#334155] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                            >
                              <History className="w-3.5 h-3.5 text-[#334155] shrink-0" />
                              <span className="hidden sm:inline">History</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSubOrder(sub)}
                              aria-label={`Delete ${sub.subOrderCode}`}
                              title="Delete item"
                              className="min-h-[38px] min-w-[38px] rounded-lg text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Expandable Reference Photo, Special Note & Stage Timeline */}
                      {isExpanded && (
                        <div className="border-t border-slate-200/90 bg-slate-50/55 px-3.5 sm:px-5 py-4 space-y-4">
                          {hasExtraDetails && (
                            <div className="flex flex-col sm:flex-row gap-3.5">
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
                                  className="group relative w-full sm:w-28 h-40 sm:h-28 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0 cursor-pointer"
                                  aria-label={`View reference photo for ${sub.itemName}`}
                                >
                                  <img
                                    src={sub.referencePhoto}
                                    alt={`Reference photo for ${sub.itemName}`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0F172A]/80 to-transparent px-2 py-1.5 flex items-center justify-center gap-1 text-[10px] font-semibold text-white">
                                    <ZoomIn className="w-3 h-3" />
                                    View Photo
                                  </div>
                                </button>
                              )}

                              {sub.specialNote && (
                                <div className="flex-1 min-w-0 rounded-lg bg-white border border-slate-200 px-3 py-2.5">
                                  <p className="text-[11px] font-bold text-[#475569] flex items-center gap-1.5">
                                    <FileText className="w-3 h-3 shrink-0" />
                                    Special / Customization Note
                                  </p>
                                  <p className="text-xs sm:text-sm text-[#1E293B] mt-1 whitespace-pre-wrap break-words leading-relaxed">
                                    {sub.specialNote}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Chronological Order / Sub-Order Timeline */}
                          <div className={hasExtraDetails ? 'pt-3.5 border-t border-slate-200/80' : ''}>
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                              <p className="text-xs font-bold tracking-wide text-[#334155] uppercase flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-[#EA580C]" />
                                Stage Timeline
                              </p>
                              <span className="text-[11px] font-mono font-semibold text-[#64748B] tabular-nums">
                                {loggedCount} logged
                              </span>
                            </div>
                            <div className="rounded-lg bg-white border border-slate-200 p-3.5 sm:p-4">
                              <OrderTimeline
                                subOrder={sub}
                                events={subEvents}
                                onViewPhoto={(src, title, subtitle) =>
                                  setPhotoLightbox({ src, title, subtitle })
                                }
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          );
        })()}

        {/* Delete Order & All Items */}
        <div className="mt-6 pt-5 border-t border-slate-200">
          <button
            type="button"
            onClick={() => handleDeleteOrder(selectedOrder)}
            className="w-full min-h-[46px] rounded-lg border border-[#FECACA] bg-[#FEF2F2]/90 backdrop-blur-md hover:bg-[#FEE2E2] text-[#B91C1C] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Delete Order &amp; All Items
          </button>
        </div>

        {/* MODAL: Stage Handover Confirmation (Logs Exact Timestamp, Actor, Note & Handover Photo) */}
        {pendingTransition && (() => {
          const modalMaxQty = pendingTransition.maxQty;
          const modalDoneQty = getSubOrderDoneQty(pendingTransition.sub);
          const isPendingAcceptAction =
            pendingTransition.fromBucket === 'PolishPending' ||
            pendingTransition.fromBucket === 'CushionPending';
          const showQtyInput =
            modalMaxQty > 1 && (pendingTransition.requiresPhoto || isPendingAcceptAction);
          const parsedQty = parseInt(handoverQtyInput.trim(), 10);
          const isQtyValid =
            !showQtyInput ||
            (Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= modalMaxQty);
          const isPartialQty = showQtyInput && isQtyValid && parsedQty < modalMaxQty;

          return (
          <div
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setPendingTransition(null)}
          >
            <form
              onSubmit={handleConfirmStageTransition}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/90 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[#0F172A]">
                    {pendingTransition.eventTitle}
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5 truncate">
                    <span className="font-mono font-bold text-[#EA580C]">
                      {pendingTransition.sub.subOrderCode}
                    </span>{' '}
                    · {pendingTransition.sub.itemName} (
                    {isPendingAcceptAction
                      ? `${modalMaxQty} of ${pendingTransition.sub.quantity} awaiting accept`
                      : modalDoneQty > 0
                        ? `${modalDoneQty}/${pendingTransition.sub.quantity} done · ${modalMaxQty} left`
                        : `${pendingTransition.sub.quantity} units`}
                    )
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingTransition(null)}
                  aria-label="Close handover modal"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Actor & Auto-Timestamp Summary */}
                <div className="rounded-lg bg-slate-50/85 border border-slate-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                    <User className="w-3.5 h-3.5 text-[#EA580C]" />
                    {session.label} ({session.role})
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#475569] tabular-nums">
                    <Clock className="w-3 h-3 text-[#64748B]" />
                    {formatExactDateTime()}
                  </span>
                </div>

                {/* Compact Item Spec Reference inside Handover Modal */}
                {(pendingTransition.sub.productId ||
                  pendingTransition.sub.size ||
                  pendingTransition.sub.woodType ||
                  pendingTransition.sub.polishSpec ||
                  hasActiveFabricSpec(pendingTransition.sub)) && (
                  <div className="rounded-lg bg-orange-50/80 border border-orange-200/90 px-3.5 py-2.5 text-[11px] space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-semibold text-[#0F172A]">
                      {pendingTransition.sub.productId && (
                        <span className="font-mono text-[#C2410C]">
                          ID: {pendingTransition.sub.productId}
                        </span>
                      )}
                      {pendingTransition.sub.size && (
                        <span>Size: {pendingTransition.sub.size}</span>
                      )}
                      {pendingTransition.sub.woodType && (
                        <span>Wood: {pendingTransition.sub.woodType}</span>
                      )}
                      {pendingTransition.sub.polishSpec && (
                        <span>Polish: {pendingTransition.sub.polishSpec}</span>
                      )}
                    </div>
                    {hasActiveFabricSpec(pendingTransition.sub) && (
                      <p className="text-[#334155]">
                        <span className="font-bold text-[#1E293B]">Fabric:</span>{' '}
                        {buildFabricSummary(pendingTransition.sub)}
                      </p>
                    )}
                  </div>
                )}

                {/* Minimal Pre-Filled Quantity Input (only when remaining/pending > 1; zero typing needed for full batch) */}
                {showQtyInput && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="handover-qty-input"
                        className="text-[11px] font-bold text-[#334155]"
                      >
                        {isPendingAcceptAction
                          ? 'QTY ACCEPTED NOW'
                          : pendingTransition.nextStage === 'Delivered'
                            ? 'QTY DELIVERED NOW'
                            : 'QTY DONE NOW'}
                      </label>
                      <span className="text-[11px] font-mono font-semibold text-[#64748B] tabular-nums">
                        {isPendingAcceptAction
                          ? `${modalMaxQty} forwarded · awaiting accept`
                          : pendingTransition.isSplitBatch
                            ? `${modalMaxQty} in ${pendingTransition.fromStage}`
                            : modalDoneQty > 0
                              ? `${modalDoneQty}/${pendingTransition.sub.quantity} done · ${modalMaxQty} left`
                              : `${modalMaxQty} remaining`}
                      </span>
                    </div>
                    <input
                      id="handover-qty-input"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={modalMaxQty}
                      step={1}
                      value={handoverQtyInput}
                      onChange={(e) => setHandoverQtyInput(e.target.value)}
                      className={`w-full h-11 px-3.5 rounded-lg border bg-slate-50/85 text-sm font-mono font-bold text-[#0F172A] focus:outline-none focus:bg-white focus:ring-2 tabular-nums ${
                        isQtyValid
                          ? 'border-slate-300 focus:border-[#EA580C] focus:ring-[#EA580C]/15'
                          : 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
                      }`}
                    />
                    {!isQtyValid && (
                      <p className="text-xs font-medium text-[#DC2626] mt-1">
                        Enter a quantity between 1 and {modalMaxQty}.
                      </p>
                    )}
                  </div>
                )}

                {/* Optional Handover Note */}
                <div>
                  <label className="block text-[11px] font-bold text-[#334155] mb-1.5">
                    HANDOVER NOTE (OPTIONAL)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={600}
                    value={handoverNote}
                    onChange={(e) => setHandoverNote(e.target.value)}
                    placeholder="Add inspection notes, finishing remarks, or dispatch details..."
                    className="w-full p-3 rounded-lg border border-slate-300 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15 resize-none"
                  />
                </div>

                {/* Handover Photo: Required ONLY when forwarding to next department (Direct Camera Capture) */}
                {pendingTransition.requiresPhoto && (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-[11px] font-bold text-[#334155]">
                        HANDOVER PHOTO (REQUIRED) <span className="text-[#DC2626]">*</span>
                      </label>
                      {handoverPhoto && (
                        <span className="text-[11px] font-semibold text-[#15803D]">
                          Captured
                        </span>
                      )}
                    </div>

                    {handoverPhotoBusy ? (
                      <div className="flex items-center justify-center gap-2 min-h-[52px] px-4 py-3 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-[#475569]">
                        <Camera className="w-4 h-4 text-[#EA580C] animate-pulse" />
                        Processing captured photo...
                      </div>
                    ) : handoverPhoto ? (
                      <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4]">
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
                          <div className="relative w-14 h-14 rounded-lg overflow-hidden border border-[#86EFAC] shrink-0">
                            <img
                              src={handoverPhoto}
                              alt="Captured handover preview"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-0 bg-[#0F172A]/0 group-hover:bg-[#0F172A]/35 flex items-center justify-center transition-colors">
                              <ZoomIn className="w-3.5 h-3.5 text-white opacity-0 group-hover:opacity-100" />
                            </div>
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#0F172A] truncate">
                              Photo Ready for Handover
                            </p>
                            <p className="text-[11px] text-[#15803D] mt-0.5">
                              Tap thumbnail to preview full size
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#334155] flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#EA580C]" />
                          Retake
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5 space-y-2.5">
                        <div className="flex items-start gap-2 text-xs text-[#991B1B]">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                          <p className="leading-snug font-medium">
                            A camera photo is compulsory for every forward, completion, and dispatch action before confirmation.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="w-full min-h-[44px] px-4 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <Camera className="w-4 h-4 text-[#F4B476]" />
                          Open Camera &amp; Capture Photo
                        </button>
                      </div>
                    )}

                    {handoverPhotoError && (
                      <p className="text-xs font-medium text-[#DC2626] mt-1.5">
                        {handoverPhotoError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/90 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingTransition(null)}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    handoverPhotoBusy ||
                    !isQtyValid ||
                    (pendingTransition.requiresPhoto && !handoverPhoto.trim())
                  }
                  className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
                >
                  {!pendingTransition.requiresPhoto
                    ? isPendingAcceptAction && isQtyValid && parsedQty < pendingTransition.sub.quantity
                      ? `Accept ${parsedQty} Units`
                      : 'Confirm Accept'
                    : isPartialQty
                      ? `Save ${parsedQty} of ${modalMaxQty} Done`
                      : pendingTransition.nextStage === 'Delivered'
                        ? 'Confirm Dispatch'
                        : pendingTransition.nextStage === 'Completed'
                          ? 'Confirm Complete'
                          : 'Confirm Forward'}
                </button>
              </div>
            </form>
          </div>
          );
        })()}

        {/* MODAL: Full-Size Photo Lightbox Preview (Reference & Handover Photos) */}
        {photoLightbox && (
          <div
            className="fixed inset-0 z-[60] bg-[#0F172A]/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPhotoLightbox(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white/95 backdrop-blur-md border border-slate-300 rounded-xl overflow-hidden shadow-2xl"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0F172A] truncate">
                    {photoLightbox.title}
                  </p>
                  <p className="text-xs text-[#475569] truncate font-mono">
                    {photoLightbox.subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPhotoLightbox(null)}
                  aria-label="Close photo preview"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="bg-slate-100 p-3 flex items-center justify-center max-h-[75vh]">
                <img
                  src={photoLightbox.src}
                  alt={photoLightbox.title}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[68vh] object-contain rounded-lg"
                />
              </div>
            </div>
          </div>
        )}

        {/* MODAL: View Complete Timeline History */}
        {historySubOrder && (
          <div
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setHistorySubOrder(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[88vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-[#0F172A]">
                    Complete Timeline ·{' '}
                    <span className="font-mono text-[#EA580C]">{historySubOrder.subOrderCode}</span>
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5">
                    {historySubOrder.itemName} ({historySubOrder.quantity} units) ·{' '}
                    {historySubOrder.stage}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHistorySubOrder(null)}
                  aria-label="Close history modal"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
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
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowAddSubModal(false)}
          >
            <form
              onSubmit={handleAddSubOrder}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl max-h-[90vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between shrink-0">
                <h3 className="text-lg font-bold text-[#0F172A]">
                  Add Sub-Order to <span className="font-mono text-[#EA580C]">#{selectedOrder.orderNo}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddSubModal(false)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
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

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/90 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAddSubModal(false)}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Adding...' : 'Add Sub-Order'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL: Edit Sub-Order Specs (Admin only) */}
        {editingSubOrder && canModifyExistingOrder(session.role) && (
          <div
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setEditingSubOrder(null)}
          >
            <form
              onSubmit={handleSaveEditSubOrder}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-[#0F172A]">
                    Edit Specifications ·{' '}
                    <span className="font-mono text-[#EA580C]">{editingSubOrder.subOrderCode}</span>
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5">
                    Update production sheet specs, fabric details, and notes
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingSubOrder(null)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto flex-1">
                <SubOrderDraftCard
                  codeLabel={editingSubOrder.subOrderCode}
                  draft={editSubDraft}
                  canRemove={false}
                  onChange={setEditSubDraft}
                />
              </div>

              <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/90 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingSubOrder(null)}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL: WhatsApp Order Alert Summary */}
        {whatsappPreview && (
          <div
            className="fixed inset-0 z-[70] bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setWhatsappPreview(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[88vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-[#0F172A] truncate">
                      WhatsApp Order Alert ·{' '}
                      <span className="font-mono">#{whatsappPreview.order.orderNo}</span>
                    </h3>
                    <p className="text-xs text-[#475569] truncate">
                      {whatsappPreview.order.customerName} · {whatsappPreview.items.length} item
                      {whatsappPreview.items.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWhatsappPreview(null)}
                  aria-label="Close WhatsApp alert"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto flex-1">
                <pre className="whitespace-pre-wrap break-words rounded-lg bg-slate-50/90 border border-slate-200 p-4 text-xs sm:text-sm font-mono text-[#0F172A] leading-relaxed select-all">
                  {buildWhatsAppOrderSummary(whatsappPreview.order, whatsappPreview.items)}
                </pre>
              </div>

              <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyWhatsAppSummary(whatsappPreview.order, whatsappPreview.items)
                  }
                  className="min-h-[42px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {whatsappCopied ? (
                    <Check className="w-4 h-4 text-[#15803D]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#EA580C]" />
                  )}
                  <span>{whatsappCopied ? 'Copied!' : 'Copy Summary'}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    buildWhatsAppOrderSummary(whatsappPreview.order, whatsappPreview.items)
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open in WhatsApp</span>
                </a>
              </div>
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

        {/* MODAL: Printable A4 Order Form */}
        {showOrderForm && (
          <OrderFormModal
            order={selectedOrder}
            items={selectedOrderSubs}
            preparedBy={session.label || session.email}
            onClose={() => setShowOrderForm(false)}
          />
        )}
      </div>
    );
  }

  // --- MAIN ORDERS LIST VIEW ---
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Standardized Page Header */}
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to dashboard"
            className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#EA580C]/60 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center text-[#0F172A] cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] truncate">
              Order Tracking &amp; Handover
            </h1>
            <p className="text-xs text-[#475569] truncate mt-0.5">
              Role: {session.role} · Tap any order to manage stages
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            aria-label="Export orders CSV"
            className="min-h-[42px] px-3 rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#EA580C]/60 text-[#0F172A] text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4 text-[#475569]" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotifications(true)}
            aria-label="Recent handover notifications"
            className="relative min-h-[42px] min-w-[42px] rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#EA580C]/60 text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Bell className="w-4 h-4" />
            {recentNotifications.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#EA580C] text-white text-[10px] font-bold flex items-center justify-center font-mono tabular-nums">
                {recentNotifications.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenNewOrder}
            className="min-h-[42px] px-3.5 sm:px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.14)] cursor-pointer whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            New
          </button>
        </div>
      </div>

      {/* Top 3 Counters */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-4">
        <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-3.5 sm:p-4 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
          <p className="text-2xl sm:text-3xl font-bold text-[#EA580C] font-mono tabular-nums">
            {activeCount}
          </p>
          <p className="text-xs font-semibold text-[#475569] mt-0.5">Active</p>
        </div>
        <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-3.5 sm:p-4 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
          <p className="text-2xl sm:text-3xl font-bold text-[#15803D] font-mono tabular-nums">
            {completedCount}
          </p>
          <p className="text-xs font-semibold text-[#475569] mt-0.5">Completed</p>
        </div>
        <div className="bg-white/80 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-3.5 sm:p-4 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
          <p className="text-2xl sm:text-3xl font-bold text-[#0F172A] font-mono tabular-nums">
            {deliveredCount}
          </p>
          <p className="text-xs font-semibold text-[#475569] mt-0.5">Delivered</p>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-white/75 backdrop-blur-md border border-slate-200/85 rounded-xl mb-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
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
                ? 'bg-[#131C26] text-white shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search Bar + Live QR/Barcode Scanner Trigger */}
      <div className="flex items-center gap-2 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order no, customer, or item..."
            className="w-full h-11 pl-10 pr-4 rounded-lg border border-slate-300 bg-white/85 backdrop-blur-md text-sm text-[#0F172A] placeholder:text-[#94A3B8] shadow-[0_1px_2px_rgba(15,23,42,0.04)] focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowScanner(true)}
          className="h-11 px-3.5 sm:px-4 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.14)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <QrCode className="w-4 h-4 text-[#F4B476]" />
          <span>Scan Code</span>
        </button>
      </div>

      {/* Main Orders List */}
      <div className="space-y-3">
        {filteredOrders.length === 0 ? (
          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-10 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            <p className="text-sm font-semibold text-[#0F172A]">
              No {activeTab.toLowerCase()} orders found
            </p>
            <p className="text-xs text-[#475569] mt-1">
              {activeTab === 'Active'
                ? 'Tap "+ New" to create a new furniture order.'
                : `Orders will appear here automatically once moved to ${activeTab}.`}
            </p>
          </div>
        ) : (
          filteredOrders.map((order) => {
            const subs = subsByOrderId.get(order.id) || [];
            const tabSubs = getSubsForOrderTab(subs, activeTab);
            const displaySubs = tabSubs.length > 0 ? tabSubs : subs;
            const isPartialOrderBucket =
              subs.length > 0 && tabSubs.length > 0 && tabSubs.length < subs.length;
            const delayedSubs = (activeTab === 'Active' ? displaySubs : subs)
              .map((s) => workload.agingBySubId.get(s.id))
              .filter((info): info is NonNullable<typeof info> => Boolean(info?.isDelayed))
              .sort((a, b) => b.elapsedMs - a.elapsedMs);
            const longestDelayed = delayedSubs[0];
            const openOrderFromTab = () => {
              setSelectedOrderId(order.id);
              if (isPartialOrderBucket && tabSubs[0]) {
                setHighlightedSubId(tabSubs[0].id);
              }
            };

            return (
              <div
                key={order.id}
                className={`bg-white/80 backdrop-blur-md ring-1 ring-inset ring-white/70 hover:bg-white/95 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] hover:shadow-[0_12px_26px_-14px_rgba(15,23,42,0.16)] transition-all ${
                  longestDelayed
                    ? 'border border-[#FCA5A5] hover:border-[#DC2626]/70'
                    : 'border border-slate-200/85 hover:border-[#EA580C]/55'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={openOrderFromTab}
                    className="flex-1 text-left min-w-0 cursor-pointer group"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="font-mono text-lg sm:text-xl font-bold text-[#EA580C] tabular-nums tracking-tight shrink-0">
                        #{order.orderNo}
                      </span>
                      <span className="hidden sm:inline text-slate-300 text-base font-light" aria-hidden="true">
                        /
                      </span>
                      <span className="text-base sm:text-lg font-bold text-[#0F172A] leading-snug break-words group-hover:text-[#C2410C] transition-colors">
                        {order.customerName}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-2.5 text-xs">
                      <span
                        className={`px-2.5 py-0.5 rounded-md font-bold whitespace-nowrap ${
                          activeTab === 'Completed'
                            ? 'bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D]'
                            : activeTab === 'Delivered'
                              ? 'bg-[#131C26] text-white'
                              : 'bg-orange-50/95 border border-orange-200/85 text-[#C2410C]'
                        }`}
                      >
                        {isPartialOrderBucket
                          ? `${tabSubs.length}/${subs.length} ${activeTab}`
                          : activeTab}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md font-bold bg-slate-100 text-[#334155] font-mono tabular-nums whitespace-nowrap">
                        {isPartialOrderBucket
                          ? `${tabSubs.length} of ${subs.length} items`
                          : `${subs.length} item${subs.length === 1 ? '' : 's'}`}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[#475569] font-mono tabular-nums whitespace-nowrap">
                        <Calendar className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                        Target: {order.targetDate}
                      </span>
                      {longestDelayed && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEF2F2]/90 border border-[#FECACA] text-[#B91C1C] font-mono text-[11px] font-bold tabular-nums whitespace-nowrap">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          {delayedSubs.length > 1
                            ? `${delayedSubs.length} Delayed · ${longestDelayed.durationLabel}`
                            : `Delayed · ${longestDelayed.durationLabel}`}
                        </span>
                      )}
                    </div>

                    {displaySubs.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                        {displaySubs.map((s) => {
                          const sCounts = getSubOrderStageCounts(s);
                          const doneQty = getSubOrderDoneQty(s);
                          const qtyLabel =
                            activeTab === 'Completed' && sCounts.Completed > 0 && sCounts.Completed < s.quantity
                              ? `${sCounts.Completed}/${s.quantity} Completed`
                              : activeTab === 'Delivered' && sCounts.Delivered > 0 && sCounts.Delivered < s.quantity
                                ? `${sCounts.Delivered}/${s.quantity} Delivered`
                                : doneQty > 0
                                  ? `${doneQty}/${s.quantity} Done`
                                  : `Qty: ${s.quantity}`;
                          return (
                            <span
                              key={s.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200/85 text-xs text-[#334155] max-w-full"
                            >
                              <span className="font-mono font-bold text-[#EA580C] tabular-nums shrink-0">
                                {s.subOrderCode}
                              </span>
                              <span className="text-slate-300 shrink-0" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-[#0F172A] truncate">
                                {s.itemName}
                              </span>
                              <span className="text-slate-300 shrink-0" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono text-[11px] font-semibold text-[#475569] tabular-nums whitespace-nowrap shrink-0">
                                {qtyLabel}
                              </span>
                              {activeTab === 'Active' && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap shrink-0 ${STAGE_COLORS[s.stage]}`}
                                >
                                  {s.stage}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-2 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-slate-200 shrink-0">
                    {/* Single Main Order QR Code */}
                    <button
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      aria-label={`Order #${order.orderNo} QR Code`}
                      className="flex flex-col items-center p-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#EA580C]/60 cursor-pointer shrink-0 transition-colors"
                    >
                      <QrCodeImage value={order.orderNo} size={52} />
                      <span className="mt-1 font-mono text-[10px] font-bold text-[#0F172A] tabular-nums leading-none">
                        #{order.orderNo}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setWhatsappCopied(false);
                          setWhatsappPreview({
                            order,
                            items: subs,
                          });
                        }}
                        aria-label={`WhatsApp Order Alert for Order ${order.orderNo}`}
                        className="min-h-[40px] px-2.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4]/90 hover:bg-[#DCFCE7] text-xs font-bold text-[#15803D] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setStickerPreview({
                            order,
                            items: subs,
                          })
                        }
                        aria-label={`Open Sticker for Order ${order.orderNo}`}
                        className="min-h-[40px] px-3 rounded-lg border border-slate-200/85 bg-white/80 hover:bg-orange-50/80 hover:border-[#EA580C]/60 text-xs font-bold text-[#0F172A] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Tag className="w-3.5 h-3.5 text-[#334155]" />
                        <span>Sticker</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOrder(order)}
                        aria-label={`Delete Order ${order.orderNo}`}
                        className="min-h-[40px] px-2.5 rounded-lg text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span className="hidden sm:inline">Delete</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedOrderId(order.id)}
                        aria-label={`Open Order ${order.orderNo}`}
                        className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#EA580C] flex items-center justify-center cursor-pointer transition-colors"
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
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setShowNewOrderModal(false)}
        >
          <form
            onSubmit={handleCreateOrder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
          >
            {/* Modal Sticky Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-slate-50/90">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-[#0F172A]">
                  Create New Order
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  {canModifyExistingOrder(session.role)
                    ? 'Add main order details and manufacturing specs for each item'
                    : 'Add all items and specs before saving — existing orders are locked once created'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewOrderModal(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Smoothly Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
              {/* Main Order Info */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    ORDER NO *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={orderNo}
                    onChange={(e) => setOrderNo(e.target.value)}
                    placeholder="001"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-slate-50/85 text-sm font-mono font-semibold text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    CUSTOMER NAME *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. harshad"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-slate-50/85 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    TARGET DATE *
                  </label>
                  <input
                    type="date"
                    required
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-slate-50/85 text-sm font-mono text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
                  />
                </div>
              </div>

              {/* SUB-ORDERS / ITEMS Section */}
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold tracking-wide text-[#334155]">
                    SUB-ORDERS / ITEMS ({draftItems.length}) *
                  </label>
                  <span className="text-[11px] text-[#64748B]">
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
                  className="w-full min-h-[44px] rounded-lg border border-dashed border-slate-300 hover:border-[#EA580C] bg-slate-50/75 hover:bg-orange-50/70 text-[#EA580C] text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Another Item
                </button>
              </div>
            </div>

            {/* Modal Sticky Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-[#475569] font-mono tabular-nums">
                {draftItems.length} item{draftItems.length === 1 ? '' : 's'} ·{' '}
                {draftItems.reduce((sum, i) => sum + (i.quantity || 0), 0)} total units
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewOrderModal(false)}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#334155] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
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
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNotifications(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0F172A]">
                Recent Order Handovers
              </h3>
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5">
              {recentNotifications.length === 0 ? (
                <p className="text-xs text-[#475569] py-6 text-center">No handover updates yet.</p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {recentNotifications.map((n) => (
                    <div
                      key={n.id}
                      className="p-3 rounded-lg bg-slate-50/90 border border-slate-200"
                    >
                      <p className="text-xs font-bold text-[#0F172A]">
                        <span className="font-mono text-[#EA580C]">{n.code}</span> · {n.item}
                      </p>
                      <p className="text-[11px] text-[#475569] mt-1 font-mono">{n.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: WhatsApp Order Alert Summary (Main List View) */}
      {whatsappPreview && (
        <div
          className="fixed inset-0 z-[70] bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setWhatsappPreview(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[88vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-300 ring-1 ring-inset ring-white/75 rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] flex items-center justify-center shrink-0">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#0F172A] truncate">
                    WhatsApp Order Alert ·{' '}
                    <span className="font-mono">#{whatsappPreview.order.orderNo}</span>
                  </h3>
                  <p className="text-xs text-[#475569] truncate">
                    {whatsappPreview.order.customerName} · {whatsappPreview.items.length} item
                    {whatsappPreview.items.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWhatsappPreview(null)}
                aria-label="Close WhatsApp alert"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/80 hover:text-[#0F172A] cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              <pre className="whitespace-pre-wrap break-words rounded-lg bg-slate-50/90 border border-slate-200 p-4 text-xs sm:text-sm font-mono text-[#0F172A] leading-relaxed select-all">
                {buildWhatsAppOrderSummary(whatsappPreview.order, whatsappPreview.items)}
              </pre>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  handleCopyWhatsAppSummary(whatsappPreview.order, whatsappPreview.items)
                }
                className="min-h-[42px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {whatsappCopied ? (
                  <Check className="w-4 h-4 text-[#15803D]" />
                ) : (
                  <Copy className="w-4 h-4 text-[#EA580C]" />
                )}
                <span>{whatsappCopied ? 'Copied!' : 'Copy Summary'}</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  buildWhatsAppOrderSummary(whatsappPreview.order, whatsappPreview.items)
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open in WhatsApp</span>
              </a>
            </div>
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
