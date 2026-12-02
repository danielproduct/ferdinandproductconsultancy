import { test, expect, type Page } from "@playwright/test";

const GA_ID = "G-WWNRC3C9DS";
const key = "fpc_analytics_consent_v1";
type Hit = { event: string | null; method: string | null; destination: string | null; location: string | null };

// Load Google's real command processor. Intercept only collection requests so CI
// verifies actual payload creation without adding synthetic visits to production GA4.
async function observe(page: Page) {
  const hits: Hit[] = [];
  const scripts: string[] = [];
  page.on("request", request => {
    if (request.url().includes("googletagmanager.com/gtag/js")) scripts.push(request.url());
  });
  await page.route(/https:\/\/[^/]*google-analytics\.com\/g\/collect/, async route => {
    const request = route.request();
    const common = new URL(request.url()).searchParams;
    const lines = request.postData()?.split("\n") || [""];
    for (const line of lines) {
      const params = new URLSearchParams(common);
      new URLSearchParams(line).forEach((value, name) => params.set(name, value));
      hits.push({ event: params.get("en"), method: params.get("ep.contact_method"), destination: params.get("tid"), location: params.get("dl") });
      expect(params.has("ep.link_url")).toBe(false);
    }
    await route.fulfill({ status: 204 });
  });
  return { hits, scripts };
}

test("unknown and rejected consent never load Google Analytics, including reload", async ({ page, context }) => {
  const { hits, scripts } = await observe(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Accept analytics", exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(scripts).toHaveLength(0);
  expect(hits).toHaveLength(0);
  await page.getByRole("button", { name: "Reject analytics", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Cookie settings", exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(scripts).toHaveLength(0);
  expect(hits).toHaveLength(0);
  expect((await context.cookies()).filter(c => c.name.startsWith("_ga"))).toHaveLength(0);
});

test("acceptance sends one correctly addressed page view, and reload sends one more", async ({ page }) => {
  const { hits, scripts } = await observe(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Accept analytics", exact: true }).click();
  await expect.poll(() => hits.filter(h => h.event === "page_view").length).toBe(1);
  await page.waitForTimeout(2500);
  expect(hits.filter(h => h.event === "page_view")).toHaveLength(1);
  expect(hits.every(h => h.destination === GA_ID)).toBe(true);
  expect(scripts).toHaveLength(1);
  await page.getByRole("button", { name: "Cookie settings", exact: true }).click();
  await page.getByRole("button", { name: "Accept analytics", exact: true }).click();
  await page.waitForTimeout(1000);
  expect(scripts).toHaveLength(1);
  expect(hits.filter(h => h.event === "page_view")).toHaveLength(1);
  await page.reload();
  await expect.poll(() => hits.filter(h => h.event === "page_view").length).toBe(2);
  await page.waitForTimeout(2000);
  expect(hits.filter(h => h.event === "page_view")).toHaveLength(2);
});

test("all contact methods collect intent without following contact destinations; withdrawal stops collection", async ({ page, context }) => {
  const { hits } = await observe(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Accept analytics", exact: true }).click();
  await expect.poll(() => hits.filter(h => h.event === "page_view").length).toBe(1);
  // Prevent mail clients, telephone handlers and WhatsApp from opening during QA.
  await page.evaluate(() => document.addEventListener("click", event => {
    const target = event.target;
    if (target instanceof Element && target.closest('a[href^="mailto:"], a[href^="tel:"], a[href^="https://wa.me/"]')) event.preventDefault();
  }, true));
  for (const [selector, method] of [["mailto:", "email"], ["https://wa.me/", "whatsapp"], ["tel:", "telephone"]]) {
    await page.locator(`a[href^="${selector}"]`).first().click();
    await expect.poll(() => hits.filter(h => h.event === "contact_click" && h.method === method).length).toBe(1);
  }
  expect(hits.filter(h => h.event === "contact_click").map(h => h.method).sort()).toEqual(["email", "telephone", "whatsapp"]);
  expect(hits.every(h => h.destination === GA_ID)).toBe(true);
  await expect.poll(async () => (await context.cookies()).filter(c => c.name.startsWith("_ga")).length).toBeGreaterThan(0);
  const before = hits.length;
  await page.getByRole("button", { name: "Cookie settings", exact: true }).click();
  await Promise.all([
    page.waitForEvent("load"),
    page.getByRole("button", { name: "Reject analytics", exact: true }).click(),
  ]);
  await expect(page.getByRole("button", { name: "Cookie settings", exact: true })).toBeVisible();
  await page.waitForTimeout(2500);
  expect(hits).toHaveLength(before);
  expect((await context.cookies()).filter(c => c.name.startsWith("_ga"))).toHaveLength(0);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe("rejected");
  await page.getByRole("button", { name: "Cookie settings", exact: true }).click();
  await page.getByRole("button", { name: "Accept analytics", exact: true }).click();
  await expect.poll(() => hits.filter(h => h.event === "page_view").length).toBe(2);
});

test("Next.js client navigation creates one page view for the destination", async ({ page }) => {
  const { hits } = await observe(page);
  await page.goto("/services/interim-product-leadership/");
  await page.getByRole("button", { name: "Accept analytics", exact: true }).click();
  await expect.poll(() => hits.filter(h => h.event === "page_view").length).toBe(1);
  await page.getByRole("link", { name: "Explore fixed-scope consultancy →", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Product strategy");
  await expect.poll(() => hits.filter(h => h.event === "page_view").length).toBe(2);
  await page.waitForTimeout(2500);
  expect(hits.filter(h => h.event === "page_view")).toHaveLength(2);
  expect(hits.filter(h => h.event === "page_view")[1].location).toContain("/services/product-strategy-consultancy");
});
