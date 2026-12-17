// Connexion avec Google ou Discord : la page de connexion s'ouvre dans le vrai navigateur,
// puis revient vers Konvert sur une adresse locale (127.0.0.1) que seul cet ordinateur voit.
const http = require('http');
const crypto = require('crypto');
const { shell } = require('electron');

const b64url = (buf) => buf.toString('base64url');
const fail = (message, code) => Object.assign(new Error(message), { code });
const DISCORD_PORT = 53134; // déclaré tel quel dans l'appli Discord

let pending = null; // une seule connexion à la fois

const page = (title, text) => `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#141414;color:#f2f2f2;font:15px/1.5 -apple-system,system-ui,"Segoe UI",sans-serif}
main{text-align:center;max-width:360px;padding:24px}h1{font-size:22px;margin:0 0 8px}p{margin:0;color:#a3a3a3}</style>
<main><h1>${title}</h1><p>${text}</p></main></html>`;

function cancel() {
  if (!pending) return false;
  pending.finish(fail('Connexion annulée', 'CANCELLED'));
  return true;
}

// Ouvre la page de connexion et attend le retour avec le code
function waitForCode({ port = 0, path = '/', build }) {
  cancel();
  return new Promise((resolve, reject) => {
    const state = b64url(crypto.randomBytes(16));
    let redirectUri;
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== path) { res.writeHead(404); return res.end(); }
      const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(ok ? page('C’est bon !', 'Tu es connecté. Tu peux fermer cet onglet et retourner sur Konvert.')
        : page('Connexion annulée', 'Retourne sur Konvert pour réessayer.'));
      finish(ok ? null : fail(url.searchParams.get('error') === 'access_denied' ? 'Connexion annulée' : 'La connexion n’a pas abouti. Réessaie.', 'CANCELLED'), url.searchParams.get('code'));
    });
    const timer = setTimeout(() => finish(fail('Connexion trop longue. Réessaie.', 'TIMEOUT')), 5 * 60 * 1000);
    function finish(err, code) {
      if (!pending || pending.server !== server) return;
      pending = null;
      clearTimeout(timer);
      setTimeout(() => server.close(), 500);
      err ? reject(err) : resolve({ code, redirectUri });
    }
    pending = { server, finish };
    server.on('error', () => finish(fail(port ? 'Konvert n’arrive pas à ouvrir la connexion (le port est déjà utilisé). Ferme les autres applis et réessaie.' : 'Konvert n’arrive pas à ouvrir la connexion.', 'PORT')));
    server.listen(port, '127.0.0.1', () => {
      redirectUri = `http://127.0.0.1:${server.address().port}${path}`;
      const url = build(redirectUri, state);
      // Tests : on simule le retour du navigateur au lieu de l'ouvrir
      if (process.env.KONVERT_OAUTH_FAKE) setTimeout(() => fetch(`${redirectUri}?code=faux-code&state=${state}`).catch(() => {}), 600);
      else shell.openExternal(url);
    });
  });
}

async function postForm(url, form) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form), signal: AbortSignal.timeout(15000) });
  } catch {
    throw fail('Pas de connexion Internet. Vérifie ta connexion et réessaie.', 'OFFLINE');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw fail('La connexion n’a pas abouti. Réessaie.', 'OAUTH');
  return data;
}

// Google : code avec PKCE, échangé contre un jeton que Firebase sait vérifier
async function google({ clientId, clientSecret }) {
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const { code, redirectUri } = await waitForCode({
    build: (redirect, state) => `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile',
      code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account',
    })}`,
  });
  const t = await postForm(process.env.KONVERT_GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token', {
    client_id: clientId, client_secret: clientSecret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirectUri,
  });
  return `id_token=${encodeURIComponent(t.id_token)}&access_token=${encodeURIComponent(t.access_token)}&providerId=google.com`;
}

// Discord : le code est échangé par le serveur de Konvert, qui seul connaît le secret Discord
async function discord({ clientId, server }) {
  const { code, redirectUri } = await waitForCode({
    port: DISCORD_PORT,
    path: '/discord',
    build: (redirect, state) => `https://discord.com/oauth2/authorize?${new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: 'identify email', state, prompt: 'none',
    })}`,
  });
  let res;
  try {
    res = await fetch(`${server}/api/discord`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, redirectUri }), signal: AbortSignal.timeout(20000) });
  } catch {
    throw fail('Pas de connexion Internet. Vérifie ta connexion et réessaie.', 'OFFLINE');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.customToken) throw fail(data.error || 'Discord ne répond pas pour le moment. Réessaie dans un moment.', 'DISCORD');
  return data; // { customToken, profile: { username, name, email, avatar } }
}

module.exports = { google, discord, cancel, DISCORD_PORT };
