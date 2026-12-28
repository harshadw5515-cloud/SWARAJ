import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  Trash2,
  ChevronRight,
  ChevronDown,
  Minus,
  X,
  Eye,
  History,
  ArrowUpRight,
  ArrowDownLeft,
  Edit3,
  Calendar,
  Ruler,
  FolderOpen,
  FolderPlus,
  Check,
} from 'lucide-react';
import {
  addStockCategory,
  addStockGroupCategory,
  adjustStockWithLog,
  deleteStockGroupCategory,
  deleteStockItemWithLogs,
  deleteStockLog,
  renameStockGroupCategory,
  updateStockItem,
} from '../firebase';
import {
  canManageStock,
  getStockBucket,
  getStockBucketLabel,
  getStockSizeEntries,
  getStockSizeQuantity,
  hasNamedStockSizes,
  MAX_STOCK_SIZE_VARIANTS,
  normalizeProductCode,
  normalizeStockCategoryName,
  normalizeStockSizeLabel,
  STOCK_GENERAL_SIZE,
  type FactorySession,
  type StockBucket,
  type StockCategory,
  type StockItem,
  type StockLog,
  type StockLogAction,
} from '../types';
import type { ConfirmDialogState } from './Overlays';

interface StockInventoryViewProps {
  uid: string;
  session: FactorySession;
  stockCategories: StockCategory[];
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

interface SizeDraftRow {
  id: string;
  label: string;
  qty: string;
  isGeneral?: boolean;
}

function makeSizeRowId(): string {
  return `sz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildSizeCountsFromDrafts(rows: SizeDraftRow[]): Record<string, number> | null {
  const counts: Record<string, number> = {};
  let hasNamed = false;
  for (const row of rows) {
    const label = row.isGeneral ? STOCK_GENERAL_SIZE : normalizeStockSizeLabel(row.label);
    if (!label) continue;
    const qty = Math.max(0, Math.min(1000000, parseInt(row.qty, 10) || 0));
    if (label === STOCK_GENERAL_SIZE && qty <= 0) continue;
    if (label !== STOCK_GENERAL_SIZE) hasNamed = true;
    counts[label] = Math.min(1000000, (counts[label] ?? 0) + qty);
  }
  return hasNamed ? counts : null;
}

export function StockInventoryView({
  uid,
  session,
  stockCategories,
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
  const [expandedCategoryIds, setExpandedCategoryIds] = useState<Set<string>>(() => new Set());

  // Manage Categories Modal
  const [showManageCategories, setShowManageCategories] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [catModalError, setCatModalError] = useState('');
  const [catSaving, setCatSaving] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Quick Inline Category Add inside Create / Edit Item Modals
  const [quickCatTarget, setQuickCatTarget] = useState<'new' | 'edit' | null>(null);
  const [quickCatName, setQuickCatName] = useState('');
  const [quickCatError, setQuickCatError] = useState('');

  // Add Stock Category Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newProductCode, setNewProductCode] = useState('');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newQty, setNewQty] = useState('0');
  const [newSizeRows, setNewSizeRows] = useState<SizeDraftRow[]>([]);

  // Add Stock (+) / Dispatch Stock (-) Modal
  const [adjustAction, setAdjustAction] = useState<StockLogAction | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('1');
  const [adjustSize, setAdjustSize] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustError, setAdjustError] = useState('');

  // Edit Item & Sizes Modal
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [editProductCode, setEditProductCode] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editSizeRows, setEditSizeRows] = useState<SizeDraftRow[]>([]);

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

  const categoryById = useMemo(() => {
    const map = new Map<string, StockCategory>();
    stockCategories.forEach((cat) => map.set(cat.id, cat));
    return map;
  }, [stockCategories]);

  const categoryItemStats = useMemo(() => {
    const map = new Map<string, { rowCount: number; polishCount: number; itemIds: string[] }>();
    stockItems.forEach((item) => {
      if (!item.categoryId) return;
      const entry = map.get(item.categoryId) || { rowCount: 0, polishCount: 0, itemIds: [] };
      if (getStockBucket(item) === 'polish') {
        entry.polishCount += 1;
      } else {
        entry.rowCount += 1;
      }
      entry.itemIds.push(item.id);
      map.set(item.categoryId, entry);
    });
    return map;
  }, [stockItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bucketItems;
    return bucketItems.filter((item) => {
      if (item.name.toLowerCase().includes(q)) return true;
      if (item.productCode && item.productCode.toLowerCase().includes(q)) return true;
      const catName = item.categoryId ? categoryById.get(item.categoryId)?.name : '';
      if (catName && catName.toLowerCase().includes(q)) return true;
      if (!item.sizeCounts) return false;
      return Object.keys(item.sizeCounts).some((sz) => sz.toLowerCase().includes(q));
    });
  }, [bucketItems, search, categoryById]);

  const groupedSections = useMemo(() => {
    const byCat = new Map<string, StockItem[]>();
    const uncategorized: StockItem[] = [];
    for (const item of bucketItems) {
      if (item.categoryId && categoryById.has(item.categoryId)) {
        const list = byCat.get(item.categoryId) || [];
        list.push(item);
        byCat.set(item.categoryId, list);
      } else {
        uncategorized.push(item);
      }
    }

    const sections: Array<{
      id: string;
      name: string;
      isUncategorized: boolean;
      items: StockItem[];
      totalUnits: number;
    }> = stockCategories.map((cat) => {
      const items = byCat.get(cat.id) || [];
      return {
        id: cat.id,
        name: cat.name,
        isUncategorized: false,
        items,
        totalUnits: items.reduce((sum, i) => sum + i.quantity, 0),
      };
    });

    if (uncategorized.length > 0) {
      sections.push({
        id: '__uncategorized__',
        name: 'Uncategorized',
        isUncategorized: true,
        items: uncategorized,
        totalUnits: uncategorized.reduce((sum, i) => sum + i.quantity, 0),
      });
    }

    return sections;
  }, [bucketItems, stockCategories, categoryById]);

  const allGroupsExpanded =
    groupedSections.length > 0 && groupedSections.every((s) => expandedCategoryIds.has(s.id));

  const handleToggleCategory = (catId: string) => {
    setExpandedCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) {
        next.delete(catId);
      } else {
        next.add(catId);
      }
      return next;
    });
  };

  const handleToggleExpandAll = () => {
    if (allGroupsExpanded) {
      setExpandedCategoryIds(new Set());
    } else {
      setExpandedCategoryIds(new Set(groupedSections.map((s) => s.id)));
    }
  };

  const handleOpenManageCategories = () => {
    if (!canEdit) {
      onDenied('Read-Only Mode: Marketing accounts cannot manage categories.');
      return;
    }
    setNewCatInput('');
    setCatModalError('');
    setEditingCatId(null);
    setEditingCatName('');
    setShowManageCategories(true);
  };

  const handleCreateGroupCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onDenied('Marketing accounts cannot create categories.');
      return;
    }
    const clean = normalizeStockCategoryName(newCatInput);
    if (!clean) {
      setCatModalError('Enter a category name (e.g. Sofa, Centre Table).');
      return;
    }
    if (stockCategories.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
      setCatModalError(`"${clean}" already exists.`);
      return;
    }
    setCatSaving(true);
    setCatModalError('');
    try {
      await addStockGroupCategory(uid, clean);
      setNewCatInput('');
      onSuccess(`Category "${clean}" created.`);
    } finally {
      setCatSaving(false);
    }
  };

  const handleSaveGroupRename = async (catId: string) => {
    if (!canEdit) return;
    const clean = normalizeStockCategoryName(editingCatName);
    if (!clean) {
      setCatModalError('Category name cannot be empty.');
      return;
    }
    if (
      stockCategories.some(
        (c) => c.id !== catId && c.name.toLowerCase() === clean.toLowerCase()
      )
    ) {
      setCatModalError(`"${clean}" already exists.`);
      return;
    }
    setCatSaving(true);
    setCatModalError('');
    try {
      await renameStockGroupCategory(catId, clean);
      setEditingCatId(null);
      setEditingCatName('');
      onSuccess(`Category renamed to "${clean}".`);
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteGroupCategory = (cat: StockCategory) => {
    if (!canEdit) {
      onDenied('Marketing accounts cannot delete categories.');
      return;
    }
    const stats = categoryItemStats.get(cat.id);
    const assignedIds = stats?.itemIds || [];
    onConfirm({
      title: `Delete category "${cat.name}"?`,
      message:
        assignedIds.length > 0
          ? `${assignedIds.length} stock item${assignedIds.length === 1 ? '' : 's'} will stay safe and move to Uncategorized.`
          : `Remove the empty "${cat.name}" category?`,
      confirmLabel: 'Delete Category',
      destructive: true,
      onConfirm: async () => {
        await deleteStockGroupCategory(cat.id, assignedIds);
        setExpandedCategoryIds((prev) => {
          const next = new Set(prev);
          next.delete(cat.id);
          return next;
        });
        if (newCategoryId === cat.id) setNewCategoryId('');
        if (editCategoryId === cat.id) setEditCategoryId('');
        onSuccess(`Category "${cat.name}" deleted.`);
      },
    });
  };

  const handleQuickCreateCategory = async (target: 'new' | 'edit') => {
    if (!canEdit) return;
    const clean = normalizeStockCategoryName(quickCatName);
    if (!clean) {
      setQuickCatError('Enter a category name.');
      return;
    }
    const existing = stockCategories.find((c) => c.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      if (target === 'new') setNewCategoryId(existing.id);
      else setEditCategoryId(existing.id);
      setQuickCatTarget(null);
      setQuickCatName('');
      setQuickCatError('');
      return;
    }
    setCatSaving(true);
    setQuickCatError('');
    try {
      const createdId = await addStockGroupCategory(uid, clean);
      if (target === 'new') setNewCategoryId(createdId);
      else setEditCategoryId(createdId);
      setQuickCatTarget(null);
      setQuickCatName('');
      onSuccess(`Category "${clean}" created.`);
    } finally {
      setCatSaving(false);
    }
  };

  const handleOpenAdd = () => {
    if (!canEdit) {
      onDenied('Marketing accounts have Read-Only access to Stock Inventory.');
      return;
    }
    setNewName('');
    setNewProductCode('');
    setNewCategoryId('');
    setNewQty('0');
    setNewSizeRows([]);
    setQuickCatTarget(null);
    setQuickCatName('');
    setQuickCatError('');
    setShowAddModal(true);
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      onDenied('Marketing accounts cannot add stock items.');
      return;
    }
    if (!newName.trim()) return;
    const sizeCounts = buildSizeCountsFromDrafts(newSizeRows);
    const qty = sizeCounts
      ? Object.values(sizeCounts).reduce((sum, v) => sum + v, 0)
      : Math.max(0, parseInt(newQty, 10) || 0);
    setSaving(true);
    try {
      await addStockCategory(
        uid,
        newName,
        qty,
        activeBucket,
        sizeCounts ?? undefined,
        newProductCode,
        newCategoryId || undefined
      );
      if (newCategoryId) {
        setExpandedCategoryIds((prev) => new Set(prev).add(newCategoryId));
      }
      setShowAddModal(false);
      setNewName('');
      setNewProductCode('');
      setNewCategoryId('');
      setNewQty('0');
      setNewSizeRows([]);
      setQuickCatTarget(null);
      onSuccess(`${activeBucketLabel} item created.`);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenAdjust = (action: StockLogAction, presetSize = '') => {
    if (!canEdit) {
      onDenied(
        `Read-Only Mode: ${session.role} accounts cannot ${
          action === 'add' ? 'add' : 'dispatch'
        } stock.`
      );
      return;
    }
    if (!selectedItem) return;
    const sizeEntries = getStockSizeEntries(selectedItem);
    const defaultSize =
      presetSize ||
      (sizeEntries.length > 0
        ? action === 'dispatch'
          ? sizeEntries.find((e) => e.quantity > 0)?.label || sizeEntries[0].label
          : sizeEntries[0].label
        : '');
    setAdjustError('');
    if (action === 'dispatch' && selectedItem.quantity <= 0) {
      setAdjustError('Stock is currently 0 units. Add stock before dispatching.');
    }
    setAdjustAction(action);
    setAdjustAmount('1');
    setAdjustSize(defaultSize);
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

    const itemHasSizes = hasNamedStockSizes(selectedItem);
    const cleanSize = normalizeStockSizeLabel(adjustSize);
    const effectiveSize = itemHasSizes
      ? cleanSize || STOCK_GENERAL_SIZE
      : cleanSize && cleanSize !== STOCK_GENERAL_SIZE
        ? cleanSize
        : '';

    if (adjustAction === 'dispatch') {
      if (itemHasSizes) {
        const availableInSize = getStockSizeQuantity(selectedItem, effectiveSize);
        if (parsed > availableInSize) {
          setAdjustError(
            `Cannot dispatch ${parsed} units of "${effectiveSize}". Only ${availableInSize} unit${
              availableInSize === 1 ? '' : 's'
            } available in this size.`
          );
          return;
        }
      } else if (parsed > selectedItem.quantity) {
        setAdjustError(
          `Cannot dispatch ${parsed} units. Only ${selectedItem.quantity} units available in stock.`
        );
        return;
      }
    }

    const targetItem = selectedItem;
    const actionToRun = adjustAction;
    const noteToSave = adjustNote;

    // Close adjust modal immediately before background Firestore sync
    setAdjustAction(null);
    setAdjustAmount('1');
    setAdjustSize('');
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
        session.email,
        effectiveSize || undefined
      );
      const sizeSuffix = effectiveSize ? ` [${effectiveSize}]` : '';
      onSuccess(
        actionToRun === 'add'
          ? `Added ${parsed} units to ${targetItem.name}${sizeSuffix} (Now ${nextQty} units).`
          : `Dispatched ${parsed} units from ${targetItem.name}${sizeSuffix} (Now ${nextQty} units).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRename = () => {
    if (!canEdit) {
      onDenied('Read-Only Mode: Marketing accounts cannot edit stock items.');
      return;
    }
    if (!selectedItem) return;
    setRenameText(selectedItem.name);
    setEditProductCode(selectedItem.productCode || '');
    setEditCategoryId(
      selectedItem.categoryId && categoryById.has(selectedItem.categoryId)
        ? selectedItem.categoryId
        : ''
    );
    setQuickCatTarget(null);
    setQuickCatName('');
    setQuickCatError('');
    const existingEntries = getStockSizeEntries(selectedItem);
    setEditSizeRows(
      existingEntries.map((entry) => ({
        id: makeSizeRowId(),
        label: entry.label,
        qty: String(entry.quantity),
        isGeneral: entry.isGeneral,
      }))
    );
    setShowRenameModal(true);
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedItem || !renameText.trim()) return;
    const itemId = selectedItem.id;
    const nextName = renameText;
    const nextProductCode = editProductCode;
    const nextCategoryId = editCategoryId;
    const sizeCounts = buildSizeCountsFromDrafts(editSizeRows);
    const nextQty = sizeCounts
      ? Object.values(sizeCounts).reduce((sum, v) => sum + v, 0)
      : selectedItem.quantity;
    setShowRenameModal(false);
    setQuickCatTarget(null);
    setSaving(true);
    try {
      await updateStockItem(
        itemId,
        nextName,
        nextQty,
        sizeCounts,
        nextProductCode,
        nextCategoryId
      );
      onSuccess(sizeCounts ? 'Item & sizes updated.' : 'Item updated.');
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

    const sizeEntries = getStockSizeEntries(selectedItem);
    const hasSizes = sizeEntries.length > 0;
    const normalizedAdjustSize = normalizeStockSizeLabel(adjustSize);
    const effectiveAdjustSize = hasSizes
      ? normalizedAdjustSize || STOCK_GENERAL_SIZE
      : normalizedAdjustSize && normalizedAdjustSize !== STOCK_GENERAL_SIZE
        ? normalizedAdjustSize
        : '';
    const currentSizeQty = effectiveAdjustSize
      ? getStockSizeQuantity(selectedItem, effectiveAdjustSize)
      : selectedItem.quantity;

    const parsedAdjust = Math.max(0, parseInt(adjustAmount, 10) || 0);
    const previewNextQty =
      adjustAction === 'add'
        ? selectedItem.quantity + parsedAdjust
        : Math.max(0, selectedItem.quantity - parsedAdjust);
    const previewNextSizeQty =
      adjustAction === 'add'
        ? currentSizeQty + parsedAdjust
        : Math.max(0, currentSizeQty - parsedAdjust);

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
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] truncate">
                  {selectedItem.name}
                </h1>
                {selectedItem.productCode && (
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-200/90 text-[#334155] shrink-0">
                    {selectedItem.productCode}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#475569] flex flex-wrap items-center gap-1.5 mt-0.5">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 border border-slate-200 text-[#334155]">
                  {getStockBucketLabel(getStockBucket(selectedItem))}
                </span>
                {selectedItem.categoryId && categoryById.get(selectedItem.categoryId) && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-50 border border-orange-200/80 text-[#C2410C]">
                      <FolderOpen className="w-3 h-3" />
                      {categoryById.get(selectedItem.categoryId)?.name}
                    </span>
                  </>
                )}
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
              aria-label={`Edit ${selectedItem.name}`}
              title="Edit name & sizes"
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

          {/* Optional Compact Size Breakdown (shown only when sizes exist) */}
          {hasSizes && (
            <div className="py-4 border-b border-slate-200/80">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5 text-[#EA580C]" />
                  Size Breakdown
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={handleOpenRename}
                    className="text-xs font-semibold text-[#EA580C] hover:text-[#C2410C] cursor-pointer whitespace-nowrap"
                  >
                    Edit Sizes
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {sizeEntries.map((entry) => {
                  const hasQty = entry.quantity > 0;
                  return (
                    <div
                      key={entry.label}
                      className="rounded-lg border border-slate-200/85 bg-slate-50/80 px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                    >
                      <span
                        className={`text-xs font-bold truncate ${
                          entry.isGeneral ? 'text-[#64748B] italic' : 'text-[#0F172A] font-mono'
                        }`}
                        title={entry.label}
                      >
                        {entry.label}
                      </span>
                      <span
                        className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                          hasQty ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {entry.quantity}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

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
                            {log.size && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded bg-orange-50 border border-orange-200/85 text-[11px] font-bold font-mono text-[#C2410C]">
                                {log.size}
                              </span>
                            )}
                            <span className="text-xs font-mono text-[#64748B] tabular-nums">
                              ({log.previousQty} → {log.newQty} units)
                            </span>
                            {log.size &&
                              log.sizePreviousQty !== undefined &&
                              log.sizeNewQty !== undefined && (
                                <span className="text-[11px] font-mono text-[#475569] tabular-nums">
                                  · size: {log.sizePreviousQty} → {log.sizeNewQty}
                                </span>
                              )}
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
                    {selectedItem.name}
                    {selectedItem.productCode ? ` · ${selectedItem.productCode}` : ''} · Current:{' '}
                    {selectedItem.quantity} units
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
                {/* Optional Size Selector / Input */}
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    SIZE (OPTIONAL)
                  </label>
                  {hasSizes && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {sizeEntries.map((entry) => {
                        const isSelected = effectiveAdjustSize === entry.label;
                        const outOfStockForDispatch =
                          adjustAction === 'dispatch' && entry.quantity <= 0;
                        return (
                          <button
                            key={entry.label}
                            type="button"
                            disabled={outOfStockForDispatch}
                            onClick={() => {
                              setAdjustSize(entry.label);
                              setAdjustError('');
                            }}
                            className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                              isSelected
                                ? 'bg-[#131C26] border-[#131C26] text-white'
                                : 'bg-slate-50 border-slate-200/90 text-[#0F172A] hover:border-[#EA580C]/60'
                            }`}
                          >
                            <span className={entry.isGeneral ? 'italic font-semibold' : 'font-mono'}>
                              {entry.label}
                            </span>
                            <span
                              className={`font-mono text-[11px] tabular-nums ${
                                isSelected ? 'text-[#F4B476]' : 'text-[#64748B]'
                              }`}
                            >
                              ({entry.quantity})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {(adjustAction === 'add' || !hasSizes) && (
                    <input
                      type="text"
                      maxLength={40}
                      value={adjustSize}
                      onChange={(e) => {
                        setAdjustSize(e.target.value);
                        setAdjustError('');
                      }}
                      onBlur={() => {
                        const normalized = normalizeStockSizeLabel(adjustSize);
                        if (normalized !== adjustSize) setAdjustSize(normalized);
                      }}
                      placeholder={
                        hasSizes
                          ? 'Or type a new size (e.g. 54x24)'
                          : 'e.g. 36x24 (leave blank for total only)'
                      }
                      className="w-full h-10 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                    />
                  )}
                </div>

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
                      max={
                        adjustAction === 'dispatch'
                          ? Math.max(1, hasSizes ? currentSizeQty : selectedItem.quantity)
                          : 1000000
                      }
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
                <div className="rounded-lg bg-slate-50/85 border border-slate-200/85 px-3.5 py-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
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
                  {effectiveAdjustSize && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                      <span className="font-mono font-semibold text-[#64748B] truncate">
                        {effectiveAdjustSize}
                      </span>
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums shrink-0">
                        {currentSizeQty} {adjustAction === 'add' ? '+' : '-'} {parsedAdjust} ={' '}
                        <span
                          className={
                            adjustAction === 'add' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }
                        >
                          {previewNextSizeQty}
                        </span>
                      </span>
                    </div>
                  )}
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
                  disabled={
                    saving ||
                    (adjustAction === 'dispatch' &&
                      (selectedItem.quantity <= 0 || (hasSizes && currentSizeQty <= 0)))
                  }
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

        {/* MODAL: Edit Stock Category & Sizes */}
        {showRenameModal && (
          <div
            className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowRenameModal(false)}
          >
            <form
              onSubmit={handleSaveRename}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/75 rounded-xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
            >
              <div className="px-6 py-4 bg-slate-50/85 border-b border-slate-200/80 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-[#0F172A]">Edit Item & Sizes</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Leave sizes empty for a single total stock count.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRenameModal(false)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/75 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-5 overflow-y-auto">
                <div>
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

                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    PRODUCT CODE (OPTIONAL)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={editProductCode}
                    onChange={(e) => setEditProductCode(e.target.value)}
                    onBlur={() => {
                      const normalized = normalizeProductCode(editProductCode);
                      if (normalized !== editProductCode) setEditProductCode(normalized);
                    }}
                    placeholder="e.g. CT-33, SF-01"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-[#334155]">
                      CATEGORY (OPTIONAL)
                    </label>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickCatTarget(quickCatTarget === 'edit' ? null : 'edit');
                          setQuickCatName('');
                          setQuickCatError('');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#EA580C] hover:text-[#C2410C] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        New Category
                      </button>
                    )}
                  </div>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  >
                    <option value="">Uncategorized</option>
                    {stockCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                  {quickCatTarget === 'edit' && (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={60}
                          value={quickCatName}
                          onChange={(e) => {
                            setQuickCatName(e.target.value);
                            setQuickCatError('');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleQuickCreateCategory('edit');
                            }
                          }}
                          placeholder="e.g. Sofa, Centre Table"
                          className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-orange-300 bg-white text-xs text-[#0F172A] focus:outline-none focus:border-[#EA580C]"
                        />
                        <button
                          type="button"
                          disabled={catSaving}
                          onClick={() => void handleQuickCreateCategory('edit')}
                          className="h-9 px-3 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          Add
                        </button>
                      </div>
                      {quickCatError && (
                        <p className="text-[11px] font-medium text-[#B91C1C]">{quickCatError}</p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                      <Ruler className="w-3.5 h-3.5 text-[#EA580C]" />
                      SIZE BREAKDOWN (OPTIONAL)
                    </label>
                    {editSizeRows.length < MAX_STOCK_SIZE_VARIANTS && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditSizeRows((prev) => {
                            // If adding the very first size and item already has stock, preserve it in General / Unspecified
                            if (prev.length === 0 && selectedItem.quantity > 0) {
                              return [
                                { id: makeSizeRowId(), label: '', qty: '0' },
                                {
                                  id: makeSizeRowId(),
                                  label: STOCK_GENERAL_SIZE,
                                  qty: String(selectedItem.quantity),
                                  isGeneral: true,
                                },
                              ];
                            }
                            return [...prev, { id: makeSizeRowId(), label: '', qty: '0' }];
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#EA580C] hover:text-[#C2410C] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Size
                      </button>
                    )}
                  </div>

                  {editSizeRows.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-3.5 py-3 text-xs text-[#64748B]">
                      No size variants set. Current total is{' '}
                      <span className="font-mono font-bold text-[#0F172A]">
                        {selectedItem.quantity}
                      </span>{' '}
                      units. Tap <span className="font-semibold text-[#EA580C]">+ Add Size</span> to
                      track stock by size (e.g. 36x24, 42x24, 48x24).
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {editSizeRows.map((row) => (
                        <div key={row.id} className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={40}
                            disabled={row.isGeneral}
                            value={row.label}
                            onChange={(e) =>
                              setEditSizeRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, label: e.target.value } : r
                                )
                              )
                            }
                            onBlur={() => {
                              if (row.isGeneral) return;
                              const normalized = normalizeStockSizeLabel(row.label);
                              if (normalized !== row.label) {
                                setEditSizeRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, label: normalized } : r
                                  )
                                );
                              }
                            }}
                            placeholder="e.g. 36x24"
                            className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C] disabled:bg-slate-100 disabled:text-[#64748B] disabled:italic"
                          />
                          <input
                            type="number"
                            min={0}
                            max={1000000}
                            aria-label={`Quantity for ${row.label || 'size'}`}
                            value={row.qty}
                            onChange={(e) =>
                              setEditSizeRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, qty: e.target.value } : r
                                )
                              )
                            }
                            className="w-24 h-10 px-3 rounded-lg border border-slate-200/90 bg-slate-50/75 text-right text-sm font-mono font-bold tabular-nums text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEditSizeRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                            aria-label={`Remove ${row.label || 'size row'}`}
                            className="min-h-[40px] min-w-[36px] rounded-lg text-[#94A3B8] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}

                      <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
                        <span className="font-semibold text-[#475569]">Total Stock Across Sizes</span>
                        <span className="font-mono font-bold text-sm text-[#15803D] tabular-nums">
                          {(() => {
                            const built = buildSizeCountsFromDrafts(editSizeRows);
                            return built
                              ? Object.values(built).reduce((sum, v) => sum + v, 0)
                              : selectedItem.quantity;
                          })()}{' '}
                          units
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50/85 border-t border-slate-200/80 flex items-center justify-end gap-2 shrink-0">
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
                  {saving ? 'Saving...' : 'Save Changes'}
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
          {/* Search Bar + Manage Categories */}
          <div className="flex items-center gap-2 mb-4">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${activeBucketLabel.toLowerCase()} by name, code, or size...`}
                className="w-full h-11 pl-10 pr-9 rounded-lg border border-slate-200/90 bg-white/85 backdrop-blur-md text-sm text-[#0F172A] placeholder:text-[#94A3B8] shadow-[0_1px_2px_rgba(15,23,42,0.04)] focus:outline-none focus:bg-white focus:border-[#EA580C] focus:ring-2 focus:ring-[#EA580C]/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="w-7 h-7 rounded-md text-[#94A3B8] hover:text-[#0F172A] hover:bg-slate-100 flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleOpenManageCategories}
              className="min-h-[44px] px-3.5 rounded-lg border border-slate-200/90 bg-white/85 backdrop-blur-md hover:bg-white hover:border-[#EA580C]/60 text-xs sm:text-sm font-bold text-[#334155] hover:text-[#0F172A] flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-4 h-4 text-[#EA580C] shrink-0" />
              <span>Categories</span>
            </button>
          </div>

          {(() => {
            const renderItemRow = (item: StockItem, showCategoryLabel: boolean) => {
              const inStock = item.quantity > 0;
              const rowSizeEntries = getStockSizeEntries(item);
              const catLabel =
                showCategoryLabel && item.categoryId
                  ? categoryById.get(item.categoryId)?.name || ''
                  : '';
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
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <p className="text-sm font-bold text-[#0F172A] truncate">{item.name}</p>
                        {item.productCode && (
                          <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/90 text-[#334155] shrink-0">
                            {item.productCode}
                          </span>
                        )}
                        {catLabel && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200/80 text-[#C2410C] shrink-0">
                            {catLabel}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                            inStock
                              ? 'bg-[#F0FDF4] text-[#15803D]'
                              : 'bg-[#FEF2F2] text-[#B91C1C]'
                          }`}
                        >
                          {inStock ? 'In Stock' : 'Out of Stock'}
                        </span>
                        {rowSizeEntries.length > 0 && (
                          <span className="font-mono text-[11px] text-[#475569] tabular-nums break-words">
                            {rowSizeEntries
                              .map((entry) =>
                                entry.isGeneral
                                  ? `General: ${entry.quantity}`
                                  : `${entry.label}: ${entry.quantity}`
                              )
                              .join(' · ')}
                          </span>
                        )}
                      </div>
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
            };

            const isSearching = search.trim().length > 0;

            // Global search view across ALL categories directly
            if (isSearching) {
              return (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-xs font-semibold text-[#475569]">
                      {filteredItems.length}{' '}
                      {filteredItems.length === 1 ? 'match' : 'matches'} across all categories
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="text-xs font-bold text-[#EA580C] hover:text-[#C2410C] cursor-pointer"
                    >
                      Back to groups
                    </button>
                  </div>
                  <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
                    {filteredItems.length === 0 ? (
                      <div className="p-10 text-center">
                        <p className="text-sm font-semibold text-[#0F172A]">
                          No matching items found
                        </p>
                        <p className="text-xs text-[#64748B] mt-1">
                          Try a different name, product code, size, or category keyword.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200/80">
                        {filteredItems.map((item) => renderItemRow(item, true))}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            // Clean flat list when no manual categories exist yet
            if (stockCategories.length === 0) {
              return (
                <div className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
                  {bucketItems.length === 0 ? (
                    <div className="p-10 text-center">
                      <p className="text-sm font-semibold text-[#0F172A]">
                        No {activeBucketLabel.toLowerCase()} items yet
                      </p>
                      <p className="text-xs text-[#64748B] mt-1">
                        Tap &ldquo;+ Add&rdquo; to create your first {activeBucketLabel} item, or
                        tap &ldquo;Categories&rdquo; to group stock into Sofa, Centre Table, etc.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200/80">
                      {bucketItems.map((item) => renderItemRow(item, false))}
                    </div>
                  )}
                </div>
              );
            }

            // Grouped collapsible category cards view
            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-xs font-semibold text-[#64748B]">
                    {groupedSections.length}{' '}
                    {groupedSections.length === 1 ? 'category' : 'categories'} ·{' '}
                    {bucketItems.length} {bucketItems.length === 1 ? 'item' : 'items'}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleExpandAll}
                    className="text-xs font-bold text-[#EA580C] hover:text-[#C2410C] cursor-pointer whitespace-nowrap"
                  >
                    {allGroupsExpanded ? 'Collapse all' : 'Expand all'}
                  </button>
                </div>

                {groupedSections.map((section) => {
                  const isExpanded = expandedCategoryIds.has(section.id);
                  const hasUnits = section.totalUnits > 0;
                  return (
                    <div
                      key={section.id}
                      className="bg-white/85 backdrop-blur-md border border-slate-200/85 ring-1 ring-inset ring-white/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleCategory(section.id)}
                        aria-expanded={isExpanded}
                        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`text-[#64748B] transition-transform duration-200 shrink-0 ${
                              isExpanded ? 'rotate-90 text-[#EA580C]' : ''
                            }`}
                          >
                            <ChevronRight className="w-4 h-4" />
                          </span>
                          <FolderOpen
                            className={`w-4 h-4 shrink-0 ${
                              section.isUncategorized
                                ? 'text-[#94A3B8]'
                                : isExpanded
                                  ? 'text-[#EA580C]'
                                  : 'text-[#475569]'
                            }`}
                          />
                          <span
                            className={`text-sm sm:text-base font-bold truncate ${
                              section.isUncategorized ? 'text-[#475569] italic' : 'text-[#0F172A]'
                            }`}
                          >
                            {section.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                          <span className="text-xs font-medium text-[#64748B] whitespace-nowrap">
                            {section.items.length}{' '}
                            {section.items.length === 1 ? 'item' : 'items'}
                          </span>
                          <div className="h-5 w-px bg-slate-200" />
                          <span
                            className={`font-mono text-sm sm:text-base font-bold tabular-nums whitespace-nowrap ${
                              hasUnits ? 'text-[#15803D]' : 'text-[#94A3B8]'
                            }`}
                          >
                            {section.totalUnits}{' '}
                            <span className="text-[11px] font-sans font-semibold text-[#64748B]">
                              units
                            </span>
                          </span>
                        </div>
                      </button>

                      <div
                        className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                          isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="border-t border-slate-200/80 divide-y divide-slate-200/80">
                            {section.items.length === 0 ? (
                              <p className="px-5 py-4 text-xs text-[#64748B] text-center">
                                No {activeBucketLabel.toLowerCase()} items in {section.name} yet.
                              </p>
                            ) : (
                              section.items.map((item) => renderItemRow(item, false))
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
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
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/75 rounded-xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col"
          >
            <div className="px-6 py-4 bg-slate-50/85 border-b border-slate-200/80 flex items-center justify-between shrink-0">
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

            <div className="p-6 space-y-4 overflow-y-auto">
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
                  PRODUCT CODE (OPTIONAL)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={newProductCode}
                  onChange={(e) => setNewProductCode(e.target.value)}
                  onBlur={() => {
                    const normalized = normalizeProductCode(newProductCode);
                    if (normalized !== newProductCode) setNewProductCode(normalized);
                  }}
                  placeholder="e.g. CT-33, SF-01"
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-[#334155]">
                    CATEGORY (OPTIONAL)
                  </label>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickCatTarget(quickCatTarget === 'new' ? null : 'new');
                        setQuickCatName('');
                        setQuickCatError('');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#EA580C] hover:text-[#C2410C] cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Category
                    </button>
                  )}
                </div>
                <select
                  value={newCategoryId}
                  onChange={(e) => setNewCategoryId(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                >
                  <option value="">Uncategorized</option>
                  {stockCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                {quickCatTarget === 'new' && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        value={quickCatName}
                        onChange={(e) => {
                          setQuickCatName(e.target.value);
                          setQuickCatError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleQuickCreateCategory('new');
                          }
                        }}
                        placeholder="e.g. Sofa, Centre Table"
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-orange-300 bg-white text-xs text-[#0F172A] focus:outline-none focus:border-[#EA580C]"
                      />
                      <button
                        type="button"
                        disabled={catSaving}
                        onClick={() => void handleQuickCreateCategory('new')}
                        className="h-9 px-3 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60"
                      >
                        Add
                      </button>
                    </div>
                    {quickCatError && (
                      <p className="text-[11px] font-medium text-[#B91C1C]">{quickCatError}</p>
                    )}
                  </div>
                )}
              </div>

              {newSizeRows.length === 0 ? (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-[#334155]">
                      INITIAL STOCK QUANTITY
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setNewSizeRows([{ id: makeSizeRowId(), label: '', qty: newQty || '0' }])
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#EA580C] hover:text-[#C2410C] cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Sizes (Optional)
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm font-mono tabular-nums text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                      <Ruler className="w-3.5 h-3.5 text-[#EA580C]" />
                      SIZES & QUANTITIES
                    </label>
                    {newSizeRows.length < MAX_STOCK_SIZE_VARIANTS && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewSizeRows((prev) => [
                            ...prev,
                            { id: makeSizeRowId(), label: '', qty: '0' },
                          ])
                        }
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#EA580C] hover:text-[#C2410C] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Size
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {newSizeRows.map((row) => (
                      <div key={row.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={40}
                          value={row.label}
                          onChange={(e) =>
                            setNewSizeRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, label: e.target.value } : r
                              )
                            )
                          }
                          onBlur={() => {
                            const normalized = normalizeStockSizeLabel(row.label);
                            if (normalized !== row.label) {
                              setNewSizeRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, label: normalized } : r
                                )
                              );
                            }
                          }}
                          placeholder="e.g. 36x24"
                          className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                        />
                        <input
                          type="number"
                          min={0}
                          max={1000000}
                          value={row.qty}
                          onChange={(e) =>
                            setNewSizeRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, qty: e.target.value } : r
                              )
                            )
                          }
                          className="w-24 h-10 px-3 rounded-lg border border-slate-200/90 bg-slate-50/75 text-right text-sm font-mono font-bold tabular-nums text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setNewSizeRows((prev) => prev.filter((r) => r.id !== row.id))
                          }
                          aria-label={`Remove ${row.label || 'size row'}`}
                          className="min-h-[40px] min-w-[36px] rounded-lg text-[#94A3B8] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
                      <span className="font-semibold text-[#475569]">Initial Total Stock</span>
                      <span className="font-mono font-bold text-sm text-[#15803D] tabular-nums">
                        {(() => {
                          const built = buildSizeCountsFromDrafts(newSizeRows);
                          return built
                            ? Object.values(built).reduce((sum, v) => sum + v, 0)
                            : 0;
                        })()}{' '}
                        units
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50/85 border-t border-slate-200/80 flex items-center justify-end gap-2 shrink-0">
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

      {/* MODAL: Manage Manual Categories (Shared across Row Stock & Polish Stock) */}
      {showManageCategories && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowManageCategories(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/75 rounded-xl overflow-hidden shadow-2xl max-h-[88vh] flex flex-col"
          >
            <div className="px-6 py-4 bg-slate-50/85 border-b border-slate-200/80 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">Manage Categories</h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Organize both Row Stock and Polish Stock items into groups.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManageCategories(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <form onSubmit={handleCreateGroupCategory} className="space-y-1.5">
                <label className="block text-xs font-bold text-[#334155]">
                  + ADD NEW CATEGORY
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={newCatInput}
                    onChange={(e) => {
                      setNewCatInput(e.target.value);
                      setCatModalError('');
                    }}
                    placeholder="e.g. Sofa, Centre Table, Dining, Chair"
                    className="flex-1 min-w-0 h-10 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#EA580C]"
                  />
                  <button
                    type="submit"
                    disabled={catSaving}
                    className="h-10 px-4 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs sm:text-sm font-bold cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    Add
                  </button>
                </div>
                {catModalError && (
                  <p className="text-xs font-medium text-[#B91C1C]">{catModalError}</p>
                )}
              </form>

              <div className="border-t border-slate-200/80 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-2">
                  Existing Categories ({stockCategories.length})
                </p>
                {stockCategories.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-4 py-6 text-center">
                    <p className="text-xs font-semibold text-[#334155]">No categories yet</p>
                    <p className="text-[11px] text-[#64748B] mt-1">
                      Create groups like Sofa, Centre Table, Dining, Chair, or Bench above.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200/85 bg-white overflow-hidden">
                    {stockCategories.map((cat) => {
                      const stats = categoryItemStats.get(cat.id);
                      const rowCount = stats?.rowCount ?? 0;
                      const polishCount = stats?.polishCount ?? 0;
                      const isEditing = editingCatId === cat.id;

                      return (
                        <div
                          key={cat.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          {isEditing ? (
                            <div className="flex-1 flex items-center gap-1.5 min-w-0">
                              <input
                                type="text"
                                maxLength={60}
                                value={editingCatName}
                                onChange={(e) => {
                                  setEditingCatName(e.target.value);
                                  setCatModalError('');
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveGroupRename(cat.id);
                                  } else if (e.key === 'Escape') {
                                    setEditingCatId(null);
                                    setEditingCatName('');
                                  }
                                }}
                                autoFocus
                                className="flex-1 min-w-0 h-9 px-2.5 rounded-md border border-[#EA580C] bg-white text-sm text-[#0F172A] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={catSaving}
                                onClick={() => void handleSaveGroupRename(cat.id)}
                                aria-label="Save category name"
                                className="w-8 h-8 rounded-md bg-[#15803D] hover:bg-[#166534] text-white flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-60"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatId(null);
                                  setEditingCatName('');
                                }}
                                aria-label="Cancel rename"
                                className="w-8 h-8 rounded-md text-[#64748B] hover:bg-slate-100 flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-[#0F172A] truncate">
                                  {cat.name}
                                </p>
                                <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
                                  Row: {rowCount} · Polish: {polishCount}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCatId(cat.id);
                                    setEditingCatName(cat.name);
                                    setCatModalError('');
                                  }}
                                  aria-label={`Rename ${cat.name}`}
                                  className="min-h-[34px] min-w-[34px] rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGroupCategory(cat)}
                                  aria-label={`Delete ${cat.name}`}
                                  className="min-h-[34px] min-w-[34px] rounded-lg text-[#94A3B8] hover:text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-3.5 bg-slate-50/85 border-t border-slate-200/80 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowManageCategories(false)}
                className="min-h-[40px] px-4 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-sm font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
