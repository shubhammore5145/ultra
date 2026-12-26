import { api } from './api';
import { findFMCGByBarcode, searchFMCGCatalog, type FMCGTemplate } from './fmcgCatalog';
import { getCachedProductsOffline, idbGet, idbSet } from './storage';
import type { Product } from '../types';

export interface ExternalProductCandidate {
  barcode: string;
  name: string;
  brand: string;
  manufacturer?: string;
  category: string;
  subcategory: string;
  description?: string;
  unit: string;
  weight: string;
  size?: string;
  packaging: string;
  imageUrl: string;
  mrp: number | null;
  source:
    | 'openfoodfacts'
    | 'openbeautyfacts'
    | 'openproductsfacts'
    | 'openpetfoodfacts'
    | 'nih_dsld'
    | 'gs1_datakart'
    | 'openfoodfacts_cache'
    | 'fmcg_catalog'
    | 'local_db'
    | string;
  sourceAttribution?: string;
  isVerified?: boolean;
}

export type BarcodeLookupStatus =
  | 'found_local'
  | 'found_external'
  | 'not_found'
  | 'invalid_barcode'
  | 'offline'
  | 'timeout'
  | 'rate_limited'
  | 'error';

export interface BarcodeLookupResult {
  status: BarcodeLookupStatus;
  product?: ExternalProductCandidate;
  existingProduct?: Product;
  message: string;
}

const memCache = new Map<string, { expiresAt: number; result: BarcodeLookupResult }>();
const inFlight = new Map<string, Promise<BarcodeLookupResult>>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export function validateBarcode(raw: string): string | null {
  const clean = String(raw || '').trim().replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(clean)) return null;
  return clean;
}

function mapFmcgTemplateToCandidate(tpl: FMCGTemplate, barcode: string): ExternalProductCandidate {
  return {
    barcode: tpl.barcode || barcode,
    name: tpl.name,
    brand: tpl.brand,
    category: tpl.category,
    subcategory: '',
    unit: tpl.unit || 'pcs',
    weight: '',
    packaging: '',
    imageUrl: '',
    mrp: tpl.mrp > 0 ? tpl.mrp : null,
    source: 'fmcg_catalog'
  };
}

function mapCategoryFromOff(rawCategories = '', rawTags: string[] = []): string {
  const text = `${rawCategories} ${(rawTags || []).join(' ')}`.toLowerCase();
  if (/milk|dairy|butter|cheese|paneer|yogurt|curd|ghee/.test(text)) return 'Dairy';
  if (/biscuit|cookie|snack|chip|crisp|namkeen|noodle|pasta|chocolate|candy|sweet/.test(text)) return 'Snacks';
  if (/beverage|drink|juice|tea|coffee|soda|cola|water|milkshake/.test(text)) return 'Beverages';
  if (/flour|atta|rice|dal|lentil|pulse|grain|cereal|wheat|sugar|salt|oats|poha/.test(text)) return 'Grains & Pulses';
  if (/spice|masala|condiment|sauce|ketchup|pickle|chutney|herb|pepper|turmeric/.test(text)) return 'Spices';
  if (/oil|sunflower|mustard oil|olive oil|cooking oil/.test(text)) return 'Edible Oils & Ghee';
  if (/bread|bakery|cake|rusk|bun|pastry/.test(text)) return 'Bakery';
  if (/soap|shampoo|toothpaste|tooth|cream|lotion|cosmetic|hygiene|personal care/.test(text)) return 'Personal Care';
  if (/detergent|cleaner|wash|dish|cleaning|home care/.test(text)) return 'Home Care';
  if (/baby|infant|diaper/.test(text)) return 'Baby Care';
  if (/nut|almond|cashew|raisin|dry fruit/.test(text)) return 'Dry Fruits & Nuts';
  if (/frozen|ice cream/.test(text)) return 'Frozen Food';
  return 'Other';
}

function parseWeightUnit(quantityStr = '', prodQty?: any, prodUnit?: any) {
  const qStr = String(quantityStr || '').trim();
  const raw = `${qStr} ${prodQty || ''}${prodUnit || ''}`.toLowerCase();
  let unit = 'pcs';
  if (/\bkg\b|\bkilogram/.test(raw)) unit = 'kg';
  else if (/\bgm\b|\bg\b|\bgram/.test(raw)) unit = 'gm';
  else if (/\bltr\b|\bl\b|\blitre|\bliter/.test(raw)) unit = 'ltr';
  else if (/\bml\b|\bmillilit/.test(raw)) unit = 'ml';
  else if (/\bpkt\b|\bpack|\bsachet|\bpouch/.test(raw)) unit = 'pkt';
  else if (/\bbox\b/.test(raw)) unit = 'box';
  const weight = qStr || (prodQty ? `${prodQty}${prodUnit ? ' ' + prodUnit : ''}` : '');
  return { unit, weight: weight.trim() };
}

async function fetchDirectOpenFoodFacts(barcode: string): Promise<ExternalProductCandidate | null> {
  const fields = 'code,product_name,product_name_en,generic_name,brands,categories,categories_tags,quantity,product_quantity,product_quantity_unit,packaging,image_front_url,image_url,image_small_url';
  const res = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${fields}`,
    { signal: AbortSignal.timeout(4500) }
  );
  if (res.status === 429) {
    const err = new Error('Open Food Facts rate limit exceeded');
    (err as any).code = 429;
    throw err;
  }
  if (res.status === 404 || !res.ok) return null;
  const json = await res.json();
  if (!json || json.status === 0 || !json.product) return null;
  const p = json.product;
  const name = String(p.product_name_en || p.product_name || p.generic_name || '').trim();
  const brand = String(p.brands || '').split(',')[0].trim();
  const { unit, weight } = parseWeightUnit(p.quantity, p.product_quantity, p.product_quantity_unit);
  const resolvedName = name || (brand ? `${brand} ${weight}`.trim() : '');
  if (!resolvedName) return null;
  const tags: string[] = Array.isArray(p.categories_tags) ? p.categories_tags : [];
  const lastTag = tags.length ? String(tags[tags.length - 1]).replace(/^en:/, '').replace(/-/g, ' ').trim() : '';
  return {
    barcode: String(p.code || barcode).trim(),
    name: resolvedName,
    brand,
    category: mapCategoryFromOff(p.categories || '', tags),
    subcategory: lastTag ? lastTag.replace(/\b\w/g, (c) => c.toUpperCase()) : '',
    unit,
    weight,
    packaging: String(p.packaging || '').trim(),
    imageUrl: String(p.image_front_url || p.image_url || p.image_small_url || '').trim(),
    mrp: null,
    source: 'openfoodfacts'
  };
}

/**
 * Smart multi-layer barcode lookup:
 * 1. Shop's local products (memory / IndexedDB) -> always offline-safe
 * 2. Local IndexedDB external cache (30 days)
 * 3. Built-in Indian FMCG offline catalog
 * 4. Backend cached Open Food Facts endpoint -> direct Open Food Facts fallback
 */
export async function lookupProductByBarcode(
  rawBarcode: string,
  options?: {
    localProducts?: Product[];
    shopId?: string;
    skipLocalShopCheck?: boolean;
    categoryHint?: string;
  }
): Promise<BarcodeLookupResult> {
  const barcode = validateBarcode(rawBarcode);
  if (!barcode) {
    return {
      status: 'invalid_barcode',
      message: 'Invalid barcode format. Enter 4 to 32 digits/letters.'
    };
  }

  // 1. Check existing shop local database first
  if (!options?.skipLocalShopCheck) {
    let shopProducts = options?.localProducts;
    if (!shopProducts && options?.shopId) {
      shopProducts = await getCachedProductsOffline(options.shopId);
    }
    if (Array.isArray(shopProducts) && shopProducts.length > 0) {
      const lower = barcode.toLowerCase();
      const localMatch = shopProducts.find(
        (p) =>
          (p.barcode && String(p.barcode).trim().toLowerCase() === lower) ||
          (p.shortCode && String(p.shortCode).trim().toLowerCase() === lower) ||
          (p.sku && String(p.sku).trim().toLowerCase() === lower)
      );
      if (localMatch) {
        return {
          status: 'found_local',
          existingProduct: localMatch,
          product: {
            barcode: localMatch.barcode || barcode,
            name: localMatch.name || '',
            brand: localMatch.brand || '',
            category: localMatch.category || '',
            subcategory: localMatch.subcategory || '',
            unit: localMatch.unit || 'pcs',
            weight: localMatch.weight || '',
            packaging: localMatch.packaging || '',
            imageUrl: localMatch.imageUrl || '',
            mrp: localMatch.mrp ?? null,
            source: 'local_db'
          },
          message: `Found in your store inventory: ${localMatch.name}`
        };
      }
    }
  }

  // 2. Check in-memory external lookup cache
  const memHit = memCache.get(barcode);
  if (memHit && memHit.expiresAt > Date.now()) {
    return memHit.result;
  }

  // 3. Check IndexedDB external cache (30d)
  const idbKey = `off_barcode_cache_v1_${barcode}`;
  const idbHit = await idbGet<{ cachedAt: number; result: BarcodeLookupResult }>(idbKey);
  if (idbHit && idbHit.cachedAt && Date.now() - idbHit.cachedAt < CACHE_TTL_MS && idbHit.result?.status === 'found_external') {
    memCache.set(barcode, { expiresAt: Date.now() + 1000 * 60 * 60, result: idbHit.result });
    return idbHit.result;
  }

  // 4. Built-in offline Indian FMCG catalog match
  const fmcgHit = findFMCGByBarcode(barcode);
  if (fmcgHit) {
    const res: BarcodeLookupResult = {
      status: 'found_external',
      product: mapFmcgTemplateToCandidate(fmcgHit, barcode),
      message: `Matched in Built-in Indian FMCG Catalog: ${fmcgHit.name}`
    };
    memCache.set(barcode, { expiresAt: Date.now() + 1000 * 60 * 60, result: res });
    return res;
  }

  // 5. Offline guard before network request
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'offline',
      message: 'Offline mode — product not saved locally yet. Enter details manually.'
    };
  }

  if (inFlight.has(barcode)) {
    return inFlight.get(barcode)!;
  }

  const job = (async (): Promise<BarcodeLookupResult> => {
    try {
      const apiRes = await api.products.lookupBarcode(barcode, options?.categoryHint || '');
      if (apiRes?.found && apiRes?.product) {
        if (apiRes.isExistingInShop) {
          return {
            status: 'found_local',
            existingProduct: apiRes.product,
            product: {
              ...apiRes.product,
              source: 'local_db'
            },
            message: `Found in your store database: ${apiRes.product.name}`
          };
        }

        const srcId = String(apiRes.source || apiRes.product.source || 'openfoodfacts');
        const candidate: ExternalProductCandidate = {
          barcode: apiRes.product.barcode || barcode,
          name: apiRes.product.name || '',
          brand: apiRes.product.brand || '',
          manufacturer: apiRes.product.manufacturer || apiRes.product.brand || '',
          category: apiRes.product.category || 'Other Retail Products',
          subcategory: apiRes.product.subcategory || '',
          description: apiRes.product.description || '',
          unit: apiRes.product.unit || 'pcs',
          weight: apiRes.product.weight || '',
          size: apiRes.product.size || '',
          packaging: apiRes.product.packaging || '',
          imageUrl: apiRes.product.imageUrl || '',
          mrp: apiRes.product.mrp ?? null,
          source: srcId,
          sourceAttribution: apiRes.product.sourceAttribution || '',
          isVerified: Boolean(apiRes.product.isVerified)
        };
        const sourceLabel =
          srcId === 'nih_dsld'
            ? 'NIH DSLD Gym Supplements'
            : srcId === 'openbeautyfacts'
            ? 'Open Beauty Facts'
            : srcId === 'openproductsfacts'
            ? 'Open Products Facts'
            : srcId === 'openpetfoodfacts'
            ? 'Open Pet Food Facts'
            : 'Open Food Facts';
        const result: BarcodeLookupResult = {
          status: 'found_external',
          product: candidate,
          message: `Fetched from ${sourceLabel}: ${candidate.name}`
        };
        memCache.set(barcode, { expiresAt: Date.now() + 1000 * 60 * 60, result });
        idbSet(idbKey, { cachedAt: Date.now(), result }).catch(() => {});
        return result;
      }
      return {
        status: 'not_found',
        message: 'Product not found across external databases. You can add it manually.'
      };
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (/404|not found/i.test(msg)) {
        return {
          status: 'not_found',
          message: 'Product not found in Open Food Facts. You can add it manually.'
        };
      }
      if (/429|rate limit/i.test(msg)) {
        return {
          status: 'rate_limited',
          message: 'Lookup rate limit reached. Wait a moment or enter details manually.'
        };
      }

      // Fallback directly to Open Food Facts v2 API if backend is unreachable/waking up while online
      if (typeof navigator === 'undefined' || navigator.onLine) {
        try {
          const direct = await fetchDirectOpenFoodFacts(barcode);
          if (direct) {
            const result: BarcodeLookupResult = {
              status: 'found_external',
              product: direct,
              message: `Fetched from Open Food Facts: ${direct.name}`
            };
            memCache.set(barcode, { expiresAt: Date.now() + 1000 * 60 * 60, result });
            idbSet(idbKey, { cachedAt: Date.now(), result }).catch(() => {});
            return result;
          }
          return {
            status: 'not_found',
            message: 'Product not found in Open Food Facts. Please add it manually.'
          };
        } catch (directErr: any) {
          if (directErr?.code === 429) {
            return {
              status: 'rate_limited',
              message: 'Open Food Facts rate limit exceeded. Please try again shortly.'
            };
          }
          if (directErr?.name === 'AbortError' || directErr?.name === 'TimeoutError') {
            return {
              status: 'timeout',
              message: 'Open Food Facts request timed out. Enter details manually.'
            };
          }
        }
      }

      if (/timeout|timed out/i.test(msg)) {
        return {
          status: 'timeout',
          message: 'Barcode lookup timed out. Continue with manual entry.'
        };
      }

      return {
        status: 'error',
        message: msg || 'External lookup failed. Enter product details manually.'
      };
    } finally {
      inFlight.delete(barcode);
    }
  })();

  inFlight.set(barcode, job);
  return job;
}

export type CatalogSearchScope = 'all' | 'food' | 'gym' | 'beauty' | 'household' | 'pet';

/**
 * Searches local shop inventory + offline FMCG catalog + multi-source online DBs
 * (Open Food Facts, NIH DSLD Gym Supplements, Open Beauty Facts, Open Products Facts, Open Pet Food Facts).
 */
export async function searchProductDatabaseCatalog(
  query: string,
  localProducts: Product[] = [],
  scope: CatalogSearchScope = 'all'
): Promise<{
  localMatches: Product[];
  fmcgMatches: ExternalProductCandidate[];
  offMatches: ExternalProductCandidate[];
  sourcesQueried?: string[];
  warning?: string;
}> {
  const q = query.trim();
  if (!q) {
    return { localMatches: [], fmcgMatches: [], offMatches: [] };
  }

  const lower = q.toLowerCase();
  const localMatches = localProducts
    .filter(
      (p) =>
        (p.name || '').toLowerCase().includes(lower) ||
        (p.brand || '').toLowerCase().includes(lower) ||
        (p.manufacturer || '').toLowerCase().includes(lower) ||
        (p.category || '').toLowerCase().includes(lower) ||
        (p.subcategory || '').toLowerCase().includes(lower) ||
        (p.sku || '').toLowerCase().includes(lower) ||
        (p.barcode || '').toLowerCase().includes(lower)
    )
    .slice(0, 12);

  const fmcgMatches = searchFMCGCatalog(q)
    .slice(0, 8)
    .map((t) => mapFmcgTemplateToCandidate(t, t.barcode || ''));

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      localMatches,
      fmcgMatches,
      offMatches: [],
      warning: 'Offline mode: showing local store & built-in Indian catalog matches only.'
    };
  }

  // If input looks like a barcode, run unified barcode lookup first
  const asBarcode = validateBarcode(q);
  if (asBarcode && /^\d{6,20}$/.test(asBarcode)) {
    const res = await lookupProductByBarcode(asBarcode, {
      localProducts,
      skipLocalShopCheck: true,
      categoryHint: scope === 'gym' ? 'Gym & Fitness' : ''
    });
    return {
      localMatches,
      fmcgMatches,
      offMatches: res.product && res.status === 'found_external' ? [res.product] : [],
      warning: res.status === 'not_found' || res.status === 'timeout' || res.status === 'rate_limited' ? res.message : undefined
    };
  }

  try {
    const ext = await api.products.externalSearch(q, scope);
    const items: ExternalProductCandidate[] = Array.isArray(ext?.items) ? ext.items : [];
    return {
      localMatches,
      fmcgMatches,
      offMatches: items,
      sourcesQueried: Array.isArray(ext?.sourcesQueried) ? ext.sourcesQueried : undefined,
      warning: ext?.error
    };
  } catch (err: any) {
    return {
      localMatches,
      fmcgMatches,
      offMatches: [],
      warning: err?.message || 'External databases unavailable right now.'
    };
  }
}
