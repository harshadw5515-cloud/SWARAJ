import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X, Tag, Download, Loader2, Check } from 'lucide-react';
import type { OrderItem, SubOrderItem } from '../types';
import { Code128Barcode, encodeCode128B, QrCodeImage } from '../utils/codes';
import { BrandMark } from './BrandMark';

export interface StickerPreviewModalProps {
  order: OrderItem;
  items: SubOrderItem[];
  onClose: () => void;
}

const STICKER_WIDTH = 900;
const STICKER_HEIGHT = 540;
const BRAND_INK = '#1A1613';
const BRAND_ACCENT = '#B47B44';
const BRAND_WALNUT = '#8C5B2E';
const BRAND_SUBTLE_BORDER = '#E6DFD5';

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

  ctx.strokeStyle = 'rgba(26, 22, 19, 0.42)';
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
    let textLine = line;
    if (idx === maxLines - 1 && ctx.measureText(textLine).width > maxWidth) {
      while (textLine.length > 3 && ctx.measureText(`${textLine}…`).width > maxWidth) {
        textLine = textLine.slice(0, -1);
      }
      textLine = `${textLine}…`;
    }
    ctx.fillText(textLine, x, y + idx * lineHeight);
  });

  return y + Math.max(1, lines.length) * lineHeight;
}

async function renderStickerToCanvas(
  order: OrderItem,
  sub: SubOrderItem
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = STICKER_WIDTH;
  canvas.height = STICKER_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas context.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, STICKER_WIDTH, STICKER_HEIGHT);

  const pad = 24;
  const w = STICKER_WIDTH - pad * 2;
  const h = STICKER_HEIGHT - pad * 2;

  drawRoundedRect(ctx, pad, pad, w, h, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = BRAND_INK;
  ctx.lineWidth = 4;
  ctx.stroke();

  const innerX = pad + 28;
  const innerW = w - 56;
  let y = pad + 24;

  // Header: SWARAJ FURNITURE + Order No
  drawBrandMark(ctx, innerX, y, 32);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = BRAND_INK;
  ctx.font = '800 22px Georgia, "Times New Roman", serif';
  ctx.fillText('SWARAJ FURNITURE', innerX + 42, y + 4);

  ctx.textAlign = 'right';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(`Order #${order.orderNo}`, innerX + innerW, y + 4);
  ctx.textAlign = 'left';

  y += 46;
  ctx.strokeStyle = BRAND_INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, y);
  ctx.lineTo(innerX + innerW, y);
  ctx.stroke();

  y += 22;

  // Body: Left Details + Right QR
  const qrSize = 196;
  const qrX = innerX + innerW - qrSize;
  const leftW = innerW - qrSize - 26;

  drawRoundedRect(ctx, qrX, y - 4, qrSize, qrSize, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = BRAND_SUBTLE_BORDER;
  ctx.lineWidth = 2;
  ctx.stroke();

  try {
    const qrDataUrl = await QRCode.toDataURL(sub.subOrderCode || order.orderNo, {
      width: 300,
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
      ctx.drawImage(qrImg, qrX + 10, y + 6, qrSize - 20, qrSize - 20);
    }
  } catch {
    // Continue rendering sticker even if QR fails
  }

  ctx.fillStyle = BRAND_INK;
  ctx.font = '800 44px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(sub.subOrderCode, innerX, y);

  ctx.font = '700 26px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const itemEndY = drawWrappedLines(ctx, sub.itemName || '—', innerX, y + 58, leftW, 32, 2);

  ctx.fillStyle = '#4A423B';
  ctx.font = '600 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  drawWrappedLines(ctx, `Customer: ${order.customerName}`, innerX, itemEndY + 8, leftW, 26, 1);

  ctx.fillStyle = BRAND_WALNUT;
  ctx.font = '700 19px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(`Qty: ${sub.quantity}   |   Target: ${order.targetDate}`, innerX, itemEndY + 42);

  // Dashed divider + Code 128 Barcode footer
  const barcodeTopY = pad + h - 138;
  ctx.strokeStyle = '#CBBBA6';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(innerX, barcodeTopY);
  ctx.lineTo(innerX + innerW, barcodeTopY);
  ctx.stroke();
  ctx.setLineDash([]);

  const encoded = encodeCode128B(sub.subOrderCode);
  const bx = innerX + 20;
  const by = barcodeTopY + 18;
  const bw = innerW - 40;
  const bh = 74;
  const scaleX = bw / encoded.totalWidth;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = BRAND_INK;
  for (const bar of encoded.bars) {
    ctx.fillRect(bx + bar.x * scaleX, by, Math.max(1, bar.w * scaleX), bh);
  }
  ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(sub.subOrderCode, bx + bw / 2, by + bh + 8);
  ctx.textAlign = 'left';

  return canvas;
}

export function StickerPreviewModal({ order, items, onClose }: StickerPreviewModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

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
    if (items.length === 0 || downloading) return;
    setDownloading(true);
    setStatusMsg('');
    try {
      const canvases: HTMLCanvasElement[] = [];
      for (const sub of items) {
        canvases.push(await renderStickerToCanvas(order, sub));
      }

      let output: HTMLCanvasElement;
      if (canvases.length === 1) {
        output = canvases[0];
      } else {
        const gap = 28;
        const totalH =
          canvases.reduce((acc, c) => acc + c.height, 0) + gap * (canvases.length - 1);
        output = document.createElement('canvas');
        output.width = STICKER_WIDTH;
        output.height = totalH;
        const ctx = output.getContext('2d');
        if (!ctx) throw new Error('Unable to compose sticker image.');
        ctx.fillStyle = '#F6F3EE';
        ctx.fillRect(0, 0, STICKER_WIDTH, totalH);
        let offsetY = 0;
        for (const c of canvases) {
          ctx.drawImage(c, 0, offsetY);
          offsetY += c.height + gap;
        }
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        output.toBlob((res) => {
          if (res) resolve(res);
          else reject(new Error('Failed to export sticker image.'));
        }, 'image/png');
      });

      const suffix = items.length === 1 ? items[0].subOrderCode : `Order-${order.orderNo}`;
      const filename = `Swaraj-Sticker-${suffix.replace(/[^a-zA-Z0-9_-]+/g, '-')}.png`;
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

  const titleLabel =
    items.length === 1
      ? `Sticker · ${items[0].subOrderCode}`
      : `Stickers · Order #${order.orderNo} (${items.length} items)`;

  return (
    <div
      id="swaraj-sticker-print-root"
      className="fixed inset-0 z-[70] bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 print:static print:inset-auto print:bg-white print:p-0 print:block"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#EEF2F6] border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:bg-white print:border-0 print:rounded-none print:shadow-none print:block"
      >
        {/* Screen-Only Modal Toolbar */}
        <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#131C26] to-[#1E2D3D] text-[#F8FAFC] border-b border-[#2A3B4D] flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Tag className="w-4 h-4 text-[#E08A3C] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">{titleLabel}</h3>
              <p className="text-[11px] text-[#94A3B8] truncate">
                Factory sticker preview with QR code &amp; linear barcode
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadStickerPng}
              disabled={items.length === 0 || downloading}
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
              disabled={items.length === 0}
              className="min-h-[38px] px-3 rounded-xl bg-[#243447] hover:bg-[#2F435B] disabled:opacity-60 border border-[#384D65] text-[#F8FAFC] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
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

        {/* Sticker Preview Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 print:p-0 print:overflow-visible">
          {items.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#CBD5E1] p-8 text-center text-sm text-[#475569]">
              No items available in Order #{order.orderNo}.
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-4 print:block print:space-y-4">
              {items.map((sub, idx) => (
                <article
                  key={sub.id}
                  className={`w-full max-w-[390px] bg-white border-2 border-[#0F172A] rounded-xl p-4 text-[#0F172A] shadow-sm print:shadow-none print:rounded-md print:mx-auto ${
                    idx < items.length - 1 ? 'print-page-break' : ''
                  }`}
                >
                  {/* Sticker Top Band: SWARAJ FURNITURE + Order No */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#0F172A]">
                    <div className="flex items-center gap-1.5">
                      <BrandMark className="w-4 h-4 text-[#0F172A]" />
                      <span className="text-xs font-bold uppercase tracking-wider">
                        SWARAJ FURNITURE
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold tabular-nums">
                      Order #{order.orderNo}
                    </span>
                  </div>

                  {/* Sticker Body: Item ID, Product, Customer, Qty, Target Date + QR Code */}
                  <div className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-mono text-xl font-extrabold tracking-tight text-[#0F172A] tabular-nums leading-none">
                        {sub.subOrderCode}
                      </p>
                      <p className="text-sm font-bold text-[#0F172A] leading-snug break-words">
                        {sub.itemName}
                      </p>
                      <p className="text-xs font-semibold text-[#475569] truncate">
                        Customer: <span className="text-[#0F172A]">{order.customerName}</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono font-semibold text-[#475569] tabular-nums pt-0.5">
                        <span>Qty: {sub.quantity}</span>
                        <span>Target: {order.targetDate}</span>
                      </div>
                    </div>

                    <div className="border border-[#CBD5E1] rounded-lg p-1 bg-white shrink-0">
                      <QrCodeImage value={sub.subOrderCode} size={82} />
                    </div>
                  </div>

                  {/* Sticker Scannable Linear Barcode Footer */}
                  <div className="pt-2 border-t border-dashed border-[#CBD5E1] flex justify-center">
                    <Code128Barcode value={sub.subOrderCode} height={36} className="w-full" />
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
