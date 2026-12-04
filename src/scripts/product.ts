import { fallbackCatalog, formatIDR, type CatalogProduct } from '../data/catalog';
import {
  applyLivePricing,
  cartAmount,
  cartQuantity,
  errorMessage,
  imageUrl,
  loadCart,
  loadLiveCatalog,
  loadLiveProduct,
  runtimeConfig,
  saveCart,
  selectedVariant,
  StorefrontClient,
  type CartLine
} from './storefront-api';

const body = document.body;
const client = new StorefrontClient(runtimeConfig(body));
const slug = new URLSearchParams(window.location.search).get('slug') || '';
let product: CatalogProduct | null = fallbackCatalog.find((item) => item.slug === slug) || fallbackCatalog[0] || null;
let catalog: CatalogProduct[] = [...fallbackCatalog];
let cart: CartLine[] = loadCart();
let quantity = 1;
let selectedVariantId: string | undefined;

const productStatus = byId<HTMLElement>('product-status');
const productImage = byId<HTMLImageElement>('product-image');
const productThumbs = byId<HTMLDivElement>('product-thumbs');
const productTitle = byId<HTMLElement>('product-title');
const productLede = byId<HTMLElement>('product-lede');
const productDescription = byId<HTMLElement>('product-description');
const productSizes = byId<HTMLElement>('product-sizes');
const productPrice = byId<HTMLElement>('product-price');
const productVariantOptions = byId<HTMLDivElement>('product-variant-options');
const productAdd = byId<HTMLButtonElement>('product-add');
const productMinus = byId<HTMLButtonElement>('product-minus');
const productPlus = byId<HTMLButtonElement>('product-plus');
const productQuantity = byId<HTMLOutputElement>('product-quantity');
const selectionStatus = byId<HTMLElement>('product-selection-status');
const breadcrumbProduct = byId<HTMLElement>('breadcrumb-product');
const otherProducts = byId<HTMLDivElement>('other-products');
const otherProductsEmpty = byId<HTMLElement>('other-products-empty');
const cartCount = byId<HTMLElement>('cart-count');
const cartOverlay = byId<HTMLDivElement>('cart-overlay');
const cartDrawer = byId<HTMLElement>('cart-drawer');
const cartLines = byId<HTMLDivElement>('cart-lines');
const cartSubtotal = byId<HTMLElement>('cart-subtotal');
const cartTotal = byId<HTMLElement>('cart-total');

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemen #${id} tidak ditemukan.`);
  return element as T;
}

function setStatus(message: string, tone: 'normal' | 'error' = 'normal'): void {
  productStatus.textContent = message;
  productStatus.dataset.tone = tone;
}

function createButton(label: string, className: string, handler: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `button ${className}`;
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}

function productUrl(item: CatalogProduct): string {
  return `/product?slug=${encodeURIComponent(item.slug)}`;
}

function renderProduct(): void {
  if (!product) return;
  document.title = `${product.name} — Arrijal Perfume`;
  breadcrumbProduct.textContent = product.name;
  productTitle.textContent = product.name;
  productLede.textContent = product.description;
  productDescription.textContent = product.description;
  const availableVariantIds = product.variants.map((variant) => String(variant.id));
  if (!selectedVariantId || !availableVariantIds.includes(selectedVariantId)) {
    selectedVariantId = availableVariantIds[0];
  }
  productVariantOptions.replaceChildren();
  product.variants.forEach((variant) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = `variant-option${String(variant.id) === selectedVariantId ? ' selected' : ''}`;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(String(variant.id) === selectedVariantId));
    option.textContent = variant.optionLabel;
    option.addEventListener('click', () => {
      selectedVariantId = String(variant.id);
      updateSelection();
    });
    productVariantOptions.append(option);
  });
  productSizes.textContent = product.variants.map((variant) => variant.optionLabel).join(' · ') || 'Belum tersedia';
  productAdd.disabled = product.variants.length === 0;
  renderGallery();
  updateSelection();
}

function galleryImages(): string[] {
  if (!product) return ['/favicon.svg'];
  const values = [
    ...product.images,
    ...product.variants.map((variant) => variant.image || '')
  ].map((value) => imageUrl(value)).filter((value) => value !== '/favicon.svg');
  return [...new Set(values)].length ? [...new Set(values)] : ['/favicon.svg'];
}

function renderGallery(): void {
  if (!product) return;
  const images = galleryImages();
  productThumbs.replaceChildren();
  productImage.src = images[0];
  productImage.alt = product.name;
  images.forEach((src, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `product-thumb${index === 0 ? ' selected' : ''}`;
    button.setAttribute('aria-label', `Tampilkan foto ${index + 1} ${product!.name}`);
    const image = document.createElement('img');
    image.src = src;
    image.alt = '';
    image.loading = 'lazy';
    button.append(image);
    button.addEventListener('click', () => {
      productImage.src = src;
      productThumbs.querySelectorAll('.product-thumb').forEach((item) => item.classList.remove('selected'));
      button.classList.add('selected');
    });
    productThumbs.append(button);
  });
}

function updateSelection(): void {
  if (!product) return;
  const variant = selectedVariant(product, selectedVariantId);
  productVariantOptions.querySelectorAll<HTMLButtonElement>('.variant-option').forEach((option) => {
    const selected = option.textContent === variant?.optionLabel;
    option.classList.toggle('selected', selected);
    option.setAttribute('aria-selected', String(selected));
  });
  if (!variant) {
    productPrice.textContent = 'Varian belum tersedia';
    productAdd.disabled = true;
    return;
  }
  productPrice.textContent = formatIDR(variant.price);
  productImage.src = imageUrl(variant.image || product.images[0]);
  productAdd.disabled = false;
}

function updateQuantity(next: number): void {
  quantity = Math.max(1, Math.min(99, next));
  productQuantity.value = String(quantity);
}

function addSelectedToCart(): void {
  if (!product) return;
  const variant = selectedVariant(product, selectedVariantId);
  if (!variant) return;
  const key = `${product.id}-${variant.id}`;
  const existing = cart.find((line) => line.key === key);
  if (existing) existing.quantity += quantity;
  else {
    cart.push({
      key,
      productId: product.id,
      variantId: variant.id,
      productName: product.name,
      variantLabel: variant.optionLabel,
      price: variant.price,
      image: imageUrl(variant.image || product.images[0]),
      quantity
    });
  }
  saveCart(cart);
  renderCart();
  selectionStatus.textContent = `${quantity} × ${variant.optionLabel} ditambahkan ke keranjang.`;
  updateQuantity(1);
  window.location.assign('/cart/');
}

function renderOtherProducts(): void {
  if (!product) return;
  const products = catalog.filter((item) => item.slug !== product!.slug).slice(0, 4);
  otherProducts.replaceChildren();
  otherProductsEmpty.hidden = products.length > 0;
  products.forEach((item) => {
    const card = document.createElement('article');
    card.className = 'other-product-card';
    const link = document.createElement('a');
    link.href = productUrl(item);
    link.className = 'other-product-image-link';
    link.setAttribute('aria-label', `Lihat detail ${item.name}`);
    const image = document.createElement('img');
    image.src = imageUrl(item.images[0]);
    image.alt = item.name;
    image.loading = 'lazy';
    link.append(image);
    const content = document.createElement('div');
    content.className = 'other-product-card-body';
    const tag = document.createElement('span');
    tag.className = 'other-product-meta';
    tag.textContent = 'Arrijal Perfume';
    const title = document.createElement('h3');
    const titleLink = document.createElement('a');
    titleLink.href = productUrl(item);
    titleLink.textContent = item.name;
    title.append(titleLink);
    const variant = item.variants[0];
    const price = document.createElement('p');
    price.className = 'other-product-detail';
    price.textContent = variant ? `${variant.optionLabel} · ${formatIDR(variant.price)}` : 'Lihat detail';
    content.append(tag, title, price);
    card.append(link, content);
    otherProducts.append(card);
  });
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
      const minus = createButton('−', 'button-ghost', () => changeCartQuantity(line.key, -1));
      const cartQty = document.createElement('span');
      cartQty.textContent = String(line.quantity);
      const plus = createButton('+', 'button-ghost', () => changeCartQuantity(line.key, 1));
      controls.append(minus, cartQty, plus);
      info.append(title, variant, amount, controls);
      const remove = createButton('Hapus', 'cart-remove', () => removeLine(line.key));
      row.append(image, info, remove);
      cartLines.append(row);
    });
  }
  cartSubtotal.textContent = formatIDR(cartAmount(cart));
  cartTotal.textContent = formatIDR(cartAmount(cart));
}

function changeCartQuantity(key: string, amount: number): void {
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

function closeCart(): void {
  cartOverlay.hidden = true;
  cartDrawer.hidden = true;
  body.classList.remove('no-scroll');
}

async function loadProduct(): Promise<void> {
  if (!slug) {
    setStatus('Produk tidak dipilih. Kembali ke katalog untuk memilih produk.', 'error');
    return;
  }
  try {
    const liveProduct = await loadLiveProduct(client, slug);
    const [pricedProduct] = await applyLivePricing(client, [liveProduct]);
    product = pricedProduct;
    catalog = [
      ...catalog.filter((item) => item.slug !== product!.slug),
      product
    ];
    renderProduct();
    renderOtherProducts();
    setStatus('Detail produk live Scalev berhasil dimuat.');
    void loadOtherProducts();
  } catch (error) {
    if (product && product.slug === slug) {
      renderProduct();
      renderOtherProducts();
      setStatus(`Detail live belum tersedia; menampilkan data preview (${errorMessage(error)}).`, 'error');
      void loadOtherProducts();
    } else {
      setStatus(`Detail produk gagal dimuat: ${errorMessage(error)}`, 'error');
      productAdd.disabled = true;
    }
  }
}

async function loadOtherProducts(): Promise<void> {
  try {
    const result = await loadLiveCatalog(client);
    catalog = result.catalog;
    renderOtherProducts();
  } catch {
    // The current product remains usable if other products cannot be loaded.
  }
}

productMinus.addEventListener('click', () => updateQuantity(quantity - 1));
productPlus.addEventListener('click', () => updateQuantity(quantity + 1));
productAdd.addEventListener('click', addSelectedToCart);
cartOverlay.addEventListener('click', closeCart);
document.querySelectorAll<HTMLElement>('[data-close-cart]').forEach((element) => element.addEventListener('click', closeCart));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !cartDrawer.hidden) closeCart();
});

renderCart();
renderProduct();
renderOtherProducts();
void loadProduct();
