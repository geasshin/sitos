/**
 * Iconographie vectorielle 2D éditoriale sur-mesure pour Sitos :
 * géométrie optique nette (zéro 3D plastique, zéro wireframe générique),
 * aplats francs et nuances duotone inspirées du graphisme culinaire moderne & macOS Craft.
 */

export function SitosBrandIcon({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      className="shrink-0"
      aria-hidden
    >
      <defs>
        <linearGradient id="sitosBauhausBg" x1="60" y1="0" x2="60" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF7040" />
          <stop offset="100%" stopColor="#E64419" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="28" fill="url(#sitosBauhausBg)" />
      <rect x="1.2" y="1.2" width="117.6" height="117.6" rx="26.8" stroke="#12151D" strokeOpacity="0.08" strokeWidth="2.4" />
      {/* Graceful minimal steam curves */}
      <path d="M52 24C46 31 58 37 52 45" stroke="#FFF4EA" strokeWidth="6.5" strokeLinecap="round" />
      <path d="M70 28C65 34 75 39 70 46" stroke="#FFE066" strokeWidth="6.5" strokeLinecap="round" />
      {/* Bold sculptural white bowl */}
      <path
        d="M22 57C22 77.99 39.01 94 60 94C80.99 94 98 77.99 98 57C98 55.34 96.66 54 95 54H25C23.34 54 22 55.34 22 57Z"
        fill="#FFFFFF"
      />
      <rect x="44" y="92" width="32" height="7" rx="3.5" fill="#FFFFFF" fillOpacity="0.92" />
    </svg>
  );
}

/** Planning : calendrier de cuisine 2D bicolore corail & crème avec repère vert. */
export function IconPlanning({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className="shrink-0" aria-hidden>
      {/* Back card shadow layer */}
      <rect x="3" y="5.5" width="22" height="19.5" rx="5.5" fill="#FFFFFF" stroke="#E2E5EC" strokeWidth="1.4" />
      {/* Coral header strip */}
      <path d="M3.7 11H24.3V10.5C24.3 7.8 22.2 6.2 19.5 6.2H8.5C5.8 6.2 3.7 7.8 3.7 10.5V11Z" fill="#FF5A26" />
      {/* Binding pins */}
      <rect x="8.5" y="3" width="2.6" height="5.2" rx="1.3" fill="#2A2F3D" />
      <rect x="16.9" y="3" width="2.6" height="5.2" rx="1.3" fill="#2A2F3D" />
      {/* Clean day dots grid */}
      <rect x="7.2" y="14.2" width="3.4" height="3.2" rx="1.1" fill="#E6E9F0" />
      <rect x="12.3" y="14.2" width="3.4" height="3.2" rx="1.1" fill="#E6E9F0" />
      <rect x="17.4" y="14.2" width="3.4" height="3.2" rx="1.1" fill="#1FB36D" />
      <rect x="7.2" y="19" width="3.4" height="3.2" rx="1.1" fill="#E6E9F0" />
      <rect x="12.3" y="19" width="3.4" height="3.2" rx="1.1" fill="#F5A524" />
      <rect x="17.4" y="19" width="3.4" height="3.2" rx="1.1" fill="#E6E9F0" />
    </svg>
  );
}

/** Recettes : carnet culinaire 2D jaune miel, marque-page corail et tranche crème. */
export function IconRecipes({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className="shrink-0" aria-hidden>
      {/* Pages block underneath */}
      <rect x="5" y="5" width="18" height="19.5" rx="4" fill="#FFF8E6" stroke="#E8C670" strokeWidth="1.4" />
      {/* Honey-amber book cover */}
      <rect x="5" y="3.5" width="16.5" height="18.5" rx="3.8" fill="#F7B32B" />
      {/* Spine fold */}
      <path d="M9 3.5V22" stroke="#D98B0C" strokeWidth="1.5" strokeOpacity="0.65" />
      {/* Emblem plate dot on cover */}
      <circle cx="15.2" cy="11.5" r="3.4" fill="#FFF9EA" />
      <circle cx="15.2" cy="11.5" r="1.5" fill="#FF5A26" />
      {/* Coral bookmark ribbon */}
      <path d="M16.5 21.5V26L18.5 24.4L20.5 26V21.5H16.5Z" fill="#F24E42" />
    </svg>
  );
}

/** Frigo & Courses : petit réfrigérateur 2D bleu ciel rétro-moderne très propre. */
export function IconFridge({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className="shrink-0" aria-hidden>
      {/* Feet */}
      <rect x="8.5" y="23.5" width="2.4" height="2" rx="1" fill="#2570C7" />
      <rect x="17.1" y="23.5" width="2.4" height="2" rx="1" fill="#2570C7" />
      {/* Main body */}
      <rect x="6" y="3" width="16" height="21.5" rx="4.5" fill="#3B96F3" />
      {/* Top freezer lighter panel */}
      <path d="M6 7.5C6 5 8 3 10.5 3H17.5C20 3 22 5 22 7.5V11H6V7.5Z" fill="#6BB6FF" />
      {/* Door divider */}
      <path d="M6 11.2H22" stroke="#2570C7" strokeWidth="1.4" />
      {/* Crisp white handles */}
      <rect x="8.7" y="6.3" width="1.9" height="3.1" rx="0.95" fill="#FFFFFF" />
      <rect x="8.7" y="13.5" width="1.9" height="5.2" rx="0.95" fill="#FFFFFF" />
    </svg>
  );
}

/** Bilan : anneau d'équilibre 2D tricolore plat (émeraude, corail, mangue). */
export function IconBalance({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className="shrink-0" aria-hidden>
      <circle cx="14" cy="14" r="9.5" stroke="#E6E9F0" strokeWidth="4.2" />
      {/* Green arc */}
      <path
        d="M14 4.5A9.5 9.5 0 0 1 22.8 17.6"
        stroke="#1FB36D"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* Amber arc */}
      <path
        d="M21.2 20.2A9.5 9.5 0 0 1 7.2 20.6"
        stroke="#F7B32B"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      {/* Coral arc */}
      <path
        d="M5.4 17.4A9.5 9.5 0 0 1 11.2 4.9"
        stroke="#FF5A26"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <circle cx="14" cy="14" r="2.6" fill="#12151D" fillOpacity="0.12" />
    </svg>
  );
}

/** Basiques du placard : petit bocal d'épicerie 2D à couvercle bois. */
export function IconPantry({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="shrink-0" aria-hidden>
      <rect x="6" y="3.5" width="12" height="3.2" rx="1.6" fill="#D98A42" />
      <rect x="5" y="7.5" width="14" height="13" rx="4" fill="#FFF7EB" stroke="#DFC7A5" strokeWidth="1.4" />
      <rect x="7.5" y="11" width="9" height="5.5" rx="1.8" fill="#FFFFFF" stroke="#E5D5BC" strokeWidth="1" />
      <circle cx="12" cy="13.8" r="1.4" fill="#1FB36D" />
    </svg>
  );
}
