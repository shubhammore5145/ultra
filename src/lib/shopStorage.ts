/**
 * Strictly Shop-Scoped Browser Storage Helpers
 * Prevents cross-tenant cache leaks (products, customers, bills, GST, hardware,
 * offline queues, or Green API config) when multiple stores log in on the same browser.
 */

const LEGACY_UNSCOPED_KEYS = [
  'green_api_config',
  'pos_products_cache',
  'pos_customers_cache',
  'pos_last_bill',
  'martgpt_recycle_bin',
  'hardware_settings',
  'shop_gst_enabled',
  'pos_opening_cash',
  'pos_day_settlements',
  'martgpt_custom_categories',
  'pos_offline_queue'
];

export function resolveActiveShopId(explicitShopId?: string | null): string | null {
  if (explicitShopId && explicitShopId !== 'default' && explicitShopId !== 'null' && explicitShopId !== 'undefined') {
    return String(explicitShopId).trim();
  }
  if (typeof window === 'undefined') return null;

  try {
    const rawShop = localStorage.getItem('auth_shop');
    if (rawShop) {
      const parsed = JSON.parse(rawShop);
      if (parsed?.shopId && parsed.shopId !== 'default') {
        return String(parsed.shopId).trim();
      }
    }
  } catch {}

  try {
    const rawUser = localStorage.getItem('auth_user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed?.shopId && parsed.shopId !== 'default') {
        return String(parsed.shopId).trim();
      }
    }
  } catch {}

  return null;
}

export function shopStorageKey(baseKey: string, explicitShopId?: string | null): string | null {
  const sid = resolveActiveShopId(explicitShopId);
  if (!sid) return null;
  return `${baseKey}__${sid}`;
}

export function getShopJson<T = any>(baseKey: string, fallback: T, explicitShopId?: string | null): T {
  if (typeof window === 'undefined') return fallback;
  const key = shopStorageKey(baseKey, explicitShopId);
  if (!key) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setShopJson(baseKey: string, value: any, explicitShopId?: string | null): void {
  if (typeof window === 'undefined') return;
  const key = shopStorageKey(baseKey, explicitShopId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`Failed saving scoped key ${key}:`, err);
  }
}

export function removeShopKey(baseKey: string, explicitShopId?: string | null): void {
  if (typeof window === 'undefined') return;
  const key = shopStorageKey(baseKey, explicitShopId);
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {}
}

/**
 * Purges old global unscoped localStorage keys so a previous shop's data can never bleed into another store.
 */
export function clearLegacyUnscopedCaches(): void {
  if (typeof window === 'undefined') return;
  for (const k of LEGACY_UNSCOPED_KEYS) {
    try {
      localStorage.removeItem(k);
    } catch {}
  }
}

/**
 * Resolves whether GST is enabled strictly for the active shop.
 */
export function resolveShopGstEnabled(shopData?: any): boolean {
  const sid = resolveActiveShopId(shopData?.shopId);
  const explicitFlag = sid ? getShopJson<boolean | null>('shop_gst_enabled', null, sid) : null;
  if (typeof explicitFlag === 'boolean') return explicitFlag;

  if (typeof window !== 'undefined') {
    try {
      const rawShop = localStorage.getItem('auth_shop');
      if (rawShop) {
        const parsed = JSON.parse(rawShop);
        if ((!sid || parsed?.shopId === sid) && parsed?.settings && typeof parsed.settings.gstEnabled === 'boolean') {
          return parsed.settings.gstEnabled;
        }
      }
    } catch {}
  }

  if (shopData?.settings && typeof shopData.settings.gstEnabled === 'boolean') {
    return shopData.settings.gstEnabled;
  }
  return Boolean(shopData?.gstNumber && String(shopData.gstNumber).trim().length > 0);
}
