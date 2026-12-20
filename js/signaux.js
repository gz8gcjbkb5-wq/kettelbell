// Bips (Web Audio), flash plein écran et Wake Lock.
let ctx = null;
let sonActif = true;

export function setSon(actif) { sonActif = actif; }

function debloquer() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    // Un son muet pour débloquer l'audio sur iOS
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.01);
  } catch (_) { /* pas d'audio */ }
}

export function initAudio() {
  const handler = () => debloquer();
  window.addEventListener('pointerdown', handler, { passive: true });
  window.addEventListener('touchend', handler, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  });
}

export function bip(type = 'court') {
  if (!sonActif || !ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime;
    const notes = type === 'long' ? [[1320, 0, 0.5]] : type === 'fin' ? [[880, 0, 0.25], [1320, 0.3, 0.25], [1760, 0.6, 0.6]] : [[880, 0, 0.15]];
    for (const [f, d, dur] of notes) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + d);
      o.stop(t0 + d + dur + 0.02);
    }
  } catch (_) { /* rien */ }
}

// Flash plein écran : couleur selon le type de signal.
export function flash(type = 'go', texte = '') {
  const el = document.getElementById('flash');
  if (!el) return;
  el.className = '';
  el.textContent = texte;
  el.style.fontSize = texte.length > 4 ? 'min(13vw, 72px)' : '';
  void el.offsetWidth; // relance l'animation
  el.className = `flash-${type} actif`;
  if (navigator.vibrate) navigator.vibrate(type === 'compte' ? 80 : 300);
}

// --- Wake Lock ---
let verrou = null;
let demandes = 0;

async function acquerir() {
  if (!('wakeLock' in navigator) || verrou || document.visibilityState !== 'visible') return;
  try {
    verrou = await navigator.wakeLock.request('screen');
    verrou.addEventListener('release', () => { verrou = null; });
  } catch (_) { verrou = null; }
}

export function garderEcranAllume() {
  demandes += 1;
  acquerir();
}

export function libererEcran() {
  demandes = Math.max(0, demandes - 1);
  if (demandes === 0 && verrou) { verrou.release().catch(() => {}); verrou = null; }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && demandes > 0) acquerir();
});

export const wakeLockDispo = () => 'wakeLock' in navigator;
