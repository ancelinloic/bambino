# Bambino

Archive des « premières fois » d'un enfant, en appli web installable (PWA), hors ligne, synchronisée entre téléphones.

- **Frise** : souvenirs classés par date, regroupés par âge de l'enfant (calculé depuis sa date de naissance).
- **Idées** : une cinquantaine de premières fois à guetter, par catégorie ; celles déjà archivées sont cochées.
- **Souvenir** : titre, date, catégorie, anecdote, vignette (photo ou image extraite d'une vidéo), liens Google Photos.
- **Réglages** : prénom et date de naissance, synchronisation famille, Google Photos, export / import.

Les prénom et date de naissance ne sont pas dans le code : ils se saisissent dans les réglages et se synchronisent.

## Photos et vidéos
Les originaux vivent dans Google Photos ; l'appli garde une **vignette** (JPEG ≈ 320 px, quelques dizaines de Ko) dans chaque
souvenir, synchronisée par Firebase : elle s'affiche sur tous les téléphones, même hors ligne.

Trois façons d'associer un média :
1. *Choisir sur ce téléphone* : sélecteur Android (qui donne accès à Google Photos) ; la vignette est fabriquée localement.
2. *Choisir dans Google Photos* : Picker API ; l'appli peut copier l'original dans l'album « Bambino – premières fois »
   (Library API, scope `appendonly`) et enregistre le lien obtenu.
3. *Coller un lien* Google Photos à la main.

Limites de l'API Google (depuis mars 2025) : l'appli ne voit que ce qu'elle a envoyée elle-même, les envois créent des **copies**,
et le partage d'un album se fait à la main dans Google Photos (une fois par personne, chaque compte ayant son propre album).
Réglages → « Tester la chaîne complète » vérifie chaque étape (connexion, sélection, téléchargement, envoi) et indique où cela bloque.

### Configuration Google (une fois)
1. console.cloud.google.com → créer ou choisir un projet.
2. *API et services* → activer **Photos Library API** et **Google Photos Picker API**.
3. *Écran de consentement OAuth* → type Externe → ajouter les adresses des utilisateurs de test.
4. *Identifiants* → ID client OAuth, type **Application Web** ; origine JavaScript autorisée : `https://ancelinloic.github.io`.
5. Coller l'ID client dans Réglages → Google Photos.

## Synchronisation (Firebase)
Même moteur que Graillebien (`sync.js`) : authentification anonyme + Firestore en REST, un élément par souvenir, la modification
la plus récente gagne, suppressions propagées. Les téléphones sont reliés par un **code famille** de 20 caractères à saisir une fois
(utiliser un code différent de celui de Graillebien). `firestore.rules` est le même fichier que pour Graillebien (déjà publié).

## Développement
```
node --test tests/logique.test.js tests/sync.test.js   # tests unitaires
python3 tests/e2e.py                                   # parcours complet en navigateur (Google simulé)
```
Publication : GitHub Pages via `.github/workflows/pages.yml` (Settings → Pages → Source : GitHub Actions).
Changer `VERSION` dans `sw.js` à chaque mise à jour pour forcer le rafraîchissement du cache.
