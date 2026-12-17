// « Se connecter avec Google » : Konvert envoie le code reçu de Google,
// le serveur l'échange avec le secret Google (variables Vercel GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET).
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non prise en charge' });
  const { code, verifier, redirectUri } = req.body || {};
  if (typeof code !== 'string' || code.length > 500 || typeof verifier !== 'string' || verifier.length > 200
    || typeof redirectUri !== 'string' || !/^http:\/\/127\.0\.0\.1:[0-9]{2,5}\/$/.test(redirectUri)) {
    return res.status(400).json({ error: 'Demande invalide' });
  }
  try {
    const t = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });
    const data = await t.json().catch(() => ({}));
    if (!t.ok || !data.id_token) return res.status(401).json({ error: 'Google a refusé la connexion. Réessaie.' });
    return res.status(200).json({ id_token: data.id_token, access_token: data.access_token });
  } catch (e) {
    console.error('google', e.message);
    return res.status(500).json({ error: 'Le serveur de Konvert a un souci. Réessaie dans un moment.' });
  }
};
