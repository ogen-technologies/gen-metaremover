(() => {
  'use strict';
  const {ascii, bytes, decoded, view, size, concat, uint, check, block, limit, empty} = Meta;
  const frameLabels = {
    TALB:'Album',TIT1:'Groupe',TIT2:'Titre',TIT3:'Sous-titre',TPE1:'Artiste',TPE2:'Artiste de l’album',
    TPE3:'Chef d’orchestre',TPE4:'Remix',TPOS:'Disque',TRCK:'N° de piste',TCON:'Genre',TYER:'Année',
    TDRC:'Date d’enregistrement',TDRL:'Date de sortie',TDOR:'Date d’origine',TDEN:'Date d’encodage',
    TSSE:'Logiciel',TENC:'Encodeur',TCOM:'Compositeur',TEXT:'Parolier',TCOP:'Droits d’auteur',
    TPUB:'Éditeur',TXXX:'Texte personnalisé',TBPM:'Tempo',TLEN:'Durée déclarée',TLAN:'Langue',TSRC:'Code ISRC',
    COMM:'Commentaire',PRIV:'Données privées',APIC:'Pochette',USLT:'Paroles',SYLT:'Paroles synchronisées',
    WXXX:'Lien personnalisé',WOAR:'Site de l’artiste',WCOP:'Droits',UFID:'Identifiant',GEOB:'Objet joint',
    CHAP:'Chapitre',CTOC:'Sommaire',POPM:'Popularité',PCNT:'Écoutes',OWNE:'Propriétaire',TMED:'Support',
    TDAT:'Date',TIME:'Heure',TKEY:'Tonalité',TSOA:'Tri de l’album',TSOP:'Tri de l’artiste',TSOT:'Tri du titre',
    TOWN:'Propriétaire',TOLY:'Parolier d’origine',TOPE:'Artiste d’origine',TOAL:'Album d’origine'
  };
  const oldNames = {TT1:'TIT1',TT2:'TIT2',TT3:'TIT3',TP1:'TPE1',TP2:'TPE2',TAL:'TALB',TRK:'TRCK',TYE:'TYER',
    TCO:'TCON',TXX:'TXXX',PIC:'APIC',COM:'COMM',ULT:'USLT',TCR:'TCOP',TEN:'TENC',TSS:'TSSE',TCM:'TCOM'};
  function syncSafe(data, at) {
    check(at + 4 <= data.length);
    let value = 0;
    for (let j = at; j < at + 4; j++) {
      check(data[j] < 128);
      value = value * 128 + data[j];
    }
    return value;
  }
  function encodeSize(n) {
    return Uint8Array.of(n >>> 21, (n >>> 14) & 127, (n >>> 7) & 127, n & 127);
  }
  function undoEscape(data) {
    return data.filter((b,i) => !(b === 0 && data[i-1] === 255));
  }
  function frameValue(code, data) {
    const name = oldNames[code] || code;
    const bin = 'Données binaires (' + size(data.length) + ')';
    if (name === 'APIC') {
      const mime = code === 'PIC' ? ascii(data,1,4) : ascii(data,1,Math.min(96,Math.max(1,data.indexOf(0,1))));
      return (mime || 'Image') + ' · ' + size(data.length);
    }
    if (['PRIV','UFID','POPM','CHAP','CTOC'].includes(name)) {
      const sep = data.indexOf(0);
      return sep > 0 ? decoded(data.subarray(0,sep)) + ' · ' + size(data.length) : bin;
    }
    if (name === 'COMM' || name === 'USLT' || name.startsWith('T') || name === 'WXXX') {
      const part = data.subarray(['COMM','USLT'].includes(name) ? 4 : 1);
      const encoding = ['latin1', part[0] === 254 && part[1] === 255 ? 'utf-16be' : 'utf-16le', 'utf-16be','utf-8'][data[0]];
      return decoded(part, encoding).replace(/\ufeff/g, '').replace(/^·\s*/, '');
    }
    if (name.startsWith('W')) return decoded(data,'latin1');
    return bin;
  }
  function id3(r, tag) {
    const version = tag[3], flags = tag[5];
    const group = 'ID3v2.' + version;
    return block(r, () => {
      check(ascii(tag,0,3) === 'ID3' && [2,3,4].includes(version) && !(version === 2 && flags & 64));
      const len = syncSafe(tag,6);
      check(len + 10 <= tag.length);
      let body = tag.subarray(10,10+len);
      if (version < 4 && flags & 128) body = undoEscape(body);
      let offset = 0;
      if (flags & 64) offset = version === 4 ? syncSafe(body,0) : view(body).getUint32(0) + 4;
      const parts = [];
      const head = version === 2 ? 6 : 10;
      while (offset < body.length && body[offset] !== 0) {
        const code = ascii(body, offset, offset + (version === 2 ? 3 : 4));
        check(/^[A-Z0-9]{3,4}$/.test(code));
        const length = version === 4 ? syncSafe(body,offset+4) : version === 3 ? view(body).getUint32(offset+4)
          : (body[offset+3] << 16) + (body[offset+4] << 8) + body[offset+5];
        const frameFlags = head === 10 ? body[offset+9] : 0;
        const end = offset + head + length;
        check(end <= body.length);
        let value = body.subarray(offset+head,end);
        if (version === 4 && (flags & 128 || frameFlags & 2)) value = undoEscape(value);
        if (version === 4 && frameFlags & 1) value = value.subarray(4);
        const packed = version === 4 ? frameFlags & 0x4c : frameFlags & 0xe0;
        const key = oldNames[code] || code;
        let label = frameLabels[key] || code;
        let display = packed ? size(length) + ' · bloc codé' : frameValue(code,value);
        let detail = code;
        if (!packed && ['TXXX','WXXX'].includes(key) && display.includes(' · ')) {
          const [name,...parts] = display.split(' · ');
          label = Meta.label(name);
          detail += ' · ' + name;
          display = parts.join(' · ');
        }
        const effect = ['CHAP','CTOC','SYLT'].includes(key) ? 'Les chapitres ou paroles synchronisées choisis seront retirés.' : '';
        const id = r.add(group, label, display, detail, effect);
        parts.push({id, data:body.subarray(offset,end)});
        offset = end;
      }
      if (body.subarray(offset).some(n => n !== 0)) {
        const id = r.add(group,'Données annexes',size(body.length-offset),'Padding');
        parts.push({id, data:body.subarray(offset)});
      }
      return selected => {
        const payload = concat(...parts.filter(p => !selected.has(p.id)).map(p => p.data));
        const header = tag.slice(0,10);
        // Retirer l’en-tête étendu devenu obsolète (CRC, taille du bourrage).
        header[5] &= version === 4 ? 0xb0 : 0x20;
        header.set(encodeSize(payload.length),6);
        const footer = header[5] & 16 ? concat(bytes('3DI'),header.subarray(3)) : empty;
        return concat(header,payload,footer);
      };
    }, group,'Balises ID3 non décomposables',tag);
  }
  function legacy(r,data) {
    const v11 = !data[125] && data[126] > 0;
    const spec = [['Titre',3,33],['Artiste',33,63],['Album',63,93],['Année',93,97],['Commentaire',97,v11 ? 125 : 127]];
    if (v11) spec.push(['N° de piste',126,127]);
    if (data[127] !== 255) spec.push(['Genre',127,128]);
    return block(r, () => {
      const fields = [];
      for (const [name,at,end] of spec) {
        const value = at >= 126 ? String(data[at]) : decoded(data.subarray(at,end));
        if (value) fields.push({at,end,id:r.add('ID3v1',name,value)});
      }
      return selected => {
        const out = data.slice();
        for (const f of fields) if (selected.has(f.id)) out.fill(f.at === 127 ? 255 : 0,f.at,f.end);
        return out;
      };
    },'ID3v1','Ancienne balise',data);
  }
  function ape(r,data) {
    return block(r, () => {
      const header = ascii(data,0,8) === 'APETAGEX';
      const footer = data.subarray(-32);
      const count = view(footer).getUint32(16,true);
      let pos = header ? 32 : 0;
      const parts = [];
      for (let i=0; i<count; i++) {
        const len = view(data).getUint32(pos,true), flags = view(data).getUint32(pos+4,true);
        const sep = data.indexOf(0,pos+8), end = sep + 1 + len;
        check(sep > pos+8 && end <= data.length-32);
        const name = ascii(data,pos+8,sep);
        const value = flags & 6 ? size(len) : decoded(data.subarray(sep+1,end));
        const id = r.add('APE',Meta.label(name),value,name);
        parts.push({id, data:data.subarray(pos,end)});
        pos = end;
      }
      check(pos === data.length-32);
      return selected => {
        const keep = parts.filter(p => !selected.has(p.id));
        const body = concat(...keep.map(p => p.data));
        function update(h) {
          const out = h.slice();
          view(out).setUint32(12,body.length+32,true);
          view(out).setUint32(16,keep.length,true);
          return out;
        }
        return concat(header ? update(data.subarray(0,32)) : empty,body,update(footer));
      };
    }, 'APE','Balises APE',data);
  }
  async function tagAt(r,start,end,parse,name) {
    check(start >= 0 && end <= r.input.size && start < end);
    if (end-start > limit) r.remove(start,end,name,'Bloc volumineux',size(end-start));
    else r.patch(start,end,parse(r,await r.input.read(start,end-start)));
  }
  async function removeTails(r) {
    const input = r.input;
    let end = input.size;
    while (end >= 32) {
      const last = await input.read(Math.max(0,end-128),Math.min(128,end));
      const footer = last.subarray(-32);
      if (last.length === 128 && ascii(last,0,3) === 'TAG') {
        await tagAt(r,end-128,end,legacy,'ID3v1');
        end -= 128;
        if (end >= 227 && ascii(await input.read(end-227,4)) === 'TAG+') {
          r.remove(end-227,end,'ID3v1','Extension TAG+','227 o');
          end -= 227;
        }
      } else if (ascii(footer,0,8) === 'APETAGEX') {
        let n = view(footer).getUint32(12,true);
        check(n >= 32 && n <= end);
        if (end >= n+32 && ascii(await input.read(end-n-32,8)) === 'APETAGEX') n += 32;
        await tagAt(r,end-n,end,ape,'APE');
        end -= n;
      } else if (ascii(footer,22,25) === '3DI') {
        const len = syncSafe(footer,28) + 20;
        await tagAt(r,end-len,end,id3,'ID3');
        end -= len;
      } else if (ascii(footer,23) === 'LYRICS200') {
        const n = Number(ascii(footer,17,23)) + 15;
        check(n >= 26 && n <= end && ascii(await input.read(end-n,11)) === 'LYRICSBEGIN');
        r.remove(end-n,end,'Lyrics3','Paroles',size(n));
        end -= n;
      } else if (ascii(footer,23) === 'LYRICSEND') {
        const text = ascii(await input.read(Math.max(0,end-5120), Math.min(5120,end)));
        const start = text.lastIndexOf('LYRICSBEGIN');
        check(start >= 0);
        const n = text.length-start;
        r.remove(end-n,end,'Lyrics3','Paroles',size(n));
        end -= n;
      } else break;
    }
    return end;
  }

  const rates = [44100,48000,32000];
  const high = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
  const low = [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
  function frameAt(b, i) {
    if (b[i] !== 255 || (b[i+1] & 0xe6) !== 0xe2) return;
    const version = (b[i+1] >> 3) & 3;
    const rate = rates[(b[i+2] >> 2) & 3] / [4,0,2,1][version];
    const kbps = (version === 3 ? high : low)[b[i+2] >> 4];
    if (version === 1 || !kbps || !rate) return;
    return {rate, kbps, channels:b[i+3] >= 192 ? 1 : 2,
      length:Math.floor((version === 3 ? 144000 : 72000) * kbps / rate) + ((b[i+2] >> 1) & 1)};
  }
  async function mp3(r) {
    r.format('MP3','audio/mpeg','mp3');
    const input = r.input;
    const end = await removeTails(r);
    let pos = 0, frames = 0;
    while (pos + 4 <= end) {
      const buffer = await input.read(pos,Math.min(end-pos,1024*1024));
      let i = 0;
      while (i+4 <= buffer.length) {
        const frame = frameAt(buffer,i);
        if (!frame) break;
        check(pos+i+frame.length <= end,'Dernière trame MP3 tronquée.');
        if (!frames) {
          r.fact('Fréquence',frame.rate + ' Hz');
          r.fact('Canaux',frame.channels === 1 ? 'Mono' : 'Stéréo');
          const header = ascii(buffer,i,i+frame.length);
          const encoder = header.match(/(?:LAME|Lavc|Lavf)[.\dA-Za-z]{1,9}/);
          if (encoder) r.fact('En-tête de trame',encoder[0]);
        }
        frames++;
        i += frame.length;
      }
      if (i) { pos += i; continue; }
      const sig = ascii(buffer,0,8);
      if (sig.startsWith('ID3') && buffer.length >= 10) {
        const length = syncSafe(buffer,6)+10+(buffer[3] === 4 && buffer[5] & 16 ? 10 : 0);
        check(pos+length <= end);
        await tagAt(r,pos,pos+length,id3,'ID3');
        pos += length;
      } else if (sig === 'APETAGEX') {
        const length = view(buffer).getUint32(12,true) + 32;
        check(pos+length <= end);
        await tagAt(r,pos,pos+length,ape,'APE');
        pos += length;
      } else if (!buffer[0]) {
        const n = buffer.findIndex(b => b !== 0);
        pos += n < 0 ? buffer.length : n;
      } else {
        check(false,'Trame MP3 invalide ou variante non prise en charge. La copie ne peut pas être vérifiée.');
      }
    }
    check(frames && (pos === end || !(await input.read(pos,end-pos)).some(Boolean)), 'Flux audio MP3 incomplet.');
    r.fact('Trames MPEG',frames);
  }
  Object.assign(Meta,{mp3,id3});
})();
