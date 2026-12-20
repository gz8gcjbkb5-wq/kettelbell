// Chargement et dépliage du programme (fichier data/programme.json, ou programme importé).
import { db } from './db.js';

let programme = null;
let seances = null;

export async function chargerProgramme() {
  const perso = await db.get('reglages', 'programme');
  if (perso) {
    programme = perso;
  } else {
    const rep = await fetch('./data/programme.json');
    programme = await rep.json();
  }
  seances = deplier(programme);
  return programme;
}

export function validerProgramme(p) {
  if (!p || !Array.isArray(p.semaines) || !p.gabarits || !Array.isArray(p.carnet)) {
    throw new Error('Programme invalide : il faut « semaines », « gabarits » et « carnet ».');
  }
  for (const s of p.semaines) {
    if (!p.gabarits[s.gabarit]) throw new Error(`Gabarit « ${s.gabarit} » introuvable pour la semaine ${s.num}.`);
  }
  deplier(p);
  return true;
}

function cloner(o) { return JSON.parse(JSON.stringify(o)); }

function deplier(p) {
  const liste = [];
  for (const sem of p.semaines) {
    for (const jourGab of p.gabarits[sem.gabarit]) {
      const blocs = [...cloner(p.echauffement || []), ...cloner(jourGab.blocs)];
      blocs.forEach((b, i) => { b.index = i; });
      liste.push({
        id: `s${sem.num}j${jourGab.jour}`,
        semaine: sem.num,
        code: sem.code,
        jour: jourGab.jour,
        titre: jourGab.titre,
        surcharge: !!sem.surcharge,
        reference: sem.reference || null,
        blocs,
      });
    }
  }
  return liste;
}

export const prog = () => programme;
export const listeSeances = () => seances;
export const seanceParId = (id) => seances.find((s) => s.id === id);
export const nbSemaines = () => programme.semaines.length;
export const parSemaine = () => programme.seancesParSemaine || 4;

export function libelleCharge(id) {
  const c = programme.charges.find((x) => x.id === id);
  return c ? c.label : id;
}
export function kgCharge(id) {
  const c = programme.charges.find((x) => x.id === id);
  return c ? c.kg : 0;
}

export function libelleSeance(s) {
  return `Semaine ${s.semaine} – Jour ${s.jour} : ${s.titre}`;
}

export function libelleReps(ex, schemaPerso) {
  if (ex.reps === 'max') return 'max';
  if (ex.mouvements) {
    const sch = schemaPerso || ex.schema;
    return ex.mouvements.map((m, i) => `${sch[i]} ${m}`).join(' + ');
  }
  if (ex.detail && ex.reps === 1 && !ex.unite) return ex.detail;
  return `${ex.reps}${ex.unite || ''}`;
}

export function detailExercice(ex, schemaPerso) {
  if (ex.mouvements) return `${libelleReps(ex, schemaPerso)} (${ex.suffixe})`;
  return ex.detail || '';
}

// Séances enregistrées pour le cycle en cours
export async function historique() {
  const cycle = (await db.get('reglages', 'cycleId')) || 'cycle-1';
  const toutes = await db.all('seances');
  return toutes.filter((s) => (s.cycleId || 'cycle-1') === cycle);
}

export function prochaineSeance(hist) {
  const faites = new Set(hist.map((h) => h.seanceId));
  return seances.find((s) => !faites.has(s.id)) || null;
}

export function progression(hist, prochaine) {
  const semaine = prochaine ? prochaine.semaine : nbSemaines();
  const faitesSemaine = hist.filter((h) => h.semaine === semaine).length;
  return { semaine, faitesSemaine, total: nbSemaines(), parSemaine: parSemaine() };
}
