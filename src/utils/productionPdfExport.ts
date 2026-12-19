import { jsPDF } from 'jspdf';
import {
  EDGE_BANDING_SUB_MACHINES,
  formatEdgeBandingBreakdownInline,
  formatParsedQty,
  sanitizeFilenameSegment,
  type DateRangeFilter,
  type EdgeBandingMachineBreakdown,
  type ProductionExportItemLine,
  type ProductionExportReport,
} from './productionExport';

const SWARAJ_BRAND_LOGO_URL = `${import.meta.env.BASE_URL}assets/aistudio/Gemini_Generated_Image_gwifdggwifdggwif_94daf1de.png`;

let cachedLogoDataUrl: string | null | undefined;

/**
 * Normalizes punctuation so jsPDF built-in Helvetica renders crisply without missing glyphs.
 */
function toPdfSafeText(input: string): string {
  return (input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '\u00B7')
    .replace(/\u2192/g, '->')
    .replace(/\u00A0/g, ' ')
    .trim();
}

/**
 * Loads the Swaraj Furniture orange "S" logo onto a white canvas and returns a PNG data URL.
 */
async function loadBrandLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl !== undefined) {
    return cachedLogoDataUrl;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => reject(new Error('Logo timeout')), 3000);
      image.onload = () => {
        window.clearTimeout(timer);
        resolve(image);
      };
      image.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Logo failed'));
      };
      image.src = SWARAJ_BRAND_LOGO_URL;
    });

    const size = 160;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cachedLogoDataUrl = null;
      return null;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);

    const aspect = img.naturalWidth > 0 && img.naturalHeight > 0
      ? img.naturalWidth / img.naturalHeight
      : 1;
    let drawW = size;
    let drawH = size;
    let offsetX = 0;
    let offsetY = 0;
    if (aspect > 1) {
      drawH = size / aspect;
      offsetY = (size - drawH) / 2;
    } else if (aspect < 1) {
      drawW = size * aspect;
      offsetX = (size - drawW) / 2;
    }

    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    cachedLogoDataUrl = canvas.toDataURL('image/png');
    return cachedLogoDataUrl;
  } catch {
    cachedLogoDataUrl = null;
    return null;
  }
}

/**
 * Generates and downloads a solid-white printable A4 PDF styled to match the Swaraj Furniture
 * A4 Order Form, containing the exact structured data as the Excel (.csv) export:
 * - Top Header Box: ONLY Orange "S" logo + SWARAJ FURNITURE title + PRODUCTION LOG REPORT metadata box
 * - Date-Grouped Tables: DATE header (+ Machine/Worker when multi-entity), Sr. | ITEM / NOTE | QTY,
 *   and highlighted Day Total + Items: <count> summary row
 * - DAY-WISE SUMMARY table (Date | Items Count | Day Total) + bold Grand Total box
 * - Clean multi-page breaks with zero mid-row splits and Page X of Y footers
 */
export async function downloadProductionPdf(
  report: ProductionExportReport,
  filenameSlug: string,
  filter: DateRangeFilter,
  options?: {
    includePeriodSummary?: boolean;
    includeOutputDaySummary?: boolean;
    includeProject?: boolean;
  }
): Promise<string> {
  const includePeriodSummary = options?.includePeriodSummary ?? true;
  const includeOutputDaySummary = options?.includeOutputDaySummary ?? false;
  const includeProject = Boolean(options?.includeProject) && report.hasAnyProject;
  const {
    metadata,
    blocks,
    entityGroups,
    dailySummary,
    edgeBandingSummary,
    categorySummary,
    outputBenchmark,
    totalItemCount,
    totalQty,
    hasAnyQty,
  } = report;
  const isAssemblyOrPolishReport =
    metadata.sectionLabel === 'Assembly' ||
    metadata.sectionLabel === 'Polish' ||
    (blocks.length > 0 && blocks.every((b) => b.isAssemblyBlock));

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = pdf.internal.pageSize.getWidth(); // 210mm
  const pageH = pdf.internal.pageSize.getHeight(); // 297mm
  const marginX = 12;
  const marginTop = 12;
  const maxY = pageH - 16; // Leave clean space for footer
  const contentW = pageW - marginX * 2; // 186mm

  // Palette matching OrderFormModal
  const INK: [number, number, number] = [15, 23, 42]; // #0F172A
  const DARK_HEADER: [number, number, number] = [19, 28, 38]; // #131C26
  const SLATE_700: [number, number, number] = [51, 65, 85]; // #334155
  const SLATE_600: [number, number, number] = [71, 85, 105]; // #475569
  const SLATE_500: [number, number, number] = [100, 116, 139]; // #64748B
  const BORDER_LIGHT: [number, number, number] = [203, 213, 225]; // #CBD5E1
  const SHADE_SOFT: [number, number, number] = [248, 250, 252]; // #F8FAFC
  const SHADE_HEADER: [number, number, number] = [241, 245, 249]; // #F1F5F9
  const ORANGE_ACCENT: [number, number, number] = [194, 65, 12]; // #C2410C
  const ORANGE_BRAND: [number, number, number] = [234, 88, 12]; // #EA580C
  const ORANGE_TINT: [number, number, number] = [255, 247, 237]; // #FFF7ED
  const ROSE_TEXT: [number, number, number] = [190, 18, 60]; // #BE123C
  const ROSE_TINT: [number, number, number] = [255, 241, 242]; // #FFF1F2
  const EMERALD_TEXT: [number, number, number] = [4, 120, 87]; // #047857
  const EMERALD_TINT: [number, number, number] = [236, 253, 245]; // #ECFDF5
  const WHITE: [number, number, number] = [255, 255, 255];

  const logoDataUrl = await loadBrandLogoDataUrl();

  let y = marginTop;

  // =========================================================================
  // 1. TOP HEADER BOX (ONLY Orange "S" logo + SWARAJ FURNITURE + Metadata Box)
  // =========================================================================
  const metaBoxW = 86;
  const metaBoxX = marginX + contentW - metaBoxW;
  const metaLabelW = 28;
  const metaValW = metaBoxW - metaLabelW - 4;

  const metaRows: Array<{ label: string; value: string }> = [
    { label: 'Unit / Dept', value: toPdfSafeText(metadata.unitLabel) },
    { label: 'Section', value: toPdfSafeText(metadata.sectionLabel) },
    { label: 'Machine / Worker', value: toPdfSafeText(metadata.entityNameLabel) },
    { label: 'Date Range', value: toPdfSafeText(metadata.dateRangeLabel) },
  ];

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  const measuredMetaRows = metaRows.map((row) => {
    const wrapped = pdf.splitTextToSize(row.value || '-', metaValW) as string[];
    const h = Math.max(5.4, wrapped.length * 3.6 + 2.0);
    return { ...row, wrapped, h };
  });

  const metaTitleH = 6.2;
  const metaTotalH =
    metaTitleH + measuredMetaRows.reduce((sum, row) => sum + row.h, 0);

  // Left Brand Lockup (vertically aligned with metadata box)
  const logoSize = 14;
  const brandCenterY = y + metaTotalH / 2;
  const logoY = brandCenterY - logoSize / 2;

  if (logoDataUrl) {
    pdf.addImage(logoDataUrl, 'PNG', marginX, logoY, logoSize, logoSize, undefined, 'FAST');
  } else {
    pdf.setFillColor(...ORANGE_BRAND);
    pdf.roundedRect(marginX, logoY, logoSize, logoSize, 2, 2, 'F');
    pdf.setTextColor(...WHITE);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text('S', marginX + logoSize / 2, logoY + logoSize / 2 + 1.8, { align: 'center' });
  }

  pdf.setTextColor(...INK);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text('SWARAJ FURNITURE', marginX + logoSize + 3.5, brandCenterY + 2.2);

  // Right Structured Metadata Box
  pdf.setFillColor(...DARK_HEADER);
  pdf.rect(metaBoxX, y, metaBoxW, metaTitleH, 'F');
  pdf.setTextColor(...WHITE);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.2);
  pdf.text('PRODUCTION LOG REPORT', metaBoxX + metaBoxW / 2, y + 4.3, { align: 'center' });

  let metaY = y + metaTitleH;
  measuredMetaRows.forEach((row, idx) => {
    pdf.setFillColor(...WHITE);
    pdf.rect(metaBoxX, metaY, metaBoxW, row.h, 'F');

    if (idx > 0) {
      pdf.setDrawColor(...BORDER_LIGHT);
      pdf.setLineWidth(0.2);
      pdf.line(metaBoxX, metaY, metaBoxX + metaBoxW, metaY);
    }

    pdf.setTextColor(...SLATE_600);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.text(row.label, metaBoxX + 2.5, metaY + 3.7);

    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.8);
    row.wrapped.forEach((lineText, lineIdx) => {
      pdf.text(lineText, metaBoxX + metaBoxW - 2.5, metaY + 3.7 + lineIdx * 3.5, {
        align: 'right',
      });
    });

    metaY += row.h;
  });

  // Crisp outer border around Metadata Box
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.4);
  pdf.rect(metaBoxX, y, metaBoxW, metaTotalH, 'S');

  // Heavy bottom divider line under header (matching OrderFormModal border-b-2)
  y += metaTotalH + 4;
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.65);
  pdf.line(marginX, y, marginX + contentW, y);
  y += 5.5;

  // =========================================================================
  // 2. DATE-GROUPED BLOCK TABLES (Grouped by Machine/Worker First for "All")
  // =========================================================================
  const colSrW = 14;
  const colSizeW = 32;
  const colPolishSizeW = 28;
  const colPolishW = 30;
  const colCustomerW = 34;
  const colProjectW = 34;
  const colQtyW = 28;
  const colSrX = marginX;
  const colNoteX = colSrX + colSrW;
  const colQtyX = marginX + contentW - colQtyW;

  const getTableLayout = (
    isAssembly: boolean,
    isPolish: boolean,
    hasSizeColumn: boolean,
    showProjectCol: boolean,
    showCustomerCol = false
  ) => {
    const showSize = isAssembly || hasSizeColumn;
    const sizeW = isPolish ? colPolishSizeW : showSize ? colSizeW : 0;
    const polishW = isPolish ? colPolishW : 0;
    const customerW = !isPolish && showCustomerCol ? colCustomerW : 0;
    const projectW = showProjectCol ? colProjectW : 0;
    const noteW = contentW - colSrW - sizeW - polishW - customerW - projectW - colQtyW;
    const sizeX = colNoteX + noteW;
    const polishX = sizeX + sizeW;
    const customerX = polishX + polishW;
    const projectX = customerX + customerW;
    return {
      showSize,
      showCustomerCol: !isPolish && showCustomerCol,
      showProjectCol,
      noteW,
      sizeX,
      sizeW,
      polishX,
      polishW,
      customerX,
      customerW,
      projectX,
      projectW,
    };
  };

  const entityBannerH = 8.2;
  const dateBarH = 7.0;
  const tableHeaderH = 6.8;
  const dayTotalRowH = 7.6;
  const entitySubtotalRowH = 7.8;

  const drawEntityBanner = (titleText: string, rightSummaryText: string) => {
    pdf.setFillColor(...ORANGE_TINT);
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.4);
    pdf.rect(marginX, y, contentW, entityBannerH, 'FD');

    // Signature orange accent bar on the left edge
    pdf.setFillColor(...ORANGE_BRAND);
    pdf.rect(marginX, y, 2.5, entityBannerH, 'F');

    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.4);
    pdf.text(titleText, marginX + 5.2, y + 5.4);

    pdf.setTextColor(...SLATE_600);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text(rightSummaryText, marginX + contentW - 3, y + 5.3, { align: 'right' });

    y += entityBannerH + 2.2;
  };

  const drawDateBar = (
    dateText: string,
    entityHint: string | null,
    isContinuation = false
  ) => {
    pdf.setFillColor(...SHADE_HEADER);
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.35);
    pdf.rect(marginX, y, contentW, dateBarH, 'FD');

    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.8);
    const leftTitle = isContinuation
      ? `DATE: ${dateText} (Continued)`
      : `DATE: ${dateText}`;
    pdf.text(leftTitle, marginX + 3, y + 4.8);

    if (entityHint) {
      pdf.setTextColor(...SLATE_600);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(entityHint.length > 90 ? 6.6 : entityHint.length > 64 ? 7.2 : 8.0);
      pdf.text(entityHint, marginX + contentW - 3, y + 4.8, { align: 'right' });
    }

    y += dateBarH;
  };

  const drawBlockTableHeader = (
    isAssembly: boolean,
    isPolish: boolean,
    isEdgeBanding = false,
    hasSizeColumn = isAssembly,
    showProjectCol = false,
    showCustomerCol = false
  ) => {
    const layout = getTableLayout(
      isAssembly,
      isPolish,
      hasSizeColumn,
      showProjectCol,
      showCustomerCol
    );
    pdf.setFillColor(...DARK_HEADER);
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.35);
    pdf.rect(marginX, y, contentW, tableHeaderH, 'FD');

    // Inner vertical header dividers
    pdf.setDrawColor(...SLATE_700);
    pdf.setLineWidth(0.2);
    pdf.line(colNoteX, y, colNoteX, y + tableHeaderH);
    if (layout.showSize) {
      pdf.line(layout.sizeX, y, layout.sizeX, y + tableHeaderH);
    }
    if (isPolish) {
      pdf.line(layout.polishX, y, layout.polishX, y + tableHeaderH);
    }
    if (layout.showCustomerCol) {
      pdf.line(layout.customerX, y, layout.customerX, y + tableHeaderH);
    }
    if (layout.showProjectCol) {
      pdf.line(layout.projectX, y, layout.projectX, y + tableHeaderH);
    }
    pdf.line(colQtyX, y, colQtyX, y + tableHeaderH);

    pdf.setTextColor(...WHITE);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.3);
    pdf.text('Sr.', colSrX + colSrW / 2, y + 4.6, { align: 'center' });
    pdf.text(isAssembly ? 'ITEM NAME' : 'ITEM / NOTE', colNoteX + 3, y + 4.6);
    if (layout.showSize) {
      pdf.text('SIZE', layout.sizeX + layout.sizeW / 2, y + 4.6, { align: 'center' });
    }
    if (isPolish) {
      pdf.text('POLISH', layout.polishX + layout.polishW / 2, y + 4.6, { align: 'center' });
    }
    if (layout.showCustomerCol) {
      pdf.setFontSize(7.8);
      pdf.text('CUSTOMER', layout.customerX + layout.customerW / 2, y + 4.6, {
        align: 'center',
      });
      pdf.setFontSize(8.3);
    }
    if (layout.showProjectCol) {
      pdf.setFontSize(7.6);
      pdf.text('PROJECT / SITE', layout.projectX + layout.projectW / 2, y + 4.6, {
        align: 'center',
      });
      pdf.setFontSize(8.3);
    }
    pdf.text(isEdgeBanding ? 'R.MTR' : 'QTY', colQtyX + colQtyW / 2, y + 4.6, { align: 'center' });

    y += tableHeaderH;
  };

  const edgeBreakdownStripH = 6.2;
  const drawEdgeBandingBreakdownStrip = (
    breakdown: EdgeBandingMachineBreakdown,
    prefixLabel = 'Machines'
  ) => {
    pdf.setFillColor(...WHITE);
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.35);
    pdf.rect(marginX, y, contentW, edgeBreakdownStripH, 'FD');

    const textLine = toPdfSafeText(
      `${prefixLabel}: ${formatEdgeBandingBreakdownInline(breakdown)}`
    );
    pdf.setTextColor(...SLATE_700);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.8);
    pdf.text(textLine, marginX + 3, y + 4.2);

    y += edgeBreakdownStripH;
  };

  const shiftSubBarH = 5.8;
  const drawShiftSubHeader = (
    shiftLabel: string,
    operatorNames: string[],
    isContinuation = false,
    uniformProject?: string
  ) => {
    pdf.setFillColor(...SHADE_SOFT);
    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.32);
    pdf.rect(marginX, y, contentW, shiftSubBarH, 'FD');

    const accentRgb: [number, number, number] = shiftLabel.includes('Shift 1')
      ? [2, 132, 199] // #0284C7
      : shiftLabel.includes('Shift 2')
        ? ORANGE_BRAND
        : SLATE_600;
    pdf.setFillColor(...accentRgb);
    pdf.rect(marginX, y, 2.0, shiftSubBarH, 'F');

    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.0);
    pdf.text(
      toPdfSafeText(
        isContinuation ? `SHIFT: ${shiftLabel} (Continued)` : `SHIFT: ${shiftLabel}`
      ),
      marginX + 4.0,
      y + 4.0
    );

    const rightParts: string[] = [];
    if (uniformProject) {
      rightParts.push(`Project: ${uniformProject}`);
    }
    if (operatorNames.length > 0) {
      rightParts.push(`Operator: ${operatorNames.join(', ')}`);
    }
    if (rightParts.length > 0) {
      const rightText = toPdfSafeText(rightParts.join(' | '));
      pdf.setTextColor(...SLATE_700);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(rightText.length > 68 ? 6.8 : rightText.length > 48 ? 7.2 : 7.8);
      pdf.text(rightText, marginX + contentW - 3, y + 4.0, { align: 'right' });
    }

    y += shiftSubBarH;
  };

  const measureLinesForBlock = (
    lines: ProductionExportItemLine[],
    isAssemblyBlock: boolean,
    isPolishBlock: boolean,
    hasSizeColumn = isAssemblyBlock,
    showProjectCol = false,
    showCustomerCol = false
  ) => {
    const layout = getTableLayout(
      isAssemblyBlock,
      isPolishBlock,
      hasSizeColumn,
      showProjectCol,
      showCustomerCol
    );
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    return lines.map((line) => {
      const safeText = toPdfSafeText(line.itemNote) || '-';
      const wrapped = pdf.splitTextToSize(safeText, layout.noteW - 6) as string[];
      const safeSize = layout.showSize && line.size ? toPdfSafeText(line.size) : '';
      const wrappedSize = safeSize
        ? (pdf.splitTextToSize(safeSize, layout.sizeW - 4) as string[])
        : [];
      const safePolish = isPolishBlock && line.polish ? toPdfSafeText(line.polish) : '';
      const wrappedPolish = safePolish
        ? (pdf.splitTextToSize(safePolish, layout.polishW - 4) as string[])
        : [];
      const safeCustomer = layout.showCustomerCol && line.customerName
        ? toPdfSafeText(line.customerName)
        : '';
      pdf.setFontSize(7.8);
      const wrappedCustomer = safeCustomer
        ? (pdf.splitTextToSize(safeCustomer, layout.customerW - 4) as string[])
        : [];
      const safeProject = layout.showProjectCol
        ? toPdfSafeText(line.project || '') || '-'
        : '';
      pdf.setFontSize(7.6);
      const wrappedProject = safeProject
        ? (pdf.splitTextToSize(safeProject, layout.projectW - 4) as string[])
        : [];
      pdf.setFontSize(8.5);
      const lineCount = Math.max(
        wrapped.length,
        wrappedSize.length,
        wrappedPolish.length,
        wrappedCustomer.length,
        wrappedProject.length,
        1
      );
      const rowH = Math.max(6.6, lineCount * 4.0 + 2.8);
      return {
        sr: String(line.sr),
        wrapped,
        wrappedSize,
        wrappedPolish,
        wrappedCustomer,
        wrappedProject,
        qtyText: line.qty !== null ? formatParsedQty(line.qty) : '-',
        hasQty: line.qty !== null,
        rowH,
      };
    });
  };

  const getFirstRowHeight = (block: (typeof blocks)[number]): number => {
    const targetShift = block.shiftBlocks.length > 1 ? block.shiftBlocks[0] : null;
    const targetLines = targetShift ? targetShift.lines : block.lines;
    const showProjCol = includeProject && (targetShift ? targetShift.hasMixedProjects : block.hasMixedProjects);
    const showCustCol = Boolean(block.isCushionBlock && block.hasCustomerColumn);
    const measured = measureLinesForBlock(
      targetLines.slice(0, 1),
      block.isAssemblyBlock,
      block.isPolishBlock,
      block.hasSizeColumn,
      showProjCol,
      showCustCol
    );
    return measured[0]?.rowH ?? 6.6;
  };

  const renderDateBlock = (
    block: (typeof blocks)[number],
    continuationEntityHint: string | null,
    gapAfterBlockMm: number
  ) => {
    const isMultiShift = block.shiftBlocks.length > 1;
    const showSize = block.isAssemblyBlock || block.hasSizeColumn;
    const showCustomerCol = Boolean(block.isCushionBlock && block.hasCustomerColumn);
    const manpowerHint =
      block.isAssemblyBlock && block.dayManpower !== null
        ? toPdfSafeText(`Manpower: ${formatParsedQty(block.dayManpower)}`)
        : null;

    if (!isMultiShift) {
      const singleShift = block.shiftBlocks[0];
      const linesToRender = singleShift ? singleShift.lines : block.lines;
      const showProjectCol = includeProject && block.hasMixedProjects;
      const uniformProject =
        includeProject && !block.hasMixedProjects ? block.uniformProject : undefined;
      const layout = getTableLayout(
        block.isAssemblyBlock,
        block.isPolishBlock,
        showSize,
        showProjectCol,
        showCustomerCol
      );
      const measuredLines = measureLinesForBlock(
        linesToRender,
        block.isAssemblyBlock,
        block.isPolishBlock,
        showSize,
        showProjectCol,
        showCustomerCol
      );
      const firstRowH = measuredLines[0]?.rowH ?? 6.6;
      const minBlockStartH = dateBarH + tableHeaderH + firstRowH;

      const opsList =
        singleShift && singleShift.operatorNames.length > 0
          ? singleShift.operatorNames
          : block.operatorNames;
      const operatorHint =
        opsList.length > 0 ? toPdfSafeText(`Operator: ${opsList.join(', ')}`) : null;
      const projectHint = uniformProject ? toPdfSafeText(`Project: ${uniformProject}`) : null;
      const shiftLabelVal = singleShift?.shift ?? block.shifts[0];
      const shiftHint = shiftLabelVal ? toPdfSafeText(`Shift: ${shiftLabelVal}`) : null;
      const dateRightHint =
        [projectHint, operatorHint, manpowerHint, shiftHint].filter(Boolean).join(' | ') || null;
      const continuationHint =
        [continuationEntityHint, dateRightHint].filter(Boolean).join(' | ') || null;

      if (y + minBlockStartH > maxY) {
        pdf.addPage();
        y = marginTop;
      }

      drawDateBar(block.displayDate, dateRightHint, false);
      drawBlockTableHeader(
        block.isAssemblyBlock,
        block.isPolishBlock,
        block.isEdgeBandingBlock,
        showSize,
        showProjectCol,
        showCustomerCol
      );

      measuredLines.forEach((item, rowIdx) => {
        if (y + item.rowH > maxY) {
          pdf.setDrawColor(...INK);
          pdf.setLineWidth(0.35);
          pdf.line(marginX, y, marginX + contentW, y);

          pdf.addPage();
          y = marginTop;
          drawDateBar(block.displayDate, continuationHint, true);
          drawBlockTableHeader(
            block.isAssemblyBlock,
            block.isPolishBlock,
            block.isEdgeBandingBlock,
            showSize,
            showProjectCol,
            showCustomerCol
          );
        }

        const bg = rowIdx % 2 === 1 ? SHADE_SOFT : WHITE;
        pdf.setFillColor(...bg);
        pdf.rect(marginX, y, contentW, item.rowH, 'F');

        pdf.setDrawColor(...BORDER_LIGHT);
        pdf.setLineWidth(0.2);
        pdf.line(marginX, y + item.rowH, marginX + contentW, y + item.rowH);
        pdf.line(colNoteX, y, colNoteX, y + item.rowH);
        if (layout.showSize) {
          pdf.line(layout.sizeX, y, layout.sizeX, y + item.rowH);
        }
        if (block.isPolishBlock) {
          pdf.line(layout.polishX, y, layout.polishX, y + item.rowH);
        }
        if (layout.showCustomerCol) {
          pdf.line(layout.customerX, y, layout.customerX, y + item.rowH);
        }
        if (layout.showProjectCol) {
          pdf.line(layout.projectX, y, layout.projectX, y + item.rowH);
        }
        pdf.line(colQtyX, y, colQtyX, y + item.rowH);

        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.35);
        pdf.line(marginX, y, marginX, y + item.rowH);
        pdf.line(marginX + contentW, y, marginX + contentW, y + item.rowH);

        const firstLineBaseline = y + 4.4;

        pdf.setTextColor(...SLATE_700);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.3);
        pdf.text(item.sr, colSrX + colSrW / 2, firstLineBaseline, { align: 'center' });

        pdf.setTextColor(...INK);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        item.wrapped.forEach((lineText, idx) => {
          pdf.text(lineText, colNoteX + 3, firstLineBaseline + idx * 4.0);
        });

        if (layout.showSize && item.wrappedSize.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8.2);
          item.wrappedSize.forEach((sizeLine, idx) => {
            pdf.text(sizeLine, layout.sizeX + layout.sizeW / 2, firstLineBaseline + idx * 4.0, {
              align: 'center',
            });
          });
        }

        if (block.isPolishBlock && item.wrappedPolish.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8.2);
          item.wrappedPolish.forEach((polishLine, idx) => {
            pdf.text(polishLine, layout.polishX + layout.polishW / 2, firstLineBaseline + idx * 4.0, {
              align: 'center',
            });
          });
        }

        if (layout.showCustomerCol && item.wrappedCustomer.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.8);
          item.wrappedCustomer.forEach((custLine, idx) => {
            pdf.text(
              custLine,
              layout.customerX + layout.customerW / 2,
              firstLineBaseline + idx * 4.0,
              { align: 'center' }
            );
          });
        }

        if (layout.showProjectCol && item.wrappedProject.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.6);
          item.wrappedProject.forEach((projLine, idx) => {
            pdf.text(
              projLine,
              layout.projectX + layout.projectW / 2,
              firstLineBaseline + idx * 4.0,
              { align: 'center' }
            );
          });
        }

        pdf.setTextColor(...(item.hasQty ? INK : SLATE_500));
        pdf.setFont('helvetica', item.hasQty ? 'bold' : 'normal');
        pdf.setFontSize(8.8);
        pdf.text(item.qtyText, colQtyX + colQtyW / 2, firstLineBaseline, { align: 'center' });

        y += item.rowH;
      });

      const hasEbStrip = Boolean(
        block.isEdgeBandingBlock && block.edgeBandingBreakdown?.hasMachineBreakdown
      );
      const totalFooterNeededH = dayTotalRowH + (hasEbStrip ? edgeBreakdownStripH : 0);
      if (y + totalFooterNeededH > maxY) {
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.35);
        pdf.line(marginX, y, marginX + contentW, y);

        pdf.addPage();
        y = marginTop;
        drawDateBar(block.displayDate, continuationHint, true);
        drawBlockTableHeader(
          block.isAssemblyBlock,
          block.isPolishBlock,
          block.isEdgeBandingBlock,
          showSize,
          showProjectCol,
          showCustomerCol
        );
      }

      pdf.setFillColor(...SHADE_HEADER);
      pdf.rect(marginX, y, contentW, dayTotalRowH, 'F');

      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.4);
      pdf.line(marginX, y, marginX + contentW, y);
      pdf.setLineWidth(0.35);
      pdf.rect(marginX, y, contentW, dayTotalRowH, 'S');

      pdf.setDrawColor(...BORDER_LIGHT);
      pdf.setLineWidth(0.25);
      pdf.line(colQtyX, y, colQtyX, y + dayTotalRowH);

      pdf.setTextColor(...INK);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.8);
      pdf.text(block.isEdgeBandingBlock ? 'Day Total (R.Mtr)' : 'Day Total', colNoteX + 3, y + 5.1);

      pdf.setTextColor(...SLATE_600);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.text(`Items: ${linesToRender.length}`, colQtyX - 3, y + 5.1, { align: 'right' });

      const dayTotalText = block.hasAnyQty ? formatParsedQty(block.dayTotal) : '0';
      pdf.setTextColor(...ORANGE_ACCENT);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.6);
      pdf.text(dayTotalText, colQtyX + colQtyW / 2, y + 5.2, { align: 'center' });

      y += dayTotalRowH;

      if (hasEbStrip && block.edgeBandingBreakdown) {
        drawEdgeBandingBreakdownStrip(block.edgeBandingBreakdown, 'Day Breakdown');
      }

      y += gapAfterBlockMm;
      return;
    }

    // Multi-shift date block: separate shift sub-blocks under DATE header,
    // displaying Shift + Operator (+ uniform Project when enabled) in each shift header
    const firstShiftShowProjCol = includeProject && block.shiftBlocks[0].hasMixedProjects;
    const firstShiftLines = measureLinesForBlock(
      block.shiftBlocks[0].lines,
      block.isAssemblyBlock,
      block.isPolishBlock,
      showSize,
      firstShiftShowProjCol,
      showCustomerCol
    );
    const firstRowH = firstShiftLines[0]?.rowH ?? 6.6;
    const minMultiStartH = dateBarH + shiftSubBarH + tableHeaderH + firstRowH;

    const dateUniformProject =
      includeProject && !block.hasMixedProjects ? block.uniformProject : undefined;
    const dateProjectHint = dateUniformProject
      ? toPdfSafeText(`Project: ${dateUniformProject}`)
      : null;
    const multiDateRightHint =
      [
        dateProjectHint,
        manpowerHint,
        `${block.shiftBlocks.length} Shifts \u00B7 ${block.lines.length} ${
          block.lines.length === 1 ? 'item' : 'items'
        }`,
      ]
        .filter(Boolean)
        .join(' | ') || null;
    const multiContHint =
      [continuationEntityHint, multiDateRightHint].filter(Boolean).join(' | ') || null;

    if (y + minMultiStartH > maxY) {
      pdf.addPage();
      y = marginTop;
    }

    drawDateBar(block.displayDate, multiDateRightHint, false);

    block.shiftBlocks.forEach((sb, sbIdx) => {
      const sbShowProjectCol = includeProject && sb.hasMixedProjects;
      const sbUniformProject =
        includeProject && !dateUniformProject && !sb.hasMixedProjects
          ? sb.uniformProject
          : undefined;
      const sbLayout = getTableLayout(
        block.isAssemblyBlock,
        block.isPolishBlock,
        showSize,
        sbShowProjectCol,
        showCustomerCol
      );
      const measuredShiftLines =
        sbIdx === 0
          ? firstShiftLines
          : measureLinesForBlock(
              sb.lines,
              block.isAssemblyBlock,
              block.isPolishBlock,
              showSize,
              sbShowProjectCol,
              showCustomerCol
            );
      const sbFirstRowH = measuredShiftLines[0]?.rowH ?? 6.6;
      const minShiftStartH = shiftSubBarH + tableHeaderH + sbFirstRowH;

      if (sbIdx > 0 && y + minShiftStartH > maxY) {
        pdf.addPage();
        y = marginTop;
        drawDateBar(block.displayDate, multiContHint, true);
      }

      drawShiftSubHeader(sb.shiftLabel, sb.operatorNames, false, sbUniformProject);
      drawBlockTableHeader(
        block.isAssemblyBlock,
        block.isPolishBlock,
        block.isEdgeBandingBlock,
        showSize,
        sbShowProjectCol,
        showCustomerCol
      );

      measuredShiftLines.forEach((item, rowIdx) => {
        if (y + item.rowH > maxY) {
          pdf.setDrawColor(...INK);
          pdf.setLineWidth(0.35);
          pdf.line(marginX, y, marginX + contentW, y);

          pdf.addPage();
          y = marginTop;
          drawDateBar(block.displayDate, multiContHint, true);
          drawShiftSubHeader(sb.shiftLabel, sb.operatorNames, true, sbUniformProject);
          drawBlockTableHeader(
            block.isAssemblyBlock,
            block.isPolishBlock,
            block.isEdgeBandingBlock,
            showSize,
            sbShowProjectCol,
            showCustomerCol
          );
        }

        const bg = rowIdx % 2 === 1 ? SHADE_SOFT : WHITE;
        pdf.setFillColor(...bg);
        pdf.rect(marginX, y, contentW, item.rowH, 'F');

        pdf.setDrawColor(...BORDER_LIGHT);
        pdf.setLineWidth(0.2);
        pdf.line(marginX, y + item.rowH, marginX + contentW, y + item.rowH);
        pdf.line(colNoteX, y, colNoteX, y + item.rowH);
        if (sbLayout.showSize) {
          pdf.line(sbLayout.sizeX, y, sbLayout.sizeX, y + item.rowH);
        }
        if (block.isPolishBlock) {
          pdf.line(sbLayout.polishX, y, sbLayout.polishX, y + item.rowH);
        }
        if (sbLayout.showCustomerCol) {
          pdf.line(sbLayout.customerX, y, sbLayout.customerX, y + item.rowH);
        }
        if (sbLayout.showProjectCol) {
          pdf.line(sbLayout.projectX, y, sbLayout.projectX, y + item.rowH);
        }
        pdf.line(colQtyX, y, colQtyX, y + item.rowH);

        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.35);
        pdf.line(marginX, y, marginX, y + item.rowH);
        pdf.line(marginX + contentW, y, marginX + contentW, y + item.rowH);

        const firstLineBaseline = y + 4.4;

        pdf.setTextColor(...SLATE_700);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.3);
        pdf.text(item.sr, colSrX + colSrW / 2, firstLineBaseline, { align: 'center' });

        pdf.setTextColor(...INK);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.5);
        item.wrapped.forEach((lineText, idx) => {
          pdf.text(lineText, colNoteX + 3, firstLineBaseline + idx * 4.0);
        });

        if (sbLayout.showSize && item.wrappedSize.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8.2);
          item.wrappedSize.forEach((sizeLine, idx) => {
            pdf.text(
              sizeLine,
              sbLayout.sizeX + sbLayout.sizeW / 2,
              firstLineBaseline + idx * 4.0,
              { align: 'center' }
            );
          });
        }

        if (block.isPolishBlock && item.wrappedPolish.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8.2);
          item.wrappedPolish.forEach((polishLine, idx) => {
            pdf.text(polishLine, sbLayout.polishX + sbLayout.polishW / 2, firstLineBaseline + idx * 4.0, {
              align: 'center',
            });
          });
        }

        if (sbLayout.showCustomerCol && item.wrappedCustomer.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.8);
          item.wrappedCustomer.forEach((custLine, idx) => {
            pdf.text(
              custLine,
              sbLayout.customerX + sbLayout.customerW / 2,
              firstLineBaseline + idx * 4.0,
              { align: 'center' }
            );
          });
        }

        if (sbLayout.showProjectCol && item.wrappedProject.length > 0) {
          pdf.setTextColor(...SLATE_700);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.6);
          item.wrappedProject.forEach((projLine, idx) => {
            pdf.text(
              projLine,
              sbLayout.projectX + sbLayout.projectW / 2,
              firstLineBaseline + idx * 4.0,
              { align: 'center' }
            );
          });
        }

        pdf.setTextColor(...(item.hasQty ? INK : SLATE_500));
        pdf.setFont('helvetica', item.hasQty ? 'bold' : 'normal');
        pdf.setFontSize(8.8);
        pdf.text(item.qtyText, colQtyX + colQtyW / 2, firstLineBaseline, { align: 'center' });

        y += item.rowH;
      });

      const hasShiftEbStrip = Boolean(
        block.isEdgeBandingBlock && sb.edgeBandingBreakdown?.hasMachineBreakdown
      );
      const shiftFooterH = dayTotalRowH + (hasShiftEbStrip ? edgeBreakdownStripH : 0);
      if (y + shiftFooterH > maxY) {
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.35);
        pdf.line(marginX, y, marginX + contentW, y);

        pdf.addPage();
        y = marginTop;
        drawDateBar(block.displayDate, multiContHint, true);
        drawShiftSubHeader(sb.shiftLabel, sb.operatorNames, true, sbUniformProject);
        drawBlockTableHeader(
          block.isAssemblyBlock,
          block.isPolishBlock,
          block.isEdgeBandingBlock,
          showSize,
          sbShowProjectCol,
          showCustomerCol
        );
      }

      // Per-shift subtotal row
      pdf.setFillColor(...SHADE_HEADER);
      pdf.rect(marginX, y, contentW, dayTotalRowH, 'F');

      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.36);
      pdf.line(marginX, y, marginX + contentW, y);
      pdf.setLineWidth(0.32);
      pdf.rect(marginX, y, contentW, dayTotalRowH, 'S');

      pdf.setDrawColor(...BORDER_LIGHT);
      pdf.setLineWidth(0.25);
      pdf.line(colQtyX, y, colQtyX, y + dayTotalRowH);

      pdf.setTextColor(...INK);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.4);
      pdf.text(
        toPdfSafeText(
          block.isEdgeBandingBlock
            ? `${sb.shiftLabel} Subtotal (R.Mtr)`
            : `${sb.shiftLabel} Subtotal`
        ),
        colNoteX + 3,
        y + 5.0
      );

      pdf.setTextColor(...SLATE_600);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.0);
      pdf.text(`Items: ${sb.lines.length}`, colQtyX - 3, y + 5.0, { align: 'right' });

      const shiftTotalText = sb.hasAnyQty ? formatParsedQty(sb.subtotalQty) : '0';
      pdf.setTextColor(...ORANGE_ACCENT);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.2);
      pdf.text(shiftTotalText, colQtyX + colQtyW / 2, y + 5.1, { align: 'center' });

      y += dayTotalRowH;

      if (hasShiftEbStrip && sb.edgeBandingBreakdown) {
        drawEdgeBandingBreakdownStrip(sb.edgeBandingBreakdown, `${sb.shiftLabel} Breakdown`);
      }

      if (sbIdx < block.shiftBlocks.length - 1) {
        y += 1.4;
      }
    });

    // Combined Day Total Row (All Shifts)
    if (y + dayTotalRowH > maxY) {
      pdf.addPage();
      y = marginTop;
      drawDateBar(block.displayDate, multiContHint, true);
    }

    pdf.setFillColor(...ORANGE_TINT);
    pdf.rect(marginX, y, contentW, dayTotalRowH, 'F');

    pdf.setDrawColor(...INK);
    pdf.setLineWidth(0.42);
    pdf.rect(marginX, y, contentW, dayTotalRowH, 'S');

    pdf.setDrawColor(...BORDER_LIGHT);
    pdf.setLineWidth(0.25);
    pdf.line(colQtyX, y, colQtyX, y + dayTotalRowH);

    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.8);
    pdf.text(
      block.isEdgeBandingBlock ? 'Day Total (All Shifts - R.Mtr)' : 'Day Total (All Shifts)',
      colNoteX + 3,
      y + 5.1
    );

    pdf.setTextColor(...SLATE_600);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.text(`Items: ${block.lines.length}`, colQtyX - 3, y + 5.1, { align: 'right' });

    const combinedDayText = block.hasAnyQty ? formatParsedQty(block.dayTotal) : '0';
    pdf.setTextColor(...ORANGE_ACCENT);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.6);
    pdf.text(combinedDayText, colQtyX + colQtyW / 2, y + 5.2, { align: 'center' });

    y += dayTotalRowH + gapAfterBlockMm;
  };

  if (metadata.isMultiEntity) {
    entityGroups.forEach((group) => {
      const entityLabel = toPdfSafeText(
        metadata.includeUnitInBlockHeader
          ? `Machine / Worker: ${group.machineOrOperator} (${group.unit} \u00B7 ${group.category})`
          : `Machine / Worker: ${group.machineOrOperator} (${group.category})`
      );
      const rightMeta = `${group.blocks.length} ${
        group.blocks.length === 1 ? 'date' : 'dates'
      } \u00B7 ${group.totalItemsCount} ${group.totalItemsCount === 1 ? 'item' : 'items'}`;

      const firstBlock = group.blocks[0];
      const firstRowH = firstBlock ? getFirstRowHeight(firstBlock) : 6.6;
      const minGroupStartH = entityBannerH + 2.2 + dateBarH + tableHeaderH + firstRowH;

      // Keep Machine / Worker section banner attached to its first date table
      if (y + minGroupStartH > maxY) {
        pdf.addPage();
        y = marginTop;
      }

      drawEntityBanner(entityLabel, rightMeta);

      group.blocks.forEach((block, blockIdx) => {
        const isLastInGroup = blockIdx === group.blocks.length - 1;
        renderDateBlock(
          block,
          toPdfSafeText(group.machineOrOperator),
          isLastInGroup ? 2.5 : 4.0
        );
      });

      // Clean Machine / Worker Subtotal Bar (+ optional Edge Banding Machine 1/2/3 breakdown)
      const hasGroupEbStrip = Boolean(
        group.isEdgeBandingGroup && group.edgeBandingBreakdown?.hasMachineBreakdown
      );
      if (y + entitySubtotalRowH + (hasGroupEbStrip ? edgeBreakdownStripH : 0) > maxY) {
        pdf.addPage();
        y = marginTop;
      }

      pdf.setFillColor(...SHADE_SOFT);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.4);
      pdf.rect(marginX, y, contentW, entitySubtotalRowH, 'FD');

      pdf.setDrawColor(...BORDER_LIGHT);
      pdf.setLineWidth(0.25);
      pdf.line(colQtyX, y, colQtyX, y + entitySubtotalRowH);

      pdf.setTextColor(...INK);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.8);
      pdf.text(
        toPdfSafeText(
          group.isEdgeBandingGroup
            ? `Subtotal - ${group.machineOrOperator} (R.Mtr)`
            : `Subtotal - ${group.machineOrOperator}`
        ),
        marginX + 3.5,
        y + 5.2
      );

      pdf.setTextColor(...SLATE_600);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.2);
      pdf.text(
        `Items: ${group.totalItemsCount} (${group.blocks.length} ${
          group.blocks.length === 1 ? 'date' : 'dates'
        })`,
        colQtyX - 3,
        y + 5.2,
        { align: 'right' }
      );

      pdf.setTextColor(...ORANGE_ACCENT);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.8);
      pdf.text(
        group.hasAnyQty ? formatParsedQty(group.totalQty) : '0',
        colQtyX + colQtyW / 2,
        y + 5.3,
        { align: 'center' }
      );

      y += entitySubtotalRowH;

      if (hasGroupEbStrip && group.edgeBandingBreakdown) {
        drawEdgeBandingBreakdownStrip(group.edgeBandingBreakdown, 'Edge Banding Totals');
      }

      y += 6.5;
    });
  } else {
    blocks.forEach((block) => {
      renderDateBlock(block, null, 5.0);
    });
  }

  // =========================================================================
  // 2B. EDGE BANDING MACHINE SUMMARY (Machine 1 / 2 / 3) FOR SINGLE EXPORT
  // =========================================================================
  if (edgeBandingSummary?.hasMachineBreakdown) {
    const ebCards: Array<{ label: string; value: string; highlight?: boolean }> = [
      ...EDGE_BANDING_SUB_MACHINES.map((m) => ({
        label: m,
        value: `${formatParsedQty(edgeBandingSummary.byMachine[m])} R.Mtr`,
      })),
    ];
    if (edgeBandingSummary.unassignedQty > 0) {
      ebCards.push({
        label: 'Other',
        value: `${formatParsedQty(edgeBandingSummary.unassignedQty)} R.Mtr`,
      });
    }
    ebCards.push({
      label: 'Combined Total',
      value: `${formatParsedQty(edgeBandingSummary.totalQty)} R.Mtr`,
      highlight: true,
    });

    const ebTitleH = 6.2;
    const ebBoxH = 12.6;
    if (y + ebTitleH + ebBoxH + 4 > maxY) {
      pdf.addPage();
      y = marginTop;
    }

    pdf.setTextColor(...INK);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.2);
    pdf.text('EDGE BANDING MACHINE SUMMARY (R.Mtr)', marginX, y + 4.3);
    y += ebTitleH;

    const cellW = contentW / ebCards.length;
    ebCards.forEach((card, idx) => {
      const cellX = marginX + idx * cellW;
      pdf.setFillColor(...(card.highlight ? ORANGE_TINT : WHITE));
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.35);
      pdf.rect(cellX, y, cellW, ebBoxH, 'FD');

      pdf.setTextColor(...(card.highlight ? ORANGE_ACCENT : SLATE_600));
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.6);
      pdf.text(card.label.toUpperCase(), cellX + cellW / 2, y + 4.6, { align: 'center' });

      pdf.setTextColor(...(card.highlight ? ORANGE_ACCENT : INK));
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.6);
      pdf.text(card.value, cellX + cellW / 2, y + 10.0, { align: 'center' });
    });

    y += ebBoxH + 5.5;
  }

  // =========================================================================
  // 2C. ULTRA-COMPACT CATEGORY-WISE PERIOD SUMMARY (3-Column Grid Cards)
  // =========================================================================
  if (includePeriodSummary && categorySummary && categorySummary.categories.length > 0) {
    const catSectionTitleH = 5.6;
    const catHeaderH = 5.4;
    const gridCols = 3;
    const gridColW = contentW / gridCols; // 62mm each across 186mm
    const baseGridRowH = 4.6;
    const cellLineStep = 3.1;

    const drawCategorySectionHeading = (isContinuation = false) => {
      pdf.setTextColor(...INK);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.8);
      pdf.text(
        isContinuation
          ? 'CATEGORY-WISE PERIOD SUMMARY (CONTINUED)'
          : 'CATEGORY-WISE PERIOD SUMMARY',
        marginX,
        y + 3.8
      );

      pdf.setTextColor(...SLATE_600);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.2);
      pdf.text(
        toPdfSafeText(
          `${metadata.dateRangeLabel} | ${categorySummary.totalCategoriesCount} ${
            categorySummary.totalCategoriesCount === 1 ? 'Category' : 'Categories'
          }`
        ),
        marginX + contentW,
        y + 3.8,
        { align: 'right' }
      );
      y += catSectionTitleH;
    };

    const drawCompactCategoryHeader = (
      categoryName: string,
      totalCategoryQty: number,
      isContinuation = false
    ) => {
      pdf.setFillColor(...SHADE_HEADER);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.32);
      pdf.rect(marginX, y, contentW, catHeaderH, 'FD');

      pdf.setFillColor(...ORANGE_BRAND);
      pdf.rect(marginX, y, 2.0, catHeaderH, 'F');

      pdf.setTextColor(...INK);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.text(
        toPdfSafeText(
          isContinuation
            ? `${categoryName.toUpperCase()} (CONT.)`
            : categoryName.toUpperCase()
        ),
        marginX + 4.2,
        y + 3.7
      );

      pdf.setTextColor(...ORANGE_ACCENT);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.9);
      pdf.text(
        `Total: ${formatParsedQty(totalCategoryQty)}`,
        marginX + contentW - 2.6,
        y + 3.7,
        { align: 'right' }
      );

      y += catHeaderH;
    };

    // Pre-measure every category's 3-column rows cleanly so text never clips or overlaps
    const measuredCategories = categorySummary.categories.map((catGroup) => {
      const rows: Array<{
        cells: Array<{ nameLines: string[]; qtyText: string } | null>;
        rowH: number;
      }> = [];

      for (let i = 0; i < catGroup.items.length; i += gridCols) {
        const rowSlice = catGroup.items.slice(i, i + gridCols);
        let maxLines = 1;
        const cells: Array<{ nameLines: string[]; qtyText: string } | null> = [];

        for (let c = 0; c < gridCols; c += 1) {
          const item = rowSlice[c];
          if (!item) {
            cells.push(null);
            continue;
          }
          const qtyText = formatParsedQty(item.totalQty);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(7.4);
          const qtyW = pdf.getTextWidth(`: ${qtyText}`);

          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.2);
          const safeName = toPdfSafeText(item.displayName) || '-';
          const availNameW = Math.max(22, gridColW - qtyW - 5.2);
          const nameLines = pdf.splitTextToSize(safeName, availNameW) as string[];
          if (nameLines.length > maxLines) {
            maxLines = nameLines.length;
          }
          cells.push({ nameLines, qtyText });
        }

        const rowH = Math.max(baseGridRowH, maxLines * cellLineStep + 1.6);
        rows.push({ cells, rowH });
      }

      return { catGroup, rows };
    });

    const firstCatFirstRowH = measuredCategories[0]?.rows[0]?.rowH ?? baseGridRowH;
    if (y + catSectionTitleH + catHeaderH + firstCatFirstRowH > maxY) {
      pdf.addPage();
      y = marginTop;
    }

    drawCategorySectionHeading(false);

    measuredCategories.forEach(({ catGroup, rows }, catIdx) => {
      const firstRowH = rows[0]?.rowH ?? baseGridRowH;
      if (catIdx > 0 && y + catHeaderH + firstRowH > maxY) {
        pdf.addPage();
        y = marginTop;
        drawCategorySectionHeading(true);
      }

      drawCompactCategoryHeader(catGroup.category, catGroup.totalQty, false);

      rows.forEach((row, rowIdx) => {
        if (y + row.rowH > maxY) {
          pdf.setDrawColor(...INK);
          pdf.setLineWidth(0.32);
          pdf.line(marginX, y, marginX + contentW, y);

          pdf.addPage();
          y = marginTop;
          drawCategorySectionHeading(true);
          drawCompactCategoryHeader(catGroup.category, catGroup.totalQty, true);
        }

        const bg = rowIdx % 2 === 1 ? SHADE_SOFT : WHITE;
        pdf.setFillColor(...bg);
        pdf.rect(marginX, y, contentW, row.rowH, 'F');

        // Light internal grid lines
        pdf.setDrawColor(...BORDER_LIGHT);
        pdf.setLineWidth(0.18);
        pdf.line(marginX, y + row.rowH, marginX + contentW, y + row.rowH);
        for (let c = 1; c < gridCols; c += 1) {
          const dividerX = marginX + c * gridColW;
          pdf.line(dividerX, y, dividerX, y + row.rowH);
        }

        // Crisp dark outer left & right borders
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.32);
        pdf.line(marginX, y, marginX, y + row.rowH);
        pdf.line(marginX + contentW, y, marginX + contentW, y + row.rowH);

        const baseY = y + 3.2;

        row.cells.forEach((cell, colIdx) => {
          if (!cell) return;
          const cellX = marginX + colIdx * gridColW;

          pdf.setTextColor(...INK);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7.2);
          cell.nameLines.forEach((lineText, lineIdx) => {
            const displayLine =
              lineIdx === cell.nameLines.length - 1 ? `${lineText}:` : lineText;
            pdf.text(displayLine, cellX + 2.2, baseY + lineIdx * cellLineStep);
          });

          pdf.setTextColor(...ORANGE_ACCENT);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(7.4);
          pdf.text(cell.qtyText, cellX + gridColW - 2.2, baseY, { align: 'right' });
        });

        y += row.rowH;
      });

      // Crisp bottom closing rule for the category card
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.32);
      pdf.line(marginX, y, marginX + contentW, y);

      y += 2.4;
    });

    y += 2.6;
  }

  // =========================================================================
  // 2E. OPTIONAL LOW / HIGH OUTPUT DAY SUMMARY (Only when toggled ON)
  // =========================================================================
  if (includeOutputDaySummary && outputBenchmark && outputBenchmark.entities.length > 0) {
    const outTitleH = 5.6;

    const drawOutputBenchmarkHeading = (isContinuation = false) => {
      pdf.setTextColor(...INK);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.8);
      pdf.text(
        isContinuation
          ? 'LOW / HIGH OUTPUT DAY SUMMARY (CONTINUED)'
          : 'LOW / HIGH OUTPUT DAY SUMMARY',
        marginX,
        y + 3.8
      );
      pdf.setTextColor(...SLATE_600);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.1);
      pdf.text(
        'Less Work: <50% of Avg | High Work: >=140% of Avg',
        marginX + contentW,
        y + 3.8,
        { align: 'right' }
      );
      y += outTitleH;
    };

    if (outputBenchmark.entities.length === 1) {
      const single = outputBenchmark.entities[0];
      const { benchmark } = single;
      const unitSuffix = single.isEdgeBanding ? ' R.Mtr' : '';

      const lowText =
        benchmark.lowDays.length > 0
          ? benchmark.lowDays
              .map((d) => `${d.displayDate}: ${formatParsedQty(d.qty)}${unitSuffix} (${d.pctOfAvg}%)`)
              .join('  |  ')
          : 'None (no day below 50% of average)';
      const highText =
        benchmark.highDays.length > 0
          ? benchmark.highDays
              .map((d) => `${d.displayDate}: ${formatParsedQty(d.qty)}${unitSuffix} (${d.pctOfAvg}%)`)
              .join('  |  ')
          : 'None (no day at or above 140% of average)';

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.4);
      const labelColW = 36;
      const valueColW = contentW - labelColW - 5;
      const lowLines = pdf.splitTextToSize(toPdfSafeText(lowText), valueColW) as string[];
      const highLines = pdf.splitTextToSize(toPdfSafeText(highText), valueColW) as string[];

      const metricBarH = 11.2;
      const lowRowH = Math.max(6.2, lowLines.length * 3.4 + 2.8);
      const highRowH = Math.max(6.2, highLines.length * 3.4 + 2.8);
      const totalBlockH = outTitleH + metricBarH + lowRowH + highRowH;

      if (y + totalBlockH > maxY) {
        pdf.addPage();
        y = marginTop;
      }

      drawOutputBenchmarkHeading(false);

      // 3-Column Metric Bar
      const metricCellW = contentW / 3;
      pdf.setFillColor(...WHITE);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.32);
      pdf.rect(marginX, y, contentW, metricBarH, 'FD');

      pdf.setFillColor(...SHADE_HEADER);
      pdf.rect(marginX, y, metricCellW, metricBarH, 'F');
      pdf.setFillColor(...ROSE_TINT);
      pdf.rect(marginX + metricCellW, y, metricCellW, metricBarH, 'F');
      pdf.setFillColor(...EMERALD_TINT);
      pdf.rect(marginX + metricCellW * 2, y, metricCellW, metricBarH, 'F');

      pdf.setDrawColor(...BORDER_LIGHT);
      pdf.setLineWidth(0.22);
      pdf.line(marginX + metricCellW, y, marginX + metricCellW, y + metricBarH);
      pdf.line(marginX + metricCellW * 2, y, marginX + metricCellW * 2, y + metricBarH);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.32);
      pdf.rect(marginX, y, contentW, metricBarH, 'S');

      const singleMetrics = [
        {
          label: `AVERAGE DAY TOTAL (${benchmark.daysCount} DAYS)`,
          value: `${formatParsedQty(benchmark.averageDayTotal)}${unitSuffix}`,
          color: INK,
        },
        {
          label: `LESS WORK DAYS (<${formatParsedQty(benchmark.lowThreshold)}${unitSuffix})`,
          value: `${benchmark.lowDays.length} ${benchmark.lowDays.length === 1 ? 'Day' : 'Days'}`,
          color: benchmark.lowDays.length > 0 ? ROSE_TEXT : SLATE_600,
        },
        {
          label: `HIGH WORK DAYS (>=${formatParsedQty(benchmark.highThreshold)}${unitSuffix})`,
          value: `${benchmark.highDays.length} ${benchmark.highDays.length === 1 ? 'Day' : 'Days'}`,
          color: benchmark.highDays.length > 0 ? EMERALD_TEXT : SLATE_600,
        },
      ];

      singleMetrics.forEach((metric, idx) => {
        const cx = marginX + idx * metricCellW + metricCellW / 2;
        pdf.setTextColor(...SLATE_600);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(6.4);
        pdf.text(toPdfSafeText(metric.label), cx, y + 4.0, { align: 'center' });

        pdf.setTextColor(...metric.color);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.4);
        pdf.text(toPdfSafeText(metric.value), cx, y + 9.2, { align: 'center' });
      });

      y += metricBarH;

      // Less Work Dates Row
      pdf.setFillColor(...WHITE);
      pdf.rect(marginX, y, contentW, lowRowH, 'F');
      pdf.setFillColor(...ROSE_TINT);
      pdf.rect(marginX, y, labelColW, lowRowH, 'F');
      pdf.setDrawColor(...BORDER_LIGHT);
      pdf.setLineWidth(0.2);
      pdf.line(marginX + labelColW, y, marginX + labelColW, y + lowRowH);
      pdf.line(marginX, y + lowRowH, marginX + contentW, y + lowRowH);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.32);
      pdf.line(marginX, y, marginX, y + lowRowH);
      pdf.line(marginX + contentW, y, marginX + contentW, y + lowRowH);

      pdf.setTextColor(...ROSE_TEXT);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.4);
      pdf.text('LESS WORK (<50%)', marginX + 2.4, y + 4.1);

      pdf.setTextColor(...(benchmark.lowDays.length > 0 ? INK : SLATE_500));
      pdf.setFont('helvetica', benchmark.lowDays.length > 0 ? 'bold' : 'normal');
      pdf.setFontSize(7.3);
      lowLines.forEach((line, idx) => {
        pdf.text(line, marginX + labelColW + 2.5, y + 4.1 + idx * 3.4);
      });
      y += lowRowH;

      // High Work Dates Row
      pdf.setFillColor(...WHITE);
      pdf.rect(marginX, y, contentW, highRowH, 'F');
      pdf.setFillColor(...EMERALD_TINT);
      pdf.rect(marginX, y, labelColW, highRowH, 'F');
      pdf.setDrawColor(...BORDER_LIGHT);
      pdf.setLineWidth(0.2);
      pdf.line(marginX + labelColW, y, marginX + labelColW, y + highRowH);
      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.32);
      pdf.line(marginX, y, marginX, y + highRowH);
      pdf.line(marginX + contentW, y, marginX + contentW, y + highRowH);
      pdf.line(marginX, y + highRowH, marginX + contentW, y + highRowH);

      pdf.setTextColor(...EMERALD_TEXT);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.4);
      pdf.text('HIGH WORK (>=140%)', marginX + 2.4, y + 4.1);

      pdf.setTextColor(...(benchmark.highDays.length > 0 ? INK : SLATE_500));
      pdf.setFont('helvetica', benchmark.highDays.length > 0 ? 'bold' : 'normal');
      pdf.setFontSize(7.3);
      highLines.forEach((line, idx) => {
        pdf.text(line, marginX + labelColW + 2.5, y + 4.1 + idx * 3.4);
      });
      y += highRowH + 4.5;
    } else {
      // Multi-entity compact benchmark table
      const tblHeaderH = 6.2;
      const colEntityW = 46;
      const colAvgW = 24;
      const colLowW = 58;
      const colHighW = contentW - colEntityW - colAvgW - colLowW; // 58mm
      const colEntityX = marginX;
      const colAvgX = colEntityX + colEntityW;
      const colLowX = colAvgX + colAvgW;
      const colHighX = colLowX + colLowW;

      const drawMultiBenchmarkHeader = (isContinuation = false) => {
        drawOutputBenchmarkHeading(isContinuation);
        pdf.setFillColor(...DARK_HEADER);
        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.32);
        pdf.rect(marginX, y, contentW, tblHeaderH, 'FD');

        pdf.setDrawColor(...SLATE_700);
        pdf.setLineWidth(0.2);
        pdf.line(colAvgX, y, colAvgX, y + tblHeaderH);
        pdf.line(colLowX, y, colLowX, y + tblHeaderH);
        pdf.line(colHighX, y, colHighX, y + tblHeaderH);

        pdf.setTextColor(...WHITE);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.4);
        pdf.text('Machine / Operator', colEntityX + 2.4, y + 4.2);
        pdf.text('Avg / Day', colAvgX + colAvgW / 2, y + 4.2, { align: 'center' });
        pdf.text('Less Work (<50%)', colLowX + 2.4, y + 4.2);
        pdf.text('High Work (>=140%)', colHighX + 2.4, y + 4.2);
        y += tblHeaderH;
      };

      const measuredRows = outputBenchmark.entities.map((ent) => {
        const unitSuffix = ent.isEdgeBanding ? ' R.Mtr' : '';
        const lowStr =
          ent.benchmark.lowDays.length > 0
            ? ent.benchmark.lowDays
                .map((d) => `${d.displayDate}: ${formatParsedQty(d.qty)} (${d.pctOfAvg}%)`)
                .join(', ')
            : '-';
        const highStr =
          ent.benchmark.highDays.length > 0
            ? ent.benchmark.highDays
                .map((d) => `${d.displayDate}: ${formatParsedQty(d.qty)} (${d.pctOfAvg}%)`)
                .join(', ')
            : '-';

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.2);
        const entLines = pdf.splitTextToSize(
          toPdfSafeText(ent.machineOrOperator),
          colEntityW - 4.5
        ) as string[];

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.0);
        const lowLines = pdf.splitTextToSize(toPdfSafeText(lowStr), colLowW - 4.5) as string[];
        const highLines = pdf.splitTextToSize(toPdfSafeText(highStr), colHighW - 4.5) as string[];
        const maxLines = Math.max(entLines.length, lowLines.length, highLines.length, 1);
        const rowH = Math.max(5.6, maxLines * 3.2 + 2.2);

        return {
          ent,
          avgText: `${formatParsedQty(ent.benchmark.averageDayTotal)}${unitSuffix}`,
          entLines,
          lowLines,
          highLines,
          hasLow: ent.benchmark.lowDays.length > 0,
          hasHigh: ent.benchmark.highDays.length > 0,
          rowH,
        };
      });

      const firstRowH = measuredRows[0]?.rowH ?? 6;
      if (y + outTitleH + tblHeaderH + firstRowH > maxY) {
        pdf.addPage();
        y = marginTop;
      }

      drawMultiBenchmarkHeader(false);

      measuredRows.forEach((row, idx) => {
        if (y + row.rowH > maxY) {
          pdf.setDrawColor(...INK);
          pdf.setLineWidth(0.32);
          pdf.line(marginX, y, marginX + contentW, y);
          pdf.addPage();
          y = marginTop;
          drawMultiBenchmarkHeader(true);
        }

        const bg = idx % 2 === 1 ? SHADE_SOFT : WHITE;
        pdf.setFillColor(...bg);
        pdf.rect(marginX, y, contentW, row.rowH, 'F');

        pdf.setDrawColor(...BORDER_LIGHT);
        pdf.setLineWidth(0.18);
        pdf.line(marginX, y + row.rowH, marginX + contentW, y + row.rowH);
        pdf.line(colAvgX, y, colAvgX, y + row.rowH);
        pdf.line(colLowX, y, colLowX, y + row.rowH);
        pdf.line(colHighX, y, colHighX, y + row.rowH);

        pdf.setDrawColor(...INK);
        pdf.setLineWidth(0.32);
        pdf.line(marginX, y, marginX, y + row.rowH);
        pdf.line(marginX + contentW, y, marginX + contentW, y + row.rowH);

        const baseY = y + 3.6;
        pdf.setTextColor(...INK);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.2);
        row.entLines.forEach((line, lIdx) => {
          pdf.text(line, colEntityX + 2.4, baseY + lIdx * 3.2);
        });

        pdf.setTextColor(...INK);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.4);
        pdf.text(toPdfSafeText(row.avgText), colAvgX + colAvgW / 2, baseY, { align: 'center' });

        pdf.setTextColor(...(row.hasLow ? ROSE_TEXT : SLATE_500));
        pdf.setFont('helvetica', row.hasLow ? 'bold' : 'normal');
        pdf.setFontSize(7.0);
        row.lowLines.forEach((line, lIdx) => {
          pdf.text(line, colLowX + 2.4, baseY + lIdx * 3.2);
        });

        pdf.setTextColor(...(row.hasHigh ? EMERALD_TEXT : SLATE_500));
        pdf.setFont('helvetica', row.hasHigh ? 'bold' : 'normal');
        pdf.setFontSize(7.0);
        row.highLines.forEach((line, lIdx) => {
          pdf.text(line, colHighX + 2.4, baseY + lIdx * 3.2);
        });

        y += row.rowH;
      });

      pdf.setDrawColor(...INK);
      pdf.setLineWidth(0.32);
      pdf.line(marginX, y, marginX + contentW, y);
      y += 4.5;
    }
  }

  // =========================================================================
  // 3. BOLD GRAND TOTAL BOX (Clean footer total without duplicate Day-Wise Summary table)
  // =========================================================================
  const grandTotalH = 9.0;
  const sumDateW = 76;
  const sumItemsW = 55;
  const sumTotalW = contentW - sumDateW - sumItemsW; // 55mm
  const sumDateX = marginX;
  const sumItemsX = sumDateX + sumDateW;
  const sumTotalX = sumItemsX + sumItemsW;

  if (y + grandTotalH > maxY) {
    pdf.addPage();
    y = marginTop;
  }

  // Bold Grand Total Box
  pdf.setFillColor(...ORANGE_TINT);
  pdf.rect(marginX, y, contentW, grandTotalH, 'F');

  // Heavy top rule + bold outer frame
  pdf.setDrawColor(...INK);
  pdf.setLineWidth(0.55);
  pdf.line(marginX, y, marginX + contentW, y);
  pdf.setLineWidth(0.45);
  pdf.rect(marginX, y, contentW, grandTotalH, 'S');

  pdf.setDrawColor(...BORDER_LIGHT);
  pdf.setLineWidth(0.25);
  pdf.line(sumItemsX, y, sumItemsX, y + grandTotalH);
  pdf.line(sumTotalX, y, sumTotalX, y + grandTotalH);

  pdf.setTextColor(...INK);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.8);
  pdf.text('GRAND TOTAL', sumDateX + 3.5, y + 5.8);

  pdf.setTextColor(...SLATE_600);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.6);
  pdf.text(
    `(${dailySummary.length} ${dailySummary.length === 1 ? 'date' : 'dates'})`,
    sumDateX + 31.5,
    y + 5.7
  );

  pdf.setTextColor(...INK);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(
    isAssemblyOrPolishReport
      ? `${totalItemCount} ${totalItemCount === 1 ? 'item' : 'items'}`
      : `${totalItemCount} ${totalItemCount === 1 ? 'entry' : 'entries'}`,
    sumItemsX + sumItemsW / 2,
    y + 5.9,
    { align: 'center' }
  );

  pdf.setTextColor(...ORANGE_ACCENT);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(
    hasAnyQty ? formatParsedQty(totalQty) : '0',
    sumTotalX + sumTotalW / 2,
    y + 6.0,
    { align: 'center' }
  );

  // =========================================================================
  // 4. CLEAN PAGE FOOTERS (Page X of Y)
  // =========================================================================
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    pdf.setPage(p);
    pdf.setDrawColor(...BORDER_LIGHT);
    pdf.setLineWidth(0.25);
    pdf.line(marginX, pageH - 11, marginX + contentW, pageH - 11);

    pdf.setTextColor(...SLATE_500);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.text(
      toPdfSafeText(`SWARAJ FURNITURE \u00B7 Production Log Report (${metadata.dateRangeLabel})`),
      marginX,
      pageH - 7
    );
    pdf.text(`Page ${p} of ${totalPages}`, marginX + contentW, pageH - 7, { align: 'right' });
  }

  // Trigger clean client-side PDF download
  const rangeSuffix = filter.allDates
    ? 'All-Dates'
    : `${filter.fromDate || 'Start'}-to-${filter.toDate || 'End'}`;
  const filename = `Swaraj-${sanitizeFilenameSegment(filenameSlug)}-${rangeSuffix}.pdf`;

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

  return filename;
}
