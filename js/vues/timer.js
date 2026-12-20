// Timer façon WOD : EMOM, AMRAP, For Time, Intervalles, Repos.
import { db } from '../db.js';
import { h, vider, formatDuree, confirmer } from '../ui.js';
import { MODES, nouvelEtat, lire, pause, reprendre, terminer, creerDetecteur, dureeTravail } from '../moteur.js';
import { bip, flash, garderEcranAllume, libererEcran } from '../signaux.js';
import { aller } from '../app.js';
import { enregistrerEmom } from './seance.js';
import { presetTimer } from '../blocs.js';

const DEFAUT = {
  mode: 'emom',
  emom: { intervalle: 60, tours: 12, exercices: ['', ''] },
  amrap: { duree: 600, exercice: '' },
  fortime: { cap: 0, exercice: '' },
  intervalles: { travail: 40, repos: 20, tours: 8 },
  repos: { duree: 90 },
};

let ecranEl = null;
let etat = null;
let tic = null;
let detecteur = null;
let config = null;
let preset = null;

export async function afficher(ecran) {
  ecranEl = ecran;
  etat = await db.get('etat', 'timer');
  config = (await db.get('reglages', 'timerConfig')) || JSON.parse(JSON.stringify(DEFAUT));
  preset = null;
  if (!etat) {
    // Pendant une séance, le timer se règle tout seul sur le bloc en cours.
    let p = await db.get('etat', 'timerPreset');
    const s = await db.get('etat', 'seance');
    if (!p && s) p = presetTimer(s.blocs[s.blocIndex]);
    await db.del('etat', 'timerPreset');
    if (p && s) {
      config.mode = p.mode;
      config[p.mode] = { ...config[p.mode], ...JSON.parse(JSON.stringify(p[p.mode])) };
      preset = { titre: p.titre, blocIndex: s.blocIndex, mode: p.mode };
    }
  }
  if (etat) lancerAffichage();
  else rendreReglage();
}

export function quitter() {
  arreterTic();
}

function arreterTic() {
  if (tic) { clearInterval(tic); tic = null; libererEcran(); document.removeEventListener('visibilitychange', onVisible); }
}
function onVisible() { if (document.visibilityState === 'visible') maj(); }

// ---------- Réglage ----------
function stepper(libelle, valeur, { min = 0, max = 3600, pas = 1, format = (v) => v, onChange }) {
  const aff = h('span', { class: 'stepper-valeur' }, format(valeur));
  let v = valeur;
  const set = (nv) => { v = Math.min(max, Math.max(min, nv)); aff.textContent = format(v); onChange(v); };
  return h('div', { class: 'stepper' },
    h('span', { class: 'stepper-libelle' }, libelle),
    h('button', { class: 'btn stepper-btn', 'aria-label': `${libelle} moins`, onclick: () => set(v - pas) }, '−'),
    aff,
    h('button', { class: 'btn stepper-btn', 'aria-label': `${libelle} plus`, onclick: () => set(v + pas) }, '+'));
}

const fmtSec = (s) => (s >= 60 ? formatDuree(s * 1000) : `${s} s`);
const fmtMin = (s) => `${Math.round(s / 60)} min`;

function rendreReglage() {
  vider(ecranEl);
  const page = h('div', { class: 'page page-timer' });
  page.append(h('h1', { class: 'titre-ecran' }, 'Timer'));
  if (preset) {
    page.append(h('p', { class: 'preset' }, preset.mode === config.mode
      ? `Réglé sur le bloc en cours : ${preset.titre}.`
      : `Bloc en cours : ${preset.titre}. Tu as choisi un autre mode.`));
  }
  page.append(h('div', { class: 'modes', role: 'tablist' }, Object.entries(MODES).map(([m, lib]) => h('button', {
    class: `btn mode ${config.mode === m ? 'actif' : ''}`, role: 'tab', 'aria-selected': config.mode === m ? 'true' : 'false',
    onclick: () => { config.mode = m; rendreReglage(); },
  }, lib))));

  const c = config[config.mode];
  const save = () => db.put('reglages', config, 'timerConfig');
  const champs = h('section', { class: 'carte champs-timer' });
  const ch = (k) => (v) => { c[k] = v; save(); };

  switch (config.mode) {
    case 'emom':
      champs.append(
        stepper('Durée d’un intervalle', c.intervalle, { min: 15, max: 300, pas: 15, format: fmtSec, onChange: ch('intervalle') }),
        stepper('Nombre de minutes', c.tours, { min: 1, max: 60, pas: 1, onChange: ch('tours') }),
        h('p', { class: 'etiquette' }, 'Exercice affiché à chaque minute (en rotation)'),
        h('div', { class: 'liste-exos' }, c.exercices.map((e, i) => h('div', { class: 'ligne-exo' },
          h('span', { class: 'ligne-exo-num' }, `Min ${i + 1}`),
          h('input', { class: 'champ', type: 'text', value: e, placeholder: 'ex. 15 swings', oninput: (ev) => { c.exercices[i] = ev.target.value; save(); } }),
          h('button', { class: 'btn btn-secondaire btn-icone', 'aria-label': 'Retirer', onclick: () => { c.exercices.splice(i, 1); save(); rendreReglage(); } }, '−')))),
        h('button', { class: 'btn btn-secondaire', onclick: () => { c.exercices.push(''); save(); rendreReglage(); } }, '+ Ajouter une minute'));
      break;
    case 'amrap':
      champs.append(
        stepper('Durée', c.duree, { min: 60, max: 3600, pas: 60, format: fmtMin, onChange: ch('duree') }),
        h('label', { class: 'etiquette' }, 'Exercice ou circuit (facultatif)',
          h('input', { class: 'champ', type: 'text', value: c.exercice, oninput: (ev) => { c.exercice = ev.target.value; save(); } })));
      break;
    case 'fortime':
      champs.append(
        stepper('Temps limite (0 = aucun)', c.cap, { min: 0, max: 3600, pas: 60, format: (v) => (v ? fmtMin(v) : 'aucun'), onChange: ch('cap') }),
        h('label', { class: 'etiquette' }, 'Exercice ou circuit (facultatif)',
          h('input', { class: 'champ', type: 'text', value: c.exercice, oninput: (ev) => { c.exercice = ev.target.value; save(); } })));
      break;
    case 'intervalles':
      champs.append(
        stepper('Travail', c.travail, { min: 5, max: 600, pas: 5, format: fmtSec, onChange: ch('travail') }),
        stepper('Repos', c.repos, { min: 0, max: 600, pas: 5, format: fmtSec, onChange: ch('repos') }),
        stepper('Tours', c.tours, { min: 1, max: 50, pas: 1, onChange: ch('tours') }));
      break;
    default:
      champs.append(stepper('Durée du repos', c.duree, { min: 15, max: 600, pas: 15, format: fmtSec, onChange: ch('duree') }));
  }
  page.append(champs, h('div', { class: 'pousse' }));
  page.append(h('p', { class: 'note' }, config.mode === 'repos' ? 'Bips à 3-2-1 et à la fin, avec un flash plein écran.' : 'Décompte de 10 s, bips à 3-2-1 et à chaque changement, avec un flash plein écran.'));
  page.append(h('button', { class: 'btn btn-principal btn-geant', onclick: demarrer }, preset && preset.mode === config.mode ? 'Démarrer le bloc' : 'Démarrer'));
  ecranEl.append(page);
}

async function demarrer() {
  const c = config[config.mode];
  const cfg = { mode: config.mode, ...JSON.parse(JSON.stringify(c)), decompte: config.mode === 'repos' ? 0 : 10 };
  if (cfg.mode === 'emom') cfg.exercices = cfg.exercices.filter((e) => e.trim());
  etat = nouvelEtat(cfg);
  if (preset && preset.mode === config.mode) {
    etat.contexte = cfg.mode === 'emom' ? { seance: true, blocIndex: preset.blocIndex } : { retourSeance: true };
  }
  await db.put('etat', etat, 'timer');
  lancerAffichage();
}

// ---------- Exécution ----------
function lancerAffichage() {
  vider(ecranEl);
  document.body.dataset.vue = 'timer-actif';
  detecteur = creerDetecteur();
  ecranEl.append(h('div', { class: 'timer-plein', id: 'timer-plein' },
    h('div', { class: 'timer-haut' },
      h('span', { class: 'timer-mode' }, MODES[etat.config.mode]),
      h('span', { class: 'timer-info', id: 't-info' }, '')),
    h('p', { class: 'timer-etiquette', id: 't-label' }, ''),
    h('p', { class: 'timer-detail', id: 't-detail' }, ''),
    h('div', { class: 'chiffres-geants timer-chiffres', id: 't-chiffres' }, '0:00'),
    h('p', { class: 'timer-sous', id: 't-sous' }, ''),
    h('div', { class: 'timer-barre' }, h('div', { class: 'timer-barre-rempli', id: 't-barre' })),
    h('div', { class: 'timer-actions', id: 't-actions' })));
  if (!tic) {
    garderEcranAllume();
    tic = setInterval(maj, 100);
    document.addEventListener('visibilitychange', onVisible);
  }
  rendreActions();
  maj();
}

function rendreActions() {
  const box = document.getElementById('t-actions');
  if (!box) return;
  vider(box);
  const l = lire(etat);
  if (l.fini) {
    const ctx = etat.contexte;
    box.append(h('button', { class: 'btn btn-principal btn-geant', onclick: sortir }, ctx && (ctx.seance || ctx.retourSeance) ? 'Retour à la séance' : 'Terminé'));
    return;
  }
  if (etat.config.mode === 'amrap') {
    box.append(h('button', { class: 'btn btn-principal btn-geant', onclick: async () => { etat.tours += 1; await db.put('etat', etat, 'timer'); maj(); } }, '+1 tour'));
  }
  if (etat.config.mode === 'fortime') {
    box.append(h('button', { class: 'btn btn-principal btn-geant', onclick: async () => { terminer(etat); await db.put('etat', etat, 'timer'); bip('fin'); flash('fin', 'Fini !'); rendreActions(); maj(); } }, 'Terminé !'));
  }
  box.append(h('div', { class: 'timer-actions-ligne' },
    h('button', {
      class: 'btn btn-secondaire btn-large',
      onclick: async () => {
        if (etat.pauseDebut) reprendre(etat); else pause(etat);
        await db.put('etat', etat, 'timer');
        rendreActions(); maj();
      },
    }, etat.pauseDebut ? 'Reprendre' : 'Pause'),
    h('button', {
      class: 'btn btn-danger btn-large',
      onclick: async () => {
        if (await confirmer('Arrêter le timer ?', { ok: 'Arrêter', danger: true })) {
          terminer(etat);
          etat.arrete = true;
          await db.put('etat', etat, 'timer');
          rendreActions(); maj();
        }
      },
    }, 'Arrêter')));
}

function maj() {
  if (!etat || !document.getElementById('timer-plein')) return;
  const l = lire(etat);
  const segs = l.segments;
  const cfg = etat.config;
  const $ = (id) => document.getElementById(id);

  for (const s of detecteur(l)) {
    if (s.type === 'compte') { bip('court'); flash('compte', String(s.sec)); }
    if (s.type === 'changement') {
      const repos = s.segment.type === 'repos';
      bip('long');
      flash(repos ? 'repos' : 'go', repos ? 'Repos' : (cfg.mode === 'emom' ? s.segment.label || 'Go !' : 'Go !'));
    }
    if (s.type === 'fin') { bip('fin'); flash('fin', 'Fini !'); }
  }

  const plein = $('timer-plein');
  if (l.fini) {
    plein.dataset.phase = 'fini';
    $('t-label').textContent = etat.arrete ? 'Arrêté' : 'Terminé !';
    $('t-detail').textContent = '';
    const travail = dureeTravail(etat);
    $('t-chiffres').textContent = formatDuree(travail);
    $('t-sous').textContent = cfg.mode === 'amrap' ? `${etat.tours} tours` : 'Temps total';
    $('t-info').textContent = '';
    $('t-barre').style.width = '100%';
    ajusterTaille();
    if (!$('t-actions').querySelector('.btn-geant') || $('t-actions').dataset.fini !== '1') { $('t-actions').dataset.fini = '1'; rendreActions(); }
    return;
  }
  const seg = l.segment;
  plein.dataset.phase = seg.type + (l.enPause ? ' pause' : '');
  const travailSegs = segs.filter((s) => s.type === 'travail');
  const nbTours = travailSegs.length;

  if (seg.type === 'decompte') {
    $('t-label').textContent = 'Prêt ?';
    const prochain = segs[l.index + 1];
    $('t-detail').textContent = prochain && cfg.mode === 'emom' ? `1re minute : ${prochain.label}` : '';
    $('t-chiffres').textContent = String(Math.ceil(l.restant / 1000));
    $('t-sous').textContent = 'Départ dans…';
    $('t-info').textContent = '';
  } else if (cfg.mode === 'emom') {
    $('t-label').textContent = seg.label;
    $('t-detail').textContent = seg.detail || '';
    $('t-chiffres').textContent = formatDuree(l.restant);
    const prochain = segs[l.index + 1];
    $('t-sous').textContent = prochain ? `Ensuite : ${prochain.label}` : 'Dernière minute !';
    $('t-info').textContent = `Minute ${seg.tour} / ${nbTours}`;
  } else if (cfg.mode === 'amrap') {
    $('t-label').textContent = seg.label;
    $('t-detail').textContent = '';
    $('t-chiffres').textContent = formatDuree(l.restant);
    $('t-sous').textContent = `${etat.tours} tour${etat.tours > 1 ? 's' : ''}`;
    $('t-info').textContent = `Écoulé ${formatDuree(l.ecouleSegment, { dixiemes: true })}`;
  } else if (cfg.mode === 'fortime') {
    $('t-label').textContent = seg.label;
    $('t-detail').textContent = '';
    $('t-chiffres').textContent = formatDuree(l.ecouleSegment, { dixiemes: true });
    $('t-sous').textContent = seg.duree ? `Limite ${formatDuree(seg.duree)}` : 'Chrono';
    $('t-info').textContent = '';
  } else if (cfg.mode === 'intervalles') {
    $('t-label').textContent = seg.type === 'repos' ? 'Repos' : 'Travail';
    $('t-detail').textContent = '';
    $('t-chiffres').textContent = formatDuree(l.restant);
    $('t-sous').textContent = '';
    $('t-info').textContent = `Tour ${seg.tour} / ${nbTours}`;
  } else {
    $('t-label').textContent = 'Repos';
    $('t-detail').textContent = '';
    $('t-chiffres').textContent = formatDuree(l.restant);
    $('t-sous').textContent = '';
    $('t-info').textContent = '';
  }
  if (l.enPause) $('t-sous').textContent = 'En pause';
  ajusterTaille();
  const pct = seg.duree ? Math.min(100, (l.ecouleSegment / seg.duree) * 100) : 0;
  $('t-barre').style.width = `${pct}%`;
}

function ajusterTaille() {
  const el = document.getElementById('t-chiffres');
  if (!el) return;
  const n = el.textContent.length;
  el.style.fontSize = n >= 5 ? 'min(29vw, 170px)' : '';
}

async function sortir() {
  const ctx = etat.contexte;
  const minutes = Math.floor(dureeTravail(etat) / 60000 + 0.02);
  await db.del('etat', 'timer');
  arreterTic();
  etat = null;
  if (ctx && ctx.seance) {
    await enregistrerEmom(ctx.blocIndex, minutes);
    aller('seance');
  } else if (ctx && ctx.retourSeance && await db.get('etat', 'seance')) {
    aller('seance');
  } else {
    afficher(ecranEl);
    document.body.dataset.vue = 'timer';
  }
}

