(() => {
  'use strict';
  const {ascii, bytes, decoded, hex, view, size, concat, uint, check, block} = Meta;
  const labels = {
    Artist: 'Artiste', Author: 'Auteur', Make: 'Fabricant', Model: 'Modèle', Software: 'Logiciel',
    Copyright: 'Droits d’auteur', ImageDescription: 'Description', DateTime: 'Date de modification',
    DateTimeOriginal: 'Date de prise de vue', DateTimeDigitized: 'Date de numérisation',
    OffsetTimeOriginal: 'Fuseau horaire', ExposureTime: 'Temps de pose', ExposureProgram: 'Programme d’exposition',
    FNumber: 'Ouverture', ISOSpeedRatings: 'Sensibilité ISO', FocalLength: 'Distance focale',
    LensModel: 'Objectif', LensMake: 'Fabricant de l’objectif', LensSerialNumber: 'N° de série de l’objectif',
    CameraOwnerName: 'Propriétaire', BodySerialNumber: 'N° de série du boîtier', UserComment: 'Commentaire',
    ImageUniqueID: 'Identifiant de l’image', MakerNote: 'Données du fabricant', ExifVersion: 'Version EXIF',
    XResolution: 'Résolution horizontale', YResolution: 'Résolution verticale', ResolutionUnit: 'Unité de résolution',
    GPSLatitude: 'Latitude', GPSLatitudeRef: 'Hémisphère', GPSLongitude: 'Longitude', GPSLongitudeRef: 'Est ou ouest',
    GPSAltitude: 'Altitude', GPSAltitudeRef: 'Référence d’altitude', GPSDateStamp: 'Date GPS',
    GPSTimeStamp: 'Heure GPS', GPSVersionID: 'Version GPS', GPSImgDirection: 'Direction de prise de vue',
    Title: 'Titre', Description: 'Description', Comment: 'Commentaire', 'Creation Time': 'Date de création',
    Source: 'Source', Subject: 'Sujet', Keywords: 'Mots-clés', Creator: 'Créateur', CreatorTool: 'Logiciel',
    CreateDate: 'Date de création', ModifyDate: 'Date de modification', Rights: 'Droits', Rating: 'Note',
    City: 'Ville', Country: 'Pays', Location: 'Lieu', Headline: 'Titre', Label: 'Libellé', Album: 'Album',
    Encoder: 'Encodeur', Genre: 'Genre', Track: 'Piste', Date: 'Date', Language: 'Langue', Publisher: 'Éditeur',
    Composer: 'Compositeur', Performer: 'Interprète', Year: 'Année', Director: 'Réalisateur',
    Duration: 'Durée déclarée', Creation_time: 'Date de création', Encoded_by: 'Encodeur',
    Album_artist: 'Artiste de l’album', Lyrics: 'Paroles', Tracknumber: 'N° de piste',
  };
  const names = new Map(Object.entries(labels).map(([k, v]) => [k.toLowerCase(), v]));
  const label = key => names.get(key.toLowerCase()) || key;
  const color = 'La suppression du profil peut modifier les couleurs affichées.';
  const rotation = 'La suppression de l’orientation peut faire pivoter l’aperçu.';

  function xml(report, data, group = 'XMP') {
    return block(report, () => {
      check(typeof DOMParser !== 'undefined' && data.length <= 2 * 1024 ** 2);
      const text = new TextDecoder('utf-8', {fatal: false}).decode(data).replace(/\0+$/, '');
      check(!/<!DOCTYPE|<!ENTITY|\ufffd/i.test(text));
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      check(!doc.getElementsByTagName('parsererror').length);
      // Conserver les espaces de noms et la structure RDF. Une entrée par
      // valeur, y compris les éléments de liste et les attributs de Description.
      function values(root, visit, depth = 0, parentKey = '') {
        check(depth < 64);
        let found = false, kept = false;
        function field(key, value, remove) {
          found = true;
          if (visit(key, value)) remove();
          else kept = true;
        }
        const key = root.prefix === 'rdf' || !root.localName ? parentKey : root.nodeName;
        for (const attr of Array.from(root.attributes || [])) {
          if (attr.name === 'xmlns' || attr.prefix === 'xmlns' || attr.name === 'xml:lang' ||
              attr.name === 'rdf:parseType' || (attr.name === 'rdf:about' && !attr.value)) continue;
          field(attr.name === 'rdf:resource' && key ? key : attr.name, attr.value, () => root.removeAttribute(attr.name));
        }
        for (const node of Array.from(root.childNodes)) {
          if (node.nodeType === 1) {
            const child = values(node, visit, depth + 1, key);
            found ||= child.found;
            kept ||= child.kept;
            if (child.found && !child.kept && root.nodeType !== 9) root.removeChild(node);
          } else if (node.nodeType === 8 || ([3,4].includes(node.nodeType) && node.nodeValue.trim())) {
            field(node.nodeType === 8 ? 'Comment' : key || root.nodeName, node.nodeValue.trim(), () => root.removeChild(node));
          }
        }
        return {found, kept};
      }
      const ids = [];
      values(doc, (key, value) => {
        const local = key.split(':').pop();
        ids.push(report.add(group, label(local), value, key, local === 'Orientation' ? rotation : ''));
      });
      return selected => {
        const copy = doc.cloneNode(true);
        let index = 0;
        values(copy, () => selected.has(ids[index++]));
        return bytes(new XMLSerializer().serializeToString(copy));
      };
    }, group, 'Document XML', data);
  }

  // Numéros TIFF/Exif et noms usuels. Les balises privées inconnues sont
  // également listées, avec leur identifiant hexadécimal.
  const exifNames = {
    0x00fe:'NewSubfileType',0x0100:'ImageWidth',0x0101:'ImageLength',0x0102:'BitsPerSample',
    0x0103:'Compression',0x0106:'PhotometricInterpretation',0x010d:'DocumentName',0x010e:'ImageDescription',
    0x010f:'Make',0x0110:'Model',0x0112:'Orientation',0x0115:'SamplesPerPixel',0x0116:'RowsPerStrip',
    0x011a:'XResolution',0x011b:'YResolution',0x011c:'PlanarConfiguration',0x0128:'ResolutionUnit',
    0x012d:'TransferFunction',0x0131:'Software',0x0132:'DateTime',0x013b:'Artist',0x013c:'HostComputer',
    0x013e:'WhitePoint',0x013f:'PrimaryChromaticities',0x0211:'YCbCrCoefficients',0x0212:'YCbCrSubSampling',
    0x0213:'YCbCrPositioning',0x0214:'ReferenceBlackWhite',0x02bc:'XMLPacket',0x4746:'Rating',
    0x4749:'RatingPercent',0x8298:'Copyright',0x829a:'ExposureTime',0x829d:'FNumber',0x83bb:'IPTC',
    0x8773:'ICCProfile',0x8822:'ExposureProgram',0x8824:'SpectralSensitivity',0x8827:'ISOSpeedRatings',
    0x8830:'SensitivityType',0x8831:'StandardOutputSensitivity',0x8832:'RecommendedExposureIndex',
    0x8833:'ISOSpeed',0x9000:'ExifVersion',0x9003:'DateTimeOriginal',0x9004:'DateTimeDigitized',
    0x9010:'OffsetTime',0x9011:'OffsetTimeOriginal',0x9012:'OffsetTimeDigitized',0x9101:'ComponentsConfiguration',
    0x9102:'CompressedBitsPerPixel',0x9201:'ShutterSpeedValue',0x9202:'ApertureValue',0x9203:'BrightnessValue',
    0x9204:'ExposureBiasValue',0x9205:'MaxApertureValue',0x9206:'SubjectDistance',0x9207:'MeteringMode',
    0x9208:'LightSource',0x9209:'Flash',0x920a:'FocalLength',0x9214:'SubjectArea',0x927c:'MakerNote',
    0x9286:'UserComment',0x9290:'SubsecTime',0x9291:'SubsecTimeOriginal',0x9292:'SubsecTimeDigitized',
    0x9c9b:'XPTitle',0x9c9c:'XPComment',0x9c9d:'XPAuthor',0x9c9e:'XPKeywords',0x9c9f:'XPSubject',
    0xa000:'FlashpixVersion',0xa001:'ColorSpace',0xa002:'ExifImageWidth',0xa003:'ExifImageHeight',
    0xa004:'RelatedSoundFile',0xa20b:'FlashEnergy',0xa20e:'FocalPlaneXResolution',0xa20f:'FocalPlaneYResolution',
    0xa210:'FocalPlaneResolutionUnit',0xa214:'SubjectLocation',0xa217:'SensingMethod',0xa300:'FileSource',
    0xa301:'SceneType',0xa401:'CustomRendered',0xa402:'ExposureMode',0xa403:'WhiteBalance',
    0xa404:'DigitalZoomRatio',0xa405:'FocalLengthIn35mmFilm',0xa406:'SceneCaptureType',0xa407:'GainControl',
    0xa408:'Contrast',0xa409:'Saturation',0xa40a:'Sharpness',0xa40c:'SubjectDistanceRange',0xa420:'ImageUniqueID',
    0xa430:'CameraOwnerName',0xa431:'BodySerialNumber',0xa432:'LensSpecification',0xa433:'LensMake',
    0xa434:'LensModel',0xa435:'LensSerialNumber',0xa460:'CompositeImage',0xa500:'Gamma'
  };
  const gpsNames = ('VersionID LatitudeRef Latitude LongitudeRef Longitude AltitudeRef Altitude TimeStamp Satellites Status MeasureMode DOP SpeedRef Speed TrackRef Track ImgDirectionRef ImgDirection MapDatum DestLatitudeRef DestLatitude DestLongitudeRef DestLongitude DestBearingRef DestBearing DestDistanceRef DestDistance ProcessingMethod AreaInformation DateStamp Differential HPositioningError').split(' ');
  const types = [0,1,1,2,4,8,1,1,2,4,8,4,8,4];

  function exif(report, data) {
    return block(report, () => {
      const buf = view(data);
      const le = ascii(data, 0, 2) === 'II';
      const u16 = at => buf.getUint16(at, le);
      const u32 = at => buf.getUint32(at, le);
      check((le || ascii(data, 0, 2) === 'MM') && u16(2) === 42);
      const ranges = [[0, 8]];
      const tables = new Set();
      function readValue(entry) {
        const {at, length, tag, type, count, group} = entry;
        const part = data.subarray(at, at + length);
        if (!length) return '';
        if (type === 2) return decoded(part);
        if (tag >= 0x9c9b && tag <= 0x9c9f) return decoded(part, 'utf-16le');
        if (tag === 0x9286 || group === 'GPS' && [27,28].includes(tag)) {
          const prefix = ascii(part, 0, 7);
          if (prefix.startsWith('ASCII')) return decoded(part.subarray(8));
          if (prefix === 'UNICODE') return decoded(part.subarray(8), le ? 'utf-16le' : 'utf-16be');
        }
        if (type === 7 || count > 32) {
          if (length <= 4096 && part.every(b => b === 0 || b >= 32 && b <= 126)) return decoded(part);
          return length <= 24 ? '0x' + hex(part) : 'Données binaires (' + size(length) + ')';
        }
        const values = [];
        for (let i = 0; i < count; i++) {
          const p = at + i * types[type];
          const int = n => type === 10 ? buf.getInt32(n, le) : u32(n);
          switch (type) {
            case 1: values.push(data[p]); break;
            case 3: values.push(u16(p)); break;
            case 4: case 13: values.push(u32(p)); break;
            case 5: case 10: values.push(int(p+4) === 1 ? int(p) : int(p) + '/' + int(p+4)); break;
            case 6: values.push(buf.getInt8(p)); break;
            case 8: values.push(buf.getInt16(p, le)); break;
            case 9: values.push(buf.getInt32(p, le)); break;
            case 11: values.push(buf.getFloat32(p, le)); break;
            case 12: values.push(buf.getFloat64(p, le)); break;
          }
        }
        if (group === 'GPS' && [2,4,20,22].includes(tag) && values.length === 3) {
          return values[0] + '° ' + values[1] + '′ ' + values[2] + '″';
        }
        return values.join(', ');
      }
      function directory(start, group, depth) {
        check(depth < 12 && start >= 8 && !tables.has(start));
        tables.add(start);
        const n = u16(start);
        const tail = start + 2 + n * 12;
        check(tail + 4 <= data.length);
        ranges.push([start, tail + 4]);
        const entries = [];
        for (let p = start + 2; p < tail; p += 12) {
          const tag = u16(p), type = u16(p+2), count = u32(p+4);
          check(types[type]);
          const length = count * types[type];
          const at = length > 4 ? u32(p+8) : p + 8;
          check(at + length <= data.length);
          const entry = {p, at, length, type, tag, count, group};
          if (length > 4) ranges.push([at, at + length, entry]);
          entries.push(entry);
          const child = {0x8769:'EXIF',0x8825:'GPS',0xa005:'Interop',0x014a:'Sous-image'}[tag];
          if (child) {
            check(count === 1 && length === 4);
            entry.child = directory(u32(at), child, depth + 1);
          } else if (![0x0201,0x0202,0x0111,0x0117].includes(tag)) {
            const key = (group === 'GPS' ? gpsNames[tag] && 'GPS' + gpsNames[tag] : exifNames[tag]) || '0x' + tag.toString(16).padStart(4,'0');
            const effect = tag === 0x112 && u16(at) !== 1 ? rotation : tag === 0x8773 ? color : '';
            entry.id = report.add(group, label(key), readValue(entry), key, effect);
          }
        }
        for (const [pointer, len] of [[0x0201,0x0202], [0x0111,0x0117]]) {
          const off = entries.find(e => e.tag === pointer), total = entries.find(e => e.tag === len);
          if (!off && !total) continue;
          check(off && total && off.count === 1 && total.count === 1 && off.length === 4);
          const ptr = u32(off.at), length = total.length === 2 ? u16(total.at) : u32(total.at);
          check(ptr + length <= data.length);
          if (length) ranges.push([ptr, ptr + length]);
          off.extra = [ptr, ptr + length];
          off.id = total.id = report.add(group, 'Miniature intégrée', size(length), 'Thumbnail');
        }
        const next = u32(tail);
        return {start, tail, entries, next: next && directory(next, 'Miniature', depth + 1)};
      }
      const root = directory(u32(4), 'EXIF', 0);
      // Des valeurs identiques (souvent XResolution et YResolution) peuvent
      // partager les mêmes octets. Refuser les chevauchements partiels.
      ranges.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < ranges.length; i++) {
        const [start,end,owner] = ranges[i], previous = ranges[i-1];
        if (start >= previous[1]) continue;
        check(owner && previous[2] && start === previous[0] && end === previous[1]);
      }
      return selected => {
        // Les offsets TIFF (dont ceux de MakerNote) restent fixes. Compacter
        // chaque répertoire ET effacer le contenu référencé devenu orphelin.
        const out = data.slice();
        const target = view(out);
        const retained = new Set(ranges.filter(([, , e]) => e && !selected.has(e.id)).map(([start]) => start));
        function rewrite(dir) {
          const next = dir.next && rewrite(dir.next);
          let p = dir.start + 2;
          for (const e of dir.entries) {
            const child = e.child && rewrite(e.child);
            if (e.child ? !child : selected.has(e.id)) {
              if (e.length > 4 && !retained.has(e.at)) out.fill(0, e.at, e.at + e.length);
              if (e.extra) out.fill(0, ...e.extra);
            } else {
              out.set(data.subarray(e.p, e.p + 12), p);
              if (child) target.setUint32(p + 8, child, le);
              p += 12;
            }
          }
          target.setUint16(dir.start, (p - dir.start - 2) / 12, le);
          out.fill(0, p, dir.tail + 4);
          target.setUint32(p, next, le);
          return p > dir.start + 2 || dir === root ? dir.start : next;
        }
        rewrite(root);
        return out;
      };
    }, 'EXIF', 'Profil EXIF non décomposable', data);
  }

  const iptcKeys = {
    0:'Version',5:'Nom de l’objet',10:'Priorité',15:'Catégorie',20:'Autres catégories',25:'Mots-clés',
    40:'Instructions',55:'Date de création',60:'Heure de création',62:'Date de numérisation',63:'Heure de numérisation',
    80:'Auteur',85:'Fonction',90:'Ville',92:'Lieu',95:'Région',100:'Code pays',101:'Pays',103:'Référence',
    105:'Titre',110:'Crédit',115:'Source',116:'Droits d’auteur',118:'Contact',120:'Légende',122:'Rédacteur'
  };
  function iptc(report, data) {
    const parts = [];
    for (let p = 0; p < data.length; ) {
      if (!data[p] && p === data.length - 1) break;
      check(data[p] === 28 && p + 5 <= data.length);
      const start = p, record = data[p+1], tag = data[p+2];
      let length = view(data).getUint16(p+3);
      p += 5;
      if (length & 0x8000) {
        const n = length & 32767;
        check(n && n <= 4);
        length = 0;
        for (let i = 0; i < n; i++) length = length * 256 + data[p++];
      }
      check(p + length <= data.length);
      const code = record + ':' + tag;
      const name = record === 2 ? iptcKeys[tag] : record === 1 && tag === 90 ? 'Encodage' : '';
      const value = tag === 0 && length === 2 ? String(view(data).getUint16(p)) : decoded(data.subarray(p,p+length));
      const id = report.add('IPTC', name || 'Champ ' + code, value, code);
      p += length;
      parts.push({id, data:data.subarray(start, p)});
    }
    return selected => concat(...parts.filter(part => !selected.has(part.id)).map(part => part.data));
  }

  function photoshop(report, data) {
    return block(report, () => {
      const parts = [() => data.subarray(0, 14)];
      for (let p = 14; p < data.length; ) {
        const start = p;
        check(ascii(data,p,p+4) === '8BIM');
        const type = view(data).getUint16(p+4);
        p += 7 + data[p+6];
        p += p % 2;
        const length = view(data).getUint32(p);
        p += 4;
        const body = data.subarray(p,p+length);
        check(body.length === length);
        const end = p + length + (length % 2);
        let write;
        if (type === 0x0404) write = block(report, () => iptc(report, body), 'IPTC', 'Profil IPTC', body);
        else if (type === 0x0424) write = xml(report, body);
        else {
          const name = {0x040c:'Miniature',0x0409:'Miniature',0x040f:'Profil ICC',0x0425:'Empreinte IPTC'}[type];
          const id = report.add('Photoshop', name || 'Ressource Photoshop', size(length), '8BIM ' + type.toString(16));
          write = s => s.has(id) ? null : undefined;
        }
        const header = data.subarray(start, p-4);
        parts.push(selected => {
          const output = write(selected);
          if (output === undefined) return data.subarray(start, end);
          if (!output) return Meta.empty;
          return concat(header, uint(output.length), output, new Uint8Array(output.length % 2));
        });
        p = end;
      }
      return selected => concat(...parts.map(write => write(selected)));
    }, 'Photoshop', 'Ressources Photoshop', data);
  }
  Object.assign(Meta, {exif, photoshop, xml, label, color});
})();
