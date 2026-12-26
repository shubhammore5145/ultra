import { useState } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  Search, X, Loader2, Globe, PackageCheck, Plus, CheckCircle2, AlertTriangle, Database, Dumbbell, ShieldCheck, Clock
} from 'lucide-react';
import type { Product } from '../../types';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { getShopJson, setShopJson } from '../../lib/shopStorage';
import {
  searchProductDatabaseCatalog,
  type ExternalProductCandidate,
  type CatalogSearchScope
} from '../../lib/externalProductLookup';

interface ProductDbSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  localProducts: Product[];
  onSelectCandidate: (candidate: ExternalProductCandidate) => void;
  onSelectExisting?: (product: Product) => void;
}

const SCOPE_OPTIONS: Array<{ id: CatalogSearchScope; label: string }> = [
  { id: 'all', label: 'All Sources' },
  { id: 'gym', label: 'Gym & Supplements (DSLD)' },
  { id: 'food', label: 'Food & Grocery (OFF)' },
  { id: 'beauty', label: 'Personal Care & Beauty' },
  { id: 'household', label: 'Household & Electronics' },
  { id: 'pet', label: 'Pet Products' }
];

function getSourceMeta(source: string) {
  switch (source) {
    case 'nih_dsld':
      return { label: 'NIH DSLD Gym DB (CC0)', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200' };
    case 'openbeautyfacts':
      return { label: 'Open Beauty Facts (ODbL)', cls: 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200' };
    case 'openproductsfacts':
      return { label: 'Open Products Facts (ODbL)', cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200' };
    case 'openpetfoodfacts':
      return { label: 'Open Pet Food Facts (ODbL)', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200' };
    case 'gs1_datakart':
      return { label: 'GS1 India Verified', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' };
    default:
      return { label: 'Open Food Facts (ODbL)', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200' };
  }
}

export function ProductDbSearchModal({
  isOpen,
  onClose,
  localProducts,
  onSelectCandidate,
  onSelectExisting
}: ProductDbSearchModalProps) {
  const { shopData } = useAuth();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<CatalogSearchScope>('all');
  const [loading, setLoading] = useState(false);
  const [selectingKey, setSelectingKey] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [warning, setWarning] = useState('');
  const [localMatches, setLocalMatches] = useState<Product[]>([]);
  const [fmcgMatches, setFmcgMatches] = useState<ExternalProductCandidate[]>([]);
  const [offMatches, setOffMatches] = useState<ExternalProductCandidate[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    const saved = getShopJson<string[]>('pos_recent_db_searches', [], shopData?.shopId);
    return Array.isArray(saved) ? saved : [];
  });

  if (!isOpen) return null;

  const existingBarcodeSet = new Set(
    localProducts
      .map((p) => (p.barcode ? String(p.barcode).trim().toLowerCase() : ''))
      .filter(Boolean)
  );

  const runSearch = async (qRaw: string, targetScope: CatalogSearchScope = scope) => {
    const q = qRaw.trim();
    if (q.length < 2) {
      setWarning('Enter at least 2 characters or a product barcode.');
      return;
    }
    setLoading(true);
    setWarning('');
    setSearched(true);

    const nextRecent = [q, ...recentSearches.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6);
    setRecentSearches(nextRecent);
    setShopJson('pos_recent_db_searches', nextRecent, shopData?.shopId);

    try {
      const res = await searchProductDatabaseCatalog(q, localProducts, targetScope);
      setLocalMatches(res.localMatches);
      setFmcgMatches(res.fmcgMatches);
      setOffMatches(res.offMatches);
      if (res.warning) setWarning(res.warning);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    runSearch(query, scope);
  };

  const handlePickCandidate = async (item: ExternalProductCandidate, key: string) => {
    setSelectingKey(key);
    try {
      let resolvedImageUrl = item.imageUrl;
      if (item.imageUrl && item.imageUrl.startsWith('https://')) {
        try {
          const cached = await api.products.cacheImage(item.imageUrl);
          if (cached?.localUrl) {
            resolvedImageUrl = cached.localUrl;
          }
        } catch {}
      }
      onSelectCandidate({ ...item, imageUrl: resolvedImageUrl });
    } finally {
      setSelectingKey(null);
    }
  };

  const renderExternalCard = (item: ExternalProductCandidate, overrideBadge?: { label: string; cls: string }) => {
    const alreadyExists = item.barcode && existingBarcodeSet.has(item.barcode.toLowerCase());
    const badge = overrideBadge || getSourceMeta(item.source);
    const key = `${item.source}_${item.barcode}_${item.name}`;

    return (
      <div
        key={key}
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
              {item.category === 'Gym & Fitness' ? <Dumbbell className="h-5 w-5 text-orange-500" /> : <Database className="h-5 w-5" />}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-sm text-foreground truncate">{item.name}</span>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${badge.cls}`}>
                {badge.label}
              </span>
              {item.isVerified && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                  <ShieldCheck className="h-3 w-3" /> Verified
                </span>
              )}
            </div>
            <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
              {item.brand && <span>Brand: <strong>{item.brand}</strong></span>}
              {item.category && <span>• {item.category}</span>}
              {item.subcategory && <span>/ {item.subcategory}</span>}
              {(item.weight || item.unit) && <span>• {item.weight || item.unit}</span>}
              {item.size && <span>• {item.size}</span>}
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
              disabled={selectingKey === key}
              onClick={() => handlePickCandidate(item, key)}
              className="h-8 text-xs font-bold"
            >
              {selectingKey === key ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Plus className="h-3.5 w-3.5 mr-1" />}
              Use Product
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 bg-muted/30 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold flex items-center gap-2">
              <Globe className="h-5 w-5 text-primary" /> Universal Multi-Source Product Database
            </h2>
            <p className="text-xs text-muted-foreground">
              Local Inventory + Open Food/Beauty/Products/Pet Facts (ODbL) + NIH DSLD Gym Supplements (CC0). Existing shop prices &amp; stock are never overwritten.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Source Scope Pills */}
        <div className="px-4 pt-3 pb-2 border-b border-border/60 bg-muted/20 flex items-center gap-1.5 overflow-x-auto scrollbar-hide shrink-0">
          {SCOPE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setScope(opt.id);
                if (query.trim().length >= 2) {
                  runSearch(query, opt.id);
                }
              }}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                scope === opt.id
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearch} className="p-4 border-b border-border bg-background space-y-2 shrink-0">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  scope === 'gym'
                    ? 'Search Whey Protein, Creatine, Pre-Workout, Shakers, or Barcode...'
                    : 'Scan barcode or search product name / brand (e.g. Whey Protein, Shampoo, Maggi, Charger)...'
                }
                className="pl-9 h-10 text-sm"
              />
            </div>
            <Button type="submit" disabled={loading} className="h-10 px-4 font-bold">
              {loading ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Search className="h-4 w-4 mr-1.5" />}
              Search DB
            </Button>
          </div>

          {recentSearches.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" /> Recent:
              </span>
              {recentSearches.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setQuery(item);
                    runSearch(item, scope);
                  }}
                  className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-muted hover:bg-muted/80 text-foreground cursor-pointer"
                >
                  {item}
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {warning && (
            <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{warning}</span>
            </div>
          )}

          {!searched && (
            <div className="py-8 text-center text-muted-foreground text-sm space-y-2">
              <Globe className="h-10 w-10 mx-auto opacity-25 mb-2" />
              <p className="font-semibold text-foreground">Search Across Local &amp; Global Verified Product Databases</p>
              <p className="text-xs max-w-lg mx-auto">
                Supports groceries (Open Food Facts), gym supplements (NIH DSLD &amp; Sports Nutrition), cosmetics (Open Beauty Facts), household/electronics/shakers (Open Products Facts), and pet food.
              </p>
              <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
                {['Whey Protein', 'Creatine', 'Shampoo', 'Amul Butter', 'Shaker'].map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      setQuery(ex);
                      runSearch(ex, ex === 'Whey Protein' || ex === 'Creatine' ? 'gym' : scope);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-border bg-muted/40 hover:bg-muted text-xs font-bold text-foreground cursor-pointer"
                  >
                    Try: {ex}
                  </button>
                ))}
              </div>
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
                        {p.brand ? `${p.brand} • ` : ''}{p.category || 'Other'}{p.subcategory ? ` / ${p.subcategory}` : ''} • Stock: <strong>{p.stock} {p.unit}</strong> • Price: <strong>₹{p.sellingPrice}</strong>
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
                  renderExternalCard(item, { label: 'Indian FMCG Offline', cls: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200' })
                )}
              </div>
            </div>
          )}

          {offMatches.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-blue-700 dark:text-blue-400">
                External Multi-Source Results ({offMatches.length})
              </h3>
              <div className="space-y-2">
                {offMatches.map((item) => renderExternalCard(item))}
              </div>
            </div>
          )}

          {searched && !loading && localMatches.length === 0 && fmcgMatches.length === 0 && offMatches.length === 0 && (
            <div className="py-8 text-center text-muted-foreground text-sm">
              No matching product found across active databases. You can add it manually in Add Product.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
