import { useMemo, useState } from 'react';
import { Button } from '../ui/button';
import { X, Merge, CheckCircle2, Loader2, AlertTriangle } from 'lucide-react';
import type { Product } from '../../types';
import { api } from '../../lib/api';

interface DuplicateMergeModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onMerged: () => Promise<void> | void;
}

export function findDuplicateBarcodeGroups(products: Product[]) {
  const byBarcode = new Map<string, Product[]>();
  for (const p of products) {
    const bc = p.barcode ? String(p.barcode).trim() : '';
    if (!bc) continue;
    const key = bc.toLowerCase();
    const list = byBarcode.get(key) || [];
    list.push(p);
    byBarcode.set(key, list);
  }
  const groups: Array<{ barcode: string; items: Product[] }> = [];
  for (const [, items] of byBarcode.entries()) {
    if (items.length > 1) {
      groups.push({ barcode: String(items[0].barcode || '').trim(), items });
    }
  }
  return groups;
}

export function DuplicateMergeModal({
  isOpen,
  onClose,
  products,
  onMerged
}: DuplicateMergeModalProps) {
  const groups = useMemo(() => findDuplicateBarcodeGroups(products), [products]);
  const [selectedKeepIds, setSelectedKeepIds] = useState<Record<string, string>>({});
  const [combineStock, setCombineStock] = useState(true);
  const [mergingBarcode, setMergingBarcode] = useState<string | null>(null);
  const [mergingAll, setMergingAll] = useState(false);

  if (!isOpen) return null;

  const getKeepId = (barcode: string, items: Product[]) => {
    if (selectedKeepIds[barcode] && items.some((i) => i.id === selectedKeepIds[barcode])) {
      return selectedKeepIds[barcode];
    }
    // Prefer the item with higher sellingPrice/stock or cleaner mixed-case name
    return items[0].id;
  };

  const handleMergeGroup = async (barcode: string, items: Product[]) => {
    const keepId = getKeepId(barcode, items);
    const removeIds = items.filter((i) => i.id !== keepId).map((i) => i.id);
    if (removeIds.length === 0) return;

    setMergingBarcode(barcode);
    try {
      await api.products.mergeDuplicates(keepId, removeIds, combineStock);
      await onMerged();
    } catch (err: any) {
      alert('Failed to merge group: ' + (err?.message || 'Error'));
    } finally {
      setMergingBarcode(null);
    }
  };

  const handleMergeAll = async () => {
    if (groups.length === 0) return;
    if (
      !window.confirm(
        `Merge all ${groups.length} duplicate barcode group(s)?\nThe selected main product in each group will be kept, duplicate copies moved to Recycle Bin, and stock ${combineStock ? 'combined' : 'kept as-is'}.`
      )
    ) {
      return;
    }

    setMergingAll(true);
    try {
      for (const g of groups) {
        const keepId = getKeepId(g.barcode, g.items);
        const removeIds = g.items.filter((i) => i.id !== keepId).map((i) => i.id);
        if (removeIds.length > 0) {
          await api.products.mergeDuplicates(keepId, removeIds, combineStock);
        }
      }
      await onMerged();
    } catch (err: any) {
      alert('Bulk merge error: ' + (err?.message || 'Error'));
    } finally {
      setMergingAll(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 bg-muted/30 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <Merge className="h-5 w-5 text-amber-600" /> Merge Duplicate Barcodes ({groups.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Pick the primary item to keep in each duplicate barcode group. Duplicate copies move safely to Recycle Bin without affecting past bills.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="px-5 py-2.5 border-b border-border bg-background flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={combineStock}
              onChange={(e) => setCombineStock(e.target.checked)}
              className="rounded border-border accent-primary"
            />
            Combine Stock Qty from merged duplicates into kept item
          </label>
          {groups.length > 0 && (
            <Button
              type="button"
              size="sm"
              disabled={mergingAll}
              onClick={handleMergeAll}
              className="h-8 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs"
            >
              {mergingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Merge className="h-3.5 w-3.5 mr-1.5" />}
              Merge All ({groups.length} Groups)
            </Button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {groups.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-muted-foreground">
              <CheckCircle2 className="h-10 w-10 mx-auto text-emerald-500" />
              <p className="font-bold text-foreground text-sm">Zero Duplicate Barcodes!</p>
              <p className="text-xs">Every barcoded product in your shop catalog is unique.</p>
            </div>
          ) : (
            groups.map((g) => {
              const keepId = getKeepId(g.barcode, g.items);
              const isBusy = mergingBarcode === g.barcode || mergingAll;
              return (
                <div key={g.barcode} className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                      <span className="font-mono font-bold text-foreground">Barcode: {g.barcode}</span>
                      <span className="text-muted-foreground">({g.items.length} entries)</span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleMergeGroup(g.barcode, g.items)}
                      className="h-7 text-xs font-bold bg-primary text-primary-foreground"
                    >
                      {isBusy ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Merge className="h-3 w-3 mr-1" />}
                      Merge Group
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    {g.items.map((item) => {
                      const isKept = item.id === keepId;
                      return (
                        <label
                          key={item.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            isKept
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-700 font-semibold'
                              : 'bg-background border-border text-muted-foreground'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="radio"
                              name={`keep_${g.barcode}`}
                              checked={isKept}
                              onChange={() => setSelectedKeepIds((prev) => ({ ...prev, [g.barcode]: item.id }))}
                              className="accent-emerald-600"
                            />
                            <div className="min-w-0">
                              <span className="text-foreground truncate block">{item.name}</span>
                              <span className="text-[10px] text-muted-foreground">
                                {isKept ? '✓ Keep this product' : 'Will move to Recycle Bin'}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono">
                            <span className="font-bold text-foreground">₹{item.sellingPrice}</span>
                            <span className="ml-2 text-muted-foreground">
                              Stock: {Number(item.stock || 0)} {item.unit || 'pcs'}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-border bg-muted/30 flex justify-end shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
