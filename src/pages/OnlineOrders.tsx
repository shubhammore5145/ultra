import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShoppingBag,
  RefreshCw,
  Search,
  Plus,
  Phone,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  Package,
  Truck,
  Store,
  CreditCard,
  MessageCircle,
  Printer,
  Trash2,
  Copy,
  Check,
  Code2,
  X,
  AlertTriangle,
  Calendar,
  Eye,
  Loader2,
  ChevronRight,
  ExternalLink
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { OnlineOrder, OnlineOrderStatus, Product, Customer } from '../types';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

const STATUS_META: Record<
  OnlineOrderStatus,
  { label: string; bg: string; text: string; border: string; dot: string }
> = {
  pending: {
    label: 'Pending',
    bg: 'bg-amber-500/12',
    text: 'text-amber-700 dark:text-amber-300',
    border: 'border-amber-500/30',
    dot: 'bg-amber-500'
  },
  accepted: {
    label: 'Accepted',
    bg: 'bg-blue-500/12',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-500/30',
    dot: 'bg-blue-500'
  },
  packing: {
    label: 'Packing',
    bg: 'bg-indigo-500/12',
    text: 'text-indigo-700 dark:text-indigo-300',
    border: 'border-indigo-500/30',
    dot: 'bg-indigo-500'
  },
  ready: {
    label: 'Ready',
    bg: 'bg-cyan-500/12',
    text: 'text-cyan-700 dark:text-cyan-300',
    border: 'border-cyan-500/30',
    dot: 'bg-cyan-500'
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    bg: 'bg-purple-500/12',
    text: 'text-purple-700 dark:text-purple-300',
    border: 'border-purple-500/30',
    dot: 'bg-purple-500'
  },
  delivered: {
    label: 'Delivered',
    bg: 'bg-emerald-500/12',
    text: 'text-emerald-700 dark:text-emerald-300',
    border: 'border-emerald-500/30',
    dot: 'bg-emerald-500'
  },
  cancelled: {
    label: 'Cancelled',
    bg: 'bg-rose-500/12',
    text: 'text-rose-700 dark:text-rose-300',
    border: 'border-rose-500/30',
    dot: 'bg-rose-500'
  }
};

const FILTER_TABS: Array<{ key: 'all' | OnlineOrderStatus; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'packing', label: 'Packing' },
  { key: 'ready', label: 'Ready' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' }
];

const PAYMENT_LABELS: Record<string, string> = {
  cod: 'Cash on Delivery',
  upi: 'UPI',
  udhar: 'Udhar / Khata',
  online: 'Online Paid'
};

const CANCELLABLE_STATUSES: OnlineOrderStatus[] = ['pending', 'accepted', 'packing', 'ready', 'out_for_delivery'];
const RENDER_BACKEND_URL = 'https://mart-gpt-backend-oc1t.onrender.com';

function formatTimeAgo(iso: string) {
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function buildWhatsAppUrl(order: OnlineOrder, shopName: string) {
  const digits = String(order.customerPhone || '').replace(/\D/g, '').slice(-10);
  if (digits.length < 10) return '#';
  const statusLabel = STATUS_META[order.status]?.label || order.status;
  const text = `Hello ${order.customerName}, update on your ${shopName} order #${order.orderNumber}: Status is *${statusLabel}*. Total: ₹${Number(order.total).toFixed(2)}. Thank you!`;
  return `https://wa.me/91${digits}?text=${encodeURIComponent(text)}`;
}

function escapeHtml(raw: unknown) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function printOrderSlip(order: OnlineOrder, shopName: string) {
  const win = window.open('', '_blank', 'width=420,height=650');
  if (!win) return;
  const safeShop = escapeHtml(shopName);
  const safeOrderNum = escapeHtml(order.orderNumber);
  const itemsHtml = order.items
    .map(
      (it) => `
      <tr>
        <td style="padding:4px 0;">${escapeHtml(it.name)}${it.variantName ? ` (${escapeHtml(it.variantName)})` : ''}</td>
        <td style="text-align:center;">${escapeHtml(it.qty)} ${escapeHtml(it.unit || '')}</td>
        <td style="text-align:right;">₹${Number(it.total).toFixed(2)}</td>
      </tr>`
    )
    .join('');
  win.document.write(`
    <html>
      <head>
        <title>Order Slip #${safeOrderNum}</title>
        <style>
          body { font-family: monospace; width: 290px; margin: 12px auto; font-size: 12px; color: #111; }
          h2 { text-align: center; margin: 0 0 4px; font-size: 16px; }
          .sub { text-align: center; margin: 0 0 10px; font-size: 11px; color: #444; }
          hr { border: none; border-top: 1px dashed #333; margin: 8px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          .tot { font-size: 14px; font-weight: bold; }
        </style>
      </head>
      <body>
        <h2>${safeShop}</h2>
        <div class="sub">ONLINE ORDER SLIP • #${safeOrderNum}</div>
        <div><b>Status:</b> ${escapeHtml(STATUS_META[order.status]?.label || order.status)}</div>
        <div><b>Type:</b> ${order.deliveryType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}</div>
        <div><b>Time:</b> ${escapeHtml(new Date(order.createdAt).toLocaleString('en-IN'))}</div>
        <hr />
        <div><b>Customer:</b> ${escapeHtml(order.customerName)}</div>
        <div><b>Phone:</b> ${escapeHtml(order.customerPhone)}</div>
        ${order.address ? `<div><b>Address:</b> ${escapeHtml(order.address)}${order.landmark ? ` (${escapeHtml(order.landmark)})` : ''}</div>` : ''}
        ${order.notes ? `<div><b>Note:</b> ${escapeHtml(order.notes)}</div>` : ''}
        <hr />
        <table>
          <thead><tr><th style="text-align:left;">Item</th><th>Qty</th><th style="text-align:right;">Amt</th></tr></thead>
          <tbody>${itemsHtml}</tbody>
        </table>
        <hr />
        <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>₹${Number(order.subtotal).toFixed(2)}</span></div>
        ${order.discount > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Discount</span><span>-₹${Number(order.discount).toFixed(2)}</span></div>` : ''}
        ${order.deliveryFee > 0 ? `<div style="display:flex;justify-content:space-between;"><span>Delivery Fee</span><span>₹${Number(order.deliveryFee).toFixed(2)}</span></div>` : ''}
        <div class="tot" style="display:flex;justify-content:space-between;margin-top:4px;"><span>TOTAL</span><span>₹${Number(order.total).toFixed(2)}</span></div>
        <div style="margin-top:4px;"><b>Payment:</b> ${escapeHtml(PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod)} (${escapeHtml(order.paymentStatus.toUpperCase())})</div>
        <hr />
        <div class="sub">Thank you for shopping with us!</div>
        <script>window.print();</script>
      </body>
    </html>
  `);
  win.document.close();
}

interface NewOrderItemRow {
  productId?: string | null;
  name: string;
  qty: string;
  price: string;
  mrp?: number;
  unit: string;
}

export default function OnlineOrders() {
  const { userData, shopData } = useAuth();
  const isAdmin = userData?.role === 'admin';
  const shopName = shopData?.name || 'MartGPT Store';
  const shopId = shopData?.shopId || userData?.shopId || '';

  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({
    all: 0, pending: 0, accepted: 0, packing: 0, ready: 0, out_for_delivery: 0, delivered: 0, cancelled: 0
  });
  const [pendingAmount, setPendingAmount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeStatus, setActiveStatus] = useState<'all' | OnlineOrderStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<OnlineOrder | null>(null);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<OnlineOrder | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [cancelModalOrder, setCancelModalOrder] = useState<OnlineOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('Item out of stock');

  const [showApiGuide, setShowApiGuide] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Manual Order Modal + Real Catalog Pickers
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [shopCustomers, setShopCustomers] = useState<Customer[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [newOrder, setNewOrder] = useState({
    customerId: '',
    customerName: '',
    customerPhone: '',
    deliveryType: 'delivery' as 'delivery' | 'pickup',
    address: '',
    landmark: '',
    paymentMethod: 'cod' as 'cod' | 'upi' | 'udhar' | 'online',
    discount: '0',
    deliveryFee: '0',
    notes: ''
  });
  const [newItems, setNewItems] = useState<NewOrderItemRow[]>([]);

  useEffect(() => {
    if (!showCreateModal) return;
    if (catalogProducts.length === 0) {
      api.products.list().then((rows) => {
        if (Array.isArray(rows)) setCatalogProducts(rows);
      }).catch(() => {});
    }
    if (shopCustomers.length === 0) {
      api.customers.list().then((rows) => {
        if (Array.isArray(rows)) setShopCustomers(rows);
      }).catch(() => {});
    }
  }, [showCreateModal, catalogProducts.length, shopCustomers.length]);

  const matchingProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return catalogProducts.slice(0, 8);
    return catalogProducts
      .filter((p) => {
        const hay = `${p.name || ''} ${p.brand || ''} ${p.barcode || ''} ${p.category || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 8);
  }, [catalogProducts, productSearch]);

  const matchingCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return [];
    return shopCustomers
      .filter((c) => `${c.name || ''} ${c.phone || ''}`.toLowerCase().includes(q))
      .slice(0, 5);
  }, [shopCustomers, customerSearch]);

  const fetchOrders = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const res = await api.orders.list({
          status: activeStatus,
          search: searchTerm.trim() || undefined,
          date: dateFilter || undefined
        });
        setOrders(Array.isArray(res?.orders) ? res.orders : []);
        if (res?.counts) setCounts(res.counts);
        if (typeof res?.pendingAmount === 'number') setPendingAmount(res.pendingAmount);
        setLoadError(null);
      } catch (err: any) {
        const msg = err?.message || 'Could not load online orders.';
        setLoadError(msg);
        if (!silent) showToast('error', msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeStatus, searchTerm, dateFilter, showToast]
  );

  useEffect(() => {
    fetchOrders(false);
  }, [fetchOrders]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchOrders(true);
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  const handleStatusUpdate = async (
    order: OnlineOrder,
    nextStatus: OnlineOrderStatus,
    extra?: { rejectionReason?: string; note?: string; paymentStatus?: string }
  ) => {
    setUpdatingId(order.id);
    try {
      const updated = await api.orders.updateStatus(order.id, { status: nextStatus, ...extra });
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
      if (selectedOrder?.id === order.id) setSelectedOrder(updated);
      showToast('success', `Order #${order.orderNumber} marked as ${STATUS_META[nextStatus].label}.`);
      fetchOrders(true);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update order status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalOrder) return;
    const order = cancelModalOrder;
    setCancelModalOrder(null);
    await handleStatusUpdate(order, 'cancelled', {
      rejectionReason: cancelReason.trim() || 'Cancelled by store'
    });
    setCancelReason('Item out of stock');
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteOrder || !isAdmin) return;
    setDeleting(true);
    try {
      await api.orders.delete(confirmDeleteOrder.id);
      const removedNum = confirmDeleteOrder.orderNumber;
      if (selectedOrder?.id === confirmDeleteOrder.id) setSelectedOrder(null);
      setConfirmDeleteOrder(null);
      showToast('success', `Order #${removedNum} deleted.`);
      fetchOrders(true);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete order.');
    } finally {
      setDeleting(false);
    }
  };

  const addCatalogProductToOrder = (product: Product) => {
    setNewItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.productId && it.productId === product.id);
      if (existingIdx >= 0) {
        return prev.map((it, i) =>
          i === existingIdx ? { ...it, qty: String(Number(it.qty || 0) + 1) } : it
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          qty: '1',
          price: String(product.sellingPrice ?? product.mrp ?? ''),
          mrp: Number(product.mrp ?? product.sellingPrice ?? 0),
          unit: product.unit || 'pcs'
        }
      ];
    });
    setProductSearch('');
    setCreateError(null);
  };

  const newOrderSubtotal = useMemo(
    () =>
      newItems.reduce((sum, row) => {
        const q = Number(row.qty);
        const p = Number(row.price);
        if (!Number.isFinite(q) || !Number.isFinite(p) || q <= 0 || p < 0) return sum;
        return sum + q * p;
      }, 0),
    [newItems]
  );

  const newOrderTotal = useMemo(() => {
    const d = Math.max(0, Number(newOrder.discount) || 0);
    const f = newOrder.deliveryType === 'delivery' ? Math.max(0, Number(newOrder.deliveryFee) || 0) : 0;
    return Math.max(0, newOrderSubtotal - Math.min(d, newOrderSubtotal) + f);
  }, [newOrderSubtotal, newOrder.discount, newOrder.deliveryFee, newOrder.deliveryType]);

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const phoneDigits = newOrder.customerPhone.replace(/\D/g, '').slice(-10);
    if (!newOrder.customerName.trim()) {
      setCreateError('Please enter customer name.');
      return;
    }
    if (phoneDigits.length < 10) {
      setCreateError('Please enter a valid 10-digit customer mobile number.');
      return;
    }
    if (newOrder.deliveryType === 'delivery' && !newOrder.address.trim()) {
      setCreateError('Please enter delivery address (or switch to Store Pickup).');
      return;
    }
    if (newItems.length === 0) {
      setCreateError('Please add at least one product to the order.');
      return;
    }

    const validItems = [];
    for (let i = 0; i < newItems.length; i++) {
      const r = newItems[i];
      const name = r.name.trim();
      const qty = Number(r.qty);
      const priceStr = String(r.price ?? '').trim();
      const price = Number(priceStr);
      if (!name) {
        setCreateError(`Item #${i + 1}: Please enter a product name.`);
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        setCreateError(`"${name}": Please enter a valid quantity greater than 0.`);
        return;
      }
      if (priceStr === '' || !Number.isFinite(price) || price <= 0) {
        setCreateError(`"${name}": Please enter a valid price greater than ₹0.`);
        return;
      }
      validItems.push({
        productId: r.productId || null,
        name,
        qty,
        price,
        mrp: r.mrp ?? price,
        unit: r.unit.trim() || 'pcs'
      });
    }

    setCreating(true);
    try {
      const created = await api.orders.create({
        ...newOrder,
        discount: Number(newOrder.discount) || 0,
        deliveryFee: Number(newOrder.deliveryFee) || 0,
        items: validItems
      });
      setShowCreateModal(false);
      setNewOrder({
        customerId: '',
        customerName: '',
        customerPhone: '',
        deliveryType: 'delivery',
        address: '',
        landmark: '',
        paymentMethod: 'cod',
        discount: '0',
        deliveryFee: '0',
        notes: ''
      });
      setNewItems([]);
      setProductSearch('');
      setCustomerSearch('');
      showToast('success', `Order #${created.orderNumber} (₹${Number(created.total).toFixed(2)}) created!`);
      setActiveStatus('all');
      fetchOrders(true);
    } catch (err: any) {
      const msg = err?.message || 'Failed to save order.';
      setCreateError(msg);
      showToast('error', msg);
    } finally {
      setCreating(false);
    }
  };

  const apiBase = useMemo(() => {
    const raw = import.meta.env.VITE_API_URL;
    if (raw) return String(raw).replace(/\/api\/?$/, '');
    return RENDER_BACKEND_URL;
  }, []);

  const samplePayload = useMemo(
    () =>
      JSON.stringify(
        {
          shopId: shopId || 'YOUR_SHOP_ID',
          customerName: 'Rahul Patil',
          customerPhone: '9876543210',
          deliveryType: 'delivery',
          address: 'Main Road, Near Hanuman Mandir',
          paymentMethod: 'cod',
          notes: 'Call before arriving',
          items: [
            { productId: 'PRODUCT_ID_FROM_CATALOG', name: 'Sugar 1kg', qty: 2, unit: 'kg' }
          ]
        },
        null,
        2
      ),
    [shopId]
  );

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {}
  };

  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const customerStoreUrl = shopId ? `${window.location.origin}/store/${shopId}` : '';

  return (
    <div className="space-y-4 sm:space-y-5 pb-6">
      {/* Auto-dismissing Toast Banner (4s with progress bar) */}
      {toast && (
        <div
          className={`toast-pause-host fixed top-16 right-4 z-[90] max-w-sm rounded-xl border shadow-lg overflow-hidden animate-fadeIn ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-rose-600 text-white border-rose-500'
          }`}
        >
          <div className="px-4 py-2.5 flex items-center gap-2 text-xs font-bold">
            {toast.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
            <span className="flex-1">{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} className="opacity-80 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="toast-countdown-track">
            <div className="toast-countdown-fill" style={{ animationDuration: '4s' }} />
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-foreground flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShoppingBag className="h-5 w-5" />
            </span>
            Customer Online Orders
            {counts.pending > 0 && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500 text-white font-black animate-pulse">
                {counts.pending} New
              </span>
            )}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Live orders from your app — visible to both <strong>Admin &amp; Staff</strong>. Auto-refreshes every 30s.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {customerStoreUrl && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => copyText('storeUrl', customerStoreUrl)}
                className="text-xs font-bold gap-1.5 border-[#F8CB46] bg-[#F8CB46]/15 text-slate-900 dark:text-amber-200 hover:bg-[#F8CB46]/25"
              >
                {copiedKey === 'storeUrl' ? <><Check className="h-3.5 w-3.5 text-emerald-600" /> Link Copied</> : <><Copy className="h-3.5 w-3.5" /> Copy Store Link</>}
              </Button>
              <a
                href={customerStoreUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#F8CB46] hover:bg-amber-400 text-slate-950 text-xs font-extrabold shadow-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Blinkit Store
              </a>
            </>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => setShowApiGuide((p) => !p)} className="text-xs font-bold gap-1.5">
            <Code2 className="h-3.5 w-3.5 text-indigo-500" />
            {showApiGuide ? 'Hide App API' : 'Customer App API'}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => fetchOrders(true)} disabled={refreshing} className="text-xs font-bold gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => { setCreateError(null); setShowCreateModal(true); }}
            className="bg-[#0C831F] hover:bg-emerald-700 text-white text-xs font-bold gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" /> Log Order
          </Button>
        </div>
      </div>

      {/* Persistent Error Banner if backend fails or isn't deployed yet */}
      {loadError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Could not load Online Orders</p>
              <p className="mt-0.5">{loadError}</p>
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => fetchOrders(false)} className="h-7 text-xs shrink-0">
            Retry
          </Button>
        </div>
      )}

      {/* Collapsible Customer App API Integration Box */}
      {showApiGuide && (
        <div className="rounded-2xl border-2 border-indigo-500/25 bg-indigo-500/5 p-4 sm:p-5 space-y-3 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-foreground flex items-center gap-2">
                <Code2 className="h-4 w-4 text-indigo-600" /> Connect Your Customer / User App
              </h2>
              <p className="text-muted-foreground mt-0.5">
                Use these direct Render backend URLs inside your Customer App. Prices are verified server-side from your catalog when <code>productId</code> is passed.
              </p>
            </div>
            <button type="button" onClick={() => setShowApiGuide(false)} className="p-1 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl bg-background border p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground">Place Order (POST)</span>
                <button type="button" onClick={() => copyText('post', `${apiBase}/api/customer-app/orders`)} className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1">
                  {copiedKey === 'post' ? <><Check className="h-3 w-3" /> Copied</> : <><Copy className="h-3 w-3" /> Copy URL</>}
                </button>
              </div>
              <code className="block text-[11px] font-mono break-all text-muted-foreground">{apiBase}/api/customer-app/orders</code>
            </div>
            <div className="rounded-xl bg-background border p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-foreground">Browse Products Catalog (GET)</span>
                <button type="button" onClick={() => copyText('catalog', `${apiBase}/api/customer-app/catalog/${shopId}`)} className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1">
                  {copiedKey === 'catalog' ? <><Check className="h-3 w-3" /> Copied</> : <><Copy className="h-3 w-3" /> Copy URL</>}
                </button>
              </div>
              <code className="block text-[11px] font-mono break-all text-muted-foreground">{apiBase}/api/customer-app/catalog/{shopId || 'YOUR_SHOP_ID'}</code>
            </div>
          </div>

          <div className="rounded-xl bg-background border p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-foreground">Track Order Status (GET)</span>
              <button type="button" onClick={() => copyText('shopId', shopId)} className="text-[11px] font-bold text-emerald-600 hover:underline inline-flex items-center gap-1">
                {copiedKey === 'shopId' ? <><Check className="h-3 w-3" /> Shop ID Copied</> : <><Copy className="h-3 w-3" /> Copy Shop ID: {shopId}</>}
              </button>
            </div>
            <code className="block text-[11px] font-mono break-all text-muted-foreground">
              {apiBase}/api/customer-app/orders/&lt;ORDER_NUMBER_OR_ID&gt;?phone=&lt;10_DIGIT_PHONE&gt;
            </code>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground">Sample JSON Body (POST)</span>
              <button type="button" onClick={() => copyText('sample', samplePayload)} className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-1">
                {copiedKey === 'sample' ? <><Check className="h-3 w-3" /> Copied</> : <><Copy className="h-3 w-3" /> Copy JSON</>}
              </button>
            </div>
            <pre className="p-3 rounded-xl bg-slate-950 text-slate-100 text-[10px] font-mono overflow-x-auto max-h-40">{samplePayload}</pre>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border bg-card p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase text-muted-foreground">Pending Orders</p>
          <div className="flex items-baseline justify-between mt-1">
            <p className="text-2xl font-black text-amber-600 dark:text-amber-400 tabular-nums">{counts.pending || 0}</p>
            <span className="text-xs font-bold text-muted-foreground tabular-nums">₹{pendingAmount.toFixed(0)}</span>
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase text-muted-foreground">In Progress</p>
          <p className="text-2xl font-black text-blue-600 dark:text-blue-400 tabular-nums mt-1">
            {(counts.accepted || 0) + (counts.packing || 0) + (counts.ready || 0) + (counts.out_for_delivery || 0)}
          </p>
        </div>
        <div className="rounded-2xl border bg-card p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase text-muted-foreground">Delivered</p>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">{counts.delivered || 0}</p>
        </div>
        <div className="rounded-2xl border bg-card p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase text-muted-foreground">{dateFilter ? `Orders (${dateFilter})` : 'Total Orders'}</p>
          <p className="text-2xl font-black text-foreground tabular-nums mt-1">{counts.all || 0}</p>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {FILTER_TABS.map((tab) => {
          const isActive = activeStatus === tab.key;
          const cnt = counts[tab.key] || 0;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveStatus(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                isActive ? 'bg-primary text-primary-foreground border-primary shadow-sm' : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black tabular-nums ${isActive ? 'bg-white/25 text-white' : tab.key === 'pending' && cnt > 0 ? 'bg-amber-500 text-white' : 'bg-muted text-muted-foreground'}`}>
                {cnt}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Date Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search order #, customer name, phone, item or address..." className="pl-9 h-10 bg-card" />
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Calendar className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="pl-8 h-10 bg-card text-xs w-40" />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setDateFilter(dateFilter === todayKey ? '' : todayKey)} className={`h-10 text-xs font-bold ${dateFilter === todayKey ? 'border-primary text-primary' : ''}`}>
            {dateFilter === todayKey ? 'All Dates' : 'Today'}
          </Button>
        </div>
      </div>

      {/* Orders Grid */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-32 rounded-2xl skeleton-shimmer" />)}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card p-10 text-center space-y-3">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-foreground">No Online Orders Found</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {searchTerm || dateFilter || activeStatus !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'When customers place orders from your app, they will appear here instantly for both Admin and Staff.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button type="button" size="sm" onClick={() => { setCreateError(null); setShowCreateModal(true); }} className="bg-[#0C831F] hover:bg-emerald-700 text-white text-xs font-bold gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Log Order
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setShowApiGuide(true)} className="text-xs font-bold gap-1.5">
              <Code2 className="h-3.5 w-3.5" /> Customer App API
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {orders.map((order) => {
            const meta = STATUS_META[order.status] || STATUS_META.pending;
            const isBusy = updatingId === order.id;
            const canCancel = CANCELLABLE_STATUSES.includes(order.status);
            return (
              <div
                key={order.id}
                className={`rounded-2xl border bg-card p-4 space-y-3 transition-all hover:shadow-md ${
                  order.status === 'pending' ? 'border-amber-500/40 ring-1 ring-amber-500/15' : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-sm text-foreground">#{order.orderNumber}</span>
                      <span className={`inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${meta.bg} ${meta.text} ${meta.border}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dot} ${order.status === 'pending' ? 'animate-pulse' : ''}`} />
                        {meta.label}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground inline-flex items-center gap-1">
                        {order.deliveryType === 'pickup' ? <><Store className="h-3 w-3" /> Pickup</> : <><Truck className="h-3 w-3" /> Delivery</>}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5">
                      <Clock className="h-3 w-3" />
                      {formatTimeAgo(order.createdAt)} • {new Date(order.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      {order.assignedStaffName && <span className="text-foreground font-semibold">• By {order.assignedStaffName}</span>}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-black text-foreground tabular-nums">₹{Number(order.total).toFixed(2)}</p>
                    <p className="text-[10px] font-bold text-muted-foreground uppercase inline-flex items-center gap-1">
                      <CreditCard className="h-3 w-3" /> {PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-muted/40 border border-border/60 p-2.5 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-foreground">{order.customerName}</span>
                    <div className="flex items-center gap-2">
                      <a href={`tel:${order.customerPhone}`} className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-bold hover:underline">
                        <Phone className="h-3 w-3" /> {order.customerPhone}
                      </a>
                      <a href={buildWhatsAppUrl(order, shopName)} target="_blank" rel="noreferrer" title="Send WhatsApp update" className="p-1 rounded-md bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25">
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                  {order.address && (
                    <p className="text-[11px] text-muted-foreground flex items-start gap-1">
                      <MapPin className="h-3 w-3 shrink-0 mt-0.5 text-rose-500" />
                      <span>{order.address}{order.landmark ? ` (${order.landmark})` : ''}</span>
                    </p>
                  )}
                  {order.notes && <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">Note: {order.notes}</p>}
                  {Number(order.total) === 0 && (
                    <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> ₹0 order — check item prices or delete &amp; re-log
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">Items ({order.items.length})</p>
                  <div className="flex flex-wrap gap-1.5">
                    {order.items.slice(0, 4).map((it, idx) => (
                      <span key={idx} className="text-[11px] px-2 py-1 rounded-lg bg-background border font-medium text-foreground">
                        {it.name} <span className="font-black text-primary">×{it.qty}</span>
                      </span>
                    ))}
                    {order.items.length > 4 && (
                      <span className="text-[11px] px-2 py-1 rounded-lg bg-muted font-bold text-muted-foreground">+{order.items.length - 4} more</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {order.status === 'pending' && (
                      <Button type="button" size="sm" disabled={isBusy} onClick={() => handleStatusUpdate(order, 'accepted')} className="h-8 text-xs font-bold bg-[#0C831F] hover:bg-emerald-700 text-white gap-1">
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Accept
                      </Button>
                    )}
                    {order.status === 'accepted' && (
                      <Button type="button" size="sm" disabled={isBusy} onClick={() => handleStatusUpdate(order, 'packing')} className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1">
                        <Package className="h-3.5 w-3.5" /> Start Packing
                      </Button>
                    )}
                    {order.status === 'packing' && (
                      <Button type="button" size="sm" disabled={isBusy} onClick={() => handleStatusUpdate(order, 'ready')} className="h-8 text-xs font-bold bg-cyan-600 hover:bg-cyan-700 text-white gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Ready
                      </Button>
                    )}
                    {order.status === 'ready' && (
                      <Button type="button" size="sm" disabled={isBusy} onClick={() => handleStatusUpdate(order, order.deliveryType === 'pickup' ? 'delivered' : 'out_for_delivery')} className="h-8 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white gap-1">
                        <Truck className="h-3.5 w-3.5" /> {order.deliveryType === 'pickup' ? 'Mark Picked Up' : 'Out for Delivery'}
                      </Button>
                    )}
                    {order.status === 'out_for_delivery' && (
                      <Button type="button" size="sm" disabled={isBusy} onClick={() => handleStatusUpdate(order, 'delivered')} className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Delivered
                      </Button>
                    )}
                    {canCancel && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => { setCancelReason('Item out of stock'); setCancelModalOrder(order); }}
                        className="h-8 text-xs font-bold text-rose-600 border-rose-500/30 hover:bg-rose-500/10 gap-1"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    {isAdmin && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteOrder(order)}
                        title="Delete Order"
                        className="h-8 w-8 p-0 text-rose-600 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button type="button" size="sm" variant="ghost" onClick={() => printOrderSlip(order, shopName)} title="Print Order Slip" className="h-8 w-8 p-0">
                      <Printer className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setSelectedOrder(order)} className="h-8 text-xs font-bold gap-1">
                      <Eye className="h-3.5 w-3.5" /> Details <ChevronRight className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn" onClick={() => setSelectedOrder(null)}>
          <div className="bg-card border rounded-2xl shadow-2xl w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b flex items-center justify-between gap-2 bg-muted/30">
              <div>
                <h2 className="text-base font-extrabold text-foreground font-mono">Order #{selectedOrder.orderNumber}</h2>
                <p className="text-xs text-muted-foreground">
                  {new Date(selectedOrder.createdAt).toLocaleString('en-IN')} • Source: <strong className="capitalize">{selectedOrder.source.replace('_', ' ')}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-5 w-5" /></button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-1 rounded-full border font-extrabold uppercase text-[11px] ${STATUS_META[selectedOrder.status]?.bg} ${STATUS_META[selectedOrder.status]?.text} ${STATUS_META[selectedOrder.status]?.border}`}>
                  {STATUS_META[selectedOrder.status]?.label}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-muted font-bold text-foreground">{selectedOrder.deliveryType === 'pickup' ? 'Store Pickup' : 'Home Delivery'}</span>
                <span className="px-2.5 py-1 rounded-full bg-muted font-bold text-foreground">{PAYMENT_LABELS[selectedOrder.paymentMethod] || selectedOrder.paymentMethod} ({selectedOrder.paymentStatus.toUpperCase()})</span>
              </div>

              <div className="p-3 rounded-xl bg-muted/40 border space-y-1">
                <p className="font-bold text-sm text-foreground">{selectedOrder.customerName}</p>
                <p className="text-muted-foreground font-semibold">{selectedOrder.customerPhone}</p>
                {selectedOrder.address && <p className="text-muted-foreground">{selectedOrder.address}{selectedOrder.landmark ? ` (${selectedOrder.landmark})` : ''}</p>}
                {selectedOrder.notes && <p className="text-amber-700 dark:text-amber-300 font-semibold pt-1">Note: {selectedOrder.notes}</p>}
                {selectedOrder.rejectionReason && <p className="text-rose-600 font-semibold pt-1">Cancelled Reason: {selectedOrder.rejectionReason}</p>}
              </div>

              <div className="border rounded-xl overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-muted/50 text-[10px] uppercase text-muted-foreground">
                    <tr>
                      <th className="p-2.5">Product</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Price</th>
                      <th className="p-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {selectedOrder.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-semibold text-foreground">{it.name}{it.variantName ? <span className="text-muted-foreground font-normal"> ({it.variantName})</span> : null}</td>
                        <td className="p-2.5 text-center tabular-nums">{it.qty} {it.unit || ''}</td>
                        <td className="p-2.5 text-right tabular-nums">₹{Number(it.price).toFixed(2)}</td>
                        <td className="p-2.5 text-right font-bold tabular-nums">₹{Number(it.total).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="p-3 bg-muted/25 border-t space-y-1 tabular-nums">
                  <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>₹{Number(selectedOrder.subtotal).toFixed(2)}</span></div>
                  {selectedOrder.discount > 0 && <div className="flex justify-between text-emerald-600"><span>Discount</span><span>-₹{Number(selectedOrder.discount).toFixed(2)}</span></div>}
                  {selectedOrder.deliveryFee > 0 && <div className="flex justify-between text-muted-foreground"><span>Delivery Fee</span><span>₹{Number(selectedOrder.deliveryFee).toFixed(2)}</span></div>}
                  <div className="flex justify-between text-sm font-black text-foreground pt-1 border-t"><span>Grand Total</span><span>₹{Number(selectedOrder.total).toFixed(2)}</span></div>
                </div>
              </div>

              {Array.isArray(selectedOrder.statusHistory) && selectedOrder.statusHistory.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase text-muted-foreground">Order Timeline</h3>
                  <div className="space-y-2 pl-2 border-l-2 border-border">
                    {selectedOrder.statusHistory.map((h, i) => (
                      <div key={i} className="pl-3 relative">
                        <span className="absolute -left-[7px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                        <p className="font-bold text-foreground">{STATUS_META[h.status]?.label || h.status} <span className="text-muted-foreground font-normal">by {h.byName || 'User'} ({h.byRole || 'staff'})</span></p>
                        {h.note && <p className="text-muted-foreground">{h.note}</p>}
                        <p className="text-[10px] text-muted-foreground">{new Date(h.at).toLocaleString('en-IN')}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-3.5 border-t bg-muted/20 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => printOrderSlip(selectedOrder, shopName)} className="text-xs font-bold gap-1.5">
                  <Printer className="h-3.5 w-3.5" /> Print Slip
                </Button>
                <a href={buildWhatsAppUrl(selectedOrder, shopName)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
                  <MessageCircle className="h-3.5 w-3.5" /> WhatsApp Update
                </a>
              </div>
              {isAdmin && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDeleteOrder(selectedOrder)} className="text-xs font-bold text-rose-600 hover:bg-rose-500/10 gap-1">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* In-App Confirm Delete Modal (never blocked like window.confirm) */}
      {confirmDeleteOrder && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn" onClick={() => !deleting && setConfirmDeleteOrder(null)}>
          <div className="bg-card border rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-foreground">Delete Order?</h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Remove order <strong className="font-mono text-foreground">#{confirmDeleteOrder.orderNumber}</strong> ({confirmDeleteOrder.customerName} — ₹{Number(confirmDeleteOrder.total).toFixed(2)}) from active orders?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={deleting} onClick={() => setConfirmDeleteOrder(null)}>Keep Order</Button>
              <Button type="button" size="sm" disabled={deleting} onClick={handleConfirmDelete} className="bg-rose-600 hover:bg-rose-700 text-white font-bold">
                {deleting ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> Deleting...</> : 'Yes, Delete'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Cancel Order Modal (never blocked like window.prompt) */}
      {cancelModalOrder && (
        <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn" onClick={() => setCancelModalOrder(null)}>
          <form onSubmit={handleConfirmCancel} className="bg-card border rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="text-base font-extrabold text-foreground">Cancel Order #{cancelModalOrder.orderNumber}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Optional reason shown to customer &amp; saved in timeline.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g. Item out of stock" className="h-9 text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCancelModalOrder(null)}>Back</Button>
              <Button type="submit" size="sm" className="bg-rose-600 hover:bg-rose-700 text-white font-bold">Cancel Order</Button>
            </div>
          </form>
        </div>
      )}

      {/* Manual "+ Log Order" Modal with Real Catalog Product & Customer Pickers */}
      {showCreateModal && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn" onClick={() => setShowCreateModal(false)}>
          <form onSubmit={handleCreateManualOrder} className="bg-card border rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b flex items-center justify-between bg-muted/30">
              <div>
                <h2 className="text-base font-extrabold text-foreground">Log Customer Order</h2>
                <p className="text-[11px] text-muted-foreground">Pick real products from your store or add custom items.</p>
              </div>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"><X className="h-5 w-5" /></button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              {createError && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-bold flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> {createError}
                </div>
              )}

              {/* Quick Customer Search */}
              {shopCustomers.length > 0 && (
                <div className="space-y-1 relative">
                  <Label>Quick Pick Saved Customer (Optional)</Label>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} placeholder="Search saved customer by name or mobile..." className="pl-8 h-8 text-xs" />
                  </div>
                  {matchingCustomers.length > 0 && (
                    <div className="rounded-lg border bg-background shadow-md divide-y max-h-36 overflow-y-auto">
                      {matchingCustomers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setNewOrder((p) => ({
                              ...p,
                              customerId: c.id,
                              customerName: c.name || p.customerName,
                              customerPhone: c.phone || p.customerPhone,
                              address: c.address || p.address
                            }));
                            setCustomerSearch('');
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-muted flex items-center justify-between"
                        >
                          <span className="font-bold text-foreground">{c.name}</span>
                          <span className="text-muted-foreground font-mono">{c.phone}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Customer Name *</Label>
                  <Input value={newOrder.customerName} onChange={(e) => setNewOrder((p) => ({ ...p, customerName: e.target.value }))} placeholder="e.g. Rahul Patil" className="h-9" />
                </div>
                <div className="space-y-1">
                  <Label>Mobile Number *</Label>
                  <Input value={newOrder.customerPhone} onChange={(e) => setNewOrder((p) => ({ ...p, customerPhone: e.target.value }))} placeholder="10-digit mobile" className="h-9" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Delivery Type</Label>
                  <select value={newOrder.deliveryType} onChange={(e) => setNewOrder((p) => ({ ...p, deliveryType: e.target.value as 'delivery' | 'pickup' }))} className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-semibold">
                    <option value="delivery">Home Delivery</option>
                    <option value="pickup">Store Pickup</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Payment Method</Label>
                  <select value={newOrder.paymentMethod} onChange={(e) => setNewOrder((p) => ({ ...p, paymentMethod: e.target.value as 'cod' | 'upi' | 'udhar' | 'online' }))} className="w-full h-9 rounded-md border border-input bg-background px-2.5 text-xs font-semibold">
                    <option value="cod">Cash on Delivery</option>
                    <option value="upi">UPI</option>
                    <option value="udhar">Udhar / Khata</option>
                    <option value="online">Online Paid</option>
                  </select>
                </div>
              </div>

              {newOrder.deliveryType === 'delivery' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <Label>Delivery Address *</Label>
                    <Input value={newOrder.address} onChange={(e) => setNewOrder((p) => ({ ...p, address: e.target.value }))} placeholder="House / Street / Area" className="h-9" />
                  </div>
                  <div className="space-y-1">
                    <Label>Landmark</Label>
                    <Input value={newOrder.landmark} onChange={(e) => setNewOrder((p) => ({ ...p, landmark: e.target.value }))} placeholder="Near..." className="h-9" />
                  </div>
                </div>
              )}

              {/* Store Product Search Picker */}
              <div className="space-y-2 p-3 rounded-xl border bg-muted/25">
                <div className="flex items-center justify-between gap-2">
                  <Label className="font-extrabold">Add Products from Store Catalog</Label>
                  <button
                    type="button"
                    onClick={() => setNewItems((prev) => [...prev, { productId: null, name: '', qty: '1', price: '', unit: 'pcs' }])}
                    className="text-[11px] font-bold text-primary hover:underline"
                  >
                    + Custom Item
                  </button>
                </div>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder="Type product name (e.g. Amul, Sugar, Oil)..." className="pl-8 h-9 bg-background text-xs" />
                </div>
                {matchingProducts.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                    {matchingProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addCatalogProductToOrder(p)}
                        className="p-2 rounded-lg border bg-background hover:border-emerald-500/60 hover:bg-emerald-500/5 text-left flex items-center justify-between gap-2 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">{p.name}</p>
                          <p className="text-[10px] text-muted-foreground">{p.unit || 'pcs'} • Stock: {p.stock ?? 0}</p>
                        </div>
                        <span className="font-black text-emerald-600 shrink-0 tabular-nums">₹{Number(p.sellingPrice ?? 0).toFixed(0)} +</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Selected Items List */}
              <div className="space-y-2">
                <Label>Order Items ({newItems.length}) *</Label>
                {newItems.length === 0 ? (
                  <p className="text-center py-3 rounded-lg border border-dashed text-muted-foreground">
                    Tap a product above or click <strong>+ Custom Item</strong> to add items.
                  </p>
                ) : (
                  newItems.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                      <Input placeholder="Product name" value={row.name} onChange={(e) => setNewItems((prev) => prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))} className="col-span-5 h-8 text-xs" />
                      <Input type="number" step="any" min="0.01" placeholder="Qty" value={row.qty} onChange={(e) => setNewItems((prev) => prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r)))} className="col-span-2 h-8 text-xs" />
                      <Input placeholder="Unit" value={row.unit} onChange={(e) => setNewItems((prev) => prev.map((r, i) => (i === idx ? { ...r, unit: e.target.value } : r)))} className="col-span-2 h-8 text-xs" />
                      <Input type="number" step="any" min="0.01" placeholder="₹ *" value={row.price} onChange={(e) => setNewItems((prev) => prev.map((r, i) => (i === idx ? { ...r, price: e.target.value } : r)))} className="col-span-2 h-8 text-xs" />
                      <button type="button" onClick={() => setNewItems((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 flex items-center justify-center text-rose-500 hover:bg-rose-500/10 rounded h-8">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label>Discount (₹)</Label>
                  <Input type="number" min="0" step="any" value={newOrder.discount} onChange={(e) => setNewOrder((p) => ({ ...p, discount: e.target.value }))} className="h-9" />
                </div>
                {newOrder.deliveryType === 'delivery' && (
                  <div className="space-y-1">
                    <Label>Delivery Fee (₹)</Label>
                    <Input type="number" min="0" step="any" value={newOrder.deliveryFee} onChange={(e) => setNewOrder((p) => ({ ...p, deliveryFee: e.target.value }))} className="h-9" />
                  </div>
                )}
                <div className="space-y-1 col-span-2 sm:col-span-1">
                  <Label>Order Total</Label>
                  <div className="h-9 px-3 rounded-md bg-emerald-500/10 border border-emerald-500/30 flex items-center font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                    ₹{newOrderTotal.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <Label>Notes (Optional)</Label>
                <Input value={newOrder.notes} onChange={(e) => setNewOrder((p) => ({ ...p, notes: e.target.value }))} placeholder="Delivery instructions or customer note" className="h-9" />
              </div>
            </div>

            <div className="p-3.5 border-t bg-muted/20 flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowCreateModal(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={creating} className="bg-[#0C831F] hover:bg-emerald-700 text-white font-bold">
                {creating ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Saving...</> : `Save Order (₹${newOrderTotal.toFixed(2)})`}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
