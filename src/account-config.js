// Projet Firebase des comptes Konvert. Ces deux valeurs sont publiques par nature :
// la sécurité vient des règles Firestore (firebase/firestore.rules), pas du secret de la clé.
// Vides : les comptes sont désactivés et l'app marche comme avant, sans connexion.
module.exports = {
  apiKey: 'AIzaSyAmxn3CwAJI51TSnSxEA2w5ZMeD8gaj4bI',
  projectId: 'konvert-63c0a',
  // « Se connecter avec Google » : client OAuth de type « Application de bureau ».
  // Google prévoit que ce secret-là soit dans l'app : il ne protège rien à lui seul.
  googleClientId: '',
  googleClientSecret: '',
  // « Se connecter avec Discord » : le secret Discord reste sur le serveur de Konvert (dossier server/)
  discordClientId: '',
  authServer: '',
};
