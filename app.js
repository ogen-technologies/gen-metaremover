(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const setText = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };
  const icon = id => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    use.setAttribute('href','#'+id);
    svg.setAttribute('aria-hidden','true');
    svg.append(use);
    return svg;
  };
  const home = $('home'), editor = $('editor'), loading = $('loading'), success = $('success');
  const group = $('group'), query = $('query'), list = $('field-list');
  const files = $('file-list'), folderDialog = $('folder-dialog');
  const pageSize = 50;
  const items = [];
  let previewURL, downloadURL, task, exported, folderPlan;
  const count = (n, term) => n + ' ' + term + (n > 1 ? 's' : '');
  const makeItem = (source,report) => ({
    source,report,selected:new Set()
  });

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const dark = theme === 'dark';
    $('theme').replaceChildren(icon(dark ? 'sun' : 'moon'));
    $('theme').title = dark ? 'Activer le thème clair' : 'Activer le thème sombre';
    $('theme').setAttribute('aria-label',$('theme').title);
  }
  $('theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  function show(dialog) {
    dialog.showModal();
    const body = dialog.querySelector('.dialog-body');
    if (body) body.scrollTop = 0;
  }
  $('open-help').onclick = () => show($('help-dialog'));
  document.querySelectorAll('dialog .close').forEach(button => {
    button.onclick = () => button.closest('dialog').close();
  });
  document.querySelectorAll('dialog:not(#loading)').forEach(dialog => {
    dialog.addEventListener('click',e => {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
    });
  });
  function error(message) {
    $('error').querySelector('span').textContent = message;
    $('error').hidden = !message;
    if (message) $('error').scrollIntoView({block:'nearest'});
  }
  $('error').querySelector('button').onclick = () => error('');

  function reason(e) {
    if (e instanceof Meta.InvalidFile) return e.message;
    if (['NotReadableError','NotFoundError'].includes(e.name)) return 'Fichier inaccessible ou modifié. Réimportez-le.';
    if (['NotAllowedError','SecurityError','NoModificationAllowedError'].includes(e.name)) {
      return 'Écriture non autorisée. Fermez les fichiers ouverts ou téléchargez le ZIP.';
    }
    if (e.name === 'QuotaExceededError') return 'Espace disponible insuffisant.';
    return 'Opération impossible. Vérifiez le format des fichiers et l’accès au dossier.';
  }
  function progress(index,total,name,fraction = 0) {
    $('progress-detail').textContent = (index+1) + ' / ' + total + ' · ' + name;
    $('progress-bar').value = (index+fraction)/total;
  }
  async function run(label, action, complete) {
    if (task) return;
    error('');
    const controller = new AbortController();
    task = controller;
    $('progress').textContent = label;
    $('progress-detail').textContent = '';
    $('progress-bar').value = 0;
    $('abort').disabled = false;
    const main = document.querySelector('main');
    const origin = document.activeElement;
    main.inert = true;
    main.setAttribute('aria-busy','true');
    const timer = setTimeout(() => show(loading),120);
    let result;
    try {
      result = await action(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted && e.name !== 'AbortError') error(reason(e));
      return;
    } finally {
      clearTimeout(timer);
      if (loading.open) loading.close();
      main.inert = false;
      main.removeAttribute('aria-busy');
      if (main.contains(origin) && document.activeElement === document.body) origin.focus({preventScroll:true});
      task = null;
    }
    if (!controller.signal.aborted) complete(result);
  }
  loading.oncancel = $('abort').onclick = e => {
    e.preventDefault();
    if (!$('abort').disabled) task?.abort();
  };

  function importFiles(input) {
    const incoming = Array.from(input);
    if (!incoming.length) return error('Déposez un ou plusieurs fichiers compatibles.');
    run('Analyse des fichiers…',async signal => {
      const records = [], rejected = [];
      // Lecture successive pour garder une empreinte mémoire stable même si
      // plusieurs pistes ou photos haute résolution sont déposées ensemble.
      for (const [i,file] of incoming.entries()) {
        signal.throwIfAborted();
        progress(i,incoming.length,file.name);
        try {
          records.push(makeItem(file,await Meta.inspect(file,signal)));
        } catch (e) {
          signal.throwIfAborted();
          rejected.push('« ' + file.name + ' » — ' + reason(e));
        }
      }
      return {records,rejected};
    }, ({records,rejected}) => {
      if (records.length) {
        for (const item of records) items.push(item);
        refresh();
      }
      if (rejected.length) {
        const extra = rejected.length > 4 ? '\nEt ' + (rejected.length === 5 ? '1 autre fichier.' : (rejected.length-4) + ' autres fichiers.') : '';
        error((rejected.length === 1 ? 'Fichier ignoré' : rejected.length + ' fichiers ignorés') + '\n' +
          rejected.slice(0,4).join('\n') + extra);
      }
    });
  }
  function browse() { if (!task) $('file').click(); }
  $('drop').onclick = $('add-files').onclick = browse;
  $('file').onchange = e => {
    const incoming = Array.from(e.target.files);
    e.target.value = '';
    if (incoming.length) importFiles(incoming);
  };
  $('sample-preview').src = 'data:image/jpeg;base64,' + Meta.samples.image[1];
  document.querySelectorAll('[data-example]').forEach(button => {
    const kind = button.dataset.example;
    if (kind !== 'batch') {
      const [name,data] = Meta.samples[kind];
      const format = name.split('.').pop().toUpperCase();
      button.querySelector('small').textContent = format + ' · ' + Meta.size(atob(data).length);
    }
    button.onclick = () => {
      const examples = kind === 'batch' ? Object.values(Meta.samples) : [Meta.samples[kind]];
      importFiles(examples.map(([name,data]) => new File([Uint8Array.from(atob(data),c => c.charCodeAt(0))],name)));
    };
  });

  const dropHint = $('drop-title').textContent;
  function drag(active) {
    if ($('drop').classList.contains('is-over') === active) return;
    $('drop').classList.toggle('is-over',active);
    $('drop-title').textContent = active ? 'Relâchez les fichiers' : dropHint;
    $('drag-message').hidden = !active || editor.hidden;
  }
  document.addEventListener('dragover', e => {
    e.preventDefault();
    if (task || document.querySelector('dialog[open]') || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.dataTransfer.dropEffect = 'copy';
    drag(true);
  });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) drag(false); });
  document.addEventListener('drop', e => {
    e.preventDefault();
    drag(false);
    if (!task && !document.querySelector('dialog[open]')) importFiles(e.dataTransfer.files);
  });

  function forgetCopy() {
    if (downloadURL) URL.revokeObjectURL(downloadURL);
    for (const link of $('separate-links').querySelectorAll('a')) URL.revokeObjectURL(link.href);
    $('separate-links').replaceChildren();
    $('separate-links').hidden = true;
    downloadURL = exported = null;
    $('download-again').removeAttribute('href');
    $('summary').textContent = '';
  }
  function clearPreview() {
    $('preview').replaceChildren();
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
    $('technical').open = false;
    for (const id of ['facts','filename','file-summary','source-name','file-selection','warnings']) {
      $(id).replaceChildren();
    }
  }
  function preview({report,source}) {
    const container = $('preview');
    const kind = report.mime.split('/')[0];
    const media = el(kind === 'image' ? 'img' : kind);
    if (kind === 'image') {
      media.alt = 'Aperçu de l’image';
      media.decoding = 'async';
    } else {
      media.controls = true;
      media.preload = 'metadata';
      if (kind === 'audio') container.append(icon('music'));
    }
    previewURL = URL.createObjectURL(source.slice(0,source.size,report.mime));
    media.onerror = () => {
      if (media.parentElement !== container) return;
      container.replaceChildren(icon(({image:'picture',audio:'music',video:'video'})[kind]),
        el('p','note','Aperçu indisponible dans ce navigateur.'));
    };
    media.src = previewURL;
    container.append(media);
  }

  const {catalog} = Meta;
  const fileDialog = $('file-dialog'), outputsDialog = $('outputs-dialog');
  const filterFile = $('file-filter'), filters = $('filters');
  const expanded = new Set();
  const fileRows = new Map();
  let inspected, index, matches = [], blocks = [];

  // Les cases reflètent toujours les identifiants sélectionnés dans les rapports.
  function syncCheck(box,n,total) {
    box.checked = total > 0 && n === total;
    box.indeterminate = n > 0 && n < total;
    box.disabled = total === 0;
  }
  function selectedCount(entries) {
    let n = 0;
    for (const entry of entries) if (catalog.selected(entry)) n++;
    return n;
  }
  function change(entries,remove) {
    catalog.change(entries,remove);
    status();
  }
  function checkbox(title,rows) {
    const box = el('input');
    box.type = 'checkbox';
    box.setAttribute('aria-label',title);
    box.onchange = () => change(rows,box.checked);
    return box;
  }
  function reset() {
    if (task) return;
    if (success.open) success.close();
    forgetCopy();
    clearPreview();
    items.length = 0;
    index = inspected = null;
    matches = [];
    blocks = [];
    fileRows.clear();
    expanded.clear();
    query.value = '';
    for (const node of [files,group,filterFile,list,$('effects'),$('progress-detail'),$('compact-names'),
      $('batch-note'),$('batch-summary')]) node.replaceChildren();
    error('');
    editor.hidden = true;
    home.hidden = false;
    window.scrollTo(0,0);
    $('browse').focus({preventScroll:true});
  }
  $('back-button').onclick = $('new-file').onclick = reset;

  function queueRow(item) {
    const li = el('li','queue-row');
    const open = el('button','open-file');
    open.setAttribute('aria-haspopup','dialog');
    const type = item.report.mime.split('/')[0];
    const visual = el('span','kind '+type);
    visual.append(icon(({image:'picture',audio:'music',video:'video'})[type]));
    const detail = el('span','queue-detail');
    const name = el('bdi','',item.name);
    name.title = item.name === item.source.name ? item.name : item.source.name + ' → ' + item.name;
    const sub = el('small');
    detail.append(name,sub);
    open.append(visual,detail);
    open.onclick = () => openFile(item);
    const remove = el('button','icon-button remove-file');
    remove.title = 'Retirer « ' + item.name + ' » de la liste';
    remove.setAttribute('aria-label',remove.title);
    remove.append(icon('cross'));
    remove.onclick = () => {
      if (task) return;
      const i = items.indexOf(item);
      items.splice(i,1);
      if (!items.length) return reset();
      refresh();
      fileRows.get(items[Math.min(i,items.length-1)]).open.focus();
    };
    fileRows.set(item,{open,sub});
    li.append(open,remove);
    return li;
  }

  function refresh() {
    const first = editor.hidden;
    forgetCopy();
    Meta.batch.assignNames(items);
    const multi = items.length > 1;
    editor.hidden = false;
    home.hidden = true;
    if (first) $('queue').open = window.innerWidth > 900;
    index = catalog.index(items);
    const total = index.entries.length;
    const size = items.reduce((sum,f) => sum + f.source.size,0);
    $('file-count').textContent = count(items.length,'fichier');
    $('compact-names').textContent = items.slice(0,3).map(item => item.name).join(', ') + (items.length > 3 ? '…' : '');
    $('file-size').textContent = Meta.size(size);
    $('overview').textContent = total ? count(total,'champ') + (total > 1 ? ' détectés' : ' détecté') +
      ' dans ' + count(items.length,'fichier') + '. Cochez les données à retirer.' : 'Aucun champ facultatif détecté.';
    $('selection-tools').hidden = !total;
    const folder = typeof window.showDirectoryPicker === 'function';
    $('separate-option').hidden = !multi;
    $('folder-option').hidden = !folder;
    $('more-outputs').hidden = !multi && !folder;
    $('new-file').textContent = multi ? 'Nouveau lot' : 'Nouveau fichier';
    $('batch-export').querySelector('span').textContent = multi ? 'Tout télécharger (.zip)' :
      total ? 'Nettoyer et télécharger' : 'Télécharger le fichier';
    $('batch-warning').open = false;
    $('expand-all').hidden = !total;
    group.replaceChildren(new Option('Tous les groupes',''));
    for (const value of index.groups) group.add(new Option(value,value));
    group.hidden = index.groups.size < 2;
    filterFile.replaceChildren(new Option('Tous les fichiers',''));
    filterFile.hidden = !multi;
    fileRows.clear();
    const rows = document.createDocumentFragment();
    items.forEach((item,i) => {
      rows.append(queueRow(item));
      filterFile.add(new Option(item.name,String(i)));
    });
    files.replaceChildren(rows);
    showFilters(false);
    window.scrollTo(0,0);
    $('editor-title').focus({preventScroll:true});
  }

  function openFile(item) {
    clearPreview();
    inspected = item;
    const {source:file,report} = item;
    $('filename').textContent = item.name;
    $('source-name').hidden = file.name === item.name;
    $('source-name').textContent = 'Nom d’origine · ' + file.name;
    $('file-summary').textContent = report.type + ' · ' + Meta.size(file.size);
    preview(item);
    const facts = [
      {name:'Type MIME',value:report.mime},
      {name:'Taille exacte',value:file.size.toLocaleString('fr-FR') + ' octets'},
      {name:'Modification locale',value:new Date(file.lastModified).toLocaleString('fr-FR')},
      ...report.facts
    ];
    for (const {name,value} of facts) $('facts').append(el('dt','',name),el('dd','',value));
    $('see-fields').hidden = !report.fields.length;
    $('all').parentElement.hidden = !report.fields.length;
    syncFile();
    show(fileDialog);
  }
  function syncFile() {
    const {report,selected} = inspected;
    const total = report.fields.length;
    syncCheck($('all'),selected.size,total);
    $('file-selection').textContent = total ? selected.size + ' sur ' + count(total,'champ') + ' à supprimer' :
      'Aucun champ à retirer dans ce fichier.';
    $('export').disabled = !!total && !selected.size;
    const alerts = new Set([...report.warnings,...effectsOf(inspected)]);
    $('warnings').hidden = !alerts.size;
    $('warnings').textContent = Array.from(alerts).join(' ');
  }
  fileDialog.onclose = () => {
    if (!fileDialog.open) {
      clearPreview();
      inspected = null;
    }
  };
  $('all').onchange = () => change(index.entries.filter(row => row.item === inspected),$('all').checked);
  $('see-fields').onclick = () => {
    const i = items.indexOf(inspected);
    fileDialog.close();
    if (items.length === 1) {
      showFilters(false);
      expandAll(true);
      $('batch-all').focus();
      return;
    }
    showFilters(true);
    query.value = group.value = '';
    filterFile.value = String(i);
    render();
    filterFile.focus();
  };

  function effectsOf(item) {
    const effects = new Set();
    for (const id of item.selected) {
      const field = item.report.fields[id];
      if (field.effect) effects.add(field.effect);
    }
    return effects;
  }

  function status() {
    const total = index.entries.length;
    const alerts = new Set();
    let selected = 0, updated = 0, renames = 0;
    for (const item of items) {
      const n = item.selected.size, available = item.report.fields.length;
      const {open,sub} = fileRows.get(item);
      selected += n;
      if (n) updated++;
      if (item.name !== item.source.name) renames++;
      const detail = !available ? 'Aucun champ' : n ? n + ' sur ' + available + ' à retirer' : count(available,'champ');
      setText(sub,item.report.type + ' · ' + detail);
      open.classList.toggle('complete',available > 0 && n === available);
      for (const effect of effectsOf(item)) alerts.add(effect);
      for (const warning of item.report.warnings) alerts.add(warning);
    }
    const visible = selectedCount(matches);
    syncCheck($('batch-all'),visible,matches.length);
    const filtered = isFiltered();
    const verb = $('batch-all').checked ? 'Désélectionner' : 'Sélectionner';
    setText($('select-label'),filtered ? verb + ' les résultats' : 'Tout ' + verb.toLowerCase());
    const outside = selected-visible;
    setText($('match-count'),count(matches.length,'résultat') + (outside ?
      ' · ' + outside + ' choix hors filtre' : ''));
    for (const block of blocks) syncBlock(block);
    if (fileDialog.open) syncFile();

    const available = !total || selected > 0;
    $('batch-export').disabled = $('separate').disabled = $('save-folder').disabled = !available;
    $('more-outputs').disabled = !available;
    $('reset').hidden = !selected;
    const same = items.length-updated;
    const message = !total ? 'Aucune modification nécessaire' : selected ?
      count(selected,'champ') + ' à supprimer' : 'Aucun champ sélectionné';
    setText($('counter'),message);
    $('counter').classList.toggle('has-selection',selected > 0);
    const affected = count(updated,'fichier') + (updated > 1 ? ' concernés' : ' concerné');
    const unchanged = count(same,'fichier') + (same > 1 ? ' inchangés' : ' inchangé');
    setText($('batch-summary'),!selected ? 'Les originaux restent intacts.' :
      affected + (same ? ' · ' + unchanged : ''));

    let note = renames ? count(renames,'nom') + (renames > 1 ? ' adaptés' : ' adapté') + ' pour éviter les conflits.' :
      'Les noms d’origine sont conservés.';
    if (items.length > 1 && same && selected) note += ' Le ZIP inclut aussi les fichiers inchangés.';
    setText($('batch-note'),note);
    $('batch-warning').hidden = !alerts.size;
    if (!alerts.size) $('batch-warning').open = false;
    const effects = $('effects');
    const messages = Array.from(alerts);
    if (messages.length !== effects.children.length || messages.some((text,i) => effects.children[i].textContent !== text)) {
      effects.replaceChildren(...messages.map(text => el('li','',text)));
      $('batch-warning').open = messages.length > 0;
    }
  }
  $('batch-all').onchange = () => change(matches,$('batch-all').checked);
  $('reset').onclick = () => {
    change(index.entries,false);
    (filters.hidden ? $('batch-all') : query).focus();
  };

  // Les détails sont créés à la demande. Les commandes de groupe portent sur
  // toutes les occurrences du résultat, même au-delà de la page courante.
  function makeField(entry,block) {
    const {item,field} = entry;
    const label = el('label','field');
    const box = checkbox('Supprimer ' + field.name + ' dans ' + item.name,[entry]);
    const key = el('span','field-label');
    const code = field.code && field.code !== field.name ? field.group + ' · ' + field.code : field.group;
    const name = el('strong','field-name',field.name);
    if (field.effect) name.append(icon('info'));
    key.append(name,el('small','',code));
    const data = el('span','field-data');
    data.id = 'value-' + block.section.id + '-' + block.page;
    box.setAttribute('aria-describedby',data.id);
    data.append(el('bdi','field-value',field.value));
    if (items.length > 1) data.append(el('bdi','field-source',item.name));
    if (field.effect) data.append(el('small','field-effect',field.effect));
    label.append(box,key,data);
    block.controls.push({box,entry});
    return label;
  }

  function detailPage(block) {
    const fragment = document.createDocumentFragment();
    const previous = block.controls.length;
    const stop = Math.min(block.page+pageSize,block.ordered.length);
    for (;block.page<stop;block.page++) {
      const row = block.ordered[block.page];
      const same = block.section.names.get(row.label);
      if (row === same[0] && same.length > 1 && block.section.names.size > 1) {
        const label = el('label','check-line type-check');
        const box = checkbox('Sélectionner toutes les occurrences de « ' + row.field.name + ' »',same);
        label.append(box,el('span','',row.field.name + ' (' + same.length + ')'));
        fragment.append(label);
        block.controls.push({box,rows:same});
      }
      fragment.append(makeField(row,block));
    }
    block.more.before(fragment);
    const remaining = block.ordered.length-stop;
    block.more.hidden = !remaining;
    block.more.textContent = 'Afficher la suite · ' + remaining + (remaining > 1 ? ' champs restants' : ' champ restant');
    syncBlock(block);
    if (previous) block.controls[previous].box.focus();
  }

  function syncBlock(block) {
    const {section,box,stat,root} = block;
    const total = section.rows.length, n = selectedCount(section.rows);
    syncCheck(box,n,total);
    root.classList.toggle('chosen',n > 0);
    setText(stat,n ? n + ' / ' + total : count(total,'champ'));
    if (!block.body.hidden) {
      for (const control of block.controls) {
        if (control.rows) {
          syncCheck(control.box,selectedCount(control.rows),control.rows.length);
        } else {
          const selected = catalog.selected(control.entry);
          control.box.checked = selected;
          control.box.parentElement.classList.toggle('marked',selected);
        }
      }
    }
  }

  function disclose(block,open) {
    const {section,toggle,body} = block;
    if (!isFiltered()) {
      if (open) expanded.add(section.id);
      else expanded.delete(section.id);
    }
    body.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    toggle.setAttribute('aria-label',(open ? 'Replier ' : 'Déplier ') + section.name);
    if (!open) return;
    if (!block.ordered) {
      block.ordered = Array.from(section.names.values()).flat();
      detailPage(block);
    } else syncBlock(block);
  }
  function expansionStatus() {
    const open = blocks.length > 0 && blocks.every(block => !block.body.hidden);
    const button = $('expand-all');
    button.disabled = !blocks.length;
    button.setAttribute('aria-expanded',String(open));
    button.querySelector('use').setAttribute('href',open ? '#fold-list' : '#expand-list');
    setText(button.querySelector('span'),open ? 'Tout replier' : 'Tout déplier');
  }
  function expandAll(open) {
    for (const block of blocks) disclose(block,open);
    expansionStatus();
  }
  $('expand-all').onclick = () => expandAll(blocks.some(block => block.body.hidden));
  function makeSection(section) {
    const root = el('section','category');
    root.dataset.type = section.id;
    const head = el('div','category-head');
    const label = el('label','category-choice');
    const box = checkbox(section.name,section.rows);
    const glyph = el('span','category-icon');
    glyph.append(icon(section.icon));
    const detail = el('span','category-info');
    const names = Array.from(section.names.values(),rows => rows[0].field.name);
    const summary = names.slice(0,3).join(', ') + (names.length > 3 ? ' +' + (names.length-3) : '');
    const title = el('strong','',section.name);
    title.id = 'category-'+section.id;
    root.setAttribute('aria-labelledby',title.id);
    const example = el('small','',summary);
    example.id = 'example-'+section.id;
    detail.append(title,example);
    const totals = el('span','category-totals');
    const stat = el('span');
    totals.id = 'counts-'+section.id;
    totals.append(stat);
    if (items.length > 1) totals.append(el('small','',count(section.files.size,'fichier')));
    box.setAttribute('aria-describedby',example.id + ' ' + totals.id);
    label.append(box,glyph,detail,totals);
    const toggle = el('button','icon-button expand-category');
    toggle.append(icon('chevron'));
    const body = el('div','category-fields');
    body.id = 'details-'+section.id;
    toggle.setAttribute('aria-controls',body.id);
    head.append(label,toggle);
    const more = el('button','small-button more');
    body.append(more);
    root.append(head,body);
    const block = {root,section,box,stat,body,more,toggle,page:0,controls:[]};
    more.onclick = () => detailPage(block);
    toggle.onclick = () => {
      disclose(block,body.hidden);
      expansionStatus();
    };
    disclose(block,expanded.has(section.id) || isFiltered());
    return block;
  }

  function isFiltered() {
    return !!(query.value.trim() || group.value || filterFile.value);
  }
  function render() {
    const item = filterFile.value ? items[Number(filterFile.value)] : null;
    const view = catalog.view(index.entries,{query:query.value,group:group.value,item});
    matches = view.matches;
    blocks = view.sections.map(makeSection);
    list.replaceChildren(...blocks.map(block => block.root));
    if (!matches.length) {
      const msg = el('div','empty');
      if (index.entries.length) {
        msg.append(icon('search'),el('strong','','Aucun champ ne correspond aux filtres.'));
        const clear = el('button','small-button','Afficher tous les champs');
        clear.onclick = clearFilters;
        msg.append(clear);
      } else {
        msg.append(icon('shield'),el('strong','','Aucun champ supprimable détecté'),
          el('p','','Les données techniques nécessaires à la lecture sont conservées.'));
      }
      list.append(msg);
    }
    expansionStatus();
    status();
  }
  function clearFilters() {
    query.value = group.value = filterFile.value = '';
    expanded.clear();
    render();
    if (!filters.hidden) query.focus();
  }
  function showFilters(open) {
    $('show-filters').setAttribute('aria-expanded',String(open));
    $('show-filters').setAttribute('aria-label',open ? 'Fermer et effacer les filtres' : 'Rechercher et filtrer');
    $('show-filters').title = $('show-filters').getAttribute('aria-label');
    filters.hidden = !open;
    if (open) query.focus();
    else clearFilters();
  }
  $('show-filters').onclick = () => showFilters(filters.hidden);
  $('clear-filters').onclick = clearFilters;
  query.oninput = group.onchange = filterFile.onchange = render;
  filters.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      showFilters(false);
      $('show-filters').focus();
    }
  };

  function deliver(outputs,file) {
    forgetCopy();
    exported = outputs;
    const batch = outputs.length > 1;
    const removed = outputs.reduce((total,out) => total + out.removed,0);
    const changed = outputs.filter(o => o.removed).length;
    const link = $('download-again');
    link.hidden = !file;
    $('show-copy').hidden = false;
    $('success-title').textContent = !file ? 'Fichiers prêts' : batch ? 'Archive prête' : 'Copie vérifiée';
    $('show-copy').textContent = batch ? 'Examiner le lot exporté' : 'Examiner la copie';
    const details = batch ? count(outputs.length,'fichier') + (changed ? ' dont ' + changed +
      (changed > 1 ? ' modifiés. ' : ' modifié. ') : '. ') : '';
    const action = removed ? count(removed,'champ') + (removed > 1 ? ' retirés.' : ' retiré.') : 'Aucune modification.';
    if (!file) {
      $('summary').textContent = details + action + '\nSi votre navigateur bloque les téléchargements multiples, utilisez les liens ci-dessous ou le ZIP.';
      const links = $('separate-links');
      links.hidden = false;
      for (const out of outputs) {
        const row = el('li');
        const anchor = el('a','text-button');
        anchor.append(icon('download'),el('bdi','',out.file.name));
        anchor.href = URL.createObjectURL(out.file);
        anchor.download = out.file.name;
        row.append(anchor);
        links.append(row);
      }
      show(success);
      for (const anchor of links.querySelectorAll('a')) anchor.click();
      return;
    }
    downloadURL = URL.createObjectURL(file);
    link.href = downloadURL;
    link.download = file.name;
    $('summary').textContent = details + action + '\n' + file.name + ' · ' + Meta.size(file.size) +
      (batch ? '\nExtrayez le ZIP dans le dossier d’origine pour remplacer les anciens fichiers.' : '');
    show(success);
    link.click();
  }
  function download(records,separate = false) {
    run('Vérification des copies…',async signal => {
      const outputs = await Meta.batch.prepare(records,signal,progress);
      if (separate) return {outputs};
      if (outputs.length === 1) return {outputs,file:outputs[0].file};
      $('progress').textContent = 'Création du ZIP…';
      return {outputs,file:await Meta.batch.archive(outputs,signal,progress)};
    },({outputs,file}) => deliver(outputs,file));
  }
  $('export').onclick = () => {
    const item = inspected;
    fileDialog.close();
    download([item]);
  };
  $('batch-export').onclick = () => download(items);
  $('more-outputs').onclick = () => show(outputsDialog);
  $('separate').onclick = () => {
    outputsDialog.close();
    download(items,true);
  };
  $('show-copy').onclick = () => {
    for (const {file,report,item} of exported) {
      items[items.indexOf(item)] = makeItem(file,report);
    }
    success.close();
    refresh();
  };

  function showPlan(plan) {
    folderPlan = plan;
    const {dir,writes} = plan;
    const replacing = writes.filter(record => record.handle).length;
    $('folder-summary').textContent = writes.length ?
      'Dossier « ' + dir.name + ' » · ' + count(writes.length,'fichier') + ' à enregistrer.' :
      'Tous les fichiers sont déjà à jour dans « ' + dir.name + ' ».';
    $('folder-list').replaceChildren();
    for (const {out,handle} of writes) {
      const li = el('li');
      li.append(el('bdi','',out.file.name),el('strong',handle ? 'danger' : '',handle ? 'Remplacer' : 'Créer'));
      $('folder-list').append(li);
    }
    $('replace-warning').hidden = !replacing;
    $('replace-warning').textContent = replacing ? count(replacing,'fichier') +
      (replacing === 1 ? ' sera remplacé' : ' seront remplacés') +
      ' définitivement. Gardez une sauvegarde des originaux si nécessaire.' : '';
    folderDialog.setAttribute('aria-describedby',replacing ? 'folder-summary replace-warning' : 'folder-summary');
    $('confirm-folder').hidden = !writes.length;
    $('confirm-folder').classList.toggle('danger-button',replacing > 0);
    $('confirm-folder').textContent = replacing ? 'Confirmer le remplacement' : 'Enregistrer';
    $('cancel-folder').textContent = writes.length ? 'Annuler' : 'Fermer';
    show(folderDialog);
  }
  $('save-folder').onclick = () => {
    outputsDialog.close();
    run('Contrôle du dossier…', async signal => {
      // Le sélecteur natif doit être appelé pendant l’activation du bouton.
      const dir = await window.showDirectoryPicker({mode:'readwrite'});
      const outputs = await Meta.batch.prepare(items,signal,progress);
      return Meta.batch.planFolder(dir,outputs,signal,progress);
    },showPlan);
  };
  folderDialog.onclose = () => {
    folderPlan = null;
    $('folder-list').replaceChildren();
    $('folder-summary').textContent = '';
  };
  $('cancel-folder').onclick = () => folderDialog.close();
  $('confirm-folder').onclick = () => {
    const {dir,writes} = folderPlan;
    folderDialog.close();
    run('Enregistrement…',async signal => {
      // Ne pas masquer des écritures déjà validées en cas d’échec en cours de lot.
      $('abort').disabled = true;
      let saved = 0;
      for (const [i,record] of writes.entries()) {
        const {out} = record;
        progress(i,writes.length,out.file.name);
        try {
          const handle = await Meta.batch.writeOne(dir,record,signal);
          saved++;
          // Un File issu du disque peut devenir illisible après le remplacement.
          const file = await handle.getFile();
          const report = await Meta.inspect(file,signal);
          Meta.check(file.size === out.file.size && Meta.matchesReport(out.report,report),
            'Le fichier enregistré a changé. Vérifiez le dossier.');
          items[items.indexOf(out.item)] = makeItem(file,report);
        } catch (e) {
          return {saved,problem:'« ' + out.file.name + ' » — ' + reason(e)};
        }
      }
      return {saved};
    },({saved,problem}) => {
      refresh();
      const message = saved + ' sur ' + count(writes.length,'fichier') + ' dans « ' + dir.name + ' ».';
      if (problem) return error('Enregistrement interrompu. ' + message + '\n' + problem);
      $('success-title').textContent = 'Enregistrement terminé';
      $('summary').textContent = message;
      $('show-copy').hidden = $('download-again').hidden = true;
      show(success);
    });
  };
})();
