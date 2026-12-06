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
  type FactorySession,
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

  const totalItems = useMemo(
    () => stockItems.reduce((sum, item) => sum + item.quantity, 0),
    [stockItems]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return stockItems;
    return stockItems.filter((item) => item.name.toLowerCase().includes(q));
  }, [stockItems, search]);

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
      await addStockCategory(uid, newName, qty);
      setShowAddModal(false);
      setNewName('');
      setNewQty('0');
      onSuccess('Stock category created.');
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
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedItemId(null)}
              aria-label="Back to stock inventory"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] flex items-center justify-center text-[#1A1613] cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#1A1613] truncate">
                {selectedItem.name}
              </h1>
              <p className="text-xs text-[#6B6259] flex items-center gap-1.5 mt-0.5">
                <span className={inStock ? 'text-[#1F6E4A] font-semibold' : 'text-[#B42318] font-semibold'}>
                  {inStock ? 'In Stock' : 'Out of Stock'}
                </span>
                <span>·</span>
                <span>{canEdit ? 'Stock Movements & History' : `Read-Only (${session.role})`}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenRename}
              aria-label={`Rename ${selectedItem.name}`}
              className="min-h-[42px] min-w-[42px] rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FAF8F5] text-[#6B6259] hover:text-[#1A1613] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleDeleteItem(selectedItem)}
              aria-label={`Delete ${selectedItem.name}`}
              className="min-h-[42px] min-w-[42px] rounded-xl border border-[#E6DFD5] bg-white hover:bg-[#FDF0EE] text-[#8E8377] hover:text-[#B42318] flex items-center justify-center cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Current Quantity & Add / Dispatch Actions */}
        <div className="bg-white border border-[#E6DFD5] rounded-2xl p-5 sm:p-6 shadow-xs mb-6">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#EFEAE2]">
            <div>
              <p className="text-xs font-semibold text-[#6B6259]">Current Available Stock</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-4xl font-bold text-[#1A1613] font-mono tabular-nums leading-none">
                  {selectedItem.quantity}
                </span>
                <span className="text-sm font-semibold text-[#6B6259]">units</span>
              </div>
            </div>

            <div className="flex items-center gap-5 text-xs">
              <div>
                <p className="text-[#6B6259]">Total Added</p>
                <p className="font-mono font-bold text-[#1F6E4A] text-sm tabular-nums mt-0.5">
                  +{totalAdded}
                </p>
              </div>
              <div className="h-7 w-px bg-[#E6DFD5]" />
              <div>
                <p className="text-[#6B6259]">Total Dispatched</p>
                <p className="font-mono font-bold text-[#B42318] text-sm tabular-nums mt-0.5">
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
              className="min-h-[48px] px-4 rounded-xl bg-[#1F6E4A] hover:bg-[#17573A] active:scale-[0.99] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Add Stock (+)
            </button>
            <button
              type="button"
              onClick={() => handleOpenAdjust('dispatch')}
              className="min-h-[48px] px-4 rounded-xl bg-[#B42318] hover:bg-[#911B12] active:scale-[0.99] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <Minus className="w-4 h-4 stroke-[2.5]" />
              Dispatch Stock (-)
            </button>
          </div>
        </div>

        {/* Stock History Log */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-semibold text-[#1A1613] flex items-center gap-2">
              <History className="w-4 h-4 text-[#B47B44]" />
              History Log
            </h2>
            <span className="text-xs font-mono text-[#6B6259] tabular-nums">
              {selectedItemLogs.length} {selectedItemLogs.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          <div className="bg-white border border-[#E6DFD5] rounded-2xl overflow-hidden shadow-xs">
            {selectedItemLogs.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-[#1A1613]">No stock history yet</p>
                <p className="text-xs text-[#6B6259] mt-1">
                  Use &ldquo;Add Stock (+)&rdquo; or &ldquo;Dispatch Stock (-)&rdquo; above to log stock changes.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EFEAE2]">
                {selectedItemLogs.map((log) => {
                  const isAdd = log.action === 'add';
                  return (
                    <div
                      key={log.id}
                      className="px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            isAdd
                              ? 'bg-[#EAF4EE] text-[#1F6E4A]'
                              : 'bg-[#FDF0EE] text-[#B42318]'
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
                                isAdd ? 'text-[#1F6E4A]' : 'text-[#B42318]'
                              }`}
                            >
                              {isAdd ? '+' : '-'}
                              {log.changeAmount}
                            </span>
                            <span className="text-sm font-bold text-[#1A1613]">
                              {isAdd ? 'Added Stock' : 'Dispatched Stock'}
                            </span>
                            <span className="text-xs font-mono text-[#6B6259] tabular-nums">
                              ({log.previousQty} → {log.newQty} units)
                            </span>
                          </div>
                          {log.note && (
                            <p className="text-xs text-[#3A322C] mt-1 break-words">{log.note}</p>
                          )}
                          <p className="text-[11px] text-[#7D7368] mt-1 font-mono tabular-nums">
                            {formatLogDateTime(log.createdAt)} · {log.actorEmail}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteSingleLog(log)}
                        aria-label="Delete log entry"
                        className="min-h-[38px] min-w-[38px] rounded-lg text-[#9A8F83] hover:text-[#B42318] hover:bg-[#FDF0EE] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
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
            className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setAdjustAction(null)}
          >
            <form
              onSubmit={handleSubmitAdjust}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white border border-[#E6DFD5] rounded-2xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#1A1613]">
                    {adjustAction === 'add' ? 'Add Stock (+)' : 'Dispatch Stock (-)'}
                  </h3>
                  <p className="text-xs text-[#6B6259] mt-0.5">
                    {selectedItem.name} · Current: {selectedItem.quantity} units
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustAction(null)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
                  {adjustAction === 'add' ? 'QUANTITY TO ADD *' : 'QUANTITY TO DISPATCH *'}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustAmount(String(Math.max(1, (parseInt(adjustAmount, 10) || 1) - 1)))
                    }
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-[#DFD7CC] hover:bg-[#F6F3EE] flex items-center justify-center text-[#1A1613] cursor-pointer"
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
                    className="flex-1 h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-center text-base font-bold font-mono tabular-nums focus:outline-none focus:bg-white focus:border-[#B47B44]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustAmount(String((parseInt(adjustAmount, 10) || 0) + 1))
                    }
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-[#DFD7CC] hover:bg-[#F6F3EE] flex items-center justify-center text-[#1A1613] cursor-pointer"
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
                      className="flex-1 min-h-[34px] rounded-lg border border-[#E6DFD5] bg-[#FAF8F5] hover:bg-[#F5ECE2] text-xs font-mono font-bold text-[#3A322C] cursor-pointer transition-colors"
                    >
                      {adjustAction === 'add' ? `+${preset}` : `-${preset}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Resulting Stock Preview */}
              <div className="rounded-xl bg-[#F6F3EE] border border-[#E6DFD5] px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#6B6259]">Updated Stock Balance</span>
                <span className="font-mono font-bold text-[#1A1613] tabular-nums">
                  {selectedItem.quantity}{' '}
                  {adjustAction === 'add' ? '+' : '-'} {parsedAdjust} ={' '}
                  <span
                    className={
                      adjustAction === 'add' ? 'text-[#1F6E4A]' : 'text-[#B42318]'
                    }
                  >
                    {previewNextQty} units
                  </span>
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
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
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm focus:outline-none focus:bg-white focus:border-[#B47B44]"
                />
              </div>

              {adjustError && (
                <div className="rounded-xl bg-[#FDF0EE] border border-[#F3CBC6] px-3.5 py-2.5 text-xs font-medium text-[#B42318]">
                  {adjustError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustAction(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#E6DFD5] text-sm font-semibold text-[#4A423B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || (adjustAction === 'dispatch' && selectedItem.quantity <= 0)}
                  className={`min-h-[44px] px-5 rounded-xl text-white text-sm font-bold cursor-pointer disabled:opacity-50 ${
                    adjustAction === 'add'
                      ? 'bg-[#1F6E4A] hover:bg-[#17573A]'
                      : 'bg-[#B42318] hover:bg-[#911B12]'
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
            className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowRenameModal(false)}
          >
            <form
              onSubmit={handleSaveRename}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white border border-[#E6DFD5] rounded-2xl p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-[#1A1613]">
                  Rename Category
                </h3>
                <button
                  type="button"
                  onClick={() => setShowRenameModal(false)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
                  CATEGORY NAME *
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm focus:outline-none focus:bg-white focus:border-[#B47B44]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRenameModal(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#E6DFD5] text-sm font-semibold text-[#4A423B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-3 mb-5">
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
              Stock Inventory
            </h1>
            <p className="text-xs text-[#6B6259] flex items-center gap-1.5 mt-0.5">
              {!canEdit ? (
                <>
                  <Eye className="w-3.5 h-3.5 text-[#B47B44]" />
                  <span>Read-Only View ({session.role})</span>
                </>
              ) : (
                <span>Tap any category to add stock, dispatch, or view history</span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Top Charcoal-Espresso Architectural Summary Bar */}
      <div className="bg-[#1A1613] text-[#F6F3EE] border border-[#2D2620] rounded-2xl p-5 sm:p-6 shadow-sm mb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6 sm:gap-10">
            <div>
              <p className="text-xs font-semibold text-[#D4A373]">Categories</p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-0.5 text-white">
                {stockItems.length}
              </p>
            </div>
            <div className="h-10 w-px bg-[#3C332C]" />
            <div>
              <p className="text-xs font-semibold text-[#D4A373]">Total Items</p>
              <p className="text-3xl font-bold font-mono tabular-nums mt-0.5 text-white">
                {totalItems}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="min-h-[44px] px-4 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white font-bold text-sm flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative mb-4">
        <Search className="w-4 h-4 text-[#8E8377] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search item by name..."
          className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E6DFD5] bg-white text-sm text-[#1A1613] placeholder:text-[#9A8F83] focus:outline-none focus:border-[#B47B44] focus:ring-2 focus:ring-[#B47B44]/15"
        />
      </div>

      {/* Stock List */}
      <div className="bg-white border border-[#E6DFD5] rounded-2xl overflow-hidden shadow-xs">
        {filteredItems.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[#1A1613]">
              {stockItems.length === 0 ? 'No stock categories yet' : 'No matching items found'}
            </p>
            <p className="text-xs text-[#6B6259] mt-1">
              {stockItems.length === 0
                ? 'Tap "+ Add" to create your first furniture stock category.'
                : 'Try a different search keyword.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#EFEAE2]">
            {filteredItems.map((item) => {
              const inStock = item.quantity > 0;
              const logCount = stockLogs.filter((l) => l.stockItemId === item.id).length;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-[#FAF8F5] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedItemId(item.id)}
                    className="flex-1 flex items-center justify-between gap-3 text-left min-w-0 cursor-pointer py-1"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1A1613] truncate">{item.name}</p>
                      <p className="text-xs mt-0.5 flex items-center gap-1.5">
                        <span
                          className={`font-semibold ${
                            inStock ? 'text-[#1F6E4A]' : 'text-[#B42318]'
                          }`}
                        >
                          {inStock ? 'In Stock' : 'Out of Stock'}
                        </span>
                        <span className="text-[#D4CBC0]">·</span>
                        <span className="text-[#7D7368] font-mono tabular-nums">
                          {logCount} log{logCount === 1 ? '' : 's'}
                        </span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-lg font-bold text-[#1A1613] font-mono tabular-nums leading-none">
                        {item.quantity}
                      </p>
                      <p className="text-[11px] text-[#7D7368] mt-0.5">units</p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0 pl-2 border-l border-[#EFEAE2]">
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      aria-label={`Delete ${item.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-lg text-[#9A8F83] hover:text-[#B42318] hover:bg-[#FDF0EE] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedItemId(item.id)}
                      aria-label={`Open ${item.name}`}
                      className="min-h-[40px] min-w-[40px] rounded-lg text-[#9A8F83] hover:text-[#B47B44] flex items-center justify-center cursor-pointer"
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

      {/* MODAL: Add Stock Category */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-[#1A1613]/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <form
            onSubmit={handleCreateCategory}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E6DFD5] rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#1A1613]">
                Add Stock Category
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8E8377] hover:bg-[#F6F3EE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
                CATEGORY NAME *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Chair, Teak Sofa Frame, Dining Table"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm focus:outline-none focus:bg-white focus:border-[#B47B44]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#4A423B] mb-1.5">
                INITIAL STOCK QUANTITY
              </label>
              <input
                type="number"
                min={0}
                max={1000000}
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DFD7CC] bg-[#FAF8F5] text-sm font-mono tabular-nums focus:outline-none focus:bg-white focus:border-[#B47B44]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[#E6DFD5] text-sm font-semibold text-[#4A423B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-xl bg-[#B47B44] hover:bg-[#966332] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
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
