// Run from storefront/ (module resolution): cp docs/reports/2026-12-10-v0.7.0/smoke.mjs storefront/_smoke.local.mjs && node storefront/_smoke.local.mjs <base-url> docs/reports/2026-12-10-v0.7.0
// Smoke: home -> category -> filter -> product -> add to cart, mouse and keyboard-only, 375 px + 1280 px.
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:5185";
const OUT = process.argv[3];
const results = [];

async function tabTo(page, predicateSrc, max = 250) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const ok = await page.evaluate(predicateSrc);
    if (ok) return i + 1;
  }
  throw new Error(`keyboard: target not reachable with Tab: ${predicateSrc}`);
}

async function run(mode, viewport) {
  const browser = await chromium.launch({ channel: "chrome" });
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: false, ignoreHTTPSErrors: true });
  // CSP violations: Chrome also logs them as console errors; the event listener makes the check explicit.
  await ctx.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`)));
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
  const steps = [];
  const step = (s) => steps.push(s);
  try {
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    step(`home: ${await page.title()}`);
    // let a consent banner (if any) be dismissed the same way the user would
    const consent = page.getByRole("button", { name: /accept|reject|necessary/i }).first();
    if (await consent.isVisible().catch(() => false)) {
      if (mode === "mouse") await consent.click();
      else { await tabTo(page, `(() => { const e = document.activeElement; return e && e.tagName === "BUTTON" && /accept|reject|necessary/i.test(e.textContent); })()`); await page.keyboard.press("Enter"); }
      step("consent banner dismissed");
    }

    // home -> category
    if (mode === "mouse") await page.locator('a[href="/collections/headphones"]:visible').first().click();
    else { await tabTo(page, `document.activeElement?.getAttribute("href") === "/collections/headphones"`); await page.keyboard.press("Enter"); }
    await page.waitForURL(/\/collections\/headphones/);
    await page.waitForLoadState("networkidle");
    step(`category: ${page.url()}`);

    // filter (drawer on mobile, sidebar on desktop)
    const before = page.url();
    const isMobile = viewport.width < 900;
    const filterButton = page.locator("button", { hasText: "Filters" });
    if (isMobile) await filterButton.waitFor({ state: "visible", timeout: 10000 });
    if (await filterButton.isVisible()) {
      if (mode === "mouse") await filterButton.click();
      else { await tabTo(page, `(() => { const e = document.activeElement; return e?.tagName === "BUTTON" && e.textContent.includes("Filters"); })()`); await page.keyboard.press("Enter"); }
      await page.getByRole("dialog").waitFor();
      step("filters drawer opened");
    }
    const scope = (await page.getByRole("dialog").isVisible().catch(() => false)) ? '[role="dialog"]' : "aside";
    const filterLink = page.locator(`${scope} a[href*="?"]:visible`).first();
    const filterHref = await filterLink.getAttribute("href");
    if (mode === "mouse") await filterLink.click();
    else { await tabTo(page, `(() => { const e = document.activeElement; return !!e?.closest(${JSON.stringify(scope)}) && e.tagName === "A" && (e.getAttribute("href")||"").includes("?"); })()`); await page.keyboard.press("Enter"); }
    await page.waitForURL((u) => u.toString() !== before);
    await page.waitForLoadState("networkidle");
    step(`filter applied: ${filterHref} -> ${await page.locator('p[aria-live="polite"]').first().textContent()}`);
    if (await page.getByRole("dialog").isVisible().catch(() => false)) {
      if (mode === "mouse") await page.getByRole("dialog").getByRole("button").last().click();
      else await page.keyboard.press("Escape");
      if (await page.getByRole("dialog").isVisible().catch(() => false)) {
        // Escape did not close it - fall back to the close button via keyboard
        await tabTo(page, `(() => { const e = document.activeElement; return !!e?.closest('[role="dialog"]') && e.tagName === "BUTTON"; })()`);
        await page.keyboard.press("Enter");
        step("WARN: Escape does not close the filters drawer");
      }
      step("filters drawer closed");
    }

    // product
    const productLink = page.locator('main a[href^="/products/"]:visible').first();
    const productHref = await productLink.getAttribute("href");
    if (mode === "mouse") await productLink.click();
    else { await tabTo(page, `(document.activeElement?.getAttribute("href") || "").startsWith("/products/") && !!document.activeElement.closest("main")`); await page.keyboard.press("Enter"); }
    await page.waitForURL(/\/products\//);
    await page.waitForLoadState("networkidle");
    await page.locator("main button", { hasText: "Add to cart" }).first().waitFor();
    step(`product: ${productHref} h1="${await page.locator("h1").first().textContent()}"`);

    // add to cart
    const add = page.locator("main button", { hasText: "Add to cart" }).first();
    if (mode === "mouse") await add.click();
    else { await tabTo(page, `(() => { const e = document.activeElement; return e?.tagName === "BUTTON" && e.textContent.includes("Add to cart") && !!e.closest("main"); })()`); await page.keyboard.press("Enter"); }
    // Cart button: accessible name from content ("Cart (1)"), WCAG 2.5.3
    const cartBtn = page.locator("header button", { hasText: /Cart \(\d+\)/ }).filter({ visible: true }).first();
    await cartBtn.waitFor({ timeout: 10000 });
    const cartLabel = (await cartBtn.innerText()).replace(/\s+/g, " ").trim();
    step(`added: header shows "${cartLabel}"`);

    // cart page holds the line
    await page.goto(BASE + "/cart", { waitUntil: "networkidle" });
    const cartText = (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 160);
    const ok = !/Your cart is empty/.test(cartText);
    step(`cart page: ${ok ? "has line item" : "EMPTY"} - ${cartText}`);
    if (!ok) throw new Error("cart empty after add");
    await page.screenshot({ path: `${OUT}/smoke-${mode}-${viewport.width}.png`, fullPage: false });
    results.push({ mode, viewport: viewport.width, pass: errors.length === 0, steps, errors });
  } catch (e) {
    await page.screenshot({ path: `${OUT}/smoke-${mode}-${viewport.width}-FAIL.png` }).catch(() => {});
    results.push({ mode, viewport: viewport.width, pass: false, steps, errors: [...errors, `FAIL: ${e.message}`] });
  }
  await browser.close();
}

for (const vp of [{ width: 375, height: 812 }, { width: 1280, height: 900 }]) {
  await run("mouse", vp);
  await run("keyboard", vp);
}
writeFileSync(`${OUT}/smoke-results.json`, JSON.stringify({ base: BASE, date: new Date().toISOString(), results }, null, 2));
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"} ${r.mode} ${r.viewport}px\n  ${r.steps.join("\n  ")}${r.errors.length ? "\n  ERRORS:\n  " + r.errors.join("\n  ") : ""}`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
