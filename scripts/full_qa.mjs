import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium, firefox, webkit } from "playwright";

const baseUrl = process.env.QA_URL || "http://127.0.0.1:3100";
const output = path.resolve(process.env.QA_OUTPUT || ".qa-security");
await mkdir(output, { recursive: true });

const report = { browsers: {}, api: {} };

async function unlockReducedMotionExperience(page) {
  await page.addInitScript(() => {
    const started = new WeakMap();
    HTMLMediaElement.prototype.play = function play() {
      started.set(this, performance.now());
      try {
        Object.defineProperty(this, "paused", { configurable: true, get: () => false });
        Object.defineProperty(this, "currentTime", { configurable: true, get: () => (performance.now() - started.get(this)) / 1000, set() {} });
        Object.defineProperty(this, "readyState", { configurable: true, get: () => 4 });
        Object.defineProperty(this, "seeking", { configurable: true, get: () => false });
        Object.defineProperty(this, "ended", { configurable: true, get: () => false });
      } catch {}
      queueMicrotask(() => this.dispatchEvent(new Event("playing")));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function pause() {
      started.delete(this);
      try { Object.defineProperty(this, "paused", { configurable: true, get: () => true }); } catch {}
      this.dispatchEvent(new Event("pause"));
    };
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
  try {
    await page.locator('.experience-shell[data-opening-state="ready"]').waitFor({ timeout: 10_000 });
  } catch (error) {
    console.log("opening diagnostic", await page.evaluate(() => {
      const audio = document.querySelector("audio");
      const mediaQuery = matchMedia("(prefers-reduced-motion: reduce)");
      return { state: document.querySelector(".experience-shell")?.getAttribute("data-opening-state"), reducedMotion: mediaQuery.matches, mediaQueryAddEventListener: typeof mediaQuery.addEventListener, videoCount: document.querySelectorAll("video").length, media: audio && { paused: audio.paused, currentTime: audio.currentTime, readyState: audio.readyState, error: audio.error?.code } };
    }));
    throw error;
  }
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".opening-loader")).visibility === "hidden");
}

async function openForm(page) {
  await page.locator("#convite").scrollIntoViewIfNeeded();
  await page.locator(".invitation-cta").click();
  await page.locator(".invitation-dialog[open]").waitFor();
}

async function submitCountry(page, country) {
  await openForm(page);
  await page.locator("#invitation-country").selectOption(country);
  await page.locator("#invitation-fullName").fill(country === "BR" ? "Convidada Teste Brasil" : country === "CA" ? "Test Guest Canada" : country === "IE" ? "Test Guest Ireland" : "Test Guest United States");
  if (country === "BR") {
    await page.locator("#invitation-cep").fill("66000-000");
    await page.locator("#invitation-street").fill("Avenida de Teste");
    await page.locator("#invitation-number").fill("123");
    await page.locator("#invitation-neighborhood").fill("Centro");
    await page.locator("#invitation-city").fill("Belém");
    await page.locator("#invitation-state").selectOption("PA");
  } else {
    await page.locator("#invitation-street").fill("123 Test Street");
    await page.locator("#invitation-city").fill(country === "CA" ? "Ottawa" : country === "IE" ? "Dublin" : "Boston");
    await page.locator("#invitation-state").selectOption(country === "CA" ? "ON" : country === "IE" ? "DUBLIN" : "MA");
    await page.locator("#invitation-cep").fill(country === "CA" ? "K1A 0B1" : country === "IE" ? "D6W P993" : "02108-1234");
  }
  const responsePromise = page.waitForRequest(request => request.url().endsWith("/api/invitations") && request.method() === "POST");
  await page.locator(".submit-address").click();
  const request = await responsePromise;
  const key = request.headers()["idempotency-key"];
  assert.match(key, /^[A-Za-z0-9_-]{20,80}$/);
  const body = request.postDataJSON();
  assert.equal(body.country, country);
  await page.locator(".form-success").waitFor();
  await page.locator(".text-button").click();
  return { keyLength: key.length, body };
}

const selectedBrowsers = new Set((process.env.QA_BROWSERS || "chromium,firefox,webkit").split(","));
for (const [name, browserType] of Object.entries({ chromium, firefox, webkit }).filter(([name]) => selectedBrowsers.has(name))) {
  console.log(`starting ${name}`);
  const browser = await browserType.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", hasTouch: true, isMobile: name !== "firefox" });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  page.on("pageerror", error => { pageErrors.push(error.message); console.log(`${name} pageerror`, error.message); });
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource:")) consoleErrors.push(message.text());
  });
  page.on("requestfailed", request => failedRequests.push(request.url()));
  const submissions = [];
  await page.route("**/api/invitations", async route => {
    if (route.request().method() === "POST") {
      submissions.push(route.request().postDataJSON());
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    } else await route.continue();
  });
  await unlockReducedMotionExperience(page);

  const initial = await page.evaluate(() => ({
    scenes: document.querySelectorAll(".experience-scene").length,
    ptDate: document.querySelector(".hero-month")?.textContent?.trim(),
    photoCount: document.querySelectorAll(".act-photo").length,
    engravingCount: document.querySelectorAll(".editorial-engraving").length,
    fishCount: document.querySelectorAll(".engraving-fish").length,
    noOverflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
    loaderHidden: getComputedStyle(document.querySelector(".opening-loader")).visibility === "hidden",
  }));
  assert.deepEqual({ scenes: initial.scenes, ptDate: initial.ptDate, photoCount: initial.photoCount, fishCount: initial.fishCount }, { scenes: 3, ptDate: "07.08.2027", photoCount: 5, fishCount: 0 });
  assert.equal(initial.noOverflow, true);
  assert.equal(initial.loaderHidden, true);

  await page.getByRole("button", { name: "Inglês" }).click();
  await page.waitForFunction(() => document.documentElement.lang === "en");
  assert.equal((await page.locator(".hero-month").textContent())?.trim(), "08.07.2027");
  await page.getByRole("button", { name: "Portuguese" }).click();

  await page.locator("#save-the-date").scrollIntoViewIfNeeded();
  await page.locator(".act-photo-main").click();
  await page.locator(".photo-lightbox").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".photo-lightbox").waitFor({ state: "detached" });
  const mobilePhotoSizes = await page.locator(".act-photo").evaluateAll(nodes => nodes.map(node => {
    const rect = node.getBoundingClientRect();
    return [Math.round(rect.width), Math.round(rect.height)];
  }));
  assert.equal(new Set(mobilePhotoSizes.map(size => size.join("x"))).size, 1);

  if (name === "chromium") {
    await page.route("https://viacep.com.br/**", route => route.abort());
    await openForm(page);
    await page.locator("#invitation-country").selectOption("BR");
    await page.locator("#invitation-cep").fill("66000-000");
    await page.locator("#invitation-cep").blur();
    await page.locator(".cep-error").waitFor();
    await page.locator(".dialog-close").click();
  }

  for (const country of ["BR", "CA", "US", "IE"]) await submitCountry(page, country);
  assert.equal(submissions.length, 4);
  await page.screenshot({ path: path.join(output, `${name}-mobile.png`), fullPage: false });

  const unauthorized = await context.request.get(`${baseUrl}/admin/export`);
  assert.equal(unauthorized.status(), 401);
  const admin = await context.newPage();
  await admin.goto(`${baseUrl}/admin`, { waitUntil: "domcontentloaded" });
  assert.equal(await admin.getByRole("heading", { name: "Área dos noivos" }).isVisible(), true);
  await admin.close();

  report.browsers[name] = { initial, mobilePhotoSizes, submissions: submissions.map(item => item.country), pageErrors, consoleErrors, failedRequests };
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
  assert.equal(failedRequests.some(url => url.startsWith(baseUrl)), false);
  await context.close();
  await browser.close();
}

const validKey = "qa_idempotency_key_1234567890";
const apiCases = {
  invalid: await fetch(`${baseUrl}/api/invitations`, { method: "POST", headers: { Origin: baseUrl, "Content-Type": "application/json", "Idempotency-Key": validKey }, body: "{}" }),
  crossOrigin: await fetch(`${baseUrl}/api/invitations`, { method: "POST", headers: { Origin: "https://invalid.example", "Content-Type": "application/json", "Idempotency-Key": validKey }, body: "{}" }),
  noOrigin: await fetch(`${baseUrl}/api/invitations`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": validKey }, body: "{}" }),
  wrongType: await fetch(`${baseUrl}/api/invitations`, { method: "POST", headers: { Origin: baseUrl, "Content-Type": "text/plain", "Idempotency-Key": validKey }, body: "{}" }),
  oversized: await fetch(`${baseUrl}/api/invitations`, { method: "POST", headers: { Origin: baseUrl, "Content-Type": "application/json", "Idempotency-Key": validKey }, body: JSON.stringify({ fullName: "x".repeat(17_000) }) }),
  get: await fetch(`${baseUrl}/api/invitations`),
};
report.api = Object.fromEntries(Object.entries(apiCases).map(([key, response]) => [key, response.status]));
assert.deepEqual(report.api, { invalid: 422, crossOrigin: 403, noOrigin: 403, wrongType: 415, oversized: 413, get: 405 });

const headersResponse = await fetch(baseUrl);
report.headers = Object.fromEntries(["content-security-policy", "strict-transport-security", "x-frame-options", "referrer-policy", "permissions-policy"].map(name => [name, headersResponse.headers.get(name)]));
for (const value of Object.values(report.headers)) assert.ok(value);

await writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
