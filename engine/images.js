(() => {
  'use strict';
  const {ascii, bytes, decoded, view, size, concat, uint, check, crc32, limit, color} = Meta;
  const xmpHeader = 'http://ns.adobe.com/xap/1.0/\0';

  function jpegPart(marker, data) {
    return concat(new Uint8Array([255, marker]), uint(data.length+2, 2), data);
  }

  // Les JPEG progressifs peuvent comporter plusieurs balayages et des
  // commentaires entre eux. Ignorer FF00 (échappement) et les marqueurs RST.
  async function endOfScan(input, pos) {
    while (pos < input.size) {
      const part = await input.read(pos, Math.min(1024 ** 2, input.size - pos));
      let i = -1;
      while ((i = part.indexOf(255, i+1)) >= 0) {
        if (i === part.length - 1) break;
        const next = part[i+1];
        if (next !== 0 && (next < 208 || next > 215)) return pos + i;
      }
      check(i !== 0);
      pos += i === -1 ? part.length : i;
    }
    check(false);
  }

  async function jpeg(r) {
    const input = r.input;
    r.format('JPEG','image/jpeg','jpg');
    let pos = 2, dimensions = false, scan = false, end = false, icc;
    while (pos < input.size) {
      const pair = await input.read(pos,2);
      check(pair[0] === 255 && pair[1] !== 0);
      if (pair[1] === 255) { pos++; continue; }
      const start = pos, marker = pair[1];
      pos += 2;
      if (marker === 0xd9) { end = true; break; }
      if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const length = view(await input.read(pos,2)).getUint16(0);
      check(length >= 2);
      const data = await input.read(pos + 2, length - 2);
      pos += length;
      if (marker === 0xda) {
        scan = true;
        pos = await endOfScan(input, pos);
      } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4,0xc8,0xcc].includes(marker)) {
        const height = view(data).getUint16(1), width = view(data).getUint16(3);
        check(width && data.length >= 6);
        r.fact('Dimensions', width + ' × ' + height + ' px');
        r.fact('Échantillonnage', data[0] + ' bits · ' + data[5] + ' composante' + (data[5] > 1 ? 's' : ''));
        dimensions = true;
      } else if (marker === 0xfe) {
        r.remove(start, pos, 'JPEG', 'Commentaire', decoded(data), 'COM');
      } else if (marker >= 0xe0 && marker <= 0xef) {
        const sig = ascii(data, 0, 40);
        let write;
        if (marker === 0xe1 && sig.startsWith('Exif\0\0')) {
          const edit = Meta.exif(r, data.subarray(6));
          write = s => {
            const out = edit(s);
            return out && concat(data.subarray(0,6),out);
          };
        } else if (marker === 0xe1 && sig.startsWith(xmpHeader)) {
          const edit = Meta.xml(r, data.subarray(xmpHeader.length));
          write = s => {
            const out = edit(s);
            return out && concat(bytes(xmpHeader), out);
          };
        } else if (marker === 0xed && sig.startsWith('Photoshop 3.0\0')) {
          write = Meta.photoshop(r, data);
        } else if (marker === 0xe0 && sig.startsWith('JFIF\0') && data.length >= 14) {
          r.fact('JFIF', data[5] + '.' + String(data[6]).padStart(2,'0'));
          const x = view(data).getUint16(8), y = view(data).getUint16(10);
          const dpi = data[7] !== 0 || x !== 1 || y !== 1
            ? r.add('JFIF','Densité',x + ' × ' + y + (['', ' ppp', ' pts/cm'][data[7]] || ''),'Density') : null;
          const thumb = data.length > 14 || data[12] || data[13]
            ? r.add('JFIF','Miniature intégrée', size(data.length-14),'Thumbnail') : null;
          write = s => {
            if (!s.has(dpi) && !s.has(thumb)) return;
            const out = data.slice(0, s.has(thumb) ? 14 : data.length);
            if (s.has(thumb)) out.fill(0,12,14);
            if (s.has(dpi)) out.set([0,0,1,0,1],7);
            return out;
          };
        } else if (marker === 0xee && sig.startsWith('Adobe')) {
          r.fact('Transformation Adobe', ['RVB / CMJN','YCbCr','YCCK'][data[11]] || 'APP14');
        } else if (marker === 0xe2 && sig.startsWith('ICC_PROFILE\0')) {
          icc ??= r.add('JPEG','Profil colorimétrique', 'ICC' + (data.length >= 34 ? ' · ' + ascii(data,30,34) : ''), 'APP2', color);
          r.patch(start, pos, s => s.has(icc) ? null : undefined);
        } else {
          const code = 'APP' + (marker-0xe0);
          const name = sig.startsWith('http://ns.adobe.com/xmp/extension/') ? 'Extension XMP' :
            sig.startsWith('MPF\0') ? 'Index multi-image' : sig.startsWith('JFXX') ? 'Miniature JFXX' :
            sig.includes('jumb') ? 'Provenance JUMBF' : 'Bloc ' + code;
          r.remove(start,pos,'JPEG',name,size(data.length),code,
            'Ce bloc annexe peut contenir un aperçu ou des données propres à l’appareil.');
        }
        if (write) r.patch(start, pos, selected => {
          const out = write(selected);
          return out && jpegPart(marker, out);
        });
      }
    }
    check(dimensions && scan && end, 'Image JPEG tronquée ou sans données lisibles.');
    if (pos < input.size) r.remove(pos,input.size,'JPEG','Données après la fin de l’image',size(input.size-pos),
      'EOI+', 'Ces données peuvent contenir une seconde photo ou une vidéo associée.');
  }

  function pngPart(name, data) {
    const payload = concat(bytes(name), data);
    return concat(uint(data.length), payload, uint(crc32(payload)));
  }
  async function inflate(data) {
    const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    const parts = [];
    let length = 0;
    for (;;) {
      const {value, done} = await reader.read();
      if (done) return concat(...parts);
      length += value.length;
      if (length > 2 * 1024 ** 2) {
        await reader.cancel();
        throw new RangeError();
      }
      parts.push(value);
    }
  }
  async function pngText(r, data, name) {
    const end = data.indexOf(0);
    const key = end > 0 ? ascii(data,0,end) : 'Texte';
    let body;
    try {
      check(end > 0 && end <= 79);
      let offset = end + 1;
      if (name === 'iTXt') {
        check(data[offset] <= 1 && data[offset+1] === 0);
        const lang = data.indexOf(0,offset+2);
        const title = data.indexOf(0,lang+1);
        check(lang >= 0 && title >= 0);
        offset = title+1;
      } else if (name === 'zTXt') {
        check(data[offset++] === 0);
      }
      body = data.subarray(offset);
      if (name === 'zTXt' || name === 'iTXt' && data[end+1]) body = await inflate(body);
    } catch {
      const id = r.add('PNG',key, 'Bloc texte non lisible (' + size(data.length) + ')',name);
      return s => s.has(id) ? null : undefined;
    }
    if (key === 'XML:com.adobe.xmp') {
      const edit = Meta.xml(r, body);
      return s => {
        const out = edit(s);
        return out && pngPart('iTXt', concat(bytes(key), new Uint8Array(5), out));
      };
    }
    const id = r.add('PNG',Meta.label(key),decoded(body,name === 'iTXt' ? 'utf-8' : 'latin1'),name + ' · ' + key);
    return s => s.has(id) ? null : undefined;
  }
  const ancillary = {
    pHYs:'Densité de pixels', tIME:'Dernière modification', iCCP:'Profil colorimétrique', cHRM:'Chromaticité',
    gAMA:'Gamma', sRGB:'Espace colorimétrique', cICP:'Description colorimétrique', sBIT:'Bits significatifs',
    bKGD:'Fond suggéré', hIST:'Histogramme', sPLT:'Palette suggérée', oFFs:'Décalage', sCAL:'Échelle',
    pCAL:'Étalonnage', dSIG:'Signature', caBX:'Provenance C2PA', mDCV:'Affichage HDR', cLLI:'Luminosité HDR',
  };

  async function png(r) {
    r.format('PNG','image/png','png');
    const input = r.input;
    let pos = 8, images = 0, end = false;
    while (pos < input.size) {
      const header = await input.read(pos,8);
      const length = view(header).getUint32(0);
      const name = ascii(header,4);
      const start = pos;
      pos += 12 + length;
      check(/^[A-Za-z]{4}$/.test(name) && pos <= input.size);
      check((start === 8) === (name === 'IHDR'));
      if (name === 'IDAT') { images += length; continue; }
      if (name === 'IEND') { check(!length); end = true; break; }
      if (name === 'fdAT' || name === 'fcTL') continue;
      if (length > limit) {
        check(name[0] === name[0].toLowerCase() && !['tRNS','acTL'].includes(name));
        r.remove(start,pos,'PNG','Bloc volumineux',size(length),name);
        continue;
      }
      const data = await input.read(start+8,length);
      const dv = view(data);
      if (name === 'IHDR') {
        check(length === 13 && dv.getUint32(0) && dv.getUint32(4));
        r.fact('Dimensions',dv.getUint32(0) + ' × ' + dv.getUint32(4) + ' px');
        r.fact('Profondeur', data[8] + ' bits par canal');
        r.fact('Couleurs',({0:'Gris',2:'RVB',3:'Palette',4:'Gris et alpha',6:'RVB et alpha'})[data[9]] || 'Type ' + data[9]);
      } else if (name === 'PLTE') r.fact('Palette',length/3 + ' couleurs');
      else if (name === 'tRNS') r.fact('Transparence','Oui');
      else if (name === 'acTL') r.fact('Animation',dv.getUint32(0) + ' images');
      else if (name === 'eXIf') {
        const edit = Meta.exif(r,data);
        r.patch(start,pos,s => {
          const out = edit(s);
          return out && pngPart('eXIf',out);
        });
      } else if (['tEXt','zTXt','iTXt'].includes(name)) {
        r.patch(start,pos,await pngText(r,data,name));
      } else if (/[A-Z]/.test(name[0])) {
        r.fact('Bloc critique ' + name,size(length));
        r.warnings.add('Le PNG contient un bloc critique inconnu qui doit être conservé.');
      } else {
        let value = size(length);
        if (name === 'pHYs' && length === 9) value = dv.getUint32(0) + ' × ' + dv.getUint32(4) + (data[8] ? ' px/m' : '');
        if (name === 'tIME' && length === 7) value = dv.getUint16(0) + '-' +
          Array.from(data.subarray(2), n => String(n).padStart(2,'0')).join(':').replace(':','-').replace(':',' ') + ' UTC';
        if (name === 'iCCP') value = ascii(data,0,Math.max(0,data.indexOf(0))) + ' · ' + size(length);
        if (name === 'gAMA' && length === 4) value = String(dv.getUint32(0)/100000);
        if (name === 'sRGB' && length === 1) value = 'sRGB · ' + data[0];
        const visual = ['iCCP','sRGB','cHRM','gAMA','cICP','mDCV','cLLI','bKGD','sBIT'].includes(name);
        r.remove(start,pos,'PNG',ancillary[name] || 'Bloc annexe ' + name,value,name,visual ? color : '');
      }
    }
    check(end && images, 'Image PNG tronquée ou sans pixels.');
    if (pos < input.size) r.remove(pos,input.size,'PNG','Données après la fin de l’image',size(input.size-pos),'IEND+');
  }
  Object.assign(Meta,{jpeg,png});
})();
