import {
  fallbackCatalog,
  formatIDR,
  type CatalogProduct,
  type CatalogVariant
} from '../data/catalog';

const body = document.body;
const apiBase = body.dataset.apiBase || 'https://api.scalev.com';
const storeId = body.dataset.storeId || '';
const storefrontKey = body.dataset.storefrontKey || '';
const storageKey = 'arrijal-perfume-cart-v1';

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
let paymentMethods: Array<{ code: string; name: string }> = [];
let liveCatalogLoaded = false;

const catalogGrid = byId<HTMLDivElement>('catalog-grid');
const catalogEmpty = byId<HTMLParagraphElement>('catalog-empty');
const catalogSearch = byId<HTMLInputElement>('catalog-search');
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
      return Number.isInteger(item.variantId) && Number.isInteger(item.quantity) && Number(item.quantity) > 0;
    });
  } catch {
    return [];
  }
}

function saveCart(): void {
  localStorage.setItem(storageKey, JSON.stringify(cart));
}

function setStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  dataStatus.textContent = message;
  dataStatus.dataset.tone = tone;
}

function setCheckoutStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  checkoutStatus.textContent = message;
  checkoutStatus.dataset.tone = tone;
}

function imageUrl(value: unknown, fallback = '/favicon.svg'): string {
  if (typeof value !== 'string') return fallback;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function numberValue(value: unknown): number | null {
  const parsed = Number(value);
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
  if (init.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(storefrontUrl(path), {
    ...init,
    credentials: 'omit',
    headers
  });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('json') ? await response.json() : null;
  if (!response.ok) {
    const reason = payload && typeof payload === 'object' && 'message' in payload
      ? String((payload as { message?: unknown }).message || '')
      : `HTTP ${response.status}`;
    throw new Error(reason || 'Scalev tidak dapat memproses permintaan.');
  }
  return { data: payload as T, response };
}

function arrayFromEnvelope(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  const object = value as Record<string, unknown>;
  if (Array.isArray(object.data)) return object.data;
  if (object.data && typeof object.data === 'object') {
    const nested = object.data as Record<string, unknown>;
    if (Array.isArray(nested.items)) return nested.items;
    if (Array.isArray(nested.data)) return nested.data;
  }
  if (Array.isArray(object.items)) return object.items;
  return [];
}

function fallbackForProduct(raw: Record<string, unknown>): CatalogProduct | undefined {
  const rawId = numberValue(raw.id ?? raw.product_id);
  const rawSlug = text(raw.slug);
  const rawName = text(raw.public_name ?? raw.name);
  return fallbackCatalog.find((item) =>
    (rawId !== null && item.id === rawId) ||
    (rawSlug && item.slug === rawSlug) ||
    (rawName && item.name.toLowerCase() === rawName.toLowerCase())
  );
}

function normalizeVariant(raw: unknown, fallback?: CatalogVariant): CatalogVariant | null {
  if (!raw || typeof raw !== 'object') return fallback || null;
  const item = raw as Record<string, unknown>;
  const id = numberValue(item.id ?? item.variant_id);
  if (id === null && !fallback) return null;
  const price = numberValue(item.price ?? item.amount ?? item.price_value) ?? fallback?.price;
  if (price === undefined || price === null) return fallback || null;
  const label = text(item.option1_value ?? item.option_value ?? item.option ?? item.name, fallback?.optionLabel || 'Varian');
  const images = Array.isArray(item.images) ? item.images : [];
  return {
    id: id ?? fallback!.id,
    optionLabel: label,
    name: text(item.name ?? item.fullname, fallback?.name || label),
    price,
    image: imageUrl(images[0] ?? item.image ?? fallback?.image)
  };
}

function normalizeProduct(raw: unknown): CatalogProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const entityType = text(item.entity_type ?? item.type).toLowerCase();
  if (entityType && entityType !== 'product') return null;
  const fallback = fallbackForProduct(item);
  const id = numberValue(item.id ?? item.product_id) ?? fallback?.id;
  if (id === undefined || id === null) return null;
  const rawImages = Array.isArray(item.images) ? item.images : [];
  const images = rawImages.map((image) => imageUrl(image)).filter((image) => image !== '/favicon.svg');
  const rawVariants = Array.isArray(item.variants) ? item.variants : [];
  const variants = rawVariants
    .map((variant, index) => normalizeVariant(variant, fallback?.variants[index]))
    .filter((variant): variant is CatalogVariant => Boolean(variant));
  const mergedVariants = variants.length ? variants : (fallback?.variants || []);
  return {
    id,
    slug: text(item.slug, fallback?.slug || `product-${id}`),
    name: text(item.public_name ?? item.name, fallback?.name || 'Produk Arrijal'),
    description: text(item.description ?? item.rich_description, fallback?.description || 'Produk Arrijal Perfume.'),
    images: images.length ? images : (fallback?.images || ['/favicon.svg']),
    variants: mergedVariants
  };
}

function normalizeCatalog(payload: unknown): CatalogProduct[] {
  return arrayFromEnvelope(payload)
    .map((item) => normalizeProduct(item))
    .filter((item): item is CatalogProduct => Boolean(item));
}

async function loadLiveCatalog(): Promise<void> {
  if (!storefrontKey || storefrontKey === 'sfpk_ganti_dengan_publishable_key') {
    setStatus('Preview lokal aktif — isi publishable Storefront API key untuk memuat katalog live.');
    renderCatalog();
    return;
  }
  try {
    const { data } = await storefrontFetch<unknown>('/public/items');
    const live = normalizeCatalog(data);
    if (!live.length) throw new Error('Katalog live kosong atau bentuk respons belum dikenali.');
    catalog = live;
    liveCatalogLoaded = true;
    setStatus('Katalog live dari Scalev Storefront API.');
    renderCatalog();
  } catch (error) {
    setStatus(`Preview terverifikasi aktif — katalog live belum dimuat (${errorMessage(error)}).`);
    renderCatalog();
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'kesalahan tidak diketahui';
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
  const visible = catalog.filter((product) => `${product.name} ${product.description}`.toLowerCase().includes(query));
  catalogGrid.replaceChildren();
  visible.forEach((product) => catalogGrid.append(createProductCard(product)));
  catalogEmpty.hidden = visible.length > 0;
  catalogCount.textContent = `${visible.length} produk${liveCatalogLoaded ? '' : ' (preview)'}`;
}

function createProductCard(product: CatalogProduct): HTMLElement {
  const article = document.createElement('article');
  article.className = 'product-card';

  const media = document.createElement('div');
  media.className = 'product-media';
  const image = document.createElement('img');
  image.src = imageUrl(product.variants[0]?.image || product.images[0]);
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
  title.id = 'product-modal-title';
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
      const quantity = document.createElement('span');
      quantity.textContent = String(line.quantity);
      const plus = createButton('+', 'button-ghost', () => changeQuantity(line.key, 1));
      controls.append(minus, quantity, plus);
      info.append(title, variant, amount, controls);
      const remove = createButton('Hapus', 'cart-remove', () => removeLine(line.key));
      row.append(image, info, remove);
      cartLines.append(row);
    });
  }
  cartSubtotal.textContent = formatIDR(cartAmount());
  cartTotal.textContent = formatIDR(cartAmount());
  checkoutButton.disabled = cart.length === 0;
}

function changeQuantity(key: string, amount: number): void {
  const line = cart.find((item) => item.key === key);
  if (!line) return;
  line.quantity += amount;
  if (line.quantity <= 0) cart = cart.filter((item) => item.key !== key);
  saveCart();
  renderCart();
}

function removeLine(key: string): void {
  cart = cart.filter((line) => line.key !== key);
  saveCart();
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

function renderPaymentMethods(): void {
  paymentMethodSelect.replaceChildren();
  const methods = paymentMethods.length ? paymentMethods : [
    { code: 'qris', name: 'QRIS' },
    { code: 'bank_transfer', name: 'Transfer bank' },
    { code: 'va_bca', name: 'Virtual Account BCA' },
    { code: 'va_mandiri', name: 'Virtual Account Mandiri' },
    { code: 'va_bri', name: 'Virtual Account BRI' }
  ];
  methods.forEach((method) => {
    const option = document.createElement('option');
    option.value = method.code;
    option.textContent = method.name;
    paymentMethodSelect.append(option);
  });
}

async function loadPaymentMethods(): Promise<void> {
  try {
    const { data } = await storefrontFetch<unknown>('/public/payment-methods');
    const methods = arrayFromEnvelope(data)
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const row = item as Record<string, unknown>;
        const code = text(row.code ?? row.method ?? row.payment_method);
        return code ? { code, name: text(row.name ?? row.display, code) } : null;
      })
      .filter((item): item is { code: string; name: string } => Boolean(item));
    if (methods.length) paymentMethods = methods;
  } catch {
    // The verified store configuration remains as a safe UI fallback.
  }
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
      const id = numberValue(row.id ?? row.location_id);
      if (id === null) return null;
      return {
        id,
        display: text(row.display, [row.subdistrict_name, row.city_name, row.province_name].filter(Boolean).join(', ')),
        subdistrictName: text(row.subdistrict_name),
        cityName: text(row.city_name),
        provinceName: text(row.province_name)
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
  setFieldValue('shipping-subdistrict', choice.subdistrictName);
  setFieldValue('shipping-city', choice.cityName);
  setFieldValue('shipping-province', choice.provinceName);
  locationResults.replaceChildren();
  const selected = document.createElement('p');
  selected.textContent = `Lokasi dipilih: ${choice.display}`;
  locationResults.append(selected);
  setCheckoutStatus('Lokasi dipilih. Isi kode pos lalu tampilkan pilihan kurir.');
}

function setFieldValue(id: string, value?: string): void {
  if (!value) return;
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
  if (!destination) {
    setCheckoutStatus('Pilih lokasi dan isi kode pos terlebih dahulu.', 'error');
    return;
  }
  selectedShipping = null;
  shippingOptions.replaceChildren();
  checkoutSummary.hidden = true;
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
  const item = raw as Record<string, unknown>;
  const courierServiceId = numberValue(item.courier_service_id ?? item.id);
  const cost = numberValue(item.cost ?? item.shipping_cost) ?? 0;
  if (courierServiceId === null) return null;
  return {
    courierServiceId,
    warehouseUniqueId: text(item.warehouse_unique_id) || undefined,
    courierAggregatorCode: typeof item.courier_aggregator_code === 'string' ? item.courier_aggregator_code : null,
    name: text(item.name, [item.courier_code, item.service_code].filter(Boolean).join(' ') || 'Kurir'),
    cost,
    etd: text(item.etd),
    isCod: Boolean(item.is_cod)
  };
}

function selectShipping(option: ShippingOption, button: HTMLButtonElement): void {
  selectedShipping = option;
  shippingOptions.querySelectorAll('.shipping-option').forEach((item) => item.classList.remove('selected'));
  button.classList.add('selected');
  loadCheckoutSummary();
}

async function loadCheckoutSummary(): Promise<void> {
  const destination = checkoutDestination();
  if (!destination || !selectedShipping) return;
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
    const summary = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    checkoutSummary.replaceChildren();
    checkoutSummary.append(summaryRow('Harga produk', summary.product_price), summaryRow('Ongkir', summary.shipping_cost), summaryRow(text(summary.other_income_name, 'Biaya lain'), summary.other_income), summaryRow('Total', summary.gross_revenue, true));
    checkoutSummary.hidden = false;
    setCheckoutStatus('Ringkasan siap. Periksa data sebelum membuat pesanan.');
  } catch (error) {
    setCheckoutStatus(`Ringkasan checkout gagal: ${errorMessage(error)}`, 'error');
  }
}

function summaryRow(label: string, value: unknown, total = false): HTMLElement {
  const row = document.createElement('div');
  row.className = `summary-row${total ? ' total' : ''}`;
  const name = document.createElement('span');
  name.textContent = label;
  const amount = document.createElement('strong');
  const numeric = numberValue(value);
  amount.textContent = numeric === null ? '—' : formatIDR(numeric);
  row.append(name, amount);
  return row;
}

async function submitOrder(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const destination = checkoutDestination();
  if (!destination || !selectedShipping || !cart.length) {
    setCheckoutStatus('Lengkapi lokasi, kurir, dan isi keranjang terlebih dahulu.', 'error');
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
    const redirectUrl = text(order.redirect_url);
    const publicOrderUrl = text(order.public_order_url);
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
    submitCheckout.disabled = false;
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
  selectedShipping = null;
  shippingOptions.replaceChildren();
  checkoutSummary.hidden = true;
  setCheckoutStatus('Isi alamat untuk melihat pilihan pengiriman.');
  checkoutDialog.showModal();
  void loadPaymentMethods();
}

catalogSearch.addEventListener('input', renderCatalog);
cartButton.addEventListener('click', openCart);
cartOverlay.addEventListener('click', closeCart);
byId<HTMLButtonElement>('checkout-button').addEventListener('click', openCheckout);
byId<HTMLButtonElement>('location-search-button').addEventListener('click', () => void searchLocations());
shippingButton.addEventListener('click', () => void loadShippingOptions());
checkoutForm.addEventListener('submit', (event) => void submitOrder(event));

document.querySelectorAll<HTMLElement>('[data-close-cart]').forEach((element) => element.addEventListener('click', closeCart));
document.querySelectorAll<HTMLElement>('[data-close-product]').forEach((element) => element.addEventListener('click', () => productModal.close()));
document.querySelectorAll<HTMLElement>('[data-close-checkout]').forEach((element) => element.addEventListener('click', () => checkoutDialog.close()));
paymentMethodSelect.addEventListener('change', () => {
  selectedShipping = null;
  shippingOptions.replaceChildren();
  checkoutSummary.hidden = true;
});

renderPaymentMethods();
renderCart();
void loadLiveCatalog();
