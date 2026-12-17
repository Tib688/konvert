// Comptes Konvert (Firebase Auth + Firestore, par leurs adresses web, sans SDK).
// On se connecte une seule fois : le jeton de connexion est gardé chiffré sur l'appareil
// (account.bin), et renouvelé tout seul à chaque lancement, même après une mise à jour.
const fs = require('fs');
const path = require('path');
const { safeStorage } = require('electron');
// KONVERT_FIREBASE=clé:projet sert aux tests avec un faux serveur local
const config = process.env.KONVERT_FIREBASE_JSON ? JSON.parse(process.env.KONVERT_FIREBASE_JSON)
  : process.env.KONVERT_FIREBASE
  ? { apiKey: process.env.KONVERT_FIREBASE.split(':')[0], projectId: process.env.KONVERT_FIREBASE.split(':')[1] }
  : require('./account-config');

const AUTH = process.env.KONVERT_AUTH_URL || 'https://identitytoolkit.googleapis.com/v1';
const TOKEN = process.env.KONVERT_TOKEN_URL || 'https://securetoken.googleapis.com/v1';
const STORE = process.env.KONVERT_STORE_URL || 'https://firestore.googleapis.com/v1';
const MIN_AGE = 13;

let file = null;
let session = null; // { uid, email, refreshToken, profile }
let idToken = null;
let idExpires = 0;

const enabled = () => !!(config.apiKey && config.projectId);
const docPath = (p) => `projects/${config.projectId}/databases/(default)/documents/${p}`;
const fail = (message, code) => Object.assign(new Error(message), { code });

/* ---------- Enregistrement chiffré sur l'appareil ---------- */

let loaded = false;
function init(dataDir) {
  file = path.join(dataDir, 'account.bin');
}
// Lu au premier besoin : le déchiffrement n'est possible qu'une fois l'app prête
function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = fs.readFileSync(file);
    const text = raw[0] === 0x45 /* E */ ? safeStorage.decryptString(raw.subarray(1)) : raw.subarray(1).toString('utf8');
    const s = JSON.parse(text);
    if (s && s.uid && s.refreshToken) session = s;
  } catch { session = null; }
}
function persist() {
  if (!session) return fs.rmSync(file, { force: true });
  const text = JSON.stringify(session);
  const data = safeStorage.isEncryptionAvailable()
    ? Buffer.concat([Buffer.from('E'), safeStorage.encryptString(text)])
    : Buffer.concat([Buffer.from('P'), Buffer.from(text)]);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, data, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/* ---------- Appels réseau ---------- */

const MESSAGES = {
  EMAIL_EXISTS: 'Un compte existe déjà avec ce mail. Connecte-toi plutôt.',
  INVALID_EMAIL: 'Ce mail n’a pas l’air valide',
  INVALID_LOGIN_CREDENTIALS: 'Mail ou mot de passe incorrect',
  INVALID_PASSWORD: 'Mail ou mot de passe incorrect',
  EMAIL_NOT_FOUND: 'Mail ou mot de passe incorrect',
  USER_DISABLED: 'Ce compte a été désactivé',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Trop d’essais. Attends quelques minutes et réessaie.',
  WEAK_PASSWORD: 'Mot de passe trop faible : au moins 8 caractères',
  OPERATION_NOT_ALLOWED: 'Les comptes ne sont pas encore ouverts. Réessaie plus tard.',
};
async function call(url, { body, form, token, method } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method: method || (body || form ? 'POST' : 'GET'),
      headers: { ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: form ? new URLSearchParams(form).toString() : body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw fail('Pas de connexion Internet. Vérifie ta connexion et réessaie.', 'OFFLINE');
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  // Firebase Auth met le code dans le message (« EMAIL_EXISTS »), Firestore dans le statut
  const err = typeof data.error === 'object' ? data.error : { message: data.error };
  const code = /^[A-Z_]{4,}/.exec(err.message || '')?.[0] || err.status || String(res.status);
  throw fail(MESSAGES[code] || 'Le serveur des comptes ne répond pas. Réessaie dans un moment.', code);
}
const auth = (action, body) => call(`${AUTH}/accounts:${action}?key=${config.apiKey}`, { body });

function useTokens({ idToken: id, id_token, expiresIn, expires_in, refreshToken, refresh_token }) {
  idToken = id || id_token;
  idExpires = Date.now() + (Number(expiresIn || expires_in || 3600) - 60) * 1000;
  if (session && (refreshToken || refresh_token)) session.refreshToken = refreshToken || refresh_token;
}
// Jeton valable une heure, redemandé avec le jeton de l'appareil
async function token() {
  if (idToken && Date.now() < idExpires) return idToken;
  if (!session) throw fail('Tu n’es pas connecté', 'SIGNED_OUT');
  try {
    useTokens(await call(`${TOKEN}/token?key=${config.apiKey}`, { form: { grant_type: 'refresh_token', refresh_token: session.refreshToken } }));
  } catch (e) {
    // Mot de passe changé ou compte supprimé : il faut se reconnecter
    if (['TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN', 'USER_NOT_FOUND', 'USER_DISABLED'].includes(e.code)) signOut();
    throw e;
  }
  persist();
  return idToken;
}

/* ---------- Documents Firestore ---------- */

const toFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, k === 'createdAt' ? { timestampValue: v } : { stringValue: String(v ?? '') }]));
const fromFields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.stringValue ?? v.timestampValue ?? '']));
async function getDoc(p, tok) {
  try {
    return fromFields((await call(`${STORE}/${docPath(p)}`, { token: tok })).fields);
  } catch (e) {
    if (e.code === '404' || e.code === 'NOT_FOUND') return null;
    throw e;
  }
}
const commit = (writes, tok) => call(`${STORE}/${docPath('')}`.replace(/\/$/, '') + ':commit', { body: { writes }, token: tok });

/* ---------- Vérifications ---------- */

const cleanPseudo = (v) => String(v || '').trim().toLowerCase();
function checkPseudo(p) {
  if (!/^[a-z0-9._]{3,24}$/.test(p)) throw fail('Pseudo : 3 à 24 caractères, lettres, chiffres, points et tirets bas', 'BAD_PSEUDO');
}
function ageOf(birthdate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate || '');
  if (!m) return -1;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1 || +m[1] < 1900) return -1;
  const now = new Date();
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age -= 1;
  return age;
}
async function pseudoFree(pseudo, uid) {
  const owner = await getDoc(`usernames/${pseudo}`);
  return !owner || owner.uid === uid;
}

/* ---------- Actions ---------- */

function status() {
  load();
  if (!enabled()) return { enabled: false, user: null };
  return {
    enabled: true,
    providers: { google: !!(config.googleClientId && config.authServer), discord: !!(config.discordClientId && config.authServer) },
    user: session ? { uid: session.uid, email: session.email, provider: session.provider || 'password', ...session.profile } : null,
    needsProfile: !!session && !session.profile?.pseudo,
    hints: session && !session.profile?.pseudo ? session.hints || {} : null,
  };
}

// Pseudo et date de naissance enregistrés ensemble, la date de création donnée par le serveur
async function writeNewProfile({ pseudo, birthdate, name }) {
  const p = cleanPseudo(pseudo);
  checkPseudo(p);
  const age = ageOf(birthdate);
  if (age < 0 || age > 120) throw fail('Date de naissance invalide', 'BAD_BIRTHDATE');
  if (age < MIN_AGE) throw fail(`Il faut avoir au moins ${MIN_AGE} ans pour créer un compte`, 'TOO_YOUNG');
  if (!(await pseudoFree(p))) throw fail('Ce pseudo est déjà pris', 'PSEUDO_TAKEN');
  const profile = { pseudo: p, name: String(name || p).trim().slice(0, 30) || p, bio: '', avatar: '', birthdate };
  const tok = await token();
  try {
    await commit([
      { update: { name: docPath(`usernames/${p}`), fields: toFields({ uid: session.uid }) }, currentDocument: { exists: false } },
      { update: { name: docPath(`users/${session.uid}`), fields: toFields(profile) }, currentDocument: { exists: false }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] },
    ], tok);
  } catch (e) {
    throw e.code === 'OFFLINE' ? e : fail('Ce pseudo vient d’être pris. Choisis-en un autre.', 'PSEUDO_TAKEN');
  }
  session.profile = (await getDoc(`users/${session.uid}`, tok).catch(() => null)) || profile;
  delete session.hints;
  persist();
}

async function checkPseudoFree(pseudo) {
  load();
  const p = cleanPseudo(pseudo);
  checkPseudo(p);
  return { free: await pseudoFree(p, session?.uid) };
}

// Première connexion avec Google ou Discord : il reste à choisir le pseudo et la date de naissance
async function completeProfile({ pseudo, birthdate, name }) {
  load();
  if (!session) throw fail('Tu n’es pas connecté', 'SIGNED_OUT');
  await writeNewProfile({ pseudo, birthdate, name: name || session.hints?.name });
  return status();
}

// Après le navigateur : Firebase reçoit le jeton Google, ou le jeton Konvert pour Discord
// Rôle du compte (owner, admin) : posé seulement depuis la console Firebase, personne ne peut se l'attribuer
const ROLES = ['owner', 'admin'];
async function fetchRole(tok) {
  const r = await getDoc(`roles/${session.uid}`, tok).catch((e) => (e.code === 'OFFLINE' ? undefined : null));
  if (r !== undefined) session.role = ROLES.includes(r?.role) ? r.role : null;
}
const accountRole = () => { load(); return (session && session.role) || null; };

async function afterSocial(r, provider, hints) {
  session = { uid: r.localId, email: r.email || hints.email || '', refreshToken: r.refreshToken, profile: null, provider, hints };
  useTokens(r);
  session.profile = await getDoc(`users/${r.localId}`, idToken);
  await fetchRole(idToken);
  persist();
  return status();
}
async function signInWithGoogle(postBody) {
  load();
  const r = await auth('signInWithIdp', { postBody, requestUri: 'http://localhost', returnSecureToken: true, returnIdpCredential: true });
  if (r.needConfirmation) throw fail('Un compte existe déjà avec ce mail. Connecte-toi avec ton mot de passe.', 'EMAIL_EXISTS');
  return afterSocial(r, 'google', { name: r.displayName || r.fullName || '', email: r.email || '', photo: r.photoUrl || '', pseudo: (r.email || '').split('@')[0] });
}
async function signInWithDiscord({ customToken, profile = {} }) {
  load();
  const r = await auth('signInWithCustomToken', { token: customToken, returnSecureToken: true });
  if (!r.localId) {
    // La réponse ne donne pas toujours l'identifiant : il est dans le jeton
    try { r.localId = JSON.parse(Buffer.from(r.idToken.split('.')[1], 'base64url').toString()).user_id; } catch {}
  }
  return afterSocial(r, 'discord', { name: profile.name || '', email: profile.email || '', photo: profile.avatar || '', pseudo: profile.username || '', handle: profile.username || '' });
}

async function signUp({ email, password, birthdate, pseudo, name }) {
  load();
  const p = cleanPseudo(pseudo);
  checkPseudo(p);
  if (String(password || '').length < 8) throw fail('Mot de passe trop court : au moins 8 caractères', 'WEAK_PASSWORD');
  const age = ageOf(birthdate);
  if (age < 0 || age > 120) throw fail('Date de naissance invalide', 'BAD_BIRTHDATE');
  if (age < MIN_AGE) throw fail(`Il faut avoir au moins ${MIN_AGE} ans pour créer un compte`, 'TOO_YOUNG');
  if (!(await pseudoFree(p))) throw fail('Ce pseudo est déjà pris', 'PSEUDO_TAKEN');

  const r = await auth('signUp', { email: String(email || '').trim(), password, returnSecureToken: true });
  session = { uid: r.localId, email: r.email, refreshToken: r.refreshToken, profile: null, provider: 'password' };
  useTokens(r);
  try {
    await writeNewProfile({ pseudo: p, birthdate, name });
  } catch (e) {
    // Pseudo pris entre-temps : on retire le compte pour que le mail reste libre
    await auth('delete', { idToken }).catch(() => {});
    session = null;
    idToken = null;
    throw e;
  }
  return status();
}

async function signIn({ email, password }) {
  load();
  const r = await auth('signInWithPassword', { email: String(email || '').trim(), password, returnSecureToken: true });
  session = { uid: r.localId, email: r.email, refreshToken: r.refreshToken, profile: null, provider: 'password' };
  useTokens(r);
  session.profile = await getDoc(`users/${r.localId}`, idToken);
  await fetchRole(idToken);
  persist();
  return status();
}

const resetPassword = async (email) => {
  await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email: String(email || '').trim() });
  return true;
};

function signOut() {
  load();
  session = null;
  idToken = null;
  persist();
  return status();
}

// Au lancement : on renouvelle la connexion et on reprend le profil du compte.
// Sans Internet, on garde la connexion et le profil de la dernière fois.
async function refresh() {
  load();
  if (!enabled() || !session) return status();
  try {
    const tok = await token();
    const profile = await getDoc(`users/${session.uid}`, tok);
    if (profile) session.profile = profile;
    await fetchRole(tok);
    persist();
  } catch (e) {
    if (e.code !== 'OFFLINE') console.warn('compte :', e.message);
  }
  return status();
}

// Pseudo, nom, bio et photo envoyés au compte. Changer de pseudo libère l'ancien.
async function saveProfile({ pseudo, name, bio, avatar }) {
  load();
  if (!session) return status();
  const tok = await token();
  const before = session.profile || {};
  const p = cleanPseudo(pseudo || before.pseudo);
  checkPseudo(p);
  const next = { ...before, pseudo: p, name: String(name ?? before.name ?? '').slice(0, 30), bio: String(bio ?? before.bio ?? '').slice(0, 80) };
  if (avatar !== undefined) next.avatar = avatar || '';
  const writes = [];
  if (p !== before.pseudo) {
    if (!(await pseudoFree(p, session.uid))) throw fail('Ce pseudo est déjà pris', 'PSEUDO_TAKEN');
    writes.push({ update: { name: docPath(`usernames/${p}`), fields: toFields({ uid: session.uid }) }, currentDocument: { exists: false } });
    if (before.pseudo) writes.push({ delete: docPath(`usernames/${before.pseudo}`) });
  }
  // Seuls ces champs changent : la date de naissance et la date de création restent celles du serveur
  const mask = ['pseudo', 'name', 'bio', ...(avatar !== undefined ? ['avatar'] : [])];
  writes.push({ update: { name: docPath(`users/${session.uid}`), fields: toFields(Object.fromEntries(mask.map((k) => [k, next[k]]))) }, updateMask: { fieldPaths: mask }, currentDocument: { exists: true } });
  try {
    await commit(writes, tok);
  } catch (e) {
    throw e.code === 'OFFLINE' ? fail('Pas de connexion : ton profil sera envoyé à ton compte plus tard.', 'OFFLINE') : ['PERMISSION_DENIED', 'ALREADY_EXISTS', 'FAILED_PRECONDITION'].includes(e.code) ? fail('Ce pseudo est déjà pris', 'PSEUDO_TAKEN') : e;
  }
  session.profile = next;
  persist();
  return status();
}

const providerConfig = () => config;

/* ---------- Message à tous et signalements ---------- */

const str = (v) => ({ stringValue: String(v ?? '') });
const timeOf = (f) => (f?.timestampValue ? Date.parse(f.timestampValue) : 0);
// Message de l'owner, lisible par tout le monde (même sans compte)
async function getAnnounce() {
  if (!enabled()) return null;
  try {
    const d = await call(`${STORE}/${docPath('config/announce')}`);
    const text = d.fields?.text?.stringValue || '';
    return text ? { text, at: timeOf(d.fields.at) } : null;
  } catch (e) {
    return null;
  }
}
async function setAnnounce(text) {
  const t = String(text || '').trim().slice(0, 280);
  const tok = await token();
  await commit([{ update: { name: docPath('config/announce'), fields: { text: str(t), by: str(session.uid) } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }], tok);
  return getAnnounce();
}
// « Ça ne marche pas » : le lien en panne part chez l'owner
async function sendReport({ url, error, version, os }) {
  if (!session) throw fail('Connecte-toi pour envoyer un signalement', 'SIGNED_OUT');
  const tok = await token();
  const id = require('crypto').randomUUID().replace(/-/g, '');
  await commit([{
    update: { name: docPath(`reports/${id}`), fields: { url: str(String(url).slice(0, 2000)), error: str(String(error || '').slice(0, 500)), version: str(String(version).slice(0, 20)), os: str(String(os).slice(0, 20)), uid: str(session.uid), pseudo: str(session.profile?.pseudo || '') } },
    currentDocument: { exists: false },
    updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
  }], tok);
  return true;
}
async function listReports() {
  const tok = await token();
  const rows = await call(`${STORE}/${docPath('')}`.replace(/\/$/, '') + ':runQuery', {
    token: tok,
    body: { structuredQuery: { from: [{ collectionId: 'reports' }], orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }], limit: 100 } },
  });
  return (Array.isArray(rows) ? rows : []).filter((r) => r.document).map(({ document: d }) => ({
    id: d.name.split('/').pop(),
    url: d.fields.url?.stringValue || '',
    error: d.fields.error?.stringValue || '',
    version: d.fields.version?.stringValue || '',
    os: d.fields.os?.stringValue || '',
    pseudo: d.fields.pseudo?.stringValue || '',
    at: timeOf(d.fields.at),
  }));
}
async function deleteReport(id) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw fail('Signalement inconnu', 'BAD_ID');
  await call(`${STORE}/${docPath(`reports/${id}`)}`, { method: 'DELETE', token: await token() });
  return true;
}

/* ---------- Konverto visible par les autres ---------- */
const LOOK_KEYS = ['head', 'face', 'neck', 'back', 'ears', 'fx', 'body', 'accent'];
const cleanLook = (l = {}) => Object.fromEntries(LOOK_KEYS.filter((k) => typeof l[k] === 'string' && /^[a-z]{0,16}$/.test(l[k])).map((k) => [k, l[k]]));
async function publishLook({ look, level, trophies }) {
  if (!session?.profile?.pseudo) return false;
  const tok = await token();
  await commit([{ update: { name: docPath(`looks/${session.uid}`), fields: {
    pseudo: str(session.profile.pseudo), look: str(JSON.stringify(cleanLook(look))), level: str(Math.max(1, Math.min(99, level | 0))), trophies: str(Math.max(0, Math.min(99, trophies | 0))),
  } } }], tok);
  return true;
}
async function getLookByPseudo(pseudo) {
  const p = cleanPseudo(String(pseudo || '').replace(/^@/, ''));
  if (!/^[a-z0-9._]{3,24}$/.test(p)) throw fail('Pseudo invalide', 'BAD_PSEUDO');
  const tok = await token();
  const owner = await getDoc(`usernames/${p}`, tok);
  if (!owner?.uid) throw fail(`Personne ne s’appelle @${p}`, 'NOT_FOUND');
  const d = await getDoc(`looks/${owner.uid}`, tok);
  if (!d) throw fail(`@${p} n’a pas encore habillé son Konverto`, 'NO_LOOK');
  let look = {};
  try { look = cleanLook(JSON.parse(d.look)); } catch {}
  return { pseudo: p, look, level: Number(d.level) || 1, trophies: Number(d.trophies) || 0 };
}

module.exports = { publishLook, getLookByPseudo, getAnnounce, setAnnounce, sendReport, listReports, deleteReport, init, enabled, status, refresh, accountRole, signUp, signIn, signInWithGoogle, signInWithDiscord, completeProfile, providerConfig, signOut, resetPassword, saveProfile, checkPseudoFree, ageOf, MIN_AGE };
