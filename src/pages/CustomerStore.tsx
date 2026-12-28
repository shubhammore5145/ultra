import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  X,
  MapPin,
  Clock,
  CheckCircle2,
  Truck,
  Store,
  Phone,
  Package,
  AlertTriangle,
  Loader2,
  ChevronRight,
  Copy,
  Check,
  RefreshCw,
  MessageCircle,
  Sparkles,
  ShoppingBag
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || '/api';

interface StoreShop {
  shopId: string;
  name: string;
  phone?: string;
  address?: string;
  upiId?: string;
}

interface StoreVariant {
  id?: string;
  name: string;
  unit?: string;
  sellingPrice: number;
  mrp?: number;
  stock?: number;
}

interface StoreProduct {
  id: string;
  name: string;
  category?: string;
  subcategory?: string;
  brand?: string;
  unit?: string;
  weight?: string;
  size?: string;
  sellingPrice: number;
  mrp?: number;
  discount?: number;
  stock?: number;
  isLoose?: boolean | number;
  imageUrl?: string;
  variants?: StoreVariant[];
}

interface CartEntry {
  key: string;
  productId: string;
  name: string;
  variantName: string | null;
  unit: string;
  price: number;
  mrp: number;
  qty: number;
  imageUrl?: string | null;
}

interface TrackedOrder {
  id: string;
  orderNumber: string;
  status: string;
  deliveryType: 'delivery' | 'pickup';
  paymentMethod: string;
  paymentStatus: string;
  items: Array<{ name: string; variantName?: string | null; qty: number; unit?: string; price: number; total: number }>;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  rejectionReason?: string | null;
  statusHistory?: Array<{ status: string; note?: string; at: string }>;
  createdAt: string;
  updatedAt: string;
}

const ORDER_STEPS = [
  { key: 'pending', label: 'Order Placed' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'packing', label: 'Packing' },
  { key: 'ready', label: 'Ready' },
  { key: 'out_for_delivery', label: 'On the Way' },
  { key: 'delivered', label: 'Delivered' }
];

const CUSTOMER_STORAGE_KEY = 'martgpt_customer_checkout_profile';
const LAST_ORDER_KEY = 'martgpt_customer_last_order';

function getCategoryEmoji(category?: string) {
  const c = String(category || '').toLowerCase();
  if (c.includes('dairy') || c.includes('milk')) return '🥛';
  if (c.includes('fruit') || c.includes('veg')) return '🥦';
  if (c.includes('snack') || c.includes('chip') || c.includes('biscuit')) return '🍪';
  if (c.includes('drink') || c.includes('juice') || c.includes('tea') || c.includes('coffee')) return '🧃';
  if (c.includes('oil') || c.includes('ghee')) return '🫙';
  if (c.includes('rice') || c.includes('dal') || c.includes('grain') || c.includes('atta')) return '🌾';
  if (c.includes('spice') || c.includes('masala')) return '🌶️';
  if (c.includes('personal') || c.includes('soap') || c.includes('shampoo')) return '🧴';
  if (c.includes('clean') || c.includes('home') || c.includes('detergent')) return '🧹';
  if (c.includes('protein') || c.includes('gym') || c.includes('fitness')) return '💪';
  return '🛒';
}

function getDiscountPct(price: number, mrp: number) {
  if (!Number.isFinite(mrp) || mrp <= price || mrp <= 0) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export default function CustomerStore() {
  const { shopId = '' } = useParams<{ shopId: string }>();

  const [shop, setShop] = useState<StoreShop | null>(null);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, number>>({});
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  // Checkout state (saved locally for quick repeat orders)
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi'>('cod');
  const [notes, setNotes] = useState('');
  const [placing, setPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Order confirmation & tracking
  const [placedOrder, setPlacedOrder] = useState<{ id: string; orderNumber: string; total: number; phone: string } | null>(null);
  const [copiedOrderNum, setCopiedOrderNum] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackOrderInput, setTrackOrderInput] = useState('');
  const [trackPhoneInput, setTrackPhoneInput] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedOrder, setTrackedOrder] = useState<TrackedOrder | null>(null);

  // Load saved customer profile & last order
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CUSTOMER_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.customerName) setCustomerName(parsed.customerName);
        if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
        if (parsed.address) setAddress(parsed.address);
        if (parsed.landmark) setLandmark(parsed.landmark);
      }
      const last = localStorage.getItem(`${LAST_ORDER_KEY}_${shopId}`);
      if (last) {
        const lo = JSON.parse(last);
        if (lo.orderNumber) setTrackOrderInput(lo.orderNumber);
        if (lo.phone) setTrackPhoneInput(lo.phone);
      }
    } catch {}
  }, [shopId]);

  const fetchCatalog = useCallback(async () => {
    if (!shopId) {
      setError('Invalid store link.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/customer-app/catalog/${encodeURIComponent(shopId)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not load store catalog.');
      }
      setShop(data.shop || { shopId, name: 'Kirana Store' });
      setProducts(Array.isArray(data.products) ? data.products : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to store. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const cat = String(p.category || 'Grocery').trim() || 'Grocery';
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return [
      { name: 'All', count: products.length },
      ...Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }))
    ];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const cat = String(p.category || 'Grocery').trim() || 'Grocery';
      if (selectedCategory !== 'All' && cat !== selectedCategory) return false;
      if (!q) return true;
      return `${p.name || ''} ${p.brand || ''} ${cat} ${p.subcategory || ''}`.toLowerCase().includes(q);
    });
  }, [products, selectedCategory, search]);

  const getActiveVariant = (p: StoreProduct): StoreVariant | null => {
    if (!Array.isArray(p.variants) || p.variants.length === 0) return null;
    const idx = selectedVariants[p.id] ?? 0;
    return p.variants[idx] || p.variants[0];
  };

  const getEntryKey = (productId: string, variantName: string | null) =>
    `${productId}__${variantName || 'base'}`;

  const getCartQty = (productId: string, variantName: string | null) => {
    const key = getEntryKey(productId, variantName);
    return cart.find((c) => c.key === key)?.qty || 0;
  };

  const addToCart = (p: StoreProduct) => {
    const v = getActiveVariant(p);
    const variantName = v ? v.name : null;
    const price = Number(v ? v.sellingPrice : p.sellingPrice) || 0;
    const mrp = Number(v?.mrp ?? p.mrp ?? price) || price;
    const unit = v?.unit || p.unit || p.weight || p.size || 'pcs';
    const key = getEntryKey(p.id, variantName);

    setCart((prev) => {
      const idx = prev.findIndex((it) => it.key === key);
      if (idx >= 0) {
        return prev.map((it, i) => (i === idx ? { ...it, qty: it.qty + 1 } : it));
      }
      return [
        ...prev,
        { key, productId: p.id, name: p.name, variantName, unit, price, mrp, qty: 1, imageUrl: p.imageUrl || null }
      ];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0)
    );
  };

  const cartItemCount = useMemo(() => cart.reduce((s, it) => s + it.qty, 0), [cart]);
  const cartSubtotal = useMemo(() => cart.reduce((s, it) => s + it.price * it.qty, 0), [cart]);
  const cartMrpTotal = useMemo(() => cart.reduce((s, it) => s + Math.max(it.mrp, it.price) * it.qty, 0), [cart]);
  const cartSavings = Math.max(0, cartMrpTotal - cartSubtotal);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (cart.length === 0) {
      setCheckoutError('Your cart is empty.');
      return;
    }
    const cleanPhone = customerPhone.replace(/\D/g, '').slice(-10);
    if (!customerName.trim()) {
      setCheckoutError('Please enter your name.');
      return;
    }
    if (cleanPhone.length < 10) {
      setCheckoutError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (deliveryType === 'delivery' && !address.trim()) {
      setCheckoutError('Please enter your delivery address.');
      return;
    }

    setPlacing(true);
    try {
      const res = await fetch(`${API_URL}/customer-app/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopId,
          customerName: customerName.trim(),
          customerPhone: cleanPhone,
          deliveryType,
          address: deliveryType === 'delivery' ? address.trim() : '',
          landmark: deliveryType === 'delivery' ? landmark.trim() : '',
          paymentMethod,
          notes: notes.trim(),
          items: cart.map((it) => ({
            productId: it.productId,
            name: it.name,
            variantName: it.variantName,
            unit: it.unit,
            qty: it.qty
          }))
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not place order. Please try again.');
      }

      try {
        localStorage.setItem(
          CUSTOMER_STORAGE_KEY,
          JSON.stringify({ customerName: customerName.trim(), customerPhone: cleanPhone, address: address.trim(), landmark: landmark.trim() })
        );
        localStorage.setItem(
          `${LAST_ORDER_KEY}_${shopId}`,
          JSON.stringify({ orderNumber: data.orderNumber, phone: cleanPhone })
        );
      } catch {}

      setPlacedOrder({
        id: data.id,
        orderNumber: data.orderNumber,
        total: Number(data.total || cartSubtotal),
        phone: cleanPhone
      });
      setTrackOrderInput(data.orderNumber);
      setTrackPhoneInput(cleanPhone);
      setCart([]);
      setCartOpen(false);
      setNotes('');
    } catch (err: any) {
      setCheckoutError(err?.message || 'Failed to place order.');
    } finally {
      setPlacing(false);
    }
  };

  const handleTrackOrder = async (e?: React.FormEvent, overrideNum?: string, overridePhone?: string) => {
    if (e) e.preventDefault();
    const orderKey = String(overrideNum ?? trackOrderInput).trim();
    const phoneDigits = String(overridePhone ?? trackPhoneInput).replace(/\D/g, '').slice(-10);
    setTrackError(null);

    if (!orderKey) {
      setTrackError('Please enter your Order Number.');
      return;
    }
    if (phoneDigits.length < 10) {
      setTrackError('Please enter your 10-digit mobile number.');
      return;
    }

    setTrackingLoading(true);
    try {
      const res = await fetch(
        `${API_URL}/customer-app/orders/${encodeURIComponent(orderKey)}?phone=${encodeURIComponent(phoneDigits)}`
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Order not found.');
      setTrackedOrder(data);
    } catch (err: any) {
      setTrackedOrder(null);
      setTrackError(err?.message || 'Could not fetch order status.');
    } finally {
      setTrackingLoading(false);
    }
  };

  const shopWhatsAppUrl = (orderNumber: string, total: number) => {
    const digits = String(shop?.phone || '').replace(/\D/g, '').slice(-10);
    if (digits.length < 10) return null;
    const msg = `Hi ${shop?.name || 'Store'}, I just placed online order *#${orderNumber}* for *₹${total.toFixed(2)}*. Please confirm!`;
    return `https://wa.me/91${digits}?text=${encodeURIComponent(msg)}`;
  };

  const activeStepIndex = trackedOrder
    ? ORDER_STEPS.findIndex((s) => s.key === trackedOrder.status)
    : -1;

  return (
    <div className="min-h-screen bg-[#F4F6FB] text-slate-900 pb-28">
      {/* Signature Blinkit Yellow-to-White Top Header */}
      <header className="sticky top-0 z-40 bg-white shadow-sm border-b border-slate-200">
        {/* Top Blinkit Yellow Bar */}
        <div className="bg-[#F8CB46] px-3 sm:px-6 py-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-[#0C831F] text-white flex items-center justify-center shadow-xs shrink-0">
                <ShoppingBag className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-black text-sm sm:text-base text-slate-950 truncate leading-tight">
                    {shop?.name || 'MartGPT Quick Store'}
                  </h1>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/80 text-[10px] font-black text-[#0C831F] shrink-0">
                    <Clock className="h-3 w-3" /> 15 mins
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-800 truncate flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {shop?.address || 'Fast local doorstep delivery & pickup'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTrackOpen(true);
                  setTrackError(null);
                  if (trackOrderInput && trackPhoneInput.length >= 10 && !trackedOrder) {
                    handleTrackOrder(undefined, trackOrderInput, trackPhoneInput);
                  }
                }}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-900 text-[11px] sm:text-xs font-extrabold border border-slate-900/10 shadow-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Package className="h-3.5 w-3.5 text-[#0C831F]" />
                <span>Track</span>
              </button>

              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096918] text-white text-xs font-black shadow-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShoppingCart className="h-4 w-4" />
                {cartItemCount > 0 ? (
                  <span className="tabular-nums">{cartItemCount} · ₹{cartSubtotal.toFixed(0)}</span>
                ) : (
                  <span className="hidden sm:inline">My Cart</span>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Sticky Search Bar */}
        <div className="px-3 sm:px-6 py-2.5 bg-white">
          <div className="max-w-7xl mx-auto relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder='Search "milk", "sugar", "oil", "biscuits"...'
              className="w-full h-10 pl-10 pr-9 rounded-xl bg-[#F4F6FB] border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/30 focus:border-[#0C831F]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Category Chips */}
        {!loading && categories.length > 1 && (
          <div className="border-t border-slate-100 bg-white px-3 sm:px-6 py-2">
            <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto no-scrollbar">
              {categories.map((cat) => {
                const active = selectedCategory === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setSelectedCategory(cat.name)}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition-all cursor-pointer shrink-0 inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#0C831F] text-white border-[#0C831F] shadow-xs'
                        : 'bg-[#F4F6FB] text-slate-700 border-slate-200 hover:border-[#0C831F]/40'
                    }`}
                  >
                    {cat.name !== 'All' && <span>{getCategoryEmoji(cat.name)}</span>}
                    <span>{cat.name}</span>
                    <span className={`text-[10px] font-bold ${active ? 'text-white/80' : 'text-slate-400'}`}>
                      {cat.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-4">
        {/* Blinkit-style Mini Promise Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#0C831F] to-emerald-600 text-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[#F8CB46] text-slate-950 flex items-center justify-center shrink-0">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm sm:text-base font-black leading-tight">Fresh groceries delivered in minutes</p>
              <p className="text-[11px] text-white/85 font-medium">Cash on Delivery or UPI • Instant confirmation from store</p>
            </div>
          </div>
          {shop?.phone && (
            <a
              href={`tel:${shop.phone}`}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Phone className="h-3.5 w-3.5" /> {shop.phone}
            </a>
          )}
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="h-60 rounded-2xl bg-white border border-slate-200 animate-pulse p-3 space-y-3">
                <div className="h-28 rounded-xl bg-slate-100" />
                <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-8 bg-slate-100 rounded-lg mt-2" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-white border border-rose-200 p-8 text-center space-y-3">
            <AlertTriangle className="h-10 w-10 text-rose-500 mx-auto" />
            <h2 className="text-base font-extrabold text-slate-900">Store unavailable right now</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">{error}</p>
            <button
              type="button"
              onClick={fetchCatalog}
              className="px-4 py-2 rounded-xl bg-[#0C831F] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Try Again
            </button>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center space-y-2">
            <p className="text-3xl">🔍</p>
            <h3 className="text-base font-extrabold text-slate-900">No items matched your search</h3>
            <p className="text-xs text-slate-500">Try searching something else or switch back to "All".</p>
            {(search || selectedCategory !== 'All') && (
              <button
                type="button"
                onClick={() => { setSearch(''); setSelectedCategory('All'); }}
                className="mt-2 px-4 py-1.5 rounded-xl bg-[#0C831F] text-white text-xs font-bold cursor-pointer"
              >
                Show All Products
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-black text-slate-800">
                {selectedCategory === 'All' ? 'All Products' : selectedCategory}{' '}
                <span className="text-slate-400 font-bold">({filteredProducts.length})</span>
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3.5">
              {filteredProducts.map((p) => {
                const v = getActiveVariant(p);
                const variantName = v ? v.name : null;
                const price = Number(v ? v.sellingPrice : p.sellingPrice) || 0;
                const mrp = Number(v?.mrp ?? p.mrp ?? price) || price;
                const offPct = getDiscountPct(price, mrp);
                const unitLabel = v?.name || p.weight || p.size || p.unit || '1 pc';
                const qty = getCartQty(p.id, variantName);
                const stockNum = v?.stock ?? p.stock;
                const outOfStock = typeof stockNum === 'number' && stockNum <= 0;

                return (
                  <div
                    key={p.id}
                    className="group bg-white rounded-2xl border border-slate-200/90 hover:border-[#0C831F]/40 hover:shadow-md transition-all flex flex-col overflow-hidden"
                  >
                    {/* Product Image Box */}
                    <div className="relative aspect-square bg-[#F8FAFC] flex items-center justify-center p-2.5 overflow-hidden">
                      {offPct > 0 && (
                        <span className="absolute top-1.5 left-1.5 z-10 px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[9px] font-black tracking-wide shadow-xs">
                          {offPct}% OFF
                        </span>
                      )}
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          loading="lazy"
                          className="h-full w-full object-contain group-hover:scale-105 transition-transform duration-200"
                        />
                      ) : (
                        <span className="text-4xl select-none">{getCategoryEmoji(p.category)}</span>
                      )}
                    </div>

                    {/* Product Details */}
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1 text-[10px] font-bold text-[#0C831F]">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 inline-flex items-center gap-0.5">
                            <Clock className="h-2.5 w-2.5" /> 15 min
                          </span>
                        </div>
                        <h3 className="text-xs font-extrabold text-slate-900 line-clamp-2 leading-snug min-h-[2rem]">
                          {p.name}
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-500">{unitLabel}</p>

                        {/* Variant Chips */}
                        {Array.isArray(p.variants) && p.variants.length > 1 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {p.variants.slice(0, 3).map((vr, idx) => {
                              const isSel = (selectedVariants[p.id] ?? 0) === idx;
                              return (
                                <button
                                  key={vr.id || idx}
                                  type="button"
                                  onClick={() => setSelectedVariants((prev) => ({ ...prev, [p.id]: idx }))}
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold border cursor-pointer ${
                                    isSel ? 'bg-[#0C831F] text-white border-[#0C831F]' : 'bg-white text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {vr.name}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Price & Blinkit ADD / Stepper */}
                      <div className="flex items-center justify-between gap-1.5 pt-1">
                        <div className="min-w-0 leading-tight">
                          <p className="text-sm font-black text-slate-950 tabular-nums">₹{price.toFixed(0)}</p>
                          {mrp > price && (
                            <p className="text-[10px] text-slate-400 line-through tabular-nums">₹{mrp.toFixed(0)}</p>
                          )}
                        </div>

                        {outOfStock ? (
                          <span className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-400 text-[10px] font-extrabold shrink-0">
                            Out of Stock
                          </span>
                        ) : qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => addToCart(p)}
                            className="h-8 px-3.5 rounded-lg bg-emerald-50/80 hover:bg-[#0C831F] text-[#0C831F] hover:text-white border border-[#0C831F] text-xs font-black tracking-wide transition-colors cursor-pointer shrink-0"
                          >
                            ADD
                          </button>
                        ) : (
                          <div className="h-8 rounded-lg bg-[#0C831F] text-white flex items-center shadow-xs shrink-0 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => updateCartQty(getEntryKey(p.id, variantName), -1)}
                              className="h-full px-2 hover:bg-[#096918] flex items-center justify-center cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="px-1.5 text-xs font-black tabular-nums min-w-[18px] text-center">{qty}</span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(getEntryKey(p.id, variantName), 1)}
                              className="h-full px-2 hover:bg-[#096918] flex items-center justify-center cursor-pointer"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>

      {/* Signature Blinkit Sticky Bottom Cart Bar */}
      {cartItemCount > 0 && !cartOpen && (
        <div className="fixed bottom-3 left-3 right-3 z-40 max-w-2xl mx-auto">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full rounded-2xl bg-[#0C831F] hover:bg-[#096918] text-white p-3.5 shadow-xl shadow-emerald-900/25 flex items-center justify-between gap-3 transition-transform active:scale-[0.99] cursor-pointer"
          >
            <div className="flex items-center gap-3 text-left">
              <div className="h-9 w-9 rounded-xl bg-white/15 flex items-center justify-center">
                <ShoppingCart className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-white/90 tabular-nums">
                  {cartItemCount} item{cartItemCount === 1 ? '' : 's'} {cartSavings > 0 ? `• Save ₹${cartSavings.toFixed(0)}` : ''}
                </p>
                <p className="text-base font-black leading-tight tabular-nums">₹{cartSubtotal.toFixed(2)}</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-sm font-black">
              View Cart <ChevronRight className="h-4 w-4" />
            </span>
          </button>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end" onClick={() => setCartOpen(false)}>
          <form
            onSubmit={handlePlaceOrder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#F4F6FB] h-full flex flex-col shadow-2xl"
          >
            <div className="p-4 bg-white border-b flex items-center justify-between">
              <div>
                <h2 className="text-base font-black text-slate-950">My Cart ({cartItemCount})</h2>
                <p className="text-[11px] font-semibold text-[#0C831F]">Delivery in 15 mins • {shop?.name}</p>
              </div>
              <button type="button" onClick={() => setCartOpen(false)} className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {cart.length === 0 ? (
                <div className="bg-white rounded-2xl p-8 text-center space-y-2 border">
                  <ShoppingCart className="h-10 w-10 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">Your cart is empty</p>
                  <p className="text-xs text-slate-400">Add groceries from the store to place your order.</p>
                </div>
              ) : (
                <>
                  {/* Savings Banner */}
                  {cartSavings > 0 && (
                    <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-xs font-extrabold text-blue-700 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 shrink-0" />
                      You are saving ₹{cartSavings.toFixed(0)} on this order!
                    </div>
                  )}

                  {/* Cart Items */}
                  <div className="bg-white rounded-2xl border divide-y overflow-hidden">
                    {cart.map((it) => (
                      <div key={it.key} className="p-3 flex items-center gap-3">
                        <div className="h-12 w-12 rounded-xl bg-slate-50 border flex items-center justify-center shrink-0 overflow-hidden">
                          {it.imageUrl ? (
                            <img src={it.imageUrl} alt={it.name} className="h-full w-full object-contain" />
                          ) : (
                            <span className="text-xl">🛒</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">{it.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {it.variantName || it.unit} • ₹{it.price.toFixed(0)}
                          </p>
                          <p className="text-xs font-black text-slate-950 tabular-nums mt-0.5">
                            ₹{(it.price * it.qty).toFixed(2)}
                          </p>
                        </div>
                        <div className="h-8 rounded-lg bg-[#0C831F] text-white flex items-center shrink-0 overflow-hidden">
                          <button type="button" onClick={() => updateCartQty(it.key, -1)} className="h-full px-2 hover:bg-[#096918] cursor-pointer">
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="px-2 text-xs font-black tabular-nums">{it.qty}</span>
                          <button type="button" onClick={() => updateCartQty(it.key, 1)} className="h-full px-2 hover:bg-[#096918] cursor-pointer">
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Checkout Form */}
                  <div className="bg-white rounded-2xl border p-3.5 space-y-3 text-xs">
                    <h3 className="text-xs font-black uppercase tracking-wide text-slate-500">Delivery &amp; Contact Details</h3>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDeliveryType('delivery')}
                        className={`py-2 px-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          deliveryType === 'delivery' ? 'bg-[#0C831F] text-white border-[#0C831F]' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        <Truck className="h-3.5 w-3.5" /> Home Delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeliveryType('pickup')}
                        className={`py-2 px-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          deliveryType === 'pickup' ? 'bg-[#0C831F] text-white border-[#0C831F]' : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        <Store className="h-3.5 w-3.5" /> Store Pickup
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Your Full Name *"
                        className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/30 font-medium"
                      />
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="10-Digit Mobile *"
                        className="h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/30 font-medium"
                      />
                    </div>

                    {deliveryType === 'delivery' && (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Full Delivery Address (House / Building / Street / Area) *"
                          className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/30 font-medium"
                        />
                        <input
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          placeholder="Landmark (Optional, e.g. Near Temple)"
                          className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/30 font-medium"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('cod')}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold cursor-pointer ${
                          paymentMethod === 'cod' ? 'bg-amber-50 border-[#F8CB46] text-slate-950 ring-1 ring-[#F8CB46]' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        💵 Cash on Delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('upi')}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold cursor-pointer ${
                          paymentMethod === 'upi' ? 'bg-emerald-50 border-[#0C831F] text-[#0C831F] ring-1 ring-[#0C831F]' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        📱 Pay by UPI
                      </button>
                    </div>

                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any instruction? (e.g. Call before arriving)"
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0C831F]/30 font-medium"
                    />
                  </div>

                  {/* Bill Details */}
                  <div className="bg-white rounded-2xl border p-3.5 space-y-1.5 text-xs tabular-nums">
                    <h3 className="text-xs font-black uppercase tracking-wide text-slate-500 pb-1">Bill Details</h3>
                    <div className="flex justify-between text-slate-600">
                      <span>Items Total</span>
                      <span>₹{cartSubtotal.toFixed(2)}</span>
                    </div>
                    {cartSavings > 0 && (
                      <div className="flex justify-between text-blue-600 font-bold">
                        <span>Total Savings</span>
                        <span>-₹{cartSavings.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery Charge</span>
                      <span className="text-[#0C831F] font-bold">FREE</span>
                    </div>
                    <div className="flex justify-between text-sm font-black text-slate-950 pt-1.5 border-t">
                      <span>Grand Total</span>
                      <span>₹{cartSubtotal.toFixed(2)}</span>
                    </div>
                  </div>

                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0" /> {checkoutError}
                    </div>
                  )}
                </>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-3.5 bg-white border-t">
                <button
                  type="submit"
                  disabled={placing}
                  className="w-full h-12 rounded-2xl bg-[#0C831F] hover:bg-[#096918] text-white font-black text-sm shadow-lg flex items-center justify-between px-4 cursor-pointer disabled:opacity-60"
                >
                  <span className="tabular-nums">₹{cartSubtotal.toFixed(2)} TOTAL</span>
                  <span className="inline-flex items-center gap-1.5">
                    {placing ? <><Loader2 className="h-4 w-4 animate-spin" /> Placing...</> : <>Place Order <ChevronRight className="h-4 w-4" /></>}
                  </span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Order Confirmed Modal */}
      {placedOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl">
            <div className="h-16 w-16 rounded-full bg-emerald-100 text-[#0C831F] flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-black text-slate-950">Order Placed! 🎉</h2>
              <p className="text-xs text-slate-500">Sent live to {shop?.name}. We will confirm shortly.</p>
            </div>
            <div className="rounded-2xl bg-[#F4F6FB] border p-3.5 space-y-1">
              <p className="text-[11px] font-bold uppercase text-slate-400">Order Number</p>
              <div className="flex items-center justify-center gap-2">
                <span className="font-mono text-lg font-black text-slate-950">#{placedOrder.orderNumber}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(placedOrder.orderNumber).catch(() => {});
                    setCopiedOrderNum(true);
                    setTimeout(() => setCopiedOrderNum(false), 2000);
                  }}
                  className="p-1.5 rounded-lg bg-white border hover:bg-slate-50 cursor-pointer"
                >
                  {copiedOrderNum ? <Check className="h-3.5 w-3.5 text-[#0C831F]" /> : <Copy className="h-3.5 w-3.5 text-slate-500" />}
                </button>
              </div>
              <p className="text-sm font-extrabold text-[#0C831F] tabular-nums">Total: ₹{placedOrder.total.toFixed(2)}</p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const num = placedOrder.orderNumber;
                  const ph = placedOrder.phone;
                  setPlacedOrder(null);
                  setTrackOpen(true);
                  handleTrackOrder(undefined, num, ph);
                }}
                className="w-full h-11 rounded-xl bg-[#0C831F] hover:bg-[#096918] text-white text-sm font-black cursor-pointer"
              >
                Track Order Live
              </button>
              {shopWhatsAppUrl(placedOrder.orderNumber, placedOrder.total) && (
                <a
                  href={shopWhatsAppUrl(placedOrder.orderNumber, placedOrder.total)!}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0C831F] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="h-4 w-4" /> Send Confirmation on WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => setPlacedOrder(null)}
                className="w-full h-9 text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Track Order Modal */}
      {trackOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setTrackOpen(false)}>
          <div className="bg-white rounded-3xl max-w-md w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b bg-[#F8CB46] flex items-center justify-between">
              <h2 className="text-base font-black text-slate-950 flex items-center gap-2">
                <Package className="h-5 w-5 text-[#0C831F]" /> Track Your Order
              </h2>
              <button type="button" onClick={() => setTrackOpen(false)} className="p-1.5 rounded-lg hover:bg-black/10">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              <form onSubmit={handleTrackOrder} className="space-y-2.5">
                <input
                  value={trackOrderInput}
                  onChange={(e) => setTrackOrderInput(e.target.value)}
                  placeholder="Order Number (e.g. ORD-20261229-XXXX)"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 font-mono font-bold"
                />
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={trackPhoneInput}
                    onChange={(e) => setTrackPhoneInput(e.target.value)}
                    placeholder="10-digit Mobile Number"
                    className="flex-1 h-9 px-3 rounded-xl border border-slate-200 bg-slate-50 font-medium"
                  />
                  <button
                    type="submit"
                    disabled={trackingLoading}
                    className="px-4 h-9 rounded-xl bg-[#0C831F] text-white font-black cursor-pointer disabled:opacity-60"
                  >
                    {trackingLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Check'}
                  </button>
                </div>
              </form>

              {trackError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{trackError}</div>
              )}

              {trackedOrder && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between bg-[#F4F6FB] p-3 rounded-xl border">
                    <div>
                      <p className="font-mono font-black text-sm text-slate-950">#{trackedOrder.orderNumber}</p>
                      <p className="text-[11px] text-slate-500">₹{Number(trackedOrder.total).toFixed(2)} • {trackedOrder.deliveryType === 'pickup' ? 'Pickup' : 'Delivery'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTrackOrder(undefined, trackedOrder.orderNumber, trackPhoneInput)}
                      className="p-1.5 rounded-lg bg-white border hover:bg-slate-50 cursor-pointer"
                      title="Refresh Status"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${trackingLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  {trackedOrder.status === 'cancelled' ? (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                      Order Cancelled {trackedOrder.rejectionReason ? `— ${trackedOrder.rejectionReason}` : ''}
                    </div>
                  ) : (
                    <div className="space-y-2.5 pl-2">
                      {ORDER_STEPS.map((step, i) => {
                        const done = activeStepIndex >= i;
                        const current = activeStepIndex === i;
                        return (
                          <div key={step.key} className="flex items-center gap-3">
                            <span
                              className={`h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                                done ? 'bg-[#0C831F] text-white' : 'bg-slate-100 text-slate-400 border'
                              } ${current ? 'ring-4 ring-emerald-100' : ''}`}
                            >
                              {done ? '✓' : i + 1}
                            </span>
                            <span className={`font-bold ${done ? 'text-slate-950' : 'text-slate-400'}`}>
                              {step.label}
                              {current && <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-100 text-[#0C831F] font-black">Current</span>}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="border rounded-xl divide-y overflow-hidden">
                    {trackedOrder.items.map((it, i) => (
                      <div key={i} className="px-3 py-2 flex justify-between">
                        <span className="font-medium text-slate-700">{it.name} × {it.qty}</span>
                        <span className="font-bold tabular-nums">₹{Number(it.total).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
