import { fallbackCatalog, formatIDR, type CatalogProduct } from '../data/catalog';
import {
  cartAmount,
  cartQuantity,
  errorMessage,
  imageUrl,
  loadCart,
  loadLiveCatalog,
  runtimeConfig,
  saveCart,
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
const categoryTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-size-filter]'));
const dataStatus = byId<HTMLElement>('data-status');
const cartButton = byId<HTMLButtonElement>('cart-button');
const cartCount = byId<HTMLElement>('cart-count');
const cartOverlay = byId<HTMLDivElement>('cart-overlay');
const cartDrawer = byId<HTMLElement>('cart-drawer');
const cartLines = byId<HTMLDivElement>('cart-lines');
const cartSubtotal = byId<HTMLElement>('cart-subtotal');
const cartTotal = byId<HTMLElement>('cart-total');
const checkoutButton = byId<HTMLButtonElement>('checkout-button');
const heroSlider = byId<HTMLElement>('hero-slider');
const heroSlides = Array.from(document.querySelectorAll<HTMLElement>('[data-hero-slide]'));
const heroDots = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-hero-dot]'));
const heroPrevious = byId<HTMLButtonElement>('hero-previous');
const heroNext = byId<HTMLButtonElement>('hero-next');
const heroSlideCount = byId<HTMLElement>('hero-slide-count');
const heroAnnouncement = byId<HTMLElement>('hero-announcement');
let heroProducts: CatalogProduct[] = fallbackCatalog.slice(0, 4);
let heroIndex = 0;
let heroTimer: ReturnType<typeof setInterval> | undefined;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemen #${id} tidak ditemukan.`);
  return element as T;
}

function setStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  dataStatus.textContent = message;
  dataStatus.dataset.tone = tone;
}

function setHeroProducts(products: CatalogProduct[]): void {
  heroProducts = products.slice(0, heroSlides.length);
  heroProducts.forEach((product, index) => {
    const slide = heroSlides[index];
    if (!slide) return;
    const variant = product.variants[0];
    const detailUrl = productUrl(product);
    const title = slide.querySelector<HTMLElement>('[data-hero-title]');
    const description = slide.querySelector<HTMLElement>('[data-hero-description]');
    const price = slide.querySelector<HTMLElement>('[data-hero-price]');
    const options = slide.querySelector<HTMLElement>('[data-hero-options]');
    const detail = slide.querySelector<HTMLAnchorElement>('[data-hero-detail]');
    const imageLink = slide.querySelector<HTMLAnchorElement>('[data-hero-image-link]');
    const image = slide.querySelector<HTMLImageElement>('[data-hero-image]');
    if (title) title.textContent = product.name;
    if (description) description.textContent = product.description;
    if (price) price.textContent = `Mulai ${formatIDR(variant?.price || 0)}`;
    if (options) options.textContent = product.variants.map((item) => item.optionLabel).join(' · ');
    if (detail) detail.href = detailUrl;
    if (imageLink) {
      imageLink.href = detailUrl;
      imageLink.setAttribute('aria-label', `Lihat detail ${product.name}`);
    }
    if (image) {
      image.src = imageUrl(variant?.image || product.images[0]);
      image.alt = product.name;
    }
  });
  updateHero(0, false);
}

function updateHero(index: number, announce = true): void {
  if (!heroSlides.length) return;
  heroIndex = (index + heroSlides.length) % heroSlides.length;
  heroSlides.forEach((slide, itemIndex) => {
    const active = itemIndex === heroIndex;
    slide.classList.toggle('is-active', active);
    slide.setAttribute('aria-hidden', String(!active));
  });
  heroDots.forEach((dot, itemIndex) => {
    const active = itemIndex === heroIndex;
    dot.classList.toggle('is-active', active);
    if (active) dot.setAttribute('aria-current', 'true');
    else dot.removeAttribute('aria-current');
  });
  heroSlideCount.textContent = `${heroIndex + 1} / ${heroProducts.length}`;
  if (announce) heroAnnouncement.textContent = `Slide ${heroIndex + 1}: ${heroProducts[heroIndex]?.name || ''}`;
}

function restartHeroTimer(): void {
  if (heroTimer) clearInterval(heroTimer);
  heroTimer = window.setInterval(() => updateHero(heroIndex + 1), 6500);
}

function stopHeroTimer(): void {
  if (heroTimer) clearInterval(heroTimer);
  heroTimer = undefined;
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

  const meta = document.createElement('div');
  meta.className = 'product-card-meta';
  const options = document.createElement('span');
  options.className = 'product-option-summary';
  options.textContent = product.variants.map((variant) => variant.optionLabel).join(' · ');
  const price = document.createElement('strong');
  price.className = 'product-card-price';
  price.textContent = `Mulai ${formatIDR(initialVariant?.price || 0)}`;
  meta.append(options, price);

  const detailLink = document.createElement('a');
  detailLink.className = 'card-detail-link';
  detailLink.href = link;
  detailLink.textContent = 'Lihat detail →';
  content.append(tag, title, description, meta, detailLink);
  article.append(mediaLink, content);
  return article;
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
    setHeroProducts(catalog);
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

heroPrevious.addEventListener('click', () => {
  updateHero(heroIndex - 1);
  restartHeroTimer();
});
heroNext.addEventListener('click', () => {
  updateHero(heroIndex + 1);
  restartHeroTimer();
});
heroDots.forEach((dot, index) => {
  dot.addEventListener('click', () => {
    updateHero(index);
    restartHeroTimer();
  });
});
heroSlider.addEventListener('mouseenter', stopHeroTimer);
heroSlider.addEventListener('mouseleave', restartHeroTimer);
heroSlider.addEventListener('focusin', stopHeroTimer);
heroSlider.addEventListener('focusout', (event) => {
  if (!heroSlider.contains(event.relatedTarget as Node | null)) restartHeroTimer();
});
if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) stopHeroTimer();
else restartHeroTimer();

catalogSearch.addEventListener('input', renderCatalog);
catalogFilter.addEventListener('change', renderCatalog);
categoryTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const value = tab.dataset.sizeFilter || '';
    catalogFilter.value = value;
    categoryTabs.forEach((item) => {
      const active = item === tab;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    renderCatalog();
  });
});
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
