import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const debuggingPort = process.env.CDP_PORT || "9223";
const baseUrl = process.env.QA_URL || "http://localhost:3000";
const outputDir = path.resolve(process.env.QA_OUTPUT || ".qa");
await mkdir(outputDir, { recursive: true });

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
let targets;
for (let attempt = 0; attempt < 30; attempt += 1) {
  try {
    targets = await fetch(`http://127.0.0.1:${debuggingPort}/json/list`).then((response) => response.json());
    if (targets.length) break;
  } catch {
    // Browser is still starting.
  }
  await sleep(250);
}
if (!targets?.length) throw new Error("No Chrome DevTools target was available.");

const target = await fetch(`http://127.0.0.1:${debuggingPort}/json/new?about:blank`, { method: "PUT" })
  .then((response) => response.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
const pending = new Map();
let messageId = 0;
socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (!message.id) return;
  const request = pending.get(message.id);
  if (!request) return;
  pending.delete(message.id);
  if (message.error) request.reject(new Error(message.error.message));
  else request.resolve(message.result);
};
await new Promise((resolve, reject) => {
  socket.onopen = resolve;
  socket.onerror = reject;
});

function send(method, params = {}) {
  const id = ++messageId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

async function screenshot(name) {
  const result = await send("Page.captureScreenshot", { format: "png", fromSurface: true, captureBeyondViewport: false });
  await writeFile(path.join(outputDir, name), Buffer.from(result.data, "base64"));
}

async function navigate(width, height, reducedMotion = false) {
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: reducedMotion ? "reduce" : "no-preference" }],
  });
  await send("Page.navigate", { url: baseUrl });
  await sleep(3200);
}

async function reload() {
  await send("Page.reload", { ignoreCache: true });
  await sleep(2600);
}

async function scrollTo(selector, align = "start") {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: ${JSON.stringify(align)} })`);
  await sleep(1500);
}

async function mouseClick(selector) {
  const point = await evaluate(`(() => {
    const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 });
}

await send("Page.enable");
await send("Runtime.enable");

await navigate(1440, 900);
await evaluate("localStorage.removeItem('bf-save-the-date-locale')");
await reload();
await screenshot("desktop-01-ocean.png");
const initial = await evaluate(`({
  sections: document.querySelectorAll('.experience-scene').length,
  scrollNatural: document.documentElement.scrollHeight > document.documentElement.clientHeight && getComputedStyle(document.body).overflowY !== 'hidden',
  noSideNavigation: !document.querySelector('.act-progress'),
  noDiscoveryMessage: !document.body.innerText.includes('TOQUE PARA DESCOBRIR'),
  soundPosition: getComputedStyle(document.querySelector('.global-sound-toggle')).position,
  soundBottom: document.querySelector('.global-sound-toggle').getBoundingClientRect().bottom <= innerHeight,
  audioLoop: document.querySelector('audio').loop,
  audioSource: new URL(document.querySelector('audio').currentSrc).pathname,
  language: document.documentElement.lang,
  languageSelectorFixed: getComputedStyle(document.querySelector('.language-toggle')).position === 'fixed',
  noHeroSaveTheDate: !document.querySelector('#inicio').innerText.includes('SAVE THE DATE'),
  boatOnLeft: document.querySelector('.sailboat-signature').getBoundingClientRect().left < innerWidth / 2
})`);

await mouseClick(".hero-content");
await sleep(700);
const afterFirstInteraction = await evaluate(`({
  paused: document.querySelector('audio').paused,
  pressed: document.querySelector('.global-sound-toggle').getAttribute('aria-pressed'),
  label: document.querySelector('.global-sound-toggle').innerText.trim()
})`);

await evaluate(`(() => {
  window.__qaAudio = document.querySelector('audio');
  window.__qaScrollY = scrollY;
  window.__qaAudioTime = window.__qaAudio.currentTime;
})()`);
await mouseClick(".language-toggle button:nth-of-type(2)");
await sleep(900);
const languageSwitch = await evaluate(`({
  language: document.documentElement.lang,
  storage: localStorage.getItem('bf-save-the-date-locale'),
  englishSelected: document.querySelector('.language-toggle button:nth-of-type(2)').getAttribute('aria-pressed'),
  sameAudioNode: window.__qaAudio === document.querySelector('audio'),
  audioContinued: document.querySelector('audio').currentTime >= window.__qaAudioTime,
  scrollPreserved: Math.abs(scrollY - window.__qaScrollY) < 2,
  englishSoundLabel: document.querySelector('.global-sound-toggle').innerText.includes('TURN SOUND OFF')
})`);
await reload();
const languagePersistence = await evaluate(`({
  language: document.documentElement.lang,
  storage: localStorage.getItem('bf-save-the-date-locale'),
  englishSelected: document.querySelector('.language-toggle button:nth-of-type(2)').getAttribute('aria-pressed')
})`);
await mouseClick(".language-toggle button:nth-of-type(1)");
await sleep(400);
await mouseClick(".hero-content");
await sleep(500);
await mouseClick(".global-sound-toggle");
await sleep(1800);
const afterManualMute = await evaluate(`({
  paused: document.querySelector('audio').paused,
  pressed: document.querySelector('.global-sound-toggle').getAttribute('aria-pressed'),
  label: document.querySelector('.global-sound-toggle').innerText.trim()
})`);

await scrollTo("#save-the-date");
await screenshot("desktop-02-editorial.png");
const desktopEditorial = await evaluate(`({
  photoCount: document.querySelectorAll('.act-photo').length,
  visiblePhotos: [...document.querySelectorAll('.act-photo')].filter((node) => getComputedStyle(node).opacity === '1').length,
  title: document.querySelector('.save-the-date-title').innerText,
  names: document.querySelector('.couple-names').innerText,
  details: document.querySelector('.event-details').innerText,
  correctVenue: document.querySelector('.event-details').innerText.toLowerCase().includes('casa caxoeiri') && document.querySelector('.event-details').innerText.toLowerCase().includes('salinas, pa'),
  noBelemVenue: !document.querySelector('.event-details').innerText.includes('Belém'),
  noHorizontalOverflow: document.documentElement.scrollWidth === document.documentElement.clientWidth
})`);

await scrollTo("#convite");
await screenshot("desktop-03-invitation.png");
const invitation = await evaluate(`({
  requestedCopy: document.querySelector('.closing-copy').innerText.includes('Se você deseja compartilhar esse momento com a gente'),
  ctaVisible: Boolean(document.querySelector('.invitation-cta')),
  disclaimerVisible: document.querySelector('.closing-copy small').innerText.includes('não representa confirmação'),
  soundStillMounted: Boolean(document.querySelector('.global-sound-toggle'))
})`);

await navigate(390, 844);
await screenshot("mobile-01-ocean.png");
await scrollTo("#save-the-date");
await screenshot("mobile-02-editorial-top.png");
await evaluate("window.scrollTo(0, document.querySelector('#save-the-date').offsetTop + document.querySelector('#save-the-date').offsetHeight - innerHeight)");
await sleep(1300);
await screenshot("mobile-03-editorial-bottom.png");
await scrollTo("#convite");
await screenshot("mobile-04-invitation.png");
const mobile = await evaluate(`({
  viewportWidth: document.documentElement.clientWidth,
  documentWidth: document.documentElement.scrollWidth,
  scrollHeight: document.documentElement.scrollHeight,
  soundVisible: document.querySelector('.global-sound-toggle').getBoundingClientRect().bottom <= innerHeight,
  formCtaVisible: document.querySelector('.invitation-cta').getBoundingClientRect().bottom <= innerHeight
})`);

await evaluate("document.querySelector('.invitation-cta').click()");
await sleep(300);
await screenshot("mobile-05-form.png");
const form = await evaluate(`({
  open: document.querySelector('.invitation-dialog').open,
  fields: document.querySelectorAll('.address-form input, .address-form select').length,
  internalScroll: document.querySelector('.invitation-sheet').scrollHeight > document.querySelector('.invitation-sheet').clientHeight,
  language: document.documentElement.lang
})`);
await evaluate("document.querySelector('.address-form').requestSubmit()");
await sleep(300);
const portugueseValidation = await evaluate(`({
  errorCount: document.querySelectorAll('.form-field.has-error').length,
  message: document.querySelector('.form-error')?.innerText || '',
  fullNameError: document.querySelector('#invitation-fullName-error')?.innerText || ''
})`);
await mouseClick(".dialog-close");
await sleep(250);
await mouseClick(".language-toggle button:nth-of-type(2)");
await sleep(250);
await mouseClick(".invitation-cta");
await sleep(250);
await evaluate("document.querySelector('.address-form').requestSubmit()");
await sleep(300);
await screenshot("mobile-06-form-en.png");
const englishForm = await evaluate(`({
  language: document.documentElement.lang,
  title: document.querySelector('#invitation-title').innerText,
  submit: document.querySelector('.submit-address').innerText.trim(),
  disclaimer: document.querySelector('.form-disclaimer').innerText,
  errorCount: document.querySelectorAll('.form-field.has-error').length,
  message: document.querySelector('.form-error')?.innerText || '',
  fullNameError: document.querySelector('#invitation-fullName-error')?.innerText || '',
  noHorizontalOverflow: document.querySelector('.invitation-sheet').scrollWidth <= document.querySelector('.invitation-sheet').clientWidth
})`);
const [ptApi, enApi] = await Promise.all([
  fetch(`${baseUrl}/api/invitations`, { method:"POST", headers:{ "Content-Type":"application/json", "Accept-Language":"pt-BR" }, body:JSON.stringify({}) }).then((response) => response.json()),
  fetch(`${baseUrl}/api/invitations`, { method:"POST", headers:{ "Content-Type":"application/json", "Accept-Language":"en" }, body:JSON.stringify({}) }).then((response) => response.json()),
]);
const apiLocalization = {
  ptMessage: ptApi.message,
  ptField: ptApi.fields?.fullName,
  enMessage: enApi.message,
  enField: enApi.fields?.fullName,
};
await mouseClick(".dialog-close");

await navigate(820, 1180);
await screenshot("tablet-01-ocean.png");
await scrollTo("#save-the-date");
await screenshot("tablet-02-editorial.png");
const tablet = await evaluate(`({
  viewportWidth: document.documentElement.clientWidth,
  documentWidth: document.documentElement.scrollWidth,
  correctVenue: document.querySelector('.event-details').innerText.toLowerCase().includes('casa caxoeiri'),
  selectedLanguage: document.documentElement.lang
})`);

await navigate(390, 844, true);
await scrollTo("#save-the-date");
const reducedMotion = await evaluate(`({
  visiblePhotos: [...document.querySelectorAll('.act-photo')].filter((node) => getComputedStyle(node).opacity === '1').length,
  transitionDuration: getComputedStyle(document.querySelector('.act-photo')).transitionDuration
})`);

const report = { initial, afterFirstInteraction, languageSwitch, languagePersistence, afterManualMute, desktopEditorial, invitation, mobile, form, portugueseValidation, englishForm, apiLocalization, tablet, reducedMotion };
await writeFile(path.join(outputDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
socket.close();
