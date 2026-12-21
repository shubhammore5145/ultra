import { useEffect, useMemo, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Printer, Search, X, CheckSquare, Square, Eye, ListChecks } from 'lucide-react';
import type { Product } from '../../types';
import { printHtmlThermal } from '../../lib/printThermalHtml';

interface NonBarcodePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  shopName?: string;
}

type FilterMode = 'no-barcode' | 'no-barcode-or-loose' | 'all';
type PrintLayout = 'row-band' | 'card-grid' | 'table';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLetterGroup(name: string): string {
  const first = (name || '').trim().charAt(0).toUpperCase();
  if (first >= 'A' && first <= 'Z') return first;
  return '#';
}

function generateBarcodeSvgHtml(value: string, compact = false): string {
  const clean = String(value || '').trim();
  if (!clean || typeof document === 'undefined') return '';
  try {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const barWidth = clean.length <= 6 ? (compact ? 1.5 : 1.7) : (compact ? 1.05 : 1.2);
    JsBarcode(svg, clean, {
      format: 'CODE128',
      width: barWidth,
      height: compact ? 22 : 26,
      displayValue: false,
      margin: 1,
      background: '#ffffff',
      lineColor: '#000000'
    });
    svg.setAttribute('style', 'max-width:100%;height:auto;display:block;margin:0 auto;');
    return svg.outerHTML;
  } catch {
    return '';
  }
}

export function NonBarcodePrintModal({
  isOpen,
  onClose,
  products,
  shopName = 'Kirana Store'
}: NonBarcodePrintModalProps) {
  const [activeView, setActiveView] = useState<'select' | 'preview'>('select');
  const [filterMode, setFilterMode] = useState<FilterMode>('no-barcode');
  const [printLayout, setPrintLayout] = useState<PrintLayout>('row-band');
  const [searchQuery, setSearchQuery] = useState('');
  const [showPrice, setShowPrice] = useState(true);
  const [showUnit, setShowUnit] = useState(true);
  const [showShortCode, setShowShortCode] = useState(true);
  const [showBarcode, setShowBarcode] = useState(true);
  const [showPaperCheckboxes, setShowPaperCheckboxes] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const noBarcodeCount = useMemo(
    () => products.filter((p) => !p.barcode || !String(p.barcode).trim()).length,
    [products]
  );

  const noBarcodeOrLooseCount = useMemo(
    () =>
      products.filter(
        (p) => !p.barcode || !String(p.barcode).trim() || Boolean(p.isLoose) || Boolean(p.shortCode)
      ).length,
    [products]
  );

  const modeProducts = useMemo(() => {
    const base = products.filter((p) => {
      const hasBarcode = Boolean(p.barcode && String(p.barcode).trim());
      if (filterMode === 'no-barcode') return !hasBarcode;
      if (filterMode === 'no-barcode-or-loose') {
        return !hasBarcode || Boolean(p.isLoose) || Boolean(p.shortCode);
      }
      return true;
    });

    return [...base].sort((a, b) =>
      (a.name || '').trim().localeCompare((b.name || '').trim(), undefined, { sensitivity: 'base' })
    );
  }, [products, filterMode]);

  // Auto-select matching items when modal opens or filterMode changes
  useEffect(() => {
    if (!isOpen) return;
    setSelectedIds(new Set(modeProducts.map((p) => p.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, filterMode]);

  // Reset search & pick best initial filter only when opening the modal
  useEffect(() => {
    if (!isOpen) return;
    if (noBarcodeCount === 0 && noBarcodeOrLooseCount > 0) {
      setFilterMode('no-barcode-or-loose');
    } else {
      setFilterMode('no-barcode');
    }
    setActiveView('select');
    setSearchQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return modeProducts;
    return modeProducts.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        String(p.shortCode || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q)
    );
  }, [modeProducts, searchQuery]);

  const groupedVisible = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const p of visibleProducts) {
      const key = getLetterGroup(p.name);
      const arr = map.get(key) || [];
      arr.push(p);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b);
    });
  }, [visibleProducts]);

  const groupedSelectedForPrint = useMemo(() => {
    const chosen = modeProducts.filter((p) => selectedIds.has(p.id));
    const map = new Map<string, Product[]>();
    for (const p of chosen) {
      const key = getLetterGroup(p.name);
      const arr = map.get(key) || [];
      arr.push(p);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === '#') return 1;
      if (b === '#') return -1;
      return a.localeCompare(b);
    });
  }, [modeProducts, selectedIds]);

  const selectedCount = useMemo(
    () => modeProducts.filter((p) => selectedIds.has(p.id)).length,
    [modeProducts, selectedIds]
  );

  // Memoize printable body markup so Live Preview and Print Output stay 100% identical
  const printableContentHtml = useMemo(() => {
    if (!isOpen || selectedCount === 0) return '';

    const nowStr = new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });

    const renderCardInner = (p: Product, compactBarcode: boolean) => {
      const barcodeTrimmed = String(p.barcode || '').trim();
      const quickCodeTrimmed = String(p.shortCode || '').trim();
      const effectiveScanCode = barcodeTrimmed || quickCodeTrimmed;
      const barcodeSvg = showBarcode && effectiveScanCode ? generateBarcodeSvgHtml(effectiveScanCode, compactBarcode) : '';
      const hasMrpDiscount = Number(p.mrp || 0) > Number(p.sellingPrice || 0);

      return `
        <div class="item-card">
          <div class="card-top">
            <div class="card-title-wrap">
              ${showPaperCheckboxes ? '<span class="chk">&#9744;</span>' : ''}
              <span class="card-name">${escapeHtml(p.name || 'Unnamed')}</span>
            </div>
            ${showPrice ? `<span class="card-price">&#8377;${Number(p.sellingPrice || 0)}</span>` : ''}
          </div>
          ${
            (showUnit && p.unit) || (showShortCode && quickCodeTrimmed) || (showPrice && hasMrpDiscount)
              ? `<div class="card-meta">
                  <span>
                    ${showUnit && p.unit ? `<span class="meta-pill">${escapeHtml(p.unit)}</span>` : ''}
                    ${showShortCode && quickCodeTrimmed ? `<span class="code-pill">QC: #${escapeHtml(quickCodeTrimmed)}</span>` : ''}
                  </span>
                  ${showPrice && hasMrpDiscount ? `<span class="mrp">MRP &#8377;${Number(p.mrp)}</span>` : ''}
                </div>`
              : ''
          }
          ${
            showBarcode && effectiveScanCode
              ? `<div class="barcode-box">
                  ${barcodeSvg}
                  <div class="barcode-text">${barcodeTrimmed ? escapeHtml(barcodeTrimmed) : `Quick Code: ${escapeHtml(quickCodeTrimmed)}`}</div>
                </div>`
              : ''
          }
        </div>
      `;
    };

    let bodyHtml = '';

    if (printLayout === 'row-band') {
      bodyHtml = groupedSelectedForPrint
        .map(
          ([letter, items]) => `
          <div class="letter-band">
            <div class="band-left">
              <div class="band-letter">${escapeHtml(letter)}</div>
              <div class="band-count">${items.length}</div>
            </div>
            <div class="band-grid">
              ${items.map((p) => renderCardInner(p, true)).join('')}
            </div>
          </div>
        `
        )
        .join('');
    } else if (printLayout === 'card-grid') {
      bodyHtml = groupedSelectedForPrint
        .map(
          ([letter, items]) => `
          <div class="section-block">
            <div class="section-header">
              <span class="section-letter">${escapeHtml(letter)}</span>
              <span class="section-label">Items starting with "${escapeHtml(letter)}"</span>
              <span class="section-count">${items.length} ${items.length === 1 ? 'item' : 'items'}</span>
            </div>
            <div class="section-grid">
              ${items.map((p) => renderCardInner(p, false)).join('')}
            </div>
          </div>
        `
        )
        .join('');
    } else {
      const colSpan =
        1 +
        (showPaperCheckboxes ? 1 : 0) +
        (showUnit ? 1 : 0) +
        (showShortCode ? 1 : 0) +
        (showBarcode ? 1 : 0) +
        (showPrice ? 1 : 0);

      const tableRows = groupedSelectedForPrint
        .map(([letter, items]) => {
          const groupHeader = `
            <tr class="tbl-group-row">
              <td colspan="${colSpan}">
                <span class="tbl-letter">${escapeHtml(letter)}</span>
                <span class="tbl-group-text">${items.length} ${items.length === 1 ? 'item' : 'items'}</span>
              </td>
            </tr>
          `;
          const itemRows = items
            .map((p) => {
              const barcodeTrimmed = String(p.barcode || '').trim();
              const quickCodeTrimmed = String(p.shortCode || '').trim();
              const effectiveScanCode = barcodeTrimmed || quickCodeTrimmed;
              const svgHtml = showBarcode && effectiveScanCode ? generateBarcodeSvgHtml(effectiveScanCode, true) : '';
              const barcodeCellHtml =
                showBarcode && effectiveScanCode
                  ? `<div class="tbl-barcode">${svgHtml}<div class="barcode-text">${barcodeTrimmed ? escapeHtml(barcodeTrimmed) : `QC: ${escapeHtml(quickCodeTrimmed)}`}</div></div>`
                  : '<span class="muted">—</span>';
              return `
                <tr class="tbl-item-row">
                  ${showPaperCheckboxes ? '<td class="center chk-cell">&#9744;</td>' : ''}
                  <td class="name-cell">${escapeHtml(p.name || 'Unnamed')}</td>
                  ${showUnit ? `<td class="center">${escapeHtml(p.unit || '—')}</td>` : ''}
                  ${showShortCode ? `<td class="center">${quickCodeTrimmed ? `<span class="code-pill">#${escapeHtml(quickCodeTrimmed)}</span>` : '—'}</td>` : ''}
                  ${showBarcode ? `<td class="center">${barcodeCellHtml}</td>` : ''}
                  ${showPrice ? `<td class="right price-cell">&#8377;${Number(p.sellingPrice || 0)}</td>` : ''}
                </tr>
              `;
            })
            .join('');
          return groupHeader + itemRows;
        })
        .join('');

      bodyHtml = `
        <table class="reg-table">
          <thead>
            <tr>
              ${showPaperCheckboxes ? '<th style="width:28px;" class="center">[ ]</th>' : ''}
              <th>Product Name</th>
              ${showUnit ? '<th style="width:65px;" class="center">Unit</th>' : ''}
              ${showShortCode ? '<th style="width:78px;" class="center">Quick Code</th>' : ''}
              ${showBarcode ? '<th style="width:150px;" class="center">Barcode &amp; No.</th>' : ''}
              ${showPrice ? '<th style="width:72px;" class="right">Price</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
        </table>
      `;
    }

    return `
      <div class="sheet-root">
        <div class="sheet-header">
          <div>
            <h1 class="sheet-title">${escapeHtml(shopName)} — Product Reference Sheet (A–Z)</h1>
            <div class="sheet-sub">
              ${filterMode === 'no-barcode' ? 'Non-Barcode Products' : filterMode === 'no-barcode-or-loose' ? 'Non-Barcode & Loose / Short-Code Items' : 'All Selected Products'} • Grouped Alphabetically
            </div>
          </div>
          <div class="sheet-meta">
            <div>Date: ${escapeHtml(nowStr)}</div>
            <div>Items: ${selectedCount}</div>
          </div>
        </div>
        ${bodyHtml}
      </div>
    `;
  }, [
    isOpen,
    selectedCount,
    groupedSelectedForPrint,
    printLayout,
    showBarcode,
    showPaperCheckboxes,
    showPrice,
    showShortCode,
    showUnit,
    shopName,
    filterMode
  ]);

  if (!isOpen) return null;

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (items: Product[]) => {
    const allChecked = items.every((p) => selectedIds.has(p.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of items) {
        if (allChecked) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of visibleProducts) next.add(p.id);
      return next;
    });
  };

  const clearAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const p of visibleProducts) next.delete(p.id);
      return next;
    });
  };

  const SHEET_STYLES = `
    * { box-sizing: border-box; }
    .sheet-root {
      font-family: 'Segoe UI', Arial, sans-serif;
      color: #111827;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.35;
    }
    .sheet-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #111827;
      padding-bottom: 6px;
      margin-bottom: 10px;
    }
    .sheet-title {
      font-size: 15px;
      font-weight: 800;
      margin: 0;
      color: #000000;
    }
    .sheet-sub {
      font-size: 10.5px;
      color: #4b5563;
      margin-top: 2px;
    }
    .sheet-meta {
      text-align: right;
      font-size: 10.5px;
      font-weight: 700;
      color: #111827;
    }

    /* Layout 1: One Row Band per Letter */
    .letter-band {
      display: flex;
      align-items: stretch;
      border: 1px solid #9ca3af;
      border-radius: 6px;
      margin-bottom: 7px;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
      background: #ffffff;
    }
    .band-left {
      width: 38px;
      min-width: 38px;
      background: #f3f4f6;
      border-right: 1.5px solid #6b7280;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 6px 2px;
    }
    .band-letter {
      font-size: 16px;
      font-weight: 900;
      color: #000000;
      line-height: 1;
    }
    .band-count {
      font-size: 9px;
      font-weight: 700;
      color: #4b5563;
      margin-top: 3px;
    }
    .band-grid {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
      padding: 6px;
    }

    /* Layout 2: Letter Sections + Cards */
    .section-block {
      margin-bottom: 10px;
    }
    .section-header {
      display: flex;
      align-items: center;
      gap: 8px;
      background: #f3f4f6;
      border: 1px solid #9ca3af;
      border-left: 4px solid #111827;
      border-radius: 4px;
      padding: 4px 8px;
      margin-bottom: 6px;
      page-break-after: avoid;
      break-after: avoid;
    }
    .section-letter {
      font-size: 14px;
      font-weight: 900;
      color: #000000;
    }
    .section-label {
      font-size: 11px;
      font-weight: 700;
      color: #1f2937;
    }
    .section-count {
      margin-left: auto;
      font-size: 10px;
      font-weight: 700;
      color: #4b5563;
    }
    .section-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }

    /* Shared Uniform Item Card */
    .item-card {
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 5px 7px;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 3px;
      page-break-inside: avoid;
      break-inside: avoid;
      min-width: 0;
    }
    .card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 6px;
    }
    .card-title-wrap {
      display: flex;
      align-items: flex-start;
      gap: 4px;
      min-width: 0;
      flex: 1;
    }
    .chk {
      font-size: 12px;
      line-height: 1.1;
      flex-shrink: 0;
    }
    .card-name {
      font-weight: 700;
      font-size: 11px;
      color: #000000;
      word-break: break-word;
      overflow-wrap: anywhere;
      line-height: 1.25;
    }
    .card-price {
      font-weight: 900;
      font-size: 11.5px;
      color: #000000;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .card-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      font-size: 9.5px;
      color: #4b5563;
    }
    .meta-pill {
      background: #f3f4f6;
      border: 1px solid #e5e7eb;
      border-radius: 3px;
      padding: 0 4px;
      font-weight: 600;
      margin-right: 3px;
      display: inline-block;
    }
    .code-pill {
      font-family: monospace;
      font-weight: 800;
      background: #ede9fe;
      color: #4c1d95;
      border: 1px solid #ddd6fe;
      border-radius: 3px;
      padding: 0 4px;
      font-size: 9.5px;
      display: inline-block;
    }
    .mrp {
      text-decoration: line-through;
      color: #6b7280;
      font-size: 9px;
      white-space: nowrap;
    }
    .barcode-box {
      margin-top: 2px;
      padding-top: 3px;
      border-top: 1px dashed #e5e7eb;
      text-align: center;
    }
    .barcode-text {
      font-family: monospace;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.4px;
      color: #000000;
      margin-top: 2px;
      word-break: break-all;
    }

    /* Layout 3: Straight Register Table */
    .reg-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .reg-table th,
    .reg-table td {
      border: 1px solid #9ca3af;
      padding: 4px 7px;
      vertical-align: middle;
    }
    .reg-table thead th {
      background: #e5e7eb;
      font-weight: 800;
      text-align: left;
      color: #000000;
      font-size: 10.5px;
      text-transform: uppercase;
    }
    .reg-table th.center, .reg-table td.center { text-align: center; }
    .reg-table th.right, .reg-table td.right { text-align: right; }
    .tbl-group-row td {
      background: #f3f4f6;
      font-weight: 800;
      padding: 4px 8px;
      border-top: 1.5px solid #374151;
    }
    .tbl-letter {
      display: inline-block;
      background: #111827;
      color: #ffffff;
      font-weight: 900;
      padding: 1px 6px;
      border-radius: 3px;
      margin-right: 6px;
      font-size: 11px;
    }
    .tbl-group-text {
      font-size: 10px;
      color: #374151;
    }
    .tbl-item-row {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .name-cell { font-weight: 700; color: #000000; }
    .price-cell { font-weight: 900; color: #000000; white-space: nowrap; }
    .chk-cell { font-size: 13px; }
    .tbl-barcode { max-width: 130px; margin: 0 auto; }
    .muted { color: #9ca3af; }
  `;

  const handlePrint = () => {
    if (selectedCount === 0) {
      alert('Please select at least one product to print.');
      return;
    }

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Product List Print (A-Z)</title>
  <style>
    @page { size: A4; margin: 10mm; }
    body { margin: 0; padding: 0; background: #fff; }
    ${SHEET_STYLES}
  </style>
</head>
<body>
  ${printableContentHtml}
</body>
</html>`;

    const ok = printHtmlThermal(html);
    if (!ok) {
      window.print();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150 print:hidden">
      <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3 bg-muted/30 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <Printer className="h-5 w-5 text-primary" /> Non-Barcode & Barcode Sheet Print (A–Z)
            </h2>
            <p className="text-xs text-muted-foreground">
              Select items with checkboxes, include barcodes if present, and print cleanly grouped A–Z (all P items together, all S items together).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setActiveView('select')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-colors ${
                  activeView === 'select'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" /> Select Items ({selectedCount})
              </button>
              <button
                type="button"
                onClick={() => setActiveView('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-colors ${
                  activeView === 'preview'
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Eye className="h-3.5 w-3.5" /> Live Print Preview
              </button>
            </div>

            <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8 shrink-0">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Filter & Print Controls */}
        <div className="px-5 py-3 border-b border-border space-y-2.5 bg-background shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Source filter chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterMode('no-barcode')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                  filterMode === 'no-barcode'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted/40 hover:bg-muted border-border text-foreground'
                }`}
              >
                No Barcode ({noBarcodeCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('no-barcode-or-loose')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                  filterMode === 'no-barcode-or-loose'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted/40 hover:bg-muted border-border text-foreground'
                }`}
              >
                No Barcode + Loose / Short-Code ({noBarcodeOrLooseCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                  filterMode === 'all'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted/40 hover:bg-muted border-border text-foreground'
                }`}
              >
                All Products ({products.length})
              </button>
            </div>

            {/* Clean Format Selector */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground font-semibold">Format:</span>
              <button
                type="button"
                onClick={() => setPrintLayout('row-band')}
                className={`px-2.5 py-1 rounded-lg font-bold border transition-colors ${
                  printLayout === 'row-band'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-muted/40 hover:bg-muted border-border'
                }`}
              >
                Row Band (Per Letter)
              </button>
              <button
                type="button"
                onClick={() => setPrintLayout('card-grid')}
                className={`px-2.5 py-1 rounded-lg font-bold border transition-colors ${
                  printLayout === 'card-grid'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-muted/40 hover:bg-muted border-border'
                }`}
              >
                3-Col Cards (A–Z)
              </button>
              <button
                type="button"
                onClick={() => setPrintLayout('table')}
                className={`px-2.5 py-1 rounded-lg font-bold border transition-colors ${
                  printLayout === 'table'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-muted/40 hover:bg-muted border-border'
                }`}
              >
                Register Table
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            {activeView === 'select' ? (
              <div className="relative flex-1 max-w-xs">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder="Search name, code, barcode..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>
            ) : (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Showing exact A4 print layout preview ({selectedCount} selected items)
              </span>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={showBarcode}
                  onChange={(e) => setShowBarcode(e.target.checked)}
                  className="rounded border-border accent-primary"
                />
                Barcode &amp; No. (or Quick Code)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="rounded border-border accent-primary"
                />
                Price (₹)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={showUnit}
                  onChange={(e) => setShowUnit(e.target.checked)}
                  className="rounded border-border accent-primary"
                />
                Unit
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={showShortCode}
                  onChange={(e) => setShowShortCode(e.target.checked)}
                  className="rounded border-border accent-primary"
                />
                Quick Code
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={showPaperCheckboxes}
                  onChange={(e) => setShowPaperCheckboxes(e.target.checked)}
                  className="rounded border-border accent-primary"
                />
                Print [ ] Box
              </label>
            </div>
          </div>

          {activeView === 'select' && (
            <div className="flex items-center justify-between text-xs pt-0.5">
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs px-2.5" onClick={selectAllVisible}>
                  <CheckSquare className="h-3.5 w-3.5 mr-1 text-emerald-600" /> Select All
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs px-2.5" onClick={clearAllVisible}>
                  <Square className="h-3.5 w-3.5 mr-1 text-muted-foreground" /> Uncheck All
                </Button>
              </div>
              <span className="font-bold text-primary">
                Selected: {selectedCount} / {modeProducts.length} items
              </span>
            </div>
          )}
        </div>

        {/* Main Body: Selection View OR Live Print Preview */}
        {activeView === 'select' ? (
          <div className="flex-1 overflow-y-auto px-5 py-3 space-y-3">
            {groupedVisible.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground text-sm">
                No matching products found. Switch filter above to "No Barcode + Loose / Short-Code" or "All Products".
              </div>
            ) : (
              groupedVisible.map(([letter, items]) => {
                const groupCheckedCount = items.filter((p) => selectedIds.has(p.id)).length;
                const allGroupChecked = groupCheckedCount === items.length;
                return (
                  <div key={letter} className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
                    <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={allGroupChecked}
                          onChange={() => toggleGroup(items)}
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-primary text-primary-foreground font-black text-xs">
                          {letter}
                        </span>
                        <span className="text-xs font-bold text-foreground">
                          Letter "{letter}" ({groupCheckedCount}/{items.length} selected)
                        </span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {items.map((p) => {
                        const checked = selectedIds.has(p.id);
                        const hasBarcode = Boolean(p.barcode && String(p.barcode).trim());
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition-colors select-none ${
                              checked
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 text-foreground'
                                : 'bg-background border-border text-muted-foreground hover:bg-muted/40'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleItem(p.id)}
                                className="h-3.5 w-3.5 rounded border-border accent-emerald-600 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className={`truncate ${checked ? 'font-bold text-foreground' : 'font-medium'}`}>
                                  {p.name}
                                </p>
                                <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-muted-foreground mt-0.5">
                                  {showUnit && p.unit && <span>{p.unit}</span>}
                                  {showShortCode && p.shortCode && (
                                    <span className="font-mono font-bold text-purple-700 dark:text-purple-300">
                                      #{p.shortCode}
                                    </span>
                                  )}
                                  {hasBarcode && (
                                    <span className="font-mono text-[10px] bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 px-1 rounded">
                                      BC: {p.barcode}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            {showPrice && (
                              <span className="font-black text-emerald-700 dark:text-emerald-400 shrink-0">
                                ₹{Number(p.sellingPrice || 0)}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-200 dark:bg-slate-900">
            {selectedCount === 0 ? (
              <div className="bg-white text-slate-700 rounded-xl p-12 text-center text-sm max-w-2xl mx-auto shadow-md">
                No items selected. Switch to "Select Items" and check at least one product to preview.
              </div>
            ) : (
              <div className="bg-white rounded-lg shadow-xl max-w-[820px] mx-auto p-6 border border-slate-300">
                <style dangerouslySetInnerHTML={{ __html: SHEET_STYLES }} />
                <div dangerouslySetInnerHTML={{ __html: printableContentHtml }} />
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border bg-muted/30 flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-muted-foreground hidden sm:block">
            Clean A4 grid formatting — barcodes render automatically for any item that has one.
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setActiveView(activeView === 'select' ? 'preview' : 'select')}
            >
              {activeView === 'select' ? (
                <>
                  <Eye className="h-4 w-4 mr-1.5" /> Preview Sheet
                </>
              ) : (
                <>
                  <ListChecks className="h-4 w-4 mr-1.5" /> Back to Selection
                </>
              )}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={selectedCount === 0}
              onClick={handlePrint}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4"
            >
              <Printer className="h-4 w-4 mr-1.5" />
              Print Selected ({selectedCount})
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
