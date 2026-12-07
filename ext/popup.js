// Grab3D — popup : liste les modèles détectés, ouvre la page de conversion, gère les mises à jour.
import { ZIP_URL, REPO_URL } from './update.js';

const URL_RX = /\.(glb|gltf)(\?|#|$)/i;
const listEl = document.getElementById('list');

function fileName(url) {
  try {
    const u = new URL(url);
    return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || u.hostname);
  } catch { return url; }
}

async function scanPage(tabId) {
  // Rattrapage : modèles chargés avant l'installation ou pendant la mise en veille du service worker.
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      func: () => performance.getEntriesByType('resource').map((e) => e.name),
    });
    return res.flatMap((r) => r.result || []).filter((u) => URL_RX.test(u) && !u.startsWith('data:'));
  } catch { return []; }
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const seen = await chrome.runtime.sendMessage({ type: 'list', tabId: tab.id }).catch(() => []);
  const urls = [...new Set([...(seen || []).map((x) => x.url), ...(await scanPage(tab.id))])];

  if (!urls.length) {
    listEl.outerHTML = `<div class="empty">Aucun modèle 3D détecté pour l'instant.
      <ul><li>Ouvre la vue 3D du produit (bouton « Voir en 3D », « 3D », « AR »…).</li>
      <li>Puis rouvre cette fenêtre.</li>
      <li>Si rien n'apparaît, recharge la page puis rouvre la vue 3D.</li></ul></div>`;
    return;
  }

  for (const url of urls) {
    const li = document.createElement('li');
    const name = document.createElement('div');
    name.className = 'name';
    const b = document.createElement('b'); b.textContent = fileName(url);
    const s = document.createElement('span'); s.textContent = new URL(url).hostname; s.title = url;
    name.append(b, s);
    const btn = document.createElement('button');
    btn.textContent = 'Ouvrir';
    btn.onclick = () => {
      const q = new URLSearchParams({ src: url, title: tab.title || '' });
      chrome.tabs.create({ url: chrome.runtime.getURL('convert.html?' + q) });
    };
    li.append(name, btn);
    listEl.append(li);
  }
})();

// ---------- Mises à jour ----------
const majBox = document.getElementById('majBox');
const local = chrome.runtime.getManifest().version;

function showUpdate(info) {
  const ago = info?.checked ? new Date(info.checked).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '–';
  document.getElementById('ver').textContent = `Version ${local}` + (info?.error ? ' – vérification impossible' : info?.available ? '' : ' – à jour') + ` (vérifié ${ago})`;
  majBox.innerHTML = '';
  if (!info?.available || info.local !== local) return;
  const box = document.createElement('div');
  box.className = 'maj';
  box.innerHTML = `<b>Nouvelle version ${info.remote} disponible</b>
    <ol><li>Lance <code>mettre-a-jour.bat</code> dans le dossier de l'extension.</li>
    <li>Clique sur <b>Recharger l'extension</b>.</li></ol>`;
  const row = document.createElement('div'); row.className = 'row';
  const reload = document.createElement('button'); reload.className = 'orange'; reload.textContent = "Recharger l'extension";
  reload.onclick = () => chrome.runtime.reload();
  const news = document.createElement('button'); news.className = 'light'; news.textContent = 'Nouveautés';
  news.onclick = () => chrome.tabs.create({ url: REPO_URL + '/commits/main' });
  row.append(reload, news);
  const manual = document.createElement('div');
  manual.innerHTML = 'Sans le script : <a>télécharger le zip</a> et copier le contenu du dossier <code>ext</code> par-dessus.';
  manual.querySelector('a').onclick = () => chrome.tabs.create({ url: ZIP_URL });
  box.append(row, manual);
  majBox.append(box);
}

chrome.storage.local.get('update').then(({ update }) => showUpdate(update));
document.getElementById('check').onclick = async (e) => {
  e.target.textContent = 'Vérification…';
  const info = await chrome.runtime.sendMessage({ type: 'checkUpdate' });
  e.target.textContent = 'Vérifier les mises à jour';
  showUpdate(info);
};
