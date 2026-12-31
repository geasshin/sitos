# La marque de Sitos

Identité retenue pour Sitos 2.0 : **Bol Bauhaus**, une marque géométrique 2D chaleureuse, intégrée au langage visuel
Tactile Pop macOS.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `brand/icone-source.svg` | source vectorielle maître de l’icône (grille 1 024 × 1 024) |
| `scripts/build-icons.py` | génère tous les PNG, `icon.icns` et `icon.ico` de `src-tauri/icons/` via AppKit natif macOS |
| `src/components/NavIcons.tsx` | composant React `SitosLogo` (même géométrie) pour la barre latérale |
| `src/assets/sitos-mark.svg` | favicon vectorielle référencée par `index.html` |

Pour régénérer toutes les icônes d’application après une retouche :

```sh
python3 scripts/build-icons.py
```

## La géométrie

- Squircle macOS sur une grille 1 024 × 1 024 (marges optiques intégrées au format `.icns`).
- Demi-bol sculptural blanc pur, pied arrondi et deux volutes de vapeur géométriques (crème et jaune chaud).
- Lisibilité identique du favicon 16 px à l’icône Finder 1 024 px, sans détail 3D ni texte intégré.

## La palette

| Rôle | Valeur |
|---|---|
| Dégradé de fond (haut → bas) | `#FF7040` → `#E64419` |
| Bol et pied | `#FFFFFF` |
| Volute de vapeur claire | `#FFE0C8` |
| Volute de vapeur jaune | `#FFD447` |
