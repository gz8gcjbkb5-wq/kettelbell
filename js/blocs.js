// Ce que le timer doit afficher pour chaque bloc d'une séance.
// Fonctionne avec un bloc du programme ou un bloc de séance en cours.
import { MODES } from './moteur.js';

function repos(b) {
  if (typeof b.repos === 'number') return b.repos;
  if (Array.isArray(b.repos)) return b.repos[b.repos.length - 1];
  return 0;
}
function reposTexte(b) {
  if (b.reposTexte) return b.reposTexte;
  if (Array.isArray(b.repos)) return `${b.repos.join('-')} s`;
  return b.repos ? `${b.repos} s` : '';
}

export function modeBloc(b) {
  const nb = b.prevu || b.series || b.tours || 1;
  const unite = (b.mode === 'series' || b.series) ? 'série' : 'tour';
  const quoi = `${nb} ${unite}${nb > 1 ? 's' : ''}`;
  const choix = (b.timer && b.timer.mode)
    || (b.type === 'emom' ? 'emom' : (b.type === 'finisher' || b.type === 'defi') ? 'fortime' : b.type === 'echauffement' ? null : 'repos');
  switch (choix) {
    case 'emom': return { mode: 'emom', ico: '◷', libelle: `EMOM · ${b.minutes} min` };
    case 'fortime': return { mode: 'fortime', ico: '⏱', libelle: `For Time · ${quoi}${repos(b) ? ` · repos ${reposTexte(b)}` : ''}` };
    case 'amrap': return { mode: 'amrap', ico: '◷', libelle: `AMRAP · ${b.timer.duree / 60} min` };
    case 'intervalles': return { mode: 'intervalles', ico: '◷', libelle: `Intervalles · ${quoi}` };
    case 'repos': return { mode: 'repos', ico: '⏲', libelle: `${quoi} · repos ${reposTexte(b)}` };
    default: return { mode: null, ico: '·', libelle: `${quoi}, sans repos` };
  }
}

// Réglage du timer correspondant au bloc.
export function presetTimer(b) {
  const m = modeBloc(b);
  if (!m.mode) return null;
  const nb = b.prevu || b.series || b.tours || 1;
  const base = { mode: m.mode, titre: b.titre };
  switch (m.mode) {
    case 'emom':
      return { ...base, emom: { intervalle: b.intervalle || 60, tours: b.minutes, exercices: (b.rotation || []).map((r) => r.nom) } };
    case 'fortime':
      return { ...base, fortime: { cap: 0, exercice: (b.exercices || []).map((e) => e.nom).join(' + ') } };
    case 'amrap':
      return { ...base, amrap: { duree: b.timer.duree, exercice: (b.exercices || []).map((e) => e.nom).join(' + ') } };
    case 'intervalles':
      return { ...base, intervalles: { travail: b.timer.travail, repos: repos(b), tours: nb } };
    default:
      return { ...base, repos: { duree: repos(b) || 60 } };
  }
}

export { MODES };
