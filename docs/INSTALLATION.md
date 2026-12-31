# Installer Sitos

Sitos se distribue en dmg depuis les releases GitHub. L’application n’est pas notariée par Apple : au premier
lancement, macOS affiche un avertissement et demande une confirmation. Ce document décrit l’installation pas à pas,
l’emplacement des données et le fonctionnement des mises à jour automatiques.

## Ce qu’il faut

- un Mac sous macOS 11 ou plus, Apple Silicon ou Intel (l’application est universelle) ;
- le fichier `Sitos-macOS.dmg`, téléchargé depuis la page des releases ;
- un compte administrateur du Mac pour confirmer l’ouverture dans les Réglages Système.

## 1. Télécharger

Ouvrir <https://github.com/geasshin/sitos/releases/latest> et récupérer `Sitos-macOS.dmg` dans les fichiers de la
dernière release. Ne pas utiliser un dmg provenant d’une autre source.

## 2. Installer

1. Double-cliquer le dmg : une fenêtre s’ouvre avec Sitos et le dossier Applications.
2. Glisser Sitos sur Applications.
3. Éjecter le dmg depuis la barre latérale du Finder.
4. Ouvrir Applications et double-cliquer Sitos.

## 3. Le premier lancement

### Ce que macOS affiche

**macOS 15 (Sequoia)** ouvre une alerte intitulée Élément « Sitos » non ouvert :

> Apple n’a pas pu confirmer que « Sitos » ne contenait pas de logiciel malveillant susceptible d’endommager
> votre Mac ou de porter atteinte à votre vie privée.

Cliquer sur « Terminé » (ne pas cliquer sur « Placer dans la corbeille »).

**macOS 14 (Sonoma)** affiche :

> « Sitos » ne peut pas être ouvert car Apple ne peut pas vérifier qu’il ne contient pas de logiciel malveillant.

Cliquer sur « OK ». Sur macOS 15, le clic droit puis « Ouvrir » ne contourne plus l’alerte : il faut passer par les
Réglages Système.

### Chemin 1 : Réglages Système, puis « Ouvrir quand même »

1. Ouvrir Réglages Système (menu Apple › Réglages Système).
2. Aller dans Confidentialité et sécurité, puis descendre jusqu’à la section Sécurité.
3. Sur la ligne qui nomme Sitos, cliquer sur « Ouvrir quand même ».
4. Confirmer avec Touch ID ou le mot de passe du Mac.
5. Sur macOS 15, cliquer sur « Ouvrir » dans le second avertissement.

L’application démarre. Les lancements suivants se font normalement par double-clic.

### Chemin 2 : la commande dans le Terminal

Ouvrir Terminal (Applications › Utilitaires › Terminal) et lancer :

```bash
xattr -d com.apple.quarantine /Applications/Sitos.app
```

Puis ouvrir Sitos normalement. Si le Terminal répond « Operation not permitted », relancer avec `sudo`.

### Pourquoi ce message, et pourquoi ce n’est pas un virus

Sitos est signé ad hoc (`signingIdentity: "-"` dans `src-tauri/tauri.conf.json`) : sans compte développeur Apple
payant, il n’y a pas de notarisation Apple à présenter à Gatekeeper. Le dmg est construit par la CI publique du dépôt
`geasshin/sitos`, et les mises à jour suivantes sont signées par minisign.

Ne jamais contourner l’avertissement si macOS indique que le fichier est endommagé : supprimer le dmg et le
retélécharger depuis GitHub.

## 4. Où vivent les données

Tout vit dans le dossier d’application local :

```text
~/Library/Application Support/com.aurelientrouble.sitos/data/
```

| Fichier | Contenu |
|---|---|
| `foods.json` | aliments personnalisés ajoutés par l’utilisateur |
| `stock.json` | achats et ajustements de stock |
| `recipes.json` | carnet de recettes |
| `plan.json` | fournées et créneaux du planning |
| `journal.json` | en-cas et pesées |
| `shopping.json` | articles manuels, récurrents et cochés de la liste de courses |
| `settings.json` | préférences, rythme, profil, objectifs et `schemaVersion: 2` |
| `.sauvegardes/` | copies automatiques créées avant chaque écriture (60 par collection) |

Le bouton **Paramètres › Données › Ouvrir le dossier** ouvre directement cet emplacement dans le Finder.

## 5. Sauvegarder avant une mise à jour

Une mise à jour ne touche pas au dossier `data/`, mais deux sauvegardes simples sont disponibles :

1. **Export JSON complet** : Paramètres › Données › **Exporter tout (JSON)** génère un fichier
   `sitos-export-AAAA-MM-JJ.json` réimportable en un clic.
2. **Copie du dossier** : copier `~/Library/Application Support/com.aurelientrouble.sitos/data/` depuis le Finder.

Un export complet contient le journal et les pesées : le conserver comme une donnée personnelle sensible.

## 6. Mettre à jour

Sitos vérifie la présence d’une nouvelle version deux secondes après l’ouverture, puis toutes les six heures. Quand
une mise à jour est disponible, une bannière apparaît en bas de l’écran (et dans Paramètres › Mises à jour) avec un
bouton **Installer et redémarrer**.

- L’archive `Sitos.app.tar.gz` est téléchargée depuis la release GitHub puis vérifiée contre la clé publique minisign
  embarquée dans `src-tauri/tauri.conf.json` avant toute écriture.
- L’application redémarre automatiquement sur la nouvelle version.
- Le dossier `data/` et ses `.sauvegardes/` sont conservés intacts.
- Aucune nouvelle alerte Gatekeeper n’apparaît après une mise à jour signée.

Hors ligne, la vérification automatique échoue en silence ; une vérification manuelle depuis Paramètres affiche un
message explicite.

## 7. Désinstaller

1. Quitter Sitos (`⌘Q`).
2. Glisser `/Applications/Sitos.app` à la corbeille.

Pour supprimer aussi les données locales, effacer `~/Library/Application Support/com.aurelientrouble.sitos/` après
avoir fait un export si nécessaire.

## 8. Dépannage

- **« Sitos est endommagé »** : téléchargement incomplet. Supprimer l’application et retélécharger `Sitos-macOS.dmg`.
- **Rien ne se passe après « Ouvrir quand même »** : vérifier que Sitos est bien lancé depuis `/Applications` et non
  depuis l’image disque montée.
- **Un fichier JSON a été corrompu hors de l’app** : ne rien supprimer ; une copie saine de la collection se trouve
  dans `data/.sauvegardes/`.
