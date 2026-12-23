// Les catégories regroupent les champs supprimables. Les faits de lecture
// restent dans le rapport technique, hors de la sélection.
(() => {
  'use strict';
  const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const key = value => normalize(value).replace(/[^a-z0-9]/g,'');
  const types = [
    {id:'location', name:'Localisation', icon:'pin',
      keys:'latitude longitude altitude lieu ville pays codepays region city country state province geotag iso6709 adresse address postalcode',
      prefix:/^(gps|location|sublocation|countrycode|geolocation)/},
    {id:'people', name:'Auteurs et droits', icon:'person',
      keys:`auteur artiste artist albumartist artistedelalbum createur proprietaire producteur redacteur compositeur
        interprete editeur realisateur credit chefdorchestre technicien ingenieurduson xpauthor author creator owner
        contributor composer performer director producer publisher contact email telephone byline sitedelartiste fonction`,
      prefix:/^(cameraowner|parolier|copyright|rights|droits|licen[cs]e|creatorcontact)/},
    {id:'dates', name:'Dates et heures', icon:'calendar',
      keys:`annee year creationtime createdate modifydate metadatadate lastmodified dernieremodification digitizeddate
        fuseauhoraire timestamp releasedate recordingdate originaldate timezone tIME`,
      prefix:/^(date|heure|offsettime|subsectime|creationdate|modificationdate)/},
    {id:'identity', name:'Identifiants', icon:'fingerprint',
      keys:`uniqueid imageuniqueid documentid instanceid originaldocumentid uuid ufid isrc codeisrc empreinteaudio
        segmentfamily familledusegment reference referenceduproducteur signature md5 barcode hostcomputer`,
      prefix:/^(identifiant|serialnumber|ndeserie|bodyserial|lensserial|provenance|musicbrainz)/},
    {id:'devices', name:'Appareils et logiciels', icon:'camera',
      keys:`make model modele objectif software creatortool muxingapp writingapp historiquedencodage donneesdufabricant
        makernote versionexif fnumber iso lightsource whitebalance meteringmode scenecapturetype brightnessvalue
        digitalzoomratio tempsdepose ouverture sensibiliteiso distancefocale programmedexposition sensingmethod gaincontrol`,
      prefix:/^(fabricant|logiciel|encod|camera|lens|exposure|focal|isospeed|sensitivity|flash|shutter|aperture|subjectdistance)/},
    {id:'content', name:'Titres et descriptions', icon:'caption',
      keys:`titre soustitre title headline description legende motscles keywords subject sujet note rating label libelle
        nomdelobjet documentname xptitle xpcomment xpsubject xpkeywords usercomment imagedescription caption category
        categorie autrescategories source origine instructions nomdefichier fichierprecedent fichiersuivant segmentfilename
        prevfilename nextfilename lienpersonnalise url groupe textepersonnalise textederegion`,
      prefix:/^(comment|titletranslation)/},
    {id:'media', name:'Musique et pistes', icon:'music',
      keys:`genre piste ndepiste disque langue language paroles lyrics dureedeclaree duration nomdepiste nomducodec
        popularite ecoutes tonalite tempo support remix intensitesonore plagedynamique cretereelle cretes
        positiontemporelle niveaux tridelalbum tridelartiste tridutitre`,
      prefix:/^(album|track|parolessynchronisees|maximum)/},
    {id:'attachments', name:'Aperçus et pièces jointes', icon:'picture',
      keys:'pochette piecejointe fichierjoint objetjoint thumbnail attachedfile relatedsoundfile apic indexmultiimage',
      prefix:/^(miniature|coverart|donneesapreslafin)/},
    {id:'rendering', name:'Affichage et lecture', icon:'adjust',
      keys:`orientation profilcolorimetrique espacecolorimetrique descriptioncolorimetrique iccprofile colorspace
        gamma chromaticite densite resolution imagewidth imagelength bitssignificatifs affichage luminosite
        palette histogramme fondsuggere chapitre sommaire pointsderepere instrument listedelecture tempoettonalite
        etalonnage echelle dimensions compression whitepoint primarychromaticities referenceblackwhite nettete decalage recadrage`,
      prefix:/^([xy]?resolution|exifimage|bitsper|densitede|photometric|affichagehdr|luminositehdr|palettesuggeree|boucles|ycbcr)/},
    {id:'other', name:'Autres données', icon:'stack'}
  ];
  const aliases = new Map();
  for (const type of types) {
    if (type.keys) for (const token of type.keys.split(/\s+/)) aliases.set(key(token),type.id);
  }

  // Les noms de champs et codes servent au classement, jamais le contenu libre.
  function classify(field) {
    if (field.group === 'GPS') return 'location';
    const name = key(field.name);
    const code = key(field.code.split(' · ')[0].split(':').pop());
    for (const token of [name,code]) {
      if (aliases.has(token)) return aliases.get(token);
      const match = types.find(type => type.prefix?.test(token));
      if (match) return match.id;
    }
    return 'other';
  }

  function index(items) {
    const entries = [];
    const groups = new Set();
    for (const item of items) {
      for (const field of item.report.fields) {
        const label = normalize(field.name);
        const search = label + ' ' + normalize(field.group + ' ' + field.code);
        entries.push({item,field,label,search,type:classify(field)});
        groups.add(field.group);
      }
    }
    return {entries,groups};
  }

  function view(entries, {item,group,query}) {
    const term = normalize(query.trim());
    const sections = new Map(types.map(({id,name,icon}) => [id,{id,name,icon,rows:[],files:new Set(),names:new Map()}]));
    const matches = [];
    for (const entry of entries) {
      const {field,label} = entry;
      if ((item && entry.item !== item) || (group && field.group !== group)) continue;
      if (term && !entry.search.includes(term) && !normalize(field.value).includes(term)) continue;
      const section = sections.get(entry.type);
      matches.push(entry);
      section.files.add(entry.item);
      section.rows.push(entry);
      if (!section.names.has(label)) section.names.set(label,[]);
      section.names.get(label).push(entry);
    }
    return {matches,sections:Array.from(sections.values()).filter(section => section.rows.length)};
  }

  function selected({item,field}) { return item.selected.has(field.id); }
  function change(rows,remove) {
    for (const {field,item} of rows) {
      if (remove) item.selected.add(field.id);
      else item.selected.delete(field.id);
    }
  }
  Meta.catalog = {index,view,selected,change};
})();
