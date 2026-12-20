// Moteur de minuteur basé sur des horodatages : le temps reste exact même si
// l'écran se verrouille ou si l'appli passe en arrière-plan.

export const MODES = {
  emom: 'EMOM',
  amrap: 'AMRAP',
  fortime: 'For Time',
  intervalles: 'Intervalles',
  repos: 'Repos',
};

export function construireSegments(cfg) {
  const segs = [];
  const dec = cfg.decompte ?? 10;
  if (dec > 0) segs.push({ type: 'decompte', label: 'Prêt ?', duree: dec * 1000 });
  switch (cfg.mode) {
    case 'emom': {
      const ex = (cfg.exercices && cfg.exercices.length) ? cfg.exercices : [''];
      for (let i = 0; i < cfg.tours; i += 1) {
        const e = ex[i % ex.length];
        const nom = typeof e === 'string' ? e : e.nom;
        const detail = typeof e === 'string' ? '' : (e.detail || '');
        segs.push({ type: 'travail', label: nom || `Minute ${i + 1}`, detail, tour: i + 1, duree: cfg.intervalle * 1000 });
      }
      break;
    }
    case 'amrap':
      segs.push({ type: 'travail', label: cfg.exercice || 'AMRAP', duree: cfg.duree * 1000 });
      break;
    case 'fortime':
      segs.push({ type: 'travail', label: cfg.exercice || 'For Time', duree: cfg.cap ? cfg.cap * 1000 : null, montant: true });
      break;
    case 'intervalles':
      for (let i = 0; i < cfg.tours; i += 1) {
        segs.push({ type: 'travail', label: 'Travail', tour: i + 1, duree: cfg.travail * 1000 });
        if (cfg.repos > 0 && i < cfg.tours - 1) segs.push({ type: 'repos', label: 'Repos', tour: i + 1, duree: cfg.repos * 1000 });
      }
      break;
    case 'repos':
    default:
      segs.push({ type: 'repos', label: cfg.label || 'Repos', duree: cfg.duree * 1000 });
  }
  return segs;
}

export function nouvelEtat(config, maintenant = Date.now()) {
  return { config, debut: maintenant, pauseDebut: null, pauseCumul: 0, finiA: null, tours: 0 };
}

export function ecoule(etat, maintenant = Date.now()) {
  const ref = etat.finiA ?? etat.pauseDebut ?? maintenant;
  return Math.max(0, ref - etat.debut - etat.pauseCumul);
}

export function pause(etat, maintenant = Date.now()) {
  if (!etat.pauseDebut && !etat.finiA) etat.pauseDebut = maintenant;
  return etat;
}

export function reprendre(etat, maintenant = Date.now()) {
  if (etat.pauseDebut) {
    etat.pauseCumul += maintenant - etat.pauseDebut;
    etat.pauseDebut = null;
  }
  return etat;
}

export function terminer(etat, maintenant = Date.now()) {
  if (!etat.finiA) {
    reprendre(etat, maintenant);
    etat.finiA = maintenant;
  }
  return etat;
}

// Ajoute (ou retire) du temps au segment en cours (utile pour +15 s / −15 s).
export function ajuster(etat, deltaMs, maintenant = Date.now()) {
  const l = lire(etat, maintenant);
  if (!l.segment || l.segment.duree == null || l.fini) return etat;
  const aj = { ...(etat.config.ajouts || {}) };
  const voulu = Math.max(l.segment.duree + deltaMs, l.ecouleSegment + 1000);
  aj[l.index] = (aj[l.index] || 0) + (voulu - l.segment.duree);
  etat.config.ajouts = aj;
  return etat;
}

export function segmentsAvecAjouts(cfg) {
  const segs = construireSegments(cfg);
  const aj = cfg.ajouts || {};
  return segs.map((s, i) => (aj[i] && s.duree != null ? { ...s, duree: Math.max(1000, s.duree + aj[i]) } : s));
}

// État instantané : segment en cours, temps restant, etc.
export function lire(etat, maintenant = Date.now()) {
  const segs = segmentsAvecAjouts(etat.config);
  const t = ecoule(etat, maintenant);
  let cumul = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i];
    if (s.duree == null || t < cumul + s.duree) {
      const dansSeg = t - cumul;
      return {
        index: i, segment: s, segments: segs, ecouleTotal: t, ecouleSegment: dansSeg,
        restant: s.duree == null ? null : s.duree - dansSeg,
        fini: !!etat.finiA, enPause: !!etat.pauseDebut, debutSegment: cumul,
      };
    }
    cumul += s.duree;
  }
  const dernier = segs[segs.length - 1];
  return {
    index: segs.length, segment: null, segments: segs, ecouleTotal: t, ecouleSegment: 0,
    restant: 0, fini: true, enPause: false, debutSegment: cumul, dernier,
  };
}

// Durée de travail effective (hors décompte), utile pour enregistrer un EMOM.
export function dureeTravail(etat, maintenant = Date.now()) {
  const segs = segmentsAvecAjouts(etat.config);
  const dec = segs[0] && segs[0].type === 'decompte' ? segs[0].duree : 0;
  return Math.max(0, ecoule(etat, maintenant) - dec);
}

// Détecteur de signaux : renvoie les signaux à émettre depuis la dernière lecture.
export function creerDetecteur() {
  let dernierIndex = null;
  let dernierSec = null;
  return function detecter(l) {
    const sig = [];
    if (dernierIndex === null) { dernierIndex = l.index; dernierSec = l.restant == null ? null : Math.ceil(l.restant / 1000); return sig; }
    if (l.index !== dernierIndex) {
      // Changement de segment : on ne signale que si on vient juste d'y entrer
      if (l.ecouleSegment < 2000 || l.fini) {
        if (l.fini) sig.push({ type: 'fin' });
        else sig.push({ type: 'changement', segment: l.segment });
      }
      dernierIndex = l.index;
      dernierSec = l.restant == null ? null : Math.ceil(l.restant / 1000);
      return sig;
    }
    if (l.restant != null && !l.fini) {
      const sec = Math.ceil(l.restant / 1000);
      if (sec !== dernierSec && sec >= 1 && sec <= 3 && dernierSec === sec + 1) sig.push({ type: 'compte', sec });
      dernierSec = sec;
    }
    return sig;
  };
}
