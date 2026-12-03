export type CatalogVariant = {
  id: number;
  optionLabel: string;
  name: string;
  price: number;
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

/**
 * Verified Scalev fallback snapshot.
 * The live Storefront API remains the source of truth when configured.
 */
export const fallbackCatalog: CatalogProduct[] = [
  {
    id: 518554,
    slug: 'parfum-kasturi-kijang',
    name: 'Parfum Kasturi Kijang',
    description: 'Pilih ukuran parfum yang tersedia dari Arrijal Perfume.',
    images: [
      'https://cdn.scalev.com/uploads/1796264932/ajk8WIdStS0etJUZFQTBfw/1796264932555-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp',
      'https://cdn.scalev.com/uploads/1796264949/uso-8WTMSvfDBsFJ7uQ6-Q/1796264949150-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp',
      'https://cdn.scalev.com/uploads/1796264959/b1eByLFbFKkZ9N_B-WNXbg/1796264959077-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp'
    ],
    variants: [
      {
        id: 670709,
        optionLabel: '30 ml',
        name: 'Parfum Kasturi Kijang - 30 ml',
        price: 149000,
        image: 'https://cdn.scalev.com/uploads/1796264932/ajk8WIdStS0etJUZFQTBfw/1796264932555-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp'
      },
      {
        id: 670710,
        optionLabel: '50 ml',
        name: 'Parfum Kasturi Kijang - 50 ml',
        price: 199000,
        image: 'https://cdn.scalev.com/uploads/1796264949/uso-8WTMSvfDBsFJ7uQ6-Q/1796264949150-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp'
      },
      {
        id: 670711,
        optionLabel: '100 ml',
        name: 'Parfum Kasturi Kijang - 100 ml',
        price: 299000,
        image: 'https://cdn.scalev.com/uploads/1796264959/b1eByLFbFKkZ9N_B-WNXbg/1796264959077-Gemini_Generated_Image_vbhq7lvbhq7lvbhq.webp'
      }
    ]
  }
];

export function formatIDR(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(value);
}
