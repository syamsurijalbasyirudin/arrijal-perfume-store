import { fallbackCatalog, formatIDR, type CatalogProduct } from '../data/catalog';
import {
  applyLivePricing,
  cartAmount,
  cartQuantity,
  errorMessage,
  imageUrl,
  loadCart,
  loadLiveProduct,
  runtimeConfig,
  saveCart,
  selectedVariant,
  type CartLine,
  StorefrontClient
} from './storefront-api';

const body = document.body;
const client = new StorefrontClient(runtimeConfig(body));
const slug = new URLSearchParams(window.location.search).get('slug') || '';
let product: CatalogProduct | null = fallbackCatalog.find((item) => item.slug === slug) || fallbackCatalog[0] || null;
let cart: CartLine[] = loadCart();

const productStatus = byId<HTMLElement>('product-status');
const productImage = byId<HTMLImageElement>('product-image');
const productThumbs = byId<HTMLDivElement>('product-thumbs');
const productTitle = byId<HTMLElement>('product-title');
const productDescription = byId<HTMLElement>('product-description');
const productPrice = byId<HTMLElement>('product-price');
const productVariant = byId<HTMLSelectElement>('product-variant');
const productAdd = byId<HTMLButtonElement>('product-add');
const selectionStatus = byId<HTMLElement>('product-selection-status');
const breadcrumbProduct = byId<HTMLElement>('breadcrumb-product');
const cartButton = byId<HTMLButtonElement>('cart-button');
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

function renderProduct(): void {
  if (!product) return;
  document.title = `${product.name} — Arrijal Perfume`;
  breadcrumbProduct.textContent = product.name;
  productTitle.textContent = product.name;
  productDescription.textContent = product.description;
  productVariant.replaceChildren();
  product.variants.forEach((variant) => {
    const option = document.createElement('option');
    option.value = String(variant.id);
    option.textContent = `${variant.optionLabel} — ${formatIDR(variant.price)}`;
    productVariant.append(option);
  });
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
  const variant = selectedVariant(product, productVariant.value);
  if (!variant) {
    productPrice.textContent = 'Varian belum tersedia';
    productAdd.disabled = true;
    return;
  }
  productPrice.textContent = formatIDR(variant.price);
  productImage.src = imageUrl(variant.image || product.images[0]);
  productAdd.disabled = false;
}

function addSelectedToCart(): void {
  if (!product) return;
  const variant = selectedVariant(product, productVariant.value);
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
  selectionStatus.textContent = `${variant.optionLabel} ditambahkan ke keranjang.`;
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
  cartSubtotal.textContent = formatIDR(cartAmount(cart));
  cartTotal.textContent = formatIDR(cartAmount(cart));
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

async function loadProduct(): Promise<void> {
  if (!slug) {
    setStatus('Produk tidak dipilih. Kembali ke katalog untuk memilih produk.', 'error');
    return;
  }
  try {
    const liveProduct = await loadLiveProduct(client, slug);
    const [pricedProduct] = await applyLivePricing(client, [liveProduct]);
    product = pricedProduct;
    renderProduct();
    setStatus('Detail produk dan harga live Scalev berhasil dimuat.');
  } catch (error) {
    if (product && product.slug === slug) {
      renderProduct();
      setStatus(`Detail live belum tersedia; menampilkan data preview (${errorMessage(error)}).`, 'error');
    } else {
      setStatus(`Detail produk gagal dimuat: ${errorMessage(error)}`, 'error');
      productAdd.disabled = true;
    }
  }
}

productVariant.addEventListener('change', updateSelection);
productAdd.addEventListener('click', addSelectedToCart);
cartButton.addEventListener('click', openCart);
cartOverlay.addEventListener('click', closeCart);
document.querySelectorAll<HTMLElement>('[data-close-cart]').forEach((element) => element.addEventListener('click', closeCart));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !cartDrawer.hidden) closeCart();
});

renderCart();
renderProduct();
void loadProduct();
