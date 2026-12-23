/* Scripts classiques pour fonctionner aussi par double clic en file://. */
(() => {
  'use strict';
  const empty = new Uint8Array();
  const encoder = new TextEncoder();
  const utf8 = new TextDecoder();
  const latin1 = new TextDecoder('latin1');
  const bytes = text => encoder.encode(text);
  const view = data => new DataView(data.buffer, data.byteOffset, data.byteLength);
  const ascii = (data, start = 0, end = data.length) => latin1.decode(data.subarray(start, end));
  const decoded = (data, encoding) => {
    const part = data.subarray(0, 16384);
    let value = (encoding ? new TextDecoder(encoding) : utf8).decode(part);
    if (!encoding && value.includes('\ufffd')) value = latin1.decode(part);
    return value.replace(/\0+$/, '').replace(/\0+/g, ' · ').trim() + (data.length > part.length ? '…' : '');
  };
  const hex = data => Array.from(data, b => b.toString(16).padStart(2, '0')).join('');
  const number = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2});
  function size(n) {
    const p = Math.min(4, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)));
    return number.format(n / 1024 ** p) + ' ' + ['o','Kio','Mio','Gio','Tio'][p];
  }
  function concat(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
  }
  function uint(value, length = 4, little = false) {
    const data = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      data[little ? i : length - i - 1] = value % 256;
      value = Math.floor(value / 256);
    }
    check(!value);
    return data;
  }
  class InvalidFile extends Error {}
  function check(condition, message = 'Le fichier est incomplet ou sa structure est invalide.') {
    if (!condition) throw new InvalidFile(message);
  }

  const crcTable = Uint32Array.from({length: 256}, (_, n) => {
    for (let k = 0; k < 8; k++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  function crc32(part, previous = 0) {
    let c = previous ^ -1;
    for (let j = 0; j < part.length; j++) c = crcTable[(c ^ part[j]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }
  // Les grands flux restent des tranches du fichier source. Seuls les en-têtes
  // proches et les blocs à interpréter sont placés en mémoire JavaScript.
  const limit = 16 * 1024 ** 2;
  class Input {
    constructor(file, signal) {
      this.file = file;
      this.size = file.size;
      this.signal = signal;
      this.cache = empty;
      this.start = 0;
      this.reads = 0;
    }
    async read(pos, count) {
      this.signal?.throwIfAborted();
      check(pos >= 0 && count >= 0 && pos + count <= this.size && count <= limit);
      check(++this.reads < 2_000_000, 'Fichier trop complexe pour une analyse fiable.');
      if (pos < this.start || pos + count > this.start + this.cache.length) {
        this.start = pos;
        this.cache = new Uint8Array(await this.file.slice(pos, pos + Math.max(count, 65536)).arrayBuffer());
        check(this.cache.length >= count);
      }
      return this.cache.subarray(pos - this.start, pos - this.start + count);
    }
  }

  class Report {
    constructor(file, signal) {
      this.input = new Input(file, signal);
      this.fields = [];
      this.facts = [];
      this.edits = [];
      this.warnings = new Set();
      this.textLength = 0;
    }
    format(type, mime, ext) {
      this.type = type;
      this.mime = mime;
      this.ext = ext;
    }
    add(group, name, value, code = '', effect = '') {
      const field = {id: this.fields.length, group, name: String(name).slice(0, 256),
        value: String(value || 'Champ vide').slice(0, 16385), code: String(code).slice(0, 256), effect};
      this.textLength += field.value.length;
      check(field.id < 10000 && this.textLength < limit, 'Trop de métadonnées pour une analyse fiable.');
      this.fields.push(field);
      return field.id;
    }
    fact(name, value) {
      check(this.facts.length < 4096);
      this.facts.push({name, value: String(value)});
    }
    patch(start, end, build) {
      check(start >= 0 && start < end && end <= this.input.size);
      this.edits.push({start, end, build});
    }
    remove(start, end, ...info) {
      const id = this.add(...info);
      this.patch(start, end, selected => selected.has(id) ? null : undefined);
      return id;
    }
    // Une édition renvoie undefined si inchangée, null pour un retrait complet,
    // ou les nouveaux octets du seul bloc concerné.
    async export(ids) {
      const selected = new Set(ids);
      check(selected.size && Array.from(selected).every(id => this.fields[id]?.id === id),
        'Choisissez au moins un champ à supprimer.');
      const changes = [];
      for (const edit of this.edits) {
        const data = await edit.build(selected);
        if (data !== undefined) changes.push({...edit, data});
      }
      await this.finalize?.(changes, selected);
      const file = splice(this.input.file, changes, this.mime);
      const result = await inspect(file, this.input.signal);
      check(matchesReport(this,result,selected),
        'La vérification de la copie a échoué. Aucun fichier exporté. Essayez de retirer tout le groupe concerné.');
      return {file, result};
    }
  }
  function matchesReport(expected, actual, removed = new Set()) {
    if (expected.mime !== actual.mime || expected.fields.length-removed.size !== actual.fields.length) return false;
    const key = f => JSON.stringify([f.group, f.name, f.code, f.value]);
    const retained = expected.fields.filter(f => !removed.has(f.id)).map(key).sort();
    const found = actual.fields.map(key).sort();
    return retained.every((value,i) => value === found[i]);
  }
  function splice(file, changes, type = '') {
    const parts = [];
    let pos = 0;
    for (const {start, end, data} of changes.sort((a, b) => a.start - b.start)) {
      check(start >= pos && end <= file.size && end > start);
      if (pos < start) parts.push(file.slice(pos, start));
      if (data) parts.push(data);
      pos = end;
    }
    parts.push(file.slice(pos));
    return new Blob(parts, {type});
  }

  // Si un sous-format est privé ou illisible, offrir le retrait du bloc entier.
  function block(report, parse, group, name, data, code = '') {
    const first = report.fields.length;
    const textLength = report.textLength;
    try {
      const write = parse();
      if (report.fields.length > first) {
        const last = report.fields.length;
        return selected => {
          let count = 0;
          for (let i = first; i < last; i++) if (selected.has(i)) count++;
          if (count === 0) return undefined;
          return count === last - first ? null : write(selected);
        };
      }
    } catch (e) {
      if (!(e instanceof InvalidFile || e instanceof RangeError)) throw e;
      report.fields.length = first;
      report.textLength = textLength;
    }
    const id = report.add(group, name, 'Bloc entier (' + size(data.length) + ')', code);
    return selected => selected.has(id) ? null : undefined;
  }
  async function inspect(file, signal) {
    check(file.size >= 8, 'Ce fichier est vide ou trop court.');
    const report = new Report(file, signal);
    const head = await report.input.read(0, Math.min(16, file.size));
    const sig = ascii(head, 0, 4);
    if (head[0] === 255 && head[1] === 216) await Meta.jpeg(report);
    else if (hex(head.subarray(0, 8)) === '89504e470d0a1a0a') await Meta.png(report);
    else if (['RIFF', 'RF64', 'BW64'].includes(sig) && ascii(head, 8, 12) === 'WAVE') await Meta.wave(report, sig);
    else if (hex(head.subarray(0, 4)) === '1a45dfa3') await Meta.webm(report);
    else if (sig.startsWith('ID3') || sig === 'APET' || (head[0] === 255 && head[1] >= 224)) await Meta.mp3(report);
    else throw new InvalidFile('Format non reconnu. Utilisez une image JPEG ou PNG, un son WAV ou MP3, ou un fichier WebM.');
    report.input.cache = empty;
    return report;
  }
  globalThis.Meta = {ascii, bytes, decoded, hex, view, size, concat, uint, check, InvalidFile,
    crc32, empty, limit, block, inspect, splice, matchesReport};
})();
