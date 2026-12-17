// Projet Firebase des comptes Konvert. Ces deux valeurs sont publiques par nature :
// la sécurité vient des règles Firestore (firebase/firestore.rules), pas du secret de la clé.
// Vides : les comptes sont désactivés et l'app marche comme avant, sans connexion.
module.exports = {
  apiKey: 'AIzaSyAmxn3CwAJI51TSnSxEA2w5ZMeD8gaj4bI',
  projectId: 'konvert-63c0a',
  // « Se connecter avec Google » et « avec Discord » : identifiants publics.
  // Les secrets Google et Discord restent sur le serveur de Konvert (dossier server/), jamais ici.
  googleClientId: '981787634031-48ro0b3adg6f0eqkuc51u00m2ktvl27d.apps.googleusercontent.com',
  discordClientId: '1583085613790531647',
  authServer: 'https://konvert-auth.vercel.app',
};
