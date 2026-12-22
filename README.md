# Cultivation Space

The website for Cultivation Space at ExRotaprint in Berlin-Wedding.

## Development

Use Node.js 24 and [Hugo 0.173.0](https://github.com/gohugoio/hugo/releases/tag/v0.173.0).
The standard Hugo binary is sufficient. The build uses Bootstrap CSS, local fonts and PostCSS.

```sh
npm ci
npm run dev
```

Edit pages in `content/`, FAQs in `data/faq.yml` and styles in `assets/css/`.
For gallery additions, place the full-size WebP in `static/img/gallery/` following the existing numbering and add its number and description to `data/gallery.yml`. Hugo generates the thumbnails and social preview.

Update donation details in the `[params]` section of `content/donate.md`. Hugo generates the visible instructions and both QR codes from those fields. The tests decode the published images and compare them with the bank details and PayPal link.

## Production checks

```sh
npm audit --audit-level=high
npm run build
npm test
```

The tests use Edge on Windows and Chrome elsewhere. To use another browser installation, set `BROWSER_CHANNEL=chrome`, `BROWSER_CHANNEL=msedge` or `BROWSER_CHANNEL=chromium` after running `npx playwright-core install chromium`.

Tests serve the built files from `public/` inside the browser, check internal links and images, validate the sitemap and page metadata, and exercise the navigation and gallery at mobile and desktop widths. They do not contact external sites.

## Deployment

Pull requests run the production checks. Successful builds on `main` deploy to [cultivation.space](https://cultivation.space/) via GitHub Pages. A manual workflow run on another branch only runs the checks.

Keep the production domain in `config.toml` aligned with the custom domain in Pages settings. When updating Hugo, replace both the version and Linux archive SHA-256 in `.github/workflows/deploy.yml`.
