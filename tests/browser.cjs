/* Test dans un navigateur local (fichier HTML, sans serveur). */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { mkdtempSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');

async function checkLayout(page, width, height, state) {
  await page.setViewportSize({width,height});
  const issues = await page.evaluate(() => {
    const bad = [];
    if (document.documentElement.scrollWidth > innerWidth) bad.push('Débordement de la page');
    const modal = document.querySelector('dialog[open]');
    const scope = modal || document;
    for (const element of scope.querySelectorAll('button, a[href], input, select, summary')) {
      const target = element.matches('input[type="checkbox"]') ? element.closest('label') : element;
      const {x,y,width,height} = target.getBoundingClientRect();
      if (!width || !height) continue;
      if (width < 43.9 || height < 43.9 || x < -1 || x + width > innerWidth + 1 ||
          (modal && element.closest('.dialog-actions, .dialog-footer') && y + height > innerHeight + 1)) {
        bad.push([element.id || element.className,x,y,width,height]);
      }
    }
    return bad;
  });
  assert.deepEqual(issues,[],state + ' à ' + width + '×' + height + ' ' + JSON.stringify(issues));
}

(async () => {
  const dir = mkdtempSync(tmpdir() + '/gen-metaclean-test-');
  console.log('Captures dans',dir);
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:840},acceptDownloads:true});
    const errors = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('request',req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    page.on('console',m => { if (m.type() === 'error') errors.push(m.text()); });
    const dimensions = [[320,680],[390,844],[700,810],[800,390],[1000,700],[1440,920]];
    for (const filename of ['index.html','gen-metaclean.html']) {
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.goto(pathToFileURL(resolve(filename)).href);
      await page.evaluate(async () => { await document.fonts.ready; });
      assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
      assert.equal(await page.evaluate(() => [...document.fonts].filter(font => font.status === 'loaded').length),2);
      assert.equal(await page.locator('.illustration').evaluate(i => i.naturalWidth > 0),true);
      await page.screenshot({path:dir+'/accueil.png',fullPage:true});
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await page.locator('#home').evaluate(el => getComputedStyle(el).animationName),'none');
      for (const [w,h] of dimensions) await checkLayout(page,w,h,'Accueil');
      await page.locator('#open-help').press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement.id),'help-title');
      await checkLayout(page,320,568,'Aide');
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.id),'open-help');
      await page.locator('#theme').press('Space');
      assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
      await page.screenshot({path:dir+'/clair-mobile.png',fullPage:true});
      await page.click('#theme');
      await page.setViewportSize({width:1366,height:840});
      const inputs = await page.evaluate(() => Object.values(Meta.samples));
      const group = inputs.map(([name,data]) => ({name,mimeType:'application/octet-stream',buffer:Buffer.from(data,'base64')}));
      group[0].name = 'Souvenir-été-'.repeat(12) + '.JPEG';
      await page.setInputFiles('#file',group);
      await page.waitForSelector('.category');
      assert.equal(await page.locator('.open-file').count(),3);
      assert.equal(await page.locator('.category').count(),7);
      await page.locator('.open-file').nth(1).press('Enter');
      assert.equal(await page.locator('#filename').textContent(),group[1].name);
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.matches('.open-file')),true);
      await page.locator('[data-type=location] .category-choice input').press('Space');
      assert.equal(await page.locator('#counter').textContent(),'5 champs à supprimer');
      assert(await page.locator('#batch-all').evaluate(el => el.indeterminate));
      await page.locator('#expand-all').press('Enter');
      assert.equal(await page.locator('.field:visible').count(),28);
      await page.locator('#show-filters').press('Space');
      await page.fill('#query','titre');
      assert.equal(await page.locator('.field').count(),2);
      await page.locator('#batch-all').press('Space');
      assert.equal(await page.locator('#counter').textContent(),'7 champs à supprimer');
      for (const [w,h] of dimensions) await checkLayout(page,w,h,'Recherche');
      await page.locator('#query').press('Escape');
      assert(await page.isHidden('#filters'));
      assert.equal(await page.evaluate(() => document.activeElement.id),'show-filters');
      await page.locator('#batch-all').press('Space');
      assert.equal(await page.locator('.open-file.complete').count(),3);
      for (const [w,h] of dimensions) await checkLayout(page,w,h,'Lot');
      await page.evaluate(() => { document.documentElement.dataset.performance = 'true'; });
      assert.equal(await page.locator('.actions').evaluate(el => getComputedStyle(el).backdropFilter),'none');
      await page.evaluate(() => { delete document.documentElement.dataset.performance; });
      await page.screenshot({path:dir+'/lot-'+filename+'.png',fullPage:true});
      const zip = page.waitForEvent('download');
      await page.click('#batch-export');
      const downloaded = await zip;
      await checkLayout(page,320,568,'Archive');
      await checkLayout(page,800,360,'Archive');
      await page.setViewportSize({width:1366,height:840});
      assert.equal(downloaded.suggestedFilename(),'gen-metaclean.zip');
      assert.equal(readFileSync(await downloaded.path()).readUInt32LE(0),0x04034b50);
      await page.click('#show-copy');
      assert(await page.isVisible('.empty'));
      await page.click('#back-button');
      for (const example of ['image','audio','video']) {
        await page.click('[data-example='+example+']');
        await page.waitForSelector('.category');
        await page.click('#expand-all');
        const total = await page.locator('.field').count();
        assert(total >= 4);
        await page.locator('.field input').first().press('Space');
        assert.equal(await page.locator('.marked').count(),1);
        await page.click('#reset');
        assert.equal(await page.locator('.marked').count(),0);
        if (example === 'image') {
          await page.screenshot({path:dir+'/analyse.png',fullPage:true});
          await page.click('#show-filters');
          await page.fill('#query','gps');
          assert.equal(await page.locator('.field').count(),4);
          await page.click('#show-filters');
        }
        await page.click('#batch-all');
        const download = page.waitForEvent('download');
        await page.click('#batch-export');
        assert.equal(await (await download).failure(), null);
        await page.click('#show-copy');
        assert(await page.isVisible('.empty'));
        await page.click('#back-button');
      }
      await page.setInputFiles('#file',{name:'pas-une-photo.jpg',mimeType:'image/jpeg',buffer:Buffer.from('pas une photo')});
      await page.waitForSelector('#error');
      await page.click('#error button');
      await page.setViewportSize({width:375,height:760});
      await page.screenshot({path:dir+'/mobile.png',fullPage:true});
      await page.click('[data-example=batch]');
      await page.waitForSelector('.category');
      await page.click('#theme');
      await page.locator('[data-type=people] .category-choice').click();
      assert.equal(await page.locator('#counter').textContent(),'3 champs à supprimer');
      await checkLayout(page,320,680,'Choix partiel');
      await page.click('#batch-all');
      await page.screenshot({path:dir+'/mobile-analyse.png',fullPage:true});
      assert(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth));
      await page.setViewportSize({width:320,height:680});
      assert(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth));
      await page.setViewportSize({width:1366,height:840});
      assert.deepEqual(errors,[]);
      console.log(filename, 'OK');
    }
  } finally { await browser.close(); }
})().catch(err => {console.error(err);process.exitCode=1;});
