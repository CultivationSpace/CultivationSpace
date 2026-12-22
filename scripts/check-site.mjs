import assert from "node:assert/strict";
import { globSync, readFileSync, statSync } from "node:fs";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { chromium } from "playwright-core";

const origin = "https://cultivation.space";
const files = new Map();
for (const path of globSync("**/*", { cwd: "public" })) {
  const file = "public/" + path;
  const stat = statSync(file);
  if (!stat.isFile()) continue;
  assert(stat.size > 0, "Empty file " + file);
  files.set("/" + path.replaceAll("\\", "/"), file);
}

const pages = [...files.keys()].filter(p => p.endsWith(".html")).map(p => p.replace(/index\.html$/, ""));
const sitemap = readFileSync("public/sitemap.xml", "utf8");
const indexed = pages.filter(p => p !== "/404.html").map(p => origin + p);
assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]).sort(), indexed.sort());
assert(readFileSync("public/robots.txt", "utf8").includes("Sitemap: " + origin + "/sitemap.xml"));
for (const path of ["/", "/book/", "/coc/", "/donate/", "/imprint/", "/features/",
  "/features/community/", "/features/non-profit/", "/features/workspace/", "/404.html"]) {
  assert(pages.includes(path), "Missing page " + path);
}

function localFile(url) {
  const path = decodeURIComponent(new URL(url).pathname);
  return files.get(path.endsWith("/") ? path + "index.html" : path);
}

async function checkDonationCodes(page) {
  const field = id => page.locator("#" + id).innerText();
  const bank = [
    "BCD", "002", "1", "SCT", await field("bic"), await field("account"),
    (await field("iban")).replaceAll(" ", ""), "", "", "", await field("reference"),
  ].join("\n");
  const paypal = await page.locator(".donation-method a").getAttribute("href");
  assert(paypal.startsWith("https://www.paypal.com/donate/?hosted_button_id="));
  const codes = await page.locator(".donation-method img").all();
  assert.equal(codes.length, 2);
  for (const [index, expected] of [bank, paypal].entries()) {
    const src = await codes[index].evaluate(img => img.src);
    const png = readFileSync(localFile(src));
    const legacy = index === 0 ? "public/img/qr.png" : "public/img/paypal.png";
    assert(png.equals(readFileSync(legacy)), "Outdated QR image at " + legacy);
    const { data, width, height } = PNG.sync.read(png);
    const decoded = jsQR(new Uint8ClampedArray(data), width, height);
    assert.equal(decoded?.data, expected, "Donation code differs from the visible details");
  }
}

const defaultChannel = process.platform === "win32" ? "msedge" : "chrome";
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || defaultChannel });
try {
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 320, height: 740 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });

  // Use the production origin but serve only files from this build.
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    const file = url.origin === origin && localFile(url);
    if (file) return route.fulfill({ path: file });
    errors.push("Unexpected request " + url);
    return route.abort();
  });

  const titles = new Set();
  const descriptions = new Set();
  for (const path of pages) {
    const url = origin + path;
    await page.goto(url);
    if (path === "/donate/") await checkDonationCodes(page);
    const title = await page.title();
    const meta = name => page.locator('meta[name="' + name + '"],meta[property="' + name + '"]').getAttribute("content");
    const description = await meta("description");
    assert(title && !titles.has(title), "Missing or duplicate title on " + path);
    assert(description && !descriptions.has(description), "Missing or duplicate description on " + path);
    titles.add(title);
    descriptions.add(description);
    assert.equal(await page.locator("h1").count(), 1);
    if (path === "/404.html") {
      assert.equal(await meta("robots"), "noindex");
    } else {
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), url);
      assert.equal(await page.locator('meta[name="robots"][content*="noindex"]').count(), 0);
    }
    assert.equal(await meta("og:url"), url);
    assert.equal(await meta("twitter:card"), "summary_large_image");
    assert.equal(await meta("og:image:width"), "1200");
    assert.equal(await meta("og:image:height"), "630");
    for (const prefix of ["og:", "twitter:"]) {
      assert.equal(await meta(prefix + "title"), title);
      assert.equal(await meta(prefix + "description"), description);
      const image = await meta(prefix + "image");
      assert(image.startsWith(origin + "/") && localFile(image), "Missing preview " + image);
      assert(await meta(prefix + "image:alt"));
    }

    const links = await page.locator("a,link").evaluateAll(nodes => nodes.map(n => n.href));
    for (const href of links) {
      const target = new URL(href);
      assert.notEqual(target.hostname, "cultivationspace.github.io");
      if (target.origin === origin) assert(localFile(href), "Broken link " + href);
    }
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(img => img.src).map(img => {
        img.loading = "eager";
        return img.decode();
      }));
    });
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 840 });
      const toggle = page.locator("#hamburger");
      const menu = page.locator("#menu-items");
      assert.equal(await toggle.isVisible(), width < 992);
      assert.equal(await menu.isVisible(), width >= 992);
      if (width < 992) {
        const heading = page.locator("h1");
        const before = await heading.boundingBox();
        await toggle.click();
        assert.deepEqual(await heading.boundingBox(), before, "Menu shifted content on " + path);
        assert(await menu.isVisible());
        assert.equal(await toggle.getAttribute("aria-expanded"), "true");
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.keyboard.press("Escape");
        assert(!(await menu.isVisible()));
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + " overflows at " + width);
    }
    assert.deepEqual(errors, []);
    console.log("Passed", path);
  }

  // Exercise the actual hover cascade, which a static page audit cannot see.
  await page.setViewportSize({ width: 1555, height: 515 });
  await page.goto(origin + "/book/");
  const booking = page.locator("#menu-items [aria-current]");
  await booking.hover();
  assert(await booking.evaluate(a => a.matches(":hover")));
  assert.equal(await booking.evaluate(a => getComputedStyle(a).backgroundColor), "rgba(0, 0, 0, 0)");

  await page.goto(origin);
  const graph = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent())["@graph"];
  assert.equal(graph.find(node => node["@type"] === "FAQPage").mainEntity.length, await page.locator("details").count());
  for (const link of await page.locator("nav a, .home-actions a, #report a, #expect a, #location a").all()) {
    if (!await link.isVisible()) continue;
    await link.hover();
    const contrast = await link.evaluate(a => {
      // Resolve transparent link backgrounds against the closest solid surface.
      const channels = color => color.match(/[\d.]+/g).map(Number);
      function luminance(rgb) {
        return rgb.slice(0, 3).reduce((sum, channel, index) => {
          const v = channel / 255;
          const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          return sum + linear * [0.2126, 0.7152, 0.0722][index];
        }, 0);
      }
      let background = 1;
      for (let el = a; el; el = el.parentElement) {
        const rgb = channels(getComputedStyle(el).backgroundColor);
        if (rgb[3] === 0) continue;
        background = luminance(rgb);
        break;
      }
      const text = luminance(channels(getComputedStyle(a).color));
      return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
    });
    assert(contrast >= 4.5, "Low hover contrast on " + await link.getAttribute("href"));
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#hamburger").focus();
  await page.keyboard.press("Enter");
  // Check focus after the browser has dispatched the breakpoint change.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
  assert(await page.locator("#menu-items a").first().evaluate(a => a === document.activeElement));
  await page.keyboard.press("Escape");
  assert(await page.locator("#hamburger").evaluate(button => button === document.activeElement));

  await page.keyboard.press("Enter");
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.locator('#hamburger[aria-expanded="false"]').waitFor({ state: "attached" });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(!(await page.locator("#menu-items").isVisible()));

  const photos = page.locator(".gallery-thumb");
  const viewer = page.locator("#viewer");
  const count = await photos.count();
  assert(count > 0);
  await photos.first().focus();
  await page.keyboard.press("Enter");
  assert(await viewer.isVisible());
  await viewer.locator("img").evaluate(img => img.decode());
  await page.keyboard.press("ArrowLeft");
  assert.equal(await viewer.locator("img").getAttribute("src"), await photos.last().evaluate(a => a.href));
  await viewer.locator("#next").click();
  assert.equal(await viewer.locator("img").getAttribute("src"), await photos.first().evaluate(a => a.href));
  for (const [width, height] of [[1945, 1265], [1280, 720], [568, 320], [320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (let i = 0; i < count; i++) {
      const fits = await viewer.evaluate(async (dialog, expected) => {
        await dialog.querySelector("img").decode();
        const box = dialog.getBoundingClientRect();
        const children = [...dialog.querySelectorAll("img, button, p")];
        return dialog.querySelector("p").textContent.startsWith(expected) &&
          dialog.scrollHeight <= dialog.clientHeight && dialog.scrollWidth <= dialog.clientWidth &&
          box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
          children.every(el => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && rect.left >= box.left - 1 &&
              rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1;
          });
      }, (i + 1) + " / " + count + " ");
      assert(fits, "Lightbox caption or layout failure at " + width + "x" + height + " on photo " + (i + 1));
      await page.keyboard.press("ArrowRight");
    }
  }
  await page.keyboard.press("Escape");
  assert(!(await viewer.isVisible()));
  assert(await photos.first().evaluate(a => a === document.activeElement));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
