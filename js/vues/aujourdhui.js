import { db } from '../db.js';
import { historique, prochaineSeance, libelleSeance, seanceParId, listeSeances, nbSemaines, prog, libelleCharge } from '../programme.js';
import { modeBloc } from '../blocs.js';
import { h, confirmer } from '../ui.js';
import { aller } from '../app.js';
import { demarrerSeance } from './seance.js';

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

function cloches(bloc) {
  const ids = [...new Set((bloc.exercices || []).map((e) => e.charge).filter((c) => c !== 'pdc'))];
  return h('span', { class: 'cloches' }, ids.map((c) => h('span', { class: 'cloche', 'data-kg': c }, libelleCharge(c).replace(' kg', ''))));
}

function grilleCycle(hist, prochaine) {
  const parId = Object.fromEntries(hist.map((x) => [x.seanceId, x.statut]));
  const seances = listeSeances();
  const lignes = [];
  for (let s = 1; s <= nbSemaines(); s += 1) {
    const sem = prog().semaines.find((x) => x.num === s);
    const cases = seances.filter((x) => x.semaine === s).map((x) => {
      const st = parId[x.id];
      const cls = st === 'terminee' ? 'faite' : st === 'passee' ? 'passee' : (prochaine && x.id === prochaine.id ? 'prochaine' : '');
      return h('span', { class: `case ${cls}`, title: `${libelleSeance(x)}${st ? ` (${st === 'terminee' ? 'faite' : 'passée'})` : ''}` });
    });
    lignes.push(
      h('span', { class: `cycle-sem ${prochaine && prochaine.semaine === s ? 'courante' : ''}` }, `S${s} ${sem.code.length <= 2 ? sem.code : ''}`.trim()),
      h('span', { class: 'cycle-cases' }, cases),
    );
  }
  const faites = hist.filter((x) => x.statut === 'terminee').length;
  return h('div', { class: 'cycle', role: 'img', 'aria-label': `${faites} séances faites sur ${seances.length}` },
    lignes,
    h('span', { class: 'cycle-legende' }, `${faites} séance${faites > 1 ? 's' : ''} faite${faites > 1 ? 's' : ''} sur ${seances.length}`));
}

export async function afficher(ecran) {
  const hist = await historique();
  const prochaine = prochaineSeance(hist);
  const enCours = await db.get('etat', 'seance');
  const joursPref = (await db.get('reglages', 'jours')) || [];
  const auj = new Date();
  const repos = joursPref.length > 0 && !joursPref.includes(auj.getDay());

  const page = h('div', { class: 'page page-aujourdhui' });
  page.append(h('p', { class: 'date' }, auj.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })));

  if (enCours) {
    const s = seanceParId(enCours.seanceId);
    page.append(
      h('div', {}, h('p', { class: 'auj-semaine' }, `Semaine ${s.semaine} · jour ${s.jour}`), h('h1', { class: 'auj-titre' }, s.titre)),
      h('div', { class: 'reprendre' },
        h('p', {}, `Séance commencée, bloc ${enCours.blocIndex + 1} sur ${enCours.blocs.length}.`),
        h('button', { class: 'btn btn-principal btn-geant', onclick: () => aller('seance') }, 'Reprendre la séance')),
      h('div', { class: 'pousse' }),
      grilleCycle(hist, prochaine));
  } else if (!prochaine) {
    page.append(
      h('h1', { class: 'auj-titre' }, 'Cycle terminé'),
      h('p', {}, 'Les 5 semaines sont faites. Compare ta semaine 5 à ta semaine 1 dans le carnet.'),
      grilleCycle(hist, null),
      h('div', { class: 'pousse' }),
      h('button', { class: 'btn btn-principal btn-geant', onclick: () => aller('carnet') }, 'Voir le carnet'),
      h('button', { class: 'btn btn-secondaire btn-large', onclick: () => aller('reglages') }, 'Démarrer un nouveau cycle'));
  } else {
    const echauf = prochaine.blocs.filter((b) => b.type === 'echauffement');
    const travail = prochaine.blocs.filter((b) => b.type !== 'echauffement');
    page.append(h('div', {},
      h('p', { class: 'auj-semaine' }, `Semaine ${prochaine.semaine} · jour ${prochaine.jour}${prochaine.code.length <= 2 ? ` · ${prochaine.code}` : ''}`),
      h('h1', { class: 'auj-titre' }, prochaine.titre)));
    if (repos) page.append(h('p', { class: 'repos-jour' }, `Jour de repos : le ${JOURS[auj.getDay()]} n'est pas dans tes jours. Tu peux quand même t'entraîner.`));
    page.append(h('ul', { class: 'plan', 'aria-label': 'Programme de la séance' },
      echauf.length ? h('li', { class: 'plan-echauffement' }, `Échauffement 8 min : ${echauf.map((b) => b.titre.replace('Échauffement : ', '')).join(', ')}`) : null,
      travail.map((b) => {
        const nom = b.type === 'emom' ? b.titre : (b.exercices || []).map((e) => e.nom).join(' · ');
        return h('li', {},
          h('span', { class: 'plan-nom' }, nom),
          h('span', { class: 'plan-mode' }, modeBloc(b).libelle),
          b.type === 'emom' ? h('span', { class: 'cloches' }) : cloches(b));
      })));
    page.append(grilleCycle(hist, prochaine), h('div', { class: 'pousse' }));
    page.append(
      h('button', {
        class: 'btn btn-principal btn-geant',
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
  }
  ecran.append(page);
}
