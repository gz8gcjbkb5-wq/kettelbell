import { db, exporterTout, importerTout } from '../db.js';
import { prog, chargerProgramme, validerProgramme, listeSeances } from '../programme.js';
import { h, vider, confirmer, toast, telecharger } from '../ui.js';
import { setSon, bip, flash, wakeLockDispo } from '../signaux.js';
import { exporterCSV } from './carnet.js';

const JOURS = [[1, 'L', 'lundi'], [2, 'M', 'mardi'], [3, 'M', 'mercredi'], [4, 'J', 'jeudi'], [5, 'V', 'vendredi'], [6, 'S', 'samedi'], [0, 'D', 'dimanche']];
export const VERSION_APP = '1.0.0';

let ecranEl = null;

function lireFichier(accept) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: 'display:none' });
    input.addEventListener('change', () => {
      const f = input.files[0];
      input.remove();
      if (!f) return resolve(null);
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsText(f);
    });
    document.body.append(input);
    input.click();
  });
}

export async function afficher(ecran) {
  ecranEl = ecran;
  vider(ecran);
  const dateDebut = (await db.get('reglages', 'dateDebut')) || '';
  const jours = (await db.get('reglages', 'jours')) || [];
  const son = (await db.get('reglages', 'son')) !== false;
  const perso = !!(await db.get('reglages', 'programme'));

  const page = h('div', { class: 'page' });
  page.append(h('header', { class: 'entete' }, h('h1', {}, 'Réglages')));

  page.append(h('section', { class: 'carte' },
    h('h3', {}, 'Programme'),
    h('label', { class: 'etiquette', for: 'date-debut' }, 'Date de début du cycle'),
    h('input', {
      class: 'champ', id: 'date-debut', type: 'date', value: dateDebut,
      onchange: async (e) => { await db.put('reglages', e.target.value, 'dateDebut'); toast('Date enregistrée'); },
    }),
    h('p', { class: 'etiquette' }, 'Jours d’entraînement préférés (facultatif)'),
    h('div', { class: 'jours' }, JOURS.map(([n, l, nom]) => h('button', {
      class: `btn jour ${jours.includes(n) ? 'actif' : ''}`,
      'aria-pressed': jours.includes(n) ? 'true' : 'false', 'aria-label': nom,
      onclick: async () => {
        const i = jours.indexOf(n);
        if (i >= 0) jours.splice(i, 1); else jours.push(n);
        await db.put('reglages', jours, 'jours');
        afficher(ecranEl);
      },
    }, l))),
    h('p', { class: 'note' }, 'Les autres jours, l’accueil affiche « jour de repos ». Le programme avance toujours dans l’ordre des séances.')));

  page.append(h('section', { class: 'carte' },
    h('h3', {}, 'Signaux'),
    h('div', { class: 'ligne-option' },
      h('span', {}, 'Bips sonores'),
      h('button', {
        class: `btn interrupteur ${son ? 'actif' : ''}`, 'aria-pressed': son ? 'true' : 'false',
        onclick: async () => { await db.put('reglages', !son, 'son'); setSon(!son); afficher(ecranEl); },
      }, son ? 'Activés' : 'Coupés')),
    h('button', { class: 'btn btn-secondaire', onclick: () => { bip('long'); flash('go', 'Test'); } }, 'Tester le bip et le flash'),
    h('p', { class: 'note' }, `Si le téléphone est en silencieux, le flash plein écran prend le relais. Écran toujours allumé pendant les séances : ${wakeLockDispo() ? 'disponible' : 'non disponible sur ce navigateur'}.`)));

  page.append(h('section', { class: 'carte' },
    h('h3', {}, 'Sauvegardes'),
    h('div', { class: 'pile' },
      h('button', {
        class: 'btn btn-secondaire',
        onclick: async () => {
          const data = await exporterTout();
          await telecharger(`kettlebell-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
        },
      }, 'Exporter une sauvegarde (JSON)'),
      h('button', {
        class: 'btn btn-secondaire',
        onclick: async () => {
          const txt = await lireFichier('application/json,.json');
          if (!txt) return;
          try {
            const data = JSON.parse(txt);
            if (!(await confirmer('Importer cette sauvegarde ? Elle remplacera toutes les données actuelles.', { ok: 'Importer', danger: true }))) return;
            await importerTout(data);
            await chargerProgramme();
            toast('Sauvegarde importée');
            afficher(ecranEl);
          } catch (e) { toast(`Import impossible : ${e.message}`); }
        },
      }, 'Importer une sauvegarde'),
      h('button', { class: 'btn btn-secondaire', onclick: exporterCSV }, 'Exporter le carnet (CSV)'))));

  page.append(h('section', { class: 'carte' },
    h('h3', {}, 'Cycle'),
    h('p', {}, `${prog().nom} · ${listeSeances().length} séances${perso ? ' (programme importé)' : ''}`),
    h('div', { class: 'pile' },
      h('button', {
        class: 'btn btn-secondaire',
        onclick: async () => {
          if (!(await confirmer('Démarrer un nouveau cycle ? Le carnet repart de zéro. Pense à exporter une sauvegarde avant.', { ok: 'Nouveau cycle', danger: true }))) return;
          await db.put('reglages', `cycle-${Date.now()}`, 'cycleId');
          await db.clear('carnet_modifs');
          await db.del('etat', 'seance');
          await db.put('reglages', new Date().toISOString().slice(0, 10), 'dateDebut');
          toast('Nouveau cycle démarré');
          afficher(ecranEl);
        },
      }, 'Démarrer un nouveau cycle'),
      h('button', {
        class: 'btn btn-secondaire',
        onclick: async () => {
          const txt = await lireFichier('application/json,.json');
          if (!txt) return;
          try {
            const p = JSON.parse(txt);
            validerProgramme(p);
            await db.put('reglages', p, 'programme');
            await chargerProgramme();
            toast(`Programme « ${p.nom} » chargé`);
            afficher(ecranEl);
          } catch (e) { toast(e.message); }
        },
      }, 'Charger un autre programme (JSON)'),
      perso ? h('button', {
        class: 'btn btn-lien',
        onclick: async () => { await db.del('reglages', 'programme'); await chargerProgramme(); afficher(ecranEl); },
      }, 'Revenir au programme d’origine') : null)));

  page.append(h('p', { class: 'note centre' }, `Version ${VERSION_APP} · données stockées uniquement sur ce téléphone`));
  ecran.append(page);
}
