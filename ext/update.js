// Grab3D — vérification des mises à jour depuis GitHub (dépôt public).
export const REPO = 'ahauss51-hash/grab3d';
export const REMOTE_MANIFEST = `https://raw.githubusercontent.com/${REPO}/main/ext/manifest.json`;
export const ZIP_URL = `https://github.com/${REPO}/archive/refs/heads/main.zip`;
export const REPO_URL = `https://github.com/${REPO}`;

const parse = (v) => String(v).split('.').map((x) => parseInt(x, 10) || 0);
export function isNewer(remote, local) {
  const a = parse(remote), b = parse(local);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

/** Interroge GitHub et mémorise le résultat. Retourne { local, remote, available, checked, error? }. */
export async function checkUpdate() {
  const local = chrome.runtime.getManifest().version;
  let info;
  try {
    const res = await fetch(REMOTE_MANIFEST + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const remote = (await res.json()).version;
    info = { local, remote, available: isNewer(remote, local), checked: Date.now() };
  } catch (e) {
    info = { local, remote: null, available: false, checked: Date.now(), error: String(e.message || e) };
  }
  await chrome.storage.local.set({ update: info });
  return info;
}
