import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile, chmod} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import {preview} from 'vite';
import {decrypt} from '../src/crypto.mjs';
import {fingerprintPaths} from './daily-stages.mjs';

// Read-only visual inspection of the encrypted build. Images remain private;
// an agent must actually inspect them before recording the editorial review.
async function inspectEdition() {
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const briefText = await readFile('public/data/brief.json', 'utf8');
const brief = JSON.parse(briefText);
const security = JSON.parse(await readFile('config/security.local.json', 'utf8'));
assert.ok(typeof security.password === 'string' && security.password.length > 0, 'Encryption configuration is required');
const encryptedText = await readFile('dist/data/brief.enc.json','utf8');
assert.equal(await decrypt(JSON.parse(encryptedText),security.password),briefText,'The encrypted build does not match the prepared edition');
const buildHash = await fingerprintPaths(['dist']);
const directory = resolve('test-results/edition-inspection');
await mkdir(directory, {recursive:true, mode:0o700});
await chmod(directory, 0o700);
let server, browser;
try {
  server = await preview({preview:{host:'127.0.0.1',port:4186,strictPort:true}});
  browser = await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
  const context = await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const page = await context.newPage();
  let pageErrors = 0;
  page.on('pageerror', () => { pageErrors++; });
  await page.goto('http://127.0.0.1:4186/');
  await page.locator('#unlock-password').fill(security.password);
  await page.locator('#unlock-form button').click();
  await page.locator('.page').waitFor({state:'visible'});
  assert.equal(await page.locator('#unlock-password').inputValue(), '');
  const photograph = page.locator('.hero-photo img');
  assert.equal(await photograph.count(), 1, 'One header photograph is required');
  await photograph.evaluate(image => image.decode());
  const views = [];
  for (const [name,width,height] of [['phone',390,844],['desktop',1440,1080]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Horizontal overflow');
    const geometry = await photograph.evaluate(image => {
      const box = image.getBoundingClientRect();
      return {loaded:image.complete && image.naturalWidth>0,nativeWidth:image.naturalWidth,nativeHeight:image.naturalHeight,width:box.width,height:box.height};
    });
    assert.ok(geometry.loaded && geometry.width>0 && geometry.height>0, 'Header photograph did not load');
    assert.ok(Math.abs(geometry.width/geometry.height - geometry.nativeWidth/geometry.nativeHeight)<0.01, 'Header photograph composition is cropped');
    const top = resolve(directory, `${name}.png`);
    const photo = resolve(directory, `${name}-photo.png`);
    await page.screenshot({path:top,fullPage:false});
    await photograph.screenshot({path:photo});
    await Promise.all([chmod(top,0o600),chmod(photo,0o600)]);
    views.push({name,width,height,photograph:geometry,screenshots:[top,photo]});
  }
  assert.equal(pageErrors, 0, 'The rendered page raised an error');
  assert.equal(await fingerprintPaths(['dist']),buildHash,'The build changed during visual inspection');
  const receipt = {version:1,day:brief.day,checkedAt:new Date().toISOString(),briefHash:createHash('sha256').update(briefText).digest('hex'),buildHash,encryptedCurrentHash:createHash('sha256').update(encryptedText).digest('hex'),browserSandbox:true,views,editorialReviewComplete:false};
  await writeFile(resolve(directory,'render.local.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600});
  console.log(JSON.stringify({day:brief.day,rendered:true,browserSandbox:true,editorialReviewComplete:false,directory}));
} finally {
  await browser?.close();
  if(server) await new Promise(resolveClose=>server.httpServer.close(resolveClose));
}
}
await inspectEdition().catch(() => {
  // Browser errors may echo input values. Never print an error containing an
  // attempted newsletter password, page content, or private source details.
  console.error('Edition visual inspection failed; no editorial review was recorded.');
  process.exitCode = 1;
});
