import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calculator,
  Banknote,
  Coins,
  Plus,
  Minus,
  RotateCcw,
  Share2,
  Copy,
  Check,
  Bookmark,
  Trash2,
  Delete,
  CheckCircle2,
  History,
  ArrowRight,
  Sparkles,
  ExternalLink,
  Printer
} from 'lucide-react';
import { Button } from './ui/button';
import { getShopJson, setShopJson } from '../lib/shopStorage';
import { shareContentMobile } from '../lib/pwaInstall';
import { printHtmlThermal, getConfiguredPaperSize } from '../lib/printThermalHtml';
import { useAuth } from '../contexts/AuthContext';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface CashCalculatorWorkspaceProps {
  variant?: 'page' | 'modal';
  initialTab?: 'cash' | 'normal';
  expectedCashDefault?: number;
  liveGallaCash?: number | null;
  onApplyTotal?: (totalAmount: number, breakdownNote?: string) => void;
  applyButtonLabel?: string;
  onOpenFullPage?: () => void;
  onCloseModal?: () => void;
}

interface DenomRow {
  key: string;
  label: string;
  value: number;
  kind: 'note' | 'coin';
  badgeClass: string;
  accentBar: string;
}

const NOTE_DENOMINATIONS: DenomRow[] = [
  {
    key: 'n500',
    label: '₹500',
    value: 500,
    kind: 'note',
    badgeClass: 'bg-gradient-to-br from-stone-600 to-stone-700 text-white border border-stone-400/30',
    accentBar: 'bg-stone-500'
  },
  {
    key: 'n200',
    label: '₹200',
    value: 200,
    kind: 'note',
    badgeClass: 'bg-gradient-to-br from-orange-500 to-amber-600 text-white border border-orange-300/40',
    accentBar: 'bg-orange-500'
  },
  {
    key: 'n100',
    label: '₹100',
    value: 100,
    kind: 'note',
    badgeClass: 'bg-gradient-to-br from-violet-600 to-purple-700 text-white border border-violet-300/40',
    accentBar: 'bg-violet-500'
  },
  {
    key: 'n50',
    label: '₹50',
    value: 50,
    kind: 'note',
    badgeClass: 'bg-gradient-to-br from-cyan-500 to-sky-600 text-white border border-cyan-300/40',
    accentBar: 'bg-cyan-500'
  },
  {
    key: 'n20',
    label: '₹20',
    value: 20,
    kind: 'note',
    badgeClass: 'bg-gradient-to-br from-lime-600 to-emerald-600 text-white border border-lime-300/40',
    accentBar: 'bg-lime-600'
  },
  {
    key: 'n10',
    label: '₹10',
    value: 10,
    kind: 'note',
    badgeClass: 'bg-gradient-to-br from-amber-700 to-yellow-800 text-white border border-amber-400/40',
    accentBar: 'bg-amber-700'
  },
];

const OPTIONAL_2000: DenomRow = {
  key: 'n2000',
  label: '₹2000',
  value: 2000,
  kind: 'note',
  badgeClass: 'bg-gradient-to-br from-fuchsia-600 to-pink-700 text-white border border-fuchsia-300/40',
  accentBar: 'bg-fuchsia-600'
};

const COIN_DENOMINATIONS: DenomRow[] = [
  {
    key: 'c20',
    label: '₹20',
    value: 20,
    kind: 'coin',
    badgeClass: 'bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 text-slate-950 border-2 border-amber-200 ring-1 ring-amber-600/40',
    accentBar: 'bg-amber-500'
  },
  {
    key: 'c10',
    label: '₹10',
    value: 10,
    kind: 'coin',
    badgeClass: 'bg-gradient-to-br from-amber-200 via-slate-200 to-amber-400 text-slate-950 border-2 border-amber-400 ring-1 ring-slate-400/50',
    accentBar: 'bg-yellow-500'
  },
  {
    key: 'c5',
    label: '₹5',
    value: 5,
    kind: 'coin',
    badgeClass: 'bg-gradient-to-br from-yellow-400 to-amber-500 text-slate-950 border-2 border-yellow-200 ring-1 ring-amber-700/30',
    accentBar: 'bg-amber-400'
  },
  {
    key: 'c2',
    label: '₹2',
    value: 2,
    kind: 'coin',
    badgeClass: 'bg-gradient-to-br from-slate-200 to-slate-400 text-slate-950 border-2 border-white/80 ring-1 ring-slate-500/40',
    accentBar: 'bg-slate-400'
  },
  {
    key: 'c1',
    label: '₹1',
    value: 1,
    kind: 'coin',
    badgeClass: 'bg-gradient-to-br from-slate-100 to-slate-300 text-slate-900 border-2 border-white ring-1 ring-slate-400/40',
    accentBar: 'bg-slate-400'
  },
];

interface SavedCashSnapshot {
  id: string;
  label: string;
  createdAt: string;
  total: number;
  counts: Record<string, number>;
  looseExtra: number;
  deduction: number;
}

interface CalcTapeItem {
  id: string;
  expression: string;
  result: string;
}

/**
 * Safe Casio-style arithmetic evaluator (no eval/Function).
 * Supports +, -, *, /, decimals, unary +/- and smart percentage (a + b% => a + a*b/100).
 */
export function evaluateCalcExpression(rawExpr: string): number | null {
  const normalized = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!normalized) return null;

  const tokens: string[] = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    const isUnarySign =
      (ch === '-' || ch === '+') &&
      (tokens.length === 0 || ['+', '-', '*', '/'].includes(tokens[tokens.length - 1]));

    if (isUnarySign || (ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = isUnarySign ? ch : '';
      if (isUnarySign) i++;
      let hasDot = false;
      while (i < normalized.length && ((normalized[i] >= '0' && normalized[i] <= '9') || normalized[i] === '.')) {
        if (normalized[i] === '.') {
          if (hasDot) break;
          hasDot = true;
        }
        numStr += normalized[i];
        i++;
      }
      if (i < normalized.length && normalized[i] === '%') {
        numStr += '%';
        i++;
      }
      if (numStr === '+' || numStr === '-' || numStr === '.' || numStr === '%.') {
        return null;
      }
      tokens.push(numStr);
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push(ch);
      i++;
      continue;
    }

    return null;
  }

  if (tokens.length > 0 && ['+', '-', '*', '/'].includes(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  if (tokens.length === 0) return null;

  const parseTokenNumber = (tok: string): { val: number; isPct: boolean } | null => {
    const isPct = tok.endsWith('%');
    const clean = isPct ? tok.slice(0, -1) : tok;
    const n = Number(clean);
    if (!Number.isFinite(n)) return null;
    return { val: n, isPct };
  };

  const firstParsed = parseTokenNumber(tokens[0]);
  if (!firstParsed) return null;
  const values: number[] = [firstParsed.isPct ? firstParsed.val / 100 : firstParsed.val];
  const ops: string[] = [];

  for (let idx = 1; idx < tokens.length; idx += 2) {
    const op = tokens[idx];
    const nextTok = tokens[idx + 1];
    if (!op || !nextTok) break;
    const parsed = parseTokenNumber(nextTok);
    if (!parsed) return null;

    if (op === '*' || op === '/') {
      const prevVal = values.pop()!;
      const rhs = parsed.isPct ? parsed.val / 100 : parsed.val;
      if (op === '/' && rhs === 0) return null;
      values.push(op === '*' ? prevVal * rhs : prevVal / rhs);
    } else {
      let rhs = parsed.val;
      if (parsed.isPct) {
        const runningBase = values.reduce((acc, v, vi) => {
          if (vi === 0) return v;
          const prevOp = ops[vi - 1];
          return prevOp === '+' ? acc + v : acc - v;
        }, 0);
        rhs = (runningBase * parsed.val) / 100;
      }
      values.push(rhs);
      ops.push(op);
    }
  }

  let total = values[0];
  for (let j = 0; j < ops.length; j++) {
    total = ops[j] === '+' ? total + values[j + 1] : total - values[j + 1];
  }

  if (!Number.isFinite(total)) return null;
  return Math.round(total * 1000000) / 1000000;
}

export function CashCalculatorWorkspace({
  variant = 'page',
  initialTab = 'cash',
  expectedCashDefault,
  liveGallaCash,
  onApplyTotal,
  applyButtonLabel,
  onOpenFullPage,
  onCloseModal
}: CashCalculatorWorkspaceProps) {
  const { shopData } = useAuth();
  const isPage = variant === 'page';

  // Mobile/Modal tab switcher ('cash' | 'normal' | 'history')
  const [mobileTab, setMobileTab] = useState<'cash' | 'normal' | 'history'>(initialTab);

  // Cash Counter State (persisted per shop)
  const [counts, setCounts] = useState<Record<string, number>>(() =>
    getShopJson<Record<string, number>>('cash_calc_counts', {}, shopData?.shopId) || {}
  );
  const [show2000, setShow2000] = useState(false);
  const [looseExtra, setLooseExtra] = useState<string>(() =>
    String(getShopJson<string | number>('cash_calc_loose', '', shopData?.shopId) || '')
  );
  const [deduction, setDeduction] = useState<string>('');
  const [expectedCash, setExpectedCash] = useState<string>(() =>
    expectedCashDefault && expectedCashDefault > 0 ? String(Math.round(expectedCashDefault)) : ''
  );
  const [snapshotNote, setSnapshotNote] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [showModalHistory, setShowModalHistory] = useState(false);
  const [savedHistory, setSavedHistory] = useState<SavedCashSnapshot[]>(() =>
    getShopJson<SavedCashSnapshot[]>('cash_calc_history', [], shopData?.shopId) || []
  );

  // Normal Calculator State
  const [calcExpr, setCalcExpr] = useState<string>('');
  const [calcTape, setCalcTape] = useState<CalcTapeItem[]>(() =>
    getShopJson<CalcTapeItem[]>('normal_calc_tape', [], shopData?.shopId) || []
  );

  useEffect(() => {
    setMobileTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (expectedCashDefault !== undefined && expectedCashDefault > 0) {
      setExpectedCash(String(Math.round(expectedCashDefault * 100) / 100));
    }
  }, [expectedCashDefault]);

  useEffect(() => {
    setShopJson('cash_calc_counts', counts, shopData?.shopId);
  }, [counts, shopData?.shopId]);

  useEffect(() => {
    setShopJson('cash_calc_loose', looseExtra, shopData?.shopId);
  }, [looseExtra, shopData?.shopId]);

  const activeNotes = useMemo(
    () => (show2000 ? [OPTIONAL_2000, ...NOTE_DENOMINATIONS] : NOTE_DENOMINATIONS),
    [show2000]
  );

  const summary = useMemo(() => {
    let notesTotal = 0;
    let notesCount = 0;
    for (const row of activeNotes) {
      const qty = Math.max(0, Number(counts[row.key] || 0));
      notesTotal += qty * row.value;
      notesCount += qty;
    }

    let coinsTotal = 0;
    let coinsCount = 0;
    for (const row of COIN_DENOMINATIONS) {
      const qty = Math.max(0, Number(counts[row.key] || 0));
      coinsTotal += qty * row.value;
      coinsCount += qty;
    }

    const extraNum = Math.max(0, parseFloat(looseExtra) || 0);
    const deductNum = Math.max(0, parseFloat(deduction) || 0);
    const grossTotal = notesTotal + coinsTotal + extraNum;
    const netTotal = Math.max(0, grossTotal - deductNum);

    return { notesTotal, notesCount, coinsTotal, coinsCount, extraNum, deductNum, grossTotal, netTotal };
  }, [activeNotes, counts, looseExtra, deduction]);

  const setDenomQty = (key: string, nextVal: number) => {
    const clean = Math.max(0, Math.min(99999, Math.floor(nextVal || 0)));
    setCounts((prev) => ({ ...prev, [key]: clean }));
  };

  const showTempBanner = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3500);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const handleClearCash = () => {
    setCounts({});
    setLooseExtra('');
    setDeduction('');
    setSnapshotNote('');
    showTempBanner('Cash counts cleared');
  };

  const buildCashSlipText = () => {
    const lines: string[] = [];
    const shopTitle = shopData?.shopName || shopData?.name || 'MartGPT Store';
    lines.push(`*${shopTitle} — Cash Drawer Count*`);
    lines.push(
      `Date: ${new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      })}`
    );
    lines.push('------------------------');

    for (const row of activeNotes) {
      const q = Number(counts[row.key] || 0);
      if (q > 0) lines.push(`${row.label} × ${q} = ₹${(q * row.value).toLocaleString('en-IN')}`);
    }
    for (const row of COIN_DENOMINATIONS) {
      const q = Number(counts[row.key] || 0);
      if (q > 0) lines.push(`${row.label} Coin × ${q} = ₹${(q * row.value).toLocaleString('en-IN')}`);
    }
    if (summary.extraNum > 0) {
      lines.push(`Loose Extra = ₹${summary.extraNum.toLocaleString('en-IN')}`);
    }
    if (summary.deductNum > 0) {
      lines.push(`Gross Cash = ₹${summary.grossTotal.toLocaleString('en-IN')}`);
      lines.push(`Less Drop/Expense = -₹${summary.deductNum.toLocaleString('en-IN')}`);
    }
    lines.push('------------------------');
    lines.push(`*NET CASH TOTAL: ₹${summary.netTotal.toLocaleString('en-IN')}*`);

    const expNum = parseFloat(expectedCash);
    if (Number.isFinite(expNum) && expNum > 0) {
      const diff = summary.netTotal - expNum;
      lines.push(`Expected Galla: ₹${expNum.toLocaleString('en-IN')}`);
      lines.push(`Variance: ${diff >= 0 ? '+' : '-'}₹${Math.abs(diff).toLocaleString('en-IN')}`);
    }
    return lines.join('\n');
  };

  const handleCopyCashSlip = async () => {
    try {
      await navigator.clipboard.writeText(buildCashSlipText());
      showTempBanner('Cash slip copied!');
    } catch {
      showTempBanner('Copy unavailable on this browser');
    }
  };

  const handleShareCashSlip = async () => {
    const res = await shareContentMobile({
      title: 'Daily Cash Drawer Count',
      text: buildCashSlipText()
    });
    if (res === 'copied') showTempBanner('Cash slip copied to share!');
  };

  const handlePrintCashStatement = (snap?: SavedCashSnapshot) => {
    const sourceCounts = snap ? snap.counts || {} : counts;
    const sourceExtra = snap ? Math.max(0, Number(snap.looseExtra || 0)) : summary.extraNum;
    const sourceDeduct = snap ? Math.max(0, Number(snap.deduction || 0)) : summary.deductNum;
    const statementNotes = [OPTIONAL_2000, ...NOTE_DENOMINATIONS];

    let notesTotalVal = 0;
    let notesQtyVal = 0;
    const noteRowsHtml: string[] = [];
    for (const row of statementNotes) {
      const q = Math.max(0, Number(sourceCounts[row.key] || 0));
      if (q > 0) {
        const sub = q * row.value;
        notesTotalVal += sub;
        notesQtyVal += q;
        noteRowsHtml.push(`
          <tr>
            <td style="padding:3px 0;font-weight:700;">${escapeHtml(row.label)} Note</td>
            <td style="padding:3px 4px;text-align:center;">× ${q}</td>
            <td style="padding:3px 0;text-align:right;font-weight:800;">₹${sub.toLocaleString('en-IN')}</td>
          </tr>
        `);
      }
    }

    let coinsTotalVal = 0;
    let coinsQtyVal = 0;
    const coinRowsHtml: string[] = [];
    for (const row of COIN_DENOMINATIONS) {
      const q = Math.max(0, Number(sourceCounts[row.key] || 0));
      if (q > 0) {
        const sub = q * row.value;
        coinsTotalVal += sub;
        coinsQtyVal += q;
        coinRowsHtml.push(`
          <tr>
            <td style="padding:3px 0;font-weight:700;">${escapeHtml(row.label)} Coin</td>
            <td style="padding:3px 4px;text-align:center;">× ${q}</td>
            <td style="padding:3px 0;text-align:right;font-weight:800;">₹${sub.toLocaleString('en-IN')}</td>
          </tr>
        `);
      }
    }

    if (sourceExtra > 0) {
      coinRowsHtml.push(`
        <tr>
          <td style="padding:3px 0;font-weight:700;">Loose Extra</td>
          <td style="padding:3px 4px;text-align:center;">—</td>
          <td style="padding:3px 0;text-align:right;font-weight:800;">₹${sourceExtra.toLocaleString('en-IN')}</td>
        </tr>
      `);
    }

    const grossVal = notesTotalVal + coinsTotalVal + sourceExtra;
    const netVal = Math.max(0, grossVal - sourceDeduct);
    if (grossVal <= 0) {
      showTempBanner('Enter at least one note or coin before printing statement');
      return;
    }

    const paperSpec = getConfiguredPaperSize(shopData);
    const shopTitle = escapeHtml(String(shopData?.shopName || shopData?.name || 'MARTGPT STORE').toUpperCase());
    const shopPhone = escapeHtml(shopData?.phone || '');
    const shopAddress = escapeHtml(shopData?.address || '');
    const stmtLabel = escapeHtml(snap?.label || snapshotNote.trim() || 'Counter Cash Count');
    const stmtDate = new Date(snap?.createdAt || Date.now()).toLocaleDateString('en-IN');
    const stmtTime = new Date(snap?.createdAt || Date.now()).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });

    const expVal = !snap ? parseFloat(expectedCash) : NaN;
    const showGallaDiff = Number.isFinite(expVal) && expVal >= 0 && expectedCash.trim() !== '';
    const diffVal = showGallaDiff ? netVal - expVal : 0;

    const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Cash Count Statement</title>
    <style>
      @page { margin: 0mm; size: ${paperSpec} auto; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        width: 100%;
        max-width: ${paperSpec};
        margin: 0 auto;
        padding: 2mm 2.5mm;
        color: #000;
        background: #fff;
        font-size: 11.5px;
        line-height: 1.35;
        font-variant-numeric: tabular-nums;
      }
      .center { text-align: center; }
      .dashed { border-bottom: 1.5px dashed #000; margin: 5px 0; }
      table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
      tr { border-bottom: 1px dotted #999; }
      .row { display: flex; justify-content: space-between; gap: 6px; padding: 2px 0; }
    </style>
  </head>
  <body>
    <div class="center">
      <h2 style="margin:0 0 2px;font-size:16px;font-weight:900;">${shopTitle}</h2>
      ${shopAddress ? `<p style="margin:1px 0;font-size:10px;">${shopAddress}</p>` : ''}
      ${shopPhone ? `<p style="margin:1px 0;font-weight:700;font-size:10.5px;">Ph: ${shopPhone}</p>` : ''}
      <div style="border-top:1.5px dashed #000;border-bottom:1.5px dashed #000;padding:3px 0;margin:5px 0;font-weight:900;font-size:11.5px;">
        *** CASH COUNT STATEMENT ***
      </div>
    </div>

    <div style="font-size:10.5px;margin-bottom:4px;">
      <div class="row"><span><strong>Label:</strong> ${stmtLabel}</span><span><strong>Date:</strong> ${stmtDate}</span></div>
      <div class="row"><span><strong>Time:</strong> ${stmtTime}</span><span><strong>Items:</strong> ${notesQtyVal}N / ${coinsQtyVal}C</span></div>
    </div>
    <div class="dashed"></div>

    ${noteRowsHtml.length > 0 ? `
      <div style="font-size:10px;font-weight:900;text-transform:uppercase;margin:3px 0 2px;">Currency Notes</div>
      <table><tbody>${noteRowsHtml.join('')}</tbody></table>
      <div class="row" style="font-weight:800;font-size:11px;padding-top:3px;">
        <span>Notes Subtotal (${notesQtyVal} pcs)</span>
        <span>₹${notesTotalVal.toLocaleString('en-IN')}</span>
      </div>
      <div class="dashed"></div>
    ` : ''}

    ${coinRowsHtml.length > 0 ? `
      <div style="font-size:10px;font-weight:900;text-transform:uppercase;margin:3px 0 2px;">Coins &amp; Loose</div>
      <table><tbody>${coinRowsHtml.join('')}</tbody></table>
      <div class="row" style="font-weight:800;font-size:11px;padding-top:3px;">
        <span>Coins &amp; Extra Subtotal</span>
        <span>₹${(coinsTotalVal + sourceExtra).toLocaleString('en-IN')}</span>
      </div>
      <div class="dashed"></div>
    ` : ''}

    ${sourceDeduct > 0 ? `
      <div class="row"><span>Gross Cash</span><span>₹${grossVal.toLocaleString('en-IN')}</span></div>
      <div class="row"><span>Less Expense / Drop</span><span>-₹${sourceDeduct.toLocaleString('en-IN')}</span></div>
    ` : ''}

    <div class="row" style="font-size:14px;font-weight:900;border-top:1.5px solid #000;border-bottom:1.5px solid #000;padding:4px 0;margin:4px 0;">
      <span>NET CASH TOTAL</span>
      <span>₹${netVal.toLocaleString('en-IN')}</span>
    </div>

    ${showGallaDiff ? `
      <div style="font-size:11px;margin-top:3px;">
        <div class="row"><span>Expected Galla:</span><span>₹${expVal.toLocaleString('en-IN')}</span></div>
        <div class="row" style="font-weight:900;">
          <span>Variance:</span>
          <span>${Math.abs(diffVal) < 0.01 ? 'Exact Match (₹0)' : `${diffVal > 0 ? '+' : '-'}₹${Math.abs(diffVal).toLocaleString('en-IN')}`}</span>
        </div>
      </div>
    ` : ''}

    <div style="display:flex;justify-content:space-between;margin-top:18px;font-size:10px;">
      <div style="border-top:1px solid #000;width:42%;text-align:center;padding-top:2px;">Counted By</div>
      <div style="border-top:1px solid #000;width:42%;text-align:center;padding-top:2px;">Owner Sign</div>
    </div>
    <div class="center" style="margin-top:10px;font-size:9px;color:#555;">
      MartGPT POS • Cash Statement
    </div>
  </body>
</html>`;

    printHtmlThermal(html);
  };

  const handleSaveSnapshot = () => {
    if (summary.netTotal <= 0) {
      showTempBanner('Enter at least one note or coin first');
      return;
    }
    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    const snap: SavedCashSnapshot = {
      id: 'snap_' + Date.now().toString(36),
      label: snapshotNote.trim() || `Counter @ ${timeStr}`,
      createdAt: new Date().toISOString(),
      total: summary.netTotal,
      counts: { ...counts },
      looseExtra: summary.extraNum,
      deduction: summary.deductNum
    };
    const next = [snap, ...savedHistory].slice(0, 12);
    setSavedHistory(next);
    setShopJson('cash_calc_history', next, shopData?.shopId);
    setSnapshotNote('');
    showTempBanner('Cash count saved to history!');
  };

  // Normal Calculator Logic
  const liveCalcValue = useMemo(() => evaluateCalcExpression(calcExpr), [calcExpr]);

  const appendCalcToken = useCallback((tok: string) => {
    setCalcExpr((prev) => {
      const operators = ['+', '−', '×', '÷'];
      if (operators.includes(tok)) {
        if (!prev) return tok === '−' ? '−' : '';
        const last = prev.slice(-1);
        if (operators.includes(last)) {
          return prev.slice(0, -1) + tok;
        }
        return prev + tok;
      }
      if (tok === '.') {
        const lastOpIdx = Math.max(
          prev.lastIndexOf('+'),
          prev.lastIndexOf('−'),
          prev.lastIndexOf('×'),
          prev.lastIndexOf('÷')
        );
        const currentSegment = prev.slice(lastOpIdx + 1);
        if (currentSegment.includes('.') || currentSegment.includes('%')) return prev;
        return currentSegment === '' ? prev + '0.' : prev + '.';
      }
      if (tok === '%') {
        if (!prev) return prev;
        const last = prev.slice(-1);
        if (operators.includes(last) || last === '%') return prev;
        return prev + '%';
      }
      if (tok === '00' && (!prev || operators.includes(prev.slice(-1)))) {
        return prev + '0';
      }
      return prev + tok;
    });
  }, []);

  const commitCalcEquals = useCallback(() => {
    if (liveCalcValue === null || !calcExpr.trim()) return;
    const formatted = String(liveCalcValue);
    const hasOperator = /[+−×÷%]/.test(calcExpr);
    if (hasOperator) {
      const item: CalcTapeItem = {
        id: 'c_' + Date.now().toString(36),
        expression: calcExpr,
        result: formatted
      };
      setCalcTape((prev) => {
        const next = [item, ...prev].slice(0, 10);
        setShopJson('normal_calc_tape', next, shopData?.shopId);
        return next;
      });
    }
    setCalcExpr(formatted);
  }, [liveCalcValue, calcExpr, shopData?.shopId]);

  const applyQuickModifier = (modifier: 'gst5' | 'gst12' | 'gst18' | 'disc10' | 'dozen') => {
    const base = liveCalcValue;
    if (base === null) return;
    let nextVal = base;
    let labelExpr = String(base);
    if (modifier === 'gst5') {
      nextVal = Math.round(base * 1.05 * 100) / 100;
      labelExpr = `${base} + 5% GST`;
    } else if (modifier === 'gst12') {
      nextVal = Math.round(base * 1.12 * 100) / 100;
      labelExpr = `${base} + 12% GST`;
    } else if (modifier === 'gst18') {
      nextVal = Math.round(base * 1.18 * 100) / 100;
      labelExpr = `${base} + 18% GST`;
    } else if (modifier === 'disc10') {
      nextVal = Math.round(base * 0.9 * 100) / 100;
      labelExpr = `${base} - 10% Disc`;
    } else if (modifier === 'dozen') {
      nextVal = Math.round((base / 12) * 100) / 100;
      labelExpr = `${base} ÷ 12 (Per Pc)`;
    }
    const item: CalcTapeItem = {
      id: 'c_' + Date.now().toString(36),
      expression: labelExpr,
      result: String(nextVal)
    };
    setCalcTape((prev) => {
      const next = [item, ...prev].slice(0, 10);
      setShopJson('normal_calc_tape', next, shopData?.shopId);
      return next;
    });
    setCalcExpr(String(nextVal));
  };

  // Keyboard shortcuts when calculator is focused / active
  useEffect(() => {
    const calcActive = isPage || mobileTab === 'normal';
    if (!calcActive) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (!isPage && mobileTab !== 'normal') return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendCalcToken(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        appendCalcToken('.');
      } else if (e.key === '+') {
        e.preventDefault();
        appendCalcToken('+');
      } else if (e.key === '-') {
        e.preventDefault();
        appendCalcToken('−');
      } else if (e.key === '*') {
        e.preventDefault();
        appendCalcToken('×');
      } else if (e.key === '/') {
        e.preventDefault();
        appendCalcToken('÷');
      } else if (e.key === '%') {
        e.preventDefault();
        appendCalcToken('%');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        commitCalcEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setCalcExpr((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape' && onCloseModal) {
        e.preventDefault();
        onCloseModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPage, mobileTab, appendCalcToken, commitCalcEquals, onCloseModal]);

  const expectedNum = parseFloat(expectedCash);
  const hasExpectedTarget = expectedCash.trim() !== '' && Number.isFinite(expectedNum);
  const variance = hasExpectedTarget ? summary.netTotal - expectedNum : 0;

  // Render History Panel cleanly for both Desktop and Mobile Tab
  const renderHistoryBlock = () => (
    <div className="rounded-3xl bg-card border border-border p-4 sm:p-5 space-y-3 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
          <History className="h-4 w-4 text-primary" /> Saved Cash Counts ({savedHistory.length})
        </h3>
        {savedHistory.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSavedHistory([]);
              setShopJson('cash_calc_history', [], shopData?.shopId);
            }}
            className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer"
          >
            Clear All
          </button>
        )}
      </div>

      {savedHistory.length > 0 ? (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {savedHistory.map((snap) => (
            <div
              key={snap.id}
              className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-muted/35 border border-border/70 hover:bg-muted/60 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-black text-base tabular-nums text-[#0C831F] dark:text-emerald-400">
                    ₹{snap.total.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] font-semibold text-foreground truncate">{snap.label}</span>
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {new Date(snap.createdAt).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true
                  })}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handlePrintCashStatement(snap)}
                  className="p-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 cursor-pointer"
                  title="Print this saved cash statement"
                  aria-label="Print saved cash statement"
                >
                  <Printer className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCounts(snap.counts || {});
                    setLooseExtra(snap.looseExtra ? String(snap.looseExtra) : '');
                    setDeduction(snap.deduction ? String(snap.deduction) : '');
                    setMobileTab('cash');
                    showTempBanner(`Loaded ₹${snap.total.toLocaleString('en-IN')}`);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary font-bold text-[11px] cursor-pointer"
                >
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = savedHistory.filter((s) => s.id !== snap.id);
                    setSavedHistory(next);
                    setShopJson('cash_calc_history', next, shopData?.shopId);
                  }}
                  className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  aria-label="Delete saved snapshot"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="py-6 text-center text-xs text-muted-foreground bg-muted/20 rounded-2xl border border-dashed border-border">
          Count notes &amp; tap <strong>Save</strong> to store evening cash tallies here.
        </div>
      )}
    </div>
  );

  // Render Cash Counter Section
  const renderCashCounterSection = () => (
    <div className="space-y-4">
      {/* Live Grand Total Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0C831F] via-emerald-700 to-teal-800 text-white p-5 shadow-lg space-y-3.5">
        <div className="pointer-events-none absolute -top-14 -right-14 h-44 w-44 rounded-full bg-white/10 blur-2xl" />

        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-100 bg-white/15 px-2.5 py-0.5 rounded-full">
              <Sparkles className="h-3 w-3" /> Live Counter Total
            </span>
            <div className="text-4xl sm:text-5xl font-black tabular-nums tracking-tight leading-none mt-2">
              ₹{summary.netTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-emerald-100 tabular-nums">
              <span className="bg-black/20 px-2.5 py-0.5 rounded-full font-semibold">
                Notes ({summary.notesCount}): ₹{summary.notesTotal.toLocaleString('en-IN')}
              </span>
              <span className="bg-black/20 px-2.5 py-0.5 rounded-full font-semibold">
                Coins ({summary.coinsCount}): ₹{summary.coinsTotal.toLocaleString('en-IN')}
              </span>
              {summary.deductNum > 0 && (
                <span className="bg-rose-500/30 px-2.5 py-0.5 rounded-full font-semibold">
                  −₹{summary.deductNum.toLocaleString('en-IN')} Drop
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleClearCash}
            className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 border border-white/15"
            title="Reset all counts to 0"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>

        {/* Save Note Input + Actions Row */}
        <div className="relative flex flex-wrap items-center gap-2 pt-1">
          <input
            type="text"
            value={snapshotNote}
            onChange={(e) => setSnapshotNote(e.target.value)}
            placeholder="Label (e.g. Evening Galla)"
            className="flex-1 min-w-[140px] h-9 px-3 rounded-xl bg-black/20 border border-white/20 text-xs text-white placeholder:text-emerald-100/70 focus:outline-none focus:ring-2 focus:ring-white/40"
          />
          <button
            type="button"
            onClick={handleSaveSnapshot}
            className="h-9 px-3 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Bookmark className="h-3.5 w-3.5" /> Save
          </button>
          <button
            type="button"
            onClick={() => handlePrintCashStatement()}
            className="h-9 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="Print Cash Count Statement (Thermal / PDF)"
          >
            <Printer className="h-3.5 w-3.5" /> Print Statement
          </button>
          <button
            type="button"
            onClick={handleShareCashSlip}
            className="h-9 px-3 rounded-xl bg-white text-[#0C831F] hover:bg-emerald-50 text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Share2 className="h-3.5 w-3.5" /> Share / WhatsApp
          </button>
          <button
            type="button"
            onClick={handleCopyCashSlip}
            className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" /> Copy
          </button>
          {!isPage && (
            <button
              type="button"
              onClick={() => setShowModalHistory((h) => !h)}
              className="h-9 px-3 rounded-xl bg-black/25 hover:bg-black/35 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <History className="h-3.5 w-3.5" /> ({savedHistory.length})
            </button>
          )}
        </div>

        {onApplyTotal && (
          <Button
            type="button"
            onClick={() => {
              onApplyTotal(summary.netTotal, buildCashSlipText());
              onCloseModal?.();
            }}
            className="w-full h-11 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <span>{applyButtonLabel || `Use ₹${summary.netTotal.toLocaleString('en-IN')} in Day Close`}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </div>

      {!isPage && showModalHistory && renderHistoryBlock()}

      {/* Expected Galla Check + Safe Drop Deduction */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-card p-3.5 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Expected Galla Target
            </label>
            {typeof liveGallaCash === 'number' && liveGallaCash > 0 && (
              <button
                type="button"
                onClick={() => setExpectedCash(String(Math.round(liveGallaCash)))}
                className="text-[10px] font-bold text-[#0C831F] dark:text-emerald-300 bg-emerald-500/12 hover:bg-emerald-500/20 px-2 py-0.5 rounded-full cursor-pointer"
              >
                Use Today (₹{Math.round(liveGallaCash).toLocaleString('en-IN')})
              </button>
            )}
          </div>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">₹</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              value={expectedCash}
              onChange={(e) => setExpectedCash(e.target.value)}
              placeholder="Enter expected cash"
              className="w-full h-9 pl-7 pr-3 rounded-xl border border-border bg-background text-sm font-bold tabular-nums"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-3.5 shadow-xs space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
            Minus Safe Drop / Expense
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-rose-500">-₹</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              value={deduction}
              onChange={(e) => setDeduction(e.target.value)}
              placeholder="0"
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-border bg-background text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400"
            />
          </div>
        </div>
      </div>

      {hasExpectedTarget && (
        <div
          className={`px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-between ${
            Math.abs(variance) < 0.01
              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : variance > 0
              ? 'bg-blue-500/12 border-blue-500/30 text-blue-700 dark:text-blue-300'
              : 'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>
            {Math.abs(variance) < 0.01
              ? '✅ Exact Galla Match!'
              : variance > 0
              ? '🔺 Excess in Cash Drawer'
              : '🔻 Shortage in Cash Drawer'}
          </span>
          <span className="font-black text-base tabular-nums">
            {Math.abs(variance) < 0.01
              ? '₹0'
              : `${variance > 0 ? '+' : '-'}₹${Math.abs(variance).toLocaleString('en-IN')}`}
          </span>
        </div>
      )}

      {/* Indian Currency Notes Card */}
      <div className="rounded-3xl bg-card border border-border p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Banknote className="h-4 w-4 text-[#0C831F]" /> Currency Notes Breakdown
          </h3>
          <button
            type="button"
            onClick={() => setShow2000((v) => !v)}
            className="text-xs font-bold text-primary hover:underline cursor-pointer"
          >
            {show2000 ? 'Hide ₹2000' : '+ ₹2000 Note'}
          </button>
        </div>

        <div className="space-y-2">
          {activeNotes.map((row) => {
            const qty = Number(counts[row.key] || 0);
            const sub = qty * row.value;
            const sharePct = summary.notesTotal > 0 ? Math.round((sub / summary.notesTotal) * 100) : 0;

            return (
              <div
                key={row.key}
                className={`relative overflow-hidden rounded-2xl border p-2.5 sm:p-3 transition-all ${
                  qty > 0
                    ? 'bg-emerald-500/6 border-emerald-500/35 shadow-2xs'
                    : 'bg-background/60 border-border/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {/* RBI-Inspired Note Pill */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`w-[70px] sm:w-20 h-9 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center tabular-nums shadow-xs ${row.badgeClass}`}
                    >
                      {row.label}
                    </span>
                    <span className="hidden sm:inline text-xs font-bold text-muted-foreground">×</span>
                  </div>

                  {/* Stepper Controls + Bundle Pills */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDenomQty(row.key, qty - 1)}
                      className="h-9 w-9 rounded-xl bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center cursor-pointer active:scale-95"
                      aria-label={`Decrease ${row.label}`}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      value={qty || ''}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setDenomQty(row.key, parseInt(e.target.value, 10) || 0)}
                      placeholder="0"
                      className="w-16 sm:w-20 h-9 rounded-xl border border-border bg-background text-center font-black text-base tabular-nums focus:ring-2 focus:ring-emerald-500/30 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setDenomQty(row.key, qty + 1)}
                      className="h-9 w-9 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-[#0C831F] dark:text-emerald-300 flex items-center justify-center cursor-pointer active:scale-95"
                      aria-label={`Increase ${row.label}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDenomQty(row.key, qty + 10)}
                      className="hidden sm:inline-flex h-9 px-2.5 rounded-xl bg-muted/70 hover:bg-muted text-[11px] font-extrabold text-muted-foreground hover:text-foreground items-center justify-center cursor-pointer"
                      title={`Add 10 notes of ${row.label}`}
                    >
                      +10
                    </button>
                  </div>

                  {/* Line Subtotal */}
                  <div className="min-w-[82px] sm:min-w-[100px] text-right">
                    <div className="text-sm sm:text-base font-black tabular-nums text-foreground">
                      ₹{sub.toLocaleString('en-IN')}
                    </div>
                    {qty > 0 && (
                      <div className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                        {sharePct}% share
                      </div>
                    )}
                  </div>
                </div>

                {qty > 0 && (
                  <div className="mt-2 h-1 w-full bg-muted rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${row.accentBar}`}
                      style={{ width: `${Math.max(4, sharePct)}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Coins & Loose Change Card */}
      <div className="rounded-3xl bg-card border border-border p-4 sm:p-5 shadow-xs space-y-3">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Coins className="h-4 w-4 text-amber-500" /> Coins &amp; Loose Change
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {COIN_DENOMINATIONS.map((row) => {
            const qty = Number(counts[row.key] || 0);
            return (
              <div
                key={row.key}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border transition-colors ${
                  qty > 0 ? 'bg-amber-500/6 border-amber-500/35' : 'bg-background/60 border-border/80'
                }`}
              >
                <span className={`h-9 w-9 rounded-full text-xs font-black flex items-center justify-center shrink-0 tabular-nums shadow-xs ${row.badgeClass}`}>
                  {row.label}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDenomQty(row.key, qty - 1)}
                    className="h-8 w-8 rounded-xl bg-muted hover:bg-muted/80 flex items-center justify-center cursor-pointer active:scale-95"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={qty || ''}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setDenomQty(row.key, parseInt(e.target.value, 10) || 0)}
                    placeholder="0"
                    className="w-14 h-8 rounded-xl border border-border bg-background text-center font-black text-sm tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setDenomQty(row.key, qty + 1)}
                    className="h-8 w-8 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 flex items-center justify-center cursor-pointer active:scale-95"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <span className="min-w-[54px] text-right text-xs sm:text-sm font-black tabular-nums text-foreground">
                  ₹{(qty * row.value).toLocaleString('en-IN')}
                </span>
              </div>
            );
          })}

          <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl border border-dashed border-border bg-muted/20">
            <span className="text-xs font-bold text-muted-foreground shrink-0">+ Loose Extra ₹</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              value={looseExtra}
              onChange={(e) => setLooseExtra(e.target.value)}
              placeholder="0"
              className="w-28 h-8 px-2.5 rounded-xl border border-border bg-background text-right font-black text-sm tabular-nums"
            />
          </div>
        </div>
      </div>
    </div>
  );

  // Render Normal + GST Calculator Section
  const renderNormalCalculatorSection = () => (
    <div className="rounded-3xl bg-card border border-border p-4 sm:p-5 shadow-xs space-y-3.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Calculator className="h-4 w-4 text-indigo-500" /> Standard &amp; GST Store Calculator
        </h3>
        {!isPage && onOpenFullPage && (
          <button
            type="button"
            onClick={onOpenFullPage}
            className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
          >
            Full Page <ExternalLink className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* OLED Dual-line Display */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white p-4 border border-slate-800 space-y-2 shadow-inner">
        <div className="min-h-[22px] text-right text-xs font-mono text-slate-400 break-all">
          {calcExpr || 'Type numbers or use keypad below'}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const valStr = String(liveCalcValue ?? 0);
                try {
                  await navigator.clipboard.writeText(valStr);
                  showTempBanner(`Copied ${valStr}`);
                } catch {}
              }}
              className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              {toastMsg?.startsWith('Copied') ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              Copy
            </button>
            <button
              type="button"
              onClick={() => {
                if (liveCalcValue !== null && liveCalcValue > 0) {
                  setLooseExtra(String(Math.round(liveCalcValue * 100) / 100));
                  setMobileTab('cash');
                  showTempBanner(`Added ₹${liveCalcValue} to Loose Extra ₹`);
                }
              }}
              className="px-2.5 py-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-bold text-emerald-300 cursor-pointer"
              title="Transfer result to Cash Counter Extra ₹"
            >
              → Cash ₹
            </button>
          </div>
          <div className="text-3xl sm:text-4xl font-black tabular-nums text-white truncate">
            {liveCalcValue !== null ? liveCalcValue.toLocaleString('en-IN', { maximumFractionDigits: 6 }) : '0'}
          </div>
        </div>
      </div>

      {/* Quick Store Chips (+GST, Discount, Dozen) */}
      <div className="grid grid-cols-5 gap-1.5">
        <button
          type="button"
          onClick={() => applyQuickModifier('gst5')}
          className="h-8 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
        >
          +5%
        </button>
        <button
          type="button"
          onClick={() => applyQuickModifier('gst12')}
          className="h-8 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
        >
          +12%
        </button>
        <button
          type="button"
          onClick={() => applyQuickModifier('gst18')}
          className="h-8 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
        >
          +18%
        </button>
        <button
          type="button"
          onClick={() => applyQuickModifier('disc10')}
          className="h-8 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
        >
          −10%
        </button>
        <button
          type="button"
          onClick={() => applyQuickModifier('dozen')}
          className="h-8 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-bold cursor-pointer"
          title="Divide by 12 for per-piece rate"
        >
          ÷12
        </button>
      </div>

      {/* Tactile Keypad */}
      <div className="grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setCalcExpr('')}
          className="h-12 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-black text-sm cursor-pointer active:scale-95"
        >
          AC
        </button>
        <button
          type="button"
          onClick={() => setCalcExpr((p) => p.slice(0, -1))}
          className="h-12 rounded-2xl bg-muted hover:bg-muted/80 text-foreground font-bold flex items-center justify-center cursor-pointer active:scale-95"
          aria-label="Backspace"
        >
          <Delete className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => appendCalcToken('%')}
          className="h-12 rounded-2xl bg-muted hover:bg-muted/80 text-foreground font-black text-base cursor-pointer active:scale-95"
        >
          %
        </button>
        <button
          type="button"
          onClick={() => appendCalcToken('÷')}
          className="h-12 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 font-black text-xl cursor-pointer active:scale-95"
        >
          ÷
        </button>

        {['7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => appendCalcToken(d)}
            className="h-12 rounded-2xl bg-background hover:bg-muted border border-border font-black text-lg tabular-nums cursor-pointer active:scale-95 shadow-2xs"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={() => appendCalcToken('×')}
          className="h-12 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 font-black text-xl cursor-pointer active:scale-95"
        >
          ×
        </button>

        {['4', '5', '6'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => appendCalcToken(d)}
            className="h-12 rounded-2xl bg-background hover:bg-muted border border-border font-black text-lg tabular-nums cursor-pointer active:scale-95 shadow-2xs"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={() => appendCalcToken('−')}
          className="h-12 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 font-black text-xl cursor-pointer active:scale-95"
        >
          −
        </button>

        {['1', '2', '3'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => appendCalcToken(d)}
            className="h-12 rounded-2xl bg-background hover:bg-muted border border-border font-black text-lg tabular-nums cursor-pointer active:scale-95 shadow-2xs"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={() => appendCalcToken('+')}
          className="h-12 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 font-black text-xl cursor-pointer active:scale-95"
        >
          +
        </button>

        <button
          type="button"
          onClick={() => appendCalcToken('00')}
          className="h-12 rounded-2xl bg-background hover:bg-muted border border-border font-black text-base tabular-nums cursor-pointer active:scale-95 shadow-2xs"
        >
          00
        </button>
        <button
          type="button"
          onClick={() => appendCalcToken('0')}
          className="h-12 rounded-2xl bg-background hover:bg-muted border border-border font-black text-lg tabular-nums cursor-pointer active:scale-95 shadow-2xs"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => appendCalcToken('.')}
          className="h-12 rounded-2xl bg-background hover:bg-muted border border-border font-black text-xl cursor-pointer active:scale-95 shadow-2xs"
        >
          .
        </button>
        <button
          type="button"
          onClick={commitCalcEquals}
          className="h-12 rounded-2xl bg-[#0C831F] hover:bg-emerald-700 text-white font-black text-xl shadow-md cursor-pointer active:scale-95"
        >
          =
        </button>
      </div>

      {/* Recent Calculation Tape */}
      {calcTape.length > 0 && (
        <div className="rounded-2xl border border-border bg-muted/25 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-muted-foreground">
            <span className="flex items-center gap-1">
              <History className="h-3 w-3" /> Recent Calculations (Tap to reuse)
            </span>
            <button
              type="button"
              onClick={() => {
                setCalcTape([]);
                setShopJson('normal_calc_tape', [], shopData?.shopId);
              }}
              className="text-rose-500 hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {calcTape.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCalcExpr(item.result)}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-background hover:bg-muted text-xs border border-border/60 cursor-pointer"
              >
                <span className="text-muted-foreground truncate pr-2">{item.expression}</span>
                <span className="font-black text-foreground tabular-nums shrink-0">= {item.result}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="relative overflow-hidden px-3.5 pt-2 pb-2.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {toastMsg}
          <div className="toast-countdown-track">
            <div key={toastMsg} className="toast-countdown-fill bg-emerald-500" style={{ animationDuration: '3.5s' }} />
          </div>
        </div>
      )}

      {/* Segmented Switcher (Always visible in modal; visible on < lg screens in page mode) */}
      <div className={`${isPage ? 'lg:hidden grid-cols-3' : 'grid-cols-2'} grid gap-1.5 p-1 rounded-2xl bg-muted border border-border/80`}>
        <button
          type="button"
          onClick={() => setMobileTab('cash')}
          className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            mobileTab === 'cash'
              ? 'bg-[#0C831F] text-white shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Banknote className="h-4 w-4" /> Cash Notes
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('normal')}
          className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            mobileTab === 'normal'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Calculator className="h-4 w-4" /> Calculator
        </button>
        {isPage && (
          <button
            type="button"
            onClick={() => setMobileTab('history')}
            className={`h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              mobileTab === 'history'
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <History className="h-4 w-4" /> Saved ({savedHistory.length})
          </button>
        )}
      </div>

      {isPage ? (
        <>
          {/* Mobile View: Single Selected Tab */}
          <div className="lg:hidden">
            {mobileTab === 'cash' && renderCashCounterSection()}
            {mobileTab === 'normal' && renderNormalCalculatorSection()}
            {mobileTab === 'history' && renderHistoryBlock()}
          </div>

          {/* Desktop View: Side-by-Side Cash Counter + Normal Calculator + Saved History */}
          <div className="hidden lg:grid lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7">{renderCashCounterSection()}</div>
            <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-4">
              {renderNormalCalculatorSection()}
              {renderHistoryBlock()}
            </div>
          </div>
        </>
      ) : (
        <>
          {mobileTab === 'cash' && renderCashCounterSection()}
          {mobileTab === 'normal' && renderNormalCalculatorSection()}
        </>
      )}
    </div>
  );
}
