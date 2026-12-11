// Run with the Next.js application already running. The fixture avoids remote CDN variability.
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const url = process.env.QA_URL || 'http://127.0.0.1:3000';
const fixture = fileURLToPath(new URL('./fixtures/opening-test.mp4', import.meta.url));
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
try {
  for (const [width,height,source] of [[390,844,'32599724'],[1440,900,'30970653']]) {
    const page = await browser.newPage({ viewport: {width,height}, reducedMotion: 'no-preference' });
    if(width === 390) await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      let audioGestureReceived = false;
      window.addEventListener('pointerdown', () => { audioGestureReceived = true; }, { capture: true });
      HTMLMediaElement.prototype.play = function () {
        if (this instanceof HTMLAudioElement && !audioGestureReceived)
          return Promise.reject(new DOMException('User activation required', 'NotAllowedError'));
        return play.call(this);
      };
    });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('https://videos.pexels.com/**', async route => {
      await gate;
      await route.fulfill({ path: fixture, contentType: 'video/mp4' });
    });
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.locator('.sea-film').waitFor({state:'attached'});
    assert.match(await page.locator('.sea-film').getAttribute('src'),new RegExp(source));
    assert.equal(await page.locator('.experience-shell').getAttribute('data-opening-state'),'loading');
    assert.equal(await page.locator('.experience-shell').evaluate(e=>e.inert),true);
    release();
    assert.equal(await page.locator(".opening-loader-silent").count(), 0);
    if(width === 390) {
      await page.locator('.opening-loader[data-state="audio-blocked"]').waitFor();
      assert.equal(await page.locator('.experience-shell').evaluate(e=>e.inert),true);
      await page.getByRole('button',{name:'Entrar com música'}).click();
    } else {
      const button = page.getByRole('button',{name:'Entrar com música'});
      await Promise.race([page.locator('.experience-shell[data-opening-state="ready"]').waitFor(),button.waitFor()]);
      if(await button.isVisible()) await button.click();
    }
    await page.locator('.experience-shell[data-opening-state="ready"]').waitFor();
    const media=await page.locator('.sea-film').evaluate(v=>({paused:v.paused,time:v.currentTime}));
    assert.equal(media.paused,false); assert.ok(media.time>=.12);
    assert.equal(await page.locator('audio').getAttribute('src'),'/media/oceano-instrumental.m4a');
    await page.waitForFunction(()=>{const a=document.querySelector('audio');return a && !a.paused && !a.muted && a.currentTime > .1 && a.volume > 0;});
    await page.locator('.global-sound-toggle').click();
    await page.waitForFunction(()=>document.querySelector('audio').paused);
    assert.equal(await page.locator('.experience-shell').evaluate(e=>e.inert),false);
    await page.locator('.global-sound-toggle').click();
    await page.waitForFunction(()=>!document.querySelector('audio').paused);
    assert.equal(await page.locator('.experience-shell').evaluate(e=>e.inert),false);
    console.log(`${width}px: correct video, gate locked until playback, music source OK`);
    await page.close();
  }
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const enter = page.getByRole('button',{name:'Entrar com música'});
  await Promise.race([page.locator('.experience-shell[data-opening-state="ready"]').waitFor(),enter.waitFor()]);
  if(await enter.isVisible()) await enter.click();
  await page.locator('.experience-shell[data-opening-state="ready"]').waitFor();
  assert.equal(await page.locator('.sea-film').count(),0);
  console.log('Reduced motion: static accessible opening OK');
  await page.close();
} finally { await browser.close(); }
