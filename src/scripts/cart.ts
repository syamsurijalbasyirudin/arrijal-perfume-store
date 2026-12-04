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
const client = new StorefrontClient(runtimeConfig(body));
let cart: CartLine[] = loadCart();
let catalog: CatalogProduct[] = [...fallbackCatalog];

const cartItems = byId<HTMLDivElement>('cart-items');
const cartEmpty = byId<HTMLDivElement>('cart-empty');
const cartCount = byId<HTMLElement>('cart-count');
const cartItemCount = byId<HTMLElement>('cart-item-count');
const cartTotal = byId<HTMLElement>('cart-total');
const cartStatus = byId<HTMLElement>('cart-status');
const cartCheckout = byId<HTMLButtonElement>('cart-checkout');
const cartLiveStrip = byId<HTMLElement>('cart-live-strip');

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemen #${id} tidak ditemukan.`);
  return element as T;
}

function setStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  cartStatus.textContent = message;
  cartStatus.dataset.tone = tone;
}

function createButton(label: string, className: string, handler: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}

function createQuantityControl(line: CartLine): HTMLElement {
  const controls = document.createElement('div');
  controls.className = 'cart-page-quantity';
  const minus = createButton('−', 'cart-quantity-button', () => changeQuantity(line.key, -1));
  minus.setAttribute('aria-label', `Kurangi ${line.productName} ${line.variantLabel}`);
  const output = document.createElement('output');
  output.textContent = String(line.quantity);
  output.setAttribute('aria-label', 'Jumlah');
  const plus = createButton('+', 'cart-quantity-button', () => changeQuantity(line.key, 1));
  plus.setAttribute('aria-label', `Tambah ${line.productName} ${line.variantLabel}`);
  controls.append(minus, output, plus);
  return controls;
}

function productForLine(line: CartLine): CatalogProduct | undefined {
  return catalog.find((product) => product.id === line.productId)
    || fallbackCatalog.find((product) => product.id === line.productId);
}

function createVariantSelector(line: CartLine): HTMLElement {
  const product = productForLine(line);
  if (!product || product.variants.length < 2) {
    const label = document.createElement('span');
    label.className = 'cart-page-item-variant';
    label.textContent = line.variantLabel;
    return label;
  }
  const select = document.createElement('select');
  select.className = 'cart-page-item-variant';
  select.setAttribute('aria-label', `Pilih ukuran ${line.productName}`);
  product.variants.forEach((variant) => {
    const option = document.createElement('option');
    option.value = String(variant.id);
    option.textContent = variant.optionLabel;
    option.selected = variant.id === line.variantId;
    select.append(option);
  });
  select.addEventListener('change', () => changeVariant(line.key, Number(select.value)));
  return select;
}

function createCartItem(line: CartLine): HTMLElement {
  const article = document.createElement('article');
  article.className = 'cart-page-item';
  const mediaLink = document.createElement('a');
  mediaLink.className = 'cart-page-item-media';
  const slug = productSlug(line.productId);
  mediaLink.href = slug ? `/product?slug=${encodeURIComponent(slug)}` : '/';
  const image = document.createElement('img');
  image.src = imageUrl(line.image);
  image.alt = line.productName;
  mediaLink.append(image);

  const content = document.createElement('div');
  content.className = 'cart-page-item-content';
  const tag = document.createElement('span');
  tag.className = 'product-tag';
  tag.textContent = 'Arrijal Perfume';
  const title = document.createElement('h3');
  const titleLink = document.createElement('a');
  titleLink.href = mediaLink.href;
  titleLink.textContent = line.productName;
  title.append(titleLink);
  const amount = document.createElement('strong');
  amount.className = 'cart-page-item-price';
  amount.textContent = formatIDR(line.price * line.quantity);
  const subtotal = document.createElement('span');
  subtotal.className = 'cart-page-item-subtotal';
  subtotal.textContent = `Subtotal: ${formatIDR(line.price * line.quantity)}`;
  content.append(tag, title, createVariantSelector(line), amount, subtotal);

  const actions = document.createElement('div');
  actions.className = 'cart-page-item-actions';
  const remove = createButton('×', 'cart-page-remove', () => removeLine(line.key));
  remove.setAttribute('aria-label', `Hapus ${line.productName} ${line.variantLabel}`);
  remove.title = 'Hapus item';
  actions.append(remove, createQuantityControl(line));
  article.append(mediaLink, content, actions);
  return article;
}

function productSlug(productId: number): string {
  return catalog.find((product) => product.id === productId)?.slug
    || fallbackCatalog.find((product) => product.id === productId)?.slug
    || '';
}

function changeVariant(key: string, variantId: number): void {
  const line = cart.find((item) => item.key === key);
  const product = line ? productForLine(line) : undefined;
  const variant = product?.variants.find((item) => item.id === variantId);
  if (!line || !product || !variant || variant.id === line.variantId) return;
  const nextKey = `${product.id}-${variant.id}`;
  const duplicate = cart.find((item) => item.key === nextKey && item.key !== key);
  if (duplicate) {
    duplicate.quantity = Math.min(99, duplicate.quantity + line.quantity);
    cart = cart.filter((item) => item.key !== key);
  } else {
    line.key = nextKey;
    line.variantId = variant.id;
    line.variantLabel = variant.optionLabel;
    line.price = variant.price;
    line.image = imageUrl(variant.image || product.images[0]);
  }
  saveCart(cart);
  render();
  setStatus(`Varian ${variant.optionLabel} dipilih.`);
}

function render(): void {
  const quantity = cartQuantity(cart);
  const amount = cartAmount(cart);
  cartItems.replaceChildren();
  cartCount.textContent = String(quantity);
  cartItemCount.textContent = `${quantity} item${quantity === 1 ? '' : ''}`;
  cartTotal.textContent = formatIDR(amount);
  cartCheckout.disabled = cart.length === 0;
  cartEmpty.hidden = cart.length > 0;
  cartLiveStrip.hidden = cart.length === 0;
  if (cart.length) cart.forEach((line) => cartItems.append(createCartItem(line)));
}

function changeQuantity(key: string, amount: number): void {
  const line = cart.find((item) => item.key === key);
  if (!line) return;
  line.quantity = Math.max(0, Math.min(99, line.quantity + amount));
  if (line.quantity === 0) cart = cart.filter((item) => item.key !== key);
  saveCart(cart);
  render();
}

function removeLine(key: string): void {
  cart = cart.filter((line) => line.key !== key);
  saveCart(cart);
  render();
}

function goToCheckout(): void {
  if (!cart.length) return;
  window.location.assign('/checkout/');
}

async function syncLiveCart(): Promise<void> {
  if (!cart.length) {
    setStatus('Keranjang masih kosong.');
    return;
  }
  try {
    const result = await loadLiveCatalog(client);
    catalog = result.catalog;
    const synced = syncCartWithCatalog(cart, catalog);
    cart = synced.cart;
    if (synced.changed) saveCart(cart);
    render();
    setStatus(`Harga dan varian terverifikasi dari Scalev — ${result.liveProductCount} produk live, ${result.liveVariantCount} varian.`);
  } catch (error) {
    setStatus(`Data live belum tersinkron; menampilkan cart tersimpan (${errorMessage(error)}).`, 'error');
  }
}

cartCheckout.addEventListener('click', goToCheckout);
render();
void syncLiveCart();
