import { useState } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  Search, X, Loader2, Globe, PackageCheck, Plus, CheckCircle2, AlertTriangle, Database
} from 'lucide-react';
import type { Product } from '../../types';
import {
  searchProductDatabaseCatalog,
  type ExternalProductCandidate
} from '../../lib/externalProductLookup';

interface ProductDbSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  localProducts: Product[];
  onSelectCandidate: (candidate: ExternalProductCandidate) => void;
  onSelectExisting?: (product: Product) => void;
}

export function ProductDbSearchModal({
  isOpen,
  onClose,
  localProducts,
  onSelectCandidate,
  onSelectExisting
}: ProductDbSearchModalProps) {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [warning, setWarning] = useState('');
  const [localMatches, setLocalMatches] = useState<Product[]>([]);
  const [fmcgMatches, setFmcgMatches] = useState<ExternalProductCandidate[]>([]);
  const [offMatches, setOffMatches] = useState<ExternalProductCandidate[]>([]);

  if (!isOpen) return null;

  const existingBarcodeSet = new Set(
    localProducts
      .map((p) => (p.barcode ? String(p.barcode).trim().toLowerCase() : ''))
      .filter(Boolean)
  );

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setWarning('Enter at least 2 characters or a product barcode.');
      return;
    }
    setLoading(true);
    setWarning('');
    setSearched(true);
    try {
      const res = await searchProductDatabaseCatalog(q, localProducts);
      setLocalMatches(res.localMatches);
      setFmcgMatches(res.fmcgMatches);
      setOffMatches(res.offMatches);
      if (res.warning) setWarning(res.warning);
    } finally {
      setLoading(false);
    }
  };

  const renderExternalCard = (item: ExternalProductCandidate, badgeText: string, badgeClass: string) => {
    const alreadyExists = item.barcode && existingBarcodeSet.has(item.barcode.toLowerCase());
    return (
      <div
        key={`${item.source}_${item.barcode}_${item.name}`}
        className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-card hover:border-primary/40 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          {item.imageUrl ? (
            <img
              src={item.imageUrl}
              alt={item.name}
              className="h-12 w-12 rounded-lg border bg-white object-contain shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="h-12 w-12 rounded-lg border bg-muted flex items-center justify-center text-muted-foreground shrink-0">
              <Database className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-sm text-foreground truncate">{item.name}</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${badgeClass}`}>
                {badgeText}
              </span>
            </div>
            <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
              {item.brand && <span>Brand: <strong>{item.brand}</strong></span>}
              {item.category && <span>• {item.category}</span>}
              {item.subcategory && <span>/ {item.subcategory}</span>}
              {(item.weight || item.unit) && <span>• {item.weight || item.unit}</span>}
              {item.packaging && <span>• {item.packaging}</span>}
            </div>
            {item.barcode && (
              <p className="text-[11px] font-mono text-primary mt-0.5">Barcode: {item.barcode}</p>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {alreadyExists ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="h-3.5 w-3.5" /> In Store
            </span>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={() => onSelectCandidate(item)}
              className="h-8 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> Use Product
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 bg-muted/30 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <Globe className="h-5 w-5 text-primary" /> Search Product Database (Local + Open Food Facts)
            </h2>
            <p className="text-xs text-muted-foreground">
              Search by barcode, product name, brand, or category. Existing store prices &amp; stock are never overwritten.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSearch} className="p-4 border-b border-border bg-background flex gap-2 shrink-0">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Scan barcode (e.g. 8901491101838) or type name/brand (e.g. Maggi, Amul, Parle)..."
              className="pl-9 h-10 text-sm"
            />
          </div>
          <Button type="submit" disabled={loading} className="h-10 px-4 font-bold">
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Search className="h-4 w-4 mr-1.5" />}
            Search DB
          </Button>
        </form>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {warning && (
            <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{warning}</span>
            </div>
          )}

          {!searched && (
            <div className="py-10 text-center text-muted-foreground text-sm space-y-1">
              <Globe className="h-10 w-10 mx-auto opacity-25 mb-2" />
              <p className="font-semibold text-foreground">Enter a Barcode, Product Name, or Brand above</p>
              <p className="text-xs">Checks your local shop inventory first, then Indian FMCG &amp; Open Food Facts API.</p>
            </div>
          )}

          {localMatches.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <PackageCheck className="h-4 w-4" /> Already in Your Store Inventory ({localMatches.length})
              </h3>
              <div className="space-y-2">
                {localMatches.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-foreground truncate">{p.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {p.brand ? `${p.brand} • ` : ''}{p.category || 'Other'} • Stock: <strong>{p.stock} {p.unit}</strong> • Price: <strong>₹{p.sellingPrice}</strong>
                        {p.barcode ? ` • Barcode: ${p.barcode}` : ''}
                      </p>
                    </div>
                    {onSelectExisting && (
                      <Button type="button" size="sm" variant="outline" onClick={() => onSelectExisting(p)} className="h-8 text-xs font-bold shrink-0">
                        Edit Saved
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {fmcgMatches.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-purple-700 dark:text-purple-400">
                Indian FMCG Offline Catalog ({fmcgMatches.length})
              </h3>
              <div className="space-y-2">
                {fmcgMatches.map((item) =>
                  renderExternalCard(item, 'Indian FMCG', 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200')
                )}
              </div>
            </div>
          )}

          {offMatches.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-blue-700 dark:text-blue-400">
                Open Food Facts Online Database ({offMatches.length})
              </h3>
              <div className="space-y-2">
                {offMatches.map((item) =>
                  renderExternalCard(item, 'Open Food Facts', 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200')
                )}
              </div>
            </div>
          )}

          {searched && !loading && localMatches.length === 0 && fmcgMatches.length === 0 && offMatches.length === 0 && (
            <div className="py-8 text-center text-muted-foreground text-sm">
              No matching product found. You can still add it manually in Add Product.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
