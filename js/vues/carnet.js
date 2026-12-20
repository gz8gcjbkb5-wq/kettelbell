// Carnet de suivi : exercices × semaines, rempli automatiquement, modifiable.
import { db } from '../db.js';
import { historique, prochaineSeance, prog, libelleCharge, kgCharge, nbSemaines } from '../programme.js';
import { totalReps } from '../progression.js';
import { h, vider, saisirTexte, telecharger } from '../ui.js';

let ecranEl = null;

export function calculerCellule(hist, ligne, semaine) {
  const sem = hist.filter((x) => x.semaine === semaine && x.statut === 'terminee');
  if (ligne.type === 'total') {
    const t = totalReps(hist.filter((x) => x.statut === 'terminee'), semaine, ligne.id);
    return t.series ? { texte: `${t.total}`, sous: `${t.series} séries`, valeur: t.total } : null;
  }
  if (ligne.type === 'emom') {
    for (const s of sem) {
      for (const b of s.blocs) {
        if (b.type === 'emom' && b.emom) {
          return { texte: `${b.emom.minutes} min${b.emom.note ? ` · ${b.emom.note}/10` : ''}`, valeur: b.emom.minutes, note: b.emom.note };
        }
      }
    }
    return null;
  }
  for (const s of sem) {
    for (const b of s.blocs) {
      if (b.saute) continue;
      const ex = b.exercices.find((e) => e.carnet === ligne.id);
      if (!ex) continue;
      const reps = ex.schema ? ex.schema.join('-') : (ex.reps !== 1 ? `${ex.reps}${ex.unite || ''}` : (ex.unite ? `1${ex.unite}` : ''));
      const ressenti = ex.id && b.ressenti && b.ressenti[ex.id];
      return {
        texte: `${libelleCharge(ex.charge)} × ${b.faits.length}/${b.prevu}`,
        sous: [reps, ressenti].filter(Boolean).join(' · '),
        valeur: kgCharge(ex.charge),
      };
    }
  }
  return null;
}

function valeurNumerique(cell, type) {
  if (!cell) return null;
  if (cell.valeur != null) return cell.valeur;
  const t = cell.texte || '';
  if (type === 'charge') {
    const m2 = t.match(/(\d+)\s*×\s*(\d+)\s*kg/);
    if (m2) return Number(m2[1]) * Number(m2[2]);
  }
  const m = t.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

export async function construireCarnet() {
  const hist = await historique();
  const modifs = Object.fromEntries(await db.allEntries('carnet_modifs'));
  const n = nbSemaines();
  const lignes = prog().carnet.map((l) => {
    const cellules = [];
    for (let s = 1; s <= n; s += 1) {
      const auto = calculerCellule(hist, l, s);
      const cle = `${l.id}|${s}`;
      const cell = modifs[cle] != null ? { texte: modifs[cle], manuel: true } : auto;
      cellules.push(cell);
    }
    const v1 = valeurNumerique(cellules[0], l.type);
    const vN = valeurNumerique(cellules[n - 1], l.type);
    let delta = null;
    if (v1 != null && vN != null) {
      const d = vN - v1;
      const unite = l.type === 'charge' ? ' kg' : l.type === 'emom' ? ' min' : ' reps';
      delta = d === 0 ? '=' : `${d > 0 ? '+' : ''}${d}${unite}`;
    }
    return { ligne: l, cellules, delta };
  });
  return { hist, lignes, n };
}

export async function afficher(ecran) {
  ecranEl = ecran;
  vider(ecran);
  const { hist, lignes, n } = await construireCarnet();
  const prochaine = prochaineSeance(hist);
  const semaineCourante = prochaine ? prochaine.semaine : n;

  const page = h('div', { class: 'page page-carnet' });
  page.append(h('header', { class: 'entete' }, h('h1', {}, 'Carnet')));

  // Règle des 10
  const termines = hist.filter((x) => x.statut === 'terminee');
  page.append(h('section', { class: 'carte' },
    h('h3', {}, `Règle des 10 · semaine ${semaineCourante}`),
    h('div', { class: 'regle10' }, prog().regleDes10.map((m) => {
      const t = totalReps(termines, semaineCourante, m);
      const nom = prog().carnet.find((l) => l.id === m)?.nom.replace(/ \(.*\)/, '') || m;
      const pct = Math.min(100, t.series * 10);
      return h('div', { class: `regle10-item ${t.series >= 10 ? 'ok' : ''}` },
        h('div', { class: 'regle10-tete' }, h('span', {}, nom), h('strong', {}, `${t.series}/10`)),
        h('div', { class: 'progression-piste' }, h('div', { class: 'progression-rempli', style: `width:${pct}%` })),
        h('small', {}, `${t.total} reps`));
    }))));

  // Tableau
  const table = h('table', { class: 'carnet' },
    h('thead', {}, h('tr', {},
      h('th', { class: 'col-exo', scope: 'col' }, 'Exercice'),
      Array.from({ length: n }, (_, i) => h('th', { scope: 'col', class: i + 1 === semaineCourante ? 'courante' : '' }, `S${i + 1}`)),
      h('th', { scope: 'col', class: 'col-delta' }, `S${n} vs S1`))),
    h('tbody', {}, lignes.map(({ ligne, cellules, delta }) => h('tr', {},
      h('th', { class: 'col-exo', scope: 'row' }, ligne.nom),
      cellules.map((c, i) => h('td', {},
        h('button', {
          class: `cellule ${c ? '' : 'vide'} ${c && c.manuel ? 'manuel' : ''}`,
          'aria-label': `${ligne.nom}, semaine ${i + 1} : ${c ? c.texte : 'vide'}. Modifier`,
          onclick: () => modifier(ligne, i + 1, c),
        }, c ? [h('span', {}, c.texte), c.sous ? h('small', {}, c.sous) : null] : '–'))),
      h('td', { class: `col-delta ${delta && delta.startsWith('+') ? 'positif' : ''}` }, delta || '')))));

  page.append(h('div', { class: 'carnet-scroll' }, table));
  page.append(h('p', { class: 'note' }, 'Touche une case pour la corriger à la main. Les cases en jaune ont été modifiées.'));
  page.append(h('button', { class: 'btn btn-secondaire btn-large', onclick: exporterCSV }, 'Exporter le carnet (CSV)'));
  ecran.append(page);
}

async function modifier(ligne, semaine, cell) {
  const r = await saisirTexte(`${ligne.nom} · S${semaine}`, cell ? cell.texte : '', {
    aide: 'Ex. « 20 kg × 5/5 », « 87 », « 24 min · 7/10 ».', effacer: true,
  });
  if (!r) return;
  const cle = `${ligne.id}|${semaine}`;
  if (r.effacer || r.valeur === '') await db.del('carnet_modifs', cle);
  else await db.put('carnet_modifs', r.valeur, cle);
  afficher(ecranEl);
}

export async function exporterCSV() {
  const { lignes, n } = await construireCarnet();
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const entete = ['Exercice', ...Array.from({ length: n }, (_, i) => `S${i + 1}`), `S${n} vs S1`];
  const rows = [entete.map(esc).join(';')];
  for (const { ligne, cellules, delta } of lignes) {
    rows.push([ligne.nom, ...cellules.map((c) => (c ? (c.sous ? `${c.texte} (${c.sous})` : c.texte) : '')), delta || ''].map(esc).join(';'));
  }
  const date = new Date().toISOString().slice(0, 10);
  await telecharger(`carnet-kettlebell-${date}.csv`, `\ufeff${rows.join('\r\n')}`, 'text/csv;charset=utf-8');
}
