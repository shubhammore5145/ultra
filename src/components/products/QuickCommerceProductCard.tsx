import { memo } from 'react';
import { Package, Dumbbell, Sparkles, ShoppingBasket, Plus, Minus, Edit, Trash2, IndianRupee } from 'lucide-react';
import type { Product } from '../../types';

interface QuickCommerceProductCardProps {
  product: Product;
  mode: 'pos' | 'catalog';
  displayPrice?: number;
  inCartQty?: number;
  onCardClick?: () => void;
  onAdd?: () => void;
  onDecrement?: () => void;
  onQuickPrice?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

function getCategoryPlaceholder(category = '') {
  const c = category.toLowerCase();
  if (/gym|fitness|sport/.test(c)) {
    return { Icon: Dumbbell, bg: 'from-orange-50 to-amber-100/70 dark:from-orange-950/40 dark:to-zinc-900', color: 'text-orange-500' };
  }
  if (/personal|beauty|cosmetic/.test(c)) {
    return { Icon: Sparkles, bg: 'from-pink-50 to-rose-100/60 dark:from-pink-950/40 dark:to-zinc-900', color: 'text-pink-500' };
  }
  if (/grocery|dairy|snack|beverage|spice|grain|oil|bakery|frozen|food/.test(c)) {
    return { Icon: ShoppingBasket, bg: 'from-emerald-50 to-teal-100/60 dark:from-emerald-950/40 dark:to-zinc-900', color: 'text-emerald-600' };
  }
  return { Icon: Package, bg: 'from-slate-100 to-zinc-100 dark:from-zinc-800 dark:to-zinc-900', color: 'text-slate-500' };
}

export const QuickCommerceProductCard = memo(function QuickCommerceProductCard({
  product,
  mode,
  displayPrice,
  inCartQty = 0,
  onCardClick,
  onAdd,
  onDecrement,
  onQuickPrice,
  onEdit,
  onDelete
}: QuickCommerceProductCardProps) {
  const isLoose = Boolean(product.isLoose);
  const shortCode = product.shortCode ? String(product.shortCode).trim() : '';
  const availableStock = Number(product.stock ?? 0);
  const minThreshold = Number(product.minStock ?? 5);
  const isOutOfStock = !isLoose && availableStock <= 0;
  const isLowStock = !isLoose && !isOutOfStock && availableStock <= minThreshold;

  const effectivePrice = Number(displayPrice ?? product.sellingPrice ?? 0);
  const mrp = Number(product.mrp || 0);
  const showMrp = mrp > effectivePrice;
  const packLabel = String(product.weight || product.size || '').trim() || `1 ${product.unit || 'pcs'}`;
  const placeholder = getCategoryPlaceholder(product.category);
  const PlaceholderIcon = placeholder.Icon;

  return (
    <div
      onClick={onCardClick}
      className={`group flex flex-col bg-card text-card-foreground rounded-2xl p-2 transition-[border-color,box-shadow] duration-150 border border-transparent hover:border-slate-200 dark:hover:border-zinc-700 hover:shadow-sm ${
        mode === 'pos' && isOutOfStock ? 'opacity-65 cursor-not-allowed' : onCardClick ? 'cursor-pointer' : ''
      }`}
    >
      {/* Square Image Box + Floating Top Badge + Bottom-Right ADD Button */}
      <div className="relative aspect-square w-full rounded-2xl overflow-hidden border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-contain p-1.5 group-hover:scale-105 transition-transform duration-200"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <div className={`w-full h-full bg-gradient-to-br ${placeholder.bg} flex flex-col items-center justify-center p-2 text-center`}>
            <PlaceholderIcon className={`h-8 w-8 sm:h-9 sm:w-9 ${placeholder.color} opacity-80`} />
            <span className="mt-1 text-[10px] font-bold text-slate-600 dark:text-zinc-300 line-clamp-1 px-1">
              {product.brand || product.category || 'Item'}
            </span>
          </div>
        )}

        {/* Top-left subtle badge */}
        {isOutOfStock ? (
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-rose-600/95 text-white text-[9px] font-black uppercase tracking-wide shadow-xs">
            Out of Stock
          </span>
        ) : shortCode ? (
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-amber-500 text-white font-mono text-[9px] font-black shadow-xs">
            ⚡ {shortCode}
          </span>
        ) : isLowStock ? (
          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-amber-100/95 text-amber-800 border border-amber-300 text-[9px] font-extrabold">
            Left: {availableStock}
          </span>
        ) : null}

        {/* Bottom-Right Floating Pill (Zepto-Style ADD / Stepper / Edit) */}
        <div
          className="absolute bottom-2 right-2"
          onClick={(e) => e.stopPropagation()}
        >
          {mode === 'pos' ? (
            inCartQty > 0 ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#e11d48] text-white px-2 py-1 shadow-md border border-[#be123c]">
                <button
                  type="button"
                  onClick={onDecrement}
                  className="p-0.5 hover:bg-white/20 rounded cursor-pointer active:scale-90"
                  title="Decrease quantity"
                >
                  <Minus className="h-3 w-3 stroke-[3]" />
                </button>
                <span className="text-xs font-black min-w-[14px] text-center tabular-nums">
                  {Number.isInteger(inCartQty) ? inCartQty : inCartQty.toFixed(2)}
                </span>
                <button
                  type="button"
                  onClick={onAdd}
                  className="p-0.5 hover:bg-white/20 rounded cursor-pointer active:scale-90"
                  title="Increase quantity"
                >
                  <Plus className="h-3 w-3 stroke-[3]" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={onAdd}
                className={`px-3.5 py-1 rounded-xl text-xs font-black tracking-wide shadow-sm transition-all border-[1.5px] ${
                  isOutOfStock
                    ? 'bg-slate-100 text-slate-400 border-slate-300 cursor-not-allowed'
                    : 'bg-white hover:bg-rose-50 text-[#e11d48] border-[#e11d48]/85 cursor-pointer active:scale-95'
                }`}
              >
                ADD
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={onEdit}
              className="px-2.5 py-1 rounded-xl text-[11px] font-black shadow-sm bg-white/95 hover:bg-rose-50 text-[#e11d48] border-[1.5px] border-[#e11d48]/85 cursor-pointer active:scale-95 flex items-center gap-1"
              title="Edit Product Details"
            >
              <Edit className="h-3 w-3" /> EDIT
            </button>
          )}
        </div>
      </div>

      {/* Vibrant Green Price Pill + Strikethrough MRP */}
      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={(e) => {
            if (onQuickPrice) {
              e.stopPropagation();
              onQuickPrice();
            }
          }}
          className={`inline-flex items-center px-1.5 py-0.5 rounded-md bg-[#16a34a] text-white font-black text-[13px] leading-tight tracking-tight shadow-2xs ${
            onQuickPrice ? 'hover:bg-[#15803d] cursor-pointer' : ''
          }`}
          title={onQuickPrice ? 'Click to edit price' : undefined}
        >
          ₹{Number(effectivePrice.toFixed(2))}
        </button>

        {showMrp && (
          <span className="text-xs text-slate-400 dark:text-zinc-500 line-through font-medium leading-none">
            ₹{Number(mrp.toFixed(0))}
          </span>
        )}
      </div>

      {/* Bulk / Wholesale indicator if present */}
      {Number(product.bulkMinQty || 0) > 0 && Number(product.bulkPrice || 0) > 0 && (
        <span className="mt-1 inline-block self-start text-[10px] font-extrabold text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 px-1.5 py-0.2 rounded">
          {product.bulkMinQty}+ @ ₹{Number(Number(product.bulkPrice).toFixed(2))}
        </span>
      )}

      {/* Bold 2-line Product Title */}
      <h3 className="mt-1.5 font-bold text-[13px] text-slate-900 dark:text-zinc-100 leading-snug line-clamp-2 min-h-[2.15rem]">
        {product.name}
      </h3>

      {/* Bottom Weight / Quantity + Stock Row */}
      <div className="mt-auto pt-1 flex items-center justify-between gap-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
        <span className="truncate">{packLabel}</span>
        {mode === 'catalog' ? (
          <span className={`font-bold shrink-0 ${
            isOutOfStock ? 'text-rose-600' : isLowStock ? 'text-amber-600' : 'text-emerald-600 dark:text-emerald-400'
          }`}>
            Stock: {availableStock}
          </span>
        ) : (
          <span className="text-[10px] text-slate-400 dark:text-zinc-500 shrink-0 tabular-nums">
            {availableStock} {product.unit || 'pcs'}
          </span>
        )}
      </div>

      {/* Compact Catalog Footer Actions (Price / Delete) */}
      {mode === 'catalog' && (
        <div
          className="mt-2 pt-1.5 border-t border-border/50 flex items-center justify-between gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onQuickPrice}
            className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline flex items-center gap-0.5 cursor-pointer"
          >
            <IndianRupee className="h-3 w-3" /> Quick Price
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="text-[11px] font-bold text-rose-600 hover:text-rose-700 p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
            title="Move to Recycle Bin"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});
