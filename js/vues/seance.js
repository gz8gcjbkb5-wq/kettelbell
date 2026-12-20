// Déroulé d'une séance : un bloc après l'autre, séries, repos auto, ressenti, résumé.
import { db } from '../db.js';
import { seanceParId, historique, libelleSeance, libelleCharge, libelleReps, detailExercice, prog } from '../programme.js';
import { ajustementsBloc } from '../progression.js';
import { modeBloc, presetTimer } from '../blocs.js';
import { h, vider, choisir, pave, confirmer, formatDuree, fenetre } from '../ui.js';
import { nouvelEtat, lire, ajuster, creerDetecteur } from '../moteur.js';
import { bip, flash, garderEcranAllume, libererEcran } from '../signaux.js';
import { aller } from '../app.js';


let etat = null;
let ecranEl = null;
let tic = null;
let detecteur = null;
let resume = null;

const sauver = () => db.put('etat', etat, 'seance');

function reposParDefaut(r) {
  if (Array.isArray(r)) return r[r.length - 1];
  return r || 0;
}
function reposTexte(r) {
  if (Array.isArray(r)) return `${r.join('-')} s`;
  return r ? `${r} s` : '';
}

export async function demarrerSeance(seanceId) {
  const existant = await db.get('etat', 'seance');
  if (existant) return existant;
  const s = seanceParId(seanceId);
  const hist = await historique();
  const blocs = s.blocs.map((b) => {
    const adj = ajustementsBloc(hist, s, b);
    const base = {
      index: b.index, type: b.type, titre: b.titre, note: [b.note, adj.note].filter(Boolean).join(' · ') || null,
      facultatif: !!b.facultatif, faits: [], ressenti: {}, saute: false, timer: b.timer || null,
    };
    if (b.type === 'emom') {
      return {
        ...base, minutes: adj.minutes || b.minutes, minutesPrevues: adj.minutes || b.minutes, intervalle: b.intervalle || 60,
        rotation: b.rotation, emom: null, prevu: 1,
      };
    }
    const repos = adj.repos ?? reposParDefaut(b.repos);
    return {
      ...base,
      mode: b.series ? 'series' : 'tours',
      prevu: adj.series || b.series || b.tours || 1,
      repos, reposTexte: adj.repos ? `${adj.repos} s` : reposTexte(b.repos),
      exercices: b.exercices.map((e) => {
        const a = adj.exercices[e.id] || {};
        return {
          id: e.id, nom: e.nom, carnet: e.carnet || null, reps: e.reps, unite: e.unite || '', detail: e.detail || '',
          mouvements: e.mouvements || null, suffixe: e.suffixe || '', schema: a.schema || e.schema || null,
          charge: a.charge || e.charge, chargePrevue: e.charge, raison: a.raison || null, regle: e.regle || null,
        };
      }),
    };
  });
  etat = { seanceId, debut: Date.now(), blocIndex: 0, blocs, repos: null };
  await sauver();
  return etat;
}

export async function afficher(ecran) {
  ecranEl = ecran;
  if (resume) { afficherResume(); return; }
  etat = await db.get('etat', 'seance');
  if (!etat) { aller('aujourdhui'); return; }
  garderEcranAllume();
  detecteur = null;
  rendre();
  tic = setInterval(majRepos, 200);
  document.addEventListener('visibilitychange', onVisible);
}

export function quitter() {
  if (tic) clearInterval(tic);
  tic = null;
  document.removeEventListener('visibilitychange', onVisible);
  libererEcran();
}

function onVisible() { if (document.visibilityState === 'visible') majRepos(); }

// ---------- Rendu ----------
function rendre() {
  vider(ecranEl);
  const s = seanceParId(etat.seanceId);
  const bloc = etat.blocs[etat.blocIndex];
  const page = h('div', { class: 'page page-seance' });
  const mb = modeBloc(bloc);

  page.append(h('header', { class: 'seance-entete' },
    h('button', { class: 'btn btn-icone', 'aria-label': 'Quitter la séance', onclick: quitterSeance }, '✕'),
    h('div', { class: 'seance-titre' },
      h('p', { class: 'seance-bloc-num' }, `Bloc ${etat.blocIndex + 1} sur ${etat.blocs.length}`),
      h('p', { class: 'seance-nom' }, libelleSeance(s))),
    h('button', { class: 'btn btn-icone', 'aria-label': 'Liste des blocs', onclick: listeBlocs }, '☰')));

  page.append(h('div', { class: 'points' }, etat.blocs.map((b, i) => h('span', {
    class: `point ${i < etat.blocIndex ? 'fait' : ''} ${i === etat.blocIndex ? 'courant' : ''}`,
  }))));

  page.append(h('div', { class: 'bloc-entete' },
    h('h1', { class: 'bloc-titre' }, bloc.titre.replace('Échauffement : ', 'Échauffement, ')),
    mb.mode
      ? h('button', { class: 'btn mode-bloc', 'aria-label': `Ouvrir le timer : ${mb.libelle}`, onclick: () => ouvrirTimer(bloc) },
        h('span', { class: 'ico', 'aria-hidden': 'true' }, mb.ico), mb.libelle)
      : h('p', { class: 'note' }, mb.libelle),
    bloc.note ? h('p', { class: 'bloc-note' }, bloc.note) : null));

  if (bloc.type === 'emom') page.append(...rendreEmom(bloc));
  else page.append(...rendreBlocSeries(bloc));

  ecranEl.append(page);
  if (etat.repos) ecranEl.append(rendreRepos());
}

function termine(bloc) { return bloc.faits.length >= bloc.prevu; }
const libelleSuivant = () => (etat.blocIndex === etat.blocs.length - 1 ? 'Terminer la séance' : 'Bloc suivant');

function rendreBlocSeries(bloc) {
  const corps = h('div', { class: 'bloc-corps' });
  const unite = bloc.mode === 'series' ? 'Série' : 'Tour';

  for (const ex of bloc.exercices) {
    const repsMax = ex.reps === 'max';
    const historiqueReps = repsMax ? bloc.faits.map((f) => f.reps[ex.id]).filter((x) => x != null) : [];
    const reps = ex.mouvements ? detailExercice(ex, ex.schema) : (repsMax ? null : (ex.detail && ex.reps === 1 && !ex.unite ? ex.detail : `${ex.reps} rep${ex.reps > 1 ? 's' : ''}${ex.unite || ''}`));
    corps.append(h('article', { class: 'exo' },
      h('div', { class: 'exo-ligne' },
        h('div', { class: 'exo-infos' },
          h('h2', { class: 'exo-nom' }, ex.nom),
          h('p', { class: 'exo-reps' }, repsMax ? [h('strong', {}, 'Max'), ' en gardant 1 à 2 reps en réserve'] : h('strong', {}, reps))),
        h('button', {
          class: `btn chip-charge ${ex.charge !== ex.chargePrevue ? 'modifiee' : ''}`,
          'aria-label': `Charge : ${libelleCharge(ex.charge)}. Modifier`,
          onclick: async () => {
            const c = await choisir(`Charge, ${ex.nom}`, prog().charges, ex.charge);
            if (c) { ex.charge = c; await sauver(); rendre(); }
          },
        }, h('span', { class: 'cloche', 'data-kg': ex.charge }, libelleCharge(ex.charge).replace('Poids du corps', 'PdC')))),
      ex.raison ? h('p', { class: 'suggestion' }, ex.raison) : null,
      repsMax && historiqueReps.length ? h('p', { class: 'exo-histo' }, `Reps : ${historiqueReps.join(', ')} (total ${historiqueReps.reduce((a, b) => a + Number(b), 0)})`) : null,
      termine(bloc) && (ex.charge !== 'pdc' || ex.regle) && ex.reps !== 'max' ? rendreRessenti(bloc, ex) : null));
  }

  const n = bloc.faits.length;
  const pied = h('div', { class: 'pied-bloc' },
    h('div', { class: 'compteur' },
      h('span', { class: 'compteur-valeur', 'aria-label': `${unite}s : ${n} sur ${bloc.prevu}` }, String(n), h('small', {}, ` / ${bloc.prevu} ${unite.toLowerCase()}s`)),
      h('span', { class: 'compteur-pastilles', 'aria-hidden': 'true' },
        Array.from({ length: Math.max(bloc.prevu, n) }, (_, i) => h('span', { class: `pastille ${i < n ? 'faite' : ''}` })))));
  const sec = h('div', { class: 'actions-secondaires' });
  if (!termine(bloc)) {
    pied.append(h('button', { class: 'btn btn-principal btn-geant btn-serie', onclick: () => serieFaite(bloc) },
      `${unite === 'Série' ? 'Série faite' : 'Tour fait'}`));
  } else {
    pied.append(h('button', { class: 'btn btn-principal btn-geant', onclick: blocSuivant }, libelleSuivant()));
    sec.append(h('button', { class: 'btn btn-lien', onclick: () => serieFaite(bloc) }, `${unite === 'Série' ? 'Une série' : 'Un tour'} de plus`));
  }
  if (n > 0) sec.append(h('button', { class: 'btn btn-lien', onclick: () => annuler(bloc) }, 'Annuler la dernière'));
  if (!termine(bloc)) sec.append(h('button', { class: 'btn btn-lien', onclick: () => passerBloc(bloc) }, bloc.facultatif ? 'Passer le défi' : 'Passer ce bloc'));
  pied.append(sec);
  return [corps, pied];
}

function rendreRessenti(bloc, ex) {
  const val = bloc.ressenti[ex.id] || null;
  const btn = (cle, libelle) => h('button', {
    class: `btn ressenti ${val === cle ? 'actif' : ''}`, 'data-r': cle,
    'aria-pressed': val === cle ? 'true' : 'false',
    onclick: async () => { bloc.ressenti[ex.id] = val === cle ? null : cle; await sauver(); rendre(); },
  }, libelle);
  return h('div', { class: 'ressenti-ligne' },
    btn('facile', 'Facile, 2 en réserve'),
    btn('dur', 'Dur'));
}

function rendreEmom(bloc) {
  const corps = h('div', { class: 'bloc-corps' });
  const pied = h('div', { class: 'pied-bloc' });
  if (!bloc.emom) {
    corps.append(h('ol', { class: 'rotation' }, bloc.rotation.map((r, i) => h('li', {},
      h('span', { class: 'rotation-min' }, `Min ${i + 1}`),
      h('span', { class: 'rotation-nom' }, r.nom, r.detail ? h('small', {}, `, ${r.detail}`) : null)))));
    corps.append(h('p', { class: 'note' }, `Ces ${bloc.rotation.length} minutes tournent ${Math.ceil(bloc.minutes / bloc.rotation.length)} fois.`));
    pied.append(h('button', { class: 'btn btn-principal btn-geant', onclick: () => lancerEmom(bloc) }, `Lancer l'EMOM`));
    pied.append(h('div', { class: 'actions-secondaires' },
      h('button', {
        class: 'btn btn-lien',
        onclick: async () => {
          const m = await pave('Minutes faites', { initial: bloc.minutes });
          if (m != null) { bloc.emom = { minutes: m, note: null }; bloc.faits = [{ t: Date.now(), reps: {} }]; await sauver(); rendre(); }
        },
      }, 'Saisir sans le timer'),
      h('button', { class: 'btn btn-lien', onclick: () => passerBloc(bloc) }, 'Passer ce bloc')));
  } else {
    corps.append(h('p', { class: 'emom-fait' }, `${bloc.emom.minutes} minutes faites`));
    corps.append(h('p', { class: 'etiquette' }, 'Ressenti sur 10'));
    corps.append(h('div', { class: 'grille-notes' }, Array.from({ length: 10 }, (_, i) => i + 1).map((n) => h('button', {
      class: `btn note-btn ${bloc.emom.note === n ? 'actif' : ''}`, 'aria-pressed': bloc.emom.note === n ? 'true' : 'false',
      onclick: async () => { bloc.emom.note = n; await sauver(); rendre(); },
    }, String(n)))));
    pied.append(h('button', { class: 'btn btn-principal btn-geant', onclick: blocSuivant }, libelleSuivant()));
    pied.append(h('div', { class: 'actions-secondaires' },
      h('button', { class: 'btn btn-lien', onclick: async () => { bloc.emom = null; bloc.faits = []; await sauver(); rendre(); } }, 'Refaire l’EMOM')));
  }
  return [corps, pied];
}

// Ouvre le timer réglé sur ce bloc (EMOM, For Time, repos…).
async function ouvrirTimer(bloc) {
  if (bloc.type === 'emom' && !bloc.emom) { lancerEmom(bloc); return; }
  const p = presetTimer(bloc);
  if (!p) return;
  await db.put('etat', p, 'timerPreset');
  aller('timer');
}

// ---------- Repos ----------
function rendreRepos() {
  const l = lire(etat.repos);
  const bloc = etat.blocs[etat.blocIndex];
  const suivant = termine(bloc) ? 'Bloc terminé' : `Prochain : ${bloc.mode === 'series' ? 'série' : 'tour'} ${bloc.faits.length + 1}/${bloc.prevu}`;
  return h('div', { class: 'repos-plein', id: 'repos' },
    h('p', { class: 'repos-titre' }, 'Repos'),
    h('div', { class: 'chiffres-geants', id: 'repos-chiffres' }, formatDuree(l.restant ?? 0)),
    h('p', { class: 'repos-suivant' }, suivant),
    h('div', { class: 'repos-actions' },
      h('button', { class: 'btn btn-secondaire btn-large', onclick: () => ajusterRepos(-15000) }, '−15 s'),
      h('button', { class: 'btn btn-secondaire btn-large', onclick: () => ajusterRepos(15000) }, '+15 s')),
    h('button', { class: 'btn btn-principal btn-geant', onclick: finRepos }, 'Passer le repos'));
}

async function ajusterRepos(delta) {
  if (!etat.repos) return;
  ajuster(etat.repos, delta);
  const bloc = etat.blocs[etat.blocIndex];
  bloc.repos = Math.max(15, (bloc.repos || 0) + delta / 1000);
  bloc.reposTexte = `${bloc.repos} s`;
  await sauver();
  majRepos();
}

function majRepos() {
  if (!etat || !etat.repos) return;
  const l = lire(etat.repos);
  if (!detecteur) detecteur = creerDetecteur();
  const sig = detecteur(l);
  for (const s of sig) {
    if (s.type === 'compte') { bip('court'); flash('compte', String(s.sec)); }
  }
  if (l.fini) {
    // Signal seulement si on n'a pas raté la fin de plus de 3 s (écran verrouillé…)
    const retard = l.ecouleTotal - l.debutSegment;
    if (retard < 3000) { bip('long'); flash('go', 'Go !'); }
    finRepos();
    return;
  }
  const el = document.getElementById('repos-chiffres');
  if (el) el.textContent = formatDuree(l.restant);
}

async function finRepos() {
  etat.repos = null;
  detecteur = null;
  await sauver();
  rendre();
}

// ---------- Actions ----------
async function serieFaite(bloc) {
  const reps = {};
  const tour = bloc.faits.length + 1;
  for (const ex of bloc.exercices) {
    if (ex.reps === 'max') {
      const derniers = bloc.faits.map((f) => f.reps[ex.id]).filter((x) => x != null);
      const n = await pave(`${ex.nom} : reps faites`, { sousTitre: `${bloc.mode === 'series' ? 'Série' : 'Tour'} ${tour}/${bloc.prevu}${derniers.length ? ` · précédent : ${derniers[derniers.length - 1]}` : ''}` });
      if (n == null) return;
      reps[ex.id] = n;
    } else {
      reps[ex.id] = typeof ex.reps === 'number' ? ex.reps : 1;
    }
  }
  bloc.faits.push({ t: Date.now(), reps });
  if (bloc.repos > 0) {
    etat.repos = nouvelEtat({ mode: 'repos', duree: bloc.repos, decompte: 0 });
    detecteur = null;
  }
  await sauver();
  rendre();
}

async function annuler(bloc) {
  bloc.faits.pop();
  etat.repos = null;
  await sauver();
  rendre();
}

async function passerBloc(bloc) {
  if (!(await confirmer(`Passer « ${bloc.titre} » ?`, { ok: 'Passer' }))) return;
  bloc.saute = true;
  await blocSuivant();
}

async function blocSuivant() {
  etat.repos = null;
  if (etat.blocIndex < etat.blocs.length - 1) {
    etat.blocIndex += 1;
    await sauver();
    rendre();
    ecranEl.scrollTop = 0;
    window.scrollTo(0, 0);
  } else {
    await terminerSeance();
  }
}

async function listeBlocs() {
  const choix = await fenetre((fermer) => h('div', { class: 'choix-liste' },
    etat.blocs.map((b, i) => h('button', { class: `btn choix ${i === etat.blocIndex ? 'actif' : ''}`, onclick: () => fermer(i) },
      `${i + 1}. ${b.titre}${termine(b) ? ' ✓' : ''}`)),
    h('button', { class: 'btn btn-danger', onclick: () => fermer('abandon') }, 'Abandonner la séance')), { titre: 'Blocs de la séance' });
  if (choix === 'abandon') {
    if (await confirmer('Abandonner la séance ? Rien ne sera enregistré.', { ok: 'Abandonner', danger: true })) {
      await db.del('etat', 'seance');
      etat = null;
      aller('aujourdhui');
    }
  } else if (typeof choix === 'number') {
    etat.blocIndex = choix;
    etat.repos = null;
    await sauver();
    rendre();
  }
}

async function quitterSeance() {
  await sauver();
  aller('aujourdhui');
}

async function lancerEmom(bloc) {
  const config = {
    mode: 'emom', intervalle: bloc.intervalle, tours: bloc.minutes, decompte: 10,
    exercices: bloc.rotation.map((r) => ({ nom: r.nom, detail: r.detail })),
  };
  const t = nouvelEtat(config);
  t.contexte = { seance: true, blocIndex: etat.blocIndex };
  await db.put('etat', t, 'timer');
  aller('timer');
}

// Appelée par le timer quand l'EMOM d'une séance est terminé ou arrêté.
export async function enregistrerEmom(blocIndex, minutes) {
  const e = await db.get('etat', 'seance');
  if (!e) return;
  const bloc = e.blocs[blocIndex];
  bloc.emom = { minutes, note: null };
  bloc.faits = [{ t: Date.now(), reps: {} }];
  e.blocIndex = blocIndex;
  await db.put('etat', e, 'seance');
}

async function terminerSeance() {
  const s = seanceParId(etat.seanceId);
  const cycleId = (await db.get('reglages', 'cycleId')) || 'cycle-1';
  const enreg = {
    cycleId, seanceId: s.id, semaine: s.semaine, jour: s.jour, titre: s.titre,
    debut: etat.debut, fin: Date.now(), statut: 'terminee',
    blocs: etat.blocs.map((b) => ({
      index: b.index, type: b.type, titre: b.titre, prevu: b.prevu, faits: b.faits, ressenti: b.ressenti, saute: b.saute,
      emom: b.emom || null,
      exercices: (b.exercices || []).map((e) => ({ id: e.id, nom: e.nom, carnet: e.carnet, charge: e.charge, reps: e.reps, unite: e.unite, schema: e.schema })),
    })),
  };
  await db.put('seances', enreg);
  await db.del('etat', 'seance');
  resume = enreg;
  etat = null;
  quitter();
  afficherResume();
}

function afficherResume() {
  const r = resume;
  vider(ecranEl);
  const s = seanceParId(r.seanceId);
  const lignes = [];
  for (const b of r.blocs) {
    if (b.type === 'echauffement') continue;
    if (b.saute) { lignes.push([b.titre, 'passé']); continue; }
    if (b.type === 'emom') { lignes.push([b.titre, b.emom ? `${b.emom.minutes} min${b.emom.note ? ` · ressenti ${b.emom.note}/10` : ''}` : '—']); continue; }
    const parts = [`${b.faits.length}/${b.prevu}`];
    for (const e of b.exercices) {
      if (e.reps === 'max') {
        const tot = b.faits.reduce((a, f) => a + (Number(f.reps[e.id]) || 0), 0);
        parts.push(`${e.nom} ${tot} reps`);
      } else if (e.charge !== 'pdc') {
        parts.push(`${e.nom} ${libelleCharge(e.charge)}${b.ressenti[e.id] ? ` (${b.ressenti[e.id]})` : ''}`);
      }
    }
    lignes.push([b.titre, parts.join(' · ')]);
  }
  ecranEl.append(h('div', { class: 'page' },
    h('p', { class: 'date ok' }, 'Séance terminée et enregistrée dans le carnet'),
    h('h1', { class: 'auj-titre' }, s.titre),
    h('p', { class: 'resume-duree' }, `${formatDuree(r.fin - r.debut)}`, h('span', { class: 'note' }, ' de séance')),
    h('ul', { class: 'resume-liste' }, lignes.map(([t, v]) => h('li', {}, h('strong', {}, t), h('span', {}, v)))),
    h('div', { class: 'pousse' }),
    h('button', { class: 'btn btn-principal btn-geant', onclick: () => { resume = null; aller('aujourdhui'); } }, "Retour à l'accueil"),
    h('button', { class: 'btn btn-secondaire btn-large', onclick: () => { resume = null; aller('carnet'); } }, 'Voir le carnet')));
}
