import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { writeFileSync } from "node:fs";
const BASE = process.argv[2], OUT = process.argv[3];
const pages = { home: "/", listing: "/collections/headphones", product: "/products/arcwave-quiet-700-anc-headphones", cart: "/cart" };
const browser = await chromium.launch({ channel: "chrome" });
const all = {};
for (const vp of [375, 1280]) for (const [name, path] of Object.entries(pages)) {
  const ctx = await browser.newContext({ viewport: { width: vp, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  all[`${name}-${vp}`] = r;
  console.log(`${name} ${vp}px: violations=${r.violations.length} (nodes ${r.violations.reduce((n, v) => n + v.nodes.length, 0)}) passes=${r.passes.length} incomplete=${r.incomplete.length} axe=${r.testEngine.version}`);
  for (const v of r.violations) console.log(`   ${v.impact} ${v.id} [${v.tags.filter(t=>t.startsWith("wcag")).join(",")}] x${v.nodes.length}: ${v.nodes[0].target.join(" ")}`);
  await ctx.close();
}
writeFileSync(`${OUT}/axe-results.json`, JSON.stringify(all, null, 2));
await browser.close();
