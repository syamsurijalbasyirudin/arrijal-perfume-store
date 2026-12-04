import {
  fallbackCatalog,
  fallbackProductByIdentity,
  formatIDR,
  type CatalogProduct,
  type CatalogVariant
} from '../data/catalog';

const body = document.body;
const apiBase = body.dataset.apiBase || 'https://api.scalev.com';
const storeId = body.dataset.storeId || '';
const storefrontKey = body.dataset.storefrontKey || '';
const storageKey = 'arrijal-perfume-cart-v1';
const guestTokenStorageKey = 'arrijal-scalev-guest-token-v1';

type CartLine = {
  key: string;
  productId: number;
  variantId: number;
  productName: string;
  variantLabel: string;
  price: number;
  image: string;
  quantity: number;
};

type ShippingOption = {
  courierServiceId: number;
  warehouseUniqueId?: string;
  courierAggregatorCode?: string | null;
  name: string;
  cost: number;
  etd?: string;
  isCod?: boolean;
};

type LocationChoice = {
  id: number;
  display: string;
  subdistrictName?: string;
  cityName?: string;
  provinceName?: string;
};

let catalog: CatalogProduct[] = [...fallbackCatalog];
let cart: CartLine[] = loadCart();
let selectedLocation: LocationChoice | null = null;
let selectedShipping: ShippingOption | null = null;
let checkoutSummaryReady = false;
let paymentMethods: Array<{ code: string; name: string }> = [];
let paymentMethodsLoaded = false;
let liveCatalogLoaded = false;
let livePricingVerified = false;
let liveProductCount = 0;
let liveItemCount: number | null = null;
let guestToken = loadGuestToken();

const catalogGrid = byId<HTMLDivElement>('catalog-grid');
const catalogEmpty = byId<HTMLParagraphElement>('catalog-empty');
const catalogSearch = byId<HTMLInputElement>('catalog-search');
const catalogFilter = byId<HTMLSelectElement>('catalog-filter');
const catalogCount = byId<HTMLElement>('catalog-count');
const dataStatus = byId<HTMLElement>('data-status');
const cartButton = byId<HTMLButtonElement>('cart-button');
const cartCount = byId<HTMLElement>('cart-count');
const cartOverlay = byId<HTMLDivElement>('cart-overlay');
const cartDrawer = byId<HTMLElement>('cart-drawer');
const cartLines = byId<HTMLDivElement>('cart-lines');
const cartSubtotal = byId<HTMLElement>('cart-subtotal');
const cartTotal = byId<HTMLElement>('cart-total');
const checkoutButton = byId<HTMLButtonElement>('checkout-button');
const productModal = byId<HTMLDialogElement>('product-modal');
const productDetailContent = byId<HTMLDivElement>('product-detail-content');
const checkoutDialog = byId<HTMLDialogElement>('checkout-dialog');
const checkoutForm = byId<HTMLFormElement>('checkout-form');
const checkoutStatus = byId<HTMLElement>('checkout-status');
const checkoutLiveWarning = byId<HTMLElement>('checkout-live-warning');
const paymentMethodSelect = byId<HTMLSelectElement>('payment-method');
const locationSearch = byId<HTMLInputElement>('location-search');
const locationSearchButton = byId<HTMLButtonElement>('location-search-button');
const locationResults = byId<HTMLDivElement>('location-results');
const shippingButton = byId<HTMLButtonElement>('shipping-button');
const shippingOptions = byId<HTMLDivElement>('shipping-options');
const checkoutSummary = byId<HTMLDivElement>('checkout-summary');
const submitCheckout = byId<HTMLButtonElement>('submit-checkout');

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemen #${id} tidak ditemukan.`);
  return element as T;
}

function loadCart(): CartLine[] {
  try {
    const raw = localStorage.getItem(storageKey);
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

function saveCart(): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(cart));
  } catch {
    // The in-memory cart still works when browser storage is unavailable.
  }
}

function loadGuestToken(): string {
  try {
    return localStorage.getItem(guestTokenStorageKey) || '';
  } catch {
    return '';
  }
}

function rememberGuestToken(response: Response): void {
  const nextToken = response.headers.get('x-scalev-guest-token');
  if (!nextToken) return;
  guestToken = nextToken;
  try {
    localStorage.setItem(guestTokenStorageKey, nextToken);
  } catch {
    // Direct-item checkout remains available if browser storage is blocked.
  }
}

function setStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  dataStatus.textContent = message;
  dataStatus.dataset.tone = tone;
}

function setCheckoutStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  checkoutStatus.textContent = message;
  checkoutStatus.dataset.tone = tone;
}

function updatePricingNotice(): void {
  if (!liveCatalogLoaded) {
    checkoutLiveWarning.textContent = 'Katalog live Scalev belum terverifikasi dari origin ini. Checkout live dikunci sampai koneksi berhasil.';
    checkoutLiveWarning.dataset.tone = 'error';
    return;
  }
  if (!livePricingVerified) {
    checkoutLiveWarning.textContent = 'Harga live Scalev belum terverifikasi untuk semua varian. Checkout live dikunci agar total tidak keliru.';
    checkoutLiveWarning.dataset.tone = 'error';
    return;
  }
  checkoutLiveWarning.textContent = 'Tidak ada order yang dibuat saat halaman dibuka. Order hanya dibuat setelah formulir dikirim.';
  checkoutLiveWarning.dataset.tone = 'normal';
}

function imageUrl(value: unknown, fallback = '/favicon.svg'): string {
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

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function plainText(value: unknown, fallback = ''): string {
  const source = text(value);
  if (!source) return fallback;
  return source.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() || fallback;
}

function safeHttpUrl(value: unknown): string {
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

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'string'
    ? Number(value.replace(/,/g, '').trim())
    : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function storefrontUrl(path: string): string {
  return `${apiBase.replace(/\/$/, '')}/v3/stores/${encodeURIComponent(storeId)}${path}`;
}

async function storefrontFetch<T>(path: string, init: RequestInit = {}): Promise<{ data: T; response: Response }> {
  if (!storefrontKey || storefrontKey === 'sfpk_ganti_dengan_publishable_key') {
    throw new Error('Storefront API key belum diisi di konfigurasi website.');
  }
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('X-Scalev-Storefront-Api-Key', storefrontKey);
  if (guestToken) headers.set('X-Scalev-Guest-Token', guestToken);
  if (init.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(storefrontUrl(path), {
    ...init,
    credentials: 'omit',
    headers
  });
  rememberGuestToken(response);
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('json') ? await response.json() : null;
  if (!response.ok) {
    const reason = errorTextFromPayload(payload) || `HTTP ${response.status}`;
    throw new Error(reason || 'Scalev tidak dapat memproses permintaan.');
  }
  return { data: payload as T, response };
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

function arrayFromEnvelope(value: unknown): unknown[] {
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

function objectFromEnvelope(value: unknown): Record<string, unknown> {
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

function valuesFromEnvelope(value: unknown): unknown[] {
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
  return Object.entries(object).filter(([code]) => !metadataKeys.has(code)).map(([code, item]) => {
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

function numericField(value: unknown): number | null {
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return numberValue(object.amount ?? object.value ?? object.price);
  }
  return numberValue(value);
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
  const label = variantLabel(item, fallback);
  const images = Array.isArray(item.images) ? item.images : [];
  const firstImage = images[0] && typeof images[0] === 'object'
    ? ((images[0] as Record<string, unknown>).url ?? (images[0] as Record<string, unknown>).src ?? (images[0] as Record<string, unknown>).image)
    : images[0];
  return {
    id: id ?? fallback!.id,
    optionLabel: label,
    name: text(item.name ?? item.fullname ?? item.variant_name, fallback?.name || label),
    price,
    image: imageUrl(firstImage ?? item.image ?? item.image_url ?? fallback?.image)
  };
}

function normalizeProduct(raw: unknown): CatalogProduct | null {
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
  if (id === undefined || id === null) return null;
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

async function loadLiveProductDetails(rawItems: unknown[]): Promise<CatalogProduct[]> {
  const summaryProducts = normalizeCatalog(rawItems);
  if (!summaryProducts.length) return [];

  const detailedProducts: CatalogProduct[] = [];
  const failures: string[] = [];
  for (const summary of summaryProducts) {
    try {
      const { data } = await storefrontFetch<unknown>(`/public/products/${encodeURIComponent(summary.slug)}`);
      const detail = normalizeProduct(data);
      if (!detail || detail.id !== summary.id || !detail.variants.length) {
        throw new Error('detail produk tidak memiliki varian lengkap');
      }
      detailedProducts.push(mergeNormalizedProduct(summary, detail));
    } catch (error) {
      failures.push(`${summary.name}: ${errorMessage(error)}`);
    }
  }

  if (failures.length) {
    throw new Error(`Detail ${failures.length} produk gagal dimuat.`);
  }
  return detailedProducts;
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
    'variant_id',
    'variantId',
    'id',
    'price',
    'amount',
    'price_value',
    'sale_price',
    'unit_price',
    'variant_price',
    'value'
  ]);
  Object.entries(object).forEach(([key, child]) => {
    if (handledKeys.has(key)) return;
    const childVariantId = numberValue(key);
    collectPricingEntries(child, entries, childVariantId);
  });
  return entries;
}

async function applyLivePricing(): Promise<void> {
  const variantIds = [...new Set(catalog.flatMap((product) => product.variants.map((variant) => variant.id)))];
  if (!variantIds.length) throw new Error('Tidak ada ID varian untuk diverifikasi.');

  const queries = [
    variantIds.map((id) => `ids=${encodeURIComponent(String(id))}`).join('&'),
    `ids=${encodeURIComponent(variantIds.join(','))}`
  ];
  let prices = new Map<number, number>();
  let lastError: unknown = null;
  for (const query of queries) {
    try {
      const { data } = await storefrontFetch<unknown>(`/public/variants/pricing?${query}`);
      const candidate = collectPricingEntries(data);
      candidate.forEach((price, id) => prices.set(id, price));
      const complete = variantIds.every((id) => prices.has(id));
      if (complete) break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!prices.size && lastError) throw lastError;
  const missing = variantIds.filter((id) => !prices.has(id));
  if (missing.length) {
    throw new Error(`Harga live belum tersedia untuk ${missing.length} varian.`);
  }

  catalog = catalog.map((product) => ({
    ...product,
    variants: product.variants.map((variant) => ({
      ...variant,
      price: prices.get(variant.id) as number,
      livePrice: prices.get(variant.id) as number
    }))
  }));
}

async function loadLiveCatalog(): Promise<void> {
  liveCatalogLoaded = false;
  livePricingVerified = false;
  updatePricingNotice();
  if (!storefrontKey || storefrontKey === 'sfpk_ganti_dengan_publishable_key') {
    updatePricingNotice();
    setStatus('Preview lokal aktif — isi publishable Storefront API key untuk memuat katalog live.');
    renderCatalog();
    return;
  }
  try {
    try {
      await storefrontFetch<unknown>('/public/cart');
    } catch {
      // Catalog loading must not be blocked by a guest-cart response.
    }
    try {
      const countResponse = await storefrontFetch<unknown>('/public/items/count');
      liveItemCount = countFromEnvelope(countResponse.data);
    } catch {
      liveItemCount = null;
    }
    const firstPage = await storefrontFetch<unknown>('/public/items');
    const rawItems = [...arrayFromEnvelope(firstPage.data)];
    let nextCursor = nextCursorFromEnvelope(firstPage.data);
    let page = 0;
    while (nextCursor && page < 20) {
      const nextPage = await storefrontFetch<unknown>(`/public/items?next_cursor=${encodeURIComponent(nextCursor)}`);
      const pageItems = arrayFromEnvelope(nextPage.data);
      if (!pageItems.length) break;
      rawItems.push(...pageItems);
      const next = nextCursorFromEnvelope(nextPage.data);
      if (!next || next === nextCursor) break;
      nextCursor = next;
      page += 1;
    }
    const live = await loadLiveProductDetails(rawItems);
    liveProductCount = live.length;
    if (!live.length) throw new Error('Katalog live kosong atau bentuk respons belum dikenali.');
    catalog = live;
    liveCatalogLoaded = true;
    try {
      await applyLivePricing();
      livePricingVerified = true;
    } catch (error) {
      livePricingVerified = false;
      syncCartWithCatalog();
      renderCart();
      updatePricingNotice();
      setStatus(`Katalog live terbaca, tetapi harga live belum lengkap (${errorMessage(error)}). Checkout dikunci.` , 'error');
      renderCatalog();
      updateCheckoutActionState();
      return;
    }
    syncCartWithCatalog();
    invalidateCheckoutQuote();
    renderCart();
    updatePricingNotice();
    updateCheckoutActionState();
    const countNote = liveItemCount === null ? '' : ` dari ${liveItemCount} item live`;
    setStatus(`Katalog live dari Scalev Storefront API — ${liveProductCount} produk${countNote}.`);
    renderCatalog();
  } catch (error) {
    liveCatalogLoaded = false;
    livePricingVerified = false;
    updatePricingNotice();
    setStatus(`Preview terverifikasi aktif — katalog live belum dimuat (${errorMessage(error)}).`);
    renderCatalog();
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'kesalahan tidak diketahui';
}

function syncCartWithCatalog(): void {
  let changed = false;
  cart = cart.filter((line) => {
    const product = catalog.find((candidate) => candidate.id === line.productId);
    const variant = product?.variants.find((candidate) => candidate.id === line.variantId);
    if (!product || !variant) {
      changed = true;
      return false;
    }
    const nextLine = {
      ...line,
      productName: product.name,
      variantLabel: variant.optionLabel,
      price: variant.price,
      image: imageUrl(variant.image || product.images[0])
    };
    if (JSON.stringify(nextLine) !== JSON.stringify(line)) {
      changed = true;
    }
    Object.assign(line, nextLine);
    return true;
  });
  if (changed) saveCart();
}

function invalidateCheckoutQuote(): void {
  selectedShipping = null;
  checkoutSummaryReady = false;
  shippingOptions.replaceChildren();
  checkoutSummary.hidden = true;
  updateCheckoutActionState();
}

function selectedVariant(product: CatalogProduct, select?: HTMLSelectElement): CatalogVariant | null {
  const id = numberValue(select?.value ?? product.variants[0]?.id);
  return product.variants.find((variant) => variant.id === id) || product.variants[0] || null;
}

function createButton(label: string, className: string, handler: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `button ${className}`;
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}

function renderCatalog(): void {
  const query = catalogSearch.value.trim().toLowerCase();
  const size = catalogFilter.value;
  const visible = catalog.filter((product) => {
    const matchesText = `${product.name} ${product.description}`.toLowerCase().includes(query);
    const matchesSize = !size || product.variants.some((variant) => variant.optionLabel === size);
    return matchesText && matchesSize;
  });
  catalogGrid.replaceChildren();
  visible.forEach((product) => catalogGrid.append(createProductCard(product, size)));
  catalogEmpty.hidden = visible.length > 0;
  catalogCount.textContent = `${visible.length} produk${liveCatalogLoaded ? '' : ' (preview)'}`;
}

function createProductCard(product: CatalogProduct, preferredSize = ''): HTMLElement {
  const article = document.createElement('article');
  article.className = 'product-card';
  const initialVariant = product.variants.find((variant) => variant.optionLabel === preferredSize)
    || product.variants[0];

  const media = document.createElement('div');
  media.className = 'product-media';
  const image = document.createElement('img');
  image.src = imageUrl(initialVariant?.image || product.images[0]);
  image.alt = product.name;
  image.loading = 'lazy';
  media.append(image);

  const content = document.createElement('div');
  content.className = 'product-body';
  const tag = document.createElement('span');
  tag.className = 'product-tag';
  tag.textContent = 'Arrijal Perfume';
  const title = document.createElement('h3');
  title.textContent = product.name;
  const description = document.createElement('p');
  description.className = 'product-description';
  description.textContent = product.description;

  const actions = document.createElement('div');
  actions.className = 'product-actions';
  const select = document.createElement('select');
  select.className = 'variant-select';
  select.setAttribute('aria-label', `Pilih varian ${product.name}`);
  product.variants.forEach((variant) => {
    const option = document.createElement('option');
    option.value = String(variant.id);
    option.textContent = `${variant.optionLabel} — ${formatIDR(variant.price)}`;
    option.selected = variant === initialVariant;
    select.append(option);
  });
  select.addEventListener('change', () => {
    const variant = selectedVariant(product, select);
    if (variant) image.src = imageUrl(variant.image || product.images[0]);
  });

  const buttons = document.createElement('div');
  buttons.className = 'card-buttons';
  buttons.append(createButton('Lihat detail', 'button-outline', () => openProduct(product)));
  const addButton = createButton('Tambah', 'button-dark', () => addToCart(product, selectedVariant(product, select)));
  if (!product.variants.length) addButton.disabled = true;
  buttons.append(addButton);
  actions.append(select, buttons);
  content.append(tag, title, description, actions);
  article.append(media, content);
  return article;
}

function openProduct(product: CatalogProduct): void {
  productDetailContent.replaceChildren();
  const image = document.createElement('img');
  image.src = imageUrl(product.images[0]);
  image.alt = product.name;
  const copy = document.createElement('div');
  copy.className = 'detail-copy';
  const eyebrow = document.createElement('span');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'Detail parfum';
  const title = document.createElement('h2');
  title.textContent = product.name;
  const description = document.createElement('p');
  description.textContent = product.description;
  const select = document.createElement('select');
  select.className = 'variant-select';
  select.setAttribute('aria-label', `Pilih varian ${product.name}`);
  const price = document.createElement('div');
  price.className = 'detail-price';
  product.variants.forEach((variant) => {
    const option = document.createElement('option');
    option.value = String(variant.id);
    option.textContent = `${variant.optionLabel} — ${formatIDR(variant.price)}`;
    select.append(option);
  });
  const update = (): void => {
    const variant = selectedVariant(product, select);
    if (!variant) return;
    price.textContent = formatIDR(variant.price);
    image.src = imageUrl(variant.image || product.images[0]);
  };
  select.addEventListener('change', update);
  const add = createButton('Tambah ke keranjang', 'button-dark', () => {
    addToCart(product, selectedVariant(product, select));
    productModal.close();
  });
  update();
  copy.append(eyebrow, title, description, select, price, add);
  productDetailContent.append(image, copy);
  productModal.showModal();
}

function addToCart(product: CatalogProduct, variant: CatalogVariant | null): void {
  if (!variant) return;
  const key = `${product.id}-${variant.id}`;
  const existing = cart.find((line) => line.key === key);
  if (existing) existing.quantity += 1;
  else {
    cart.push({
      key,
      productId: product.id,
      variantId: variant.id,
      productName: product.name,
      variantLabel: variant.optionLabel,
      price: variant.price,
      image: imageUrl(variant.image || product.images[0]),
      quantity: 1
    });
  }
  saveCart();
  invalidateCheckoutQuote();
  renderCart();
  openCart();
}

function cartQuantity(): number {
  return cart.reduce((total, line) => total + line.quantity, 0);
}

function cartAmount(): number {
  return cart.reduce((total, line) => total + line.price * line.quantity, 0);
}

function renderCart(): void {
  cartCount.textContent = String(cartQuantity());
  cartLines.replaceChildren();
  if (!cart.length) {
    const empty = document.createElement('p');
    empty.className = 'cart-empty';
    empty.textContent = 'Keranjang masih kosong.';
    cartLines.append(empty);
  } else {
    cart.forEach((line) => {
      const row = document.createElement('div');
      row.className = 'cart-line';
      const image = document.createElement('img');
      image.src = imageUrl(line.image);
      image.alt = line.productName;
      const info = document.createElement('div');
      const title = document.createElement('h3');
      title.textContent = line.productName;
      const variant = document.createElement('p');
      variant.textContent = line.variantLabel;
      const amount = document.createElement('strong');
      amount.textContent = formatIDR(line.price * line.quantity);
      const controls = document.createElement('div');
      controls.className = 'quantity-controls';
      const minus = createButton('−', 'button-ghost', () => changeQuantity(line.key, -1));
      minus.setAttribute('aria-label', `Kurangi ${line.productName} ${line.variantLabel}`);
      const quantity = document.createElement('span');
      quantity.textContent = String(line.quantity);
      const plus = createButton('+', 'button-ghost', () => changeQuantity(line.key, 1));
      plus.setAttribute('aria-label', `Tambah ${line.productName} ${line.variantLabel}`);
      controls.append(minus, quantity, plus);
      info.append(title, variant, amount, controls);
      const remove = createButton('Hapus', 'cart-remove', () => removeLine(line.key));
      remove.setAttribute('aria-label', `Hapus ${line.productName} ${line.variantLabel} dari keranjang`);
      row.append(image, info, remove);
      cartLines.append(row);
    });
  }
  cartSubtotal.textContent = formatIDR(cartAmount());
  cartTotal.textContent = formatIDR(cartAmount());
  checkoutButton.disabled = cart.length === 0;
  updateCheckoutActionState();
}

function changeQuantity(key: string, amount: number): void {
  const line = cart.find((item) => item.key === key);
  if (!line) return;
  line.quantity += amount;
  if (line.quantity <= 0) cart = cart.filter((item) => item.key !== key);
  saveCart();
  invalidateCheckoutQuote();
  renderCart();
}

function removeLine(key: string): void {
  cart = cart.filter((line) => line.key !== key);
  saveCart();
  invalidateCheckoutQuote();
  renderCart();
}

function openCart(): void {
  cartOverlay.hidden = false;
  cartDrawer.hidden = false;
  body.classList.add('no-scroll');
}

function closeCart(): void {
  cartOverlay.hidden = true;
  cartDrawer.hidden = true;
  body.classList.remove('no-scroll');
}

function checkoutItems(): Array<{ type: 'variant'; variant_id: number; quantity: number }> {
  return cart.map((line) => ({ type: 'variant', variant_id: line.variantId, quantity: line.quantity }));
}

function updateCheckoutActionState(): void {
  const ready = Boolean(
    liveCatalogLoaded
      && livePricingVerified
      && paymentMethods.length
      && cart.length
      && selectedShipping
      && paymentMethodSelect.value
      && checkoutSummaryReady
  );
  shippingButton.disabled = !liveCatalogLoaded || !livePricingVerified || !paymentMethods.length || !cart.length;
  submitCheckout.disabled = !ready;
}

function humanizePaymentCode(code: string): string {
  return code
    .replace(/^va_/, 'Virtual Account ')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function renderPaymentMethods(): void {
  paymentMethodSelect.replaceChildren();
  if (!paymentMethods.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = paymentMethodsLoaded
      ? 'Metode pembayaran belum tersedia'
      : 'Memuat metode pembayaran…';
    option.disabled = true;
    option.selected = true;
    paymentMethodSelect.append(option);
    updateCheckoutActionState();
    return;
  }
  paymentMethods.forEach((method) => {
    const option = document.createElement('option');
    option.value = method.code;
    option.textContent = method.name;
    paymentMethodSelect.append(option);
  });
  updateCheckoutActionState();
}

async function loadPaymentMethods(): Promise<void> {
  try {
    const { data } = await storefrontFetch<unknown>('/public/payment-methods');
    const methods = valuesFromEnvelope(data)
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
      .filter((item): item is { code: string; name: string } => Boolean(item));
    paymentMethods = methods;
  } catch {
    // Do not retain stale payment methods after a failed refresh.
    paymentMethods = [];
  }
  paymentMethodsLoaded = true;
  renderPaymentMethods();
}

async function searchLocations(): Promise<void> {
  const query = locationSearch.value.trim();
  if (query.length < 3) {
    locationResults.replaceChildren();
    setCheckoutStatus('Ketik minimal 3 karakter untuk mencari lokasi.', 'error');
    return;
  }
  setCheckoutStatus('Mencari lokasi…');
  try {
    const { data } = await storefrontFetch<unknown>(`/public/locations?search=${encodeURIComponent(query)}`);
    const choices = arrayFromEnvelope(data).map((item): LocationChoice | null => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const id = numberValue(row.id ?? row.location_id ?? row.subdistrict_id);
      if (id === null) return null;
      const subdistrictName = text(row.subdistrict_name ?? row.subdistrictName);
      const cityName = text(row.city_name ?? row.cityName);
      const provinceName = text(row.province_name ?? row.provinceName);
      return {
        id,
        display: text(row.display, [subdistrictName, cityName, provinceName].filter(Boolean).join(', ')),
        subdistrictName,
        cityName,
        provinceName
      };
    }).filter((item): item is LocationChoice => Boolean(item));
    locationResults.replaceChildren();
    if (!choices.length) {
      setCheckoutStatus('Lokasi belum ditemukan. Coba nama kecamatan atau kota lain.', 'error');
      return;
    }
    choices.slice(0, 8).forEach((choice) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = choice.display;
      button.addEventListener('click', () => selectLocation(choice));
      locationResults.append(button);
    });
    setCheckoutStatus('Pilih salah satu hasil lokasi.');
  } catch (error) {
    setCheckoutStatus(`Pencarian lokasi gagal: ${errorMessage(error)}`, 'error');
  }
}

function selectLocation(choice: LocationChoice): void {
  selectedLocation = choice;
  invalidateCheckoutQuote();
  setFieldValue('shipping-subdistrict', choice.subdistrictName);
  setFieldValue('shipping-city', choice.cityName);
  setFieldValue('shipping-province', choice.provinceName);
  setFieldValue('shipping-postal-code', '');
  locationResults.replaceChildren();
  const selected = document.createElement('p');
  selected.textContent = `Lokasi dipilih: ${choice.display}`;
  locationResults.append(selected);
  setCheckoutStatus('Lokasi dipilih. Isi kode pos lalu tampilkan pilihan kurir.');
}

function setFieldValue(id: string, value?: string): void {
  if (value === undefined) return;
  const field = byId<HTMLInputElement>(id);
  field.value = value;
}

function checkoutDestination(): { location_id: number; postal_code: string } | null {
  const postalCode = byId<HTMLInputElement>('shipping-postal-code').value.trim();
  if (!selectedLocation || !postalCode) return null;
  return { location_id: selectedLocation.id, postal_code: postalCode };
}

async function loadShippingOptions(): Promise<void> {
  const destination = checkoutDestination();
  if (!paymentMethodSelect.value) {
    setCheckoutStatus('Pilih metode pembayaran terlebih dahulu.', 'error');
    return;
  }
  if (!destination) {
    setCheckoutStatus('Pilih lokasi dan isi kode pos terlebih dahulu.', 'error');
    return;
  }
  selectedShipping = null;
  checkoutSummaryReady = false;
  shippingOptions.replaceChildren();
  checkoutSummary.hidden = true;
  updateCheckoutActionState();
  setCheckoutStatus('Mengambil pilihan kurir dari Scalev…');
  try {
    const { data } = await storefrontFetch<unknown>('/public/checkout/shipping-options', {
      method: 'POST',
      body: JSON.stringify({
        items: checkoutItems(),
        destination,
        payment_method: paymentMethodSelect.value
      })
    });
    const options = arrayFromEnvelope(data).map(normalizeShipping).filter((item): item is ShippingOption => Boolean(item));
    if (!options.length) {
      setCheckoutStatus('Belum ada pilihan kurir untuk tujuan atau metode pembayaran ini.', 'error');
      return;
    }
    options.forEach((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'shipping-option';
      const marker = document.createElement('span');
      marker.textContent = '○';
      const info = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = option.name;
      const detail = document.createElement('span');
      detail.textContent = option.etd ? `Estimasi ${option.etd}` : 'Estimasi mengikuti kurir';
      info.append(title, detail);
      const cost = document.createElement('strong');
      cost.textContent = formatIDR(option.cost);
      button.append(marker, info, cost);
      button.addEventListener('click', () => selectShipping(option, button));
      shippingOptions.append(button);
    });
    setCheckoutStatus('Pilih kurir untuk melihat ringkasan checkout.');
  } catch (error) {
    setCheckoutStatus(`Pilihan kurir gagal dimuat: ${errorMessage(error)}`, 'error');
  }
}

function normalizeShipping(raw: unknown): ShippingOption | null {
  if (!raw || typeof raw !== 'object') return null;
  const original = raw as Record<string, unknown>;
  const item = original.service && typeof original.service === 'object'
    ? { ...(original.service as Record<string, unknown>), ...original }
    : original;
  const courierService = item.courier_service && typeof item.courier_service === 'object'
    ? item.courier_service as Record<string, unknown>
    : undefined;
  const courierServiceId = numberValue(
    item.courier_service_id
      ?? item.service_id
      ?? courierService?.id
      ?? item.id
  );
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

function selectShipping(option: ShippingOption, button: HTMLButtonElement): void {
  selectedShipping = option;
  checkoutSummaryReady = false;
  shippingOptions.querySelectorAll('.shipping-option').forEach((item) => item.classList.remove('selected'));
  button.classList.add('selected');
  updateCheckoutActionState();
  void loadCheckoutSummary();
}

async function loadCheckoutSummary(): Promise<void> {
  const destination = checkoutDestination();
  if (!destination || !selectedShipping) return;
  checkoutSummaryReady = false;
  updateCheckoutActionState();
  setCheckoutStatus('Menghitung ringkasan checkout…');
  try {
    const { data } = await storefrontFetch<unknown>('/public/checkout/summary', {
      method: 'POST',
      body: JSON.stringify({
        items: checkoutItems(),
        destination,
        courier_service_id: selectedShipping.courierServiceId,
        warehouse_unique_id: selectedShipping.warehouseUniqueId,
        courier_aggregator_code: selectedShipping.courierAggregatorCode,
        payment_method: paymentMethodSelect.value
      })
    });
    const summary = objectFromEnvelope(data);
    const total = numericField(summary.gross_revenue ?? summary.total ?? summary.total_amount);
    if (total === null) throw new Error('Scalev tidak mengembalikan total checkout yang valid.');
    checkoutSummary.replaceChildren();
    checkoutSummary.append(
      summaryRow('Harga produk', summary.product_price),
      summaryRow('Ongkir', summary.shipping_cost),
      summaryRow(text(summary.other_income_name, 'Biaya lain'), summary.other_income),
      summaryRow('Biaya layanan', summary.service_fee),
      summaryRow('Total', total, true)
    );
    checkoutSummary.hidden = false;
    checkoutSummaryReady = true;
    updateCheckoutActionState();
    setCheckoutStatus('Ringkasan siap. Periksa data sebelum membuat pesanan.');
  } catch (error) {
    checkoutSummaryReady = false;
    updateCheckoutActionState();
    setCheckoutStatus(`Ringkasan checkout gagal: ${errorMessage(error)}`, 'error');
  }
}

function summaryRow(label: string, value: unknown, total = false): HTMLElement {
  const row = document.createElement('div');
  row.className = `summary-row${total ? ' total' : ''}`;
  const name = document.createElement('span');
  name.textContent = label;
  const amount = document.createElement('strong');
  const numeric = numericField(value);
  amount.textContent = numeric === null ? '—' : formatIDR(numeric);
  row.append(name, amount);
  return row;
}

async function submitOrder(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const destination = checkoutDestination();
  if (!liveCatalogLoaded) {
    setCheckoutStatus('Checkout live belum tersedia karena katalog Scalev belum terverifikasi dari origin ini.', 'error');
    return;
  }
  if (!destination || !selectedShipping || !checkoutSummaryReady || !cart.length) {
    setCheckoutStatus('Lengkapi lokasi, kurir, pembayaran, dan ringkasan checkout terlebih dahulu.', 'error');
    return;
  }
  const formData = new FormData(checkoutForm);
  const payload: Record<string, unknown> = {
    items: checkoutItems(),
    customer_name: String(formData.get('customer_name') || '').trim(),
    customer_phone: String(formData.get('customer_phone') || '').trim(),
    shipping_address: String(formData.get('shipping_address') || '').trim(),
    shipping_province: String(formData.get('shipping_province') || '').trim(),
    shipping_city: String(formData.get('shipping_city') || '').trim(),
    shipping_subdistrict: String(formData.get('shipping_subdistrict') || '').trim(),
    shipping_postal_code: destination.postal_code,
    shipping_location_id: destination.location_id,
    courier_service_id: selectedShipping.courierServiceId,
    warehouse_unique_id: selectedShipping.warehouseUniqueId,
    courier_aggregator_code: selectedShipping.courierAggregatorCode,
    payment_method: String(formData.get('payment_method') || '')
  };
  const email = String(formData.get('customer_email') || '').trim();
  if (email) payload.customer_email = email;
  submitCheckout.disabled = true;
  setCheckoutStatus('Membuat pesanan di Scalev…');
  try {
    const { data } = await storefrontFetch<unknown>('/public/checkout', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const order = unwrapOrder(data);
    const redirectUrl = safeHttpUrl(order.redirect_url);
    const publicOrderUrl = safeHttpUrl(order.public_order_url);
    if (redirectUrl) {
      window.location.assign(redirectUrl);
      return;
    }
    cart = [];
    saveCart();
    renderCart();
    setCheckoutStatus('Pesanan berhasil dibuat.');
    if (publicOrderUrl) window.open(publicOrderUrl, '_blank', 'noopener');
  } catch (error) {
    setCheckoutStatus(`Checkout gagal: ${errorMessage(error)}`, 'error');
  } finally {
    updateCheckoutActionState();
  }
}

function unwrapOrder(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object') return {};
  const object = payload as Record<string, unknown>;
  if (object.data && typeof object.data === 'object' && !Array.isArray(object.data)) return object.data as Record<string, unknown>;
  return object;
}

function openCheckout(): void {
  if (!cart.length) {
    openCart();
    return;
  }
  closeCart();
  selectedLocation = null;
  invalidateCheckoutQuote();
  setFieldValue('shipping-subdistrict', '');
  setFieldValue('shipping-city', '');
  setFieldValue('shipping-province', '');
  setFieldValue('shipping-postal-code', '');
  locationResults.replaceChildren();
  setCheckoutStatus('Isi alamat untuk melihat pilihan pengiriman.');
  checkoutDialog.showModal();
  void loadPaymentMethods();
}

catalogSearch.addEventListener('input', renderCatalog);
catalogFilter.addEventListener('change', renderCatalog);
cartButton.addEventListener('click', openCart);
cartOverlay.addEventListener('click', closeCart);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !cartDrawer.hidden) closeCart();
});
byId<HTMLButtonElement>('checkout-button').addEventListener('click', openCheckout);
locationSearchButton.addEventListener('click', () => void searchLocations());
locationSearch.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    void searchLocations();
  }
});
shippingButton.addEventListener('click', () => void loadShippingOptions());
checkoutForm.addEventListener('submit', (event) => void submitOrder(event));

document.querySelectorAll<HTMLElement>('[data-close-cart]').forEach((element) => element.addEventListener('click', closeCart));
document.querySelectorAll<HTMLElement>('[data-close-product]').forEach((element) => element.addEventListener('click', () => productModal.close()));
document.querySelectorAll<HTMLElement>('[data-close-checkout]').forEach((element) => element.addEventListener('click', () => checkoutDialog.close()));
paymentMethodSelect.addEventListener('change', () => {
  invalidateCheckoutQuote();
});
byId<HTMLInputElement>('shipping-postal-code').addEventListener('input', () => {
  invalidateCheckoutQuote();
});

renderPaymentMethods();
renderCatalog();
renderCart();
void loadLiveCatalog();
