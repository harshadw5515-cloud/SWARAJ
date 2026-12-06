import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  Check,
  Copy,
  Layers,
  Minus,
  Pencil,
  Plus,
  Printer,
  Ruler,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteMaterialTemplateWithParts,
  saveMaterialTemplateWithParts,
  type MaterialPartDraft,
  type MaterialTemplateDraft,
} from '../firebase';
import {
  canManageMaterials,
  type FactorySession,
  type MaterialPart,
  type MaterialTemplate,
} from '../types';
import type { ConfirmDialogState } from './Overlays';

interface MaterialCalculatorViewProps {
  uid: string;
  session: FactorySession;
  templates: MaterialTemplate[];
  parts: MaterialPart[];
  onBack: () => void;
  onDenied: (reason: string) => void;
  onSuccess: (msg: string) => void;
  onConfirm: (dialog: ConfirmDialogState) => void;
}

const UNIT_PRESETS = ['pcs', 'ft', 'in', 'rft', 'sqft', 'sheets', 'm', 'kg', 'ltr', 'sets'];

const CATEGORY_PRESETS = ['Dining', 'Sofa', 'Bed', 'Wardrobe', 'Chair', 'Table', 'Storage', 'Other'];

const QUICK_QTY_OPTIONS = [1, 2, 3, 5, 10];

interface StarterPreset {
  label: string;
  draft: MaterialTemplateDraft;
}

const STARTER_PRESETS: StarterPreset[] = [
  {
    label: 'Dining Table Example',
    draft: {
      itemName: 'Dining Table (6-Seater)',
      category: 'Dining',
      standardSize: '6 ft x 3 ft x 30 in',
      notes: 'Standard solidwood dining table structure',
      parts: [
        {
          partName: 'Leg Wood',
          materialName: 'Teak Wood',
          sizeSpec: '30 in x 3 in x 3 in',
          qtyPerUnit: 4,
          unit: 'pcs',
        },
        {
          partName: 'Long Side Patti',
          materialName: 'Teak Wood',
          sizeSpec: '66 in x 4 in x 1 in',
          qtyPerUnit: 2,
          unit: 'pcs',
        },
        {
          partName: 'Short Side Patti',
          materialName: 'Teak Wood',
          sizeSpec: '30 in x 4 in x 1 in',
          qtyPerUnit: 2,
          unit: 'pcs',
        },
        {
          partName: 'Table Top Plank',
          materialName: '18mm Commercial Ply + Veneer',
          sizeSpec: '72 in x 36 in',
          qtyPerUnit: 1,
          unit: 'sheets',
        },
      ],
    },
  },
  {
    label: 'Sofa 3-Seater Example',
    draft: {
      itemName: 'Sofa (3-Seater Standard)',
      category: 'Sofa',
      standardSize: '7 ft x 3 ft x 32 in',
      notes: 'Standard 3-seater frame with handle & upholstery material',
      parts: [
        {
          partName: 'Front Frame Patti',
          materialName: 'Sal Wood',
          sizeSpec: '78 in x 4 in x 1.5 in',
          qtyPerUnit: 2,
          unit: 'pcs',
        },
        {
          partName: 'Handle / Armrest',
          materialName: '18mm Ply',
          sizeSpec: '30 in x 24 in',
          qtyPerUnit: 2,
          unit: 'pcs',
        },
        {
          partName: 'Side Panel',
          materialName: '12mm Ply',
          sizeSpec: '30 in x 18 in',
          qtyPerUnit: 2,
          unit: 'pcs',
        },
        {
          partName: 'Seat Cushion Foam',
          materialName: '40D Foam Sheet',
          sizeSpec: '72 in x 26 in x 5 in',
          qtyPerUnit: 1,
          unit: 'pcs',
        },
        {
          partName: 'Outer Upholstery',
          materialName: 'Velvet Fabric',
          sizeSpec: '54 in width roll',
          qtyPerUnit: 7.5,
          unit: 'm',
        },
      ],
    },
  },
];

function createEmptyPartDraft(): MaterialPartDraft {
  return {
    partName: '',
    materialName: '',
    sizeSpec: '',
    qtyPerUnit: 1,
    unit: 'pcs',
  };
}

function createEmptyTemplateDraft(): MaterialTemplateDraft {
  return {
    itemName: '',
    category: 'Dining',
    standardSize: '',
    notes: '',
    parts: [createEmptyPartDraft()],
  };
}

function formatQty(val: number): string {
  const rounded = Math.round(val * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

interface ConsolidatedMaterialRow {
  key: string;
  materialName: string;
  unit: string;
  perUnitTotal: number;
  grandTotal: number;
  breakdown: string[];
}

export function MaterialCalculatorView({
  uid,
  session,
  templates,
  parts,
  onBack,
  onDenied,
  onSuccess,
  onConfirm,
}: MaterialCalculatorViewProps) {
  const isAdmin = canManageMaterials(session.role);

  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [search, setSearch] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [multiplierQty, setMultiplierQty] = useState<number>(2);
  const [batchQuantities, setBatchQuantities] = useState<Record<string, number>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Add / Edit Template Modal State
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [draft, setDraft] = useState<MaterialTemplateDraft>(createEmptyTemplateDraft());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setShowEditorModal(false);
    setEditingTemplateId(null);
  }, [mode]);

  useEffect(() => {
    if (selectedTemplateId && !templates.some((t) => t.id === selectedTemplateId)) {
      setSelectedTemplateId(null);
    }
    if (editingTemplateId && !templates.some((t) => t.id === editingTemplateId)) {
      setShowEditorModal(false);
      setEditingTemplateId(null);
    }
  }, [templates, selectedTemplateId, editingTemplateId]);

  const partsByTemplateId = useMemo(() => {
    const map = new Map<string, MaterialPart[]>();
    parts.forEach((part) => {
      const list = map.get(part.templateId);
      if (list) {
        list.push(part);
      } else {
        map.set(part.templateId, [part]);
      }
    });
    map.forEach((list) => {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.partName.localeCompare(b.partName));
    });
    return map;
  }, [parts]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter((t) => {
      const tplParts = partsByTemplateId.get(t.id) || [];
      return (
        t.itemName.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.standardSize.toLowerCase().includes(q) ||
        tplParts.some(
          (p) =>
            p.partName.toLowerCase().includes(q) ||
            p.materialName.toLowerCase().includes(q) ||
            p.sizeSpec.toLowerCase().includes(q)
        )
      );
    });
  }, [templates, partsByTemplateId, search]);

  const activeTemplate = useMemo(() => {
    if (selectedTemplateId) {
      const match = templates.find((t) => t.id === selectedTemplateId);
      if (match) return match;
    }
    return filteredTemplates[0] || templates[0] || null;
  }, [selectedTemplateId, templates, filteredTemplates]);

  const activeParts = useMemo(
    () => (activeTemplate ? partsByTemplateId.get(activeTemplate.id) || [] : []),
    [activeTemplate, partsByTemplateId]
  );

  // Consolidated totals for Single Item mode (grouped by materialName + unit)
  const singleConsolidated = useMemo<ConsolidatedMaterialRow[]>(() => {
    const map = new Map<string, ConsolidatedMaterialRow>();
    activeParts.forEach((part) => {
      const key = `${part.materialName.trim().toLowerCase()}__${part.unit.trim().toLowerCase()}`;
      const existing = map.get(key);
      const partTotal = part.qtyPerUnit * multiplierQty;
      const specSuffix = part.sizeSpec ? ` (${part.sizeSpec})` : '';
      const pieceDesc = `${part.partName}${specSuffix}: ${formatQty(partTotal)} ${part.unit}`;
      if (existing) {
        existing.perUnitTotal += part.qtyPerUnit;
        existing.grandTotal += partTotal;
        existing.breakdown.push(pieceDesc);
      } else {
        map.set(key, {
          key,
          materialName: part.materialName,
          unit: part.unit,
          perUnitTotal: part.qtyPerUnit,
          grandTotal: partTotal,
          breakdown: [pieceDesc],
        });
      }
    });
    return Array.from(map.values());
  }, [activeParts, multiplierQty]);

  // Multi-Item Batch calculations
  const batchSelectedItems = useMemo(() => {
    return templates
      .map((tpl) => ({
        template: tpl,
        qty: Math.max(0, Math.floor(batchQuantities[tpl.id] || 0)),
        parts: partsByTemplateId.get(tpl.id) || [],
      }))
      .filter((entry) => entry.qty > 0);
  }, [templates, batchQuantities, partsByTemplateId]);

  const batchConsolidated = useMemo<ConsolidatedMaterialRow[]>(() => {
    const map = new Map<string, ConsolidatedMaterialRow>();
    batchSelectedItems.forEach(({ template, qty, parts: tplParts }) => {
      tplParts.forEach((part) => {
        const key = `${part.materialName.trim().toLowerCase()}__${part.unit.trim().toLowerCase()}`;
        const partTotal = part.qtyPerUnit * qty;
        const specSuffix = part.sizeSpec ? ` · ${part.sizeSpec}` : '';
        const pieceDesc = `${template.itemName} × ${qty} — ${part.partName}${specSuffix}: ${formatQty(partTotal)} ${part.unit}`;
        const existing = map.get(key);
        if (existing) {
          existing.perUnitTotal += part.qtyPerUnit;
          existing.grandTotal += partTotal;
          existing.breakdown.push(pieceDesc);
        } else {
          map.set(key, {
            key,
            materialName: part.materialName,
            unit: part.unit,
            perUnitTotal: part.qtyPerUnit,
            grandTotal: partTotal,
            breakdown: [pieceDesc],
          });
        }
      });
    });
    return Array.from(map.values());
  }, [batchSelectedItems]);

  // Defense-in-depth strict Admin block
  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <div className="bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl p-8 text-center shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
          <h1 className="text-xl font-bold text-[#0F172A]">
            Admin Access Required
          </h1>
          <p className="text-sm text-[#475569] mt-2">
            Material Calculator is restricted strictly to Admin accounts.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-[#131C26] hover:bg-[#1E2D3D] text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const openCreateModal = (preset?: MaterialTemplateDraft) => {
    if (!canManageMaterials(session.role)) {
      onDenied('Access Denied: Only Admin accounts can manage Material Calculator templates.');
      return;
    }
    setEditingTemplateId(null);
    setDraft(
      preset
        ? {
            ...preset,
            parts: preset.parts.map((p) => ({ ...p })),
          }
        : createEmptyTemplateDraft()
    );
    setShowEditorModal(true);
  };

  const openEditModal = (tpl: MaterialTemplate) => {
    if (!canManageMaterials(session.role)) {
      onDenied('Access Denied: Only Admin accounts can edit Material Calculator templates.');
      return;
    }
    const tplParts = partsByTemplateId.get(tpl.id) || [];
    setEditingTemplateId(tpl.id);
    setDraft({
      itemName: tpl.itemName,
      category: tpl.category || 'Dining',
      standardSize: tpl.standardSize,
      notes: tpl.notes || '',
      parts:
        tplParts.length > 0
          ? tplParts.map((p) => ({
              id: p.id,
              partName: p.partName,
              materialName: p.materialName,
              sizeSpec: p.sizeSpec,
              qtyPerUnit: p.qtyPerUnit,
              unit: p.unit,
            }))
          : [createEmptyPartDraft()],
    });
    setShowEditorModal(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageMaterials(session.role)) {
      onDenied('Access Denied: Only Admin accounts can save material templates.');
      return;
    }
    const validParts = draft.parts.filter(
      (p) => p.partName.trim().length > 0 && p.materialName.trim().length > 0
    );
    if (!draft.itemName.trim() || !draft.standardSize.trim() || validParts.length === 0) {
      return;
    }

    setSaving(true);
    try {
      const existingPartIds = editingTemplateId
        ? (partsByTemplateId.get(editingTemplateId) || []).map((p) => p.id)
        : [];
      const savedId = await saveMaterialTemplateWithParts(
        uid,
        { ...draft, parts: validParts },
        editingTemplateId || undefined,
        existingPartIds
      );
      setSelectedTemplateId(savedId);
      setShowEditorModal(false);
      onSuccess(
        editingTemplateId
          ? `Updated "${draft.itemName.trim()}" material specs.`
          : `Saved "${draft.itemName.trim()}" with ${validParts.length} part material(s).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplate = (tpl: MaterialTemplate) => {
    if (!canManageMaterials(session.role)) {
      onDenied('Access Denied: Only Admin accounts can delete material templates.');
      return;
    }
    const relatedPartIds = (partsByTemplateId.get(tpl.id) || []).map((p) => p.id);
    onConfirm({
      title: `Delete "${tpl.itemName}"?`,
      message: `This will permanently remove "${tpl.itemName}" (${tpl.standardSize}) and its ${relatedPartIds.length} saved part material(s).`,
      confirmLabel: 'Delete Item',
      destructive: true,
      onConfirm: async () => {
        if (editingTemplateId === tpl.id) {
          setShowEditorModal(false);
          setEditingTemplateId(null);
        }
        if (selectedTemplateId === tpl.id) {
          setSelectedTemplateId(null);
        }
        setBatchQuantities((prev) => {
          const next = { ...prev };
          delete next[tpl.id];
          return next;
        });
        await deleteMaterialTemplateWithParts(tpl.id, relatedPartIds);
        onSuccess(`Deleted "${tpl.itemName}".`);
      },
    });
  };

  const handleCopySingleSummary = async () => {
    if (!activeTemplate) return;
    const lines: string[] = [
      `SWARAJ FURNITURE — MATERIAL CALCULATION`,
      `Item: ${activeTemplate.itemName}`,
      `Standard Size: ${activeTemplate.standardSize}`,
      `Quantity: x ${multiplierQty}`,
      '',
      `PART-WISE BREAKDOWN (x ${multiplierQty}):`,
      ...activeParts.map(
        (p) =>
          `- ${p.partName} | ${p.materialName}${p.sizeSpec ? ` (${p.sizeSpec})` : ''}: ${formatQty(p.qtyPerUnit)} ${p.unit}/unit -> ${formatQty(p.qtyPerUnit * multiplierQty)} ${p.unit}`
      ),
      '',
      `TOTAL MATERIALS REQUIRED:`,
      ...singleConsolidated.map(
        (row) => `- ${row.materialName}: ${formatQty(row.grandTotal)} ${row.unit}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedKey('single');
      window.setTimeout(() => setCopiedKey(null), 2000);
      onSuccess('Material calculation copied to clipboard.');
    } catch {
      onSuccess('Copy unavailable on this browser.');
    }
  };

  const handleCopyBatchSummary = async () => {
    if (batchSelectedItems.length === 0) return;
    const lines: string[] = [
      `SWARAJ FURNITURE — BATCH MATERIAL ESTIMATE`,
      `Items:`,
      ...batchSelectedItems.map(
        ({ template, qty }) => `- ${template.itemName} (${template.standardSize}) x ${qty}`
      ),
      '',
      `TOTAL COMBINED MATERIALS:`,
      ...batchConsolidated.map(
        (row) => `- ${row.materialName}: ${formatQty(row.grandTotal)} ${row.unit}`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedKey('batch');
      window.setTimeout(() => setCopiedKey(null), 2000);
      onSuccess('Batch material estimate copied to clipboard.');
    } catch {
      onSuccess('Copy unavailable on this browser.');
    }
  };

  const updateDraftPart = (idx: number, patch: Partial<MaterialPartDraft>) => {
    setDraft((prev) => ({
      ...prev,
      parts: prev.parts.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    }));
  };

  const removeDraftPart = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      parts: prev.parts.length > 1 ? prev.parts.filter((_, i) => i !== idx) : prev.parts,
    }));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Standardized Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to dashboard"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] hover:border-[#0F766E] shadow-[0_1px_2px_rgba(15,23,42,0.05)] flex items-center justify-center text-[#0F172A] cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] truncate">
              Material Calculator
            </h1>
            <p className="text-xs text-[#475569] truncate mt-0.5">
              Admin Only · Save standard furniture sizes &amp; calculate part-wise materials by quantity
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.12)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Save Furniture Item
        </button>
      </div>

      {/* Mode Switcher: Single Item Calculator vs Multi-Item Batch */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="inline-flex items-center gap-1 p-1 bg-[#E2E8F0] border border-[#CBD5E1] rounded-xl">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'single'
                ? 'bg-[#131C26] text-white shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Single Item Calculator
          </button>
          <button
            type="button"
            onClick={() => setMode('batch')}
            className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'batch'
                ? 'bg-[#131C26] text-white shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Multi-Item Batch
            {batchSelectedItems.length > 0 ? ` (${batchSelectedItems.length})` : ''}
          </button>
        </div>

        <p className="text-xs text-[#475569] font-mono tabular-nums">
          {templates.length} saved item{templates.length === 1 ? '' : 's'} · {parts.length} part
          spec{parts.length === 1 ? '' : 's'}
        </p>
      </div>

      {/* Empty State if no templates saved yet */}
      {templates.length === 0 ? (
        <div className="bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl p-8 sm:p-10 text-center shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
          <div className="w-12 h-12 rounded-xl bg-[#CCFBF1] border border-[#99F6E4] text-[#0F766E] flex items-center justify-center mx-auto mb-4">
            <Calculator className="w-6 h-6" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#0F172A]">
            Save Your Regular Furniture Items
          </h2>
          <p className="text-sm text-[#475569] max-w-lg mx-auto mt-2 leading-relaxed">
            Store standard dimensions and per-unit part materials (such as Dining Table leg wood and
            side patti, or Sofa front, handle, and side materials). Then multiply by any quantity
            like × 2 to get instant part-wise and total material requirements.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="min-h-[44px] px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.12)] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create Blank Item
            </button>
            {STARTER_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => openCreateModal(preset.draft)}
                className="min-h-[44px] px-4 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#CCFBF1]/60 hover:border-[#0F766E] text-[#0F172A] text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap transition-colors"
              >
                + {preset.label}
              </button>
            ))}
          </div>
        </div>
      ) : mode === 'single' ? (
        /* SINGLE ITEM MODE: Saved Items Catalog + Multiplied Breakdown */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Saved Regular Furniture Items */}
          <div className="lg:col-span-4 bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
            <div className="relative mb-3">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved furniture..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
              {filteredTemplates.length === 0 ? (
                <p className="text-xs text-[#475569] text-center py-6">
                  No saved items match "{search}".
                </p>
              ) : (
                filteredTemplates.map((tpl) => {
                  const tplParts = partsByTemplateId.get(tpl.id) || [];
                  const isActive = activeTemplate?.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F0FDFA] border-[#0F766E]'
                          : 'bg-white border-transparent hover:bg-[#F8FAFC] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[#0F172A] leading-snug break-words">
                          {tpl.itemName}
                        </p>
                        <span className="font-mono text-[11px] font-semibold text-[#0F766E] tabular-nums shrink-0">
                          {tplParts.length}p
                        </span>
                      </div>
                      <p className="text-xs text-[#475569] mt-1 truncate">
                        {tpl.standardSize}
                        {tpl.category ? ` · ${tpl.category}` : ''}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Workspace: Quantity Multiplier + Part-Wise & Total Materials */}
          <div className="lg:col-span-8 space-y-4">
            {activeTemplate && (
              <>
                {/* Item Spec Header & Quantity Multiplier */}
                <div className="bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] break-words">
                        {activeTemplate.itemName}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[#475569]">
                        <span className="inline-flex items-center gap-1 font-medium text-[#334155]">
                          <Ruler className="w-3.5 h-3.5 text-[#0F766E]" />
                          {activeTemplate.standardSize}
                        </span>
                        {activeTemplate.category && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{activeTemplate.category}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {activeParts.length} part{activeParts.length === 1 ? '' : 's'} per unit
                        </span>
                      </div>
                      {activeTemplate.notes && (
                        <p className="text-xs text-[#475569] mt-2 leading-relaxed">
                          {activeTemplate.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(activeTemplate)}
                        className="min-h-[38px] px-3 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] hover:border-[#0F766E] text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#0F766E]" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(activeTemplate)}
                        aria-label={`Delete ${activeTemplate.itemName}`}
                        className="min-h-[38px] min-w-[38px] rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#64748B] hover:text-[#B91C1C] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Quantity Multiplier Controls */}
                  <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#334155]">Order Quantity Multiplier</p>
                      <p className="text-xs text-[#475569] mt-0.5">
                        Multiplies every part &amp; total material by quantity
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-0.5">
                        <button
                          type="button"
                          onClick={() => setMultiplierQty((q) => Math.max(1, q - 1))}
                          aria-label="Decrease quantity"
                          className="w-9 h-9 rounded-lg hover:bg-white text-[#0F172A] flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <div className="flex items-center px-1">
                          <span className="text-xs font-bold text-[#0F766E] mr-1">×</span>
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            value={multiplierQty}
                            onChange={(e) =>
                              setMultiplierQty(
                                Math.max(1, Math.min(10000, parseInt(e.target.value, 10) || 1))
                              )
                            }
                            aria-label="Quantity multiplier"
                            className="w-16 h-9 text-center font-mono text-base font-bold text-[#0F172A] bg-white rounded-lg border border-[#CBD5E1] tabular-nums focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setMultiplierQty((q) => Math.min(10000, q + 1))}
                          aria-label="Increase quantity"
                          className="w-9 h-9 rounded-lg hover:bg-white text-[#0F172A] flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {QUICK_QTY_OPTIONS.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setMultiplierQty(q)}
                            className={`h-9 px-2.5 rounded-lg font-mono text-xs font-bold tabular-nums cursor-pointer transition-colors whitespace-nowrap ${
                              multiplierQty === q
                                ? 'bg-[#131C26] text-white'
                                : 'bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]'
                            }`}
                          >
                            ×{q}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Part-Wise Material Breakdown Table */}
                <div className="bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-[#0F172A]">
                      Part-Wise Material Breakdown (× <span className="font-mono tabular-nums">{multiplierQty}</span>)
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopySingleSummary}
                        className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        {copiedKey === 'single' ? (
                          <Check className="w-3.5 h-3.5 text-[#15803D]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-[#0F766E]" />
                        )}
                        {copiedKey === 'single' ? 'Copied' : 'Copy List'}
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="min-h-[34px] px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#0F766E]" />
                        Print
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-[11px] font-bold text-[#475569] bg-[#F8FAFC]">
                          <th className="py-2.5 px-4">Part</th>
                          <th className="py-2.5 px-3">Material</th>
                          <th className="py-2.5 px-3">Cut Size / Spec</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Per 1 Unit</th>
                          <th className="py-2.5 px-4 text-right whitespace-nowrap text-[#0F766E]">
                            Total (× {multiplierQty})
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] text-sm">
                        {activeParts.map((part) => (
                          <tr key={part.id} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="py-3 px-4 font-semibold text-[#0F172A]">
                              {part.partName}
                            </td>
                            <td className="py-3 px-3 text-[#334155]">{part.materialName}</td>
                            <td className="py-3 px-3 font-mono text-xs text-[#475569] tabular-nums">
                              {part.sizeSpec || '—'}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">
                              {formatQty(part.qtyPerUnit)} {part.unit}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-sm font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                              {formatQty(part.qtyPerUnit * multiplierQty)}{' '}
                              <span className="text-xs font-semibold text-[#0F766E]">
                                {part.unit}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Consolidated Total Materials Summary */}
                <div className="bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                    <div>
                      <h3 className="text-base font-bold text-[#0F172A]">
                        Total Materials Required (× <span className="font-mono tabular-nums">{multiplierQty}</span>)
                      </h3>
                      <p className="text-xs text-[#475569] mt-0.5">
                        Combined totals grouped by material &amp; unit
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                      {singleConsolidated.length} material
                      {singleConsolidated.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] mt-1">
                    {singleConsolidated.map((row) => (
                      <div
                        key={row.key}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0F172A]">{row.materialName}</p>
                          <p className="text-xs text-[#475569] mt-0.5 leading-snug">
                            {row.breakdown.join(' · ')}
                          </p>
                        </div>
                        <div className="text-left sm:text-right shrink-0">
                          <p className="font-mono text-lg font-bold text-[#0F766E] tabular-nums leading-none">
                            {formatQty(row.grandTotal)}{' '}
                            <span className="text-xs font-semibold text-[#475569]">{row.unit}</span>
                          </p>
                          <p className="font-mono text-[11px] text-[#64748B] tabular-nums mt-1">
                            {formatQty(row.perUnitTotal)} {row.unit} / unit
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* MULTI-ITEM BATCH MODE: Combine Quantities Across Multiple Saved Items */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  Select Batch Quantities
                </h2>
                <p className="text-xs text-[#475569]">
                  Set quantities for any combination of saved items
                </p>
              </div>
              {batchSelectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBatchQuantities({})}
                  className="text-xs font-bold text-[#B91C1C] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Clear All
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
              {templates.map((tpl) => {
                const qty = batchQuantities[tpl.id] || 0;
                return (
                  <div
                    key={tpl.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      qty > 0
                        ? 'bg-[#F0FDFA] border-[#0F766E]'
                        : 'bg-[#F8FAFC] border-[#E2E8F0]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F172A] truncate">{tpl.itemName}</p>
                      <p className="text-xs text-[#475569] truncate mt-0.5">{tpl.standardSize}</p>
                    </div>

                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setBatchQuantities((prev) => ({
                            ...prev,
                            [tpl.id]: Math.max(0, (prev[tpl.id] || 0) - 1),
                          }))
                        }
                        aria-label={`Decrease ${tpl.itemName}`}
                        className="w-8 h-8 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#CCFBF1]/60 flex items-center justify-center text-[#0F172A] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        value={qty}
                        onChange={(e) =>
                          setBatchQuantities((prev) => ({
                            ...prev,
                            [tpl.id]: Math.max(
                              0,
                              Math.min(10000, parseInt(e.target.value, 10) || 0)
                            ),
                          }))
                        }
                        aria-label={`Batch quantity for ${tpl.itemName}`}
                        className="w-12 h-8 text-center font-mono text-sm font-bold text-[#0F172A] bg-white rounded-lg border border-[#CBD5E1] tabular-nums focus:outline-none focus:border-[#0F766E]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setBatchQuantities((prev) => ({
                            ...prev,
                            [tpl.id]: Math.min(10000, (prev[tpl.id] || 0) + 1),
                          }))
                        }
                        aria-label={`Increase ${tpl.itemName}`}
                        className="w-8 h-8 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#CCFBF1]/60 flex items-center justify-center text-[#0F172A] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.05),0_10px_24px_-14px_rgba(15,23,42,0.12)]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A]">
                  Combined Batch Material Totals
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  {batchSelectedItems.length === 0
                    ? 'Add quantities on the left to sum materials across items'
                    : batchSelectedItems
                        .map(({ template, qty }) => `${template.itemName} × ${qty}`)
                        .join(' · ')}
                </p>
              </div>
              {batchSelectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyBatchSummary}
                  className="min-h-[36px] px-3 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'batch' ? (
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#0F766E]" />
                  )}
                  {copiedKey === 'batch' ? 'Copied' : 'Copy Totals'}
                </button>
              )}
            </div>

            {batchSelectedItems.length === 0 ? (
              <div className="py-12 text-center">
                <Layers className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#334155]">No items in batch yet</p>
                <p className="text-xs text-[#475569] mt-1">
                  Tap + next to Dining Table, Sofa, or other saved items to combine their materials.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0] mt-2">
                {batchConsolidated.map((row) => (
                  <div
                    key={row.key}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F172A]">{row.materialName}</p>
                      <ul className="mt-1 space-y-0.5 text-xs text-[#475569]">
                        {row.breakdown.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </div>
                    <p className="font-mono text-lg font-bold text-[#0F766E] tabular-nums shrink-0 whitespace-nowrap">
                      {formatQty(row.grandTotal)}{' '}
                      <span className="text-xs font-semibold text-[#475569]">{row.unit}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Save / Edit Regular Furniture Item & Per-Unit Part Materials */}
      {showEditorModal && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => !saving && setShowEditorModal(false)}
        >
          <form
            onSubmit={handleSaveTemplate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white border border-[#CBD5E1] border-l-4 border-l-[#0F766E] rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-[#0F172A]">
                  {editingTemplateId ? 'Edit Furniture Material Spec' : 'Save Furniture Item'}
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Define standard dimensions and per-unit part-wise materials
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowEditorModal(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
              {/* Quick Preset Loader (when creating new) */}
              {!editingTemplateId && (
                <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[#E2E8F0]">
                  <span className="text-xs font-semibold text-[#475569]">Quick fill example:</span>
                  {STARTER_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...preset.draft,
                          parts: preset.draft.parts.map((p) => ({ ...p })),
                        })
                      }
                      className="h-8 px-3 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#CCFBF1]/60 hover:border-[#0F766E] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Furniture Item Details */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    Furniture Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={draft.itemName}
                    onChange={(e) => setDraft({ ...draft, itemName: e.target.value })}
                    placeholder="e.g., Dining Table (6-Seater) or Sofa 3-Seater"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">Category</label>
                  <input
                    type="text"
                    list="material-category-list"
                    maxLength={60}
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    placeholder="e.g., Dining, Sofa"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                  <datalist id="material-category-list">
                    {CATEGORY_PRESETS.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    Standard Size *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={draft.standardSize}
                    onChange={(e) => setDraft({ ...draft, standardSize: e.target.value })}
                    placeholder="e.g., 6 ft x 3 ft x 30 in"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-sm font-mono text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#334155] mb-1.5">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={draft.notes}
                    onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                    placeholder="e.g., Teak wood legs, 40D seat foam"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                </div>
              </div>

              {/* Per-Unit Part-Wise Materials Builder */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#334155]">
                    Per-Unit Part-Wise Materials ({draft.parts.length}) *
                  </label>
                  <span className="text-[11px] text-[#64748B]">
                    Enter quantity required for 1 single unit
                  </span>
                </div>

                <div className="space-y-2.5">
                  {draft.parts.map((part, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#0F766E]">
                          Part #{idx + 1}
                        </span>
                        {draft.parts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeDraftPart(idx)}
                            className="text-xs font-semibold text-[#64748B] hover:text-[#B91C1C] flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Part Name *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={100}
                            value={part.partName}
                            onChange={(e) => updateDraftPart(idx, { partName: e.target.value })}
                            placeholder="e.g., Leg Wood, Side Patti, Handle"
                            className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Material *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={120}
                            value={part.materialName}
                            onChange={(e) => updateDraftPart(idx, { materialName: e.target.value })}
                            placeholder="e.g., Teak Wood, 18mm Ply"
                            className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Length / Cut Size
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={part.sizeSpec}
                            onChange={(e) => updateDraftPart(idx, { sizeSpec: e.target.value })}
                            placeholder="e.g., 30 in x 3 in x 3 in"
                            className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-xs font-mono text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>

                        <div className="sm:col-span-1">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Qty *
                          </label>
                          <input
                            type="number"
                            step="any"
                            min={0.01}
                            max={100000}
                            required
                            value={part.qtyPerUnit}
                            onChange={(e) =>
                              updateDraftPart(idx, {
                                qtyPerUnit: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="w-full h-10 px-2 rounded-lg border border-[#CBD5E1] bg-white text-sm font-mono font-semibold text-center text-[#0F172A] tabular-nums focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Unit *
                          </label>
                          <input
                            type="text"
                            list="material-unit-list"
                            required
                            maxLength={24}
                            value={part.unit}
                            onChange={(e) => updateDraftPart(idx, { unit: e.target.value })}
                            placeholder="pcs, ft, m"
                            className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-sm font-mono text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <datalist id="material-unit-list">
                  {UNIT_PRESETS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>

                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      parts: [...prev.parts, createEmptyPartDraft()],
                    }))
                  }
                  className="w-full min-h-[42px] rounded-xl border border-dashed border-[#CBD5E1] hover:border-[#0F766E] bg-[#F8FAFC] hover:bg-[#CCFBF1]/50 text-[#0F766E] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Another Part Material
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowEditorModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingTemplateId ? 'Save Changes' : 'Save Furniture Item'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
