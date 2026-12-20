import { db } from '../db.js';
import { historique, prochaineSeance, progression, libelleSeance, prog, seanceParId } from '../programme.js';
import { h, confirmer, dateCourte } from '../ui.js';
import { aller } from '../app.js';
import { demarrerSeance } from './seance.js';

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const TYPES = { echauffement: 'Échauffement', principal: 'Principal', superset: 'Superset', complexe: 'Complexe', emom: 'EMOM', finisher: 'Finisher', defi: 'Défi' };

function barre(valeur, max, libelle) {
  const pct = Math.min(100, Math.round((valeur / max) * 100));
  return h('div', { class: 'progression' },
    h('div', { class: 'progression-libelle' }, h('span', {}, libelle), h('strong', {}, `${valeur} / ${max}`)),
    h('div', { class: 'progression-piste', role: 'progressbar', 'aria-valuenow': valeur, 'aria-valuemax': max },
      h('div', { class: 'progression-rempli', style: `width:${pct}%` })));
}

export async function afficher(ecran) {
  const hist = await historique();
  const prochaine = prochaineSeance(hist);
  const p = progression(hist, prochaine);
  const enCours = await db.get('etat', 'seance');
  const timerEnCours = await db.get('etat', 'timer');
  const dateDebut = await db.get('reglages', 'dateDebut');
  const joursPref = (await db.get('reglages', 'jours')) || [];
  const auj = new Date();
  const repos = joursPref.length > 0 && !joursPref.includes(auj.getDay());

  const page = h('div', { class: 'page' });
  page.append(h('header', { class: 'entete' },
    h('p', { class: 'surtitre' }, auj.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })),
    h('h1', {}, "Aujourd'hui")));

  if (enCours) {
    const s = seanceParId(enCours.seanceId);
    page.append(h('section', { class: 'carte carte-accent' },
      h('p', { class: 'surtitre' }, 'Séance en cours'),
      h('h2', {}, s ? libelleSeance(s) : enCours.seanceId),
      h('button', { class: 'btn btn-principal btn-geant', onclick: () => aller('seance') }, 'Reprendre la séance')));
  } else if (timerEnCours && !timerEnCours.finiA) {
    page.append(h('section', { class: 'carte carte-accent' },
      h('p', { class: 'surtitre' }, 'Timer en cours'),
      h('button', { class: 'btn btn-principal', onclick: () => aller('timer') }, 'Revenir au timer')));
  }

  if (!prochaine) {
    page.append(h('section', { class: 'carte' },
      h('h2', {}, 'Cycle terminé 🎉'),
      h('p', {}, 'Les 5 semaines sont faites. Compare ta semaine 5 à ta semaine 1 dans le carnet.'),
      h('div', { class: 'pile' },
        h('button', { class: 'btn btn-principal', onclick: () => aller('carnet') }, 'Voir le carnet'),
        h('button', { class: 'btn btn-secondaire', onclick: () => aller('reglages') }, 'Démarrer un nouveau cycle'))));
  } else if (!enCours) {
    const carte = h('section', { class: 'carte carte-seance' });
    if (repos) {
      carte.append(h('div', { class: 'repos-jour' },
        h('strong', {}, 'Jour de repos'),
        h('span', {}, ` Le ${JOURS[auj.getDay()]} n'est pas un de tes jours d'entraînement. Tu peux quand même faire ta séance.`)));
    }
    carte.append(
      h('p', { class: 'surtitre' }, `Prochaine séance · semaine ${prochaine.code}`),
      h('h2', { class: 'titre-seance' }, libelleSeance(prochaine)),
      h('ul', { class: 'apercu-blocs' },
        prochaine.blocs.map((b) => h('li', {},
          h('span', { class: `badge badge-${b.type}` }, TYPES[b.type] || b.type),
          h('span', {}, b.type === 'echauffement' ? b.titre.replace('Échauffement : ', '') : (b.exercices ? b.exercices.map((e) => e.nom).join(' · ') : b.titre))))),
      h('button', {
        class: `btn ${repos ? 'btn-secondaire' : 'btn-principal'} btn-geant`,
        onclick: async () => { await demarrerSeance(prochaine.id); aller('seance'); },
      }, 'Démarrer la séance'),
      h('button', {
        class: 'btn btn-lien',
        onclick: async () => {
          if (await confirmer(`Passer « ${libelleSeance(prochaine)} » ? Elle sera marquée comme sautée et tu passeras à la suivante.`, { ok: 'Passer' })) {
            const cycleId = (await db.get('reglages', 'cycleId')) || 'cycle-1';
            await db.put('seances', { cycleId, seanceId: prochaine.id, semaine: prochaine.semaine, jour: prochaine.jour, titre: prochaine.titre, debut: Date.now(), fin: Date.now(), statut: 'passee', blocs: [] });
            aller('aujourdhui');
          }
        },
      }, 'Passer cette séance'));
    page.append(carte);
  }

  page.append(h('section', { class: 'carte' },
    h('h3', {}, 'Progression'),
    barre(p.semaine, p.total, `Semaine ${p.semaine} sur ${p.total}`),
    barre(p.faitesSemaine, p.parSemaine, 'Séances faites cette semaine'),
    dateDebut ? h('p', { class: 'note' }, `Cycle commencé le ${dateCourte(dateDebut)} · ${prog().nom}`) : h('p', { class: 'note' }, 'Astuce : règle ta date de début et tes jours dans Réglages.')));

  page.append(h('button', { class: 'btn btn-secondaire btn-large', onclick: () => aller('timer') }, 'Ouvrir le timer'));
  ecran.append(page);
}
