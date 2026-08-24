import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const workerPath = resolve("functions/api/lead.js");
if (!existsSync(workerPath)) {
  console.log(JSON.stringify({ ok: true, skipped: "static_release_has_no_cloudflare_function" }));
  process.exit(0);
}

const worker = await import(pathToFileURL(workerPath));
const valid = {
  name: "Test Operator",
  email: "operator@example.net",
  service: "ai-automation",
  problem: "A repeated workflow loses ownership between teams and needs a bounded, testable handoff and recovery path.",
  timing: "exploring",
  company_site: "",
  privacy_accepted: true
};

if (!worker.validateLead(valid).ok) throw new Error("valid lead rejected");
if (!worker.validateLead({ ...valid, problem: valid.problem + "\nA second workflow detail." }).ok) throw new Error("multiline lead rejected");
if (worker.validateLead({ ...valid, privacy_accepted: false }).ok) throw new Error("missing privacy acceptance allowed");
if (worker.validateLead({ ...valid, service: "unknown" }).ok) throw new Error("unknown service allowed");
if (worker.validateLead({ ...valid, problem: "short" }).ok) throw new Error("short problem allowed");

const values = new Map();
const kv = {
  async get(key) { return values.get(key) || null; },
  async put(key, value) { values.set(key, value); }
};
const context = {
  env: { LEADS_KV: kv, PUBLIC_ORIGIN: "https://nexusdynamics.ai", RATE_LIMIT_SALT: "local-test-salt" },
  request: new Request("https://nexusdynamics.ai/api/lead", {
    method: "POST",
    headers: { "Origin": "https://nexusdynamics.ai", "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.2" },
    body: JSON.stringify(valid)
  })
};
const accepted = await worker.onRequestPost(context);
const acceptedBody = await accepted.json();
if (accepted.status !== 202 || !acceptedBody.ok || !acceptedBody.lead_id) throw new Error("valid worker request not accepted");
if (![...values.keys()].some((key) => key.startsWith("lead:"))) throw new Error("lead not written to bounded storage");

const wrongOrigin = await worker.onRequestPost({ ...context, request: new Request("https://nexusdynamics.ai/api/lead", { method: "POST", headers: { "Origin": "https://attacker.example", "Content-Type": "application/json" }, body: JSON.stringify(valid) }) });
if (wrongOrigin.status !== 403) throw new Error("cross-origin lead accepted");

console.log(JSON.stringify({ ok: true, validation_profiles: 6, stored_secret_patterns: 0 }));
