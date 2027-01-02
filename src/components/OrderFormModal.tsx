import React, { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { Check, Download, FileText, Info, Loader2, Printer, X } from 'lucide-react';
import {
  buildFabricSummary,
  formatExactDateTime,
  isFabricNA,
  type OrderItem,
  type SubOrderItem,
} from '../types';

const SWARAJ_BRAND_LOGO_URL = `${import.meta.env.BASE_URL}assets/aistudio/Gemini_Generated_Image_gwifdggwifdggwif_94daf1de.png`;

export interface OrderFormModalProps {
  order: OrderItem;
  items: SubOrderItem[];
  preparedBy?: string;
  onClose: () => void;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatOrderDateOnly(date: Date | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '—';
  const dd = String(date.getDate()).padStart(2, '0');
  const mon = MONTH_NAMES[date.getMonth()] || 'Jan';
  const yyyy = date.getFullYear();
  return `${dd} ${mon} ${yyyy}`;
}

function getStatusBadgeClasses(status: OrderItem['status']): string {
  if (status === 'Delivered') {
    return 'bg-[#DCFCE7] border-[#86EFAC] text-[#15803D]';
  }
  if (status === 'Completed') {
    return 'bg-[#DBEAFE] border-[#93C5FD] text-[#1D4ED8]';
  }
  return 'bg-[#FEF3C7] border-[#FCD34D] text-[#92400E]';
}

function buildItemFabricLines(sub: SubOrderItem): string[] {
  const lines: string[] = [];
  if (!isFabricNA(sub.fabricBody)) lines.push(`Body: ${sub.fabricBody.trim()}`);
  if (!isFabricNA(sub.fabricSeat)) lines.push(`Seat: ${sub.fabricSeat.trim()}`);
  if (!isFabricNA(sub.fabricPillow)) lines.push(`Pillow: ${sub.fabricPillow.trim()}`);
  if (!isFabricNA(sub.fabricLoad)) lines.push(`Load: ${sub.fabricLoad.trim()}`);
  return lines;
}

function inferDivisionLabel(sub: SubOrderItem): string {
  const wood = (sub.woodType || '').trim();
  const hasFabric = buildFabricSummary(sub).length > 0;
  if (wood) return wood;
  if (hasFabric) return 'Cushion / Upholstery';
  return '—';
}

export function OrderFormModal({
  order,
  items,
  preparedBy,
  onClose,
}: OrderFormModalProps) {
  const [additionalRemarks, setAdditionalRemarks] = useState('');
  const [printNotice, setPrintNotice] = useState('');
  const [downloadStatus, setDownloadStatus] = useState('');
  const [isTriggeringPrint, setIsTriggeringPrint] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const sheetRef = useRef<HTMLElement | null>(null);
  const printTimerRef = useRef<number | null>(null);
  const fallbackTimerRef = useRef<number | null>(null);

  const mainOrderCode = order.orderNo.trim() || order.id;
  const totalQty = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
    [items]
  );

  const collectedItemNotes = useMemo(
    () =>
      items
        .filter((sub) => Boolean(sub.specialNote?.trim()))
        .map((sub) => ({
          code: sub.subOrderCode,
          itemName: sub.itemName,
          note: sub.specialNote.trim(),
        })),
    [items]
  );

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.classList.add('swaraj-order-form-modal-open');
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.classList.remove('swaraj-order-form-modal-open');
      document.body.style.overflow = prevOverflow;
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const styleId = 'swaraj-order-form-dynamic-page-style';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }

    styleEl.textContent = `
      @media print {
        @page {
          size: A4 portrait;
          margin: 10mm;
        }
        .order-form-a4-sheet tr[data-pdf-avoid-break="true"],
        .order-form-a4-sheet tfoot,
        .order-form-a4-sheet footer {
          break-inside: avoid;
          page-break-inside: avoid;
        }
      }
    `;

    return () => {
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!downloadStatus) return;
    const timer = window.setTimeout(() => setDownloadStatus(''), 4000);
    return () => window.clearTimeout(timer);
  }, [downloadStatus]);

  const handleDownloadPdf = async () => {
    if (isGeneratingPdf || isTriggeringPrint) return;
    const sourceEl = sheetRef.current;
    if (!sourceEl) return;

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    setPrintNotice('');
    setDownloadStatus('');
    setIsGeneratingPdf(true);

    try {
      // Allow UI to paint "Generating PDF..." before heavy canvas capture
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => window.setTimeout(resolve, 40))
      );

      // Ensure all images inside the A4 form (logo & reference thumbnails) are fully loaded
      const imgs = Array.from(sourceEl.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          return new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            window.setTimeout(done, 2500);
          });
        })
      );

      // Capture unbreakable block bounds (rows, totals, footer) during clone layout
      const avoidBreakBlocks: Array<{ top: number; bottom: number }> = [];
      let clonedSheetHeightPx = 0;

      const canvas = await html2canvas(sourceEl, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        windowWidth: 980,
        logging: false,
        onclone: (clonedDoc) => {
          const clonedRoot = clonedDoc.getElementById('swaraj-order-form-print-root');
          if (clonedRoot) {
            clonedRoot.style.position = 'static';
            clonedRoot.style.height = 'auto';
            clonedRoot.style.maxHeight = 'none';
            clonedRoot.style.overflow = 'visible';
            clonedRoot.style.padding = '0';
          }

          const clonedSheet = clonedDoc.querySelector(
            '[data-pdf-sheet="true"]'
          ) as HTMLElement | null;
          if (!clonedSheet) return;

          let ancestor = clonedSheet.parentElement;
          while (ancestor && ancestor !== clonedDoc.body) {
            ancestor.style.maxHeight = 'none';
            ancestor.style.height = 'auto';
            ancestor.style.overflow = 'visible';
            ancestor = ancestor.parentElement;
          }

          clonedSheet.style.width = '794px';
          clonedSheet.style.minWidth = '794px';
          clonedSheet.style.maxWidth = '794px';
          clonedSheet.style.minHeight = '1122px';
          clonedSheet.style.padding = '28px';
          clonedSheet.style.margin = '0';
          clonedSheet.style.border = 'none';
          clonedSheet.style.borderRadius = '0';
          clonedSheet.style.boxShadow = 'none';
          clonedSheet.style.backgroundColor = '#ffffff';

          const clonedHeader = clonedSheet.querySelector(
            '[data-pdf-header="true"]'
          ) as HTMLElement | null;
          if (clonedHeader) {
            clonedHeader.style.display = 'flex';
            clonedHeader.style.flexDirection = 'row';
            clonedHeader.style.alignItems = 'center';
            clonedHeader.style.justifyContent = 'space-between';
          }

          const clonedOrderBox = clonedSheet.querySelector(
            '[data-pdf-order-box="true"]'
          ) as HTMLElement | null;
          if (clonedOrderBox) {
            clonedOrderBox.style.width = '240px';
            clonedOrderBox.style.flexShrink = '0';
          }

          const clonedCustomerGrid = clonedSheet.querySelector(
            '[data-pdf-customer-grid="true"]'
          ) as HTMLElement | null;
          if (clonedCustomerGrid) {
            clonedCustomerGrid.style.display = 'grid';
            clonedCustomerGrid.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
          }

          const clonedTableWrap = clonedSheet.querySelector(
            '[data-pdf-table-wrap="true"]'
          ) as HTMLElement | null;
          if (clonedTableWrap) {
            clonedTableWrap.style.overflow = 'visible';
          }

          clonedSheet.querySelectorAll<HTMLElement>('[data-pdf-hide="true"]').forEach((el) => {
            el.style.display = 'none';
          });
          clonedSheet.querySelectorAll<HTMLElement>('[data-pdf-show="true"]').forEach((el) => {
            el.style.display = 'block';
          });

          const sheetRect = clonedSheet.getBoundingClientRect();
          clonedSheetHeightPx = sheetRect.height || clonedSheet.scrollHeight;
          clonedSheet
            .querySelectorAll<HTMLElement>('[data-pdf-avoid-break="true"]')
            .forEach((el) => {
              const r = el.getBoundingClientRect();
              if (r.height > 0 && sheetRect.height > 0) {
                avoidBreakBlocks.push({
                  top: Math.max(0, r.top - sheetRect.top),
                  bottom: Math.max(0, r.bottom - sheetRect.top),
                });
              }
            });
        },
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });

      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const marginMm = 8;
      const printableW = pageW - marginMm * 2;
      const printableH = pageH - marginMm * 2;

      const pxPerMm = canvas.width / printableW;
      const pageSlicePx = Math.floor(printableH * pxPerMm);
      const canvasScaleY = clonedSheetHeightPx > 0 ? canvas.height / clonedSheetHeightPx : 2;
      const scaledAvoidBlocks = avoidBreakBlocks
        .map((b) => ({
          top: Math.floor(b.top * canvasScaleY),
          bottom: Math.ceil(b.bottom * canvasScaleY),
        }))
        .sort((a, b) => a.top - b.top);

      if (canvas.height <= pageSlicePx + 6) {
        const fittedHeightMm = Math.min(printableH, canvas.height / pxPerMm);
        const imgData = canvas.toDataURL('image/png');
        pdf.addImage(imgData, 'PNG', marginMm, marginMm, printableW, fittedHeightMm, undefined, 'FAST');
      } else {
        let offsetY = 0;
        let pageIndex = 0;
        while (offsetY < canvas.height) {
          let nextEndY = Math.min(canvas.height, offsetY + pageSlicePx);

          // Avoid splitting a sub-order row, totals bar, or footer across PDF pages
          if (nextEndY < canvas.height && scaledAvoidBlocks.length > 0) {
            for (const block of scaledAvoidBlocks) {
              if (block.top > offsetY + 24 && block.top < nextEndY && block.bottom > nextEndY) {
                nextEndY = block.top;
                break;
              }
            }
          }

          const sliceH = Math.max(1, nextEndY - offsetY);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceH;
          const sliceCtx = sliceCanvas.getContext('2d');
          if (sliceCtx) {
            sliceCtx.fillStyle = '#ffffff';
            sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            sliceCtx.drawImage(
              canvas,
              0,
              offsetY,
              canvas.width,
              sliceH,
              0,
              0,
              canvas.width,
              sliceH
            );
          }

          if (pageIndex > 0) {
            pdf.addPage();
          }
          const sliceHeightMm = sliceH / pxPerMm;
          pdf.addImage(
            sliceCanvas.toDataURL('image/png'),
            'PNG',
            marginMm,
            marginMm,
            printableW,
            sliceHeightMm,
            undefined,
            'FAST'
          );

          offsetY += sliceH;
          pageIndex += 1;
        }
      }

      const safeOrderCode = mainOrderCode.replace(/[^a-zA-Z0-9_-]+/g, '-');
      const filename = `Order-${safeOrderCode}-Swaraj-Furniture.pdf`;

      try {
        const pdfBlob = pdf.output('blob');
        const blobUrl = URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        link.rel = 'noopener';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      } catch {
        pdf.save(filename);
      }

      setDownloadStatus(`Downloaded ${filename}`);
    } catch {
      setPrintNotice(
        'Could not generate the PDF directly on this device. Please try Print / Save PDF or open in Chrome/Safari.'
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handlePrint = () => {
    if (isTriggeringPrint) return;
    setPrintNotice('');

    if (typeof window === 'undefined' || typeof window.print !== 'function') {
      setPrintNotice(
        'Direct print is not supported in this app viewer. Open this page in Chrome or Safari and use the browser Print / Save as PDF option.'
      );
      return;
    }

    // Dismiss mobile keyboard / active textarea focus before printing
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    setIsTriggeringPrint(true);

    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
    }
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
    }

    // Wait a brief tick so the A4 layout and print rules settle cleanly before triggering print
    window.requestAnimationFrame(() => {
      printTimerRef.current = window.setTimeout(() => {
        let dialogDetected = false;
        const markDetected = () => {
          dialogDetected = true;
        };

        window.addEventListener('beforeprint', markDetected, { once: true });
        window.addEventListener('afterprint', markDetected, { once: true });
        window.addEventListener('blur', markDetected, { once: true });

        const startedAt = Date.now();
        try {
          window.print();
          const elapsed = Date.now() - startedAt;
          if (elapsed >= 120) {
            dialogDetected = true;
          }
        } catch {
          window.removeEventListener('beforeprint', markDetected);
          window.removeEventListener('afterprint', markDetected);
          window.removeEventListener('blur', markDetected);
          setIsTriggeringPrint(false);
          setPrintNotice(
            'Print was blocked in this mobile viewer. Please open in Chrome or Safari and choose Print / Save as PDF from the browser menu.'
          );
          return;
        }

        fallbackTimerRef.current = window.setTimeout(() => {
          window.removeEventListener('beforeprint', markDetected);
          window.removeEventListener('afterprint', markDetected);
          window.removeEventListener('blur', markDetected);
          setIsTriggeringPrint(false);

          if (!dialogDetected && document.visibilityState === 'visible' && document.hasFocus()) {
            setPrintNotice(
              'If the print dialog did not open in this mobile viewer, open this page in your browser (Chrome/Safari) and use Print → Save as PDF.'
            );
          }
        }, 650);
      }, 80);
    });
  };

  return (
    <div
      id="swaraj-order-form-print-root"
      className="fixed inset-0 z-[75] bg-[#0F172A]/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5 overflow-hidden print:static print:inset-auto print:bg-white print:p-0 print:block print:overflow-visible"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] max-h-[90dvh] min-w-0 flex flex-col bg-[#E2E8F0] border border-[#CBD5E1] rounded-2xl shadow-2xl overflow-hidden print:max-w-none print:max-h-none print:bg-white print:border-0 print:rounded-none print:shadow-none print:block print:overflow-visible"
      >
        {/* Screen-Only Pinned Top Modal Toolbar */}
        <div className="sticky top-0 z-20 px-3.5 sm:px-6 py-3 sm:py-3.5 bg-gradient-to-r from-[#131C26] to-[#1E2D3D] text-[#F8FAFC] border-b border-[#2A3B4D] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-[200px]">
            <FileText className="w-4 h-4 text-[#E08A3C] shrink-0" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm sm:text-base font-bold truncate font-mono tabular-nums">
                Order Form · Order #{mainOrderCode}
              </h3>
              <p className="text-[11px] sm:text-xs text-[#94A3B8] truncate mt-0.5">
                A4 Printable Document • {items.length} item{items.length === 1 ? '' : 's'} •{' '}
                {totalQty} total qty
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf || isTriggeringPrint}
              className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] disabled:opacity-70 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              <span>{isGeneratingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={isTriggeringPrint || isGeneratingPdf}
              className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#243447] hover:bg-[#2F435B] disabled:opacity-70 border border-[#384D65] text-[#F8FAFC] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <Printer className="w-4 h-4 text-[#E08A3C] shrink-0" />
              <span>{isTriggeringPrint ? 'Preparing Print...' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close order form"
              className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#334155] border border-[#384D65] text-[#F8FAFC] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <X className="w-4 h-4 shrink-0" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {downloadStatus && (
          <div className="px-4 sm:px-6 py-2 bg-[#DCFCE7] text-[#15803D] border-b border-[#BBF7D0] text-xs font-semibold flex items-center gap-2 shrink-0 print:hidden">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{downloadStatus}</span>
          </div>
        )}

        {printNotice && (
          <div className="px-4 sm:px-6 py-2.5 bg-[#FEF3C7] text-[#92400E] border-b border-[#FDE68A] text-xs font-medium flex items-start justify-between gap-2.5 shrink-0 print:hidden">
            <div className="flex items-start gap-2 min-w-0">
              <Info className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
              <span className="leading-snug">{printNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintNotice('')}
              aria-label="Dismiss notice"
              className="p-0.5 rounded hover:bg-[#FDE68A]/60 text-[#92400E] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Scrollable A4 Document Preview Area */}
        <div className="p-2.5 sm:p-6 overflow-y-auto overflow-x-hidden flex-1 min-w-0 print:p-0 print:overflow-visible">
          <article
            ref={sheetRef}
            data-pdf-sheet="true"
            className="order-form-a4-sheet w-full max-w-[794px] min-h-[960px] sm:min-h-[1040px] mx-auto bg-white text-[#0F172A] border border-[#CBD5E1] rounded-lg shadow-md p-4 sm:p-9 flex flex-col justify-between print:max-w-none print:min-h-[275mm] print:border-0 print:rounded-none print:shadow-none print:p-0"
          >
            <div>
              {/* 1. Company Header (ONLY Orange S Logo + SWARAJ FURNITURE + Right Order Box) */}
              <header
                data-pdf-header="true"
                className="flex flex-col sm:flex-row print:flex-row items-start sm:items-center print:items-center justify-between gap-4 pb-4 border-b-2 border-[#0F172A]"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={SWARAJ_BRAND_LOGO_URL}
                    alt="Swaraj Furniture logo"
                    crossOrigin="anonymous"
                    className="h-12 w-12 sm:h-14 sm:w-14 object-contain shrink-0 mix-blend-multiply"
                  />
                  <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#0F172A] leading-none uppercase">
                    SWARAJ FURNITURE
                  </h1>
                </div>

                {/* Right Structured Order Info Box */}
                <div
                  data-pdf-order-box="true"
                  className="w-full sm:w-60 print:w-60 border border-[#0F172A] rounded-md overflow-hidden shrink-0"
                >
                  <div className="bg-[#131C26] text-white px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-center">
                    ORDER FORM
                  </div>
                  <div className="divide-y divide-[#CBD5E1] text-xs">
                    <div className="flex items-center justify-between px-3 py-1.5">
                      <span className="font-semibold text-[#475569]">Order ID</span>
                      <span className="font-mono font-extrabold text-[#0F172A] tabular-nums">
                        #{mainOrderCode}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-1.5">
                      <span className="font-semibold text-[#475569]">Order Date</span>
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                        {formatOrderDateOnly(order.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-1.5">
                      <span className="font-semibold text-[#475569]">Total Items</span>
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                        {items.length} ({totalQty} Qty)
                      </span>
                    </div>
                  </div>
                </div>
              </header>

              {/* 2. Customer / Party Details Block */}
              <section className="mt-5 border border-[#CBD5E1] rounded-md overflow-hidden">
                <div className="bg-[#F1F5F9] border-b border-[#CBD5E1] px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#334155]">
                  Customer / Party Details
                </div>
                <div
                  data-pdf-customer-grid="true"
                  className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x print:divide-y-0 print:divide-x divide-[#CBD5E1]"
                >
                  <div className="p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Customer / Party Name
                    </p>
                    <p className="text-sm font-bold text-[#0F172A] mt-0.5 break-words">
                      {order.customerName?.trim() || '—'}
                    </p>
                  </div>

                  <div className="p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Delivery Target &amp; Reference
                    </p>
                    <p className="text-xs font-bold text-[#0F172A] mt-0.5 font-mono tabular-nums">
                      Target: {order.targetDate?.trim() || '—'}
                    </p>
                    <p className="text-[11px] text-[#475569] mt-0.5 font-mono tabular-nums">
                      Ref: #{mainOrderCode} · Logged {formatExactDateTime(order.createdAt)}
                    </p>
                  </div>

                  <div className="p-3 flex flex-col justify-center">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                      Order Status
                    </p>
                    <div className="mt-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded border text-xs font-bold ${getStatusBadgeClasses(
                          order.status
                        )}`}
                      >
                        {order.status}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              {/* 3. Order Items Table */}
              <section className="mt-5">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
                    Order Items Specification
                  </h2>
                  <span className="text-[11px] font-mono font-bold text-[#475569] tabular-nums">
                    {items.length} Sub-Order{items.length === 1 ? '' : 's'} · Total Qty: {totalQty}
                  </span>
                </div>

                <div
                  data-pdf-table-wrap="true"
                  className="overflow-x-auto print:overflow-visible border border-[#0F172A] rounded-md"
                >
                  <table className="w-full min-w-[720px] sm:min-w-0 print:min-w-0 table-fixed border-collapse text-left text-xs">
                    <colgroup>
                      <col style={{ width: '4%' }} />
                      <col style={{ width: '17.5%' }} />
                      <col style={{ width: '21.5%' }} />
                      <col style={{ width: '11.5%' }} />
                      <col style={{ width: '14.5%' }} />
                      <col style={{ width: '26%' }} />
                      <col style={{ width: '5%' }} />
                    </colgroup>

                    <thead>
                      <tr className="bg-[#131C26] text-white text-[10.5px] leading-tight">
                        <th className="py-2 px-1 font-bold border-r border-[#334155] text-center">
                          Sr.
                        </th>
                        <th className="py-2 px-1.5 font-bold border-r border-[#334155]">
                          Item Code &amp; Name
                        </th>
                        <th className="py-2 px-1.5 font-bold border-r border-[#334155] text-center">
                          Ref. Image
                        </th>
                        <th className="py-2 px-1.5 font-bold border-r border-[#334155]">
                          Dimensions / Size
                        </th>
                        <th className="py-2 px-1.5 font-bold border-r border-[#334155]">
                          Division / Material
                        </th>
                        <th className="py-2 px-1.5 font-bold border-r border-[#334155]">
                          Fabric / Polish / Specs
                        </th>
                        <th className="py-2 px-1 font-bold text-center">Qty</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-[#CBD5E1]">
                      {items.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-7 px-3 text-center text-xs text-[#64748B] italic"
                          >
                            No items added to this order yet.
                          </td>
                        </tr>
                      ) : (
                        items.map((sub, idx) => {
                          const fabricLines = buildItemFabricLines(sub);
                          const hasPolish = Boolean(sub.polishSpec?.trim());
                          const hasCushionFallback =
                            fabricLines.length === 0 &&
                            Boolean(sub.cushionSpec && !isFabricNA(sub.cushionSpec));
                          const hasNote = Boolean(sub.specialNote?.trim());
                          const hasAnySpec =
                            hasPolish || fabricLines.length > 0 || hasCushionFallback || hasNote;

                          return (
                            <tr
                              key={sub.id}
                              data-pdf-avoid-break="true"
                              className={`align-top break-inside-avoid ${
                                idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
                              }`}
                            >
                              <td className="py-2 px-1 border-r border-[#CBD5E1] text-center font-mono text-[11px] font-bold text-[#334155] tabular-nums">
                                {idx + 1}
                              </td>

                              <td className="py-2 px-1.5 border-r border-[#CBD5E1] break-words">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="font-mono text-[10px] font-bold text-[#3730A3] tabular-nums leading-tight">
                                    {sub.subOrderCode}
                                  </span>
                                  {sub.productId?.trim() && (
                                    <span className="font-mono text-[9px] font-semibold px-1 py-[1px] rounded bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] leading-tight">
                                      {sub.productId.trim()}
                                    </span>
                                  )}
                                </div>
                                <p className="font-bold text-[10.5px] text-[#0F172A] mt-0.5 leading-snug">
                                  {sub.itemName || '—'}
                                </p>
                                <p className="text-[9.5px] font-medium text-[#64748B] mt-0.5 leading-tight truncate">
                                  {sub.stage}
                                </p>
                              </td>

                              <td className="py-2 px-1.5 border-r border-[#CBD5E1] text-center align-middle">
                                {sub.referencePhoto ? (
                                  <div className="w-full max-w-[140px] h-[104px] mx-auto rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-1 flex items-center justify-center overflow-hidden">
                                    <img
                                      src={sub.referencePhoto}
                                      alt={`${sub.itemName} reference`}
                                      className="max-w-full max-h-full w-full h-full object-contain"
                                    />
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-[#94A3B8]">—</span>
                                )}
                              </td>

                              <td className="py-2 px-1.5 border-r border-[#CBD5E1] text-[10.5px] text-[#0F172A] font-medium leading-snug break-normal">
                                {sub.size?.trim() || '—'}
                              </td>

                              <td className="py-2 px-1.5 border-r border-[#CBD5E1] text-[10.5px] text-[#0F172A] font-medium leading-snug break-normal">
                                {inferDivisionLabel(sub)}
                              </td>

                              <td className="py-2 px-1.5 border-r border-[#CBD5E1] text-[10px] leading-snug space-y-1 break-words">
                                {hasPolish && (
                                  <p>
                                    <span className="font-bold text-[#334155]">Polish: </span>
                                    <span className="text-[#0F172A]">{sub.polishSpec.trim()}</span>
                                  </p>
                                )}
                                {fabricLines.length > 0 && (
                                  <p>
                                    <span className="font-bold text-[#334155]">Fabric: </span>
                                    <span className="text-[#0F172A]">
                                      {fabricLines.join(' · ')}
                                    </span>
                                  </p>
                                )}
                                {hasCushionFallback && (
                                  <p>
                                    <span className="font-bold text-[#334155]">Cushion: </span>
                                    <span className="text-[#0F172A]">
                                      {sub.cushionSpec.trim()}
                                    </span>
                                  </p>
                                )}
                                {hasNote && (
                                  <p className="text-[#92400E]">
                                    <span className="font-bold">Note: </span>
                                    <span>{sub.specialNote.trim()}</span>
                                  </p>
                                )}
                                {!hasAnySpec && <span className="text-[#94A3B8]">—</span>}
                              </td>

                              <td className="py-2 px-1 text-center font-mono text-[13px] font-extrabold text-[#0F172A] tabular-nums">
                                {sub.quantity}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>

                    <tfoot data-pdf-avoid-break="true">
                      <tr className="bg-[#F1F5F9] border-t-2 border-[#0F172A]">
                        <td
                          colSpan={6}
                          className="py-2.5 px-3 border-r border-[#CBD5E1]"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#475569] font-mono tabular-nums">
                              Total Items: {items.length}
                            </span>
                            <span className="font-extrabold uppercase tracking-wider text-[#0F172A]">
                              Total Quantity
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-1 text-center font-mono text-sm font-extrabold text-[#0F172A] tabular-nums">
                          {totalQty}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </section>
            </div>

            {/* 4. Notes & 3-Part Sign-Off Footer */}
            <footer data-pdf-avoid-break="true" className="mt-7 pt-3 break-inside-avoid space-y-6">
              {/* Special Instructions / Remarks Box */}
              <div className="border border-[#CBD5E1] rounded-md overflow-hidden">
                <div className="bg-[#F1F5F9] border-b border-[#CBD5E1] px-3.5 py-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#334155]">
                    Special Instructions / Remarks
                  </span>
                  <span
                    data-pdf-hide="true"
                    className="text-[10px] text-[#64748B] print:hidden"
                  >
                    Optional notes added below will appear on print &amp; PDF
                  </span>
                </div>
                <div className="p-3.5 min-h-[82px] space-y-2 text-xs text-[#0F172A]">
                  {collectedItemNotes.length > 0 && (
                    <ul className="space-y-1.5">
                      {collectedItemNotes.map((entry) => (
                        <li key={entry.code} className="leading-relaxed">
                          <span className="font-mono font-bold text-[#3730A3]">{entry.code}</span>
                          <span className="font-semibold text-[#334155]">
                            {' '}
                            ({entry.itemName}):{' '}
                          </span>
                          <span>{entry.note}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Interactive input on screen */}
                  <textarea
                    data-pdf-hide="true"
                    rows={2}
                    value={additionalRemarks}
                    onChange={(e) => setAdditionalRemarks(e.target.value)}
                    placeholder="Add special delivery, packaging, finish, or dispatch instructions before printing or downloading PDF (optional)..."
                    className="w-full rounded border border-[#E2E8F0] focus:border-[#D97706] focus:outline-none px-2.5 py-1.5 text-xs text-[#0F172A] placeholder:text-[#94A3B8] resize-none print:hidden"
                  />

                  {/* Clean print & PDF rendering of remarks */}
                  {additionalRemarks.trim() ? (
                    <p
                      data-pdf-show="true"
                      className="hidden print:block whitespace-pre-wrap leading-relaxed text-xs text-[#0F172A]"
                    >
                      {additionalRemarks.trim()}
                    </p>
                  ) : (
                    collectedItemNotes.length === 0 && (
                      <div
                        data-pdf-show="true"
                        className="hidden print:block pt-5 space-y-5"
                      >
                        <div className="border-b border-dashed border-[#CBD5E1]" />
                        <div className="border-b border-dashed border-[#CBD5E1]" />
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* Balanced 3-Part Sign-Off Footer */}
              <div className="grid grid-cols-3 gap-6 sm:gap-10 pt-7">
                <div className="flex flex-col justify-end">
                  <div className="min-h-[38px] flex items-end pb-1">
                    {preparedBy && (
                      <span className="text-[11px] font-semibold text-[#475569] truncate">
                        {preparedBy}
                      </span>
                    )}
                  </div>
                  <div className="border-t border-[#0F172A] pt-2">
                    <p className="text-[11px] font-extrabold text-[#0F172A]">Prepared By</p>
                    <p className="text-[10px] text-[#64748B] mt-0.5">Date: _______________</p>
                  </div>
                </div>

                <div className="flex flex-col justify-end">
                  <div className="min-h-[38px]" />
                  <div className="border-t border-[#0F172A] pt-2">
                    <p className="text-[11px] font-extrabold text-[#0F172A]">
                      Production / Floor Check
                    </p>
                    <p className="text-[10px] text-[#64748B] mt-0.5">Date: _______________</p>
                  </div>
                </div>

                <div className="flex flex-col justify-end">
                  <div className="min-h-[38px]" />
                  <div className="border-t border-[#0F172A] pt-2">
                    <p className="text-[11px] font-extrabold text-[#0F172A]">
                      Authorized Signatory
                    </p>
                    <p className="text-[10px] text-[#64748B] mt-0.5">Date: _______________</p>
                  </div>
                </div>
              </div>
            </footer>
          </article>
        </div>
      </div>
    </div>
  );
}
