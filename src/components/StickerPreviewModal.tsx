import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X, Tag, Download, Loader2, Check } from 'lucide-react';
import {
  buildFabricSummary,
  type OrderItem,
  type SubOrderItem,
} from '../types';
import { Code128Barcode, encodeCode128B, QrCodeImage } from '../utils/codes';
import { BrandMark } from './BrandMark';

export interface StickerPreviewModalProps {
  order: OrderItem;
  items: SubOrderItem[];
  onClose: () => void;
}

const STICKER_WIDTH = 900;
const BRAND_INK = '#0F172A';
const BRAND_MUTED = '#475569';
const BRAND_ACCENT = '#B45309';
const BRAND_INDIGO = '#3730A3';
const BRAND_BORDER = '#CBD5E1';
const BRAND_SURFACE = '#F8FAFC';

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

function drawBrandMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const scale = size / 36;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.75;
  drawRoundedRect(ctx, 3.5, 3.5, 29, 29, 7.5);
  ctx.stroke();

  ctx.strokeStyle = BRAND_INK;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(11, 10.5);
  ctx.lineTo(25, 10.5);
  ctx.lineTo(25, 16.5);
  ctx.arcTo(25, 19.5, 22, 19.5, 3);
  ctx.lineTo(14, 19.5);
  ctx.arcTo(11, 19.5, 11, 16.5, 3);
  ctx.closePath();
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(11, 19.5);
  ctx.lineTo(9.5, 26.5);
  ctx.moveTo(25, 19.5);
  ctx.lineTo(26.5, 26.5);
  ctx.stroke();

  ctx.strokeStyle = BRAND_ACCENT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(11.5, 23.25);
  ctx.lineTo(24.5, 23.25);
  ctx.stroke();

  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.moveTo(14.5, 14.5);
  ctx.lineTo(21.5, 14.5);
  ctx.stroke();

  ctx.restore();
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

async function renderConsolidatedStickerToCanvas(
  order: OrderItem,
  items: SubOrderItem[]
): Promise<HTMLCanvasElement> {
  const mainOrderCode = order.orderNo.trim() || order.id;
  const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  const pad = 24;
  const innerX = pad + 30;
  const innerW = STICKER_WIDTH - innerX * 2;
  const headerTopY = pad + 24;
  const headerDividerY = headerTopY + 46;
  const summaryTopY = headerDividerY + 22;

  const qrBoxSize = 186;
  const summaryHeight = qrBoxSize;
  const itemsLabelY = summaryTopY + summaryHeight + 22;
  const itemsBoxY = itemsLabelY + 28;

  // Compute exact dynamic height per sub-order row based on available spec lines
  const rowSpecs = items.map((sub) => {
    const specLine = buildStickerSpecLine(sub);
    const fabricLine = buildStickerFabricLine(sub);
    let height = 42;
    if (specLine) height += 22;
    if (fabricLine) height += 22;
    return { sub, specLine, fabricLine, height };
  });

  const itemsBoxPaddingY = 8;
  const itemsBoxH =
    rowSpecs.length > 0
      ? rowSpecs.reduce((sum, r) => sum + r.height, 0) + itemsBoxPaddingY * 2
      : 56;

  const barcodeTopY = itemsBoxY + itemsBoxH + 22;
  const barcodeHeight = 72;
  const stickerBottomY = barcodeTopY + 18 + barcodeHeight + 36 + 22;
  const totalCanvasH = stickerBottomY + pad;

  const canvas = document.createElement('canvas');
  canvas.width = STICKER_WIDTH;
  canvas.height = totalCanvasH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas context.');

  // Canvas background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, STICKER_WIDTH, totalCanvasH);

  // Outer Sticker Frame
  const frameW = STICKER_WIDTH - pad * 2;
  const frameH = totalCanvasH - pad * 2;
  drawRoundedRect(ctx, pad, pad, frameW, frameH, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = BRAND_INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Top Brand Band
  drawBrandMark(ctx, innerX, headerTopY, 32);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = BRAND_INK;
  ctx.font = '800 22px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('SWARAJ FURNITURE', innerX + 42, headerTopY + 5);

  ctx.textAlign = 'right';
  ctx.fillStyle = BRAND_INDIGO;
  ctx.font = '700 20px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(`ORDER #${mainOrderCode}`, innerX + innerW, headerTopY + 6);
  ctx.textAlign = 'left';

  ctx.strokeStyle = BRAND_INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, headerDividerY);
  ctx.lineTo(innerX + innerW, headerDividerY);
  ctx.stroke();

  // Main Order Summary (Left) + Main Order QR Code (Right)
  const qrX = innerX + innerW - qrBoxSize;
  const leftW = innerW - qrBoxSize - 26;

  drawRoundedRect(ctx, qrX, summaryTopY, qrBoxSize, qrBoxSize, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 2;
  ctx.stroke();

  try {
    const qrDataUrl = await QRCode.toDataURL(mainOrderCode, {
      width: 320,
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
      ctx.drawImage(qrImg, qrX + 12, summaryTopY + 10, qrBoxSize - 24, qrBoxSize - 38);
    }
  } catch {
    // Continue rendering sticker even if QR fails
  }

  ctx.fillStyle = BRAND_INK;
  ctx.font = '700 15px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`#${mainOrderCode}`, qrX + qrBoxSize / 2, summaryTopY + qrBoxSize - 24);
  ctx.textAlign = 'left';

  // Left side details
  ctx.fillStyle = BRAND_INK;
  ctx.font = '800 42px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(`Order #${mainOrderCode}`, innerX, summaryTopY + 2);

  ctx.fillStyle = BRAND_MUTED;
  ctx.font = '600 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const customerLabel = `Customer: ${order.customerName || '—'}`;
  const afterCustomerY = drawWrappedLines(
    ctx,
    customerLabel,
    innerX,
    summaryTopY + 58,
    leftW,
    28,
    2
  );

  // Target Date + Counts Chips Row
  const chipY = Math.min(afterCustomerY + 12, summaryTopY + qrBoxSize - 48);
  drawRoundedRect(ctx, innerX, chipY, leftW, 44, 10);
  ctx.fillStyle = BRAND_SURFACE;
  ctx.fill();
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = BRAND_INK;
  ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  const metaSummary = `Target: ${order.targetDate || '—'}  |  Items: ${items.length}  |  Total Qty: ${totalQty}`;
  ctx.fillText(truncateTextToWidth(ctx, metaSummary, leftW - 24), innerX + 14, chipY + 13);

  // Consolidated Sub-Orders / Items Section
  ctx.fillStyle = BRAND_MUTED;
  ctx.font = '800 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `ORDER ITEMS (${items.length} SUB-ORDER${items.length === 1 ? '' : 'S'})`,
    innerX,
    itemsLabelY + 4
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = BRAND_ACCENT;
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(`TOTAL QTY: ${totalQty}`, innerX + innerW, itemsLabelY + 4);
  ctx.textAlign = 'left';

  drawRoundedRect(ctx, innerX, itemsBoxY, innerW, itemsBoxH, 12);
  ctx.fillStyle = BRAND_SURFACE;
  ctx.fill();
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (rowSpecs.length === 0) {
    ctx.fillStyle = BRAND_MUTED;
    ctx.font = '600 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('No sub-order items listed.', innerX + 18, itemsBoxY + 18);
  } else {
    let cursorY = itemsBoxY + itemsBoxPaddingY;
    rowSpecs.forEach(({ sub, specLine, fabricLine, height }, idx) => {
      if (idx > 0) {
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(innerX + 14, cursorY);
        ctx.lineTo(innerX + innerW - 14, cursorY);
        ctx.stroke();
      }

      const qtyText = `(Qty: ${sub.quantity})`;
      ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      const qtyW = ctx.measureText(qtyText).width;
      const codePrefix = `${sub.subOrderCode}:`;
      const codeW = ctx.measureText(codePrefix).width;

      // Line 1: Sub-order code + optional [Product ID] + Item Name + Qty
      ctx.fillStyle = BRAND_INDIGO;
      ctx.fillText(codePrefix, innerX + 16, cursorY + 10);

      const titleText = sub.productId?.trim()
        ? `[${sub.productId.trim()}] ${sub.itemName || '—'}`
        : sub.itemName || '—';
      const nameX = innerX + 16 + codeW + 10;
      const maxNameW = innerW - (nameX - innerX) - qtyW - 32;
      ctx.fillStyle = BRAND_INK;
      ctx.font = '700 18px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(truncateTextToWidth(ctx, titleText, Math.max(80, maxNameW)), nameX, cursorY + 9);

      ctx.textAlign = 'right';
      ctx.fillStyle = BRAND_INK;
      ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      ctx.fillText(qtyText, innerX + innerW - 16, cursorY + 10);
      ctx.textAlign = 'left';

      let detailY = cursorY + 36;
      if (specLine) {
        ctx.fillStyle = BRAND_MUTED;
        ctx.font = '600 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillText(truncateTextToWidth(ctx, specLine, innerW - 36), innerX + 16, detailY);
        detailY += 22;
      }

      if (fabricLine) {
        ctx.fillStyle = BRAND_INDIGO;
        ctx.font = '600 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillText(truncateTextToWidth(ctx, fabricLine, innerW - 36), innerX + 16, detailY);
      }

      cursorY += height;
    });
  }

  // Dashed Divider + Linear Code 128 Barcode (Encodes Main Order ID)
  ctx.strokeStyle = BRAND_BORDER;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(innerX, barcodeTopY);
  ctx.lineTo(innerX + innerW, barcodeTopY);
  ctx.stroke();
  ctx.setLineDash([]);

  const encoded = encodeCode128B(mainOrderCode);
  const bw = Math.min(innerW - 40, Math.max(420, encoded.totalWidth * 5.2));
  const bx = innerX + (innerW - bw) / 2;
  const by = barcodeTopY + 18;
  const scaleX = bw / encoded.totalWidth;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(bx, by, bw, barcodeHeight);
  ctx.fillStyle = BRAND_INK;
  for (const bar of encoded.bars) {
    ctx.fillRect(bx + bar.x * scaleX, by, Math.max(1, bar.w * scaleX), barcodeHeight);
  }

  ctx.font = '700 19px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = BRAND_INK;
  ctx.fillText(mainOrderCode, innerX + innerW / 2, by + barcodeHeight + 10);
  ctx.textAlign = 'left';

  return canvas;
}

export function StickerPreviewModal({ order, items, onClose }: StickerPreviewModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const mainOrderCode = order.orderNo.trim() || order.id;
  const totalQty = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  useEffect(() => {
    document.body.classList.add('swaraj-sticker-modal-open');
    return () => {
      document.body.classList.remove('swaraj-sticker-modal-open');
    };
  }, []);

  useEffect(() => {
    if (!statusMsg) return;
    const timer = window.setTimeout(() => setStatusMsg(''), 3500);
    return () => window.clearTimeout(timer);
  }, [statusMsg]);

  const handleDownloadStickerPng = async () => {
    if (downloading) return;
    setDownloading(true);
    setStatusMsg('');
    try {
      const output = await renderConsolidatedStickerToCanvas(order, items);

      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob((res) => {
          if (res) resolve(res);
          else reject(new Error('Failed to export sticker image.'));
        }, 'image/png');
      });

      const safeOrderCode = mainOrderCode.replace(/[^a-zA-Z0-9_-]+/g, '-');
      const filename = `Swaraj-Sticker-Order-${safeOrderCode}.png`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatusMsg(`Saved ${filename}`);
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

  return (
    <div
      id="swaraj-sticker-print-root"
      className="fixed inset-0 z-[70] bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:static print:inset-auto print:bg-white print:p-0 print:block"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] flex flex-col bg-[#EEF2F6] border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:bg-white print:border-0 print:rounded-none print:shadow-none print:block"
      >
        {/* Screen-Only Modal Toolbar */}
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#131C26] to-[#1E2D3D] text-[#F8FAFC] border-b border-[#2A3B4D] flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Tag className="w-4 h-4 text-[#E08A3C] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate font-mono tabular-nums">
                Sticker · Order #{mainOrderCode}
              </h3>
              <p className="text-[11px] text-[#94A3B8] truncate">
                Consolidated order sticker · {items.length} item{items.length === 1 ? '' : 's'} ·{' '}
                {totalQty} total qty
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadStickerPng}
              disabled={downloading}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{downloading ? 'Saving...' : 'Download PNG'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[38px] px-3 rounded-xl bg-[#243447] hover:bg-[#2F435B] border border-[#384D65] text-[#F8FAFC] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5 text-[#E08A3C]" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sticker preview"
              className="w-9 h-9 rounded-xl bg-[#243447] hover:bg-[#2F435B] text-[#F8FAFC] flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="px-4 sm:px-5 py-2 bg-[#DCFCE7] text-[#15803D] border-b border-[#BBF7D0] text-xs font-semibold flex items-center gap-1.5 shrink-0 print:hidden">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{statusMsg}</span>
          </div>
        )}

        {/* Single Consolidated Sticker Preview Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 print:p-0 print:overflow-visible">
          <div className="flex justify-center print:block">
            <article className="w-full max-w-[440px] bg-white border-2 border-[#0F172A] rounded-xl p-4 sm:p-5 text-[#0F172A] shadow-sm print:shadow-none print:rounded-md print:mx-auto">
              {/* Sticker Top Band: SWARAJ FURNITURE + Main Order No */}
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b-2 border-[#0F172A]">
                <div className="flex items-center gap-1.5">
                  <BrandMark className="w-4 h-4 text-[#0F172A]" />
                  <span className="text-xs font-extrabold uppercase tracking-wider">
                    SWARAJ FURNITURE
                  </span>
                </div>
                <span className="font-mono text-xs font-bold text-[#3730A3] tabular-nums">
                  ORDER #{mainOrderCode}
                </span>
              </div>

              {/* Sticker Main Order Summary + Single Main Order QR Code */}
              <div className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="font-mono text-2xl font-extrabold tracking-tight text-[#0F172A] tabular-nums leading-none">
                    Order #{mainOrderCode}
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-[#475569] break-words">
                    Customer:{' '}
                    <span className="font-bold text-[#0F172A]">{order.customerName}</span>
                  </p>
                  <div className="rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] px-2.5 py-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono font-bold text-[#0F172A] tabular-nums">
                    <span>Target: {order.targetDate}</span>
                    <span className="text-[#CBD5E1]">|</span>
                    <span>Items: {items.length}</span>
                    <span className="text-[#CBD5E1]">|</span>
                    <span>Total Qty: {totalQty}</span>
                  </div>
                </div>

                <div className="border border-[#CBD5E1] rounded-lg p-1.5 bg-white shrink-0 flex flex-col items-center">
                  <QrCodeImage value={mainOrderCode} size={84} />
                  <span className="mt-1 font-mono text-[10px] font-bold text-[#0F172A] tabular-nums leading-none">
                    #{mainOrderCode}
                  </span>
                </div>
              </div>

              {/* Consolidated Sub-Orders / Items List with Structured Specs */}
              <div className="pb-3">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                  <span>
                    Order Items ({items.length} Sub-Order{items.length === 1 ? '' : 's'})
                  </span>
                  <span className="font-mono text-[#B45309] tabular-nums">
                    Total Qty: {totalQty}
                  </span>
                </div>

                <div className="rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] divide-y divide-[#E2E8F0]">
                  {items.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-[#64748B] text-center">
                      No sub-order items listed.
                    </p>
                  ) : (
                    items.map((sub) => {
                      const specLine = buildStickerSpecLine(sub);
                      const fabricLine = buildStickerFabricLine(sub);
                      return (
                        <div key={sub.id} className="px-2.5 py-2 space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0 flex items-baseline gap-1.5">
                              <span className="font-mono font-bold text-[#3730A3] tabular-nums shrink-0">
                                {sub.subOrderCode}:
                              </span>
                              {sub.productId?.trim() && (
                                <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-white border border-[#CBD5E1] text-[#0F172A] shrink-0">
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
                            <p className="text-[10px] font-semibold text-[#475569] truncate">
                              {specLine}
                            </p>
                          )}
                          {fabricLine && (
                            <p className="text-[10px] font-semibold text-[#3730A3] truncate">
                              {fabricLine}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Sticker Scannable Linear Barcode Footer (Encodes Main Order ID) */}
              <div className="pt-2.5 border-t border-dashed border-[#CBD5E1] flex justify-center">
                <Code128Barcode value={mainOrderCode} height={38} className="w-full max-w-[280px]" />
              </div>
            </article>
          </div>
        </div>
      </div>
    </div>
  );
}
