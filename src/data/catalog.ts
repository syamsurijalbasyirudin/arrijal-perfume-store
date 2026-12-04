export type CatalogVariant = {
  id: number;
  optionLabel: string;
  name: string;
  price: number;
  /** Price returned by live Storefront API, when present. */
  livePrice?: number;
  image?: string;
};

export type CatalogProduct = {
  id: number;
  slug: string;
  name: string;
  description: string;
  images: string[];
  variants: CatalogVariant[];
};

const imageBase = {
  kasturi30: 'https://cdn.scalev.com/uploads/1796264932/ajk8WIdStS0etJUZFQTBfw/1796264932555-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp',
  kasturi50: 'https://cdn.scalev.com/uploads/1796264949/uso-8WTMSvfDBsFJ7uQ6-Q/1796264949150-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp',
  kasturi100: 'https://cdn.scalev.com/uploads/1796264959/b1eByLFbFKkZ9N_B-WNXbg/1796264959077-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp',
  baccarat30: 'https://cdn.scalev.id/uploads/1769910448/F-044SZnhcLkh0YBEfdObw/1769910448132-Gemini_Generated_Image_ka2f0qka2f0qka2f.webp',
  baccarat50: 'https://cdn.scalev.id/uploads/1769910452/3GFrxsEfUJ9dGJvZ1iX15A/1769910452165-Gemini_Generated_Image_ka2f0qka2f0qka2f.webp',
  baccarat100: 'https://cdn.scalev.id/uploads/1769910443/mX-w37CPP7JT9yyYBbs9-w/1769910443122-Gemini_Generated_Image_ka2f0qka2f0qka2f.webp',
  blackOpium30: 'https://cdn.scalev.id/uploads/1769910050/Ql5OVqxBIOApgawqTpn5hQ/1769910050260-Gemini_Generated_Image_grdaqcgrdaqcgrda.webp',
  blackOpium50: 'https://cdn.scalev.id/uploads/1769910055/clIhPDWZfM3gt8NjQW0ahQ/1769910055350-Gemini_Generated_Image_grdaqcgrdaqcgrda.webp',
  blackOpium100: 'https://cdn.scalev.id/uploads/1769910045/cB4Ad22k9z6rMVsZ0w-M4w/1769910045481-Gemini_Generated_Image_grdaqcgrdaqcgrda.webp',
  scandalous30: 'https://cdn.scalev.id/uploads/1769909458/ro2nsYTRDKNfsN4kLVWxJw/1769909458537-Gemini_Generated_Image_wvll0twvll0twvll.webp',
  scandalous50: 'https://cdn.scalev.id/uploads/1769909463/OE_UJbV5-B-0iKDGRSCqUA/1769909463523-Gemini_Generated_Image_wvll0twvll0twvll.webp',
  scandalous100: 'https://cdn.scalev.id/uploads/1769909453/xFB2zSsxiLOe05u6mzZ7Xw/1769909453369-Gemini_Generated_Image_wvll0twvll0twvll.webp'
} as const;

function variants(
  ids: [number, number, number],
  name: string,
  images: [string, string, string],
  prices: [number, number, number] = [149000, 199000, 299000]
): CatalogVariant[] {
  return [
    { id: ids[0], optionLabel: '30 ml', name: `${name} - 30 ml`, price: prices[0], image: images[0] },
    { id: ids[1], optionLabel: '50 ml', name: `${name} - 50 ml`, price: prices[1], image: images[1] },
    { id: ids[2], optionLabel: '100 ml', name: `${name} - 100 ml`, price: prices[2], image: images[2] }
  ];
}

/**
 * Verified Scalev fallback snapshot for every product currently attached to
 * the Arrijal Perfume store. Live Storefront API data remains the source of
 * truth whenever the browser can reach the registered production origin.
 */
export const fallbackCatalog: CatalogProduct[] = [
  {
    id: 518554,
    slug: 'parfum-kasturi-kijang',
    name: 'Parfum Kasturi Kijang',
    description: 'Pilih ukuran parfum yang tersedia dari Arrijal Perfume.',
    images: [imageBase.kasturi30, imageBase.kasturi50, imageBase.kasturi100],
    variants: variants([670709, 670710, 670711], 'Parfum Kasturi Kijang', [imageBase.kasturi30, imageBase.kasturi50, imageBase.kasturi100])
  },
  {
    id: 367983,
    slug: 'arrijal-perfume-inspired-by-baccaratrouge540',
    name: 'Arrijal Perfume - Inspired by Baccarat Rouge 540',
    description: 'Aroma elegan dengan pilihan ukuran untuk menemani momen spesial.',
    images: [imageBase.baccarat30, imageBase.baccarat50, imageBase.baccarat100],
    variants: variants([439934, 439935, 439936], 'Arrijal Perfume - Inspired by Baccarat Rouge 540', [imageBase.baccarat30, imageBase.baccarat50, imageBase.baccarat100], [55000, 75000, 125000])
  },
  {
    id: 367982,
    slug: 'arrijal-perfume-inspired-by-blackopium',
    name: 'Arrijal Perfume - Inspired by YSL Black Opium',
    description: 'Karakter hangat dan berani dalam tiga pilihan ukuran.',
    images: [imageBase.blackOpium30, imageBase.blackOpium50, imageBase.blackOpium100],
    variants: variants([439932, 439933, 439931], 'Arrijal Perfume - Inspired by YSL Black Opium', [imageBase.blackOpium30, imageBase.blackOpium50, imageBase.blackOpium100], [55000, 75000, 125000])
  },
  {
    id: 367981,
    slug: 'arrijal-perfume-inspired-by-vsscandalous',
    name: 'Arrijal Perfume - Inspired by VS Scandalous',
    description: 'Wewangian manis dan berkarakter untuk keseharian.',
    images: [imageBase.scandalous30, imageBase.scandalous50, imageBase.scandalous100],
    variants: variants([439930, 439928, 439929], 'Arrijal Perfume - Inspired by VS Scandalous', [imageBase.scandalous30, imageBase.scandalous50, imageBase.scandalous100], [55000, 75000, 125000])
  }
];

export function formatIDR(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(value);
}

export function normalizeCatalogLabel(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function fallbackProductByIdentity(
  id: number | null,
  slug: string,
  name: string
): CatalogProduct | undefined {
  const normalizedName = normalizeCatalogLabel(name);
  const normalizedSlug = normalizeCatalogLabel(slug);
  return fallbackCatalog.find((product) =>
    (id !== null && product.id === id) ||
    (normalizedSlug && normalizeCatalogLabel(product.slug) === normalizedSlug) ||
    (normalizedName && normalizeCatalogLabel(product.name) === normalizedName)
  );
}
