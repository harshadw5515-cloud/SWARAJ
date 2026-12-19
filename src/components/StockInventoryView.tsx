import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  Trash2,
  ChevronRight,
  Minus,
  X,
  Eye,
  History,
  ArrowUpRight,
  ArrowDownLeft,
  Edit3,
  Calendar,
} from 'lucide-react';
import {
  addStockCategory,
  adjustStockWithLog,
  deleteStockItemWithLogs,
  deleteStockLog,
  updateStockItem,
} from '../firebase';
import {
  canManageStock,
  getStockBucket,
  getStockBucketLabel,
  type FactorySession,
  type StockBucket,
  type StockItem,
  type StockLog,
  type StockLogAction,
} from '../types';
import type { ConfirmDialogState } from './Overlays';

interface StockInventoryViewProps {
  uid: string;
  session: FactorySession;
  stockItems: StockItem[];
  stockLogs: StockLog[];
  onBack: () => void;
  onDenied: (reason: string) => void;
  onSuccess: (msg: string) => void;
  onConfirm: (dialog: ConfirmDialogState) => void;
}

function formatLogDateTime(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function getLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatSlashDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const y = d.getFullYear();
  return `${day}/${m}/${y}`;
}

export function StockInventoryView({
  uid,
  session,
  stockItems,
  stockLogs,
  onBack,
  onDenied,
  onSuccess,
  onConfirm,
}: StockInventoryViewProps) {
  const [activeBucket, setActiveBucket] = useState<StockBucket>('row');
  const [search, setSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Add Stock Category Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newQty, setNewQty] = useState('0');

  // Add Stock (+) / Dispatch Stock (-) Modal
  const [adjustAction, setAdjustAction] = useState<StockLogAction | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('1');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustError, setAdjustError] = useState('');

  // Rename Category Modal
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [renameText, setRenameText] = useState('');

  const [saving, setSaving] = useState(false);

  const canEdit = canManageStock(session.role);

  const selectedItem = useMemo(
    () => stockItems.find((item) => item.id === selectedItemId) || null,
    [stockItems, selectedItemId]
  );

  useEffect(() => {
    setAdjustAction(null);
    setAdjustError('');
    setShowRenameModal(false);
  }, [selectedItemId]);

  useEffect(() => {
    if (selectedItemId && !stockItems.some((item) => item.id === selectedItemId)) {
      setSelectedItemId(null);
    }
  }, [stockItems, selectedItemId]);

  const selectedItemLogs = useMemo(
    () => stockLogs.filter((log) => log.stockItemId === selectedItemId),
    [stockLogs, selectedItemId]
  );

  const itemBucketById = useMemo(() => {
    const map = new Map<string, StockBucket>();
    stockItems.forEach((item) => map.set(item.id, getStockBucket(item)));
    return map;
  }, [stockItems]);

  const rowStockItems = useMemo(
    () => stockItems.filter((item) => getStockBucket(item) === 'row'),
    [stockItems]
  );

  const polishStockItems = useMemo(
    () => stockItems.filter((item) => getStockBucket(item) === 'polish'),
    [stockItems]
  );

  const bucketItems = activeBucket === 'polish' ? polishStockItems : rowStockItems;
  const activeBucketLabel = getStockBucketLabel(activeBucket);

  const rowTotalUnits = useMemo(
    () => rowStockItems.reduce((sum, item) => sum + item.quantity, 0),
    [rowStockItems]
  );

  const polishTotalUnits = useMemo(
    () => polishStockItems.reduce((sum, item) => sum + item.quantity, 0),
    [polishStockItems]
  );

  const totalItems = activeBucket === 'polish' ? polishTotalUnits : rowTotalUnits;

  const [todayDateKey, setTodayDateKey] = useState<string>(() => getLocalDateKey(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextKey = getLocalDateKey(new Date());
      setTodayDateKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  const previousDayMovement = useMemo(() => {
    const [year, month, day] = todayDateKey.split('-').map(Number);
    const prevDate = new Date(year, (month || 1) - 1, (day || 1) - 1);
    const prevDateKey = getLocalDateKey(prevDate);
    let addedUnits = 0;
    let removedUnits = 0;

    for (const log of stockLogs) {
      if (!(log.createdAt instanceof Date) || Number.isNaN(log.createdAt.getTime())) continue;
      if (getLocalDateKey(log.createdAt) !== prevDateKey) continue;
      const logBucket: StockBucket =
        log.stockBucket ?? itemBucketById.get(log.stockItemId) ?? 'row';
      if (logBucket !== activeBucket) continue;
      const amount = Number.isFinite(log.changeAmount) ? Math.max(0, log.changeAmount) : 0;
      if (log.action === 'add') {
        addedUnits += amount;
      } else {
        removedUnits += amount;
      }
    }

    return {
      displayDate: formatSlashDate(prevDate),
      addedUnits,
      removedUnits,
    };
  }, [stockLogs, todayDateKey, activeBucket, itemBucketById]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bucketItems;
    return bucketItems.filter((item) => item.name.toLowerCase().includes(q));
  }, [bucketItems, search]);

  const handleOpenAdd = () => {
    if (!canEdit) {
      onDenied('Marketing accounts have Read-Only access to Stock Inventory.');
      return;
    }
    setNewName('');
    setNewQty('0');
    setShowAddModal(true);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onDenied('Marketing accounts cannot add stock categories.');
      return;
    }
    if (!newName.trim()) return;
    const qty = Math.max(0, parseInt(newQty, 10) || 0);
    setSaving(true);
    try {
      await addStockCategory(uid, newName, qty, activeBucket);
      setShowAddModal(false);
      setNewName('');
      setNewQty('0');
      onSuccess(`${activeBucketLabel} category created.`);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenAdjust = (action: StockLogAction) => {
    if (!canEdit) {
      onDenied(
        `Read-Only Mode: ${session.role} accounts cannot ${
          action === 'add' ? 'add' : 'dispatch'
        } stock.`
      );
      return;
    }
    if (!selectedItem) return;
    setAdjustError('');
    if (action === 'dispatch' && selectedItem.quantity <= 0) {
      setAdjustError('Stock is currently 0 units. Add stock before dispatching.');
    }
    setAdjustAction(action);
    setAdjustAmount('1');
    setAdjustNote('');
  };

  const handleSubmitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedItem || !adjustAction) return;

    const parsed = parseInt(adjustAmount, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      setAdjustError('Please enter a valid quantity of at least 1.');
      return;
    }

    if (adjustAction === 'dispatch' && parsed > selectedItem.quantity) {
      setAdjustError(
        `Cannot dispatch ${parsed} units. Only ${selectedItem.quantity} units available in stock.`
      );
      return;
    }

    const targetItem = selectedItem;
    const actionToRun = adjustAction;
    const noteToSave = adjustNote;

    // Close adjust modal immediately before background Firestore sync
    setAdjustAction(null);
    setAdjustAmount('1');
    setAdjustNote('');
    setAdjustError('');

    setSaving(true);
    try {
      const nextQty = await adjustStockWithLog(
        uid,
        targetItem,
        actionToRun,
        parsed,
        noteToSave,
        session.email
      );
      onSuccess(
        actionToRun === 'add'
          ? `Added ${parsed} units to ${targetItem.name} (Now ${nextQty} units).`
          : `Dispatched ${parsed} units from ${targetItem.name} (Now ${nextQty} units).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRename = () => {
    if (!canEdit) {
      onDenied('Read-Only Mode: Marketing accounts cannot rename stock categories.');
      return;
    }
    if (!selectedItem) return;
    setRenameText(selectedItem.name);
    setShowRenameModal(true);
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedItem || !renameText.trim()) return;
    const itemId = selectedItem.id;
    const itemQty = selectedItem.quantity;
    const nextName = renameText;
    setShowRenameModal(false);
    setSaving(true);
    try {
      await updateStockItem(itemId, nextName, itemQty);
      onSuccess('Category name updated.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = (item: StockItem) => {
    if (!canEdit) {
      onDenied('Read-Only Mode: Marketing accounts cannot delete stock items.');
      return;
    }
    const relatedLogIds = stockLogs
      .filter((l) => l.stockItemId === item.id)
      .map((l) => l.id);
    onConfirm({
      title: `Delete "${item.name}"?`,
      message: `This will permanently delete "${item.name}" and its ${relatedLogIds.length} history log(s).`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        setAdjustAction(null);
        setShowRenameModal(false);
        if (selectedItemId === item.id) {
          setSelectedItemId(null);
        }
        await deleteStockItemWithLogs(item.id, relatedLogIds);
        onSuccess(`${item.name} deleted.`);
      },
    });
  };

  const handleDeleteSingleLog = (log: StockLog) => {
    if (!canEdit) {
      onDenied('Read-Only Mode: Marketing accounts cannot delete history logs.');
      return;
    }
    onConfirm({
      title: 'Delete History Entry?',
      message: `Remove this ${log.action === 'add' ? 'Add Stock' : 'Dispatch Stock'} log (${
        log.action === 'add' ? '+' : '-'
      }${log.changeAmount} units)? Current stock quantity will not change.`,
      confirmLabel: 'Delete Log',
      destructive: true,
      onConfirm: async () => {
        await deleteStockLog(log.id);
        onSuccess('History entry removed.');
      },
    });
  };

  // --- ITEM DETAIL VIEW (When tapping an item like Chair) ---
  if (selectedItem) {
    const inStock = selectedItem.quantity > 0;
    const totalAdded = selectedItemLogs
      .filter((l) => l.action === 'add')
      .reduce((sum, l) => sum + l.changeAmount, 0);
    const totalDispatched = selectedItemLogs
      .filter((l) => l.action === 'dispatch')
      .reduce((sum, l) => sum + l.changeAmount, 0);

    const parsedAdjust = Math.max(0, parseInt(adjustAmount, 10) || 0);
    const previewNextQty =
      adjustAction === 'add'
        ? selectedItem.quantity + parsedAdjust
        : Math.max(0, selectedItem.quantity - parsedAdjust);

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Standardized Detail Header */}
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedItemId(null)}
              aria-label="Back to stock inventory"
              className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#EA580C]/60 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center text-[#0F172A] cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] truncate">
                {selectedItem.name}
              </h1>
              <p className="text-xs text-[#475569] flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 border border-slate-200 text-[#334155]">
                  {getStockBucketLabel(getStockBucket(selectedItem))}
                </span>
                <span>·</span>
                <span className={inStock ? 'text-[#15803D] font-semibold' : 'text-[#B91C1C] font-semibold'}>
                  {inStock ? 'In Stock' : 'Out of Stock'}
                </span>
                <span>·</span>
                <span>{canEdit ? 'Stock Movements & History' : `Read-Only (${session.role})`}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenRename}
              aria-label={`Rename ${selectedItem.name}`}
              className="min-h-[42px] min-w-[42px] rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#EA580C]/60 text-[#475569] hover:text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDeleteItem(selectedItem)}
              aria-label={`Delete ${selectedItem.name}`}
              className="min-h-[42px] min-w-[42px] rounded-lg border border-slate-200/85 bg-white/80 backdrop-blur-md hover:bg-[#FEF2F2]/95 hover:border-[#FECACA] text-[#475569] hover:text-[#B91C1C] shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Current Quantity & Add / Dispatch Actions */}
        <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] mb-6">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-200/80">
            <div>
              <p className="text-xs font-semibold text-[#64748B] uppercase tracking-wide">
                Current Available Stock
              </p>
              <div className="flex items-baseline gap-2 mt-1.5">
                <span className="text-4xl font-bold text-[#15803D] font-mono tabular-nums leading-none">
                  {selectedItem.quantity}
                </span>
                <span className="text-sm font-semibold text-[#64748B]">units</span>
              </div>
            </div>

            <div className="flex items-center gap-5 text-xs bg-slate-50/85 border border-slate-200/85 rounded-lg px-4 py-2.5">
              <div>
                <p className="text-[#64748B] font-medium">Total Added</p>
                <p className="font-mono font-bold text-[#15803D] text-sm tabular-nums mt-0.5">
                  +{totalAdded}
                </p>
              </div>
              <div className="h-7 w-px bg-slate-200" />
              <div>
                <p className="text-[#64748B] font-medium">Total Dispatched</p>
                <p className="font-mono font-bold text-[#B91C1C] text-sm tabular-nums mt-0.5">
                  -{totalDispatched}
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons: Add Stock (+) and Dispatch Stock (-) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
            <button
              type="button"
              onClick={() => handleOpenAdjust('add')}
              className="min-h-[48px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] active:scale-[0.99] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Add Stock (+)
            </button>
            <button
              type="button"
              onClick={() => handleOpenAdjust('dispatch')}
              className="min-h-[48px] px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] active:scale-[0.99] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Minus className="w-4 h-4 stroke-[2.5]" />
              Dispatch Stock (-)
            </button>
          </div>
        </div>

        {/* Stock History Log */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#0F172A] flex items-center gap-2">
              <History className="w-4 h-4 text-[#EA580C]" />
              History Log
            </h2>
            <span className="text-xs font-mono font-semibold text-[#475569] tabular-nums">
              {selectedItemLogs.length} {selectedItemLogs.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {selectedItemLogs.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">No stock history yet</p>
                <p className="text-xs text-[#64748B] mt-1">
                  Use &ldquo;Add Stock (+)&rdquo; or &ldquo;Dispatch Stock (-)&rdquo; above to log stock changes.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {selectedItemLogs.map((log) => {
                  const isAdd = log.action === 'add';
                  return (
                    <div
                      key={log.id}
                      className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                            isAdd
                              ? 'bg-[#F0FDF4]/90 border-[#BBF7D0] text-[#15803D]'
                              : 'bg-[#FEF2F2]/90 border-[#FECACA] text-[#B91C1C]'
                          }`}
                        >
                          {isAdd ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-extrabold font-mono tabular-nums ${
                                isAdd ? 'text-[#15803D]' : 'text-[#B91C1C]'
                              }`}
                            >
                              {isAdd ? '+' : '-'}
                              {log.changeAmount}
                            </span>
                            <span className="text-sm font-bold text-[#0F172A]">
                              {isAdd ? 'Added Stock' : 'Dispatched Stock'}
                            </span>
                            <span className="text-xs font-mono text-[#64748B] tabular-nums">
                              ({log.previousQty} → {log.newQty} units)
                            </span>
                          </div>
                          {log.note && (
                            <p className="text-xs text-[#334155] mt-1 break-words">{log.note}</p>
                          )}
                          <p className="text-[11px] text-[#64748B] mt-1 font-mono tabular-nums">
                            {formatLogDateTime(log.createdAt)} · {log.actorEmail}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteSingleLog(log)}
                        aria-label="Delete log entry"
                        className="min-h-[38px] min-w-[38px] rounded-lg text-[#94A3B8] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* MODAL: Add Stock (+) or Dispatch Stock (-) */}
        {adjustAction && (
          <div
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setAdjustAction(null)}
          >
            <form
              onSubmit={handleSubmitAdjust}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/75 rounded-xl overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 bg-slate-50/85 border-b border-slate-200/80 flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-bold text-[#0F172A]">
                    {adjustAction === 'add' ? 'Add Stock (+)' : 'Dispatch Stock (-)'}
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5 font-mono tabular-nums">
                    {selectedItem.name} · Current: {selectedItem.quantity} units
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustAction(null)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/75 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    {adjustAction === 'add' ? 'QUANTITY TO ADD *' : 'QUANTITY TO DISPATCH *'}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAdjustAmount(String(Math.max(1, (parseInt(adjustAmount, 10) || 1) - 1)))
                      }
                      className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200/90 bg-slate-50/80 hover:bg-slate-100 flex items-center justify-center text-[#0F172A] cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={adjustAction === 'dispatch' ? Math.max(1, selectedItem.quantity) : 1000000}
                      required
                      value={adjustAmount}
                      onChange={(e) => {
                        setAdjustAmount(e.target.value);
                        setAdjustError('');
                      }}
                      className="flex-1 h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-center text-base font-bold font-mono tabular-nums text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAdjustAmount(String((parseInt(adjustAmount, 10) || 0) + 1))
                      }
                      className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200/90 bg-slate-50/80 hover:bg-slate-100 flex items-center justify-center text-[#0F172A] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quick Quantity Buttons */}
                  <div className="flex items-center gap-2 mt-2.5">
                    {[1, 5, 10, 25].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setAdjustAmount(String(preset));
                          setAdjustError('');
                        }}
                        className="flex-1 min-h-[34px] rounded-lg border border-slate-200/90 bg-slate-50/80 hover:bg-slate-100 text-xs font-mono font-bold text-[#0F172A] cursor-pointer transition-colors"
                      >
                        {adjustAction === 'add' ? `+${preset}` : `-${preset}`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Resulting Stock Preview */}
                <div className="rounded-lg bg-slate-50/85 border border-slate-200/85 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#475569]">Updated Stock Balance</span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                    {selectedItem.quantity}{' '}
                    {adjustAction === 'add' ? '+' : '-'} {parsedAdjust} ={' '}
                    <span
                      className={
                        adjustAction === 'add' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }
                    >
                      {previewNextQty} units
                    </span>
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    NOTE / REFERENCE (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={adjustNote}
                    onChange={(e) => setAdjustNote(e.target.value)}
                    placeholder={
                      adjustAction === 'add'
                        ? 'e.g. Received from Assembly / New Batch'
                        : 'e.g. Dispatched to Order #001 / Showroom'
                    }
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                </div>

                {adjustError && (
                  <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]">
                    {adjustError}
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-slate-50/85 border-t border-slate-200/80 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustAction(null)}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-100 text-sm font-semibold text-[#334155] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || (adjustAction === 'dispatch' && selectedItem.quantity <= 0)}
                  className={`min-h-[44px] px-5 rounded-lg text-white text-sm font-bold cursor-pointer disabled:opacity-50 ${
                    adjustAction === 'add'
                      ? 'bg-[#15803D] hover:bg-[#166534]'
                      : 'bg-[#DC2626] hover:bg-[#B91C1C]'
                  }`}
                >
                  {saving
                    ? 'Saving...'
                    : adjustAction === 'add'
                    ? 'Confirm Add Stock'
                    : 'Confirm Dispatch'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL: Rename Stock Category */}
        {showRenameModal && (
          <div
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowRenameModal(false)}
          >
            <form
              onSubmit={handleSaveRename}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/75 rounded-xl overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 bg-slate-50/85 border-b border-slate-200/80 flex items-center justify-between">
                <h3 className="text-lg font-bold text-[#0F172A]">
                  Rename Category
                </h3>
                <button
                  type="button"
                  onClick={() => setShowRenameModal(false)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/75 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6">
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  CATEGORY NAME *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                />
              </div>

              <div className="px-6 py-4 bg-slate-50/85 border-t border-slate-200/80 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRenameModal(false)}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-100 text-sm font-semibold text-[#334155] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Name'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // --- MAIN STOCK INVENTORY LIST ---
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
              Stock Inventory
            </h1>
            <p className="text-xs text-[#475569] flex items-center gap-1.5 mt-0.5 truncate">
              {!canEdit ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                  <span>Read-Only View ({session.role})</span>
                </>
              ) : (
                <span>Tap any category to add stock, dispatch, or view history</span>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="min-h-[44px] px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-sm flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </div>

      {/* Deep Slate Summary Strip */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#131C26]/95 via-[#182534]/95 to-[#1E2D3D]/95 backdrop-blur-md text-[#F8FAFC] border border-[#2A3B4D] ring-1 ring-inset ring-white/10 rounded-xl p-5 sm:p-6 shadow-[0_16px_36px_-16px_rgba(15,23,42,0.55)] mb-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-12 w-56 h-56 rounded-full bg-[#E08A3C]/18 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 sm:gap-10">
            <div>
              <p className="text-xs font-semibold text-[#E08A3C] uppercase tracking-wide">
                {activeBucketLabel} Total
              </p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-0.5 text-[#F8FAFC]">
                {totalItems}
              </p>
            </div>
            <div className="hidden sm:block h-10 w-px bg-white/15" />
            <div className="hidden sm:block">
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wide">In Stock</p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-0.5 text-[#6EE7B7]">
                {bucketItems.filter((i) => i.quantity > 0).length}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E08A3C]/15 border border-[#E08A3C]/40 text-[11px] font-semibold text-[#F4B476]">
            {activeBucketLabel} Balance
          </span>
        </div>
      </div>

      {/* Row Stock | Polish Stock Tabs */}
      <div
        role="tablist"
        aria-label="Stock Inventory Buckets"
        className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/75 border border-slate-300/70 rounded-xl mb-5 max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeBucket === 'row'}
          onClick={() => setActiveBucket('row')}
          className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeBucket === 'row'
              ? 'bg-[#131C26] text-white shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <span>Row Stock</span>
          <span
            className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
              activeBucket === 'row' ? 'bg-white/15 text-[#F4B476]' : 'bg-white/80 text-[#334155]'
            }`}
          >
            {rowTotalUnits}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeBucket === 'polish'}
          onClick={() => setActiveBucket('polish')}
          className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
            activeBucket === 'polish'
              ? 'bg-[#131C26] text-white shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          <span>Polish Stock</span>
          <span
            className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
              activeBucket === 'polish' ? 'bg-white/15 text-[#6EE7B7]' : 'bg-white/80 text-[#334155]'
            }`}
          >
            {polishTotalUnits}
          </span>
        </button>
      </div>

      {/* Main Stock Section (Left) + Compact Previous-Day Summary Box (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_272px] gap-4 sm:gap-5 items-start">
        <div className="min-w-0">
          {/* Search Bar */}
          <div className="relative mb-4">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${activeBucketLabel.toLowerCase()} by name...`}
              className="w-full h-11 pl-10 pr-4 rounded-lg border border-slate-200/90 bg-white/85 backdrop-blur-md text-sm text-[#0F172A] placeholder:text-[#94A3B8] shadow-[0_1px_2px_rgba(15,23,42,0.04)] focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
            />
          </div>

          {/* Stock List */}
          <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            {filteredItems.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">
                  {bucketItems.length === 0
                    ? `No ${activeBucketLabel.toLowerCase()} categories yet`
                    : 'No matching items found'}
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  {bucketItems.length === 0
                    ? `Tap "+ Add" to create your first ${activeBucketLabel} category.`
                    : 'Try a different search keyword.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80">
                {filteredItems.map((item) => {
                  const inStock = item.quantity > 0;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedItemId(item.id)}
                        className="flex-1 flex items-center justify-between gap-3 text-left min-w-0 cursor-pointer py-1"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0F172A] truncate">{item.name}</p>
                          <p className="text-xs mt-0.5 flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                                inStock
                                  ? 'bg-[#F0FDF4] text-[#15803D]'
                                  : 'bg-[#FEF2F2] text-[#B91C1C]'
                              }`}
                            >
                              {inStock ? 'In Stock' : 'Out of Stock'}
                            </span>
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`text-lg font-bold font-mono tabular-nums leading-none ${
                              inStock ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {item.quantity}
                          </p>
                          <p className="text-[11px] text-[#64748B] mt-0.5">units</p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0 pl-2 border-l border-slate-200/80">
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
                          aria-label={`Delete ${item.name}`}
                          className="min-h-[40px] min-w-[40px] rounded-lg text-[#94A3B8] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedItemId(item.id)}
                          aria-label={`Open ${item.name}`}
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

        {/* Compact Previous-Day Stock Movement Box */}
        <aside className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)] lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Previous Day
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-mono font-bold text-[#0F172A] tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
              {previousDayMovement.displayDate}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5 mt-3">
            <div className="rounded-lg bg-[#F0FDF4]/90 border border-[#BBF7D0] px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ArrowDownLeft className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                <span className="text-xs font-semibold text-[#166534]">Added</span>
              </div>
              <span className="text-lg font-bold font-mono tabular-nums text-[#15803D]">
                +{previousDayMovement.addedUnits}
              </span>
            </div>

            <div className="rounded-lg bg-[#FEF2F2]/90 border border-[#FECACA] px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ArrowUpRight className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
                <span className="text-xs font-semibold text-[#991B1B]">Removed</span>
              </div>
              <span className="text-lg font-bold font-mono tabular-nums text-[#B91C1C]">
                -{previousDayMovement.removedUnits}
              </span>
            </div>
          </div>
        </aside>
      </div>

      {/* MODAL: Add Stock Category */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={handleCreateCategory}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/75 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-6 py-4 bg-slate-50/85 border-b border-slate-200/80 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">
                  Add {activeBucketLabel} Category
                </h3>
                <p className="text-xs font-semibold text-[#64748B] mt-0.5">
                  Bucket: {activeBucketLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  CATEGORY NAME *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Chair, Teak Sofa Frame, Dining Table"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#334155] mb-1.5">
                  INITIAL STOCK QUANTITY
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm font-mono tabular-nums text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50/85 border-t border-slate-200/80 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-100 text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Creating...' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
