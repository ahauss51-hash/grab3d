// Grab3D — surveille le réseau et mémorise, par onglet, les modèles glTF/GLB chargés.
// Vérifie aussi régulièrement si une nouvelle version est disponible sur GitHub.
import { checkUpdate } from './update.js';

const URL_RX = /\.(glb|gltf)(\?|#|$)/i;
const CT_RX = /model\/gltf/i;

let queue = Promise.resolve();
const update = (fn) => (queue = queue.then(async () => {
  const { models = {} } = await chrome.storage.session.get('models');
  fn(models);
  await chrome.storage.session.set({ models });
  return models;
}).catch(console.error));

let updateAvailable = false;
function badge(tabId, n) {
  const color = n ? '#1e40af' : '#ea580c';
  chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
  chrome.action.setBadgeText({ tabId, text: n ? String(n) : (updateAvailable ? 'MAJ' : '') }).catch(() => {});
}

// ---------- Mises à jour ----------
async function refreshUpdate() {
  const info = await checkUpdate();
  updateAvailable = info.available;
  chrome.action.setBadgeBackgroundColor({ color: '#ea580c' });
  chrome.action.setBadgeText({ text: updateAvailable ? 'MAJ' : '' });
  return info;
}
chrome.storage.local.get('update').then(({ update }) => { updateAvailable = !!update?.available && update.local === chrome.runtime.getManifest().version; });
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('maj', { periodInMinutes: 360 }); refreshUpdate(); });
chrome.runtime.onStartup.addListener(() => refreshUpdate());
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'maj') refreshUpdate(); });

// Nouvelle page dans l'onglet → on repart de zéro.
chrome.webRequest.onBeforeRequest.addListener((d) => {
  if (d.tabId < 0) return;
  update((m) => { delete m[d.tabId]; });
  badge(d.tabId, 0);
}, { urls: ['<all_urls>'], types: ['main_frame'] });

chrome.webRequest.onCompleted.addListener((d) => {
  if (d.tabId < 0 || d.statusCode >= 400 || d.url.startsWith('data:')) return;
  const ct = (d.responseHeaders || []).find((h) => h.name.toLowerCase() === 'content-type')?.value || '';
  if (!URL_RX.test(d.url) && !CT_RX.test(ct)) return;
  update((m) => {
    const list = (m[d.tabId] ||= []);
    if (!list.some((x) => x.url === d.url)) list.push({ url: d.url, type: ct, time: Date.now() });
    badge(d.tabId, list.length);
  });
}, { urls: ['<all_urls>'] }, ['responseHeaders']);

chrome.tabs.onRemoved.addListener((tabId) => update((m) => { delete m[tabId]; }));

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'checkUpdate') { refreshUpdate().then(reply); return true; }
  if (msg?.type === 'list') {
    update(() => {}).then((m) => reply((m && m[msg.tabId]) || []));
    return true;
  }
});
