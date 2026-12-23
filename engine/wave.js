(() => {
  'use strict';
  const {ascii, bytes, decoded, hex, view, size, concat, uint, check, block, limit, empty} = Meta;
  const labels = {
    IARL:'Archive',IART:'Artiste',ICMS:'Commande',ICMT:'Commentaire',ICOP:'Droits d’auteur',
    ICRD:'Date de création',ICRP:'Recadrage',IDIM:'Dimensions',IDPI:'Résolution',IENG:'Ingénieur du son',
    IGNR:'Genre',IKEY:'Mots-clés',ILGT:'Luminosité',IMED:'Support',INAM:'Titre',IPLT:'Palette',IPRD:'Album',
    ISBJ:'Sujet',ISFT:'Logiciel',ISHP:'Netteté',ISRC:'Source',ISRF:'Origine',ITCH:'Technicien',
    ITRK:'N° de piste',IPRT:'Piste',ILNG:'Langue',ICNT:'Pays',IPUB:'Éditeur',IWRI:'Auteur',
    labl:'Libellé',note:'Note',ltxt:'Texte de région',file:'Fichier joint'
  };
  function info(r,data,kind) {
    return block(r, () => {
      const parts = [];
      let at = 4;
      while (at < data.length) {
        const name = ascii(data,at,at+4);
        const length = view(data).getUint32(at+4,true);
        const offset = at+8, end = offset+length;
        check(end <= data.length);
        const skip = kind === 'INFO' ? 0 : name === 'ltxt' ? 20 : 4;
        const value = name === 'file' ? size(length) : decoded(data.subarray(offset+skip,end));
        const id = r.add('RIFF ' + kind,labels[name] || name,value,name);
        parts.push({id, data:data.subarray(at,end+length%2)});
        at = end+length%2;
      }
      return s => concat(data.subarray(0,4), ...parts.filter(p => !s.has(p.id)).map(p => p.data));
    }, 'RIFF', 'Liste ' + kind, data, 'LIST');
  }
  function broadcast(r,data) {
    return block(r, () => {
      check(data.length >= 348);
      const dv = view(data);
      const version = dv.getUint16(346,true);
      const fields = [];
      const add = (name,a,b,value) => {
        if (b > data.length || !data.subarray(a,b).some(Boolean)) return;
        const id = r.add('BWF',name,value ?? decoded(data.subarray(a,b)),'bext');
        fields.push({id,a,b});
      };
      add('Description',0,256);
      add('Producteur',256,288);
      add('Référence du producteur',288,320);
      add('Date de création',320,330);
      add('Heure de création',330,338);
      add('Position temporelle',338,346,dv.getBigUint64(338,true) + ' échantillons');
      if (version >= 1) add('Identifiant UMID',348,412,hex(data.subarray(348,412)));
      if (version >= 2 && data.length >= 422) {
        const names = ['Intensité sonore','Plage dynamique','Crête réelle','Maximum momentané','Maximum à court terme'];
        names.forEach((name,i) => add(name,412+i*2,414+i*2,String(dv.getInt16(412+i*2,true)/100)));
      }
      const reserved = version >= 2 ? 422 : version ? 412 : 348;
      add('Données réservées',reserved,602,size(602-reserved));
      add('Historique d’encodage',602,data.length);
      return s => {
        const out = data.slice();
        for (const {id,a,b} of fields) if (s.has(id)) out.fill(0,a,b);
        return out;
      };
    },'BWF','Extension Broadcast Wave',data,'bext');
  }
  const names = {
    'cue ':'Points de repère',smpl:'Boucles et échantillonnage',inst:'Instrument',plst:'Liste de lecture',
    PEAK:'Crêtes',acid:'Tempo et tonalité','cart':'Diffusion radio',DISP:'Affichage',JUNK:'Données de remplissage',
    'PAD ':'Remplissage',MD5:'Empreinte audio','MD5 ':'Empreinte audio',levl:'Niveaux',FLLR:'Remplissage'
  };
  function riffPart(name,body) {
    return concat(bytes(name),uint(body.length,4,true),body,new Uint8Array(body.length % 2));
  }
  async function wave(r, signature) {
    r.format('WAV','audio/wav','wav');
    const input = r.input;
    const large = signature !== 'RIFF';
    let end = view(await input.read(4,4)).getUint32(0,true)+8;
    let dataSize;
    if (large) {
      const ds = await input.read(12,36);
      check(ascii(ds,0,4) === 'ds64' && view(ds).getUint32(4,true) >= 28);
      end = Number(view(ds).getBigUint64(8,true))+8;
      dataSize = Number(view(ds).getBigUint64(16,true));
    }
    check(end <= input.size && end >= 12,'Taille du fichier WAV incorrecte.');
    let pos = 12, fmt = false, audio = false;
    while (pos < end) {
      const start = pos;
      const header = await input.read(pos,8);
      const name = ascii(header,0,4);
      let length = view(header).getUint32(4,true);
      if (name === 'data' && large && length === 0xffffffff) length = dataSize;
      pos += 8 + length;
      check(pos <= end);
      if (pos < end && length % 2) pos++;
      const kind = name === 'LIST' && length >= 4 ? ascii(await input.read(start+8,4)) : '';
      if (name === 'fmt ') {
        check(length >= 16);
        const dv = view(await input.read(start+8,16));
        const format = dv.getUint16(0,true);
        fmt = true;
        r.fact('Codage',({1:'PCM',3:'Flottant',6:'A-law',7:'µ-law',85:'MP3',65534:'WAVE extensible'})[format] || 'WAVE ' + format);
        r.fact('Fréquence',dv.getUint32(4,true) + ' Hz');
        r.fact('Canaux',dv.getUint16(2,true));
        if (dv.getUint16(14,true)) r.fact('Précision',dv.getUint16(14,true) + ' bits');
      } else if (name === 'data' || kind === 'wavl') {
        audio = true;
        r.fact('Flux audio',size(length));
      } else if (['fact','ds64','slnt','chna'].includes(name)) {
        r.fact('Structure ' + name,size(length));
      } else {
        const structured = ['bext','iXML','axml','_PMX','XMP ','id3 ','ID3 '].includes(name) || ['INFO','adtl'].includes(kind);
        if (!structured || length > limit) {
          const effect = ['cue ','smpl','inst','plst','acid'].includes(name)
            ? 'La suppression peut modifier les repères ou les boucles dans un éditeur audio.'
            : !names[name] ? 'Bloc annexe non décomposé. Il peut être utilisé par un logiciel spécialisé.' : '';
          r.remove(start,pos,'RIFF',names[name] || 'Bloc ' + (kind || name),size(length),name,effect);
          continue;
        }
        const data = await input.read(start+8,length);
        let write;
        if (kind) write = info(r,data,kind);
        else if (name === 'bext') write = broadcast(r,data);
        else if (name.toLowerCase() === 'id3 ') write = Meta.id3(r,data);
        else write = Meta.xml(r,data,name === '_PMX' || name === 'XMP ' ? 'XMP' : name);
        r.patch(start,pos,s => {
          const out = write(s);
          return out && riffPart(name,out);
        });
      }
    }
    check(fmt && audio,'Ce WAV ne contient pas de piste audio identifiable.');
    if (end < input.size) r.remove(end,input.size,'RIFF','Données après le conteneur',size(input.size-end),'RIFF+');
    r.finalize = changes => {
      let n = end-8;
      for (const e of changes) if (e.start < end) n += (e.data || empty).length - (e.end-e.start);
      changes.push(large ? {start:20,end:28,data:uint(n,8,true)} : {start:4,end:8,data:uint(n,4,true)});
    };
  }
  Meta.wave = wave;
})();
