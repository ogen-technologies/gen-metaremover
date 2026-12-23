const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {join} = require('node:path');
const {window} = new (require('jsdom').JSDOM)();
Object.assign(global,{DOMParser:window.DOMParser,XMLSerializer:window.XMLSerializer});
for (const name of ['core','metadata','images','mp3','wave','webm','batch']) require('../engine/'+name+'.js');
require('../catalog.js');

const main = async dir => {
  const cases = JSON.parse(await fs.readFile(join(dir,'cases.json'),'utf8'));
  const items = [];
  let tests = 0;
  for (const {file, values, secret} of cases) {
    const bytes = await fs.readFile(join(dir,file));
    const blob = new File([bytes],'faux.txt');
    const report = await Meta.inspect(blob);
    for (const value of values) {
      assert(report.fields.some(f => f.value.includes(value)),file + ' : valeur manquante ' + value);
    }
    const ids = report.fields.map(f=>f.id);
    items.push({source:new File([blob],file),report,selected:new Set()});
    for (const field of report.fields) {
      const {file:copy,result} = await report.export([field.id]);
      assert.equal(result.fields.length,ids.length-1);
      if (field.value === secret) {
        const one = Buffer.from(await copy.arrayBuffer());
        assert(!one.includes(secret),'Donnée résiduelle en clair dans '+file);
        await fs.writeFile(join(dir,'one-'+file),one);
      }
      tests++;
    }
    const {file:clean,result} = await report.export(ids);
    assert.deepEqual(result.fields,[]);
    const content = Buffer.from(await clean.arrayBuffer());
    assert(!content.includes(secret));
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()),bytes);
    await fs.writeFile(join(dir,'clean-'+file),content);
    console.log(file,report.fields.length,'champs contrôlés,',content.length,'octets après nettoyage');
    tests++;
  }
  const {signal} = new AbortController();
  Meta.batch.assignNames(items);
  // Le ZIP de référence passe par les mêmes catégories que la liste interactive.
  const {entries,groups} = Meta.catalog.index(items);
  const {sections} = Meta.catalog.view(entries,{query:''});
  const all = sections.flatMap(section => section.rows);
  assert.equal(all.length,items.reduce((sum,item) => sum+item.report.fields.length,0));
  assert.equal(new Set(all).size,all.length);
  for (const group of groups) {
    const {matches} = Meta.catalog.view(entries,{query:'',group});
    assert(matches.length > 0 && matches.every(row => row.field.group === group));
  }
  for (const section of sections) Meta.catalog.change(section.rows,true);
  for (const item of items) assert.equal(item.selected.size,item.report.fields.length);
  console.log('Catalogue vérifié —',all.length,'champs,',groups.size,'groupes,',sections.length,'catégories');
  const outputs = await Meta.batch.prepare(items,signal,()=>{});
  const zip = await Meta.batch.archive(outputs,signal,()=>{});
  await fs.writeFile(join(dir,'gen-metaclean.zip'),new Uint8Array(await zip.arrayBuffer()));
  for (const bad of [[],[255,216,255,1,255,217,1,1],[0,1,2,3,4,5,6,7],[73,68,51,4,0,0,127,127,127,127]]) {
    await assert.rejects(() => Meta.inspect(new Blob([Uint8Array.from(bad)])));
  }
  console.log(tests,'exports vérifiés, 4 fichiers invalides refusés');
  window.close();
};
main(process.argv[2]).catch(e => {console.error(e);process.exitCode=1;});
