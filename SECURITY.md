# Sécurité de Sitos

Sitos est une application macOS personnelle : le stock, les recettes, le plan, le journal, les courses et les pesées
restent sur le Mac qui l’utilise. Il n’y a ni compte, ni serveur Sitos, ni télémétrie.

## Signaler une vulnérabilité

Le dépôt est public : n’ouvre pas une issue avec les détails d’une faille non corrigée.

1. Le rapport privé GitHub n’est pas activé sur ce dépôt aujourd’hui. Ouvre une issue courte qui demande un canal
   privé, sans exploit, sans donnée personnelle et sans secret.
2. Si tu es le mainteneur, active **Settings › Code security › Private vulnerability reporting** pour que l’onglet
   **Security** propose « Report a vulnerability ».
3. Donne la version de Sitos, macOS, les étapes de reproduction et l’effet observé. N’envoie jamais le dossier `data/`
   réel, une sauvegarde ou un export.

Le projet est maintenu par une seule personne : la réponse est au mieux, sans engagement de délai.

## Versions prises en charge

Seule la dernière version publiée dans les [releases](https://github.com/geasshin/sitos/releases) reçoit des
correctifs. Les versions précédentes ne sont pas maintenues.

## Ce qui est protégé

- **Les mises à jour sont signées.** Sitos vérifie la signature minisign de l’archive avant de l’installer, et
  n’installe que la version annoncée par le manifeste vérifié. La clé publique est dans `src-tauri/tauri.conf.json`,
  la clé privée n’est pas dans le dépôt.
- **Le manifeste des mises à jour vient d’une adresse fixe**,
  `https://github.com/geasshin/sitos/releases/latest/download/latest.json`. Aucun jeton, aucun compte, aucune adresse
  fournie par l’utilisateur.
- **La politique de sécurité du contenu (CSP)** interdit les scripts distants et l’évaluation de code dans la version
  publiée. Le détail est dans [docs/SECURITE.md](docs/SECURITE.md).
- **Surface native minimale.** Seules les commandes Tauri documentées dans [docs/SECURITE.md](docs/SECURITE.md) sont exposées au front (`load_data`, `save_collection`, `open_data_folder`, `check_for_app_update`, `install_app_update`, commandes IA Gemini opt-in avec clé locale `data/ai-secrets.json` en `0600`, recherche Open Food Facts opt-in et lecture lecture-seule de Sylloge).
- **Les données ne sont pas dans le dépôt.** `data/` est ignoré par Git, et `npm run check:data` échoue si un fichier
  de données ou un export y entre.
- **Aucune donnée n’est envoyée à un serveur Sitos**, puisqu’il n’y en a pas. Les seules sorties réseau sont les mises
  à jour GitHub, les URL d’images externes que tu saisis toi-même, et — uniquement si tu les déclenches — les appels
  opt-in vers Open Food Facts ou l’API Gemini avec ta propre clé.

## Ce qui n’est pas protégé

- **Les données locales ne sont pas chiffrées.** Les fichiers JSON sont lisibles par toute personne qui a accès à ta
  session macOS ou à ton disque déverrouillé. FileVault et un compte macOS protégé sont la vraie barrière.
- **L’application n’est pas notariée par Apple.** Elle est signée ad hoc. Au premier lancement, macOS demande de passer
  par Réglages Système › Confidentialité et sécurité. La première installation dépend donc de la confiance dans le dépôt
  GitHub et dans le fichier téléchargé ; les mises à jour suivantes sont signées.
- **Les URL d’images personnalisées sur une recette** (si tu renseignes une adresse `https://` externe) sont chargées
  par le webview depuis leur hôte distant. Les visuels intégrés de Sitos sont tous locaux dans le bundle.
- **Un processus malveillant qui tourne avec ton compte** peut lire les données et les sauvegardes. Aucune application
  locale ne peut s’en protéger seule.
- **Les exports et les sauvegardes ne sont pas chiffrés.** Un export complet contient le journal et les pesées :
  traite-le comme une donnée de santé.

## Ce qui n’est pas une vulnérabilité

- Pas de compte, pas de mot de passe, pas de connexion : c’est le modèle de l’application.
- Les fichiers `data/*.json` sont lisibles en clair : c’est voulu, pour que les données restent récupérables sans Sitos.
- Sitos interroge GitHub au démarrage pour chercher une mise à jour : c’est une requête HTTPS vers une adresse fixe,
  sans donnée personnelle.
- L’absence de chiffrement au repos n’est pas un défaut caché : elle est écrite ici et dans [docs/SECURITE.md](docs/SECURITE.md).

## Où vivent les données

- Données : `~/Library/Application Support/com.aurelientrouble.sitos/data/`
- Sauvegardes automatiques (60 copies par collection) : `data/.sauvegardes/`
- Exports : le dossier de téléchargement choisi par macOS, jamais le dépôt.

Ne joins jamais ces fichiers à une issue. Pour reproduire un problème, utilise un jeu de données factice.
