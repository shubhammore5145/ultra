import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Button } from '../ui/button';
import {
  Upload, Download, FileSpreadsheet, X, CheckCircle2, AlertTriangle, Loader2, ShieldAlert, Database, RefreshCw
} from 'lucide-react';
import type { Product } from '../../types';
import { api } from '../../lib/api';

interface BulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingProducts: Product[];
  onImportComplete: () => Promise<void> | void;
}

interface ParsedImportRow {
  _rowNumber: number;
  name: string;
  barcode: string;
  brand: string;
  manufacturer: string;
  category: string;
  subcategory: string;
  description: string;
  mrp: number;
  purchasePrice: number;
  sellingPrice: number;
  wholesalePrice: number | null;
  discount: number;
  gst: number;
  hsnCode: string;
  stock: number;
  minStock: number;
  maxStock: number | null;
  unit: string;
  weight: string;
  size: string;
  packaging: string;
  imageUrl: string;
  expiryDate: string;
  mfgDate: string;
  batchNumber: string;
  supplierName: string;
  sku: string;
  statusField: string;
  status: 'ready' | 'duplicate_db' | 'duplicate_file' | 'invalid';
  reason?: string;
}

const BATCH_SIZE = 250;

function normalizeHeaderKey(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getFieldByAliases(row: Record<string, any>, aliases: string[]): any {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const foundKey = keys.find((k) => normalizeHeaderKey(k) === alias);
    if (foundKey !== undefined && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
      return row[foundKey];
    }
  }
  return '';
}

function normalizeUnit(raw: any): string {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return 'pcs';
  if (['kg', 'kilogram', 'kilograms'].includes(v)) return 'kg';
  if (['g', 'gm', 'gram', 'grams'].includes(v)) return 'gm';
  if (['l', 'ltr', 'liter', 'litre', 'liters', 'litres'].includes(v)) return 'ltr';
  if (['ml', 'milliliter', 'millilitre'].includes(v)) return 'ml';
  if (['pkt', 'pack', 'packet', 'pouch'].includes(v)) return 'pkt';
  if (['box', 'carton'].includes(v)) return 'box';
  if (['pc', 'pcs', 'piece', 'pieces'].includes(v)) return 'pcs';
  return v;
}

export function BulkImportModal({
  isOpen,
  onClose,
  existingProducts,
  onImportComplete
}: BulkImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'ready' | 'duplicates' | 'invalid'>('all');
  const [duplicateMode, setDuplicateMode] = useState<'skip_duplicates' | 'merge_metadata'>('skip_duplicates');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, percent: 0 });
  const [retryCandidates, setRetryCandidates] = useState<ParsedImportRow[]>([]);
  const [resultSummary, setResultSummary] = useState<{
    insertedCount: number;
    updatedCount: number;
    skippedDuplicates: Array<{ row: number; name: string; barcode: string; reason: string }>;
    failedRows: Array<{ row: number; name: string; barcode: string; reason: string }>;
  } | null>(null);
  const [parseError, setParseError] = useState('');

  const existingBarcodeMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of existingProducts) {
      if (p.barcode && String(p.barcode).trim()) {
        map.set(String(p.barcode).trim().toLowerCase(), p);
      }
    }
    return map;
  }, [existingProducts]);

  const counts = useMemo(() => {
    let ready = 0;
    let dupDb = 0;
    let dupFile = 0;
    let invalid = 0;
    for (const r of parsedRows) {
      if (r.status === 'ready') ready++;
      else if (r.status === 'duplicate_db') dupDb++;
      else if (r.status === 'duplicate_file') dupFile++;
      else invalid++;
    }
    return { total: parsedRows.length, ready, dupDb, dupFile, invalid };
  }, [parsedRows]);

  const filteredPreview = useMemo(() => {
    if (previewFilter === 'ready') return parsedRows.filter((r) => r.status === 'ready');
    if (previewFilter === 'duplicates') {
      return parsedRows.filter((r) => r.status === 'duplicate_db' || r.status === 'duplicate_file');
    }
    if (previewFilter === 'invalid') return parsedRows.filter((r) => r.status === 'invalid');
    return parsedRows;
  }, [parsedRows, previewFilter]);

  if (!isOpen) return null;

  const sampleHeaders = [
    'Product Name',
    'Barcode',
    'Brand',
    'Manufacturer',
    'Category',
    'Subcategory',
    'MRP',
    'Purchase Price',
    'Selling Price',
    'Wholesale Price',
    'Discount',
    'GST',
    'HSN Code',
    'Available Stock',
    'Min Stock Alert',
    'Max Stock',
    'Unit',
    'Weight',
    'Size',
    'Packaging',
    'Product Image',
    'Expiry Date',
    'Batch Number',
    'Supplier',
    'SKU',
    'Status'
  ];

  const sampleDataRows = [
    ['Parle-G Glucose Biscuits 250g', '8901719101037', 'Parle', 'Parle Products', 'Grocery & Food', 'Biscuits, Cookies & Chocolates', 25, 21.5, 24, 22.5, 0, 18, '1905', 100, 20, 500, 'gm', '250 g', 'Regular', 'Plastic wrapper', '', '2027-06-30', 'PG-01', 'Parle Distributor', 'PARLE-250', 'active'],
    ['Optimum Nutrition Gold Standard Whey', '', 'Optimum Nutrition', 'Glanbia', 'Gym & Fitness', 'Whey Protein', 6499, 5200, 5899, 5500, 0, 18, '2106', 8, 2, 30, 'kg', '2 lb', 'Double Rich Chocolate', 'Jar', '', '2027-12-31', 'ON-99', 'Health Distributors', 'ON-WHEY-2LB', 'active'],
    ['Tata Salt 1kg', '8901030000000', 'Tata', 'Tata Consumer', 'Grocery & Food', 'Rice, Wheat, Sugar & Salt', 28, 23.5, 27, 25, 0, 0, '2501', 50, 10, 300, 'kg', '1 kg', 'Standard', 'Pouch', '', '', '', '', 'TATA-SALT-1K', 'active']
  ];

  const evaluateRawRows = (rawRows: Record<string, any>[], defaultSource = 'bulk_import') => {
    const seenBarcodesInFile = new Set<string>();
    const evaluated: ParsedImportRow[] = rawRows.map((raw, idx) => {
      const name = String(getFieldByAliases(raw, ['productname', 'name', 'itemname', 'title'])).trim();
      const barcode = String(getFieldByAliases(raw, ['barcode', 'ean', 'gtin', 'upc', 'barcodenumber'])).trim();
      const brand = String(getFieldByAliases(raw, ['brand', 'brandname'])).trim();
      const manufacturer = String(getFieldByAliases(raw, ['manufacturer', 'maker', 'company']) || brand).trim();
      const category = String(getFieldByAliases(raw, ['category', 'group']) || 'Other Retail Products').trim();
      const subcategory = String(getFieldByAliases(raw, ['subcategory', 'subcat'])).trim();
      const description = String(getFieldByAliases(raw, ['description', 'desc', 'details'])).trim();
      const mrp = Number(getFieldByAliases(raw, ['mrp', 'maxretailprice']) || 0) || 0;
      const purchasePrice = Number(getFieldByAliases(raw, ['purchaseprice', 'costprice', 'cp', 'cost']) || 0) || 0;
      const spRaw = getFieldByAliases(raw, ['sellingprice', 'sp', 'saleprice', 'price', 'rate']);
      const sellingPrice = spRaw !== '' ? Number(spRaw) : mrp;
      const wsRaw = getFieldByAliases(raw, ['wholesaleprice', 'wholesale', 'b2bprice']);
      const wholesalePrice = wsRaw !== '' && !isNaN(Number(wsRaw)) ? Number(wsRaw) : null;
      const discount = Number(getFieldByAliases(raw, ['discount', 'disc']) || 0) || 0;
      const gst = Number(getFieldByAliases(raw, ['gst', 'tax', 'taxpercent']) || 0) || 0;
      const hsnCode = String(getFieldByAliases(raw, ['hsncode', 'hsn'])).trim();
      const stock = Number(getFieldByAliases(raw, ['availablestock', 'stock', 'qty', 'quantity', 'openingstock']) || 0) || 0;
      const minStockRaw = getFieldByAliases(raw, ['minstockalert', 'minstock', 'minimumstock', 'reorderlevel']);
      const minStock = minStockRaw !== '' && !isNaN(Number(minStockRaw)) ? Number(minStockRaw) : 5;
      const maxStockRaw = getFieldByAliases(raw, ['maxstock', 'maximumstock']);
      const maxStock = maxStockRaw !== '' && !isNaN(Number(maxStockRaw)) ? Number(maxStockRaw) : null;
      const unit = normalizeUnit(getFieldByAliases(raw, ['unit', 'uom']));
      const weight = String(getFieldByAliases(raw, ['weight', 'packsize', 'netweight'])).trim();
      const size = String(getFieldByAliases(raw, ['size', 'productsize'])).trim();
      const packaging = String(getFieldByAliases(raw, ['packaging', 'packaginginfo', 'packtype'])).trim();
      const imageUrl = String(getFieldByAliases(raw, ['productimage', 'imageurl', 'image', 'photo'])).trim();
      const expiryDate = String(getFieldByAliases(raw, ['expirydate', 'expiry', 'expdate'])).trim();
      const mfgDate = String(getFieldByAliases(raw, ['mfgdate', 'manufacturingdate'])).trim();
      const batchNumber = String(getFieldByAliases(raw, ['batchnumber', 'batch', 'lot'])).trim();
      const supplierName = String(getFieldByAliases(raw, ['supplier', 'suppliername', 'vendor'])).trim();
      const sku = String(getFieldByAliases(raw, ['sku', 'itemcode'])).trim();
      const statusField = String(getFieldByAliases(raw, ['status', 'productstatus']) || 'active').trim();

      let status: ParsedImportRow['status'] = 'ready';
      let reason = '';

      if (!name) {
        status = 'invalid';
        reason = 'Missing Product Name';
      } else if (isNaN(sellingPrice) || sellingPrice < 0) {
        status = 'invalid';
        reason = 'Invalid Selling Price';
      } else if (stock > 100000) {
        status = 'invalid';
        reason = 'Stock > 1,00,000 looks invalid';
      } else if (barcode && !/^[a-zA-Z0-9_-]{3,32}$/.test(barcode)) {
        status = 'invalid';
        reason = 'Invalid Barcode format';
      } else if (barcode) {
        const lowerBc = barcode.toLowerCase();
        if (seenBarcodesInFile.has(lowerBc)) {
          status = 'duplicate_file';
          reason = 'Duplicate barcode inside this upload';
        } else {
          seenBarcodesInFile.add(lowerBc);
          const dbExisting = existingBarcodeMap.get(lowerBc);
          if (dbExisting) {
            status = 'duplicate_db';
            reason = `Already exists: ${dbExisting.name}`;
          }
        }
      }

      return {
        _rowNumber: idx + 2,
        name,
        barcode,
        brand,
        manufacturer,
        category,
        subcategory,
        description,
        mrp,
        purchasePrice,
        sellingPrice: isNaN(sellingPrice) ? 0 : sellingPrice,
        wholesalePrice,
        discount,
        gst,
        hsnCode,
        stock: Math.max(0, stock),
        minStock: Math.max(0, minStock),
        maxStock,
        unit,
        weight,
        size,
        packaging,
        imageUrl,
        expiryDate,
        mfgDate,
        batchNumber,
        supplierName,
        sku,
        statusField,
        status,
        reason
      };
    });

    setRetryCandidates([]);
    setParsedRows(evaluated);
    if (defaultSource) {
      // handled cleanly during submit
    }
  };

  const handleDownloadSampleCsv = () => {
    const csvLines = [
      sampleHeaders.join(','),
      ...sampleDataRows.map((row) =>
        row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
      )
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'martgpt_bulk_import_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadSampleExcel = () => {
    const ws = XLSX.utils.aoa_to_sheet([sampleHeaders, ...sampleDataRows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Products');
    XLSX.writeFile(wb, 'martgpt_bulk_import_template.xlsx');
  };

  const handleDownloadSampleJson = () => {
    const jsonRows = sampleDataRows.map((vals) => {
      const obj: Record<string, any> = {};
      sampleHeaders.forEach((h, i) => {
        obj[h] = vals[i];
      });
      return obj;
    });
    const blob = new Blob([JSON.stringify(jsonRows, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'martgpt_bulk_import_template.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadImportReport = () => {
    if (!resultSummary) return;
    const rows = [
      ['Outcome', 'Row #', 'Product Name', 'Barcode', 'Details / Reason']
    ];
    rows.push(['Summary', '-', `${resultSummary.insertedCount} Inserted / ${resultSummary.updatedCount} Updated`, '-', 'Completed batch import']);
    for (const d of resultSummary.skippedDuplicates) {
      rows.push(['Skipped Duplicate', String(d.row), d.name, d.barcode, d.reason]);
    }
    for (const f of resultSummary.failedRows) {
      rows.push(['Failed', String(f.row), f.name, f.barcode, f.reason]);
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import_report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLoadServerSqlite = async () => {
    setParseError('');
    setResultSummary(null);
    setFileName('server/backend/data/kirana.db');
    try {
      const res = await api.products.importFromSqlite({ useServerSqlite: true });
      if (!Array.isArray(res?.items) || res.items.length === 0) {
        setParseError('No products found in local server SQLite database.');
        return;
      }
      evaluateRawRows(res.items, 'sqlite_import');
    } catch (err: any) {
      setParseError(err?.message || 'Could not read local server SQLite database.');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError('');
    setResultSummary(null);
    setFileName(file.name);
    const lowerName = file.name.toLowerCase();

    try {
      if (lowerName.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.products) ? parsed.products : []);
        if (!Array.isArray(list) || list.length === 0) {
          setParseError('JSON file must contain an array of products or { products: [...] }.');
          return;
        }
        evaluateRawRows(list, 'json_import');
        return;
      }

      if (lowerName.endsWith('.db') || lowerName.endsWith('.sqlite') || lowerName.endsWith('.sqlite3')) {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const b64 = btoa(binary);
        const res = await api.products.importFromSqlite({ base64Db: b64 });
        if (!Array.isArray(res?.items) || res.items.length === 0) {
          setParseError('Uploaded SQLite database has 0 active products.');
          return;
        }
        evaluateRawRows(res.items, 'sqlite_import');
        return;
      }

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setParseError('No sheets found inside file.');
        return;
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(workbook.Sheets[firstSheet], {
        defval: ''
      });

      if (!rawRows || rawRows.length === 0) {
        setParseError('File has no data rows.');
        return;
      }

      evaluateRawRows(rawRows, lowerName.endsWith('.csv') ? 'csv_import' : 'excel_import');
    } catch (err: any) {
      console.error('Import parse error:', err);
      setParseError(err?.message || 'Could not read file. Use CSV, Excel (.xlsx/.xls), JSON, or SQLite (.db).');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const runBatchUpload = async (candidates: ParsedImportRow[], initialSkipped: any[], initialFailed: any[]) => {
    setImporting(true);
    setProgress({ current: 0, total: candidates.length, percent: 0 });

    let totalInserted = 0;
    let totalUpdated = 0;
    const allSkipped = [...initialSkipped];
    const allFailed = [...initialFailed];
    const transientFailedRows: ParsedImportRow[] = [];

    try {
      for (let start = 0; start < candidates.length; start += BATCH_SIZE) {
        const chunk = candidates.slice(start, start + BATCH_SIZE);
        const batchPayload = chunk.map((r) => ({
          ...r,
          status: r.statusField || 'active',
          source: fileName.endsWith('.json') ? 'json_import' : fileName.endsWith('.db') ? 'sqlite_import' : 'bulk_import'
        }));

        try {
          const res = await api.products.bulkImport(batchPayload, duplicateMode);
          totalInserted += Number(res?.insertedCount || 0);
          totalUpdated += Number(res?.updatedCount || 0);
          if (Array.isArray(res?.skippedDuplicates)) allSkipped.push(...res.skippedDuplicates);
          if (Array.isArray(res?.failedRows)) allFailed.push(...res.failedRows);
        } catch (batchErr: any) {
          for (const r of chunk) {
            transientFailedRows.push(r);
            allFailed.push({
              row: r._rowNumber,
              name: r.name,
              barcode: r.barcode,
              reason: batchErr?.message || 'Batch network error (retryable)'
            });
          }
        }

        const done = Math.min(candidates.length, start + chunk.length);
        setProgress({
          current: done,
          total: candidates.length,
          percent: Math.round((done / candidates.length) * 100)
        });
      }

      setRetryCandidates(transientFailedRows);
      setResultSummary({
        insertedCount: totalInserted,
        updatedCount: totalUpdated,
        skippedDuplicates: allSkipped,
        failedRows: allFailed
      });
      await onImportComplete();
    } finally {
      setImporting(false);
    }
  };

  const handleRunImport = async () => {
    const candidates = parsedRows.filter((r) => {
      if (r.status === 'ready') return true;
      if (duplicateMode === 'merge_metadata' && r.status === 'duplicate_db') return true;
      return false;
    });

    const localSkipped = parsedRows
      .filter((r) => (r.status === 'duplicate_file') || (duplicateMode === 'skip_duplicates' && r.status === 'duplicate_db'))
      .map((r) => ({ row: r._rowNumber, name: r.name, barcode: r.barcode, reason: r.reason || 'Duplicate barcode' }));

    const localFailed = parsedRows
      .filter((r) => r.status === 'invalid')
      .map((r) => ({ row: r._rowNumber, name: r.name, barcode: r.barcode, reason: r.reason || 'Invalid row' }));

    if (candidates.length === 0) {
      setResultSummary({
        insertedCount: 0,
        updatedCount: 0,
        skippedDuplicates: localSkipped,
        failedRows: localFailed
      });
      return;
    }

    await runBatchUpload(candidates, localSkipped, localFailed);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 bg-muted/30 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" /> Bulk Product Import (CSV / Excel / JSON / SQLite DB)
            </h2>
            <p className="text-xs text-muted-foreground">
              Upload thousands of products in batches with validation, duplicate protection, retry, and exportable reports.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Upload & Templates Bar */}
        <div className="p-4 border-b border-border bg-background space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,.json,.db,.sqlite,.sqlite3"
                onChange={handleFileSelected}
                className="hidden"
              />
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                className="font-bold text-xs h-9"
              >
                <Upload className="h-4 w-4 mr-1.5" />
                {fileName ? `Choose File (${fileName})` : 'Upload CSV / Excel / JSON / .DB'}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleLoadServerSqlite} disabled={importing} className="text-xs h-9">
                <Database className="h-3.5 w-3.5 mr-1.5" /> Load Local SQLite (kirana.db)
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleDownloadSampleCsv} className="text-xs h-9">
                <Download className="h-3.5 w-3.5 mr-1.5" /> Sample CSV
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleDownloadSampleExcel} className="text-xs h-9">
                <Download className="h-3.5 w-3.5 mr-1.5" /> Sample Excel
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleDownloadSampleJson} className="text-xs h-9">
                <Download className="h-3.5 w-3.5 mr-1.5" /> Sample JSON
              </Button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-muted-foreground">On Duplicate Barcode:</span>
              <select
                value={duplicateMode}
                onChange={(e) => setDuplicateMode(e.target.value as any)}
                disabled={importing}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-semibold"
              >
                <option value="skip_duplicates">Skip Duplicates (Safe)</option>
                <option value="merge_metadata">Fill Missing Info Only (Keep Price &amp; Stock)</option>
              </select>
            </div>
          </div>

          {parseError && (
            <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {importing && (
            <div className="p-3 rounded-xl border border-primary/30 bg-primary/5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5 text-primary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Importing batches ({progress.current} / {progress.total} rows)...
                </span>
                <span>{progress.percent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {resultSummary && (
            <div className="p-3.5 rounded-xl border border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 font-bold text-emerald-800 dark:text-emerald-200">
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="h-4 w-4" /> Imported: {resultSummary.insertedCount}
                </span>
                {resultSummary.updatedCount > 0 && (
                  <span>Metadata Updated: {resultSummary.updatedCount}</span>
                )}
                <span className="text-amber-700 dark:text-amber-300">
                  Duplicates Skipped: {resultSummary.skippedDuplicates.length}
                </span>
                <span className="text-rose-700 dark:text-rose-300">
                  Failed: {resultSummary.failedRows.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {retryCandidates.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => runBatchUpload(retryCandidates, [], [])}
                    disabled={importing}
                    className="h-7 text-xs font-bold border-rose-400 text-rose-700"
                  >
                    <RefreshCw className="h-3 w-3 mr-1" /> Retry Failed ({retryCandidates.length})
                  </Button>
                )}
                <Button type="button" size="sm" variant="outline" onClick={handleDownloadImportReport} className="h-7 text-xs font-bold">
                  <Download className="h-3 w-3 mr-1" /> Download Report
                </Button>
              </div>
            </div>
          )}

          {parsedRows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('all')}
                  className={`px-2.5 py-1 rounded-lg border font-bold ${previewFilter === 'all' ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted/40 border-border'}`}
                >
                  All ({counts.total})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('ready')}
                  className={`px-2.5 py-1 rounded-lg border font-bold ${previewFilter === 'ready' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}
                >
                  Ready ({counts.ready})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('duplicates')}
                  className={`px-2.5 py-1 rounded-lg border font-bold ${previewFilter === 'duplicates' ? 'bg-amber-600 text-white border-amber-600' : 'bg-amber-50 text-amber-800 border-amber-200'}`}
                >
                  Duplicate Barcodes ({counts.dupDb + counts.dupFile})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFilter('invalid')}
                  className={`px-2.5 py-1 rounded-lg border font-bold ${previewFilter === 'invalid' ? 'bg-rose-600 text-white border-rose-600' : 'bg-rose-50 text-rose-700 border-rose-200'}`}
                >
                  Invalid ({counts.invalid})
                </button>
              </div>
              <span className="text-muted-foreground">
                Showing {Math.min(150, filteredPreview.length)} of {filteredPreview.length} rows in preview
              </span>
            </div>
          )}
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-auto">
          {parsedRows.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground space-y-2 px-6">
              <FileSpreadsheet className="h-12 w-12 mx-auto opacity-20" />
              <p className="font-semibold text-foreground text-sm">Upload CSV, Excel (.xlsx/.xls), JSON, or SQLite (.db) to preview</p>
              <p className="text-xs max-w-lg mx-auto">
                Duplicate barcodes against your store or inside the file are automatically detected before import. Shop purchase price, selling price, and stock are always protected.
              </p>
            </div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/70 sticky top-0 border-b text-[11px] uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Product Name</th>
                  <th className="px-3 py-2">Barcode</th>
                  <th className="px-3 py-2">Brand / Category</th>
                  <th className="px-3 py-2 text-right">CP / SP / MRP</th>
                  <th className="px-3 py-2 text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPreview.slice(0, 150).map((row) => (
                  <tr key={`${row._rowNumber}_${row.barcode}_${row.name}`} className="hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-muted-foreground">{row._rowNumber}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {row.status === 'ready' && (
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-bold">
                          Ready
                        </span>
                      )}
                      {(row.status === 'duplicate_db' || row.status === 'duplicate_file') && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-bold" title={row.reason}>
                          Duplicate
                        </span>
                      )}
                      {row.status === 'invalid' && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 font-bold" title={row.reason}>
                          {row.reason}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-semibold text-foreground">
                      <p>{row.name || '—'}</p>
                      {(row.weight || row.packaging) && (
                        <p className="text-[10px] text-muted-foreground">{[row.weight, row.packaging].filter(Boolean).join(' • ')}</p>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono">{row.barcode || '—'}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {[row.brand, row.category, row.subcategory].filter(Boolean).join(' • ')}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      ₹{row.purchasePrice} / <strong>₹{row.sellingPrice}</strong> / ₹{row.mrp}
                    </td>
                    <td className="px-3 py-2 text-right font-bold">
                      {row.stock} {row.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-border bg-muted/30 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-muted-foreground flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span className="hidden sm:inline">Existing shop prices &amp; stock are never overwritten on duplicate barcodes.</span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={importing}>
              Close
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={importing || parsedRows.length === 0 || (counts.ready === 0 && duplicateMode === 'skip_duplicates')}
              onClick={handleRunImport}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4"
            >
              {importing ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Upload className="h-4 w-4 mr-1.5" />}
              Import {duplicateMode === 'merge_metadata' ? counts.ready + counts.dupDb : counts.ready} Products
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
