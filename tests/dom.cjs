const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { createHash } = require('node:crypto');

const page = new JSDOM(fs.readFileSync('gen-metaclean.html','utf8'),{runScripts:'outside-only'});
const { window } = page;
const { document } = window;
const $ = id => document.getElementById(id);
const query = selector => document.querySelector(selector);
const clicks = [];
const urls = new Map();
// jsdom simule les interactions. Les octets et les flux utilisent les API Web de Node.
for (const name of ['Blob','File','TextEncoder','TextDecoder','Uint8Array','DataView','DecompressionStream','AbortController']) {
  window[name] = global[name];
}
window.scrollTo = window.HTMLElement.prototype.scrollIntoView = () => {};
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event('close')); };
window.URL.createObjectURL = file => {
  const url = URL.createObjectURL(file);
  urls.set(url,file);
  return url;
};
window.URL.revokeObjectURL = url => { urls.delete(url); URL.revokeObjectURL(url); };
$('download-again').onclick = event => {
  event.preventDefault();
  clicks.push(urls.get(event.currentTarget.getAttribute('href')));
};
for (const tag of ['script','style']) {
  const source = query(tag).textContent;
  const digest = createHash('sha256').update(source).digest('base64');
  assert(query('meta[http-equiv]').content.includes('sha256-' + digest));
  if (tag === 'script') window.eval(source);
}

const until = async predicate => {
  for (let attempt=0;attempt<200;attempt++) {
    if (!$('error').hidden) throw new Error($('error').textContent.trim());
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve,5));
  }
  throw Error('Temps de réponse dépassé');
};
const input = s => { $('query').value=s; $('query').dispatchEvent(new window.Event('input')); };
const press = id => $(id).click();
const drop = files => {
  const event = new window.Event('drop',{cancelable:true});
  event.dataTransfer = {files};
  document.dispatchEvent(event);
  assert(event.defaultPrevented);
};

(async () => {
  assert.equal(document.documentElement.dataset.design,'ogen');
  assert.equal(document.documentElement.dataset.appearance,'0');
  assert.equal(document.documentElement.dataset.theme,'dark');
  let pickerCount = 0;
  $('file').addEventListener('click',event => { event.preventDefault(); pickerCount++; });
  press('browse');
  assert.equal(pickerCount,1);
  const dropHint = $('drop-title').textContent;
  const over = new window.Event('dragover',{cancelable:true});
  over.dataTransfer = {types:['Files']};
  document.dispatchEvent(over);
  assert($('drop').classList.contains('is-over'));
  assert.notEqual($('drop-title').textContent,dropHint);
  document.dispatchEvent(new window.Event('dragleave'));
  assert.equal($('drop-title').textContent,dropHint);
  assert(!$('drop').classList.contains('is-over'));
  const {catalog} = window.Meta;
  const fields = [
    {id:0,group:'XMP',name:'Latitude',code:'exif:GPSLatitude',value:'43°'},
    {id:1,group:'IPTC',name:'Ville',code:'2:90',value:'Lyon'},
    {id:2,group:'XMP',name:'Champ privé',code:'custom:unknown',value:'GPS'},
    {id:3,group:'RIFF INFO',name:'Artiste',code:'IART',value:'Anonyme'}
  ];
  const entry = {name:'Titre-GPS.mp3',report:{fields,facts:[{name:'Format',value:'MP3'}]},selected:new Set()};
  const {entries} = catalog.index([entry]);
  assert.deepEqual(Array.from(entries,row=>row.type),['location','location','other','people']);
  assert.equal(catalog.view(entries,{query:'titre'}).matches.length,0);
  assert.equal(catalog.view(entries,{query:'prive'}).matches.length,1);
  catalog.change(entries,true);
  assert.equal(entry.selected.size,4);
  assert($('theme').getAttribute('aria-label').includes('clair'));
  press('theme');
  assert.equal(document.documentElement.dataset.theme,'light');
  assert($('theme').getAttribute('aria-label').includes('sombre'));
  press('theme');
  assert.equal(document.documentElement.dataset.theme,'dark');
  assert($('sample-preview').src.startsWith('data:image/jpeg;base64,'));
  for (const [kind, [name, data]] of Object.entries(window.Meta.samples)) {
    const format = name.split('.').pop().toUpperCase();
    assert.equal(query('[data-example='+kind+'] small').textContent,format + ' · ' + window.Meta.size(Buffer.from(data,'base64').length));
  }
  press('open-help');
  assert($('help-dialog').open);
  query('#help-dialog .close').click();
  assert(!$('help-dialog').open);
  drop([]);
  assert(!$('error').hidden);
  query('#error button').click();
  drop([new File(['faux jpeg'],'erreur.jpg')]);
  await new Promise(resolve => setTimeout(resolve,30));
  assert(!$('error').hidden);
  query('#error button').click();

  for (const kind of ['image','audio','video']) {
    query('[data-example='+kind+']').click();
    await until(() => !$('editor').hidden);
    const total = parseInt($('overview').textContent,10);
    assert(total >= 4);
    assert($('batch-export').disabled);
    assert($('more-outputs').hidden);
    assert.equal(urls.size,0);
    query('.open-file').click();
    assert($('file-dialog').open);
    assert(query('#preview '+(kind === 'image' ? 'img' : kind)));
    query('#file-dialog .close').click();
    assert.equal(urls.size,0);
    assert(!query('.field'));
    press('expand-all');
    assert.equal(document.querySelectorAll('.field').length,total);
    const field = query('[data-type=people] .field input');
    field.click();
    assert.equal(document.querySelectorAll('.marked').length,1);
    assert(field.checked);
    assert($('batch-all').indeterminate);
    assert($('counter').classList.contains('has-selection'));
    assert(!$('batch-export').disabled);
    press('reset');
    assert(!field.checked);
    assert(!$('counter').classList.contains('has-selection'));
    assert($('batch-export').disabled);
    field.click();
    press('batch-export');
    await until(() => $('success').open);
    const copy = clicks.at(-1);
    assert.equal((await window.Meta.inspect(copy)).fields.length,total-1);
    press('show-copy');
    assert.equal(parseInt($('overview').textContent,10),total-1);
    if (kind === 'image') {
      press('show-filters');
      input('gPs');
      assert.equal(document.querySelectorAll('.field').length,4);
      press('batch-all');
      assert.equal(document.querySelectorAll('.marked').length,4);
      assert.equal($('counter').textContent,'4 champs à supprimer');
      press('batch-all');
      assert.equal(document.querySelectorAll('.marked').length,0);
      input('Aucun-champ-correspondant');
      assert(query('.empty button'));
      query('.empty button').click();
      assert.equal(document.activeElement,$('query'));
      $('group').value='GPS';
      $('group').dispatchEvent(new window.Event('change'));
      assert.equal(document.querySelectorAll('.field').length,4);
      press('show-filters');
      assert.equal($('group').value,'');
    }
    press('batch-all');
    assert.equal($('counter').textContent,total-1+' champs à supprimer');
    press('batch-export');
    await until(() => $('success').open);
    const cleaned = clicks.at(-1);
    assert.equal((await window.Meta.inspect(cleaned)).fields.length,0);
    press('show-copy');
    assert($('selection-tools').hidden);
    assert(query('.empty strong'));
    press('back-button');
    assert(!$('home').hidden);
    assert.equal(urls.size,0);

    const file = new File([copy],'<b>nom trompeur</b>.exe');
    drop([file]);
    await until(() => !$('editor').hidden);
    query('.open-file').click();
    assert($('source-name').textContent.endsWith(file.name));
    assert.equal($('source-name').children.length,0);
    assert.equal($('filename').children.length,0);
    query('#file-dialog .close').click();
    press('back-button');
    console.log('Interface simulée OK —',kind,total,'champs');
  }
  assert.equal(clicks.length,6);
  await require('./batch.cjs')({window,$,query,drop,input,press,until,clicks,urls});
  window.close();
})().catch(err => { console.error(err); process.exitCode = 1; });
