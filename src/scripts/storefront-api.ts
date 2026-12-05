import {
  fallbackCatalog,
  fallbackProductByIdentity,
  type CatalogProduct,
  type CatalogVariant
} from '../data/catalog';

export type RuntimeConfig = {
  apiBase: string;
  storeId: string;
  storefrontKey: string;
};

export type CartLine = {
  key: string;
  productId: number;
  variantId: number;
  productName: string;
  variantLabel: string;
  price: number;
  image: string;
  quantity: number;
};

export type ShippingOption = {
  courierServiceId: number;
  warehouseUniqueId?: string;
  courierAggregatorCode?: string | null;
  name: string;
  cost: number;
  etd?: string;
  isCod?: boolean;
};

export type LocationChoice = {
  id: number;
  display: string;
  subdistrictName?: string;
  cityName?: string;
  provinceName?: string;
  postalCode?: string;
  postalCodes?: string[];
};

export type PaymentMethod = {
  code: string;
  name: string;
};

export type LiveCatalogResult = {
  catalog: CatalogProduct[];
  liveItemCount: number | null;
  liveProductCount: number;
  liveVariantCount: number;
};

export const cartStorageKey = 'arrijal-perfume-cart-v1';
export const guestTokenStorageKey = 'arrijal-scalev-guest-token-v1';

export function runtimeConfig(root: HTMLElement = document.body): RuntimeConfig {
  return {
    apiBase: root.dataset.apiBase || 'https://api.scalev.com',
    storeId: root.dataset.storeId || '',
    storefrontKey: root.dataset.storefrontKey || ''
  };
}

export function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

export function plainText(value: unknown, fallback = ''): string {
  const source = text(value);
  if (!source) return fallback;
  return source.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() || fallback;
}

export function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'string'
    ? Number(value.replace(/,/g, '').trim())
    : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function numericField(value: unknown): number | null {
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return numberValue(object.amount ?? object.value ?? object.price);
  }
  return numberValue(value);
}

export function imageUrl(value: unknown, fallback = '/favicon.svg'): string {
  if (typeof value !== 'string') return fallback;
  try {
    const url = new URL(value);
    const allowedHost = url.hostname === 'cdn.scalev.com'
      || url.hostname === 'cdn.scalev.id'
      || url.hostname.endsWith('.scalev.com')
      || url.hostname.endsWith('.scalev.id');
    return url.protocol === 'https:' && allowedHost ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

export function safeHttpUrl(value: unknown): string {
  const candidate = text(value);
  if (!candidate) return '';
  try {
    const url = new URL(candidate, window.location.origin);
    const sameOrigin = url.origin === window.location.origin;
    return sameOrigin || url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'kesalahan tidak diketahui';
}

export class StorefrontClient {
  readonly config: RuntimeConfig;
  private guestToken: string;

  constructor(config: RuntimeConfig) {
    this.config = config;
    this.guestToken = loadGuestToken();
  }

  private url(path: string): string {
    return `${this.config.apiBase.replace(/\/$/, '')}/v3/stores/${encodeURIComponent(this.config.storeId)}${path}`;
  }

  async fetch<T>(path: string, init: RequestInit = {}): Promise<{ data: T; response: Response }> {
    if (!this.config.storefrontKey || this.config.storefrontKey === 'sfpk_ganti_dengan_publishable_key') {
      throw new Error('Storefront API key belum diisi di konfigurasi website.');
    }
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    headers.set('X-Scalev-Storefront-Api-Key', this.config.storefrontKey);
    if (this.guestToken) headers.set('X-Scalev-Guest-Token', this.guestToken);
    if (init.body) headers.set('Content-Type', 'application/json');
    const response = await fetch(this.url(path), {
      ...init,
      credentials: 'omit',
      headers
    });
    this.rememberGuestToken(response);
    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('json') ? await response.json() : null;
    if (!response.ok) {
      const reason = errorTextFromPayload(payload) || `HTTP ${response.status}`;
      throw new Error(reason);
    }
    return { data: payload as T, response };
  }

  private rememberGuestToken(response: Response): void {
    const nextToken = response.headers.get('x-scalev-guest-token');
    if (!nextToken) return;
    this.guestToken = nextToken;
    try {
      localStorage.setItem(guestTokenStorageKey, nextToken);
    } catch {
      // In-memory continuity remains available for the current page.
    }
  }
}

function loadGuestToken(): string {
  try {
    return localStorage.getItem(guestTokenStorageKey) || '';
  } catch {
    return '';
  }
}

function errorTextFromPayload(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const object = payload as Record<string, unknown>;
  for (const key of ['message', 'detail', 'error']) {
    const value = text(object[key]);
    if (value) return value;
  }
  if (Array.isArray(object.errors)) {
    const messages = object.errors.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const row = item as Record<string, unknown>;
        return text(row.message ?? row.detail ?? row.error);
      }
      return '';
    }).filter(Boolean);
    if (messages.length) return messages.join(', ');
  }
  return '';
}

export function arrayFromEnvelope(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const object = value as Record<string, unknown>;
  const arrayKeys = [
    'data',
    'items',
    'products',
    'results',
    'options',
    'methods',
    'services',
    'shipping_options',
    'shippingOptions',
    'payment_methods',
    'paymentMethods',
    'locations'
  ];
  for (const key of arrayKeys) {
    const candidate = object[key];
    if (Array.isArray(candidate)) return candidate;
  }
  for (const key of ['data', 'result', 'payload']) {
    const candidate = object[key];
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      const nested = arrayFromEnvelope(candidate);
      if (nested.length) return nested;
    }
  }
  return [];
}

export function objectFromEnvelope(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const object = value as Record<string, unknown>;
  for (const key of ['summary', 'checkout_summary', 'result', 'payload', 'data']) {
    const candidate = object[key];
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      const nested = candidate as Record<string, unknown>;
      const nestedKeys = ['summary', 'checkout_summary', 'result', 'payload', 'data'];
      if (nestedKeys.some((nestedKey) => nestedKey in nested)) return objectFromEnvelope(nested);
      return nested;
    }
  }
  return object;
}

export function valuesFromEnvelope(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const object = value as Record<string, unknown>;
  const envelopeKeys = ['data', 'methods', 'payment_methods', 'paymentMethods', 'options', 'result', 'payload'];
  for (const key of envelopeKeys) {
    if (!(key in object)) continue;
    const candidate = object[key];
    if (Array.isArray(candidate)) return candidate;
    if (candidate && typeof candidate === 'object') return valuesFromEnvelope(candidate);
    return [];
  }
  const metadataKeys = new Set([
    'is_paginated',
    'has_next',
    'has_previous',
    'next_cursor',
    'previous_cursor',
    'nextCursor',
    'previousCursor',
    'total',
    'count',
    'meta',
    'pagination'
  ]);
  return Object.entries(object)
    .filter(([code]) => !metadataKeys.has(code))
    .map(([code, item]) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return { code, ...(item as Record<string, unknown>) };
      }
      return { code, name: item };
    });
}

function nextCursorFromEnvelope(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  const object = value as Record<string, unknown>;
  const direct = text(object.next_cursor ?? object.nextCursor);
  if (direct) return direct;
  for (const key of ['data', 'meta', 'pagination', 'page_info']) {
    const nested = object[key];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      const cursor = nextCursorFromEnvelope(nested);
      if (cursor) return cursor;
    }
  }
  return '';
}

function countFromEnvelope(value: unknown): number | null {
  const direct = numberValue(value);
  if (direct !== null) return direct;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const object = value as Record<string, unknown>;
  for (const key of ['count', 'total', 'item_count', 'items_count', 'total_count']) {
    const count = numberValue(object[key]);
    if (count !== null) return count;
  }
  for (const key of ['data', 'meta', 'pagination', 'page_info', 'result']) {
    const nested = object[key];
    const count = countFromEnvelope(nested);
    if (count !== null) return count;
  }
  return null;
}

function fallbackForProduct(raw: Record<string, unknown>): CatalogProduct | undefined {
  const nestedProduct = raw.product && typeof raw.product === 'object'
    ? raw.product as Record<string, unknown>
    : undefined;
  const rawId = numberValue(raw.product_id ?? nestedProduct?.id ?? raw.id);
  const rawSlug = text(raw.slug ?? nestedProduct?.slug);
  const rawName = text(
    raw.public_name
      ?? raw.product_name
      ?? raw.name
      ?? nestedProduct?.public_name
      ?? nestedProduct?.name
  );
  return fallbackProductByIdentity(rawId, rawSlug, rawName);
}

function variantLabel(item: Record<string, unknown>, fallback?: CatalogVariant): string {
  const optionValues = Array.isArray(item.option_values)
    ? item.option_values.map((value) => {
      if (value && typeof value === 'object') {
        const option = value as Record<string, unknown>;
        return text(option.value ?? option.name);
      }
      return text(value);
    }).filter(Boolean).join(' / ')
    : '';
  const rawName = text(
    item.option1_value
      ?? item.option_value
      ?? item.option
      ?? item.option1
      ?? optionValues
      ?? item.variant_name
      ?? item.fullname
      ?? item.name
  );
  const sizeMatch = rawName.match(/\b(30|50|100)\s*ml\b/i);
  return sizeMatch ? `${sizeMatch[1]} ml` : (fallback?.optionLabel || rawName || 'Varian');
}

function normalizeVariant(raw: unknown, fallback?: CatalogVariant): CatalogVariant | null {
  if (!raw || typeof raw !== 'object') return fallback || null;
  const item = raw as Record<string, unknown>;
  const id = numberValue(item.variant_id ?? item.id ?? item.uuid);
  if (id === null && !fallback) return null;
  const pricing = item.pricing && typeof item.pricing === 'object'
    ? item.pricing as Record<string, unknown>
    : undefined;
  const price = numericField(
    item.price
      ?? item.amount
      ?? item.price_value
      ?? item.sale_price
      ?? item.unit_price
      ?? item.variant_price
      ?? pricing?.price
      ?? pricing?.amount
  ) ?? fallback?.price;
  if (price === undefined || price === null) return fallback || null;
  const images = Array.isArray(item.images) ? item.images : [];
  const firstImage = images[0] && typeof images[0] === 'object'
    ? ((images[0] as Record<string, unknown>).url
      ?? (images[0] as Record<string, unknown>).src
      ?? (images[0] as Record<string, unknown>).image)
    : images[0];
  const label = variantLabel(item, fallback);
  return {
    id: id ?? fallback!.id,
    optionLabel: label,
    name: text(item.name ?? item.fullname ?? item.variant_name, fallback?.name || label),
    price,
    image: imageUrl(firstImage ?? item.image ?? item.image_url ?? fallback?.image)
  };
}

export function normalizeProduct(raw: unknown): CatalogProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const original = raw as Record<string, unknown>;
  const nestedProduct = original.product && typeof original.product === 'object'
    ? original.product as Record<string, unknown>
    : null;
  const item = nestedProduct ? { ...nestedProduct, ...original } : original;
  const explicitEntityType = text(original.entity_type ?? item.entity_type).toLowerCase();
  const hintedType = text(original.type).toLowerCase();
  const entityType = explicitEntityType || (['product', 'variant', 'bundle_price_option'].includes(hintedType) ? hintedType : '');
  if (entityType && !['product', 'variant'].includes(entityType)) return null;
  const fallback = fallbackForProduct(item);
  const id = numberValue(item.product_id ?? nestedProduct?.id ?? item.id) ?? fallback?.id;
  if (id === null || id === undefined) return null;
  const rawImages = Array.isArray(item.images) ? item.images : (item.image ? [item.image] : []);
  const images = rawImages.map((image) => {
    if (image && typeof image === 'object') {
      const imageObject = image as Record<string, unknown>;
      return imageUrl(imageObject.url ?? imageObject.src ?? imageObject.image);
    }
    return imageUrl(image);
  }).filter((image) => image !== '/favicon.svg');
  const rawVariants = Array.isArray(item.variants)
    ? item.variants
    : (Array.isArray(item.variant)
      ? item.variant
      : (Array.isArray(item.variant_pricings)
        ? item.variant_pricings
        : (Array.isArray(item.variant_list) ? item.variant_list : [])));
  const variants: CatalogVariant[] = rawVariants
    .map((variant, index): CatalogVariant | null => {
      const variantObject = variant && typeof variant === 'object' ? variant as Record<string, unknown> : {};
      const fallbackVariant = fallback?.variants.find((candidate) => variantLabel(variantObject) === candidate.optionLabel)
        || fallback?.variants[index];
      const normalized = normalizeVariant(variant, fallbackVariant);
      return normalized ? { ...normalized, livePrice: normalized.price } : null;
    })
    .filter((variant): variant is CatalogVariant => variant !== null);
  const directVariant = entityType === 'variant' ? normalizeVariant(item, fallback?.variants[0]) : null;
  const mergedVariants = variants.length
    ? variants
    : (directVariant ? [{ ...directVariant, livePrice: directVariant.price }] : (fallback?.variants || []));
  return {
    id,
    slug: text(item.slug ?? nestedProduct?.slug, fallback?.slug || `product-${id}`),
    name: text(item.public_name ?? item.product_name ?? nestedProduct?.public_name ?? nestedProduct?.name ?? item.name, fallback?.name || 'Produk Arrijal'),
    description: plainText(item.description ?? item.rich_description ?? nestedProduct?.description, fallback?.description || 'Produk Arrijal Perfume.'),
    images: images.length ? images : (fallback?.images || ['/favicon.svg']),
    variants: mergedVariants
  };
}

function mergeNormalizedProduct(existing: CatalogProduct, incoming: CatalogProduct): CatalogProduct {
  const variants = new Map<number, CatalogVariant>();
  [...existing.variants, ...incoming.variants].forEach((variant) => variants.set(variant.id, variant));
  return {
    ...existing,
    ...incoming,
    images: incoming.images.length ? incoming.images : existing.images,
    variants: [...variants.values()]
  };
}

function normalizeCatalog(payload: unknown): CatalogProduct[] {
  const products = new Map<number, CatalogProduct>();
  arrayFromEnvelope(payload).forEach((item) => {
    const product = normalizeProduct(item);
    if (!product) return;
    const existing = products.get(product.id);
    products.set(product.id, existing ? mergeNormalizedProduct(existing, product) : product);
  });
  return [...products.values()];
}

function collectPricingEntries(
  value: unknown,
  entries = new Map<number, number>(),
  hintedVariantId: number | null = null
): Map<number, number> {
  if (Array.isArray(value)) {
    value.forEach((item) => collectPricingEntries(item, entries));
    return entries;
  }
  if (value === null || value === undefined) return entries;
  if (typeof value !== 'object') {
    const price = numericField(value);
    if (hintedVariantId !== null && price !== null) entries.set(hintedVariantId, price);
    return entries;
  }
  const object = value as Record<string, unknown>;
  const variantId = numberValue(object.variant_id ?? object.variantId ?? object.id) ?? hintedVariantId;
  const price = numericField(
    object.price
      ?? object.amount
      ?? object.price_value
      ?? object.sale_price
      ?? object.unit_price
      ?? object.variant_price
      ?? object.value
  );
  if (variantId !== null && price !== null) entries.set(variantId, price);
  const handledKeys = new Set([
    'variant_id', 'variantId', 'id', 'price', 'amount', 'price_value',
    'sale_price', 'unit_price', 'variant_price', 'value'
  ]);
  Object.entries(object).forEach(([key, child]) => {
    if (handledKeys.has(key)) return;
    collectPricingEntries(child, entries, numberValue(key));
  });
  return entries;
}

export async function applyLivePricing(client: StorefrontClient, products: CatalogProduct[]): Promise<CatalogProduct[]> {
  const variantIds = [...new Set(products.flatMap((product) => product.variants.map((variant) => variant.id)))];
  if (!variantIds.length) throw new Error('Tidak ada ID varian untuk diverifikasi.');
  const queries = [
    variantIds.map((id) => `ids=${encodeURIComponent(String(id))}`).join('&'),
    `ids=${encodeURIComponent(variantIds.join(','))}`
  ];
  const prices = new Map<number, number>();
  let lastError: unknown = null;
  for (const query of queries) {
    try {
      const { data } = await client.fetch<unknown>(`/public/variants/pricing?${query}`);
      const candidate = collectPricingEntries(data);
      candidate.forEach((price, id) => prices.set(id, price));
      if (variantIds.every((id) => prices.has(id))) break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!prices.size && lastError) throw lastError;
  const missing = variantIds.filter((id) => !prices.has(id));
  if (missing.length) throw new Error(`Harga live belum tersedia untuk ${missing.length} varian.`);
  return products.map((product) => ({
    ...product,
    variants: product.variants.map((variant) => ({
      ...variant,
      price: prices.get(variant.id) as number,
      livePrice: prices.get(variant.id) as number
    }))
  }));
}

export async function loadLiveProduct(client: StorefrontClient, slug: string): Promise<CatalogProduct> {
  const { data } = await client.fetch<unknown>(`/public/products/${encodeURIComponent(slug)}`);
  const product = normalizeProduct(data);
  if (!product || product.slug !== slug || !product.variants.length) {
    throw new Error('Detail produk live tidak memiliki varian lengkap.');
  }
  return product;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(concurrency, 1), items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function loadLiveCatalog(client: StorefrontClient): Promise<LiveCatalogResult> {
  try {
    await client.fetch<unknown>('/public/cart');
  } catch {
    // Guest-cart setup must not block a catalog read.
  }
  let liveItemCount: number | null = null;
  try {
    const countResponse = await client.fetch<unknown>('/public/items/count');
    liveItemCount = countFromEnvelope(countResponse.data);
  } catch {
    liveItemCount = null;
  }
  const firstPage = await client.fetch<unknown>('/public/items');
  const rawItems = [...arrayFromEnvelope(firstPage.data)];
  let nextCursor = nextCursorFromEnvelope(firstPage.data);
  let page = 0;
  while (nextCursor && page < 20) {
    const nextPage = await client.fetch<unknown>(`/public/items?next_cursor=${encodeURIComponent(nextCursor)}`);
    const pageItems = arrayFromEnvelope(nextPage.data);
    if (!pageItems.length) break;
    rawItems.push(...pageItems);
    const next = nextCursorFromEnvelope(nextPage.data);
    if (!next || next === nextCursor) break;
    nextCursor = next;
    page += 1;
  }
  const summaries = normalizeCatalog(rawItems);
  if (!summaries.length) throw new Error('Katalog live kosong atau bentuk respons belum dikenali.');
  const detailed = await mapWithConcurrency(summaries, 3, async (summary) => {
    const detail = await loadLiveProduct(client, summary.slug);
    if (detail.id !== summary.id) throw new Error(`Identitas produk ${summary.slug} tidak cocok.`);
    return mergeNormalizedProduct(summary, detail);
  });
  const catalog = await applyLivePricing(client, detailed);
  return {
    catalog,
    liveItemCount,
    liveProductCount: catalog.length,
    liveVariantCount: catalog.reduce((total, product) => total + product.variants.length, 0)
  };
}

export function loadCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(cartStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((line): line is CartLine => {
      if (!line || typeof line !== 'object') return false;
      const item = line as Partial<CartLine>;
      return typeof item.key === 'string'
        && Number.isInteger(item.productId)
        && Number.isInteger(item.variantId)
        && typeof item.productName === 'string'
        && typeof item.variantLabel === 'string'
        && typeof item.image === 'string'
        && typeof item.price === 'number'
        && Number.isFinite(item.price)
        && Number.isInteger(item.quantity)
        && Number(item.quantity) > 0;
    });
  } catch {
    return [];
  }
}

export function saveCart(cart: CartLine[]): void {
  try {
    localStorage.setItem(cartStorageKey, JSON.stringify(cart));
  } catch {
    // In-memory state continues to work when storage is unavailable.
  }
}

export function syncCartWithCatalog(cart: CartLine[], catalog: CatalogProduct[]): { cart: CartLine[]; changed: boolean } {
  let changed = false;
  const synced = cart.filter((line) => {
    const product = catalog.find((candidate) => candidate.id === line.productId);
    const variant = product?.variants.find((candidate) => candidate.id === line.variantId);
    if (!product || !variant) {
      changed = true;
      return false;
    }
    const nextLine: CartLine = {
      ...line,
      productName: product.name,
      variantLabel: variant.optionLabel,
      price: variant.price,
      image: imageUrl(variant.image || product.images[0])
    };
    if (JSON.stringify(nextLine) !== JSON.stringify(line)) changed = true;
    return true;
  }).map((line) => {
    const product = catalog.find((candidate) => candidate.id === line.productId)!;
    const variant = product.variants.find((candidate) => candidate.id === line.variantId)!;
    return {
      ...line,
      productName: product.name,
      variantLabel: variant.optionLabel,
      price: variant.price,
      image: imageUrl(variant.image || product.images[0])
    };
  });
  return { cart: synced, changed };
}

export function cartQuantity(cart: CartLine[]): number {
  return cart.reduce((total, line) => total + line.quantity, 0);
}

export function cartAmount(cart: CartLine[]): number {
  return cart.reduce((total, line) => total + line.price * line.quantity, 0);
}

export function checkoutItems(cart: CartLine[]): Array<{ type: 'variant'; variant_id: number; quantity: number }> {
  return cart.map((line) => ({ type: 'variant', variant_id: line.variantId, quantity: line.quantity }));
}

export function normalizeShipping(raw: unknown): ShippingOption | null {
  if (!raw || typeof raw !== 'object') return null;
  const original = raw as Record<string, unknown>;
  const item = original.service && typeof original.service === 'object'
    ? { ...(original.service as Record<string, unknown>), ...original }
    : original;
  const courierService = item.courier_service && typeof item.courier_service === 'object'
    ? item.courier_service as Record<string, unknown>
    : undefined;
  const courierServiceId = numberValue(item.courier_service_id ?? item.service_id ?? courierService?.id ?? item.id);
  const cost = numericField(item.cost ?? item.shipping_cost ?? item.price ?? item.rate) ?? 0;
  if (courierServiceId === null) return null;
  const courier = text(item.courier_code ?? item.courier_name);
  const service = text(item.service_code ?? item.service_name ?? item.service);
  return {
    courierServiceId,
    warehouseUniqueId: text(item.warehouse_unique_id ?? item.warehouse_id) || undefined,
    courierAggregatorCode: text(item.courier_aggregator_code ?? item.aggregator_code) || null,
    name: text(item.name, [courier, service].filter(Boolean).join(' ') || 'Kurir'),
    cost,
    etd: text(item.etd ?? item.estimated_delivery),
    isCod: Boolean(item.is_cod ?? item.cod)
  };
}

export function humanizePaymentCode(code: string): string {
  return code
    .replace(/^va_/, 'Virtual Account ')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function normalizePaymentMethods(payload: unknown): PaymentMethod[] {
  return valuesFromEnvelope(payload)
    .map((item) => {
      if (typeof item === 'string') {
        const code = item.trim();
        return code ? { code, name: humanizePaymentCode(code) } : null;
      }
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const code = text(row.code ?? row.value ?? row.method ?? row.payment_method ?? row.method_code ?? row.id);
      return code ? { code, name: text(row.name ?? row.display ?? row.label ?? row.display_name, humanizePaymentCode(code)) } : null;
    })
    .filter((item): item is PaymentMethod => Boolean(item));
}

export function unwrapOrder(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object') return {};
  const object = payload as Record<string, unknown>;
  if (object.data && typeof object.data === 'object' && !Array.isArray(object.data)) return object.data as Record<string, unknown>;
  return object;
}

export function selectedVariant(product: CatalogProduct, variantId?: string | number): CatalogVariant | null {
  const id = numberValue(variantId ?? product.variants[0]?.id);
  return product.variants.find((variant) => variant.id === id) || product.variants[0] || null;
}

export function productBySlug(catalog: CatalogProduct[], slug: string): CatalogProduct | undefined {
  return catalog.find((product) => product.slug === slug)
    || fallbackCatalog.find((product) => product.slug === slug);
}

export function variantImage(product: CatalogProduct, variant: CatalogVariant | null): string {
  return imageUrl(variant?.image || product.images[0]);
}

export function createElement<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  return element;
}

export function formatOptionLabel(variant: CatalogVariant): string {
  return `${variant.optionLabel} — ${new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(variant.price)}`;
}

export function summaryTotal(summary: Record<string, unknown>): number | null {
  return numericField(summary.gross_revenue ?? summary.total ?? summary.total_amount);
}

export function summaryRow(label: string, value: unknown, total = false): HTMLElement {
  const row = createElement('div', `summary-row${total ? ' total' : ''}`);
  const name = createElement('span');
  name.textContent = label;
  const amount = createElement('strong');
  const numeric = numericField(value);
  amount.textContent = numeric === null ? '—' : new Intl.NumberFormat('id-ID', {
    style: 'currency', currency: 'IDR', maximumFractionDigits: 0
  }).format(numeric);
  row.append(name, amount);
  return row;
}

export { fallbackCatalog };
export type { CatalogProduct, CatalogVariant };
