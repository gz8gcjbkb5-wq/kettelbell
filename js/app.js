import { chargerProgramme } from './programme.js';
import { demanderPersistance, db } from './db.js';
import { initAudio, setSon } from './signaux.js';
import { vider, h } from './ui.js';
import * as aujourdhui from './vues/aujourdhui.js';
import * as seance from './vues/seance.js';
import * as timer from './vues/timer.js';
import * as carnet from './vues/carnet.js';
import * as reglages from './vues/reglages.js';

const VUES = { aujourdhui, seance, timer, carnet, reglages };
let vueActive = null;

export function aller(route) {
  if (location.hash === `#/${route}`) router();
  else location.hash = `#/${route}`;
}

async function router() {
  const [nom, ...reste] = (location.hash.replace(/^#\//, '') || 'aujourdhui').split('/');
  const vue = VUES[nom] || aujourdhui;
  if (vueActive && vueActive.quitter) vueActive.quitter();
  vueActive = vue;
  const ecran = vider(document.getElementById('ecran'));
  document.body.dataset.vue = nom;
  document.querySelectorAll('#onglets a').forEach((a) => {
    a.classList.toggle('actif', a.dataset.onglet === nom);
    if (a.dataset.onglet === nom) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  try {
    await vue.afficher(ecran, reste);
  } catch (e) {
    console.error(e);
    ecran.append(h('div', { class: 'page' }, h('p', { class: 'erreur' }, `Erreur : ${e.message}`)));
  }
  ecran.scrollTop = 0;
}

async function demarrer() {
  initAudio();
  await chargerProgramme();
  const son = await db.get('reglages', 'son');
  setSon(son !== false);
  demanderPersistance();
  window.addEventListener('hashchange', router);
  await router();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW', e));
  }
}

demarrer();
