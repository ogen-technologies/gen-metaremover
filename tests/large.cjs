const assert = require('node:assert/strict');
require('../engine/core.js');
require('../engine/wave.js');

(async () => {
  // 256 Mio de silence. La lecture des zones demandées est comptabilisée pour
  // détecter toute régression qui chargerait le flux entier en mémoire JS.
  const {uint} = Meta;
  const le = n => uint(n,4,true);
  const silence = new Blob([new Uint8Array(1024*1024)]);
  const length = silence.size*256;
  const head = new Blob(['WAVEfmt ',le(16),uint(1,2,true),uint(1,2,true),le(44100),le(88200),
    uint(2,2,true),uint(16,2,true),'data',le(length)]);
  const tags = new Blob(['LIST',le(18),'INFOINAM',le(6),'Essai\0']);
  const source = new Blob(['RIFF',le(head.size+length+tags.size),head,...Array(256).fill(silence),tags]);
  let read = 0;
  const slice = source.slice.bind(source);
  source.slice = (...args) => {
    const part = slice(...args);
    const toArray = part.arrayBuffer.bind(part);
    part.arrayBuffer = () => { read += part.size; return toArray(); };
    return part;
  };
  const report = await Meta.inspect(source);
  assert.equal(report.fields.length,1);
  assert.equal(report.fields[0].value,'Essai');
  const {file,result} = await report.export([0]);
  assert.equal(result.fields.length,0);
  assert.equal(file.size,source.size-tags.size);
  assert(read < 128*1024);
  console.log('WAV de 256 Mio —',read,'octets lus sur la source, balise finale supprimée.');
})().catch(err => {console.error(err);process.exitCode=1;});
