import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const baseUrl = process.env.QA_URL || "http://127.0.0.1:3000";
const outputDir = path.resolve(process.env.QA_OUTPUT || ".qa-editorial-rework");
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH || "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const widths = (process.env.QA_WIDTHS || "320,390,430,768,1024,1440,1920").split(",").map(Number);
const heights = { 320: 720, 390: 844, 430: 932, 768: 1024, 1024: 900, 1440: 900, 1920: 1080 };

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath });
const report = {};

for (const width of widths) {
  console.log(`starting ${width}px`);
  const context = await browser.newContext({
    viewport: { width, height: heights[width] },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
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
  });
  page.setDefaultTimeout(8_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
  await page.locator("#save-the-date").waitFor({ state: "attached" });
  await page.waitForTimeout(1400);
  if (width === 390 || width === 1440) {
    await page.locator("#inicio").screenshot({ path: path.join(outputDir, `${width}-hero-regression.png`) });
  }
  await page.locator("#save-the-date").scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  const section = page.locator("#save-the-date");
  await section.locator("[data-scroll-reveal]").evaluateAll((nodes) => nodes.forEach((node) => node.classList.add("is-visible")));
  await page.waitForTimeout(900);
  await section.screenshot({ path: path.join(outputDir, `${width}-editorial-full.png`) });
  console.log(`captured ${width}px`);

  const metrics = await page.evaluate(() => {
    const sectionNode = document.querySelector("#save-the-date");
    const photos = [...document.querySelectorAll(".act-photo")];
    const closing = document.querySelector("#convite");
    const video = document.querySelector(".sea-film");
    return {
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
      noHorizontalOverflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
      sectionHeight: Math.round(sectionNode.getBoundingClientRect().height),
      photoCount: photos.length,
      photosHaveSize: photos.every((node) => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0),
      photosLoaded: photos.every((node) => node.querySelector("img")?.complete),
      openingHeight: Math.round(document.querySelector("#inicio").getBoundingClientRect().height),
      closingHeight: Math.round(closing.getBoundingClientRect().height),
      quote: document.querySelector(".editorial-quote").textContent.trim(),
      video: video ? {
        autoPlay: video.autoplay,
        muted: video.muted,
        defaultMuted: video.defaultMuted,
        playsInline: video.playsInline,
        preload: video.preload,
        sourceCount: video.querySelectorAll("source").length,
      } : null,
      layout: Object.fromEntries([".editorial-inner", ".photo-copy", ".editorial-spread-opening", ".act-photo-main", ".act-photo-sail", ".editorial-spread-closing", ".act-photo-look", ".act-photo-water", ".act-photo-kiss"].map((selector) => {
        const node = document.querySelector(selector);
        const rect = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return [selector, { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height), display: style.display, gridColumn: style.gridColumn, marginTop: style.marginTop, opacity: style.opacity }];
      })),
    };
  });

  const mainPhoto = page.locator(".act-photo-main");
  await mainPhoto.click({ force: true });
  console.log(`opened ${width}px`);
  await page.waitForTimeout(180);
  const opened = await page.locator(".photo-lightbox").isVisible();
  const closeMethod = width === 390 ? "button" : width === 430 ? "backdrop" : "escape";
  if (closeMethod === "button") await page.locator(".lightbox-close").click();
  else if (closeMethod === "backdrop") await page.locator(".photo-lightbox").click({ position: { x: 4, y: 4 } });
  else await page.keyboard.press("Escape");
  await page.locator(".photo-lightbox").waitFor({ state: "detached" });
  const closed = await page.locator(".photo-lightbox").count() === 0;

  let closingRegression = null;
  if (width === 390 || width === 1440) {
    await page.locator("#convite").scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await page.locator("#convite").screenshot({ path: path.join(outputDir, `${width}-closing-regression.png`) });
    closingRegression = await page.evaluate(() => ({
      invitationCtaVisible: document.querySelector(".invitation-cta").getBoundingClientRect().width > 0,
      languageControlMounted: Boolean(document.querySelector(".language-toggle")),
      audioControlMounted: Boolean(document.querySelector(".global-sound-toggle")),
    }));
  }

  report[width] = { ...metrics, opened, closeMethod, closed, closingRegression, errors };
  await writeFile(path.join(outputDir, "report.partial.json"), JSON.stringify(report, null, 2));
  console.log(`validated ${width}px`);
  await context.close();
}

const reducedContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
const reducedPage = await reducedContext.newPage();
await reducedPage.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
await reducedPage.locator("#save-the-date").waitFor({ state: "attached" });
await reducedPage.locator("#save-the-date").scrollIntoViewIfNeeded();
report.reducedMotion = await reducedPage.evaluate(() => ({
  visiblePhotos: [...document.querySelectorAll(".act-photo")].filter((node) => getComputedStyle(node).opacity === "1").length,
  transitionDuration: getComputedStyle(document.querySelector(".act-photo")).transitionDuration,
}));
await reducedContext.close();

const iosContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
});
const iosPage = await iosContext.newPage();
await iosPage.addInitScript(() => {
  window.__mediaPlayCalls = 0;
  HTMLMediaElement.prototype.play = function play() {
    window.__mediaPlayCalls += 1;
    return Promise.resolve();
  };
});
await iosPage.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
await iosPage.locator(".sea-film").waitFor({ state: "attached" });
await iosPage.waitForTimeout(500);
const playCallsOnEntry = await iosPage.evaluate(() => window.__mediaPlayCalls);
await iosPage.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow")));
await iosPage.waitForTimeout(50);
report.iOSVideo = await iosPage.evaluate((entryCalls) => {
  const video = document.querySelector(".sea-film");
  return {
    playCalledOnEntry: entryCalls > 0,
    playCallsOnEntry: entryCalls,
    playCallsAfterPageShow: window.__mediaPlayCalls,
    resumedOnPageShow: window.__mediaPlayCalls > entryCalls,
    autoPlay: video.autoplay,
    muted: video.muted,
    defaultMuted: video.defaultMuted,
    playsInline: video.playsInline,
    preload: video.preload,
    responsiveSources: [...video.querySelectorAll("source")].map((source) => ({ media: source.media, src: source.getAttribute("src") })),
  };
}, playCallsOnEntry);
await iosContext.close();

await writeFile(path.join(outputDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
