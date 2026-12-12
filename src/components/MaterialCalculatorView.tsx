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
  RotateCcw,
  Ruler,
  Search,
  SlidersHorizontal,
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
  type MaterialScaleMode,
  type MaterialTemplate,
  type MeasurementUnit,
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

const MEASUREMENT_UNITS: MeasurementUnit[] = ['ft', 'inch', 'mm'];

const UNIT_PRESETS = ['pcs', 'sq.ft', 'rft', 'ft', 'inch', 'mm', 'sheets', 'm', 'kg', 'ltr', 'sets'];

const CATEGORY_PRESETS = ['Dining', 'Sofa', 'Bed', 'Wardrobe', 'Chair', 'Table', 'Storage', 'Other'];

const QUICK_QTY_OPTIONS = [1, 2, 3, 5, 10];

const ROLE_OPTIONS: {
  value: MaterialScaleMode;
  label: string;
  badgeClass: string;
}[] = [
  {
    value: 'length',
    label: 'Front/Back',
    badgeClass: 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]',
  },
  {
    value: 'width',
    label: 'Side',
    badgeClass: 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3]',
  },
  {
    value: 'both',
    label: 'Both',
    badgeClass: 'bg-[#FEF3C7] border-[#FDE68A] text-[#B45309]',
  },
  {
    value: 'fixed',
    label: 'Fixed',
    badgeClass: 'bg-[#F1F5F9] border-[#CBD5E1] text-[#475569]',
  },
];

function getRoleMeta(mode: MaterialScaleMode) {
  return ROLE_OPTIONS.find((opt) => opt.value === mode) || ROLE_OPTIONS[3];
}

function normalizeUnit(raw?: string): MeasurementUnit {
  const lower = (raw || '').trim().toLowerCase();
  if (lower === 'mm') return 'mm';
  if (lower === 'in' || lower === 'inch' || lower === 'inches') return 'inch';
  return 'ft';
}

function toMillimeters(value: number, unit: MeasurementUnit): number {
  if (unit === 'ft') return value * 304.8;
  if (unit === 'inch') return value * 25.4;
  return value;
}

function formatNum(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
}

function formatCutSize(
  dim1?: number,
  unit1?: MeasurementUnit,
  dim2?: number,
  unit2?: MeasurementUnit,
  fallbackText?: string
): string {
  const parts: string[] = [];
  if (typeof dim1 === 'number' && Number.isFinite(dim1) && dim1 > 0) {
    parts.push(`${formatNum(dim1)} ${unit1 || 'ft'}`);
  }
  if (typeof dim2 === 'number' && Number.isFinite(dim2) && dim2 > 0) {
    parts.push(`${formatNum(dim2)} ${unit2 || 'mm'}`);
  }
  if (parts.length > 0) return parts.join(' × ');
  return (fallbackText || '').trim();
}

function formatBaseSizeLabel(
  dim1?: number,
  unit1?: MeasurementUnit,
  dim2?: number,
  unit2?: MeasurementUnit,
  fallbackText?: string
): string {
  const composed = formatCutSize(dim1, unit1 || 'ft', dim2, unit2 || 'ft');
  return composed || (fallbackText || '').trim();
}

function parseLegacyDimensions(
  text: string,
  defaultUnit1: MeasurementUnit = 'ft',
  defaultUnit2: MeasurementUnit = 'inch'
): {
  dim1?: number;
  unit1: MeasurementUnit;
  dim2?: number;
  unit2: MeasurementUnit;
} {
  const matches = Array.from(
    (text || '').matchAll(/(\d+(?:\.\d+)?)\s*(ft|inch|inches|in|mm)?/gi)
  );
  const valid = matches
    .map((m) => ({
      val: parseFloat(m[1]),
      unit: m[2] ? normalizeUnit(m[2]) : undefined,
    }))
    .filter((entry) => Number.isFinite(entry.val) && entry.val > 0);

  const u1 = valid[0]?.unit || defaultUnit1;
  const u2 = valid[1]?.unit || valid[0]?.unit || defaultUnit2;
  return {
    dim1: valid[0]?.val,
    unit1: u1,
    dim2: valid[1]?.val,
    unit2: u2,
  };
}

function getTemplateBaseDimensions(tpl: MaterialTemplate): {
  baseDim1: number;
  baseDim1Unit: MeasurementUnit;
  baseDim2: number;
  baseDim2Unit: MeasurementUnit;
} {
  const parsed = parseLegacyDimensions(tpl.standardSize || '', 'ft', 'ft');
  const fallbackUnit = tpl.dimUnit ? normalizeUnit(tpl.dimUnit) : undefined;
  const baseDim1 =
    typeof tpl.baseDim1 === 'number' && tpl.baseDim1 > 0
      ? tpl.baseDim1
      : parsed.dim1 && parsed.dim1 > 0
        ? parsed.dim1
        : 1;
  const baseDim2 =
    typeof tpl.baseDim2 === 'number' && tpl.baseDim2 > 0
      ? tpl.baseDim2
      : parsed.dim2 && parsed.dim2 > 0
        ? parsed.dim2
        : 1;
  const baseDim1Unit: MeasurementUnit = tpl.baseDim1Unit || fallbackUnit || parsed.unit1 || 'ft';
  const baseDim2Unit: MeasurementUnit = tpl.baseDim2Unit || fallbackUnit || parsed.unit2 || 'ft';
  return { baseDim1, baseDim1Unit, baseDim2, baseDim2Unit };
}

function getPartCutDimensions(part: MaterialPart): {
  cutDim1?: number;
  cutDim1Unit: MeasurementUnit;
  cutDim2?: number;
  cutDim2Unit: MeasurementUnit;
} {
  if (
    (typeof part.cutDim1 === 'number' && part.cutDim1 > 0) ||
    (typeof part.cutDim2 === 'number' && part.cutDim2 > 0)
  ) {
    return {
      cutDim1: part.cutDim1,
      cutDim1Unit: part.cutDim1Unit || 'ft',
      cutDim2: part.cutDim2,
      cutDim2Unit: part.cutDim2Unit || 'mm',
    };
  }
  const parsed = parseLegacyDimensions(part.sizeSpec || '', 'inch', 'inch');
  return {
    cutDim1: parsed.dim1,
    cutDim1Unit: parsed.unit1,
    cutDim2: parsed.dim2,
    cutDim2Unit: parsed.unit2,
  };
}

function isAreaQuantityUnit(unit: string): boolean {
  const u = unit.trim().toLowerCase();
  return u === 'sqft' || u === 'sq.ft' || u === 'sq ft' || u === 'sqm' || u === 'sq.m';
}

function isLengthQuantityUnit(unit: string): boolean {
  const u = unit.trim().toLowerCase();
  return (
    u === 'rft' ||
    u === 'ft' ||
    u === 'in' ||
    u === 'inch' ||
    u === 'inches' ||
    u === 'mm' ||
    u === 'cm' ||
    u === 'm' ||
    u === 'meter' ||
    u === 'meters'
  );
}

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
      standardSize: '6 ft × 4 ft',
      baseDim1: 6,
      baseDim1Unit: 'ft',
      baseDim2: 4,
      baseDim2Unit: 'ft',
      dimUnit: 'ft',
      notes: 'Standard solidwood dining table structure',
      parts: [
        {
          partName: 'Leg Wood',
          materialName: 'Teak Wood',
          cutDim1: 30,
          cutDim1Unit: 'inch',
          cutDim2: 75,
          cutDim2Unit: 'mm',
          sizeSpec: '30 inch × 75 mm',
          qtyPerUnit: 4,
          unit: 'pcs',
          scaleMode: 'fixed',
        },
        {
          partName: 'Front / Back Patti',
          materialName: 'Teak Wood',
          cutDim1: 5.8,
          cutDim1Unit: 'ft',
          cutDim2: 200,
          cutDim2Unit: 'mm',
          sizeSpec: '5.8 ft × 200 mm',
          qtyPerUnit: 2,
          unit: 'pcs',
          scaleMode: 'length',
        },
        {
          partName: 'Side Patti',
          materialName: 'Teak Wood',
          cutDim1: 3.8,
          cutDim1Unit: 'ft',
          cutDim2: 200,
          cutDim2Unit: 'mm',
          sizeSpec: '3.8 ft × 200 mm',
          qtyPerUnit: 2,
          unit: 'pcs',
          scaleMode: 'width',
        },
        {
          partName: 'Table Top Plank',
          materialName: '18mm Commercial Ply + Veneer',
          cutDim1: 6,
          cutDim1Unit: 'ft',
          cutDim2: 4,
          cutDim2Unit: 'ft',
          sizeSpec: '6 ft × 4 ft',
          qtyPerUnit: 24,
          unit: 'sq.ft',
          scaleMode: 'both',
        },
      ],
    },
  },
  {
    label: 'Sofa 3-Seater Example',
    draft: {
      itemName: 'Sofa (3-Seater Standard)',
      category: 'Sofa',
      standardSize: '7 ft × 3 ft',
      baseDim1: 7,
      baseDim1Unit: 'ft',
      baseDim2: 3,
      baseDim2Unit: 'ft',
      dimUnit: 'ft',
      notes: 'Standard 3-seater frame with armrest & upholstery',
      parts: [
        {
          partName: 'Front Frame Patti',
          materialName: 'Sal Wood',
          cutDim1: 78,
          cutDim1Unit: 'inch',
          cutDim2: 100,
          cutDim2Unit: 'mm',
          sizeSpec: '78 inch × 100 mm',
          qtyPerUnit: 2,
          unit: 'pcs',
          scaleMode: 'length',
        },
        {
          partName: 'Handle / Armrest',
          materialName: '18mm Ply',
          cutDim1: 30,
          cutDim1Unit: 'inch',
          cutDim2: 24,
          cutDim2Unit: 'inch',
          sizeSpec: '30 inch × 24 inch',
          qtyPerUnit: 2,
          unit: 'pcs',
          scaleMode: 'fixed',
        },
        {
          partName: 'Side Panel',
          materialName: '12mm Ply',
          cutDim1: 30,
          cutDim1Unit: 'inch',
          cutDim2: 18,
          cutDim2Unit: 'inch',
          sizeSpec: '30 inch × 18 inch',
          qtyPerUnit: 2,
          unit: 'pcs',
          scaleMode: 'width',
        },
        {
          partName: 'Seat Cushion Foam',
          materialName: '40D Foam Sheet',
          cutDim1: 72,
          cutDim1Unit: 'inch',
          cutDim2: 26,
          cutDim2Unit: 'inch',
          sizeSpec: '72 inch × 26 inch',
          qtyPerUnit: 1,
          unit: 'pcs',
          scaleMode: 'both',
        },
        {
          partName: 'Outer Upholstery',
          materialName: 'Velvet Fabric',
          cutDim1: 54,
          cutDim1Unit: 'inch',
          cutDim2: undefined,
          cutDim2Unit: 'mm',
          sizeSpec: '54 inch',
          qtyPerUnit: 7.5,
          unit: 'm',
          scaleMode: 'both',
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
    cutDim1: undefined,
    cutDim1Unit: 'ft',
    cutDim2: undefined,
    cutDim2Unit: 'mm',
    qtyPerUnit: 1,
    unit: 'pcs',
    scaleMode: 'fixed',
  };
}

function createEmptyTemplateDraft(): MaterialTemplateDraft {
  return {
    itemName: '',
    category: 'Dining',
    standardSize: '',
    baseDim1: undefined,
    baseDim1Unit: 'ft',
    baseDim2: undefined,
    baseDim2Unit: 'ft',
    dimUnit: 'ft',
    notes: '',
    parts: [createEmptyPartDraft()],
  };
}

interface ComputedScaledPart {
  part: MaterialPart;
  effectiveScaleMode: MaterialScaleMode;
  isOverridden: boolean;
  baseCutLabel: string;
  scaledCutLabel: string;
  cutSizeChanged: boolean;
  scaledPerUnit: number;
  qtyChanged: boolean;
  scaledTotal: number;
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

  // Non-destructive Custom Size inputs (each with explicit ft / inch / mm selector)
  const [customDim1Input, setCustomDim1Input] = useState<string>('');
  const [customDim1Unit, setCustomDim1Unit] = useState<MeasurementUnit>('ft');
  const [customDim2Input, setCustomDim2Input] = useState<string>('');
  const [customDim2Unit, setCustomDim2Unit] = useState<MeasurementUnit>('ft');
  const [partScaleOverrides, setPartScaleOverrides] = useState<Record<string, MaterialScaleMode>>(
    {}
  );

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

  const activeBaseDims = useMemo(
    () =>
      activeTemplate
        ? getTemplateBaseDimensions(activeTemplate)
        : {
            baseDim1: 1,
            baseDim1Unit: 'ft' as MeasurementUnit,
            baseDim2: 1,
            baseDim2Unit: 'ft' as MeasurementUnit,
          },
    [activeTemplate]
  );

  // Sync non-destructive custom size inputs whenever active item or saved base size changes
  useEffect(() => {
    if (!activeTemplate) {
      setCustomDim1Input('');
      setCustomDim1Unit('ft');
      setCustomDim2Input('');
      setCustomDim2Unit('ft');
      setPartScaleOverrides({});
      return;
    }
    setCustomDim1Input(formatNum(activeBaseDims.baseDim1));
    setCustomDim1Unit(activeBaseDims.baseDim1Unit);
    setCustomDim2Input(formatNum(activeBaseDims.baseDim2));
    setCustomDim2Unit(activeBaseDims.baseDim2Unit);
    setPartScaleOverrides({});
  }, [
    activeTemplate?.id,
    activeBaseDims.baseDim1,
    activeBaseDims.baseDim1Unit,
    activeBaseDims.baseDim2,
    activeBaseDims.baseDim2Unit,
  ]);

  const customDim1 = useMemo(() => {
    const parsed = parseFloat(customDim1Input);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : activeBaseDims.baseDim1;
  }, [customDim1Input, activeBaseDims.baseDim1]);

  const customDim2 = useMemo(() => {
    const parsed = parseFloat(customDim2Input);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : activeBaseDims.baseDim2;
  }, [customDim2Input, activeBaseDims.baseDim2]);

  const baseDim1Mm = toMillimeters(activeBaseDims.baseDim1, activeBaseDims.baseDim1Unit);
  const baseDim2Mm = toMillimeters(activeBaseDims.baseDim2, activeBaseDims.baseDim2Unit);
  const customDim1Mm = toMillimeters(customDim1, customDim1Unit);
  const customDim2Mm = toMillimeters(customDim2, customDim2Unit);

  const lenRatio = baseDim1Mm > 0 ? customDim1Mm / baseDim1Mm : 1;
  const widRatio = baseDim2Mm > 0 ? customDim2Mm / baseDim2Mm : 1;

  const isCustomSizeActive =
    Math.abs(lenRatio - 1) > 0.0005 || Math.abs(widRatio - 1) > 0.0005;
  const hasScaleOverrides = Object.keys(partScaleOverrides).length > 0;

  const baseSizeLabel = formatBaseSizeLabel(
    activeBaseDims.baseDim1,
    activeBaseDims.baseDim1Unit,
    activeBaseDims.baseDim2,
    activeBaseDims.baseDim2Unit,
    activeTemplate?.standardSize
  );

  const customSizeLabel = `${formatNum(customDim1)} ${customDim1Unit} × ${formatNum(customDim2)} ${customDim2Unit}`;

  const computedScaledParts = useMemo<ComputedScaledPart[]>(() => {
    return activeParts.map((part) => {
      const savedMode = part.scaleMode || 'fixed';
      const override = partScaleOverrides[part.id];
      const effectiveScaleMode = override ?? savedMode;
      const isOverridden = Boolean(override && override !== savedMode);

      const { cutDim1, cutDim1Unit, cutDim2, cutDim2Unit } = getPartCutDimensions(part);
      const baseCutLabel = formatCutSize(
        cutDim1,
        cutDim1Unit,
        cutDim2,
        cutDim2Unit,
        part.sizeSpec
      );

      // Scale cut dimensions while preserving each dimension's chosen unit (ft / inch / mm)
      let newCutDim1 = cutDim1;
      let newCutDim2 = cutDim2;

      if (effectiveScaleMode === 'length') {
        if (typeof cutDim1 === 'number' && cutDim1 > 0) {
          newCutDim1 = cutDim1 * lenRatio;
        }
      } else if (effectiveScaleMode === 'width') {
        if (typeof cutDim1 === 'number' && cutDim1 > 0) {
          newCutDim1 = cutDim1 * widRatio;
        } else if (typeof cutDim2 === 'number' && cutDim2 > 0) {
          newCutDim2 = cutDim2 * widRatio;
        }
      } else if (effectiveScaleMode === 'both') {
        if (typeof cutDim1 === 'number' && cutDim1 > 0) {
          newCutDim1 = cutDim1 * lenRatio;
        }
        if (typeof cutDim2 === 'number' && cutDim2 > 0) {
          newCutDim2 = cutDim2 * widRatio;
        }
      }

      const scaledCutLabel = formatCutSize(
        newCutDim1,
        cutDim1Unit,
        newCutDim2,
        cutDim2Unit,
        part.sizeSpec
      );
      const cutSizeChanged = Boolean(scaledCutLabel && scaledCutLabel !== baseCutLabel);

      // Keep discrete piece counts (pcs, sets, sheets, etc.) as clean whole numbers.
      // Only scale Per-Unit quantity when the unit is a continuous area or length unit (sq.ft, rft, ft, m, etc.).
      const isArea = isAreaQuantityUnit(part.unit);
      const isLength = isLengthQuantityUnit(part.unit);
      let qtyFactor = 1;
      if (isArea || isLength) {
        if (effectiveScaleMode === 'length') {
          qtyFactor = lenRatio;
        } else if (effectiveScaleMode === 'width') {
          qtyFactor = widRatio;
        } else if (effectiveScaleMode === 'both') {
          qtyFactor = isArea ? lenRatio * widRatio : lenRatio;
        }
      }

      const scaledPerUnit = part.qtyPerUnit * qtyFactor;
      const qtyChanged = Math.abs(qtyFactor - 1) > 0.0005;
      const scaledTotal = scaledPerUnit * multiplierQty;

      return {
        part,
        effectiveScaleMode,
        isOverridden,
        baseCutLabel,
        scaledCutLabel,
        cutSizeChanged,
        scaledPerUnit,
        qtyChanged,
        scaledTotal,
      };
    });
  }, [activeParts, partScaleOverrides, lenRatio, widRatio, multiplierQty]);

  // Consolidated totals for Single Item mode (grouped by materialName + unit)
  const singleConsolidated = useMemo<ConsolidatedMaterialRow[]>(() => {
    const map = new Map<string, ConsolidatedMaterialRow>();
    computedScaledParts.forEach((entry) => {
      const { part, scaledCutLabel, scaledPerUnit, scaledTotal } = entry;
      const key = `${part.materialName.trim().toLowerCase()}__${part.unit.trim().toLowerCase()}`;
      const existing = map.get(key);
      const specSuffix = scaledCutLabel ? ` (${scaledCutLabel})` : '';
      const pieceDesc = `${part.partName}${specSuffix}: ${formatNum(scaledTotal)} ${part.unit}`;
      if (existing) {
        existing.perUnitTotal += scaledPerUnit;
        existing.grandTotal += scaledTotal;
        existing.breakdown.push(pieceDesc);
      } else {
        map.set(key, {
          key,
          materialName: part.materialName,
          unit: part.unit,
          perUnitTotal: scaledPerUnit,
          grandTotal: scaledTotal,
          breakdown: [pieceDesc],
        });
      }
    });
    return Array.from(map.values());
  }, [computedScaledParts]);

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
        const { cutDim1, cutDim1Unit, cutDim2, cutDim2Unit } = getPartCutDimensions(part);
        const cutLabel = formatCutSize(cutDim1, cutDim1Unit, cutDim2, cutDim2Unit, part.sizeSpec);
        const specSuffix = cutLabel ? ` · ${cutLabel}` : '';
        const pieceDesc = `${template.itemName} × ${qty} — ${part.partName}${specSuffix}: ${formatNum(partTotal)} ${part.unit}`;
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
        <div className="bg-white/85 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl p-8 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
          <h1 className="text-xl font-bold text-[#0F172A]">Admin Access Required</h1>
          <p className="text-sm text-[#475569] mt-2">
            Material Calculator is restricted strictly to Admin accounts.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-5 min-h-[44px] px-5 rounded-lg bg-[#131C26] hover:bg-[#1E2D3D] text-white text-sm font-semibold cursor-pointer transition-colors"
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
    const baseDims = getTemplateBaseDimensions(tpl);
    setEditingTemplateId(tpl.id);
    setDraft({
      itemName: tpl.itemName,
      category: tpl.category || 'Dining',
      standardSize: tpl.standardSize,
      baseDim1: baseDims.baseDim1,
      baseDim1Unit: baseDims.baseDim1Unit,
      baseDim2: baseDims.baseDim2,
      baseDim2Unit: baseDims.baseDim2Unit,
      dimUnit: baseDims.baseDim1Unit,
      notes: tpl.notes || '',
      parts:
        tplParts.length > 0
          ? tplParts.map((p) => {
              const cut = getPartCutDimensions(p);
              return {
                id: p.id,
                partName: p.partName,
                materialName: p.materialName,
                sizeSpec: p.sizeSpec,
                cutDim1: cut.cutDim1,
                cutDim1Unit: cut.cutDim1Unit,
                cutDim2: cut.cutDim2,
                cutDim2Unit: cut.cutDim2Unit,
                qtyPerUnit: p.qtyPerUnit,
                unit: p.unit,
                scaleMode: p.scaleMode || 'fixed',
              };
            })
          : [createEmptyPartDraft()],
    });
    setShowEditorModal(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!canManageMaterials(session.role)) {
      onDenied('Access Denied: Only Admin accounts can save material templates.');
      return;
    }

    const base1 = draft.baseDim1 && draft.baseDim1 > 0 ? draft.baseDim1 : undefined;
    const base1Unit: MeasurementUnit = draft.baseDim1Unit || 'ft';
    const base2 = draft.baseDim2 && draft.baseDim2 > 0 ? draft.baseDim2 : undefined;
    const base2Unit: MeasurementUnit = draft.baseDim2Unit || 'ft';

    const composedStandardSize = formatBaseSizeLabel(
      base1,
      base1Unit,
      base2,
      base2Unit,
      draft.standardSize
    );

    const validParts: MaterialPartDraft[] = draft.parts
      .filter((p) => p.partName.trim().length > 0 && p.materialName.trim().length > 0)
      .map((p) => {
        const c1 = p.cutDim1 && p.cutDim1 > 0 ? p.cutDim1 : undefined;
        const c1Unit: MeasurementUnit = p.cutDim1Unit || 'ft';
        const c2 = p.cutDim2 && p.cutDim2 > 0 ? p.cutDim2 : undefined;
        const c2Unit: MeasurementUnit = p.cutDim2Unit || 'mm';
        const composedCutSpec = formatCutSize(c1, c1Unit, c2, c2Unit, p.sizeSpec);
        return {
          ...p,
          cutDim1: c1,
          cutDim1Unit: c1Unit,
          cutDim2: c2,
          cutDim2Unit: c2Unit,
          sizeSpec: composedCutSpec,
        };
      });

    if (!draft.itemName.trim() || !composedStandardSize || validParts.length === 0) {
      return;
    }

    const payloadDraft: MaterialTemplateDraft = {
      ...draft,
      standardSize: composedStandardSize,
      baseDim1: base1,
      baseDim1Unit: base1Unit,
      baseDim2: base2,
      baseDim2Unit: base2Unit,
      dimUnit: base1Unit,
      parts: validParts,
    };

    const targetEditId = editingTemplateId || undefined;
    const existingPartIds = targetEditId
      ? (partsByTemplateId.get(targetEditId) || []).map((p) => p.id)
      : [];
    const itemNameClean = draft.itemName.trim();

    // Close modal immediately on save
    setShowEditorModal(false);
    setEditingTemplateId(null);
    setSaving(true);
    try {
      const savedId = await saveMaterialTemplateWithParts(
        uid,
        payloadDraft,
        targetEditId,
        existingPartIds
      );
      setSelectedTemplateId(savedId);
      onSuccess(
        targetEditId
          ? `Updated "${itemNameClean}" material specs.`
          : `Saved "${itemNameClean}" with ${validParts.length} part material(s).`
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
      `Base Size: ${baseSizeLabel}`,
      ...(isCustomSizeActive ? [`Custom Size: ${customSizeLabel}`] : []),
      `Quantity: × ${multiplierQty}`,
      '',
      `PART-WISE BREAKDOWN (× ${multiplierQty}):`,
      ...computedScaledParts.map(({ part, effectiveScaleMode, scaledCutLabel, scaledPerUnit, scaledTotal }) => {
        const roleLabel = getRoleMeta(effectiveScaleMode).label;
        const cutSegment = scaledCutLabel ? ` · ${scaledCutLabel}` : '';
        return `- ${part.partName} (${roleLabel}) | ${part.materialName}${cutSegment} — ${formatNum(scaledPerUnit)} ${part.unit}/unit → ${formatNum(scaledTotal)} ${part.unit}`;
      }),
      '',
      `TOTAL MATERIALS REQUIRED:`,
      ...singleConsolidated.map(
        (row) => `- ${row.materialName}: ${formatNum(row.grandTotal)} ${row.unit}`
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
        ({ template, qty }) => `- ${template.itemName} (${template.standardSize}) × ${qty}`
      ),
      '',
      `TOTAL COMBINED MATERIALS:`,
      ...batchConsolidated.map(
        (row) => `- ${row.materialName}: ${formatNum(row.grandTotal)} ${row.unit}`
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
            className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200/80 bg-white/80 backdrop-blur-md hover:bg-white/95 hover:border-[#0F766E]/60 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center text-[#0F172A] cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] truncate">
              Material Calculator
            </h1>
            <p className="text-xs text-[#475569] truncate mt-0.5">
              Admin Only · Save standard furniture sizes &amp; calculate part-wise materials
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="min-h-[44px] px-4 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.12)] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Save Furniture Item
        </button>
      </div>

      {/* Mode Switcher: Single Item Calculator vs Multi-Item Batch */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="inline-flex items-center gap-1 p-1 bg-white/75 backdrop-blur-md border border-slate-200/80 rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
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
        <div className="bg-white/85 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl p-8 sm:p-10 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
          <div className="w-12 h-12 rounded-lg bg-[#CCFBF1]/90 border border-[#99F6E4] text-[#0F766E] flex items-center justify-center mx-auto mb-4">
            <Calculator className="w-6 h-6" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#0F172A]">
            Save Your Regular Furniture Items
          </h2>
          <p className="text-sm text-[#475569] max-w-lg mx-auto mt-2 leading-relaxed">
            Store standard dimensions and per-unit part cut sizes with clear units (ft, inch, mm).
            Scale to any custom size or order quantity without altering your saved specifications.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="min-h-[44px] px-5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold flex items-center gap-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.12)] cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create Blank Item
            </button>
            {STARTER_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => openCreateModal(preset.draft)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200/80 bg-white/80 hover:bg-[#CCFBF1]/60 hover:border-[#0F766E]/60 text-[#0F172A] text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap transition-colors"
              >
                + {preset.label}
              </button>
            ))}
          </div>
        </div>
      ) : mode === 'single' ? (
        /* SINGLE ITEM MODE: Saved Items Catalog + Clean Custom Size & Breakdown */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Saved Regular Furniture Items */}
          <div className="lg:col-span-4 bg-white/80 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            <div className="relative mb-3">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved furniture..."
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200/80 bg-white/75 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            <div className="space-y-1.5 max-h-[540px] overflow-y-auto pr-0.5">
              {filteredTemplates.length === 0 ? (
                <p className="text-xs text-[#475569] text-center py-6">
                  No saved items match &ldquo;{search}&rdquo;.
                </p>
              ) : (
                filteredTemplates.map((tpl) => {
                  const tplParts = partsByTemplateId.get(tpl.id) || [];
                  const tplBase = getTemplateBaseDimensions(tpl);
                  const tplSizeText = formatBaseSizeLabel(
                    tplBase.baseDim1,
                    tplBase.baseDim1Unit,
                    tplBase.baseDim2,
                    tplBase.baseDim2Unit,
                    tpl.standardSize
                  );
                  const isActive = activeTemplate?.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`w-full text-left px-3.5 py-3 rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F0FDFA]/90 border-[#0F766E]'
                          : 'bg-white/65 border-transparent hover:bg-white/95 hover:border-slate-200/90'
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
                        {tplSizeText}
                        {tpl.category ? ` · ${tpl.category}` : ''}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Workspace: Quantity + Custom Size + Part-Wise & Total Materials */}
          <div className="lg:col-span-8 space-y-4">
            {activeTemplate && (
              <>
                {/* Item Spec Header, Quantity Multiplier & Custom Size Controls */}
                <div className="bg-white/85 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200/75">
                    <div className="min-w-0">
                      <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] break-words">
                        {activeTemplate.itemName}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-[#475569]">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#334155] tabular-nums">
                          <Ruler className="w-3.5 h-3.5 text-[#0F766E]" />
                          Base: {baseSizeLabel}
                        </span>
                        {activeTemplate.category && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{activeTemplate.category}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {activeParts.length} part{activeParts.length === 1 ? '' : 's'}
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
                        className="min-h-[38px] px-3 rounded-lg border border-slate-200/80 bg-white/80 hover:bg-white hover:border-[#0F766E]/60 text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#0F766E]" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(activeTemplate)}
                        aria-label={`Delete ${activeTemplate.itemName}`}
                        className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200/80 bg-white/80 hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#64748B] hover:text-[#B91C1C] flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Order Quantity Multiplier */}
                  <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-[#334155]">Order Quantity</p>
                      <p className="text-xs text-[#475569] mt-0.5">
                        Multiplies every part &amp; total material required
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-lg border border-slate-200/80 bg-slate-50/75 p-0.5">
                        <button
                          type="button"
                          onClick={() => setMultiplierQty((q) => Math.max(1, q - 1))}
                          aria-label="Decrease quantity"
                          className="w-9 h-9 rounded-md hover:bg-white text-[#0F172A] flex items-center justify-center cursor-pointer transition-colors"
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
                            className="w-16 h-9 text-center font-mono text-base font-bold text-[#0F172A] bg-white rounded-md border border-slate-200/80 tabular-nums focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setMultiplierQty((q) => Math.min(10000, q + 1))}
                          aria-label="Increase quantity"
                          className="w-9 h-9 rounded-md hover:bg-white text-[#0F172A] flex items-center justify-center cursor-pointer transition-colors"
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
                                : 'bg-slate-100/80 border border-slate-200/70 text-[#334155] hover:bg-slate-200/80'
                            }`}
                          >
                            ×{q}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Custom Size Scaling (Clean Measurement + Explicit Unit Dropdown) */}
                  <div className="mt-4 pt-4 border-t border-slate-200/75">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F766E]" />
                        <p className="text-xs font-bold text-[#334155]">Custom Size Scaling</p>
                        <span className="text-xs text-[#64748B]">· Saved specs stay unchanged</span>
                      </div>

                      {(isCustomSizeActive || hasScaleOverrides) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomDim1Input(formatNum(activeBaseDims.baseDim1));
                            setCustomDim1Unit(activeBaseDims.baseDim1Unit);
                            setCustomDim2Input(formatNum(activeBaseDims.baseDim2));
                            setCustomDim2Unit(activeBaseDims.baseDim2Unit);
                            setPartScaleOverrides({});
                          }}
                          className="h-8 px-2.5 rounded-lg border border-slate-200/80 bg-white/80 hover:bg-white text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#0F766E]" />
                          Reset to Base
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Custom Length (Front/Back)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="any"
                            min={0.01}
                            max={100000}
                            value={customDim1Input}
                            onChange={(e) => setCustomDim1Input(e.target.value)}
                            placeholder={formatNum(activeBaseDims.baseDim1)}
                            className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200/90 bg-white/80 font-mono text-sm font-bold text-[#0F172A] tabular-nums focus:outline-none focus:bg-white focus:border-[#0F766E]"
                          />
                          <select
                            value={customDim1Unit}
                            aria-label="Custom Length Unit"
                            onChange={(e) => setCustomDim1Unit(e.target.value as MeasurementUnit)}
                            className="h-10 px-2.5 rounded-lg border border-slate-200/90 bg-white font-mono text-xs font-bold text-[#334155] cursor-pointer focus:outline-none focus:border-[#0F766E]"
                          >
                            {MEASUREMENT_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Custom Width / Depth (Side)
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="any"
                            min={0.01}
                            max={100000}
                            value={customDim2Input}
                            onChange={(e) => setCustomDim2Input(e.target.value)}
                            placeholder={formatNum(activeBaseDims.baseDim2)}
                            className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200/90 bg-white/80 font-mono text-sm font-bold text-[#0F172A] tabular-nums focus:outline-none focus:bg-white focus:border-[#0F766E]"
                          />
                          <select
                            value={customDim2Unit}
                            aria-label="Custom Width Unit"
                            onChange={(e) => setCustomDim2Unit(e.target.value as MeasurementUnit)}
                            className="h-10 px-2.5 rounded-lg border border-slate-200/90 bg-white font-mono text-xs font-bold text-[#334155] cursor-pointer focus:outline-none focus:border-[#0F766E]"
                          >
                            {MEASUREMENT_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Part-Wise Material Breakdown Table */}
                <div className="bg-white/85 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
                  <div className="px-5 py-3.5 border-b border-slate-200/75 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#0F172A]">
                        Part-Wise Material Breakdown (×{' '}
                        <span className="font-mono tabular-nums">{multiplierQty}</span>)
                      </h3>
                      {isCustomSizeActive && (
                        <p className="text-xs font-mono font-semibold text-[#0F766E] mt-0.5 tabular-nums">
                          Custom Size: {customSizeLabel}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopySingleSummary}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200/80 bg-white/85 hover:bg-white text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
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
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200/80 bg-white/85 hover:bg-white text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#0F766E]" />
                        Print
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200/75 text-[11px] font-bold text-[#475569] bg-slate-50/60">
                          <th className="py-3 px-4">Part</th>
                          <th className="py-3 px-3">Material</th>
                          <th className="py-3 px-3">Role</th>
                          <th className="py-3 px-3 whitespace-nowrap">
                            {isCustomSizeActive ? 'New Cut Size' : 'Cut Size'}
                          </th>
                          <th className="py-3 px-3 text-right whitespace-nowrap">Per Unit</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap text-[#0F766E]">
                            Total (× {multiplierQty})
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/75 text-sm">
                        {computedScaledParts.map((row) => {
                          const {
                            part,
                            effectiveScaleMode,
                            baseCutLabel,
                            scaledCutLabel,
                            cutSizeChanged,
                            scaledPerUnit,
                            qtyChanged,
                            scaledTotal,
                          } = row;
                          const roleMeta = getRoleMeta(effectiveScaleMode);
                          return (
                            <tr key={part.id} className="hover:bg-white/70 transition-colors">
                              <td className="py-3.5 px-4 font-semibold text-[#0F172A]">
                                {part.partName}
                              </td>
                              <td className="py-3.5 px-3 text-[#334155]">{part.materialName}</td>
                              <td className="py-3.5 px-3">
                                <select
                                  value={effectiveScaleMode}
                                  aria-label={`Part role for ${part.partName}`}
                                  onChange={(e) => {
                                    const nextMode = e.target.value as MaterialScaleMode;
                                    setPartScaleOverrides((prev) => {
                                      const next = { ...prev };
                                      if (nextMode === (part.scaleMode || 'fixed')) {
                                        delete next[part.id];
                                      } else {
                                        next[part.id] = nextMode;
                                      }
                                      return next;
                                    });
                                  }}
                                  className={`h-7 px-2 rounded-md border text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 ${roleMeta.badgeClass}`}
                                >
                                  {ROLE_OPTIONS.map((opt) => (
                                    <option
                                      key={opt.value}
                                      value={opt.value}
                                      className="bg-white text-[#0F172A]"
                                    >
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-3.5 px-3 font-mono text-xs tabular-nums whitespace-nowrap">
                                <span
                                  className={
                                    cutSizeChanged
                                      ? 'font-bold text-[#0F766E]'
                                      : 'font-medium text-[#334155]'
                                  }
                                >
                                  {scaledCutLabel || '—'}
                                </span>
                                {cutSizeChanged && baseCutLabel && (
                                  <p className="text-[11px] text-[#94A3B8] mt-0.5">
                                    Base: {baseCutLabel}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                                <span
                                  className={
                                    qtyChanged
                                      ? 'font-bold text-[#0F766E]'
                                      : 'font-medium text-[#475569]'
                                  }
                                >
                                  {formatNum(scaledPerUnit)} {part.unit}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono text-sm font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                                {formatNum(scaledTotal)}{' '}
                                <span className="text-xs font-semibold text-[#0F766E]">
                                  {part.unit}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Consolidated Total Materials Summary */}
                <div className="bg-white/85 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/75">
                    <div>
                      <h3 className="text-base font-bold text-[#0F172A]">
                        Total Materials Required (×{' '}
                        <span className="font-mono tabular-nums">{multiplierQty}</span>)
                      </h3>
                      <p className="text-xs text-[#475569] mt-0.5">
                        {isCustomSizeActive
                          ? `For custom size ${customSizeLabel}`
                          : 'Combined totals grouped by material & unit'}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#0F766E] tabular-nums">
                      {singleConsolidated.length} material
                      {singleConsolidated.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200/75 mt-1">
                    {singleConsolidated.map((row) => (
                      <div
                        key={row.key}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0F172A]">{row.materialName}</p>
                          <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
                            {row.breakdown.join(' · ')}
                          </p>
                        </div>
                        <div className="text-left sm:text-right shrink-0">
                          <p className="font-mono text-lg font-bold text-[#0F766E] tabular-nums leading-none">
                            {formatNum(row.grandTotal)}{' '}
                            <span className="text-xs font-semibold text-[#475569]">{row.unit}</span>
                          </p>
                          <p className="font-mono text-[11px] text-[#64748B] tabular-nums mt-1">
                            {formatNum(row.perUnitTotal)} {row.unit} / unit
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
          <div className="lg:col-span-5 bg-white/80 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/75">
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">Select Batch Quantities</h2>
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
                const tplBase = getTemplateBaseDimensions(tpl);
                const tplSizeText = formatBaseSizeLabel(
                  tplBase.baseDim1,
                  tplBase.baseDim1Unit,
                  tplBase.baseDim2,
                  tplBase.baseDim2Unit,
                  tpl.standardSize
                );
                return (
                  <div
                    key={tpl.id}
                    className={`p-3 rounded-lg border flex items-center justify-between gap-3 transition-colors ${
                      qty > 0
                        ? 'bg-[#F0FDFA]/90 border-[#0F766E]'
                        : 'bg-white/70 border-slate-200/75'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F172A] truncate">{tpl.itemName}</p>
                      <p className="text-xs text-[#475569] truncate mt-0.5">{tplSizeText}</p>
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
                        className="w-8 h-8 rounded-lg border border-slate-200/90 bg-white hover:bg-[#CCFBF1]/60 flex items-center justify-center text-[#0F172A] cursor-pointer"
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
                        className="w-12 h-8 text-center font-mono text-sm font-bold text-[#0F172A] bg-white rounded-lg border border-slate-200/90 tabular-nums focus:outline-none focus:border-[#0F766E]"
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
                        className="w-8 h-8 rounded-lg border border-slate-200/90 bg-white hover:bg-[#CCFBF1]/60 flex items-center justify-center text-[#0F172A] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white/85 backdrop-blur-md border border-slate-200/80 ring-1 ring-inset ring-white/60 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_24px_-16px_rgba(15,23,42,0.12)]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-slate-200/75">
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
                  className="min-h-[36px] px-3 rounded-lg border border-slate-200/80 bg-white/85 hover:bg-white text-xs font-semibold text-[#334155] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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
              <div className="divide-y divide-slate-200/75 mt-2">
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
                      {formatNum(row.grandTotal)}{' '}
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
            className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-inset ring-white/70 rounded-xl shadow-2xl overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-[#0F172A]">
                  {editingTemplateId ? 'Edit Furniture Material Spec' : 'Save Furniture Item'}
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Set base size and per-unit part cut sizes with explicit units (ft, inch, mm)
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowEditorModal(false)}
                aria-label="Close modal"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-slate-200/75 hover:text-[#0F172A] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-5">
              {/* Quick Preset Loader (when creating new) */}
              {!editingTemplateId && (
                <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-200/75">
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
                      className="h-8 px-3 rounded-lg border border-slate-200/90 bg-slate-50/80 hover:bg-[#CCFBF1]/60 hover:border-[#0F766E] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Furniture Item Name & Category */}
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
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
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
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                  <datalist id="material-category-list">
                    {CATEGORY_PRESETS.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Base Size (Explicit Numeric Inputs + ft / inch / mm Dropdowns) */}
              <div className="p-4 rounded-lg border border-slate-200/80 bg-slate-50/75 space-y-3">
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">Base Size *</p>
                  <p className="text-[11px] text-[#475569] mt-0.5">
                    Standard dimensions of 1 unit — used as the reference when scaling to custom sizes
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      Base Length (Front/Back) *
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="any"
                        min={0.01}
                        max={100000}
                        required
                        value={draft.baseDim1 ?? ''}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setDraft((prev) => ({
                            ...prev,
                            baseDim1: Number.isFinite(val) && val > 0 ? val : undefined,
                          }));
                        }}
                        placeholder="e.g., 6"
                        className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white font-mono text-sm font-semibold text-[#0F172A] tabular-nums focus:outline-none focus:border-[#0F766E]"
                      />
                      <select
                        value={draft.baseDim1Unit || 'ft'}
                        aria-label="Base Length Unit"
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            baseDim1Unit: e.target.value as MeasurementUnit,
                          }))
                        }
                        className="h-10 px-2.5 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs font-bold text-[#334155] cursor-pointer focus:outline-none focus:border-[#0F766E]"
                      >
                        {MEASUREMENT_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      Base Width / Depth (Side) *
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="any"
                        min={0.01}
                        max={100000}
                        required
                        value={draft.baseDim2 ?? ''}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setDraft((prev) => ({
                            ...prev,
                            baseDim2: Number.isFinite(val) && val > 0 ? val : undefined,
                          }));
                        }}
                        placeholder="e.g., 4"
                        className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white font-mono text-sm font-semibold text-[#0F172A] tabular-nums focus:outline-none focus:border-[#0F766E]"
                      />
                      <select
                        value={draft.baseDim2Unit || 'ft'}
                        aria-label="Base Width Unit"
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            baseDim2Unit: e.target.value as MeasurementUnit,
                          }))
                        }
                        className="h-10 px-2.5 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs font-bold text-[#334155] cursor-pointer focus:outline-none focus:border-[#0F766E]"
                      >
                        {MEASUREMENT_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Notes */}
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
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-200/90 bg-slate-50/75 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>

              {/* Per-Unit Part-Wise Materials Builder */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#334155]">
                    Per-Unit Part Materials ({draft.parts.length}) *
                  </label>
                  <span className="text-[11px] text-[#64748B]">
                    Enter cut size with units &amp; qty for 1 unit
                  </span>
                </div>

                <div className="space-y-3">
                  {draft.parts.map((part, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-lg border border-slate-200/80 bg-slate-50/75 space-y-3"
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

                      {/* Row 1: Part Name, Material, Role */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Part Name *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={100}
                            value={part.partName}
                            onChange={(e) => updateDraftPart(idx, { partName: e.target.value })}
                            placeholder="e.g., Front Patti, Leg Wood"
                            className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
                          />
                        </div>

                        <div className="sm:col-span-5">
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
                            Role *
                          </label>
                          <select
                            value={part.scaleMode || 'fixed'}
                            onChange={(e) =>
                              updateDraftPart(idx, {
                                scaleMode: e.target.value as MaterialScaleMode,
                              })
                            }
                            className="w-full h-10 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Row 2: Cut Length (+ unit), Cut Width/Thickness (+ unit), Qty, Qty Unit */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Cut Length
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="any"
                              min={0.01}
                              max={100000}
                              value={part.cutDim1 ?? ''}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                updateDraftPart(idx, {
                                  cutDim1: Number.isFinite(val) && val > 0 ? val : undefined,
                                });
                              }}
                              placeholder="e.g., 5.8"
                              className="flex-1 min-w-0 h-10 px-2.5 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs font-semibold text-[#0F172A] tabular-nums focus:outline-none focus:border-[#0F766E]"
                            />
                            <select
                              value={part.cutDim1Unit || 'ft'}
                              aria-label={`Part ${idx + 1} Cut Length Unit`}
                              onChange={(e) =>
                                updateDraftPart(idx, {
                                  cutDim1Unit: e.target.value as MeasurementUnit,
                                })
                              }
                              className="h-10 px-2 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs font-bold text-[#334155] cursor-pointer focus:outline-none focus:border-[#0F766E]"
                            >
                              {MEASUREMENT_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                            Width / Thickness
                          </label>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="any"
                              min={0.01}
                              max={100000}
                              value={part.cutDim2 ?? ''}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                updateDraftPart(idx, {
                                  cutDim2: Number.isFinite(val) && val > 0 ? val : undefined,
                                });
                              }}
                              placeholder="e.g., 200"
                              className="flex-1 min-w-0 h-10 px-2.5 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs font-semibold text-[#0F172A] tabular-nums focus:outline-none focus:border-[#0F766E]"
                            />
                            <select
                              value={part.cutDim2Unit || 'mm'}
                              aria-label={`Part ${idx + 1} Width or Thickness Unit`}
                              onChange={(e) =>
                                updateDraftPart(idx, {
                                  cutDim2Unit: e.target.value as MeasurementUnit,
                                })
                              }
                              className="h-10 px-2 rounded-lg border border-[#CBD5E1] bg-white font-mono text-xs font-bold text-[#334155] cursor-pointer focus:outline-none focus:border-[#0F766E]"
                            >
                              {MEASUREMENT_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="sm:col-span-2">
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
                            placeholder="pcs, sq.ft"
                            className="w-full h-10 px-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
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
                  className="w-full min-h-[42px] rounded-lg border border-dashed border-slate-300 hover:border-[#0F766E] bg-slate-50/75 hover:bg-[#CCFBF1]/50 text-[#0F766E] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Another Part Material
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-4 border-t border-slate-200/75 bg-slate-50/80 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowEditorModal(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-200/90 bg-white hover:bg-slate-100 text-sm font-semibold text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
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
