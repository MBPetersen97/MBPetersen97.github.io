import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { startStaticServer } from "./server-lib.mjs";

const base = "http://127.0.0.1:4174";
const server = await startStaticServer({ port: 4174 });
const launchOptions = { headless: true };
if (process.env.CHROME_PATH) launchOptions.executablePath = process.env.CHROME_PATH;
const browser = await chromium.launch(launchOptions);
const failures = [];
const routes = [
  "/",
  "/nl/",
  "/services/",
  "/services/ai-automation/",
  "/services/data-intelligence/",
  "/services/process-engineering/",
  "/services/cybersecurity-readiness/",
  "/services/customer-service-automation/",
  "/services/web-accessibility-performance/",
  "/services/revenue-operations/",
  "/insights/",
  "/insights/how-to-prioritize-business-automation/",
  "/contact/",
  "/privacy/",
  "/terms/"
];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  for (const route of routes) {
    const page = await context.newPage();
    const consoleErrors = [];
    page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
    page.on("pageerror", (error) => consoleErrors.push(error.message));
    const response = await page.goto(base + route, { waitUntil: "networkidle" });
    if (!response || response.status() !== 200) failures.push(route + ": expected HTTP 200");
    const h1Count = await page.locator("h1").count();
    if (h1Count !== 1) failures.push(route + ": expected one h1, saw " + h1Count);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) failures.push(route + ": horizontal overflow " + overflow + "px");
    const violations = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    for (const violation of violations.violations.filter((row) => ["serious", "critical"].includes(row.impact))) {
      failures.push(route + ": axe " + violation.id + " (" + violation.impact + ")");
    }
    if (consoleErrors.length) failures.push(route + ": console errors: " + consoleErrors.join(" | "));
    await page.close();
  }
  await context.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const home = await mobile.newPage();
  await home.goto(base + "/", { waitUntil: "networkidle" });
  await home.locator("[data-menu-button]").click();
  if (await home.locator("[data-mobile-nav]").getAttribute("class") !== "mobile-nav is-open") failures.push("mobile menu did not open");
  const mobileOverflow = await home.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (mobileOverflow > 1) failures.push("mobile home horizontal overflow " + mobileOverflow + "px");
  await mkdir(resolve("reports/visual"), { recursive: true });
  await home.screenshot({ path: resolve("reports/visual/home-mobile.png"), fullPage: true });
  await home.close();

  const contact = await mobile.newPage();
  await contact.goto(base + "/contact/", { waitUntil: "networkidle" });
  await contact.locator("[name=name]").fill("Test Operator");
  await contact.locator("[name=email]").fill("operator@example.net");
  await contact.locator("[name=service]").selectOption("ai-automation");
  await contact.locator("[name=problem]").fill("A repeated workflow loses ownership between two teams. We need a bounded review of the handoff, evidence, and recovery path.");
  await contact.locator("[name=privacy_accepted]").check();
  await contact.locator("[data-submit]").click();
  await contact.locator("[data-email-fallback]").waitFor({ state: "visible" });
  const fallbackHref = await contact.locator("[data-mailto]").getAttribute("href");
  if (!fallbackHref || !fallbackHref.startsWith("mailto:nexusdynamics.consulting%40gmail.com")) failures.push("static contact fallback did not build the approved email draft");
  await contact.screenshot({ path: resolve("reports/visual/contact-mobile.png"), fullPage: true });
  await contact.close();
  await mobile.close();

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const desktopHome = await desktop.newPage();
  await desktopHome.goto(base + "/", { waitUntil: "networkidle" });
  await desktopHome.screenshot({ path: resolve("reports/visual/home-desktop.png"), fullPage: true });
  await desktopHome.close();
  await desktop.close();
} finally {
  await browser.close();
  await new Promise((resolveClose) => server.close(resolveClose));
}

if (failures.length) {
  console.error(JSON.stringify({ ok: false, failure_count: failures.length, failures }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, routes_checked: routes.length, viewports: ["1440x900", "390x844"], static_form_fallback_checked: true }));
