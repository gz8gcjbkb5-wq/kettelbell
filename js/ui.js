// Petits outils d'interface : création d'éléments, fenêtres, pavé numérique.
export function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const e of enfants.flat()) {
    if (e == null || e === false) continue;
    el.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
  return el;
}

export function vider(el) { while (el.firstChild) el.firstChild.remove(); return el; }

export function fenetre(contenu, { titre, fermable = true } = {}) {
  const racine = document.getElementById('modales');
  let fermer;
  const promesse = new Promise((resolve) => {
    const fond = h('div', { class: 'modale-fond' });
    const boite = h('div', { class: 'modale', role: 'dialog', 'aria-modal': 'true' },
      titre ? h('h2', { class: 'modale-titre' }, titre) : null);
    fermer = (val) => { fond.remove(); resolve(val); };
    const corps = typeof contenu === 'function' ? contenu(fermer) : contenu;
    boite.append(corps);
    fond.append(boite);
    if (fermable) fond.addEventListener('click', (e) => { if (e.target === fond) fermer(null); });
    racine.append(fond);
  });
  return promesse;
}

export function confirmer(message, { ok = 'Confirmer', annuler = 'Annuler', danger = false } = {}) {
  return fenetre((fermer) => h('div', {},
    h('p', { class: 'modale-texte' }, message),
    h('div', { class: 'modale-actions' },
      h('button', { class: 'btn btn-secondaire', onclick: () => fermer(false) }, annuler),
      h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-principal'}`, onclick: () => fermer(true) }, ok)),
  ));
}

export function choisir(titre, options, actuel) {
  return fenetre((fermer) => h('div', { class: 'choix-liste' },
    options.map((o) => h('button', {
      class: `btn choix ${o.id === actuel ? 'actif' : ''}`,
      onclick: () => fermer(o.id),
    }, o.label))), { titre });
}

export function saisirTexte(titre, valeur = '', { aide = '', effacer = false } = {}) {
  return fenetre((fermer) => {
    const input = h('input', { class: 'champ', type: 'text', value: valeur, autocomplete: 'off' });
    setTimeout(() => input.focus(), 50);
    return h('div', {},
      aide ? h('p', { class: 'modale-texte petit' }, aide) : null,
      input,
      h('div', { class: 'modale-actions' },
        effacer ? h('button', { class: 'btn btn-secondaire', onclick: () => fermer({ effacer: true }) }, 'Valeur auto') : null,
        h('button', { class: 'btn btn-secondaire', onclick: () => fermer(null) }, 'Annuler'),
        h('button', { class: 'btn btn-principal', onclick: () => fermer({ valeur: input.value.trim() }) }, 'OK')));
  }, { titre });
}

// Pavé numérique rapide pour les reps « max ».
export function pave(titre, { sousTitre = '', initial = '' } = {}) {
  return fenetre((fermer) => {
    let val = String(initial);
    const aff = h('div', { class: 'pave-affichage' }, val || '0');
    const maj = () => { aff.textContent = val || '0'; };
    const touche = (t) => h('button', {
      class: 'btn pave-touche',
      onclick: () => { if (val.length < 3) { val = (val === '0' ? '' : val) + t; maj(); } },
    }, t);
    return h('div', { class: 'pave' },
      sousTitre ? h('p', { class: 'modale-texte petit' }, sousTitre) : null,
      aff,
      h('div', { class: 'pave-grille' },
        ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(touche),
        h('button', { class: 'btn pave-touche pave-effacer', 'aria-label': 'Effacer', onclick: () => { val = val.slice(0, -1); maj(); } }, '⌫'),
        touche('0'),
        h('button', { class: 'btn pave-touche pave-ok', onclick: () => fermer(Number(val || 0)) }, 'OK')),
      h('button', { class: 'btn btn-lien', onclick: () => fermer(null) }, 'Annuler'));
  }, { titre, fermable: false });
}

export function toast(msg) {
  const el = h('div', { class: 'toast' }, msg);
  document.body.append(el);
  setTimeout(() => el.classList.add('visible'), 10);
  setTimeout(() => { el.classList.remove('visible'); setTimeout(() => el.remove(), 300); }, 2500);
}

export function formatDuree(ms, { dixiemes = false } = {}) {
  const neg = ms < 0;
  let s = Math.abs(ms) / 1000;
  s = dixiemes ? s : Math.ceil(s - 0.001);
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${neg ? '-' : ''}${m}:${String(sec).padStart(2, '0')}`;
}

export function telecharger(nom, contenu, type) {
  const blob = new Blob([contenu], { type });
  const fichier = typeof File !== 'undefined' ? new File([blob], nom, { type }) : null;
  if (fichier && navigator.canShare && navigator.canShare({ files: [fichier] }) && /iPhone|iPad/.test(navigator.userAgent)) {
    return navigator.share({ files: [fichier], title: nom }).catch(() => {});
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: nom });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return Promise.resolve();
}

export function dateCourte(d) {
  return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}
