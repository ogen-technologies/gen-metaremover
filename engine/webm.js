(() => {
  'use strict';
  const {ascii, decoded, hex, view, size, uint, check, crc32, splice} = Meta;
  const SEGMENT = 0x18538067, SEEK = 0x114d9b74, INFO = 0x1549a966, TRACKS = 0x1654ae6b;
  const CLUSTER = 0x1f43b675, TAGS = 0x1254c367, CHAPTERS = 0x1043a770, ATTACHMENTS = 0x1941a469;
  const top = new Set([SEEK,INFO,TRACKS,CLUSTER,TAGS,CHAPTERS,ATTACHMENTS,0x1c53bb6b]);
  const find = (nodes, id) => nodes.find(node => node.id === id);
  const number = data => data.reduce((n,b) => n*256 + b, 0);

  // EBML encode sur 1 à 8 octets la longueur d’un élément. La longueur
  // entièrement à 1 est réservée aux éléments dont la fin est inconnue.
  function vint(data, pos, isId) {
    let mask = 128, n = 1;
    while (mask && !(mask & data[pos])) { mask >>= 1; n++; }
    check(n <= (isId ? 4 : 8) && pos+n <= data.length);
    let value = data[pos] & (mask-1), unknown = value === mask-1;
    if (isId) value |= mask;
    for (let i=1; i<n; i++) {
      value = value * 256 + data[pos+i];
      unknown &&= data[pos+i] === 255;
    }
    return {n,value,unknown};
  }
  async function element(input, pos, end) {
    const data = await input.read(pos,Math.min(12,end-pos));
    const key = vint(data,0,true), length = vint(data,key.n,false);
    const at = pos + key.n + length.n;
    const tail = length.unknown ? end : at + length.value;
    check(tail <= end && (!length.unknown || key.value === SEGMENT || key.value === CLUSTER));
    return {id:key.value,start:pos,at,end:tail,length:tail-at,unknown:length.unknown};
  }

  // Remplacer toute la zone, y compris les octets privés, par un élément
  // Void de taille identique. Les positions des clusters et des index restent valides.
  const zeros = new Uint8Array(64 * 1024);
  function padding(n) {
    const parts = [];
    while (n >= zeros.length) { parts.push(zeros); n -= zeros.length; }
    parts.push(zeros.subarray(0,n));
    return new Blob(parts);
  }
  function blank(node) {
    const len = node.end-node.start;
    let n=1;
    while (len-1-n >= 2 ** (7*n) - 1) n++;
    const count = len-1-n;
    const header = uint(count,n);
    header[0] |= 1 << (8-n);
    return {start:node.start,end:node.end,data:new Blob([Uint8Array.of(0xec),header,padding(count)])};
  }
  async function checksum(file,parent,crc) {
    let sum = 0;
    for (const [a,b] of [[parent.at,crc.start],[crc.end,parent.end]]) {
      for (let p=a; p<b; p+=1024*1024) {
        sum = crc32(new Uint8Array(await file.slice(p,Math.min(b,p+1024*1024)).arrayBuffer()),sum);
      }
    }
    return sum;
  }

  async function webm(r) {
    r.format('WebM','video/webm','webm');
    const input = r.input, checksums = [], links = [], groups = [];
    const read = node => input.read(node.at,Math.min(16384,node.length));
    const str = async node => node ? decoded(await read(node)) : '';
    async function children(parent, depth = 0) {
      check(depth < 24);
      const nodes = [];
      let pos = parent.at;
      while (pos < parent.end) {
        const node = await element(input,pos,parent.end);
        if (node.id === CLUSTER && node.unknown) {
          let p = node.at;
          while (p < node.end) {
            const item = await element(input,p,node.end);
            if (top.has(item.id)) break;
            p = item.end;
          }
          node.end = p;
        }
        check(nodes.length < 100000);
        if (node.id === 0xbf) {
          check(node.length === 4);
          checksums.push({parent, node, value:view(await read(node)).getUint32(0,true)});
        } else if (node.id !== 0xec) {
          nodes.push(node);
        }
        pos = node.end;
      }
      return nodes;
    }
    const root = await children({at:0,end:input.size});
    check(root[0]?.id === 0x1a45dfa3);
    const header = await children(root[0]);
    check(await str(find(header,0x4282)) === 'webm','Seul le conteneur WebM est accepté pour les fichiers EBML.');
    const segments = root.filter(e => e.id === SEGMENT);
    check(segments.length);
    let hasVideo = false, hasAudio = false;

    function field(node, group, label, value, code, required = false, effect = '') {
      if (required && !value) {
        r.fact(label, 'Valeur neutralisée');
        return;
      }
      const id = r.add(group,label,value,code,effect);
      if (required) {
        r.patch(node.at,node.end,s => s.has(id) ? padding(node.length) : undefined);
      } else {
        r.patch(node.start,node.end,s => s.has(id) ? blank(node).data : undefined);
      }
      return id;
    }
    const properties = {
      0x7ba9:['Titre','Title'],0x4461:['Date de création','DateUTC'],0x73a4:['Identifiant du segment','SegmentUUID'],
      0x7384:['Nom de fichier','SegmentFilename'],0x3c83ab:['Fichier précédent','PrevFilename'],
      0x3e83bb:['Fichier suivant','NextFilename'],0x4d80:['Logiciel de multiplexage','MuxingApp'],
      0x5741:['Logiciel de création','WritingApp'],0x4444:['Famille du segment','SegmentFamily']
    };
    async function info(node) {
      const nodes = await children(node);
      for (const part of nodes) {
        if (part.id === 0x4489 && [4,8].includes(part.length)) {
          const dv = view(await read(part));
          const duration = part.length === 4 ? dv.getFloat32(0) : dv.getFloat64(0);
          const time = find(nodes,0x2ad7b1);
          const scale = time ? number(await read(time)) : 1000000;
          r.fact('Durée',(duration * scale / 1e9).toLocaleString('fr-FR',{maximumFractionDigits:3}) + ' s');
        }
        const keys = properties[part.id];
        if (!keys) continue;
        const data = await read(part);
        let value = decoded(data);
        if (part.id === 0x4461 && data.length === 8) {
          value = new Date(Date.UTC(2001,0,1)+Number(view(data).getBigInt64(0)/1000000n)).toISOString();
        }
        if ([0x73a4,0x4444].includes(part.id)) value = hex(data);
        field(part,'WebM',keys[0],value,keys[1],[0x4d80,0x5741].includes(part.id));
      }
    }
    const tracks = new Map();
    async function track(node) {
      const items = await children(node);
      const id = find(items,0xd7), uid = find(items,0x73c5), type = find(items,0x83);
      check(id && type);
      const num = number(await read(id));
      const kind = number(await read(type));
      const group = 'Piste ' + num;
      if (uid) {
        const string = hex(await read(uid));
        tracks.set(string,group);
        r.fact('Identifiant · ' + group,string);
      }
      if (kind === 1) hasVideo = true;
      if (kind === 2) hasAudio = true;
      r.fact(group,await str(find(items,0x86)));
      for (const part of items) {
        if (part.id === 0x536e || part.id === 0x258688) {
          field(part,group,part.id === 0x536e ? 'Nom de piste' : 'Nom du codec',await str(part),'TrackName');
        } else if (part.id === 0x22b59c || part.id === 0x22b59d) {
          const language = await str(part);
          const effect = 'La langue peut guider la sélection automatique d’une piste.';
          if (part.id === 0x22b59d) {
            field(part,group,'Langue',language,'LanguageIETF',false,effect);
          } else if (language === 'und') {
            r.fact('Langue · ' + group,'Indéterminée');
          } else {
            // Omettre Language ferait appliquer la valeur implicite « eng ».
            const id = r.add(group,'Langue',language,'Language',effect);
            r.patch(part.start,part.end,s => {
              if (!s.has(id)) return;
              const n = part.end-part.start;
              check(n >= 7 && n <= 130, 'Taille de langue WebM atypique.');
              return new Blob([Uint8Array.of(0x22,0xb5,0x9c,128+n-4), 'und', padding(n-7)]);
            });
          }
        } else if (part.id === 0xe0 || part.id === 0xe1) {
          const props = await children(part);
          const w = find(props,0xb0), h = find(props,0xba), rate = find(props,0xb5), chans = find(props,0x9f);
          if (w && h) r.fact('Dimensions',number(await read(w)) + ' × ' + number(await read(h)) + ' px');
          if (rate && [4,8].includes(rate.length)) {
            const dv = view(await read(rate));
            r.fact('Fréquence',(rate.length === 4 ? dv.getFloat32(0) : dv.getFloat64(0)) + ' Hz');
          }
          if (chans) r.fact('Canaux',number(await read(chans)));
        }
      }
    }

    // Les conteneurs qui exigent un enfant sont retirés si le dernier enfant
    // disparaît. Retirer également leurs références SeekHead, sans déplacer les flux.
    function container(node, first) {
      const last = r.fields.length;
      if (last > first) groups.push({node,first,last});
    }
    async function tags(parent) {
      const first = r.fields.length;
      for (const tag of await children(parent)) {
        if (tag.id !== 0x7373) continue;
        const start = r.fields.length, nodes = await children(tag);
        const targets = find(nodes,0x63c0);
        let group = 'Balises WebM';
        if (targets) {
          const ref = find(await children(targets),0x63c5);
          if (ref) group = tracks.get(hex(await read(ref))) || 'Balises de piste';
        }
        for (const part of nodes) {
          if (part.id !== 0x67c8) continue;
          const items = await children(part);
          const key = await str(find(items,0x45a3)) || 'Tag';
          const binary = find(items,0x4485);
          const nested = items.filter(p => p.id === 0x67c8);
          const value = binary ? size(binary.length) : await str(find(items,0x4487));
          const lang = await str(find(items,0x447b) || find(items,0x447a));
          field(part,group,Meta.label(key),value + (nested.length ? ' (+ sous-balises)' : ''),key + (lang ? ' · ' + lang : ''));
        }
        if (r.fields.length === start) field(tag,group,'Balise non décomposée',size(tag.length),'Tag');
        container(tag,start);
      }
      container(parent,first);
    }
    async function extras(parent, depth = 0) {
      const first = r.fields.length;
      for (const part of await children(parent,depth)) {
        if (part.id === 0x45b9) await extras(part,depth+1);
        if (part.id === 0xb6) {
          const nodes = await children(part);
          const display = find(nodes,0x80);
          const name = display && await str(find(await children(display),0x85));
          field(part,'WebM','Chapitre',name || size(part.length),'ChapterAtom',false,
            'Les repères de ce chapitre seront supprimés.');
        }
        if (part.id === 0x61a7) {
          const nodes = await children(part);
          const name = await str(find(nodes,0x466e));
          field(part,'WebM','Pièce jointe',name + ' · ' + size(part.length),'AttachedFile',false,
            'Les pièces jointes peuvent contenir des polices de sous-titres ou une pochette.');
        }
      }
      container(parent,first);
    }
    for (const segment of segments) {
      const nodes = await children(segment);
      check(find(nodes,CLUSTER) && find(nodes,TRACKS),'Le fichier WebM ne contient pas de flux complet.');
      for (const part of nodes) {
        if (part.id === INFO) await info(part);
        if (part.id === TRACKS) {
          for (const entry of await children(part)) if (entry.id === 0xae) await track(entry);
        }
        if (part.id === SEEK) {
          for (const entry of await children(part)) {
            if (entry.id !== 0x4dbb) continue;
            const pos = find(await children(entry),0x53ac);
            if (pos) links.push({entry, target:segment.at + number(await read(pos))});
          }
        }
      }
      for (const part of nodes) {
        if (part.id === TAGS) await tags(part);
        if (part.id === CHAPTERS || part.id === ATTACHMENTS) await extras(part);
      }
    }
    check(hasAudio || hasVideo,'Aucune piste audio ou vidéo reconnue dans ce WebM.');
    if (!hasVideo) r.mime = 'audio/webm';
    r.finalize = async (changes, selected) => {
      const remove = node => {
        for (let i=changes.length-1;i>=0;i--) {
          if (changes[i].start >= node.start && changes[i].end <= node.end) changes.splice(i,1);
        }
        changes.push(blank(node));
      };
      for (const {node,first,last} of groups) {
        let all = true;
        for (let id=first; id<last; id++) if (!selected.has(id)) { all = false; break; }
        if (all) {
          remove(node);
          for (const link of links) if (link.target === node.start) remove(link.entry);
        }
      }
      // Les sommes imbriquées doivent être mises à jour de l’intérieur vers l’extérieur.
      for (const {parent,node,value} of [...checksums].reverse()) {
        if (!changes.some(c => c.start >= parent.at && c.end <= parent.end)) continue;
        check(await checksum(input.file,parent,node) === value,'Somme de contrôle WebM incorrecte.');
        const crc = await checksum(splice(input.file,changes),parent,node);
        changes.push({start:node.at,end:node.end,data:uint(crc,4,true)});
      }
    };
  }
  Meta.webm = webm;
})();
