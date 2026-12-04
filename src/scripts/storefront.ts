import { fallbackCatalog, formatIDR, type CatalogProduct, type CatalogVariant } from '../data/catalog';
import {
  cartAmount,
  cartQuantity,
  errorMessage,
  imageUrl,
  loadCart,
  loadLiveCatalog,
  runtimeConfig,
  saveCart,
  selectedVariant,
  StorefrontClient,
  syncCartWithCatalog,
  type CartLine
} from './storefront-api';

const body = document.body;
const clientConfig = runtimeConfig(body);
let catalog: CatalogProduct[] = [...fallbackCatalog];
let cart: CartLine[] = loadCart();
let liveCatalogLoaded = false;
let livePricingVerified = false;
let liveItemCount: number | null = null;
let liveProductCount = 0;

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

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemen #${id} tidak ditemukan.`);
  return element as T;
}

function setStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  dataStatus.textContent = message;
  dataStatus.dataset.tone = tone;
}

function createButton(label: string, className: string, handler: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `button ${className}`;
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}

function productUrl(product: CatalogProduct): string {
  return `/product?slug=${encodeURIComponent(product.slug)}`;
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
  const initialVariant = product.variants.find((variant) => variant.optionLabel === preferredSize) || product.variants[0];
  const link = productUrl(product);

  const mediaLink = document.createElement('a');
  mediaLink.className = 'product-media-link';
  mediaLink.href = link;
  mediaLink.setAttribute('aria-label', `Lihat detail ${product.name}`);
  const media = document.createElement('div');
  media.className = 'product-media';
  const image = document.createElement('img');
  image.src = imageUrl(initialVariant?.image || product.images[0]);
  image.alt = product.name;
  image.loading = 'lazy';
  media.append(image);
  mediaLink.append(media);

  const content = document.createElement('div');
  content.className = 'product-body';
  const tag = document.createElement('span');
  tag.className = 'product-tag';
  tag.textContent = 'Arrijal Perfume';
  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.className = 'product-title-link';
  titleLink.href = link;
  titleLink.textContent = product.name;
  title.append(titleLink);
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
    option.selected = variant.id === initialVariant?.id;
    select.append(option);
  });
  select.addEventListener('change', () => {
    const variant = selectedVariant(product, select.value);
    if (variant) image.src = imageUrl(variant.image || product.images[0]);
  });

  const buttons = document.createElement('div');
  buttons.className = 'card-buttons';
  const detailLink = document.createElement('a');
  detailLink.className = 'button button-outline';
  detailLink.href = link;
  detailLink.textContent = 'Lihat detail';
  const addButton = createButton('Tambah', 'button-dark', () => addToCart(product, selectedVariant(product, select.value)));
  addButton.disabled = !product.variants.length;
  buttons.append(detailLink, addButton);
  actions.append(select, buttons);
  content.append(tag, title, description, actions);
  article.append(mediaLink, content);
  return article;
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
  saveCart(cart);
  renderCart();
  openCart();
}

function renderCart(): void {
  cartCount.textContent = String(cartQuantity(cart));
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
  cartSubtotal.textContent = formatIDR(cartAmount(cart));
  cartTotal.textContent = formatIDR(cartAmount(cart));
  checkoutButton.disabled = cart.length === 0;
}

function changeQuantity(key: string, amount: number): void {
  const line = cart.find((item) => item.key === key);
  if (!line) return;
  line.quantity += amount;
  if (line.quantity <= 0) cart = cart.filter((item) => item.key !== key);
  saveCart(cart);
  renderCart();
}

function removeLine(key: string): void {
  cart = cart.filter((line) => line.key !== key);
  saveCart(cart);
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

function goToCheckout(): void {
  if (!cart.length) return;
  window.location.assign('/checkout');
}

async function hydrateLiveCatalog(): Promise<void> {
  renderCatalog();
  try {
    const result = await loadLiveCatalog(new StorefrontClient(clientConfig));
    catalog = result.catalog;
    liveItemCount = result.liveItemCount;
    liveProductCount = result.liveProductCount;
    liveCatalogLoaded = true;
    livePricingVerified = result.liveVariantCount > 0;
    const synced = syncCartWithCatalog(cart, catalog);
    cart = synced.cart;
    if (synced.changed) saveCart(cart);
    renderCart();
    const itemNote = liveItemCount === null ? '' : ` dari ${liveItemCount} item live`;
    setStatus(`Katalog live dari Scalev Storefront API — ${liveProductCount} produk${itemNote}, ${result.liveVariantCount} varian.`);
    renderCatalog();
  } catch (error) {
    liveCatalogLoaded = false;
    livePricingVerified = false;
    setStatus(`Katalog preview tampil — data live belum dimuat (${errorMessage(error)}).`, 'error');
  }
}

catalogSearch.addEventListener('input', renderCatalog);
catalogFilter.addEventListener('change', renderCatalog);
cartButton.addEventListener('click', openCart);
cartOverlay.addEventListener('click', closeCart);
checkoutButton.addEventListener('click', goToCheckout);
document.querySelectorAll<HTMLElement>('[data-close-cart]').forEach((element) => element.addEventListener('click', closeCart));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !cartDrawer.hidden) closeCart();
});

renderCart();
renderCatalog();
void hydrateLiveCatalog();

void liveCatalogLoaded;
void livePricingVerified;
