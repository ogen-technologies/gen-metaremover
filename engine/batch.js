/* Export local d’un lot, sans compresser une seconde fois les médias. */
(() => {
  'use strict';
  const {bytes, check, concat, crc32, empty, uint, InvalidFile} = Meta;
  const chunkSize = 1024 * 1024;
  const key = name => name.normalize('NFC').toLowerCase();

  function fit(stem, suffix) {
    // Une entrée unique, sans chemin, qui tient dans un nom de fichier Ubuntu.
    const chars = Array.from(stem).slice(0,255);
    while (bytes(chars.join('') + suffix).length > 255) chars.pop();
    return chars.join('') + suffix;
  }
  function baseName({source,report}) {
    const name = source.name.replace(/[\x00-\x1f\x7f/\\:\u202a-\u202e\u2066-\u2069]/g,'_');
    const dot = name.lastIndexOf('.');
    const ext = name.slice(dot+1).toLowerCase();
    const correct = dot > 0 && (ext === report.ext || report.ext === 'jpg' && ext === 'jpeg');
    return correct ? fit(name.slice(0,dot),name.slice(dot)) : fit(name || 'media','.'+report.ext);
  }
  function assignNames(items) {
    const names = items.map(baseName);
    const reserved = new Set(names.map(key));
    const numbers = new Map();
    items.forEach((item,i) => {
      const first = names[i], id = key(first), dot = first.lastIndexOf('.');
      let number = numbers.get(id) || 0;
      let name = first;
      if (number) {
        do {
          name = fit(first.slice(0,dot),' (' + (++number) + ')' + first.slice(dot));
        } while (reserved.has(key(name)));
        reserved.add(key(name));
      }
      numbers.set(id,number || 1);
      item.name = name;
    });
  }

  // Tout vérifier avant de livrer une archive ou de proposer une écriture.
  async function prepare(items,signal,progress) {
    const outputs = [];
    for (const [i,item] of items.entries()) {
      signal.throwIfAborted();
      const {source,report,selected,name} = item;
      progress(i,items.length,source.name);
      try {
        report.input.signal = signal;
        const {file,result} = selected.size ? await report.export(selected) : {file:source,result:report};
        outputs.push({item,file:new File([file],name,{type:report.mime}),report:result,removed:selected.size});
      } catch (e) {
        signal.throwIfAborted();
        throw new InvalidFile('« ' + source.name + ' » — ' + (e instanceof InvalidFile ? e.message :
          'Lecture impossible. Réimportez ce fichier ou retirez-le du lot.'));
      }
    }
    signal.throwIfAborted();
    return outputs;
  }

  const le16 = n => uint(n,2,true);
  const le32 = n => uint(n,4,true);
  const le64 = n => uint(n,8,true);
  const max32 = 0xffffffff;
  function zip64(values) {
    return values.length ? concat(le16(1),le16(values.length*8),...values.map(le64)) : empty;
  }
  // Format PKWARE, méthode Store et noms UTF-8. Les octets de chaque fichier
  // restent des Blob. Seul un tronçon à la fois est lu pour la somme CRC.
  async function archive(outputs,signal,progress) {
    const body = [], directory = [];
    let offset = 0, dirSize = 0;
    for (const [i,{file}] of outputs.entries()) {
      const name = bytes(file.name);
      let crc = 0;
      for (let pos = 0; pos < file.size; pos += chunkSize) {
        signal.throwIfAborted();
        if (pos % (chunkSize*8) === 0) progress(i,outputs.length,file.name,pos/file.size);
        const data = await file.slice(pos,pos+chunkSize).arrayBuffer();
        crc = crc32(new Uint8Array(data),crc);
      }
      const sizes = file.size >= max32 ? [file.size,file.size] : [];
      const localExtra = zip64(sizes);
      const dirExtra = offset >= max32 ? zip64([...sizes,offset]) : localExtra;
      const len = le32(Math.min(file.size,max32));
      // Date ZIP neutre au 1er janvier 1980. Ne pas recopier l’horodatage source.
      const fields = concat(le16(0x800),le16(0),le16(0),le16(33),le32(crc),len,len,le16(name.length));
      const header = concat(le32(0x04034b50),le16(localExtra.length ? 45 : 20),fields,
        le16(localExtra.length),name,localExtra);
      const entry = concat(le32(0x02014b50),le16(45),le16(dirExtra.length ? 45 : 20),fields,
        le16(dirExtra.length),new Uint8Array(10),le32(Math.min(offset,max32)),name,dirExtra);
      body.push(header,file);
      directory.push(entry);
      offset += header.length + file.size;
      dirSize += entry.length;
    }
    signal.throwIfAborted();
    const count = outputs.length;
    if (offset >= max32 || dirSize >= max32 || count >= 65535) {
      directory.push(concat(le32(0x06064b50),le64(44),le16(45),le16(45),le32(0),le32(0),
        le64(count),le64(count),le64(dirSize),le64(offset),
        le32(0x07064b50),le32(0),le64(offset+dirSize),le32(1)));
    }
    const n = le16(Math.min(count,65535));
    const end = concat(le32(0x06054b50),le32(0),n,n,le32(Math.min(dirSize,max32)),le32(Math.min(offset,max32)),le16(0));
    return new File([...body,...directory,end],'gen-metaclean.zip',{type:'application/zip'});
  }

  async function existing(dir,name) {
    try {
      return await dir.getFileHandle(name);
    } catch (e) {
      if (e.name === 'NotFoundError') return null;
      throw e;
    }
  }
  async function identical(a,b,signal) {
    if (a.size !== b.size) return false;
    for (let pos=0; pos<a.size; pos+=chunkSize) {
      signal.throwIfAborted();
      const [x,y] = await Promise.all([a,b].map(async file =>
        new Uint8Array(await file.slice(pos,pos+chunkSize).arrayBuffer())));
      if (x.length !== y.length) return false;
      for (let i=0;i<x.length;i++) if (x[i] !== y[i]) return false;
    }
    return true;
  }
  function conflict(name) {
    return '« ' + name + ' » existe déjà et ne correspond pas au fichier importé. Choisissez un autre dossier ou utilisez le ZIP.';
  }
  async function planFolder(dir,outputs,signal,progress) {
    const writes = [];
    for (const [i,out] of outputs.entries()) {
      signal.throwIfAborted();
      const name = out.file.name;
      progress(i,outputs.length,name);
      const handle = await existing(dir,name);
      if (handle) {
        check(name === out.item.source.name && await identical(out.item.source,await handle.getFile(),signal),conflict(name));
        if (!out.removed) continue;
      }
      writes.push({out,handle});
    }
    signal.throwIfAborted();
    return {dir,writes};
  }

  // L’appelant demande une confirmation après planFolder. Contrôler à nouveau
  // les destinations après cette attente, puis juste avant la validation.
  async function writeOne(dir,{out,handle},signal) {
    const name = out.file.name;
    const target = await existing(dir,name);
    if (handle) {
      check(target && await handle.isSameEntry(target),conflict(name));
    } else {
      check(!target,conflict(name));
    }
    signal.throwIfAborted();
    const dest = target || await dir.getFileHandle(name,{create:true});
    const stream = await dest.createWritable({mode:'exclusive'});
    try {
      // La copie peut référencer des tranches du fichier remplacé. L’écriture
      // reste temporaire jusqu’à close(), qui intervient après le contrôle.
      for (let pos=0;pos<out.file.size;pos+=chunkSize*8) {
        signal.throwIfAborted();
        await stream.write(out.file.slice(pos,pos+chunkSize*8));
      }
      const before = await dest.getFile();
      check(handle ? await identical(out.item.source,before,signal) : before.size === 0,conflict(name));
      signal.throwIfAborted();
      await stream.close();
    } catch (e) {
      await stream.abort().catch(() => {});
      throw e;
    }
    return dest;
  }

  Meta.batch = {assignNames,prepare,archive,planFolder,writeOne};
})();
