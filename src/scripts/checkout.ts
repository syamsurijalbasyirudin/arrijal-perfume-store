import { formatIDR, fallbackCatalog, type CatalogProduct } from '../data/catalog';
import {
  checkoutItems,
  cartQuantity,
  errorMessage,
  loadCart,
  loadLiveCatalog,
  normalizePaymentMethods,
  normalizeShipping,
  objectFromEnvelope,
  runtimeConfig,
  safeHttpUrl,
  saveCart,
  StorefrontClient,
  summaryRow,
  summaryTotal,
  syncCartWithCatalog,
  type CartLine,
  type LocationChoice,
  type PaymentMethod,
  type ShippingOption
} from './storefront-api';

const body = document.body;
const client = new StorefrontClient(runtimeConfig(body));
let cart: CartLine[] = loadCart();
let catalog: CatalogProduct[] = [...fallbackCatalog];
let selectedLocation: LocationChoice | null = null;
let selectedShipping: ShippingOption | null = null;
let checkoutSummaryReady = false;
let paymentMethods: PaymentMethod[] = [];
let liveCatalogLoaded = false;
let livePricingVerified = false;
let liveCatalogLoading = true;

const checkoutForm = byId<HTMLFormElement>('checkout-form');
const checkoutLiveWarning = byId<HTMLElement>('checkout-live-warning');
const checkoutStatus = byId<HTMLElement>('checkout-status');
const checkoutCartLines = byId<HTMLDivElement>('checkout-cart-lines');
const checkoutSubtotal = byId<HTMLElement>('checkout-subtotal');
const cartCount = byId<HTMLElement>('cart-count');
const paymentMethodSelect = byId<HTMLSelectElement>('payment-method');
const paymentMethodsContainer = byId<HTMLDivElement>('payment-methods');
const locationSearch = byId<HTMLInputElement>('location-search');
const locationResults = byId<HTMLDivElement>('location-results');
const postalCodeInput = byId<HTMLInputElement>('shipping-postal-code');
const postalCodeOptions = byId<HTMLDivElement>('postal-code-options');
const shippingHelp = byId<HTMLElement>('shipping-help');
let locationSearchTimer: ReturnType<typeof setTimeout> | undefined;
let locationRequestId = 0;
let locationAbortController: AbortController | null = null;
const shippingOptions = byId<HTMLDivElement>('shipping-options');
const checkoutSummary = byId<HTMLDivElement>('checkout-summary');
const submitCheckout = byId<HTMLButtonElement>('submit-checkout');
let postalCodeRequestId = 0;
let shippingRequestId = 0;
let shippingLoadTimer: ReturnType<typeof setTimeout> | undefined;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemen #${id} tidak ditemukan.`);
  return element as T;
}

function setCheckoutStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  checkoutStatus.textContent = message;
  checkoutStatus.dataset.tone = tone;
}

function updateLiveWarning(): void {
  if (liveCatalogLoading) {
    checkoutLiveWarning.textContent = 'Katalog dan harga live Scalev sedang dimuat. Pilihan kurir dan pembuatan pesanan akan aktif setelah data siap.';
    checkoutLiveWarning.dataset.tone = 'normal';
  } else if (!liveCatalogLoaded) {
    checkoutLiveWarning.textContent = 'Katalog live Scalev belum terverifikasi dari origin ini. Pilihan kurir dan pembuatan pesanan masih dikunci.';
    checkoutLiveWarning.dataset.tone = 'error';
  } else if (!livePricingVerified) {
    checkoutLiveWarning.textContent = 'Harga live Scalev belum terverifikasi untuk semua varian. Checkout masih dikunci agar total tidak keliru.';
    checkoutLiveWarning.dataset.tone = 'error';
  } else {
    checkoutLiveWarning.textContent = 'Periksa data pesanan. Order baru dibuat setelah tombol terakhir dikirim.';
    checkoutLiveWarning.dataset.tone = 'normal';
  }
}

function renderOrder(): void {
  checkoutCartLines.replaceChildren();
  cartCount.textContent = String(cartQuantity(cart));
  if (!cart.length) {
    const empty = document.createElement('p');
    empty.className = 'cart-empty';
    empty.textContent = 'Keranjang masih kosong. Kembali ke katalog untuk memilih produk.';
    checkoutCartLines.append(empty);
  } else {
    cart.forEach((line) => {
      const row = document.createElement('div');
      row.className = 'checkout-cart-line';
      const image = document.createElement('img');
      image.src = line.image;
      image.alt = line.productName;
      const info = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = line.productName;
      const variant = document.createElement('span');
      variant.textContent = `${line.variantLabel} × ${line.quantity}`;
      const amount = document.createElement('strong');
      amount.textContent = formatIDR(line.price * line.quantity);
      info.append(name, variant, amount);
      row.append(image, info);
      checkoutCartLines.append(row);
    });
  }
  checkoutSubtotal.textContent = formatIDR(cart.reduce((total, line) => total + line.price * line.quantity, 0));
  updateActionState();
}

function updateActionState(): void {
  const ready = Boolean(
    liveCatalogLoaded
      && livePricingVerified
      && paymentMethods.length
      && cart.length
      && selectedShipping
      && paymentMethodSelect.value
      && checkoutSummaryReady
  );
  submitCheckout.disabled = !ready;
}

function setShippingHelp(message: string, tone: 'normal' | 'error' = 'normal'): void {
  shippingHelp.textContent = message;
  shippingHelp.dataset.tone = tone;
}

function postalCodesFromResponse(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'string' || typeof item === 'number') return String(item).trim();
      if (!item || typeof item !== 'object') return '';
      const row = item as Record<string, unknown>;
      return String(row.postal_code ?? row.postalCode ?? row.code ?? row.zip_code ?? row.zipCode ?? '').trim();
    }).filter((code, index, list) => Boolean(code) && list.indexOf(code) === index);
  }
  if (!value || typeof value !== 'object') return [];
  const object = value as Record<string, unknown>;
  for (const key of ['data', 'postal_codes', 'postalCodes', 'codes', 'results', 'items']) {
    const codes = postalCodesFromResponse(object[key]);
    if (codes.length) return codes;
  }
  const direct = String(object.postal_code ?? object.postalCode ?? object.code ?? object.zip_code ?? object.zipCode ?? '').trim();
  return direct ? [direct] : [];
}

function renderPostalCodeOptions(codes: string[]): void {
  postalCodeOptions.replaceChildren();
  postalCodeOptions.hidden = codes.length <= 1;
  codes.forEach((code) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'option');
    button.textContent = code;
    button.addEventListener('click', () => {
      postalCodeInput.value = code;
      postalCodeOptions.hidden = true;
      invalidateQuote();
      void loadShippingOptionsAutomatically();
    });
    postalCodeOptions.append(button);
  });
}

async function loadPostalCodes(choice: LocationChoice): Promise<void> {
  const requestId = ++postalCodeRequestId;
  postalCodeOptions.replaceChildren();
  postalCodeOptions.hidden = true;
  postalCodeInput.value = choice.postalCode || '';
  const knownCodes = [...(choice.postalCodes || [])];
  if (choice.postalCode && !knownCodes.includes(choice.postalCode)) knownCodes.unshift(choice.postalCode);
  if (knownCodes.length) {
    renderPostalCodeOptions(knownCodes);
    if (knownCodes.length === 1) {
      postalCodeInput.value = knownCodes[0];
      await loadShippingOptionsAutomatically();
    } else {
      setShippingHelp('Pilih salah satu kode pos. Pilihan kurir akan muncul otomatis.');
    }
    return;
  }
  setShippingHelp('Mengambil kode pos untuk lokasi ini…');
  try {
    const { data } = await client.fetch<unknown>(`/public/locations/${encodeURIComponent(String(choice.id))}/postal-codes`);
    if (requestId !== postalCodeRequestId || selectedLocation?.id !== choice.id) return;
    const codes = postalCodesFromResponse(data);
    if (!codes.length) {
      setShippingHelp('Isi kode pos agar pilihan kurir dapat dimuat otomatis.', 'error');
      postalCodeInput.focus();
      return;
    }
    renderPostalCodeOptions(codes);
    if (codes.length === 1) {
      postalCodeInput.value = codes[0];
      await loadShippingOptionsAutomatically();
    } else {
      setShippingHelp('Pilih salah satu kode pos. Pilihan kurir akan muncul otomatis.');
    }
  } catch (error) {
    if (requestId !== postalCodeRequestId) return;
    setShippingHelp(`Kode pos belum dapat dimuat: ${errorMessage(error)}. Isi kode pos untuk melanjutkan.`, 'error');
    postalCodeInput.focus();
  }
}

function renderPaymentMethods(): void {
  paymentMethodSelect.replaceChildren();
  paymentMethodsContainer.replaceChildren();
  if (!paymentMethods.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'Metode pembayaran belum tersedia';
    option.disabled = true;
    option.selected = true;
    paymentMethodSelect.append(option);
    const empty = document.createElement('p');
    empty.className = 'checkout-section-help';
    empty.textContent = 'Metode pembayaran live Scalev belum tersedia dari origin ini.';
    paymentMethodsContainer.append(empty);
    updateActionState();
    return;
  }
  paymentMethods.forEach((method, index) => {
    const option = document.createElement('option');
    option.value = method.code;
    option.textContent = method.name;
    paymentMethodSelect.append(option);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = `payment-method-card${index === 0 ? ' selected' : ''}`;
    button.dataset.paymentMethod = method.code;
    button.setAttribute('aria-pressed', String(index === 0));
    const marker = document.createElement('span');
    marker.className = 'payment-method-marker';
    marker.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('span');
    copy.className = 'payment-method-copy';
    const name = document.createElement('strong');
    name.textContent = method.name;
    const detail = document.createElement('span');
    detail.textContent = 'Diproses melalui Scalev';
    copy.append(name, detail);
    const arrow = document.createElement('span');
    arrow.className = 'payment-method-arrow';
    arrow.textContent = '→';
    button.append(marker, copy, arrow);
    button.addEventListener('click', () => {
      paymentMethodSelect.value = method.code;
      paymentMethodsContainer.querySelectorAll<HTMLButtonElement>('.payment-method-card').forEach((item) => {
        const selected = item === button;
        item.classList.toggle('selected', selected);
        item.setAttribute('aria-pressed', String(selected));
      });
      invalidateQuote();
      scheduleShippingOptionsLoad();
    });
    paymentMethodsContainer.append(button);
  });
  paymentMethodSelect.value = paymentMethods[0].code;
  updateActionState();
}

async function loadPayments(): Promise<void> {
  try {
    const { data } = await client.fetch<unknown>('/public/payment-methods');
    paymentMethods = normalizePaymentMethods(data);
  } catch {
    paymentMethods = [];
  }
  renderPaymentMethods();
}

function clearLocationFields(): void {
  field('shipping-subdistrict').value = '';
  field('shipping-city').value = '';
  field('shipping-province').value = '';
  field('shipping-postal-code').value = '';
  postalCodeOptions.replaceChildren();
  postalCodeOptions.hidden = true;
}

function resetLocationSelection(): void {
  postalCodeRequestId += 1;
  if (selectedLocation) {
    selectedLocation = null;
    clearLocationFields();
    invalidateQuote();
  }
}

function scheduleShippingOptionsLoad(delay = 180): void {
  if (shippingLoadTimer !== undefined) window.clearTimeout(shippingLoadTimer);
  shippingLoadTimer = window.setTimeout(() => {
    shippingLoadTimer = undefined;
    void loadShippingOptionsAutomatically();
  }, delay);
}

function scheduleLocationSearch(): void {
  if (locationSearchTimer !== undefined) window.clearTimeout(locationSearchTimer);
  locationRequestId += 1;
  const requestId = locationRequestId;
  locationAbortController?.abort();
  locationAbortController = null;
  resetLocationSelection();
  const query = locationSearch.value.trim();
  locationResults.replaceChildren();
  if (query.length === 0) {
    setCheckoutStatus('Ketik nama kecamatan atau kota untuk melihat pilihan.');
    return;
  }
  if (query.length < 3) {
    setCheckoutStatus('Ketik minimal 3 karakter agar pilihan lokasi muncul.');
    return;
  }
  locationSearchTimer = window.setTimeout(() => void searchLocations(query, requestId), 260);
}

async function searchLocations(query: string, requestId: number): Promise<void> {
  const controller = new AbortController();
  locationAbortController = controller;
  locationResults.setAttribute('aria-busy', 'true');
  setCheckoutStatus('Mencari lokasi…');
  try {
    const { data } = await client.fetch<unknown>(`/public/locations?search=${encodeURIComponent(query)}`, { signal: controller.signal });
    if (requestId !== locationRequestId || query !== locationSearch.value.trim()) return;
    const choices = dataArray(data);
    locationResults.replaceChildren();
    if (!choices.length) {
      setCheckoutStatus('Lokasi belum ditemukan. Coba ejaan atau nama kota lain.', 'error');
      return;
    }
    choices.slice(0, 8).forEach((choice) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'option');
      button.textContent = choice.display;
      button.addEventListener('click', () => selectLocation(choice));
      locationResults.append(button);
    });
    setCheckoutStatus('Pilih lokasi dari daftar yang muncul.');
  } catch (error) {
    if (controller.signal.aborted) return;
    setCheckoutStatus(`Pencarian lokasi gagal: ${errorMessage(error)}`, 'error');
  } finally {
    if (requestId === locationRequestId) locationResults.removeAttribute('aria-busy');
  }
}

function dataArray(value: unknown): LocationChoice[] {
  const raw = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as Record<string, unknown>).data)
      ? (value as Record<string, unknown>).data as unknown[]
      : [];
  return raw.map((item): LocationChoice | null => {
    if (!item || typeof item !== 'object') return null;
    const row = item as Record<string, unknown>;
    const id = Number(row.id ?? row.location_id ?? row.subdistrict_id);
    if (!Number.isFinite(id)) return null;
    const subdistrictName = String(row.subdistrict_name ?? row.subdistrictName ?? '');
    const cityName = String(row.city_name ?? row.cityName ?? '');
    const provinceName = String(row.province_name ?? row.provinceName ?? '');
    const postalCode = String(row.postal_code ?? row.postalCode ?? row.zip_code ?? row.zipCode ?? '').trim();
    const postalCodesValue = row.postal_codes ?? row.postalCodes;
    const postalCodes = Array.isArray(postalCodesValue)
      ? postalCodesValue.map((code) => {
        if (code && typeof code === 'object') {
          const postal = code as Record<string, unknown>;
          return String(postal.postal_code ?? postal.postalCode ?? postal.code ?? postal.zip_code ?? postal.zipCode ?? '').trim();
        }
        return String(code).trim();
      }).filter(Boolean)
      : undefined;
    return {
      id,
      display: String(row.display ?? [subdistrictName, cityName, provinceName].filter(Boolean).join(', ')),
      subdistrictName,
      cityName,
      provinceName,
      postalCode: postalCode || undefined,
      postalCodes
    };
  }).filter((item): item is LocationChoice => Boolean(item));
}

function selectLocation(choice: LocationChoice): void {
  selectedLocation = choice;
  invalidateQuote();
  locationSearch.value = choice.display;
  field('shipping-subdistrict').value = choice.subdistrictName || '';
  field('shipping-city').value = choice.cityName || '';
  field('shipping-province').value = choice.provinceName || '';
  postalCodeInput.value = choice.postalCode || '';
  postalCodeOptions.replaceChildren();
  postalCodeOptions.hidden = true;
  locationResults.replaceChildren();
  locationResults.removeAttribute('aria-busy');
  const selected = document.createElement('p');
  selected.setAttribute('role', 'status');
  selected.textContent = `Lokasi dipilih: ${choice.display}`;
  locationResults.append(selected);
  setCheckoutStatus('Lokasi dipilih. Menyiapkan kode pos dan pilihan kurir…');
  void loadPostalCodes(choice);
}

function field(id: string): HTMLInputElement {
  return byId<HTMLInputElement>(id);
}

function destination(): { location_id: number; postal_code: string } | null {
  const postalCode = field('shipping-postal-code').value.trim();
  if (!selectedLocation || !postalCode) return null;
  return { location_id: selectedLocation.id, postal_code: postalCode };
}

async function loadShippingOptionsAutomatically(): Promise<void> {
  const target = destination();
  if (!paymentMethodSelect.value) {
    setShippingHelp('Pilih metode pembayaran untuk memuat pilihan kurir.', 'error');
    return;
  }
  if (!target) {
    setShippingHelp('Pilih lokasi dan isi kode pos untuk memuat pilihan kurir.', 'error');
    return;
  }
  if (!liveCatalogLoaded || !livePricingVerified || !paymentMethods.length || !cart.length) {
    setShippingHelp('Pilihan kurir akan muncul otomatis setelah katalog dan harga live Scalev siap.');
    return;
  }
  const requestId = ++shippingRequestId;
  selectedShipping = null;
  checkoutSummaryReady = false;
  shippingOptions.replaceChildren();
  checkoutSummary.hidden = true;
  updateActionState();
  setShippingHelp('Mengambil pilihan kurir dari Scalev…');
  try {
    const { data } = await client.fetch<unknown>('/public/checkout/shipping-options', {
      method: 'POST',
      body: JSON.stringify({ items: checkoutItems(cart), destination: target, payment_method: paymentMethodSelect.value })
    });
    if (requestId !== shippingRequestId) return;
    const options = dataArrayShipping(data);
    if (!options.length) {
      setShippingHelp('Belum ada pilihan kurir untuk tujuan atau metode pembayaran ini.', 'error');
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
    setShippingHelp('Pilih kurir untuk melihat ringkasan checkout.');
  } catch (error) {
    if (requestId !== shippingRequestId) return;
    setShippingHelp(`Pilihan kurir gagal dimuat: ${errorMessage(error)}`, 'error');
  }
}

function dataArrayShipping(value: unknown): ShippingOption[] {
  const raw = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as Record<string, unknown>).data)
      ? (value as Record<string, unknown>).data as unknown[]
      : [];
  return raw.map(normalizeShipping).filter((item): item is ShippingOption => Boolean(item));
}

function selectShipping(option: ShippingOption, button: HTMLButtonElement): void {
  selectedShipping = option;
  checkoutSummaryReady = false;
  shippingOptions.querySelectorAll('.shipping-option').forEach((item) => item.classList.remove('selected'));
  button.classList.add('selected');
  updateActionState();
  void loadCheckoutSummary();
}

function invalidateQuote(): void {
  shippingRequestId += 1;
  selectedShipping = null;
  checkoutSummaryReady = false;
  shippingOptions.replaceChildren();
  checkoutSummary.hidden = true;
  updateActionState();
}

async function loadCheckoutSummary(): Promise<void> {
  const target = destination();
  if (!target || !selectedShipping) return;
  checkoutSummaryReady = false;
  updateActionState();
  setCheckoutStatus('Menghitung ringkasan checkout…');
  try {
    const { data } = await client.fetch<unknown>('/public/checkout/summary', {
      method: 'POST',
      body: JSON.stringify({
        items: checkoutItems(cart),
        destination: target,
        courier_service_id: selectedShipping.courierServiceId,
        warehouse_unique_id: selectedShipping.warehouseUniqueId,
        courier_aggregator_code: selectedShipping.courierAggregatorCode,
        payment_method: paymentMethodSelect.value
      })
    });
    const summary = objectFromEnvelope(data);
    const total = summaryTotal(summary);
    if (total === null) throw new Error('Scalev tidak mengembalikan total checkout yang valid.');
    checkoutSummary.replaceChildren(
      summaryRow('Harga produk', summary.product_price),
      summaryRow('Ongkir', summary.shipping_cost),
      summaryRow(String(summary.other_income_name || 'Biaya lain'), summary.other_income),
      summaryRow('Biaya layanan', summary.service_fee),
      summaryRow('Total', total, true)
    );
    checkoutSummary.hidden = false;
    checkoutSummaryReady = true;
    updateActionState();
    setCheckoutStatus('Ringkasan siap. Periksa data sebelum membuat pesanan.');
  } catch (error) {
    checkoutSummaryReady = false;
    updateActionState();
    setCheckoutStatus(`Ringkasan checkout gagal: ${errorMessage(error)}`, 'error');
  }
}

async function submitOrder(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const target = destination();
  if (!liveCatalogLoaded || !livePricingVerified) {
    setCheckoutStatus('Checkout live belum tersedia karena katalog dan harga Scalev belum terverifikasi.', 'error');
    return;
  }
  if (!target || !selectedShipping || !checkoutSummaryReady || !cart.length) {
    setCheckoutStatus('Lengkapi lokasi, kurir, pembayaran, dan ringkasan checkout terlebih dahulu.', 'error');
    return;
  }
  const formData = new FormData(checkoutForm);
  const payload: Record<string, unknown> = {
    items: checkoutItems(cart),
    customer_name: String(formData.get('customer_name') || '').trim(),
    customer_phone: String(formData.get('customer_phone') || '').trim(),
    shipping_address: String(formData.get('shipping_address') || '').trim(),
    shipping_province: String(formData.get('shipping_province') || '').trim(),
    shipping_city: String(formData.get('shipping_city') || '').trim(),
    shipping_subdistrict: String(formData.get('shipping_subdistrict') || '').trim(),
    shipping_postal_code: target.postal_code,
    shipping_location_id: target.location_id,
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
    const { data } = await client.fetch<unknown>('/public/checkout', { method: 'POST', body: JSON.stringify(payload) });
    const order = unwrapOrder(data);
    const redirectUrl = safeHttpUrl(order.redirect_url);
    if (!redirectUrl) throw new Error('Scalev tidak mengembalikan redirect pembayaran.');
    window.location.assign(redirectUrl);
  } catch (error) {
    setCheckoutStatus(`Checkout gagal: ${errorMessage(error)}`, 'error');
    updateActionState();
  }
}

function unwrapOrder(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== 'object') return {};
  const object = payload as Record<string, unknown>;
  return object.data && typeof object.data === 'object' && !Array.isArray(object.data)
    ? object.data as Record<string, unknown>
    : object;
}

async function hydrateCheckout(): Promise<void> {
  renderOrder();
  setCheckoutStatus('Memuat katalog dan harga live Scalev…');
  updateLiveWarning();
  try {
    const result = await loadLiveCatalog(client);
    catalog = result.catalog;
    const synced = syncCartWithCatalog(cart, catalog);
    cart = synced.cart;
    if (synced.changed) saveCart(cart);
    liveCatalogLoading = false;
    liveCatalogLoaded = true;
    livePricingVerified = result.liveVariantCount > 0;
    renderOrder();
    setCheckoutStatus(liveCatalogLoaded ? 'Katalog dan harga live siap. Isi alamat untuk melanjutkan.' : 'Keranjang kosong. Kembali ke katalog untuk memilih produk.', liveCatalogLoaded ? 'normal' : 'error');
  } catch (error) {
    liveCatalogLoading = false;
    liveCatalogLoaded = false;
    livePricingVerified = false;
    setCheckoutStatus(`Katalog live belum siap: ${errorMessage(error)}`, 'error');
  }
  updateLiveWarning();
  updateActionState();
  await loadPayments();
  if (selectedLocation && destination()) scheduleShippingOptionsLoad(0);
}

locationSearch.addEventListener('input', scheduleLocationSearch);
paymentMethodSelect.addEventListener('change', () => {
  invalidateQuote();
  scheduleShippingOptionsLoad();
});
postalCodeInput.addEventListener('input', () => {
  invalidateQuote();
  scheduleShippingOptionsLoad();
});
checkoutForm.addEventListener('submit', (event) => void submitOrder(event));

renderPaymentMethods();
void hydrateCheckout();
