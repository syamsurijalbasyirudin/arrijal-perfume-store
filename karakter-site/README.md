# KABH Character Archive

Static HTML/CSS pages built from `KABH-Product-Lock-dan-Character-Lock.zip`.

## Pages

- `index.html` — character archive homepage
- `adib.html`
- `gus-abdur.html`
- `pak-rokim.html`
- `salwa.html`
- `kiara.html`
- `bu-meme.html`
- `rara.html`
- `product.html` — Kasturi Kijang 50 ml product sheet

Every character page follows the same lock-sheet order:

1. Foto utama dan kartu tokoh
2. Referensi visual dan arahan penggunaan reference image
3. Foto tambahan (placeholder sampai aset tersedia)
4. Varian / adegan khusus (placeholder sampai lock tersedia)
5. Ciri fisik dan pakaian/barang
6. Cara bicara, kalimat khas, dan tone suara
7. Variasi pose dan setting
8. Prompt image generation, prompt produk, dan negative prompt
9. Aturan konsistensi: selalu / jangan
10. Checklist audit hasil gambar terhadap character lock

There is no backend, API, database, external font, external script, or Scalev dependency in this folder.

The page structure is inspired by the supplied character-sheet reference at a structural level only. Copy, characters, images, and lock content belong to KABH Parfum and are not copied from the reference site.

## Cloudflare Pages

Create a separate Pages project for this repository and configure:

- Production branch: `main`
- Framework preset: `None`
- Build command: empty
- Build output directory: `karakter-site`

Then add the custom domain `karakter.arrijalperfume.com` under the Pages project's **Custom domains**. Cloudflare will guide the DNS record setup. The domain must resolve and issue HTTPS before it is considered live.

## Local preview

From this directory:

```bash
python3 -m http.server 8080
```

Open `http://127.0.0.1:8080/`.

The images and lock files are local copies of the supplied archive. No API credentials or secrets are required.
