// Règles de surcharge pour les semaines A+ et B+, à partir des semaines de référence.
import { libelleCharge, libelleReps } from './programme.js';

function blocRef(hist, seance, bloc) {
  const ref = hist.find((h) => h.semaine === seance.reference && h.jour === seance.jour && h.statut === 'terminee');
  if (!ref) return null;
  return ref.blocs.find((b) => b.index === bloc.index) || null;
}

function exRef(bRef, exId) {
  if (!bRef) return null;
  const e = bRef.exercices.find((x) => x.id === exId);
  if (!e) return null;
  return { ...e, ressenti: (bRef.ressenti || {})[exId] || null, faits: bRef.faits.length, prevu: bRef.prevu };
}

function chargeSuivante(echelle, actuelle) {
  const i = echelle.indexOf(actuelle);
  if (i < 0 || i === echelle.length - 1) return null;
  return echelle[i + 1];
}

export function totalReps(hist, semaine, mouvement) {
  let total = 0;
  let series = 0;
  for (const h of hist) {
    if (h.semaine !== semaine) continue;
    for (const b of h.blocs) {
      for (const ex of b.exercices) {
        if (ex.carnet !== mouvement) continue;
        for (const f of b.faits) {
          if (f.reps && f.reps[ex.id] != null) { total += Number(f.reps[ex.id]) || 0; series += 1; }
        }
      }
    }
  }
  return { total, series };
}

// Retourne les ajustements d'un bloc : { series, repos, minutes, note, exercices: { id: {charge, schema, raison, objectif} } }
export function ajustementsBloc(hist, seance, bloc) {
  const adj = { exercices: {} };
  if (!seance.surcharge) return adj;
  const bRef = blocRef(hist, seance, bloc);
  const sRef = `S${seance.reference}`;

  if (bloc.type === 'emom' && bloc.plus) {
    if (bloc.plus.minutes) adj.minutes = bloc.plus.minutes;
    if (bloc.plus.note) adj.note = bloc.plus.note;
    return adj;
  }

  for (const ex of bloc.exercices) {
    if (!ex.regle) continue;
    const r = exRef(bRef, ex.id);
    const a = {};
    const facile = r && r.ressenti === 'facile';
    const chargeRef = r ? r.charge : ex.charge;

    switch (ex.regle) {
      case 'principal': {
        const complet = r && r.faits >= r.prevu;
        const sup = chargeSuivante(ex.echelle, chargeRef);
        if (!r) {
          a.raison = `Pas de données en ${sRef} : charge prévue.`;
        } else if (complet && facile && sup) {
          a.charge = sup;
          a.raison = `${sRef} : ${r.faits}/${r.prevu} séries faciles à ${libelleCharge(chargeRef)} → charge au-dessus.`;
        } else {
          a.charge = chargeRef;
          adj.series = (bloc.series || 5) + 1;
          a.raison = `${sRef} : ${r.faits}/${r.prevu} séries à ${libelleCharge(chargeRef)}${r.ressenti === 'dur' ? ', dur' : ''} → ${adj.series} séries.`;
        }
        break;
      }
      case 'kb_facile':
      case 'mobilite': {
        const sup = chargeSuivante(ex.echelle, chargeRef);
        if (!r) {
          a.raison = `Pas de données en ${sRef}.`;
        } else if (facile && sup) {
          a.charge = sup;
          a.raison = ex.regle === 'mobilite'
            ? `Facile en ${sRef}. Amplitude complète d'abord, puis ${libelleCharge(sup)}.`
            : `Facile en ${sRef} → ${libelleCharge(sup)}.`;
        } else {
          a.charge = chargeRef;
          a.raison = ex.regle === 'mobilite' ? `Travaille l'amplitude à ${libelleCharge(chargeRef)}.` : `Même charge qu'en ${sRef}.`;
        }
        break;
      }
      case 'calisthenie': {
        const ref = totalReps(hist, seance.reference, ex.carnet);
        const now = totalReps(hist, seance.semaine, ex.carnet);
        a.objectif = { ref: ref.total, fait: now.total };
        a.raison = ref.total
          ? `Objectif semaine : battre ${ref.total} reps (${sRef}). Déjà fait : ${now.total}.`
          : `Objectif : 10 séries cette semaine.`;
        break;
      }
      case 'complexe_1bras': {
        if (r && facile) {
          a.charge = '24';
          a.raison = `20 kg facile en ${sRef} → 24 kg.`;
        } else {
          a.charge = chargeRef;
          a.schema = ex.schemaPlus;
          a.raison = `${sRef}${r && r.ressenti === 'dur' ? ' dur' : ''} → +1 rep par exercice (${libelleReps(ex, ex.schemaPlus)}).`;
        }
        break;
      }
      case 'complexe_2mains': {
        a.schema = ex.schemaPlus;
        a.charge = chargeRef;
        if (r && facile) {
          adj.repos = 60;
          a.raison = `+1 rep par exercice et repos réduit à 60 s (facile en ${sRef}).`;
        } else {
          a.raison = `+1 rep par exercice (${ex.schemaPlus.join('-')}).`;
        }
        break;
      }
      default: break;
    }
    adj.exercices[ex.id] = a;
  }
  return adj;
}
