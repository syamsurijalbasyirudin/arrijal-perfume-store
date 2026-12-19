# KABH Character Archive

Static HTML/CSS pages built from `KABH-Product-Lock-dan-Character-Lock.zip`.

## Pages

- `index.html` — character archive homepage
- `adib.html`
- `gus-abdur.html`
- `pak-rokim.html`
- `salwa.html`
- `kiara.html`
- `product.html` — Kasturi Kijang 50 ml product sheet

There is no backend, API, database, external font, external script, or Scalev dependency in this folder.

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
