# Arrijal Perfume Store

Website toko online berbasis **Astro** untuk Arrijal Perfume.

- Framework: Astro static site
- Hosting target: Cloudflare Pages
- Commerce backend: Scalev Storefront API v3
- Domain target: `https://store.arrijalperfume.com`
- Repository: `https://github.com/syamsurijalbasyirudin/arrijal-perfume-store`

## Arsitektur sederhana

```text
Astro + browser UI
        |
        +-- https://api.scalev.com/v3/stores/{store_unique_id}/public/*

Cloudflare Pages menyajikan file static hasil build.
```

Scalev Storefront API dipanggil langsung dari browser sesuai dokumentasi Scalev. Project ini tidak memakai Worker, proxy, atau endpoint server tambahan untuk meneruskan katalog, keranjang, atau checkout.

## Menjalankan di komputer

Prasyarat: Node.js versi LTS dan npm.

```bash
npm install
cp .env.example .env
npm run dev
```

Buka alamat yang ditampilkan Astro, biasanya `http://localhost:4321`.

File `.env` hanya untuk komputer sendiri dan tidak boleh di-commit. Isi `PUBLIC_SCALEV_STOREFRONT_API_KEY` dengan publishable Storefront API key dari Scalev jika ingin membaca katalog live. Key tersebut memang untuk browser, tetapi jangan pernah memasukkan business API key, OAuth token, password, atau credential pribadi.

## Variabel lingkungan

```env
PUBLIC_SCALEV_API_BASE=https://api.scalev.com
PUBLIC_SCALEV_STORE_ID=store_f3UzvGjBWAlzmqgnRKYbZWnE
PUBLIC_SCALEV_STOREFRONT_API_KEY=sfpk_...
```

Store ID di atas adalah public runtime Store ID untuk store **Arrijal Perfume**. Jangan mengganti dengan numeric business store ID.

Jika API key belum diisi, website tetap menampilkan fallback snapshot empat produk yang sudah diverifikasi. Status pada halaman akan menyebut bahwa data yang tampil adalah fallback, bukan berpura-pura live. Saat API live tersedia, halaman membaca semua item, mengambil detail setiap produk beserta variannya, lalu memverifikasi harga live sebelum checkout dibuka.

## Cloudflare Pages

Saat repository sudah dihubungkan ke Cloudflare Pages:

- Framework preset: `Astro`
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variables untuk Production dan Preview:
  - `PUBLIC_SCALEV_API_BASE` = `https://api.scalev.com`
  - `PUBLIC_SCALEV_STORE_ID` = public Store ID Arrijal Perfume
  - `PUBLIC_SCALEV_STOREFRONT_API_KEY` = publishable Storefront API key

Jangan menaruh business API key atau OAuth token pada variable `PUBLIC_...`. Semua `PUBLIC_...` dapat masuk ke browser.

Setelah project memiliki alamat `*.pages.dev`, tambahkan custom domain Cloudflare:

```text
store.arrijalperfume.com
```

Origin `https://store.arrijalperfume.com` sudah terdaftar aktif di Scalev Storefront API. Jika nama domain atau skema berubah, daftar allowed origin harus dibaca ulang sebelum perubahan.

## Fitur versi awal

- katalog semua item yang dikembalikan Storefront API;
- fallback produk terverifikasi untuk tampilan awal;
- pencarian katalog;
- filter ukuran 30 ml, 50 ml, dan 100 ml;
- detail produk dan pilihan varian;
- keranjang lokal di browser;
- halaman detail produk standalone di `/product?slug=...`;
- halaman keranjang standalone di `/cart/` dengan pilihan varian, quantity, hapus item, dan ringkasan total;
- halaman checkout standalone di `/checkout`;
- formulir lokasi dan checkout;
- pencarian lokasi melalui Storefront API;
- pilihan pembayaran dan opsi pengiriman dari Scalev;
- ringkasan checkout yang dihitung Scalev;
- navigasi ke `redirect_url` dari respons order Scalev;
- layout responsif dan aksesibilitas dasar.

Tombol **Buat pesanan & lanjut pembayaran** membuat order nyata ketika pembeli mengirim formulir. Jangan menekan tombol tersebut untuk pengujian internal dengan data palsu.

## Pemeriksaan lokal

```bash
npm run check
npm run build
```

Verifikasi browser tetap diperlukan setelah deploy: katalog live/fallback, pencarian, filter, halaman detail produk, keranjang, autocomplete lokasi, opsi pengiriman, dan navigasi checkout.
