const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {execFileSync} = require('node:child_process');

async function readArchive(archive) {
  assert.equal(archive.name,'gen-metaclean.zip');
  const dir = fs.mkdtempSync(join(tmpdir(),'gen-metaclean-zip-'));
  try {
    fs.writeFileSync(join(dir,'archive.zip'),new Uint8Array(await archive.arrayBuffer()));
    // Vérification indépendante des en-têtes, sommes CRC, noms et octets.
    execFileSync('python3',['-c',`
import json, zipfile
with zipfile.ZipFile('archive.zip') as archive:
    assert archive.testzip() is None
    assert len(set(archive.namelist())) == len(archive.namelist())
    for i, info in enumerate(archive.infolist()):
        assert '/' not in info.filename and chr(92) not in info.filename
        with open(str(i), 'wb') as out:
            out.write(archive.read(info))
    with open('names.json', 'w') as f:
        json.dump(archive.namelist(), f)
`],{cwd:dir,stdio:'inherit'});
    const names = JSON.parse(fs.readFileSync(join(dir,'names.json'),'utf8'));
    return names.map((name,i) => new File([fs.readFileSync(join(dir,String(i)))],name));
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}

// Simule le remplacement différé au close() de FileSystemWritableFileStream.
function directory(files) {
  const handles = new Map(), contents = new Map(files.map(f => [f.name,f]));
  const dir = {
    name:'Dossier test',contents,opened:0,
    async getFileHandle(name,{create=false} = {}) {
      if (!contents.has(name)) {
        if (!create) throw new DOMException('Absent','NotFoundError');
        contents.set(name,new File([],name));
      }
      if (!handles.has(name)) handles.set(name,{
        getFile: async () => contents.get(name),
        isSameEntry: async other => other === handles.get(name),
        async createWritable(options) {
          assert.equal(options.mode,'exclusive');
          dir.opened++;
          const chunks = [];
          return {
            async write(blob) {
              if (dir.fail === name) throw new DOMException('Plein','QuotaExceededError');
              chunks.push(blob);
            },
            async close() { contents.set(name,new File(chunks,name)); },
            async abort() { chunks.length = 0; }
          };
        }
      });
      return handles.get(name);
    }
  };
  return dir;
}

module.exports = async ({window,$,query,drop,input,press,until,clicks,urls}) => {
  const {Meta} = window;
  const sample = (type,name) => new File([Buffer.from(Meta.samples[type][1],'base64')],name);
  const a = sample('image','Cliché été.JPEG');
  const b = sample('audio','Musique.mp3');
  const c = sample('video','Vidéo.webm');
  const invalid = new File(['texte invalide'],'invalide.jpg');
  const fields = async file => (await Meta.inspect(file)).fields;
  const rows = () => [...window.document.querySelectorAll('#file-list .open-file')];
  const choose = i => rows()[i].click();
  const closeSuccess = () => query('#success .close').click();
  const selectFiles = (...records) => {
    Object.defineProperty($('file'),'files',{value:records,configurable:true});
    $('file').dispatchEvent(new window.Event('change'));
  };
  const waitError = async () => {
    for (let i=0;i<100 && $('error').hidden;i++) await new Promise(resolve => setTimeout(resolve,5));
    assert(!$('error').hidden);
  };
  assert($('file').multiple);
  selectFiles(a,b);
  await until(() => rows().length === 2);
  assert($('batch-export').disabled);
  assert($('folder-option').hidden);
  assert($('batch-export').classList.contains('primary-button'));
  assert($('export').classList.contains('small-button'));
  press('show-filters');
  input('GPS');
  press('batch-all');
  assert.equal($('counter').textContent,'4 champs à supprimer');
  assert.equal($('query').value,'GPS');
  choose(1);
  assert($('file-dialog').open);
  assert.equal($('filename').textContent,b.name);
  assert($('export').disabled);
  press('all');
  assert.equal($('counter').textContent,'11 champs à supprimer');
  assert.match($('match-count').textContent,/7 choix hors filtre/);
  query('#file-dialog .close').click();
  drop([c,invalid]);
  await waitError();
  assert.match($('error').textContent,/invalide.jpg/);
  query('#error button').click();
  assert.equal(rows().length,3);
  assert.equal($('counter').textContent,'11 champs à supprimer');
  assert($('batch-all').indeterminate);
  choose(0);
  assert($('all').indeterminate);
  press('see-fields');
  assert.equal($('file-filter').value,'0');
  assert.equal(window.document.querySelectorAll('.field').length,12);
  assert.equal(window.document.querySelectorAll('.marked').length,4);
  press('show-filters');
  assert.match($('batch-summary').textContent,/1 fichier inchangé/);
  press('batch-export');
  await until(() => $('success').open);
  const partial = await readArchive(clicks.at(-1));
  assert.deepEqual(partial.map(f => f.name),[a.name,b.name,c.name]);
  assert.equal((await fields(partial[0])).length,(await fields(a)).length-4);
  assert(!(await fields(partial[0])).some(f => f.group === 'GPS'));
  assert.equal((await fields(partial[1])).length,0);
  assert.deepEqual(await partial[2].arrayBuffer(),await c.arrayBuffer());
  closeSuccess();
  const separate = [];
  $('separate-links').addEventListener('click',event => {
    event.preventDefault();
    separate.push(urls.get(event.target.closest('a').href));
  });
  press('more-outputs');
  assert($('outputs-dialog').open);
  press('separate');
  await until(() => $('success').open);
  assert.equal(separate.length,3);
  for (const [i,file] of separate.entries()) {
    assert.equal(file.name,partial[i].name);
    assert.deepEqual(await file.arrayBuffer(),await partial[i].arrayBuffer());
  }
  closeSuccess();

  // Le nom numéroté suivant est déjà pris, réserver aussi ce nom.
  drop([a,sample('image','Cliché été (2).JPEG')]);
  await until(() => rows().length === 5);
  press('batch-all');
  assert.equal(rows().filter(el => el.classList.contains('complete')).length,5);
  press('batch-all');
  assert($('batch-export').disabled);
  press('batch-all');
  press('batch-export');
  await until(() => $('success').open);
  const result = await readArchive(clicks.at(-1));
  assert.deepEqual(result.map(f => f.name),[a.name,b.name,c.name,'Cliché été (3).JPEG','Cliché été (2).JPEG']);
  for (const file of result) assert.equal((await fields(file)).length,0);
  press('show-copy');
  assert.equal(rows().length,5);
  for (let i=0;i<5;i++) {
    choose(i);
    assert($('all').disabled);
    query('#file-dialog .close').click();
  }
  query('.remove-file').click();
  assert.equal(rows().length,4);
  press('back-button');
  assert.equal(urls.size,0);

  // Chaque choix traverse les formats. Vérifier les valeurs dans le ZIP livré.
  const selector = (id, child) => query('[data-type="'+id+'"] '+child);
  const family = id => selector(id,'.category-choice input');
  const allFields = () => [...window.document.querySelectorAll('.field')];
  drop([a,b,c]);
  await until(() => rows().length === 3);
  assert.equal(window.document.querySelectorAll('.category').length,7);
  assert.equal(allFields().length,0);
  family('location').click();
  assert.equal($('counter').textContent,'5 champs à supprimer');
  assert($('batch-all').indeterminate);
  press('expand-all');
  assert.equal(allFields().length,28);
  assert.equal(allFields().filter(node => node.classList.contains('marked')).length,5);
  selector('location','.field input').click();
  assert(family('location').indeterminate);
  assert.equal($('counter').textContent,'4 champs à supprimer');
  family('location').click();
  const titles = [...window.document.querySelectorAll('.type-check input')].find(input => input.getAttribute('aria-label').includes('« Titre »'));
  titles.click();
  assert(family('content').indeterminate);
  assert.equal($('counter').textContent,'7 champs à supprimer');
  press('show-filters');
  input('titre');
  assert.equal(allFields().length,2);
  assert(allFields().every(row => row.querySelector('input').checked));
  input('camille martin');
  assert.equal(allFields().length,3);
  assert.equal($('match-count').textContent,'3 résultats · 7 choix hors filtre');
  press('batch-all');
  assert.equal($('counter').textContent,'10 champs à supprimer');
  press('show-filters');
  press('batch-export');
  await until(() => $('success').open);
  const mixed = await readArchive(clicks.at(-1));
  assert.deepEqual(mixed.map(file => file.name),[a.name,b.name,c.name]);
  for (const [i,file] of mixed.entries()) {
    const expected = (await fields([a,b,c][i])).filter(f => f.group !== 'GPS' && !['Artiste','Titre','Lieu'].includes(f.name));
    const label = f => [f.group,f.name,f.value];
    assert.deepEqual((await fields(file)).map(label),expected.map(label));
  }
  press('show-copy');
  assert(!family('location') && !family('people'));
  assert.equal($('counter').textContent,'Aucun champ sélectionné');
  assert.equal(parseInt($('overview').textContent,10),18);
  press('back-button');
  console.log('Sélection transversale OK — 10 champs retirés, 18 conservés dans le ZIP.');

  // Les actions ne se limitent pas aux lignes déjà affichées.
  drop(Array.from({length:14},(_,i) => sample('image','vue-'+i+'.jpg')));
  await until(() => rows().length === 14);
  selector('location','.expand-category').click();
  assert.equal(allFields().length,50);
  family('location').click();
  assert.equal($('counter').textContent,'56 champs à supprimer');
  selector('location','.more').click();
  assert.equal(allFields().length,56);
  assert(allFields().every(row => row.querySelector('input').checked));
  press('batch-all');
  assert.equal($('counter').textContent,'168 champs à supprimer');
  press('batch-all');
  assert($('batch-export').disabled);
  press('back-button');

  // Annuler un ajout long n’enlève pas le lot courant et ne laisse pas de résultat tardif.
  drop([a,b]);
  await until(() => rows().length === 2);
  press('batch-all');
  const delayed = sample('video','lent.webm');
  const slice = delayed.slice.bind(delayed);
  let release;
  delayed.slice = (...args) => ({
    arrayBuffer: () => new Promise(resolve => { release = () => resolve(slice(...args).arrayBuffer()); })
  });
  drop([delayed]);
  await until(() => $('loading').open);
  assert.equal(query('main').getAttribute('aria-busy'),'true');
  press('abort');
  release();
  await until(() => !$('loading').open);
  assert(!query('main').hasAttribute('aria-busy'));
  assert.equal(rows().length,2);
  assert(rows().every(el => el.classList.contains('complete')));
  press('back-button');

  // Plus d'un tronçon CRC et un nom qui ressemble à un chemin.
  const media = new File([a,new Uint8Array(2*1024*1024)],'../été.jpeg');
  const entry = {source:media,report:await Meta.inspect(media),selected:new Set()};
  Meta.batch.assignNames([entry]);
  const controller = new AbortController();
  const outputs = await Meta.batch.prepare([entry],controller.signal,()=>{});
  const big = await Meta.batch.archive(outputs,controller.signal,()=>{});
  const [unpacked] = await readArchive(big);
  assert.deepEqual(await unpacked.arrayBuffer(),await media.arrayBuffer());
  await assert.rejects(Meta.batch.archive(outputs,controller.signal,() => controller.abort()),
    e => e.name === 'AbortError');

  query('[data-example=batch]').click();
  await until(() => rows().length === 3);
  choose(1);
  press('all');
  press('export');
  await until(() => $('success').open);
  assert.equal(clicks.at(-1).name,'eclaircie.mp3');
  press('show-copy');
  assert.equal(rows().length,3);
  choose(1);
  assert($('all').disabled);
  query('#file-dialog .close').click();
  choose(0);
  assert(!$('all').disabled);
  query('#file-dialog .close').click();
  press('back-button');
  console.log('Lot OK — sélection par fichier, ajout, retrait, rejet, filtres, ZIP et doublons.');

  // Aucun accès à un fichier personnel. Ces fichiers restent tous en mémoire.
  let dir = directory([a,b]);
  window.showDirectoryPicker = async options => {
    assert.equal(options.mode,'readwrite');
    return dir;
  };
  drop([a,b,c]);
  await until(() => rows().length === 3);
  assert(!$('folder-option').hidden);
  press('batch-all');
  press('more-outputs');
  press('save-folder');
  await until(() => $('folder-dialog').open);
  assert.equal(dir.opened,0);
  assert.equal($('folder-list').querySelectorAll('.danger').length,2);
  assert.match($('replace-warning').textContent,/2 fichiers seront remplacés définitivement/);
  assert.equal($('folder-list').previousElementSibling,$('replace-warning'));
  assert($('confirm-folder').classList.contains('danger-button'));
  assert($('folder-dialog').getAttribute('aria-describedby').includes('replace-warning'));
  press('cancel-folder');
  assert.equal(dir.opened,0);
  dir.contents.set(a.name,sample('audio',a.name));
  press('more-outputs');
  press('save-folder');
  await waitError();
  assert.equal(dir.opened,0);
  assert(!$('folder-dialog').open);
  query('#error button').click();
  dir.contents.set(a.name,a);
  press('more-outputs');
  press('save-folder');
  await until(() => $('folder-dialog').open);
  // Un fichier modifié pendant la confirmation ne doit pas être écrasé.
  dir.contents.set(a.name,invalid);
  press('confirm-folder');
  await waitError();
  assert.equal(dir.contents.get(a.name),invalid);
  assert.equal(dir.contents.get(b.name),b);
  assert(!dir.contents.has(c.name));
  query('#error button').click();

  dir = directory([a,b]);
  dir.fail = b.name;
  press('more-outputs');
  press('save-folder');
  await until(() => $('folder-dialog').open);
  press('confirm-folder');
  await waitError();
  assert.match($('error').textContent,/1 sur 3/);
  assert.equal((await fields(dir.contents.get(a.name))).length,0);
  assert.equal(dir.contents.get(b.name),b);
  assert(!dir.contents.has(c.name));
  query('#error button').click();

  dir.fail = null;
  press('more-outputs');
  press('save-folder');
  await until(() => $('folder-dialog').open);
  assert.equal($('folder-list').children.length,2);
  press('confirm-folder');
  await until(() => $('success').open);
  for (const [name,file] of dir.contents) {
    assert.equal((await fields(file)).length,0,name);
  }
  assert.equal(dir.contents.size,3);
  press('new-file');
  assert.equal(urls.size,0);
  console.log('Dossier simulé OK — confirmation, conflit, interruption, reprise, création et remplacement.');
};
