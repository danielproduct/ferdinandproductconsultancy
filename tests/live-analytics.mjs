// Explicit production verification: unlike the CI tests, these hits reach Google.
// Run only when a real diagnostic visit is authorised: FPC_VERIFY_LIVE=1 node tests/live-analytics.mjs
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";

assert.equal(process.env.FPC_VERIFY_LIVE, "1", "Set FPC_VERIFY_LIVE=1 to authorise real diagnostic traffic");
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const receipts = [];
const failures = [];
page.on("response", response => {
  const url = new URL(response.url());
  if (!url.hostname.endsWith("google-analytics.com") || url.pathname !== "/g/collect") return;
  const common = url.searchParams;
  const lines = response.request().postData()?.split("\n") || [""];
  for (const line of lines) {
    const params = new URLSearchParams(common);
    new URLSearchParams(line).forEach((value, name) => params.set(name, value));
    receipts.push({ time: new Date().toISOString(), endpoint: url.origin + url.pathname, status: response.status(), measurementId: params.get("tid"), event: params.get("en"), contactMethod: params.get("ep.contact_method"), pagePath: params.has("dl") ? new URL(params.get("dl")).pathname : null });
  }
});
page.on("requestfailed", request => {
  if (/googletagmanager|google-analytics/.test(request.url())) failures.push({ host: new URL(request.url()).hostname, error: request.failure()?.errorText });
});
try {
  await page.goto("https://ferdinandproductconsultancy.com/");
  await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return url.hostname.endsWith(".google-analytics.com") && url.pathname === "/g/collect"
        && url.searchParams.get("tid") === "G-WWNRC3C9DS" && r.status() === 204;
    }, { timeout: 30000 }),
    page.getByRole("button", { name: "Accept analytics", exact: true }).click(),
  ]);
  await page.waitForTimeout(8000);
  assert.equal(receipts.filter(r => r.event === "page_view").length, 1);
  assert.ok(receipts.every(r => r.measurementId === "G-WWNRC3C9DS" && r.status === 204));
  const report = { verifiedAt: new Date().toISOString(), site: "https://ferdinandproductconsultancy.com/", intercepted: false, receipts, failures };
  await writeFile("live-analytics-evidence.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
