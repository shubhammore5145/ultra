import type { DamagedItem, StockMovement, SalesReturn, CashCounterClosing } from '../types';
import { parseAndValidateToken } from './tokenSecurity';
import { idbGet, idbSet, cacheProductsOffline, getCachedProductsOffline } from './storage';
import { getShopJson, setShopJson } from './shopStorage';

function isNetworkOfflineError(err: any): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err && typeof err.status === 'number') return false;
  return true;
}

// Use relative path for API so it works perfectly with Vite proxy or production
const API_URL = import.meta.env.VITE_API_URL || '/api';

// Helper to get token
const getToken = () => localStorage.getItem('auth_token');

const getShopId = () => {
  try {
    const raw = localStorage.getItem('auth_shop');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.shopId && parsed.shopId !== 'default') return parsed.shopId;
    }
  } catch (e) {}

  try {
    const rawUser = localStorage.getItem('auth_user');
    if (rawUser) {
      const parsedUser = JSON.parse(rawUser);
      if (parsedUser?.shopId && parsedUser.shopId !== 'default') return parsedUser.shopId;
    }
  } catch (e) {}

  const token = getToken();
  if (token) {
    const { valid, payload } = parseAndValidateToken(token);
    if (valid && payload?.shopId && payload.shopId !== 'default') return payload.shopId;
  }
  return null;
};

// ── LOCAL RECYCLE BIN STORAGE (OFFLINE & CLOUD BACKUP) ─────────
export interface RecycleBinItemStorage {
  products: any[];
  transactions: any[];
  customers: any[];
}

export const RECYCLE_BIN_STORAGE_KEY = 'martgpt_recycle_bin';

export function getLocalRecycleBin(shopId?: string): RecycleBinItemStorage {
  const sid = shopId || getShopId();
  if (!sid) return { products: [], transactions: [], customers: [] };
  const parsed = getShopJson<Partial<RecycleBinItemStorage> | null>(RECYCLE_BIN_STORAGE_KEY, null, sid);
  return {
    products: Array.isArray(parsed?.products) ? parsed!.products : [],
    transactions: Array.isArray(parsed?.transactions) ? parsed!.transactions : [],
    customers: Array.isArray(parsed?.customers) ? parsed!.customers : []
  };
}

export function saveLocalRecycleBin(data: RecycleBinItemStorage, shopId?: string) {
  const sid = shopId || getShopId();
  if (!sid) return;
  const capped: RecycleBinItemStorage = {
    products: Array.isArray(data.products) ? data.products.slice(0, 200) : [],
    transactions: Array.isArray(data.transactions) ? data.transactions.slice(0, 200) : [],
    customers: Array.isArray(data.customers) ? data.customers.slice(0, 200) : []
  };
  setShopJson(RECYCLE_BIN_STORAGE_KEY, capped, sid);
}

export function addLocalRecycleItem(type: 'product' | 'transaction' | 'customer', item: any) {
  if (!item || !item.id) return;
  const bin = getLocalRecycleBin();
  const deletedItem = {
    ...item,
    isDeleted: 1,
    deletedAt: item.deletedAt || new Date().toISOString()
  };
  if (type === 'product') {
    bin.products = [deletedItem, ...bin.products.filter(p => p.id !== item.id)];
  } else if (type === 'transaction') {
    bin.transactions = [deletedItem, ...bin.transactions.filter(t => t.id !== item.id)];
  } else if (type === 'customer') {
    bin.customers = [deletedItem, ...bin.customers.filter(c => c.id !== item.id)];
  }
  saveLocalRecycleBin(bin);
}

export function removeLocalRecycleItem(type: 'product' | 'transaction' | 'customer', id: string) {
  const bin = getLocalRecycleBin();
  if (type === 'product') bin.products = bin.products.filter(p => p.id !== id);
  else if (type === 'transaction') bin.transactions = bin.transactions.filter(t => t.id !== id);
  else if (type === 'customer') bin.customers = bin.customers.filter(c => c.id !== id);
  saveLocalRecycleBin(bin);
}

// Local Product Extended Metadata (Wholesale, Rack Location, Reorder Qty, Bulk Tiers)
export function getLocalProductMeta(shopId?: string): Record<string, any> {
  try {
    const raw = localStorage.getItem(`dmart_product_meta_${shopId || getShopId() || 'default'}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLocalProductMeta(productId: string, meta: any, shopId?: string) {
  try {
    const current = getLocalProductMeta(shopId);
    current[productId] = { ...(current[productId] || {}), ...meta };
    localStorage.setItem(`dmart_product_meta_${shopId || getShopId() || 'default'}`, JSON.stringify(current));
  } catch {}
}

export function getLocalDamagedGoods(shopId?: string): DamagedItem[] {
  try {
    const raw = localStorage.getItem(`dmart_damaged_${shopId || getShopId() || 'default'}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalDamagedGoods(items: DamagedItem[], shopId?: string) {
  try {
    const list = Array.isArray(items) ? items.slice(0, 500) : [];
    localStorage.setItem(`dmart_damaged_${shopId || getShopId() || 'default'}`, JSON.stringify(list));
  } catch {}
}

export function getLocalStockMovements(shopId?: string): StockMovement[] {
  try {
    const raw = localStorage.getItem(`dmart_movements_${shopId || getShopId() || 'default'}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function logStockMovement(movement: StockMovement, shopId?: string) {
  try {
    const list = getLocalStockMovements(shopId);
    list.unshift(movement);
    localStorage.setItem(`dmart_movements_${shopId || getShopId() || 'default'}`, JSON.stringify(list.slice(0, 500)));
  } catch {}
}

// ── SUPER ADMIN MASTER SEED DATA (16 REGISTERED SHOPS) ───────
export interface SuperAdminShopRecord {
  shopId: string;
  shopName: string;
  ownerName: string;
  phone: string;
  email: string;
  address?: string | null;
  gstNumber?: string | null;
  upiId?: string | null;
  plan: string;
  planExpiry: string | null;
  createdAt: string;
  productCount: number;
  userCount: number;
  transactionCount: number;
  totalSalesVolume: number;
  status?: string;
  subscriptionStatus?: string;
  daysRemaining?: number | null;
  formattedExpiry?: string;
}

export const INITIAL_SHOPS: SuperAdminShopRecord[] = [];

export function getLocalSalesReturns(shopId?: string): SalesReturn[] {
  try {
    const raw = localStorage.getItem(`dmart_returns_${shopId || getShopId() || 'default'}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalSalesReturn(ret: SalesReturn, shopId?: string) {
  try {
    const list = getLocalSalesReturns(shopId).filter((r) => r && r.id !== ret.id);
    list.unshift(ret);
    localStorage.setItem(`dmart_returns_${shopId || getShopId() || 'default'}`, JSON.stringify(list.slice(0, 500)));
  } catch {}
}

export function getLocalCashCounterClosings(shopId?: string): CashCounterClosing[] {
  try {
    const raw = localStorage.getItem(`dmart_shift_close_${shopId || getShopId() || 'default'}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalCashCounterClosing(closing: CashCounterClosing, shopId?: string) {
  try {
    const list = getLocalCashCounterClosings(shopId);
    list.unshift(closing);
    localStorage.setItem(`dmart_shift_close_${shopId || getShopId() || 'default'}`, JSON.stringify(list.slice(0, 365)));
  } catch {}
}

// Fast in-memory microcache (15s TTL) + in-flight request deduplication
let _productsCache: { data: any[]; timestamp: number; shopId: string | null } | null = null;
let _productsInFlight: { promise: Promise<any>; shopId: string | null } | null = null;
let _customersCache: { data: any[]; timestamp: number; shopId: string | null } | null = null;
let _customersInFlight: { promise: Promise<any>; shopId: string | null } | null = null;
// Tracks in-flight optimistic POS bills so Bill Store shows them even before the background POST finishes
const _inFlightTransactions = new Map<string, any>();

export function invalidateProductsCache() {
  _productsCache = null;
  _productsInFlight = null;
}

export function invalidateCustomersCache() {
  _customersCache = null;
  _customersInFlight = null;
}

// Generic Fetch Wrapper for MongoDB Atlas Backend
async function fetchAPI(endpoint: string, options: RequestInit & { timeoutMs?: number } = {}) {
  const token = getToken();
  const shopId = getShopId();
  const { timeoutMs = 15000, ...fetchOptions } = options;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...(shopId ? { 'x-shop-id': shopId } : {}),
    ...fetchOptions.headers,
  };

  const controller = !fetchOptions.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...fetchOptions,
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    throw new Error(
      isTimeout
        ? `Request timed out after ${Math.round(timeoutMs / 1000)}s — backend server may be waking up or not started. Please check backend & tap Retry.`
        : `Unable to reach backend server (${err?.message || 'Network Error'}). Please ensure the API server is running.`
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  let data: any = {};
  const text = await response.text();
  if (text && text.trim().length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`Unexpected response from server for ${endpoint}. Please ensure the backend API is running.`);
    }
  }

  if (!response.ok) {
    const rawMsg = data?.error || `API Request Failed with status ${response.status}`;
    const friendlyMsg =
      response.status === 404 && rawMsg === 'API route not found'
        ? 'API route not found — please restart your local backend server (`npm run dev`) or deploy the latest `backend/` code to Render.'
        : rawMsg;
    const err: any = new Error(friendlyMsg);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

// ── OFFLINE QUEUE & SYNC HELPERS (Strictly Shop-Scoped) ─────────
export function getOfflineQueue(shopId?: string): any[] {
  const sid = shopId || getShopId();
  if (!sid) return [];
  const list = getShopJson<any[]>('pos_offline_queue', [], sid);
  return Array.isArray(list) ? list.filter((it) => !it?.shopId || it.shopId === sid) : [];
}

export function saveOfflineQueue(queue: any[], shopId?: string) {
  const sid = shopId || getShopId();
  if (!sid) return;
  const scopedList = Array.isArray(queue) ? queue.map((it) => ({ ...it, shopId: it?.shopId || sid })) : [];
  setShopJson('pos_offline_queue', scopedList, sid);
  idbSet(`pos_offline_queue__${sid}`, scopedList).catch(() => {});
}

export async function syncOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const sid = getShopId();
  if (!sid) return { synced: 0, remaining: 0 };
  const queue = getOfflineQueue(sid);
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  let synced = 0;
  const remaining: any[] = [];

  for (const item of queue) {
    if (item?.shopId && item.shopId !== sid) continue;
    try {
      await fetchAPI('/transactions', {
        method: 'POST',
        body: JSON.stringify(item)
      });
      synced++;
    } catch (err) {
      console.warn('Could not sync offline transaction:', item.id, err);
      remaining.push(item);
    }
  }

  saveOfflineQueue(remaining, sid);
  return { synced, remaining: remaining.length };
}

// Auto-sync listener when browser reconnects
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    console.log('Internet connection restored. Syncing offline transactions...');
    syncOfflineQueue().catch(() => {});
  });
}

export const api = {
  auth: {
    login: (credentials: any) => fetchAPI('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),
    signup: (data: any) => fetchAPI('/auth/signup', { method: 'POST', body: JSON.stringify(data) }),
    firebaseSync: (data: any) => fetchAPI('/auth/firebase-sync', { method: 'POST', body: JSON.stringify(data) }),
    me: () => fetchAPI('/auth/me', { method: 'GET' })
  },
  products: {
    list: async () => {
      const now = Date.now();
      const shopId = getShopId();
      if (_productsCache && (now - _productsCache.timestamp < 15000) && _productsCache.shopId === shopId) {
        return _productsCache.data;
      }
      if (_productsInFlight && _productsInFlight.shopId === shopId) {
        return _productsInFlight.promise;
      }

      const promise = (async () => {
        let res: any;
        try {
          res = await fetchAPI('/products', { method: 'GET' });
        } catch (err) {
          if (isNetworkOfflineError(err)) {
            const cached = await getCachedProductsOffline(shopId || undefined);
            if (Array.isArray(cached) && cached.length > 0) return cached;
          }
          throw err;
        }
        if (!Array.isArray(res)) return res;
        const meta = getLocalProductMeta();
        const mapped = res.map((p: any) => {
          const m = meta[p.id];
          if (!m) return p;
          return {
            ...p,
            wholesalePrice: p.wholesalePrice ?? m.wholesalePrice ?? undefined,
            bulkMinQty: p.bulkMinQty ?? m.bulkMinQty ?? undefined,
            bulkPrice: p.bulkPrice ?? m.bulkPrice ?? undefined,
            rackLocation: p.rackLocation ?? m.rackLocation ?? undefined,
            reorderQty: p.reorderQty ?? m.reorderQty ?? undefined,
            maxStock: p.maxStock ?? m.maxStock ?? undefined,
          };
        });
        _productsCache = { data: mapped, timestamp: Date.now(), shopId };
        if (shopId && mapped.length > 0) {
          cacheProductsOffline(mapped, shopId).catch(() => {});
        }
        return mapped;
      })();

      _productsInFlight = { promise, shopId };
      try {
        return await promise;
      } finally {
        if (_productsInFlight?.promise === promise) _productsInFlight = null;
      }
    },
    create: (data: any) => {
      if (data?.id && ('bulkMinQty' in data || 'bulkPrice' in data || 'wholesalePrice' in data)) {
        saveLocalProductMeta(data.id, {
          wholesalePrice: data.wholesalePrice,
          bulkMinQty: data.bulkMinQty,
          bulkPrice: data.bulkPrice,
          rackLocation: data.rackLocation,
          reorderQty: data.reorderQty,
          maxStock: data.maxStock
        }, data.shopId);
      }
      invalidateProductsCache();
      return fetchAPI('/products', { method: 'POST', body: JSON.stringify(data) });
    },
    update: (id: string, data: any) => {
      if ('bulkMinQty' in data || 'bulkPrice' in data || 'wholesalePrice' in data) {
        saveLocalProductMeta(id, {
          wholesalePrice: data.wholesalePrice ?? null,
          bulkMinQty: data.bulkMinQty ?? null,
          bulkPrice: data.bulkPrice ?? null,
          rackLocation: data.rackLocation ?? null,
          reorderQty: data.reorderQty ?? null,
          maxStock: data.maxStock ?? null
        }, data.shopId);
      }
      invalidateProductsCache();
      return fetchAPI(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    },
    delete: async (id: string, itemData?: any) => {
      if (itemData) {
        addLocalRecycleItem('product', itemData);
      }
      invalidateProductsCache();
      return fetchAPI(`/products/${id}`, { method: 'DELETE' });
    },
    lookupBarcode: (barcode: string, categoryHint = '') =>
      fetchAPI(
        `/products/barcode-lookup/${encodeURIComponent(barcode.trim())}${categoryHint ? `?category=${encodeURIComponent(categoryHint)}` : ''}`,
        {
          method: 'GET',
          timeoutMs: 7500
        }
      ),
    externalSearch: (query: string, scope: 'all' | 'food' | 'gym' | 'beauty' | 'household' | 'pet' = 'all') =>
      fetchAPI(`/products/external-search?q=${encodeURIComponent(query.trim())}&scope=${encodeURIComponent(scope)}`, {
        method: 'GET',
        timeoutMs: 8500
      }),
    getSourcesStatus: () => fetchAPI('/products/sources-status', { method: 'GET' }),
    cacheImage: (imageUrl: string) =>
      fetchAPI('/products/cache-image', { method: 'POST', body: JSON.stringify({ imageUrl }), timeoutMs: 8000 }),
    createSqliteBackup: () => fetchAPI('/products/sqlite-backup', { method: 'POST' }),
    importFromSqlite: (payload: { base64Db?: string; useServerSqlite?: boolean }) =>
      fetchAPI('/products/import-sqlite', { method: 'POST', body: JSON.stringify(payload), timeoutMs: 20000 }),
    getHistory: (id: string) => fetchAPI(`/products/${encodeURIComponent(id)}/history`, { method: 'GET' }),
    bulkImport: async (items: any[], mode: 'skip_duplicates' | 'merge_metadata' = 'skip_duplicates') => {
      const res = await fetchAPI('/products/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ items, mode }),
        timeoutMs: 25000
      });
      invalidateProductsCache();
      return res;
    },
    mergeDuplicates: async (keepId: string, removeIds: string[], combineStock = true) => {
      const res = await fetchAPI('/products/merge-duplicates', {
        method: 'POST',
        body: JSON.stringify({ keepId, removeIds, combineStock }),
        timeoutMs: 15000
      });
      invalidateProductsCache();
      return res;
    }
  },
  customers: {
    list: async (params?: { phone?: string }) => {
      const sid = getShopId();
      const cacheKey = sid ? `customers_cache__${sid}` : null;
      if (!params?.phone && _customersCache && (Date.now() - _customersCache.timestamp < 15000) && _customersCache.shopId === sid) {
        return _customersCache.data;
      }
      if (!params?.phone && _customersInFlight && _customersInFlight.shopId === sid) {
        return _customersInFlight.promise;
      }

      const promise = (async () => {
        try {
          const res = await fetchAPI('/customers' + (params?.phone ? `?phone=${encodeURIComponent(params.phone)}` : ''), { method: 'GET' });
          if (!params?.phone && Array.isArray(res) && sid && cacheKey) {
            _customersCache = { data: res, timestamp: Date.now(), shopId: sid };
            idbSet(cacheKey, res).catch(() => {});
            setShopJson('pos_customers_cache', res, sid);
          }
          return res;
        } catch (err) {
          if (isNetworkOfflineError(err) && sid && cacheKey) {
            const cached = (await idbGet<any[]>(cacheKey)) || getShopJson<any[]>('pos_customers_cache', [], sid);
            if (Array.isArray(cached) && cached.length > 0) {
              if (params?.phone) {
                const target = String(params.phone).replace(/\D/g, '').slice(-10);
                return cached.filter((c) => String(c?.phone || '').replace(/\D/g, '').includes(target));
              }
              return cached;
            }
          }
          throw err;
        }
      })();

      if (!params?.phone) {
        _customersInFlight = { promise, shopId: sid };
      }
      try {
        return await promise;
      } finally {
        if (!params?.phone && _customersInFlight?.promise === promise) _customersInFlight = null;
      }
    },
    create: (data: any) => {
      invalidateCustomersCache();
      return fetchAPI('/customers', { method: 'POST', body: JSON.stringify(data) });
    },
    update: (id: string, data: any) => {
      invalidateCustomersCache();
      return fetchAPI(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    },
    delete: async (id: string, itemData?: any) => {
      if (itemData) {
        addLocalRecycleItem('customer', itemData);
      }
      invalidateCustomersCache();
      return fetchAPI(`/customers/${id}`, { method: 'DELETE' });
    },
    getLedger: (id: string) => fetchAPI(`/customers/${id}/ledger`, { method: 'GET' }),
    addFollowUp: (
      id: string,
      data: { channel: 'call' | 'whatsapp' | 'visit' | 'other'; note?: string; promisedDate?: string | null }
    ) => {
      invalidateCustomersCache();
      return fetchAPI(`/customers/${encodeURIComponent(id)}/followup`, { method: 'POST', body: JSON.stringify(data) });
    }
  },
  staff: {
    list: () => fetchAPI('/staff', { method: 'GET', timeoutMs: 45000 }),
    remove: (uid: string) => fetchAPI(`/staff/${uid}`, { method: 'DELETE', timeoutMs: 45000 }),
    updatePermissions: (uid: string, permissions: string[]) => 
      fetchAPI(`/staff/${uid}/permissions`, { method: 'PUT', body: JSON.stringify({ permissions }), timeoutMs: 45000 })
  },
  suppliers: {
    list: () => fetchAPI('/suppliers', { method: 'GET' }),
    create: (data: any) => fetchAPI('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
    update: (id: string, data: any) => fetchAPI(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    delete: (id: string) => fetchAPI(`/suppliers/${id}`, { method: 'DELETE' }),
    listPayments: (supplierId?: string) =>
      fetchAPI(`/suppliers/payments${supplierId ? `?supplierId=${encodeURIComponent(supplierId)}` : ''}`, { method: 'GET' }),
    recordPayment: (data: {
      supplierId: string;
      amount: number;
      paymentMethod?: 'Cash' | 'UPI' | 'Bank' | string;
      notes?: string;
      paymentDate?: string;
    }) => fetchAPI('/suppliers/payments', { method: 'POST', body: JSON.stringify(data) })
  },
  purchases: {
    list: () => fetchAPI('/purchases', { method: 'GET' }),
    create: (data: any) => fetchAPI('/purchases', { method: 'POST', body: JSON.stringify(data) })
  },
  transactions: {
    list: async (params?: { all?: boolean; month?: string; startDate?: string; endDate?: string; limit?: number }) => {
      let list: any[] = [];
      const sid = getShopId();
      const txCacheKey = sid ? `tx_cache__${sid}` : null;
      try {
        const queryParts: string[] = [];
        if (params?.all) queryParts.push('all=true');
        if (params?.month) queryParts.push(`month=${encodeURIComponent(params.month)}`);
        if (params?.startDate) queryParts.push(`startDate=${encodeURIComponent(params.startDate)}`);
        if (params?.endDate) queryParts.push(`endDate=${encodeURIComponent(params.endDate)}`);
        if (params?.limit) queryParts.push(`limit=${params.limit}`);
        const queryString = queryParts.length ? `?${queryParts.join('&')}` : '';

        const res = await fetchAPI(`/transactions${queryString}`, { method: 'GET' });
        if (Array.isArray(res)) {
          list = res;
          if (txCacheKey && !params?.month && !params?.startDate && !params?.endDate) {
            idbSet(txCacheKey, res.slice(0, 300)).catch(() => {});
          }
        }
      } catch (e) {
        console.warn('Failed to fetch server transactions, loading offline cache:', e);
        if (txCacheKey) {
          const cached = await idbGet<any[]>(txCacheKey).catch(() => null);
          if (Array.isArray(cached) && cached.length > 0) {
            list = [...cached];
          }
        }
      }
      // Always merge in-flight + pending offline bills from localStorage so they are immediately visible
      const offline = getOfflineQueue();
      const existingIds = new Set(list.map((t: any) => t.id));
      for (const item of _inFlightTransactions.values()) {
        if (item && item.id && (!item.shopId || item.shopId === sid) && !existingIds.has(item.id)) {
          list.unshift(item);
          existingIds.add(item.id);
        }
      }
      for (const item of offline) {
        if (item && item.id && !existingIds.has(item.id)) {
          list.unshift({ ...item, isOffline: true });
          existingIds.add(item.id);
        }
      }
      return list;
    },
    create: async (data: any) => {
      const sid = getShopId();
      const txId = data.id || ('tx_' + Date.now().toString(36));
      const createdAt = data.createdAt || new Date().toISOString();
      const trackedItem = {
        ...data,
        ...(sid ? { shopId: sid } : {}),
        id: txId,
        createdAt
      };
      _inFlightTransactions.set(txId, trackedItem);

      try {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          throw new Error('Offline');
        }
        const bodyStr = JSON.stringify(data);
        const res = await fetchAPI('/transactions', {
          method: 'POST',
          body: bodyStr,
          timeoutMs: 5000,
          keepalive: bodyStr.length < 60000
        });
        invalidateProductsCache();
        invalidateCustomersCache();
        return res;
      } catch (err: any) {
        console.warn('Network issue during checkout. Storing transaction in offline queue:', err.message);
        const queue = getOfflineQueue(sid || undefined);
        const offlineItem = {
          ...trackedItem,
          isOffline: true
        };
        if (!queue.some((q: any) => q?.id === offlineItem.id)) {
          queue.push(offlineItem);
          saveOfflineQueue(queue, sid || undefined);
        }
        return { success: true, data: offlineItem, offline: true };
      } finally {
        _inFlightTransactions.delete(txId);
      }
    },
    delete: async (id: string, permanent?: boolean, itemData?: any) => {
      if (itemData && !permanent) {
        addLocalRecycleItem('transaction', itemData);
      }
      return fetchAPI(`/transactions/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
    }
  },
  staffMembers: {
    list: () => fetchAPI('/staff-members', { method: 'GET', timeoutMs: 45000 }),
    create: (data: any) => fetchAPI('/staff-members', { method: 'POST', body: JSON.stringify(data), timeoutMs: 45000 }),
    update: (id: string, data: any) => fetchAPI(`/staff-members/${id}`, { method: 'PUT', body: JSON.stringify(data), timeoutMs: 45000 }),
    delete: (id: string) => fetchAPI(`/staff-members/${id}`, { method: 'DELETE', timeoutMs: 45000 })
  },
  staffAttendance: {
    list: (params?: { month?: string; date?: string; staffId?: string; mine?: boolean }) => {
      const q = new URLSearchParams(
        Object.entries(params || {})
          .filter(([, v]) => v !== undefined && v !== null)
          .map(([k, v]) => [k, String(v)])
      ).toString();
      return fetchAPI('/staff-attendance' + (q ? `?${q}` : ''), { method: 'GET', timeoutMs: 45000 });
    },
    mark: (records: any) => fetchAPI('/staff-attendance', { method: 'POST', body: JSON.stringify(records), timeoutMs: 45000 }),
    getConfig: () => fetchAPI('/staff-attendance/config', { method: 'GET', timeoutMs: 45000 }),
    saveConfig: (data: {
      latitude: number;
      longitude: number;
      radiusMeters?: number;
      addressLabel?: string;
      regenerateQr?: boolean;
    }) => fetchAPI('/staff-attendance/config', { method: 'PUT', body: JSON.stringify(data), timeoutMs: 45000 }),
    qrCheckin: (data: {
      qrCode: string;
      latitude: number;
      longitude: number;
      accuracy?: number | null;
      notes?: string;
    }) => fetchAPI('/staff-attendance/qr-checkin', { method: 'POST', body: JSON.stringify(data), timeoutMs: 45000 })
  },
  staffSalary: {
    list: (params?: { staffId?: string; monthYear?: string }) => {
      const q = new URLSearchParams(params as any).toString();
      return fetchAPI('/staff-salary-payments' + (q ? `?${q}` : ''), { method: 'GET', timeoutMs: 45000 });
    },
    create: (data: any) => fetchAPI('/staff-salary-payments', { method: 'POST', body: JSON.stringify(data), timeoutMs: 45000 }),
    delete: (id: string) => fetchAPI(`/staff-salary-payments/${id}`, { method: 'DELETE', timeoutMs: 45000 })
  },
  recycleBin: {
    list: async () => {
      let res: any = { products: [], transactions: [], customers: [] };
      try {
        res = await fetchAPI('/recycle-bin', { method: 'GET' });
      } catch (e) {
        console.warn('Backend recycle bin list call error, relying on local backup:', e);
      }
      const local = getLocalRecycleBin();
      const merge = (cloudList: any[] = [], localList: any[] = []) => {
        const map = new Map();
        [...(cloudList || []), ...(localList || [])].forEach(it => {
          if (it && it.id) map.set(it.id, it);
        });
        return Array.from(map.values()).sort((a: any, b: any) => {
          const tA = new Date(a.deletedAt || a.createdAt || 0).getTime();
          const tB = new Date(b.deletedAt || b.createdAt || 0).getTime();
          return tB - tA;
        });
      };
      return {
        products: merge(res?.products, local.products),
        transactions: merge(res?.transactions, local.transactions),
        customers: merge(res?.customers, local.customers)
      };
    },
    restore: async (type: 'product' | 'transaction' | 'customer', id: string) => {
      removeLocalRecycleItem(type, id);
      return fetchAPI('/recycle-bin/restore', { method: 'POST', body: JSON.stringify({ type, id }) });
    },
    purge: async (type: 'product' | 'transaction' | 'customer', id: string) => {
      removeLocalRecycleItem(type, id);
      return fetchAPI('/recycle-bin/purge', { method: 'POST', body: JSON.stringify({ type, id }) });
    },
    empty: async () => {
      saveLocalRecycleBin({ products: [], transactions: [], customers: [] });
      return fetchAPI('/recycle-bin/empty', { method: 'POST' });
    }
  },
  expenses: {
    list: async () => {
      const sid = getShopId();
      const key = sid ? `expenses_cache__${sid}` : null;
      try {
        const res = await fetchAPI('/expenses', { method: 'GET' });
        if (Array.isArray(res) && key) idbSet(key, res).catch(() => {});
        return res;
      } catch (err) {
        if (isNetworkOfflineError(err) && key) {
          const cached = await idbGet<any[]>(key).catch(() => null);
          if (Array.isArray(cached)) return cached;
        }
        throw err;
      }
    },
    create: (data: any) => fetchAPI('/expenses', { method: 'POST', body: JSON.stringify(data) }),
    delete: (id: string) => fetchAPI(`/expenses/${id}`, { method: 'DELETE' })
  },
  udhar: {
    list: async () => {
      const sid = getShopId();
      const key = sid ? `udhar_cache__${sid}` : null;
      try {
        const res = await fetchAPI('/udhar', { method: 'GET' });
        if (Array.isArray(res) && key) idbSet(key, res).catch(() => {});
        return res;
      } catch (err) {
        if (isNetworkOfflineError(err) && key) {
          const cached = await idbGet<any[]>(key).catch(() => null);
          if (Array.isArray(cached)) return cached;
        }
        throw err;
      }
    },
    create: (data: any) => {
      invalidateCustomersCache();
      return fetchAPI('/udhar', { method: 'POST', body: JSON.stringify(data) });
    }
  },
  shops: {
    update: (data: any) => fetchAPI('/shops', { method: 'PUT', body: JSON.stringify(data) }),
    upgradePlan: (data: { plan: string; planExpiry?: string; couponCode?: string }) => fetchAPI('/shops/plan', { method: 'PUT', body: JSON.stringify(data) })
  },
  shopBackup: {
    export: () => fetchAPI('/shop/backup', { method: 'GET', timeoutMs: 25000 }),
    restore: (backup: any) => fetchAPI('/shop/restore', { method: 'POST', body: JSON.stringify(backup), timeoutMs: 30000 }),
    getDriveConfig: () => fetchAPI('/shop/backup/gdrive/config', { method: 'GET', timeoutMs: 45000 }),
    saveDriveConfig: (data: {
      enabled: boolean;
      mode: 'apps_script' | 'service_account';
      time: string;
      folderName?: string;
      folderId?: string;
      webhookUrl?: string;
      webhookSecret?: string;
      serviceAccountJson?: string;
    }) => fetchAPI('/shop/backup/gdrive/config', { method: 'PUT', body: JSON.stringify(data), timeoutMs: 45000 }),
    runDriveBackupNow: () => fetchAPI('/shop/backup/gdrive/run', { method: 'POST', timeoutMs: 60000 })
  },
  coupons: {
    validate: (data: { code: string; planName: string; price: number }) => fetchAPI('/coupons/validate', { method: 'POST', body: JSON.stringify(data) })
  },
  notifications: {
    list: (unreadOnly?: boolean) => fetchAPI('/notifications' + (unreadOnly ? '?unreadOnly=true' : ''), { method: 'GET' }),
    markAsRead: (id: string) => fetchAPI(`/notifications/${id}/read`, { method: 'POST' }),
    markRead: (id: string) => fetchAPI(`/notifications/${id}/read`, { method: 'POST' }),
    markAllAsRead: () => fetchAPI('/notifications/read-all', { method: 'POST' }),
    markAllRead: () => fetchAPI('/notifications/read-all', { method: 'POST' })
  },
  orders: {
    list: (params?: { status?: string; search?: string; date?: string; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status && params.status !== 'all') qs.set('status', params.status);
      if (params?.search) qs.set('search', params.search);
      if (params?.date) qs.set('date', params.date);
      if (params?.limit) qs.set('limit', String(params.limit));
      const q = qs.toString();
      return fetchAPI('/orders' + (q ? `?${q}` : ''), { method: 'GET' });
    },
    get: (id: string) => fetchAPI(`/orders/${encodeURIComponent(id)}`, { method: 'GET' }),
    create: (data: any) => fetchAPI('/orders', { method: 'POST', body: JSON.stringify(data) }),
    updateStatus: (
      id: string,
      data: {
        status: string;
        note?: string;
        assignedStaffName?: string;
        rejectionReason?: string;
        paymentStatus?: string;
      }
    ) => fetchAPI(`/orders/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify(data) }),
    delete: (id: string) => fetchAPI(`/orders/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
  whatsapp: {
    status: async (shopId?: string) => {
      const sid = shopId || getShopId();
      return fetchAPI('/whatsapp/status' + (sid ? `?shopId=${encodeURIComponent(sid)}` : ''), { method: 'GET' });
    },
    start: (shopId?: string) => {
      const sid = shopId || getShopId();
      return fetchAPI('/whatsapp/start', { method: 'POST', body: JSON.stringify({ shopId: sid }) });
    },
    logout: async (shopId?: string) => {
      const sid = shopId || getShopId();
      try {
        return await fetchAPI('/whatsapp/logout', { method: 'POST', body: JSON.stringify({ shopId: sid }) });
      } catch {
        return { success: true };
      }
    },
    send: async (phone: string, message: string, shopId?: string) => {
      const sid = shopId || getShopId();
      return fetchAPI('/whatsapp/send', { method: 'POST', body: JSON.stringify({ phone, message, shopId: sid }) });
    },
    sendBill: async (phone: string, message: string, billNo?: string, shopId?: string) => {
      const sid = shopId || getShopId();
      return fetchAPI('/whatsapp/send-bill', { method: 'POST', body: JSON.stringify({ phone, message, billNo, shopId: sid }) });
    },
    sendBulkReminder: async (customers: any[], shopName?: string, shopId?: string) => {
      const sid = shopId || getShopId();
      return fetchAPI('/whatsapp/bulk-reminder', { method: 'POST', body: JSON.stringify({ customers, shopName, shopId: sid }) });
    },
    sendNightlySummary: async (data: { shopId?: string; targetPhone?: string; summaryText?: string }) => {
      return fetchAPI('/whatsapp/nightly-summary', { method: 'POST', body: JSON.stringify(data) });
    }
  },
  damagedGoods: {
    list: async (): Promise<DamagedItem[]> => {
      const localList = getLocalDamagedGoods();
      try {
        const serverList = await fetchAPI('/damaged-goods', { method: 'GET' });
        if (Array.isArray(serverList)) {
          const seen = new Set(serverList.map((d: any) => String(d.id || '')));
          const merged = [...serverList, ...localList.filter(d => d && d.id && !seen.has(String(d.id)))];
          merged.sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
          saveLocalDamagedGoods(merged);
          return merged;
        }
      } catch (err) {
        console.warn('Failed to fetch server damaged goods, falling back to local cache:', err);
      }
      return localList;
    },
    create: async (item: DamagedItem) => {
      try {
        const res = await fetchAPI('/damaged-goods', {
          method: 'POST',
          body: JSON.stringify(item)
        });
        const saved: DamagedItem = res?.item || item;
        const list = getLocalDamagedGoods().filter(d => d.id !== saved.id);
        list.unshift(saved);
        saveLocalDamagedGoods(list);
        return saved;
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const list = getLocalDamagedGoods();
          list.unshift(item);
          saveLocalDamagedGoods(list);
          return item;
        }
        throw err;
      }
    },
    delete: async (id: string) => {
      try {
        await fetchAPI(`/damaged-goods/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (err) {
        if (typeof navigator === 'undefined' || navigator.onLine) throw err;
      }
      const list = getLocalDamagedGoods().filter(d => d.id !== id);
      saveLocalDamagedGoods(list);
      return { success: true };
    }
  },
  stockMovements: {
    list: async (): Promise<StockMovement[]> => {
      const localList = getLocalStockMovements();
      try {
        const serverList = await fetchAPI('/stock-movements', { method: 'GET' });
        if (Array.isArray(serverList)) {
          const seen = new Set(serverList.map((m: any) => String(m.id || '')));
          const merged = [...serverList, ...localList.filter(m => m && m.id && !seen.has(String(m.id)))];
          merged.sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
          try {
            localStorage.setItem(`dmart_movements_${getShopId() || 'default'}`, JSON.stringify(merged.slice(0, 500)));
          } catch {}
          return merged;
        }
      } catch (err) {
        console.warn('Failed to fetch server stock movements, falling back to local cache:', err);
      }
      return localList;
    },
    log: async (m: StockMovement) => {
      logStockMovement(m);
      try {
        const res = await fetchAPI('/stock-movements', {
          method: 'POST',
          body: JSON.stringify(m)
        });
        return res?.movement || m;
      } catch (err) {
        console.warn('Stock movement cloud sync queued locally:', err);
        return m;
      }
    }
  },
  salesReturns: {
    list: async (originalBillId?: string): Promise<SalesReturn[]> => {
      const localList = getLocalSalesReturns();
      try {
        const query = originalBillId ? `?originalBillId=${encodeURIComponent(originalBillId)}` : '';
        const serverList = await fetchAPI(`/sales-returns${query}`, { method: 'GET' });
        if (Array.isArray(serverList)) {
          // Merge any legacy local-only returns by ID so historical returns still guard against duplicates
          const seenIds = new Set(serverList.map((r: any) => String(r.id || '')));
          const merged = [...serverList];
          for (const localRet of localList) {
            if (localRet && localRet.id && !seenIds.has(String(localRet.id))) {
              if (!originalBillId || localRet.originalBillId === originalBillId) {
                merged.push(localRet);
              }
            }
          }
          return merged.sort(
            (a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          );
        }
      } catch (err) {
        console.warn('Failed to fetch server sales returns, falling back to local cache:', err);
      }
      return originalBillId
        ? localList.filter((r) => r.originalBillId === originalBillId)
        : localList;
    },
    create: async (ret: SalesReturn) => {
      try {
        invalidateProductsCache();
        const res = await fetchAPI('/sales-returns', {
          method: 'POST',
          body: JSON.stringify(ret)
        });
        const record: SalesReturn = res?.returnRecord || ret;
        saveLocalSalesReturn(record);
        return {
          ...record,
          stockUpdates: Array.isArray(res?.stockUpdates) ? res.stockUpdates : [],
          stockRestocked: Boolean(res?.stockRestocked)
        };
      } catch (err: any) {
        // Offline fallback ONLY when device is offline; server 4xx validation (e.g. Already Returned) MUST throw
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          saveLocalSalesReturn(ret);
          return { ...ret, stockUpdates: [], stockRestocked: false, offline: true };
        }
        throw err;
      }
    }
  },
  cashCounter: {
    list: async (): Promise<CashCounterClosing[]> => {
      const localList = getLocalCashCounterClosings();
      try {
        const serverList = await fetchAPI('/cash-counter', { method: 'GET' });
        if (Array.isArray(serverList)) {
          const seen = new Set(serverList.map((c: any) => String(c.id || '')));
          const merged = [...serverList, ...localList.filter(c => c && c.id && !seen.has(String(c.id)))];
          merged.sort((a: any, b: any) => new Date(b.closedAt || 0).getTime() - new Date(a.closedAt || 0).getTime());
          return merged;
        }
      } catch (err) {
        console.warn('Failed to fetch server cash counter closings, using local cache:', err);
      }
      return localList;
    },
    closeShift: async (closing: CashCounterClosing) => {
      saveLocalCashCounterClosing(closing);
      try {
        const res = await fetchAPI('/cash-counter', {
          method: 'POST',
          body: JSON.stringify(closing)
        });
        return res?.closing || closing;
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return closing;
        }
        throw err;
      }
    }
  },
  superadmin: {
    getStats: async (key?: string) => {
      const masterKey = (key || sessionStorage.getItem('martgpt_superadmin_key') || '').trim();
      return fetchAPI('/superadmin/stats', {
        headers: masterKey ? { 'x-superadmin-key': masterKey } : {}
      });
    },
    getShops: async (key?: string) => {
      const masterKey = (key || sessionStorage.getItem('martgpt_superadmin_key') || '').trim();
      return fetchAPI('/superadmin/shops', {
        headers: masterKey ? { 'x-superadmin-key': masterKey } : {}
      });
    },
    updatePlan: async (
      shopId: string, 
      data: { plan: string; durationDays?: number | null; customExpiry?: string | null }, 
      key?: string
    ) => {
      const masterKey = (key || sessionStorage.getItem('martgpt_superadmin_key') || '').trim();
      return fetchAPI(`/superadmin/shops/${shopId}/plan`, {
        method: 'PUT',
        headers: masterKey ? { 'x-superadmin-key': masterKey } : {},
        body: JSON.stringify(data)
      });
    },
    deleteShop: async (shopId: string, key?: string) => {
      const masterKey = (key || sessionStorage.getItem('martgpt_superadmin_key') || '').trim();
      return fetchAPI(`/superadmin/shops/${shopId}`, {
        method: 'DELETE',
        headers: masterKey ? { 'x-superadmin-key': masterKey } : {}
      });
    },
    impersonate: async (shopId: string, key?: string) => {
      const masterKey = (key || sessionStorage.getItem('martgpt_superadmin_key') || '').trim();
      return fetchAPI(`/superadmin/impersonate/${shopId}`, {
        method: 'POST',
        headers: masterKey ? { 'x-superadmin-key': masterKey } : {}
      });
    },
    createShop: async (data: any, key?: string) => {
      const masterKey = (key || sessionStorage.getItem('martgpt_superadmin_key') || '').trim();
      return fetchAPI('/superadmin/shops', {
        method: 'POST',
        headers: masterKey ? { 'x-superadmin-key': masterKey } : {},
        body: JSON.stringify(data)
      });
    },
    updateShopDetails: async (shopId: string, data: any, key?: string) => {
      const masterKey = (key || sessionStorage.getItem('martgpt_superadmin_key') || '').trim();
      return fetchAPI(`/superadmin/shops/${shopId}`, {
        method: 'PUT',
        headers: masterKey ? { 'x-superadmin-key': masterKey } : {},
        body: JSON.stringify(data)
      });
    }
  },
  auditLogs: {
    list: (params?: { limit?: number; entityType?: string }) => {
      const sp = new URLSearchParams();
      if (params?.limit) sp.set('limit', String(params.limit));
      if (params?.entityType && params.entityType !== 'all') sp.set('entityType', params.entityType);
      const q = sp.toString();
      return fetchAPI(`/audit-logs${q ? `?${q}` : ''}`, { method: 'GET' });
    }
  },
  categories: {
    listCategories: () => fetchAPI('/categories', { method: 'GET' }),
    saveCategory: (data: { id?: string; name: string; subcategories?: string[] }) =>
      fetchAPI('/categories', { method: 'POST', body: JSON.stringify(data) }),
    deleteCategory: (id: string) => fetchAPI(`/categories/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }
};

