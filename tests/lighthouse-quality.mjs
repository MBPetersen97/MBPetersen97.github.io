import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as chromeLauncher from "chrome-launcher";
import lighthouse from "lighthouse";
import { startStaticServer } from "./server-lib.mjs";

const base = "http://127.0.0.1:4173";
const routes = ["/", "/services/ai-automation/", "/contact/"];
const runsPerRoute = 2;
const thresholds = {
  performance: 0.90,
  accessibility: 0.95,
  "best-practices": 0.95,
  seo: 0.95,
  "first-contentful-paint": 1800,
  "largest-contentful-paint": 2500,
  "cumulative-layout-shift": 0.1,
  "total-blocking-time": 200,
  "total-byte-weight": 256000
};
const reportDir = resolve("reports/lighthouse");
const failures = [];
const results = [];
const server = await startStaticServer({ port: 4173 });
let chrome;

function recordThreshold(lhr, route, run, key, actual, expected, comparison) {
  const passed = comparison === "min" ? actual >= expected : actual <= expected;
  if (!passed) failures.push({ route, run, metric: key, actual, expected, comparison });
}

try {
  await mkdir(reportDir, { recursive: true });
  chrome = await chromeLauncher.launch({
    chromePath: process.env.CHROME_PATH,
    chromeFlags: ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--no-sandbox"]
  });
  const config = {
    extends: "lighthouse:default",
    settings: {
      onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
      formFactor: "desktop",
      screenEmulation: { mobile: false, width: 1440, height: 900, deviceScaleFactor: 1, disabled: false },
      throttlingMethod: "simulate"
    }
  };

  for (const route of routes) {
    for (let run = 1; run <= runsPerRoute; run += 1) {
      const outcome = await lighthouse(base + route, { port: chrome.port, output: "json", logLevel: "error" }, config);
      if (!outcome?.lhr) throw new Error(`Lighthouse returned no report for ${route}`);
      const lhr = outcome.lhr;
      const slug = route === "/" ? "home" : route.replace(/^\/+|\/+$/g, "").replaceAll("/", "-");
      await writeFile(resolve(reportDir, `${slug}-run-${run}.report.json`), outcome.report, "utf8");

      const row = {
        route,
        run,
        performance: lhr.categories.performance.score,
        accessibility: lhr.categories.accessibility.score,
        "best-practices": lhr.categories["best-practices"].score,
        seo: lhr.categories.seo.score,
        "first-contentful-paint": lhr.audits["first-contentful-paint"].numericValue,
        "largest-contentful-paint": lhr.audits["largest-contentful-paint"].numericValue,
        "cumulative-layout-shift": lhr.audits["cumulative-layout-shift"].numericValue,
        "total-blocking-time": lhr.audits["total-blocking-time"].numericValue,
        "total-byte-weight": lhr.audits["total-byte-weight"].numericValue
      };
      results.push(row);
      for (const key of ["performance", "accessibility", "best-practices", "seo"]) {
        recordThreshold(lhr, route, run, key, row[key], thresholds[key], "min");
      }
      for (const key of ["first-contentful-paint", "largest-contentful-paint", "cumulative-layout-shift", "total-blocking-time", "total-byte-weight"]) {
        recordThreshold(lhr, route, run, key, row[key], thresholds[key], "max");
      }
      if (lhr.audits["is-crawlable"]?.score !== 1) failures.push({ route, run, metric: "is-crawlable", actual: lhr.audits["is-crawlable"]?.score, expected: 1 });
      if (lhr.audits["errors-in-console"]?.score !== 1) failures.push({ route, run, metric: "errors-in-console", actual: lhr.audits["errors-in-console"]?.score, expected: 1 });
    }
  }
} finally {
  if (chrome) await chrome.kill();
  await new Promise((resolveClose) => server.close(resolveClose));
}

const summary = { ok: failures.length === 0, routes, runs_per_route: runsPerRoute, thresholds, results, failures };
await writeFile(resolve(reportDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ ok: summary.ok, reports: results.length, failures: failures.length }));
if (!summary.ok) process.exit(1);
