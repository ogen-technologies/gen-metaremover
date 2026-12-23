const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const sass = require('sass');
const { JSDOM, VirtualConsole } = require('jsdom');

// Valider les fichiers effectivement distribués, y compris les ressources embarquées.
const css = readFileSync('app.css','utf8');
assert(css.trimEnd() === sass.compile('styles/index.scss').css, 'Recompiler les styles avec npm run build');
const {name,license,version} = require('../package.json');
const lock = require('../package-lock.json');
assert.equal(lock.name,name);
assert.equal(lock.packages[''].name,name);
assert.equal(lock.packages[''].license,license);
assert.match(version,/^\d+\.\d+\.\d+$/);
assert.equal(lock.version,version);
assert.equal(lock.packages[''].version,version);
const tag = 'v'+version;
assert(readFileSync('README.md','utf8').includes(`href="CHANGELOG.md">${tag}</a>`));
assert.equal(readFileSync('CHANGELOG.md','utf8').match(/^## (\S+)/m)?.[1],tag);
const html = readFileSync(name+'.html','utf8');
for (const path of ['LICENSE','assets/OFL.txt','assets/OFL-manrope.txt','assets/ISC-lucide.txt']) {
  const notice = readFileSync(path,'utf8').trim();
  assert(notice && html.includes(notice),'Notice absente du fichier autonome — '+path);
}
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError',error => { throw error.cause || error; });
const {window} = new JSDOM(html,{virtualConsole});
const {document} = window;
const policy = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content.split(';').map(rule => rule.trim());
assert(policy.includes("connect-src 'none'"));
for (const tag of ['style','script']) {
  const nodes = document.querySelectorAll(tag);
  assert.equal(nodes.length,1);
  const hash = createHash('sha256').update(nodes[0].textContent).digest('base64');
  assert(policy.includes(`${tag}-src 'sha256-${hash}'`),'Empreinte invalide — '+tag);
}
assert.equal(document.querySelector('meta[name="application-name"]').content,name);
assert.equal(document.querySelector('meta[name="application-version"]').content,version);
assert.equal(document.querySelector('#help-title #app-version').textContent,tag);
assert.equal(document.querySelector('.brand').textContent,name);
assert(document.title.startsWith(name+' — '));
assert(document.getElementById('help-title').textContent.includes(name));
const logo = 'data:image/svg+xml;base64,'+readFileSync('assets/logo.svg','base64');
assert.equal(document.querySelector('.brand img').src,logo);
assert.equal(document.querySelector('link[rel="icon"]').href,logo);
assert.equal(document.styleSheets.length,1);
assert.equal(document.querySelectorAll('script[src], link[rel=stylesheet], [style]').length,0);
for (const el of document.querySelectorAll('img[src], link[rel=icon]')) {
  assert(el.getAttribute('src')?.startsWith('data:image/') || el.getAttribute('href')?.startsWith('data:image/'));
}
for (const use of document.querySelectorAll('use')) {
  assert(document.getElementById(use.getAttribute('href').slice(1)),use.outerHTML);
}
for (const button of document.querySelectorAll('button.icon-button')) {
  assert(button.getAttribute('aria-label')?.trim(),button.outerHTML);
}
for (const dialog of document.querySelectorAll('dialog')) {
  assert(dialog.querySelector('[autofocus]'),dialog.id);
  assert(dialog.contains(document.getElementById(dialog.getAttribute('aria-labelledby'))),dialog.id);
}
const rules = Array.from(document.styleSheets[0].cssRules);
const fonts = rules.filter(rule => rule.constructor.name === 'CSSFontFaceRule');
assert.equal(fonts.length,2);
for (const name of ['manrope','dm-sans']) {
  const data = readFileSync('assets/'+name+'.woff2','base64');
  assert(document.querySelector('style').textContent.includes('data:font/woff2;base64,'+data),name);
}
for (const [,token] of css.matchAll(/var\((--[\w-]+)/g)) assert(css.includes(token+':'),token);

// Contraste de référence sur les fonds opaques. Le rendu composite dépend de la position.
function luminance(value) {
  assert.match(value,/^#(?:[\da-f]{3}|[\da-f]{6})$/i);
  const hex = value.length === 4 ? value.slice(1).replace(/./g,c => c+c) : value.slice(1);
  return hex.match(/../g).reduce((sum,c,i) => {
    const v = parseInt(c,16)/255;
    const channel = v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
    return sum + channel * [.2126,.7152,.0722][i];
  },0);
}
const base = rules.filter(rule => rule.name === 'base').flatMap(layer => Array.from(layer.cssRules));
for (const theme of ['dark','light']) {
  document.documentElement.dataset.theme = theme;
  const styles = base.filter(rule => rule.selectorText && document.documentElement.matches(rule.selectorText)).reverse();
  function color(role) {
    const name = '--color-'+role;
    return styles.find(rule => rule.style.getPropertyValue(name)).style.getPropertyValue(name).trim();
  }
  const pairs = ['text','muted','dim','accent','live'].flatMap(role => [[role,'bg'],[role,'panel-solid']]);
  pairs.push(['accent-ink','accent'],['accent-ink','accent-bright'],['danger','danger-bg'],['warning','warning-bg']);
  for (const [front,back] of pairs) {
    const [a,b] = [front,back].map(role => luminance(color(role))+.05);
    const ratio = Math.max(a,b)/Math.min(a,b);
    assert(ratio >= 4.5,[theme,front,back,ratio].join(' '));
  }
}
window.close();
console.log('Design OK — compilation, document autonome, polices, icônes et contrastes de base des deux thèmes.');
