// Projet Firebase des comptes Konvert. Ces deux valeurs sont publiques par nature :
// la sécurité vient des règles Firestore (firebase/firestore.rules), pas du secret de la clé.
// Vides : les comptes sont désactivés et l'app marche comme avant, sans connexion.
module.exports = {
  apiKey: '',
  projectId: '',
};
