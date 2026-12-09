import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Printer,
  X,
  Tag,
  Download,
  Loader2,
  Check,
  Eye,
  EyeOff,
  Layers,
  Ruler,
} from 'lucide-react';
import {
  buildFabricSummary,
  type OrderItem,
  type SubOrderItem,
} from '../types';
import { Code128Barcode, encodeCode128B, QrCodeImage } from '../utils/codes';

const SWARAJ_BRAND_LOGO_URL = `${import.meta.env.BASE_URL}assets/aistudio/Gemini_Generated_Image_gwifdggwifdggwif_94daf1de.png`;

export interface StickerPreviewModalProps {
  order: OrderItem;
  items: SubOrderItem[];
  onClose: () => void;
}

type StickerSizeId = '4x6' | 'a4' | 'custom';

interface StickerSizeConfig {
  id: StickerSizeId;
  label: string;
  sublabel: string;
  filenameTag: string;
  widthMm: number;
  heightMm: number;
  pageCssSize: string;
  pageCssMargin: string;
  printClass: string;
  previewCardClass: string;
  previewWidthClass: string;
  canvasW: number;
  canvasH: number;
  pad: number;
  innerPad: number;
  frameRadius: number;
  frameStroke: number;
  // Layout geometry (px at canvas resolution)
  brandMarkSize: number;
  brandFontSize: number;
  brandOrderFontSize: number;
  headerBandH: number;
  summaryGapTop: number;
  qrBoxSize: number;
  orderTitleFontSize: number;
  customerFontSize: number;
  customerLineHeight: number;
  customerMaxLines: number;
  metaBoxH: number;
  metaFontSize: number;
  itemsSectionGapTop: number;
  itemsLabelFontSize: number;
  itemsHeaderH: number;
  itemsBoxPadY: number;
  rowBaseH: number;
  rowSpecH: number;
  rowFabricH: number;
  rowTitleFontSize: number;
  rowCodeFontSize: number;
  rowDetailFontSize: number;
  barcodeGapTop: number;
  barcodeHeight: number;
  barcodeLabelFontSize: number;
  barcodeSectionH: number;
  // Preview component sizing
  previewQrSize: number;
  previewBarcodeHeight: number;
  compact: boolean;
}

const PRESET_4X6: StickerSizeConfig = {
  id: '4x6',
  label: '4 × 6 in',
  sublabel: '100 × 150 mm',
  filenameTag: '4x6',
  widthMm: 100,
  heightMm: 150,
  pageCssSize: '100mm 150mm',
  pageCssMargin: '3mm',
  printClass: 'sticker-print-4x6',
  previewCardClass: 'w-full max-w-[400px] min-h-[600px]',
  previewWidthClass: 'w-full max-w-[400px]',
  canvasW: 1200,
  canvasH: 1800,
  pad: 26,
  innerPad: 32,
  frameRadius: 22,
  frameStroke: 4,
  brandMarkSize: 44,
  brandFontSize: 28,
  brandOrderFontSize: 24,
  headerBandH: 56,
  summaryGapTop: 22,
  qrBoxSize: 236,
  orderTitleFontSize: 54,
  customerFontSize: 28,
  customerLineHeight: 35,
  customerMaxLines: 2,
  metaBoxH: 54,
  metaFontSize: 22,
  itemsSectionGapTop: 22,
  itemsLabelFontSize: 20,
  itemsHeaderH: 34,
  itemsBoxPadY: 10,
  rowBaseH: 58,
  rowSpecH: 32,
  rowFabricH: 32,
  rowTitleFontSize: 28,
  rowCodeFontSize: 25,
  rowDetailFontSize: 23,
  barcodeGapTop: 22,
  barcodeHeight: 88,
  barcodeLabelFontSize: 26,
  barcodeSectionH: 144,
  previewQrSize: 82,
  previewBarcodeHeight: 36,
  compact: false,
};

const PRESET_A4: StickerSizeConfig = {
  id: 'a4',
  label: 'A4',
  sublabel: '210 × 297 mm',
  filenameTag: 'A4',
  widthMm: 210,
  heightMm: 297,
  pageCssSize: 'A4 portrait',
  pageCssMargin: '10mm',
  printClass: 'sticker-print-a4',
  previewCardClass: 'w-full max-w-[540px] min-h-[760px]',
  previewWidthClass: 'w-full max-w-[540px]',
  canvasW: 1654,
  canvasH: 2339,
  pad: 42,
  innerPad: 48,
  frameRadius: 24,
  frameStroke: 4,
  brandMarkSize: 52,
  brandFontSize: 32,
  brandOrderFontSize: 28,
  headerBandH: 66,
  summaryGapTop: 28,
  qrBoxSize: 264,
  orderTitleFontSize: 62,
  customerFontSize: 30,
  customerLineHeight: 38,
  customerMaxLines: 2,
  metaBoxH: 60,
  metaFontSize: 25,
  itemsSectionGapTop: 28,
  itemsLabelFontSize: 22,
  itemsHeaderH: 40,
  itemsBoxPadY: 14,
  rowBaseH: 62,
  rowSpecH: 34,
  rowFabricH: 34,
  rowTitleFontSize: 29,
  rowCodeFontSize: 27,
  rowDetailFontSize: 24,
  barcodeGapTop: 28,
  barcodeHeight: 102,
  barcodeLabelFontSize: 28,
  barcodeSectionH: 164,
  previewQrSize: 96,
  previewBarcodeHeight: 44,
  compact: false,
};

const CUSTOM_MIN_MM = 45;
const CUSTOM_MAX_W_MM = 300;
const CUSTOM_MAX_H_MM = 420;

function clampMm(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.round(Math.min(max, Math.max(min, value)));
}

function buildCustomStickerConfig(rawWidthMm: number, rawHeightMm: number): StickerSizeConfig {
  const widthMm = clampMm(rawWidthMm, CUSTOM_MIN_MM, CUSTOM_MAX_W_MM, 100);
  const heightMm = clampMm(rawHeightMm, CUSTOM_MIN_MM, CUSTOM_MAX_H_MM, 100);

  // Use 300 DPI (11.811 px/mm) for labels, scaling gracefully for very large custom sheets
  const pxPerMm = Math.min(11.811, 1800 / widthMm, 2400 / heightMm);
  const canvasW = Math.max(600, Math.round(widthMm * pxPerMm));
  const canvasH = Math.max(520, Math.round(heightMm * pxPerMm));

  const compact = heightMm < 115 || widthMm < 90;
  // Scale typography safely from canvas width with strict readable minimums
  const wScale = Math.min(1.25, Math.max(0.76, canvasW / 1200));
  const hScale = Math.min(1.15, Math.max(0.75, canvasH / 1100));
  const s = (n: number, minVal: number) => Math.max(minVal, Math.round(n * wScale));

  const qrBoxSize = Math.min(
    Math.max(132, Math.round(Math.min(canvasW * 0.21, canvasH * 0.22))),
    256
  );

  const marginMm = widthMm >= 160 && heightMm >= 160 ? 6 : 2.5;
  const barcodeHeight = Math.max(46, Math.min(96, Math.round(canvasH * 0.062)));
  const barcodeLabelFontSize = s(compact ? 22 : 25, 19);
  const barcodeSectionH = barcodeHeight + barcodeLabelFontSize + Math.round(28 * hScale);

  return {
    id: 'custom',
    label: 'Custom (mm)',
    sublabel: `${widthMm} × ${heightMm} mm`,
    filenameTag: `${widthMm}x${heightMm}mm`,
    widthMm,
    heightMm,
    pageCssSize: `${widthMm}mm ${heightMm}mm`,
    pageCssMargin: `${marginMm}mm`,
    printClass: 'sticker-print-custom',
    previewCardClass: 'w-full sticker-preview-custom',
    previewWidthClass: 'w-full sticker-preview-custom-width',
    canvasW,
    canvasH,
    pad: Math.max(16, Math.round(20 * wScale)),
    innerPad: Math.max(20, Math.round((compact ? 24 : 30) * wScale)),
    frameRadius: Math.max(14, Math.round(18 * wScale)),
    frameStroke: 4,
    brandMarkSize: s(compact ? 34 : 42, 28),
    brandFontSize: s(compact ? 23 : 27, 19),
    brandOrderFontSize: s(compact ? 20 : 23, 17),
    headerBandH: Math.max(38, Math.round((compact ? 42 : 52) * hScale)),
    summaryGapTop: Math.max(10, Math.round((compact ? 12 : 20) * hScale)),
    qrBoxSize,
    orderTitleFontSize: s(compact ? 40 : 50, 32),
    customerFontSize: s(compact ? 23 : 27, 19),
    customerLineHeight: s(compact ? 28 : 34, 24),
    customerMaxLines: compact ? 1 : 2,
    metaBoxH: Math.max(40, Math.round((compact ? 44 : 52) * hScale)),
    metaFontSize: s(compact ? 20 : 22, 17),
    itemsSectionGapTop: Math.max(10, Math.round((compact ? 12 : 20) * hScale)),
    itemsLabelFontSize: s(compact ? 17 : 19, 15),
    itemsHeaderH: Math.max(24, Math.round((compact ? 27 : 32) * hScale)),
    itemsBoxPadY: Math.max(6, Math.round((compact ? 8 : 10) * hScale)),
    rowBaseH: Math.max(44, Math.round((compact ? 48 : 56) * hScale)),
    rowSpecH: Math.max(26, Math.round((compact ? 28 : 31) * hScale)),
    rowFabricH: Math.max(26, Math.round((compact ? 28 : 31) * hScale)),
    rowTitleFontSize: s(compact ? 24 : 27, 20),
    rowCodeFontSize: s(compact ? 22 : 24, 18),
    rowDetailFontSize: s(compact ? 20 : 22, 17),
    barcodeGapTop: Math.max(10, Math.round((compact ? 12 : 20) * hScale)),
    barcodeHeight,
    barcodeLabelFontSize,
    barcodeSectionH,
    previewQrSize: compact ? 64 : 80,
    previewBarcodeHeight: compact ? 28 : 36,
    compact,
  };
}

const BRAND_INK = '#0F172A';
const BRAND_MUTED = '#475569';
const BRAND_ACCENT = '#B45309';
const BRAND_INDIGO = '#3730A3';
const BRAND_BORDER = '#CBD5E1';
const BRAND_SURFACE = '#F8FAFC';

interface PreparedItemRow {
  sub: SubOrderItem;
  specLine: string;
  fabricLine: string;
  height: number;
}

interface StickerPageData {
  pageNumber: number;
  totalPages: number;
  rows: PreparedItemRow[];
}

function buildStickerSpecLine(sub: SubOrderItem): string {
  const parts: string[] = [];
  if (sub.size?.trim()) parts.push(`Size: ${sub.size.trim()}`);
  if (sub.woodType?.trim()) parts.push(`Wood: ${sub.woodType.trim()}`);
  if (sub.polishSpec?.trim()) parts.push(`Polish: ${sub.polishSpec.trim()}`);
  return parts.join(' · ');
}

function buildStickerFabricLine(sub: SubOrderItem): string {
  const summary = buildFabricSummary(sub);
  return summary ? `Fabric: ${summary}` : '';
}

function computeItemsBoxBudget(cfg: StickerSizeConfig): number {
  const frameTop = cfg.pad;
  const frameBottom = cfg.canvasH - cfg.pad;
  const headerTopY = frameTop + cfg.innerPad * 0.75;
  const headerDividerY = headerTopY + cfg.headerBandH;
  const summaryTopY = headerDividerY + cfg.summaryGapTop;
  const itemsLabelY = summaryTopY + cfg.qrBoxSize + cfg.itemsSectionGapTop;
  const itemsBoxY = itemsLabelY + cfg.itemsHeaderH;
  const barcodeTopY = frameBottom - cfg.innerPad * 0.65 - cfg.barcodeSectionH;
  return Math.max(88, barcodeTopY - cfg.barcodeGapTop - itemsBoxY);
}

function paginateStickerItems(
  items: SubOrderItem[],
  cfg: StickerSizeConfig,
  showFabricDetails: boolean
): StickerPageData[] {
  const prepared: PreparedItemRow[] = items.map((sub) => {
    const specLine = buildStickerSpecLine(sub);
    const fabricLine = showFabricDetails ? buildStickerFabricLine(sub) : '';
    let height = cfg.rowBaseH;
    if (specLine) height += cfg.rowSpecH;
    if (fabricLine) height += cfg.rowFabricH;
    return { sub, specLine, fabricLine, height };
  });

  if (prepared.length === 0) {
    return [{ pageNumber: 1, totalPages: 1, rows: [] }];
  }

  const maxItemsHeight = computeItemsBoxBudget(cfg) - cfg.itemsBoxPadY * 2;
  const chunks: PreparedItemRow[][] = [];
  let current: PreparedItemRow[] = [];
  let usedHeight = 0;

  for (const row of prepared) {
    if (current.length > 0 && usedHeight + row.height > maxItemsHeight) {
      chunks.push(current);
      current = [row];
      usedHeight = row.height;
    } else {
      current.push(row);
      usedHeight += row.height;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks.map((rows, index) => ({
    pageNumber: index + 1,
    totalPages: chunks.length,
    rows,
  }));
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadBrandLogoImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = SWARAJ_BRAND_LOGO_URL;
  });
}

function drawBrandLogo(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  maxSize: number
): number {
  if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
    const ratio = logoImg.naturalWidth / logoImg.naturalHeight;
    let drawH = maxSize;
    let drawW = Math.round(drawH * ratio);
    if (drawW > maxSize) {
      drawW = maxSize;
      drawH = Math.round(drawW / ratio);
    }
    const offsetY = y + (maxSize - drawH) / 2;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(logoImg, x, offsetY, drawW, drawH);
    ctx.restore();
    return drawW;
  }

  // Fallback orange "S" badge if logo image fails to load
  ctx.save();
  drawRoundedRect(ctx, x, y, maxSize, maxSize, maxSize * 0.22);
  ctx.fillStyle = '#EA580C';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(maxSize * 0.66)}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('S', x + maxSize / 2, y + maxSize / 2 + 1);
  ctx.restore();
  return maxSize;
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = (text || '—').trim();
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let truncated = clean;
  while (truncated.length > 2 && ctx.measureText(`${truncated}…`).width > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return `${truncated.trimEnd()}…`;
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = (text || '—').trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) break;
      }
      current = word;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }

  lines.forEach((line, idx) => {
    const textLine =
      idx === maxLines - 1 ? truncateTextToWidth(ctx, line, maxWidth) : line;
    ctx.fillText(textLine, x, y + idx * lineHeight);
  });

  return y + Math.max(1, lines.length) * lineHeight;
}

async function renderStickerPageToCanvas(
  order: OrderItem,
  totalOrderItemsCount: number,
  totalOrderQty: number,
  page: StickerPageData,
  cfg: StickerSizeConfig
): Promise<HTMLCanvasElement> {
  const mainOrderCode = order.orderNo.trim() || order.id;

  const canvas = document.createElement('canvas');
  canvas.width = cfg.canvasW;
  canvas.height = cfg.canvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas context.');

  // Canvas white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cfg.canvasW, cfg.canvasH);

  // Outer sticker frame
  const frameX = cfg.pad;
  const frameY = cfg.pad;
  const frameW = cfg.canvasW - cfg.pad * 2;
  const frameH = cfg.canvasH - cfg.pad * 2;
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, cfg.frameRadius);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = BRAND_INK;
  ctx.lineWidth = cfg.frameStroke;
  ctx.stroke();

  const innerX = frameX + cfg.innerPad;
  const innerW = frameW - cfg.innerPad * 2;
  const headerTopY = frameY + cfg.innerPad * 0.75;
  const headerDividerY = headerTopY + cfg.headerBandH;

  // Top Brand Band
  const brandLogoImg = await loadBrandLogoImage();
  const renderedLogoW = drawBrandLogo(
    ctx,
    brandLogoImg,
    innerX,
    headerTopY + (cfg.headerBandH - cfg.brandMarkSize) / 2 - 4,
    cfg.brandMarkSize
  );
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = BRAND_INK;
  ctx.font = `800 ${cfg.brandFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(
    'SWARAJ FURNITURE',
    innerX + renderedLogoW + 12,
    headerTopY + (cfg.headerBandH - cfg.brandFontSize) / 2 - 4
  );

  // Top-right Order code + Page badge when multi-page
  ctx.textAlign = 'right';
  const topRightLabel =
    page.totalPages > 1
      ? `ORDER #${mainOrderCode}  ·  PAGE ${page.pageNumber}/${page.totalPages}`
      : `ORDER #${mainOrderCode}`;
  ctx.fillStyle = BRAND_INDIGO;
  ctx.font = `700 ${cfg.brandOrderFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.fillText(
    topRightLabel,
    innerX + innerW,
    headerTopY + (cfg.headerBandH - cfg.brandOrderFontSize) / 2 - 4
  );
  ctx.textAlign = 'left';

  ctx.strokeStyle = BRAND_INK;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(innerX, headerDividerY);
  ctx.lineTo(innerX + innerW, headerDividerY);
  ctx.stroke();

  // Main Order Summary (Left) + QR Code (Right)
  const summaryTopY = headerDividerY + cfg.summaryGapTop;
  const qrX = innerX + innerW - cfg.qrBoxSize;
  const leftW = Math.max(160, innerW - cfg.qrBoxSize - 24);

  drawRoundedRect(ctx, qrX, summaryTopY, cfg.qrBoxSize, cfg.qrBoxSize, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const qrLabelSize = Math.max(16, Math.round(cfg.qrBoxSize * 0.095));
  try {
    const qrDataUrl = await QRCode.toDataURL(mainOrderCode, {
      width: 360,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: BRAND_INK, light: '#FFFFFF' },
    });
    const qrImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = qrDataUrl;
    });
    if (qrImg) {
      const qrPadX = Math.round(cfg.qrBoxSize * 0.08);
      const qrImgSize = Math.max(40, cfg.qrBoxSize - qrPadX * 2 - qrLabelSize - 8);
      const qrOffsetX = qrX + (cfg.qrBoxSize - qrImgSize) / 2;
      ctx.drawImage(qrImg, qrOffsetX, summaryTopY + 10, qrImgSize, qrImgSize);
    }
  } catch {
    // Continue rendering sticker even if QR generation fails
  }

  ctx.fillStyle = BRAND_INK;
  ctx.font = `700 ${qrLabelSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(
    `#${mainOrderCode}`,
    qrX + cfg.qrBoxSize / 2,
    summaryTopY + cfg.qrBoxSize - qrLabelSize - 8
  );
  ctx.textAlign = 'left';

  // Left Details
  ctx.fillStyle = BRAND_INK;
  ctx.font = `800 ${cfg.orderTitleFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.fillText(
    truncateTextToWidth(ctx, `Order #${mainOrderCode}`, leftW),
    innerX,
    summaryTopY + 2
  );

  ctx.fillStyle = BRAND_MUTED;
  ctx.font = `600 ${cfg.customerFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const customerY = summaryTopY + cfg.orderTitleFontSize + 8;
  const afterCustomerY = drawWrappedLines(
    ctx,
    `Customer: ${order.customerName || '—'}`,
    innerX,
    customerY,
    leftW,
    cfg.customerLineHeight,
    cfg.customerMaxLines
  );

  // Target / Items / Total Qty Chip
  const chipY = Math.min(
    Math.max(afterCustomerY + 8, summaryTopY + cfg.qrBoxSize - cfg.metaBoxH),
    summaryTopY + cfg.qrBoxSize - cfg.metaBoxH
  );
  drawRoundedRect(ctx, innerX, chipY, leftW, cfg.metaBoxH, 12);
  ctx.fillStyle = BRAND_SURFACE;
  ctx.fill();
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = BRAND_INK;
  ctx.font = `700 ${cfg.metaFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  const metaSummary = `Target: ${order.targetDate || '—'}  |  Items: ${totalOrderItemsCount}  |  Qty: ${totalOrderQty}`;
  ctx.fillText(
    truncateTextToWidth(ctx, metaSummary, leftW - 24),
    innerX + 12,
    chipY + (cfg.metaBoxH - cfg.metaFontSize) / 2
  );

  // Items Section Header
  const itemsLabelY = summaryTopY + cfg.qrBoxSize + cfg.itemsSectionGapTop;
  const itemsBoxY = itemsLabelY + cfg.itemsHeaderH;
  const barcodeTopY = frameY + frameH - cfg.innerPad * 0.65 - cfg.barcodeSectionH;
  const itemsBoxH = Math.max(72, barcodeTopY - cfg.barcodeGapTop - itemsBoxY);

  ctx.fillStyle = BRAND_MUTED;
  ctx.font = `800 ${cfg.itemsLabelFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const itemsHeading =
    page.totalPages > 1
      ? `ORDER ITEMS · PAGE ${page.pageNumber}/${page.totalPages} (${page.rows.length} OF ${totalOrderItemsCount})`
      : `ORDER ITEMS (${totalOrderItemsCount} SUB-ORDER${totalOrderItemsCount === 1 ? '' : 'S'})`;
  ctx.fillText(itemsHeading, innerX, itemsLabelY + 4);

  ctx.textAlign = 'right';
  ctx.fillStyle = BRAND_ACCENT;
  ctx.font = `700 ${cfg.itemsLabelFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.fillText(`TOTAL QTY: ${totalOrderQty}`, innerX + innerW, itemsLabelY + 4);
  ctx.textAlign = 'left';

  // Items Box Container
  drawRoundedRect(ctx, innerX, itemsBoxY, innerW, itemsBoxH, 14);
  ctx.fillStyle = BRAND_SURFACE;
  ctx.fill();
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (page.rows.length === 0) {
    ctx.fillStyle = BRAND_MUTED;
    ctx.font = `600 ${cfg.rowTitleFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText('No sub-order items listed.', innerX + 18, itemsBoxY + 20);
  } else {
    let cursorY = itemsBoxY + cfg.itemsBoxPadY;
    page.rows.forEach(({ sub, specLine, fabricLine, height }, idx) => {
      if (idx > 0) {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(innerX + 14, cursorY);
        ctx.lineTo(innerX + innerW - 14, cursorY);
        ctx.stroke();
      }

      const qtyText = `(Qty: ${sub.quantity})`;
      ctx.font = `700 ${cfg.rowCodeFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      const qtyW = ctx.measureText(qtyText).width;
      const codePrefix = `${sub.subOrderCode}:`;
      const codeW = ctx.measureText(codePrefix).width;

      const rowTopPad = Math.round((cfg.rowBaseH - cfg.rowTitleFontSize) * 0.42);
      ctx.fillStyle = BRAND_INDIGO;
      ctx.fillText(codePrefix, innerX + 16, cursorY + rowTopPad + 2);

      const titleText = sub.productId?.trim()
        ? `[${sub.productId.trim()}] ${sub.itemName || '—'}`
        : sub.itemName || '—';
      const nameX = innerX + 16 + codeW + 10;
      const maxNameW = innerW - (nameX - innerX) - qtyW - 32;
      ctx.fillStyle = BRAND_INK;
      ctx.font = `700 ${cfg.rowTitleFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillText(
        truncateTextToWidth(ctx, titleText, Math.max(80, maxNameW)),
        nameX,
        cursorY + rowTopPad
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = BRAND_INK;
      ctx.font = `700 ${cfg.rowCodeFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.fillText(qtyText, innerX + innerW - 16, cursorY + rowTopPad + 2);
      ctx.textAlign = 'left';

      let detailY = cursorY + cfg.rowBaseH - 6;
      if (specLine) {
        ctx.fillStyle = BRAND_MUTED;
        ctx.font = `600 ${cfg.rowDetailFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(
          truncateTextToWidth(ctx, specLine, innerW - 36),
          innerX + 16,
          detailY
        );
        detailY += cfg.rowSpecH;
      }

      if (fabricLine) {
        ctx.fillStyle = BRAND_INDIGO;
        ctx.font = `600 ${cfg.rowDetailFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        ctx.fillText(
          truncateTextToWidth(ctx, fabricLine, innerW - 36),
          innerX + 16,
          detailY
        );
      }

      cursorY += height;
    });
  }

  // Dashed Divider + Scannable Code 128 Barcode Footer
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(innerX, barcodeTopY);
  ctx.lineTo(innerX + innerW, barcodeTopY);
  ctx.stroke();
  ctx.setLineDash([]);

  const encoded = encodeCode128B(mainOrderCode);
  const bw = Math.min(innerW - 48, Math.max(320, encoded.totalWidth * 5.6));
  const bx = innerX + (innerW - bw) / 2;
  const by = barcodeTopY + 12;
  const scaleX = bw / encoded.totalWidth;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(bx, by, bw, cfg.barcodeHeight);
  ctx.fillStyle = BRAND_INK;
  for (const bar of encoded.bars) {
    ctx.fillRect(bx + bar.x * scaleX, by, Math.max(1.5, bar.w * scaleX), cfg.barcodeHeight);
  }

  ctx.font = `700 ${cfg.barcodeLabelFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.fillStyle = BRAND_INK;
  const barcodeFooterText =
    page.totalPages > 1
      ? `${mainOrderCode}   ·   PAGE ${page.pageNumber}/${page.totalPages}`
      : mainOrderCode;
  ctx.fillText(barcodeFooterText, innerX + innerW / 2, by + cfg.barcodeHeight + 8);
  ctx.textAlign = 'left';

  return canvas;
}

function triggerCanvasPngDownload(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to export sticker image.'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      resolve();
    }, 'image/png');
  });
}

export function StickerPreviewModal({ order, items, onClose }: StickerPreviewModalProps) {
  const [selectedSize, setSelectedSize] = useState<StickerSizeId>('4x6');
  const [customWidthInput, setCustomWidthInput] = useState<string>('100');
  const [customHeightInput, setCustomHeightInput] = useState<string>('100');
  const [showFabricDetails, setShowFabricDetails] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [downloadingPage, setDownloadingPage] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const mainOrderCode = order.orderNo.trim() || order.id;
  const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  const activeConfig = useMemo<StickerSizeConfig>(() => {
    if (selectedSize === '4x6') return PRESET_4X6;
    if (selectedSize === 'a4') return PRESET_A4;
    const w = parseFloat(customWidthInput);
    const h = parseFloat(customHeightInput);
    return buildCustomStickerConfig(w, h);
  }, [selectedSize, customWidthInput, customHeightInput]);

  const hasAnyFabricInfo = useMemo(
    () => items.some((sub) => buildStickerFabricLine(sub).length > 0),
    [items]
  );

  const pages = useMemo(
    () => paginateStickerItems(items, activeConfig, showFabricDetails),
    [items, activeConfig, showFabricDetails]
  );

  useEffect(() => {
    document.body.classList.add('swaraj-sticker-modal-open');
    return () => {
      document.body.classList.remove('swaraj-sticker-modal-open');
    };
  }, []);

  // Inject exact @page dimensions and dynamic custom-mm sizing rules for Print and Screen Preview
  useEffect(() => {
    const styleId = 'swaraj-sticker-dynamic-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    const marginNum = parseFloat(activeConfig.pageCssMargin) || 3;
    const printW = Math.max(30, activeConfig.widthMm - marginNum * 2);
    const printH = Math.max(30, activeConfig.heightMm - marginNum * 2);
    const previewMaxW = Math.round(
      Math.min(540, Math.max(320, activeConfig.widthMm * 3.8))
    );
    const previewMinH = Math.round(
      Math.min(760, Math.max(260, (previewMaxW * activeConfig.heightMm) / activeConfig.widthMm))
    );

    styleEl.textContent = `
      .sticker-preview-custom-width {
        max-width: ${previewMaxW}px;
      }
      .sticker-preview-custom {
        max-width: ${previewMaxW}px;
        min-height: ${previewMinH}px;
      }
      @media print {
        @page {
          size: ${activeConfig.pageCssSize};
          margin: ${activeConfig.pageCssMargin};
        }
        .sticker-print-custom {
          width: ${printW}mm !important;
          height: ${printH}mm !important;
          max-width: none !important;
          min-height: 0 !important;
        }
      }
    `;

    return () => {
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();
    };
  }, [activeConfig]);

  useEffect(() => {
    if (!statusMsg) return;
    const timer = window.setTimeout(() => setStatusMsg(''), 3800);
    return () => window.clearTimeout(timer);
  }, [statusMsg]);

  const buildPageFilename = (page: StickerPageData) => {
    const safeOrderCode = mainOrderCode.replace(/[^a-zA-Z0-9_-]+/g, '-');
    if (page.totalPages > 1) {
      return `Swaraj-Sticker-Order-${safeOrderCode}-${activeConfig.filenameTag}-Page-${page.pageNumber}of${page.totalPages}.png`;
    }
    return `Swaraj-Sticker-Order-${safeOrderCode}-${activeConfig.filenameTag}.png`;
  };

  const handleDownloadSinglePagePng = async (page: StickerPageData) => {
    if (downloading || downloadingPage !== null) return;
    setDownloadingPage(page.pageNumber);
    setStatusMsg('');
    try {
      const canvas = await renderStickerPageToCanvas(
        order,
        items.length,
        totalQty,
        page,
        activeConfig
      );
      const filename = buildPageFilename(page);
      await triggerCanvasPngDownload(canvas, filename);
      setStatusMsg(`Saved ${filename}`);
    } catch {
      setStatusMsg('Unable to download sticker image.');
    } finally {
      setDownloadingPage(null);
    }
  };

  const handleDownloadAllPngs = async () => {
    if (downloading || downloadingPage !== null) return;
    setDownloading(true);
    setStatusMsg('');
    try {
      for (let i = 0; i < pages.length; i += 1) {
        const page = pages[i];
        const canvas = await renderStickerPageToCanvas(
          order,
          items.length,
          totalQty,
          page,
          activeConfig
        );
        const filename = buildPageFilename(page);
        await triggerCanvasPngDownload(canvas, filename);
        if (i < pages.length - 1) {
          await new Promise((r) => window.setTimeout(r, 220));
        }
      }
      setStatusMsg(
        pages.length > 1
          ? `Saved ${pages.length} sticker pages (${activeConfig.sublabel})`
          : `Saved ${buildPageFilename(pages[0])}`
      );
    } catch {
      setStatusMsg('Unable to download sticker image.');
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    try {
      window.print();
    } catch {
      setStatusMsg('Direct print is unavailable here. Use Download PNG instead.');
    }
  };

  const sizeOptions: { id: StickerSizeId; title: string; subtitle: string }[] = [
    { id: '4x6', title: '4 × 6 in', subtitle: '100 × 150 mm' },
    { id: 'a4', title: 'A4', subtitle: '210 × 297 mm' },
    {
      id: 'custom',
      title: 'Custom',
      subtitle: selectedSize === 'custom' ? `${activeConfig.widthMm} × ${activeConfig.heightMm} mm` : 'mm',
    },
  ];

  return (
    <div
      id="swaraj-sticker-print-root"
      className="fixed inset-0 z-[70] bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:static print:inset-auto print:bg-white print:p-0 print:block"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-[#EEF2F6] border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:bg-white print:border-0 print:rounded-none print:shadow-none print:block"
      >
        {/* Screen-Only Modal Toolbar */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#131C26] to-[#1E2D3D] text-[#F8FAFC] border-b border-[#2A3B4D] flex flex-wrap items-center justify-between gap-4 shrink-0 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <Tag className="w-4 h-4 text-[#E08A3C] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate font-mono tabular-nums">
                Sticker · Order #{mainOrderCode}
              </h3>
              <p className="text-xs text-[#94A3B8] truncate mt-0.5">
                {activeConfig.label} ({activeConfig.sublabel}) · {items.length} item
                {items.length === 1 ? '' : 's'} · {totalQty} total qty
                {pages.length > 1 ? ` · ${pages.length} pages` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadAllPngs}
              disabled={downloading || downloadingPage !== null}
              className="min-h-[40px] px-4 rounded-xl bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {downloading
                  ? 'Saving...'
                  : pages.length > 1
                    ? `Download ${pages.length} PNGs`
                    : 'Download PNG'}
              </span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#243447] hover:bg-[#2F435B] border border-[#384D65] text-[#F8FAFC] text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[#E08A3C]" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sticker preview"
              className="w-10 h-10 rounded-xl bg-[#243447] hover:bg-[#2F435B] text-[#F8FAFC] flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Screen-Only Size Selector, Custom (mm) Dimensions & Fabric Toggle */}
        <div className="px-5 sm:px-6 py-3.5 bg-white border-b border-[#CBD5E1] space-y-3 shrink-0 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex flex-wrap items-center gap-2.5"
              role="group"
              aria-label="Label print size"
            >
              {sizeOptions.map((opt) => {
                const isSelected = selectedSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedSize(opt.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-left transition-colors cursor-pointer flex items-baseline gap-2 ${
                      isSelected
                        ? 'bg-[#131C26] border-[#131C26] text-white shadow-xs'
                        : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#0F172A] hover:border-[#94A3B8] hover:bg-[#F1F5F9]'
                    }`}
                  >
                    <span className="text-xs font-bold">{opt.title}</span>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isSelected ? 'text-[#E08A3C]' : 'text-[#64748B]'
                      }`}
                    >
                      {opt.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasAnyFabricInfo && (
              <button
                type="button"
                onClick={() => setShowFabricDetails((prev) => !prev)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                  showFabricDetails
                    ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3] hover:bg-[#E0E7FF]'
                    : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                {showFabricDetails ? (
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Fabric Details: {showFabricDetails ? 'Shown' : 'Hidden'}</span>
              </button>
            )}
          </div>

          {selectedSize === 'custom' && (
            <div className="rounded-xl bg-[#F8FAFC] border border-[#CBD5E1] px-4 py-3 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <Ruler className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                  Custom Size
                </span>

                <label className="flex items-center gap-2 text-xs font-semibold text-[#475569]">
                  <span>Width</span>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      min={CUSTOM_MIN_MM}
                      max={CUSTOM_MAX_W_MM}
                      step={1}
                      value={customWidthInput}
                      onChange={(e) => setCustomWidthInput(e.target.value)}
                      onBlur={() =>
                        setCustomWidthInput(
                          String(
                            clampMm(
                              parseFloat(customWidthInput),
                              CUSTOM_MIN_MM,
                              CUSTOM_MAX_W_MM,
                              100
                            )
                          )
                        )
                      }
                      aria-label="Custom sticker width in millimeters"
                      className="w-24 min-h-[36px] pl-3 pr-9 rounded-lg border border-[#CBD5E1] bg-white focus:border-[#D97706] focus:outline-none text-xs font-mono font-bold tabular-nums text-[#0F172A]"
                    />
                    <span className="pointer-events-none absolute right-2.5 text-[11px] font-mono font-semibold text-[#64748B]">
                      mm
                    </span>
                  </div>
                </label>

                <span className="text-xs font-bold text-[#94A3B8]">×</span>

                <label className="flex items-center gap-2 text-xs font-semibold text-[#475569]">
                  <span>Height</span>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      min={CUSTOM_MIN_MM}
                      max={CUSTOM_MAX_H_MM}
                      step={1}
                      value={customHeightInput}
                      onChange={(e) => setCustomHeightInput(e.target.value)}
                      onBlur={() =>
                        setCustomHeightInput(
                          String(
                            clampMm(
                              parseFloat(customHeightInput),
                              CUSTOM_MIN_MM,
                              CUSTOM_MAX_H_MM,
                              100
                            )
                          )
                        )
                      }
                      aria-label="Custom sticker height in millimeters"
                      className="w-24 min-h-[36px] pl-3 pr-9 rounded-lg border border-[#CBD5E1] bg-white focus:border-[#D97706] focus:outline-none text-xs font-mono font-bold tabular-nums text-[#0F172A]"
                    />
                    <span className="pointer-events-none absolute right-2.5 text-[11px] font-mono font-semibold text-[#64748B]">
                      mm
                    </span>
                  </div>
                </label>
              </div>

              <span className="text-[11px] font-mono tabular-nums font-semibold text-[#64748B]">
                Range: {CUSTOM_MIN_MM}–{CUSTOM_MAX_W_MM} × {CUSTOM_MIN_MM}–{CUSTOM_MAX_H_MM} mm
              </span>
            </div>
          )}
        </div>

        {/* Auto-Pagination Info Banner (Screen-Only when split across multiple labels) */}
        {pages.length > 1 && (
          <div className="px-5 sm:px-6 py-2.5 bg-[#FEF3C7] text-[#92400E] border-b border-[#FDE68A] text-xs font-semibold flex flex-wrap items-center justify-between gap-2.5 shrink-0 print:hidden">
            <span className="inline-flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
              Split into {pages.length} readable {activeConfig.sublabel} sticker pages (Page 1/
              {pages.length} – {pages.length}/{pages.length}) so no item text is clipped.
            </span>
            {hasAnyFabricInfo && showFabricDetails && (
              <button
                type="button"
                onClick={() => setShowFabricDetails(false)}
                className="text-[11px] font-bold text-[#92400E] underline underline-offset-2 hover:text-[#78350F] cursor-pointer"
              >
                Hide fabric details to fit more
              </button>
            )}
          </div>
        )}

        {statusMsg && (
          <div className="px-5 sm:px-6 py-2.5 bg-[#DCFCE7] text-[#15803D] border-b border-[#BBF7D0] text-xs font-semibold flex items-center gap-2 shrink-0 print:hidden">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{statusMsg}</span>
          </div>
        )}

        {/* Sticker Pages Preview & Print Container */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 print:p-0 print:overflow-visible">
          <div className="flex flex-col items-center gap-6 print:block">
            {pages.map((page, pageIdx) => {
              const isLastPage = pageIdx === pages.length - 1;
              return (
                <div
                  key={page.pageNumber}
                  className={`w-full flex flex-col items-center print:block ${
                    !isLastPage ? 'print-page-break' : ''
                  }`}
                >
                  {/* Screen-Only Per-Page Header with Individual PNG Download when Multi-Page */}
                  {pages.length > 1 && (
                    <div
                      className={`${activeConfig.previewWidthClass} mb-2.5 flex items-center justify-between gap-3 print:hidden`}
                    >
                      <span className="text-xs font-bold font-mono tabular-nums text-[#475569]">
                        Page {page.pageNumber} of {page.totalPages} · {page.rows.length} item
                        {page.rows.length === 1 ? '' : 's'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDownloadSinglePagePng(page)}
                        disabled={downloading || downloadingPage !== null}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] hover:border-[#D97706] hover:text-[#B45309] text-[11px] font-bold text-[#0F172A] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {downloadingPage === page.pageNumber ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Download className="w-3 h-3" />
                        )}
                        <span>PNG Page {page.pageNumber}</span>
                      </button>
                    </div>
                  )}

                  {/* Actual Printable Sticker Page */}
                  <article
                    className={`${activeConfig.previewCardClass} ${activeConfig.printClass} sticker-print-card bg-white border-2 border-[#0F172A] rounded-xl text-[#0F172A] shadow-sm flex flex-col justify-between print:shadow-none print:rounded-md ${
                      activeConfig.compact ? 'p-3 sm:p-3.5' : 'p-4 sm:p-5'
                    }`}
                  >
                    <div>
                      {/* Top Brand Band */}
                      <div
                        className={`flex items-center justify-between gap-2 border-b-2 border-[#0F172A] ${
                          activeConfig.compact ? 'pb-1.5' : 'pb-2.5'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <img
                            src={SWARAJ_BRAND_LOGO_URL}
                            alt="Swaraj Furniture logo"
                            crossOrigin="anonymous"
                            className={`${
                              activeConfig.compact ? 'h-5 w-5' : 'h-6 w-6'
                            } object-contain shrink-0 mix-blend-multiply`}
                          />
                          <span
                            className={`${
                              activeConfig.compact ? 'text-[10px]' : 'text-xs'
                            } font-extrabold uppercase tracking-wider truncate`}
                          >
                            SWARAJ FURNITURE
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono font-bold tabular-nums">
                          <span
                            className={`${
                              activeConfig.compact ? 'text-[10px]' : 'text-xs'
                            } text-[#3730A3]`}
                          >
                            ORDER #{mainOrderCode}
                          </span>
                          {page.totalPages > 1 && (
                            <span
                              className={`px-1.5 py-0.5 rounded bg-[#EEF2FF] border border-[#C7D2FE] text-[#3730A3] ${
                                activeConfig.compact ? 'text-[9px]' : 'text-[10px]'
                              }`}
                            >
                              PAGE {page.pageNumber}/{page.totalPages}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Order Header Summary + QR Code */}
                      <div
                        className={`flex items-start justify-between gap-2.5 ${
                          activeConfig.compact ? 'py-2' : 'py-3'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p
                            className={`font-mono font-extrabold tracking-tight text-[#0F172A] tabular-nums leading-none truncate ${
                              activeConfig.compact ? 'text-lg' : 'text-2xl'
                            }`}
                          >
                            Order #{mainOrderCode}
                          </p>
                          <p
                            className={`font-semibold text-[#475569] ${
                              activeConfig.compact
                                ? 'text-[11px] truncate'
                                : 'text-xs sm:text-sm break-words'
                            }`}
                          >
                            Customer:{' '}
                            <span className="font-bold text-[#0F172A]">{order.customerName}</span>
                          </p>
                          <div
                            className={`rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono font-bold text-[#0F172A] tabular-nums ${
                              activeConfig.compact
                                ? 'px-2 py-1 text-[10px]'
                                : 'px-2.5 py-1.5 text-[11px]'
                            }`}
                          >
                            <span>Target: {order.targetDate || '—'}</span>
                            <span className="text-[#CBD5E1]">|</span>
                            <span>Items: {items.length}</span>
                            <span className="text-[#CBD5E1]">|</span>
                            <span>Qty: {totalQty}</span>
                          </div>
                        </div>

                        <div
                          className={`border border-[#CBD5E1] rounded-lg bg-white shrink-0 flex flex-col items-center ${
                            activeConfig.compact ? 'p-1' : 'p-1.5'
                          }`}
                        >
                          <QrCodeImage
                            value={mainOrderCode}
                            size={activeConfig.previewQrSize}
                          />
                          <span
                            className={`mt-0.5 font-mono font-bold text-[#0F172A] tabular-nums leading-none ${
                              activeConfig.compact ? 'text-[9px]' : 'text-[10px]'
                            }`}
                          >
                            #{mainOrderCode}
                          </span>
                        </div>
                      </div>

                      {/* Paginated Order Items Section */}
                      <div className={activeConfig.compact ? 'pb-2' : 'pb-3'}>
                        <div
                          className={`flex items-center justify-between font-bold uppercase tracking-wider text-[#475569] mb-1 ${
                            activeConfig.compact ? 'text-[9px]' : 'text-[10px]'
                          }`}
                        >
                          <span>
                            {page.totalPages > 1
                              ? `Order Items · Page ${page.pageNumber}/${page.totalPages} (${page.rows.length} of ${items.length})`
                              : `Order Items (${items.length} Sub-Order${items.length === 1 ? '' : 's'})`}
                          </span>
                          <span className="font-mono text-[#B45309] tabular-nums">
                            Total Qty: {totalQty}
                          </span>
                        </div>

                        <div className="rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] divide-y divide-[#E2E8F0]">
                          {page.rows.length === 0 ? (
                            <p className="px-3 py-2.5 text-xs text-[#64748B] text-center">
                              No sub-order items listed.
                            </p>
                          ) : (
                            page.rows.map(({ sub, specLine, fabricLine }) => (
                              <div
                                key={sub.id}
                                className={
                                  activeConfig.compact
                                    ? 'px-2 py-1.5 space-y-0.5'
                                    : 'px-2.5 py-2 space-y-0.5'
                                }
                              >
                                <div
                                  className={`flex items-center justify-between gap-2 ${
                                    activeConfig.compact ? 'text-[11px]' : 'text-xs'
                                  }`}
                                >
                                  <div className="min-w-0 flex items-baseline gap-1.5">
                                    <span className="font-mono font-bold text-[#3730A3] tabular-nums shrink-0">
                                      {sub.subOrderCode}:
                                    </span>
                                    {sub.productId?.trim() && (
                                      <span className="font-mono text-[10px] font-bold px-1 rounded bg-white border border-[#CBD5E1] text-[#0F172A] shrink-0">
                                        {sub.productId.trim()}
                                      </span>
                                    )}
                                    <span className="font-bold text-[#0F172A] truncate">
                                      {sub.itemName}
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-[#0F172A] tabular-nums shrink-0">
                                    (Qty: {sub.quantity})
                                  </span>
                                </div>
                                {specLine && (
                                  <p
                                    className={`font-semibold text-[#475569] truncate ${
                                      activeConfig.compact ? 'text-[9.5px]' : 'text-[10.5px]'
                                    }`}
                                  >
                                    {specLine}
                                  </p>
                                )}
                                {fabricLine && (
                                  <p
                                    className={`font-semibold text-[#3730A3] truncate ${
                                      activeConfig.compact ? 'text-[9.5px]' : 'text-[10.5px]'
                                    }`}
                                  >
                                    {fabricLine}
                                  </p>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Scannable Code 128 Barcode Footer */}
                    <div
                      className={`border-t border-dashed border-[#CBD5E1] flex flex-col items-center ${
                        activeConfig.compact ? 'pt-1.5' : 'pt-2.5'
                      }`}
                    >
                      <Code128Barcode
                        value={mainOrderCode}
                        height={activeConfig.previewBarcodeHeight}
                        showText={false}
                        className="w-full max-w-[280px]"
                      />
                      <span
                        className={`mt-1 font-mono font-bold tracking-[0.14em] text-[#0F172A] tabular-nums ${
                          activeConfig.compact ? 'text-[10px]' : 'text-[11px]'
                        }`}
                      >
                        {page.totalPages > 1
                          ? `${mainOrderCode} · PAGE ${page.pageNumber}/${page.totalPages}`
                          : mainOrderCode}
                      </span>
                    </div>
                  </article>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
