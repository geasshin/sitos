import type { FoodCategory } from '../domain/types';

export type FoodIconKey =
  | 'carrot'
  | 'zucchini'
  | 'cucumber'
  | 'tomato'
  | 'onion'
  | 'feta'
  | 'skyr'
  | 'banana'
  | 'apple'
  | 'chicken'
  | 'egg'
  | 'almonds'
  | 'wheat'
  | 'lentils'
  | 'oil'
  | 'chocolate'
  | 'fish'
  | 'jar'
  | 'drink';

const FOOD_ID_TO_KEY: Record<string, FoodIconKey> = {
  carotte: 'carrot',
  'carottes-rapees': 'carrot',
  courgette: 'zucchini',
  concombre: 'cucumber',
  'tomates-cerises': 'tomato',
  'puree-tomate': 'tomato',
  'concentre-tomate': 'tomato',
  poivron: 'tomato',
  oignon: 'onion',
  echalote: 'onion',
  feta: 'feta',
  emmental: 'feta',
  cheddar: 'feta',
  mozzarella: 'feta',
  'fromage-tartiner': 'feta',
  skyr: 'skyr',
  yaourt: 'skyr',
  'fromage-blanc': 'skyr',
  creme: 'skyr',
  lait: 'drink',
  banane: 'banana',
  pomme: 'apple',
  clementine: 'apple',
  kiwi: 'apple',
  compote: 'apple',
  poulet: 'chicken',
  oeuf: 'egg',
  amandes: 'almonds',
  noix: 'almonds',
  noisettes: 'almonds',
  'beurre-cacahuete': 'almonds',
  pates: 'wheat',
  riz: 'wheat',
  farine: 'wheat',
  semoule: 'wheat',
  gnocchis: 'wheat',
  udon: 'wheat',
  'pain-complet': 'wheat',
  'lentilles-corail': 'lentils',
  'lentilles-vertes': 'lentils',
  'pois-chiches': 'lentils',
  'haricots-rouges': 'lentils',
  'soja-texture': 'lentils',
  'huile-olive': 'oil',
  beurre: 'oil',
  'lait-coco': 'oil',
  'chocolat-noir': 'chocolate',
  'chocolat-poudre': 'chocolate',
  cacao: 'chocolate',
  twix: 'chocolate',
  mms: 'chocolate',
};

const CATEGORY_TO_KEY: Record<FoodCategory, FoodIconKey> = {
  'légumes': 'carrot',
  fruits: 'apple',
  'féculents': 'wheat',
  'légumineuses': 'lentils',
  'viandes & œufs': 'egg',
  poissons: 'fish',
  laitiers: 'feta',
  'matières grasses': 'oil',
  'épicerie': 'jar',
  'sucré': 'chocolate',
  boissons: 'drink',
};

const KEY_BG: Record<FoodIconKey, string> = {
  carrot: '#FFF1E8',
  zucchini: '#E8F7EE',
  cucumber: '#E9F8EE',
  tomato: '#FFECEB',
  onion: '#FFF5E2',
  feta: '#EEF4FF',
  skyr: '#EAF4FE',
  banana: '#FFF7DA',
  apple: '#FFECEE',
  chicken: '#FFF2E6',
  egg: '#FFF6DF',
  almonds: '#F9EFE4',
  wheat: '#FDF4E1',
  lentils: '#FCEEE6',
  oil: '#F8F5DF',
  chocolate: '#F4ECE8',
  fish: '#EBF5FE',
  jar: '#F3F0FA',
  drink: '#E8F6FC',
};

export function resolveFoodIconKey(category: FoodCategory, foodId?: string): FoodIconKey {
  return (foodId && FOOD_ID_TO_KEY[foodId]) || CATEGORY_TO_KEY[category] || 'jar';
}

/**
 * 19 illustrations vectorielles 2D éditoriales plates (style Crouton / NYT Cooking / scandinave) :
 * nettes à toutes les résolutions, joyeuses, chaleureuses, zéro 3D plastique et zéro emoji.
 */
export function FoodIcon2D({
  category,
  foodId,
  size = 38,
  naked = false,
}: {
  category: FoodCategory;
  foodId?: string;
  size?: number;
  naked?: boolean;
}) {
  const key = resolveFoodIconKey(category, foodId);
  const bg = KEY_BG[key];

  const svg = (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={naked ? 'w-full h-full' : 'w-[70%] h-[70%]'}
      aria-hidden
    >
      {renderGlyph(key)}
    </svg>
  );

  if (naked) {
    return (
      <span
        className="inline-flex items-center justify-center shrink-0 select-none"
        style={{ width: size, height: size }}
      >
        {svg}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center rounded-[12px] shrink-0 select-none"
      style={{
        width: size,
        height: size,
        backgroundColor: bg,
      }}
    >
      {svg}
    </span>
  );
}

function renderGlyph(key: FoodIconKey) {
  switch (key) {
    case 'carrot':
      return (
        <g>
          {/* Crisp flat green leaves */}
          <path d="M21 10.5C21 6.5 24 4.2 26.8 5.2C26.5 8 24 10.2 21 10.5Z" fill="#22B573" />
          <path d="M20.5 11.2C24.2 10.6 27.2 11.8 27.4 14.2C24.6 14.8 21.8 13.8 20.5 11.2Z" fill="#34C782" />
          <path d="M20.2 10.2C18.5 6.8 19.6 4.2 21.8 3.8C22.8 6 22 8.8 20.2 10.2Z" fill="#18995C" />
          {/* Tapered orange carrot body */}
          <path
            d="M19.8 10.2C22.4 12.8 22.1 16.5 19.2 19.4L10.4 26.8C8.8 28 6.4 27.7 5.5 26.5C4.5 25.4 4.6 23.1 5.9 21.6L13.4 12.6C15.9 9.7 17.6 8.3 19.8 10.2Z"
            fill="#FF6F2C"
          />
          <path d="M14.5 14.5L17.2 17.2M11 18.6L13.4 21M8.2 22.3L9.8 23.9" stroke="#D94A12" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.45" />
        </g>
      );

    case 'zucchini':
      return (
        <g>
          <path d="M22.5 6.5L25.5 9.5L23 11.5L20.5 9L22.5 6.5Z" fill="#187A4A" />
          <rect
            x="4.5"
            y="14"
            width="22.5"
            height="10.2"
            rx="5.1"
            transform="rotate(-40 15.7 19.1)"
            fill="#259E5E"
          />
          <path
            d="M11 21.5L20.5 13.5"
            stroke="#6FE09F"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />
        </g>
      );

    case 'cucumber':
      return (
        <g>
          {/* Back slice */}
          <circle cx="19.5" cy="13" r="8.2" fill="#1F8F53" />
          <circle cx="19.5" cy="13" r="6.2" fill="#D5F5DE" />
          <circle cx="19.5" cy="13" r="2.2" fill="#A6E6B8" />
          {/* Front overlapping slice */}
          <circle cx="12.8" cy="19" r="8.5" fill="#27A863" />
          <circle cx="12.8" cy="19" r="6.4" fill="#E3FAEA" />
          <circle cx="12.8" cy="16.2" r="1.1" fill="#82D89C" />
          <circle cx="12.8" cy="21.8" r="1.1" fill="#82D89C" />
          <circle cx="10" cy="19" r="1.1" fill="#82D89C" />
          <circle cx="15.6" cy="19" r="1.1" fill="#82D89C" />
        </g>
      );

    case 'tomato':
      return (
        <g>
          <path d="M12 10.5C14.5 7 18.5 7 21 10.5" stroke="#1E9B5B" strokeWidth="2" strokeLinecap="round" />
          <path d="M16.5 8V4.8" stroke="#1E9B5B" strokeWidth="2" strokeLinecap="round" />
          {/* Left cherry tomato */}
          <circle cx="11.5" cy="18.5" r="7" fill="#F04638" />
          <path d="M8.8 15.8C9.6 14.8 10.8 14.3 12 14.4" stroke="#FF9B91" strokeWidth="1.8" strokeLinecap="round" />
          {/* Right cherry tomato */}
          <circle cx="20.8" cy="19.5" r="6.4" fill="#E0372B" />
          <path d="M18.6 16.9C19.3 16.1 20.3 15.7 21.3 15.8" stroke="#FF9B91" strokeWidth="1.6" strokeLinecap="round" />
          {/* Star calyxes */}
          <path d="M11.5 11.8L10 13.5M11.5 11.8L13 13.5" stroke="#18874D" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M20.8 13.2L19.4 14.8M20.8 13.2L22.2 14.8" stroke="#18874D" strokeWidth="1.7" strokeLinecap="round" />
        </g>
      );

    case 'onion':
      return (
        <g>
          <path d="M16 5.5V9.5M14 6.8L16 9.5L18.2 6.8" stroke="#C78A28" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path
            d="M16 9C11 9.8 7 14 7 19C7 23.8 11 27 16 27C21 27 25 23.8 25 19C25 14 21 9.8 16 9Z"
            fill="#E8A543"
          />
          <path d="M16 9.4C13 13 12.5 22.5 16 26.6" stroke="#C97F1F" strokeWidth="1.5" strokeOpacity="0.55" />
          <path d="M16 9.4C19 13 19.5 22.5 16 26.6" stroke="#C97F1F" strokeWidth="1.5" strokeOpacity="0.55" />
        </g>
      );

    case 'feta':
      return (
        <g>
          {/* Crisp isometric 2D flat cheese cube */}
          <polygon points="16,6 26,11.2 16,16.4 6,11.2" fill="#FFFFFF" stroke="#D5DCE8" strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="6,11.2 16,16.4 16,26.2 6,21" fill="#F2F5FA" stroke="#D5DCE8" strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="26,11.2 16,16.4 16,26.2 26,21" fill="#E3E9F4" stroke="#CFD7E6" strokeWidth="1.2" strokeLinejoin="round" />
          {/* Tiny fresh herb flecks on top */}
          <circle cx="14.2" cy="11" r="1.1" fill="#22B573" />
          <circle cx="18.2" cy="10.6" r="0.9" fill="#18995C" />
          <circle cx="16.2" cy="12.6" r="0.85" fill="#34C782" />
        </g>
      );

    case 'skyr':
      return (
        <g>
          {/* Spoon handle */}
          <path d="M21 6.5L17.2 13.2" stroke="#2F86EB" strokeWidth="2.8" strokeLinecap="round" />
          {/* Yogurt mound */}
          <ellipse cx="16" cy="13.2" rx="8" ry="2.8" fill="#FFFFFF" />
          {/* Cup body */}
          <path d="M7.5 13.2H24.5L22.5 24.5C22.2 25.8 21.1 26.5 19.8 26.5H12.2C10.9 26.5 9.8 25.8 9.5 24.5L7.5 13.2Z" fill="#FFFFFF" stroke="#C5D8F2" strokeWidth="1.5" strokeLinejoin="round" />
          {/* Sky-blue dairy band */}
          <path d="M8.6 17.5H23.4L22.8 21H9.2L8.6 17.5Z" fill="#3B96F3" />
          <rect x="6.5" y="11.5" width="19" height="2.6" rx="1.3" fill="#D9EAFC" />
        </g>
      );

    case 'banana':
      return (
        <g>
          <path
            d="M22.8 6.8C24.2 12.2 22.8 19.2 17.5 23.2C13.4 26.2 8.2 26.4 5.4 24.6C8.8 23.5 12.4 21.6 15.2 18.6C18.3 15.2 19.8 11 20.4 7.2L22.8 6.8Z"
            fill="#FACC15"
          />
          <path
            d="M21.2 9.5C21.5 13.8 19.5 18.8 15 21.8"
            stroke="#E59A00"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeOpacity="0.45"
          />
          <rect x="20.4" y="5" width="2.6" height="2.8" rx="1" fill="#7A5226" />
          <circle cx="5.6" cy="24.5" r="1.2" fill="#7A5226" />
        </g>
      );

    case 'apple':
      return (
        <g>
          <path d="M16 10V6.2" stroke="#7A4F2B" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M16.6 8.5C18.5 5.4 22 4.8 23.5 6.4C22.2 8.8 19 9.5 16.6 8.5Z" fill="#22B573" />
          <path
            d="M16 11C13.2 9.2 7.5 10.6 7.5 16.8C7.5 22.4 11.4 26.6 14.5 26.6C15.4 26.6 15.8 26.1 16 26.1C16.2 26.1 16.6 26.6 17.5 26.6C20.6 26.6 24.5 22.4 24.5 16.8C24.5 10.6 18.8 9.2 16 11Z"
            fill="#F24B4B"
          />
          <path d="M11 14.2C10.5 15.5 10.5 17 11 18.3" stroke="#FFA5A5" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );

    case 'chicken':
      return (
        <g>
          {/* Warm golden roasted fillet silhouette */}
          <path
            d="M8.5 22.5C6.2 20.5 6 16.2 8.8 12.8C11.8 9.2 17.5 7.5 22.2 8.6C25.2 9.3 26.2 12.4 24.6 15.5C22.8 19 18.6 23.4 13.6 24.2C11.4 24.5 9.8 23.6 8.5 22.5Z"
            fill="#F5B971"
          />
          <path
            d="M10.5 16.5L15 11.5M13.5 19.5L19.5 12.8M17.5 20.6L22 15.5"
            stroke="#C9732B"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeOpacity="0.55"
          />
          {/* Tiny herb accent */}
          <circle cx="15.5" cy="15.8" r="1.1" fill="#22B573" />
          <circle cx="18.6" cy="14" r="0.9" fill="#22B573" />
        </g>
      );

    case 'egg':
      return (
        <g>
          {/* Crisp flat halved soft-boiled egg */}
          <path
            d="M16 5C11.2 5 7.5 11.5 7.5 18C7.5 23.2 11.2 27 16 27C20.8 27 24.5 23.2 24.5 18C24.5 11.5 20.8 5 16 5Z"
            fill="#FFFFFF"
            stroke="#E5DEC9"
            strokeWidth="1.6"
          />
          <circle cx="16" cy="19" r="5.2" fill="#FBBF24" />
          <circle cx="14.5" cy="17.4" r="1.5" fill="#FEF08A" />
        </g>
      );

    case 'almonds':
      return (
        <g>
          <path
            d="M19.5 7C23.5 9.8 24.8 15.8 22.5 20.4C19.5 21.8 15.2 19.2 14.2 14.8C13.4 11.2 16 7.8 19.5 7Z"
            fill="#C77D3E"
          />
          <path
            d="M12.2 11.5C16.8 11.5 20.2 15.6 20 21C16.4 24.6 10.6 24.5 8 20.8C6 18 8.2 12.2 12.2 11.5Z"
            fill="#DA9150"
          />
          <path d="M11 16.2C12.8 16.8 14.5 18.2 15.6 20" stroke="#9A5922" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.5" />
        </g>
      );

    case 'wheat':
      return (
        <g>
          <path d="M7.5 24.5L23.5 8.5" stroke="#D98B0C" strokeWidth="2" strokeLinecap="round" />
          <ellipse cx="14.5" cy="12" rx="2.4" ry="4" transform="rotate(-15 14.5 12)" fill="#F7B32B" />
          <ellipse cx="19" cy="8.5" rx="2.2" ry="3.6" transform="rotate(-15 19 8.5)" fill="#F7B32B" />
          <ellipse cx="20" cy="17.5" rx="4" ry="2.4" transform="rotate(-15 20 17.5)" fill="#F5A524" />
          <ellipse cx="23.5" cy="13" rx="3.6" ry="2.2" transform="rotate(-15 23.5 13)" fill="#F5A524" />
          <ellipse cx="11.5" cy="16.5" rx="2.2" ry="3.5" transform="rotate(-15 11.5 16.5)" fill="#FCD34D" />
          <ellipse cx="15.5" cy="20.8" rx="3.5" ry="2.2" transform="rotate(-15 15.5 20.8)" fill="#FCD34D" />
        </g>
      );

    case 'lentils':
      return (
        <g>
          {/* Terracotta legume dots */}
          <circle cx="11.5" cy="13.5" r="2.2" fill="#E86A33" />
          <circle cx="16" cy="12.5" r="2.2" fill="#F28C38" />
          <circle cx="20.5" cy="13.5" r="2.2" fill="#D95326" />
          <circle cx="13.8" cy="15.2" r="2" fill="#F5A524" />
          <circle cx="18.2" cy="15.2" r="2" fill="#E86A33" />
          {/* Clean flat ceramic bowl */}
          <path d="M6 16H26C26 21.8 21.5 26 16 26C10.5 26 6 21.8 6 16Z" fill="#FFFFFF" stroke="#E0CFC2" strokeWidth="1.6" />
          <path d="M9.5 19H22.5" stroke="#F0DDD0" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );

    case 'oil':
      return (
        <g>
          <rect x="13.6" y="4.5" width="4.8" height="3.2" rx="1.2" fill="#B47A42" />
          <path d="M14 7.8H18V12L22.5 16.5C23.5 17.5 24 18.8 24 20.2V22C24 24.5 22 26.5 19.5 26.5H12.5C10 26.5 8 24.5 8 22V20.2C8 18.8 8.5 17.5 9.5 16.5L14 12V7.8Z" fill="#F7E9A0" stroke="#D9B738" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M9.2 19.5H22.8V22C22.8 23.8 21.3 25.3 19.5 25.3H12.5C10.7 25.3 9.2 23.8 9.2 22V19.5Z" fill="#E5B920" />
          <path d="M21 10.5C23.5 9 26 10 26.2 12.2C24 13 21.8 12.4 21 10.5Z" fill="#22B573" />
        </g>
      );

    case 'chocolate':
      return (
        <g>
          <rect x="6.5" y="7.5" width="19" height="17" rx="3.2" fill="#5C3626" />
          <rect x="8.8" y="9.8" width="6.2" height="5.4" rx="1.2" fill="#7D4C37" />
          <rect x="17" y="9.8" width="6.2" height="5.4" rx="1.2" fill="#7D4C37" />
          <rect x="8.8" y="16.8" width="6.2" height="5.4" rx="1.2" fill="#7D4C37" />
          <rect x="17" y="16.8" width="6.2" height="5.4" rx="1.2" fill="#7D4C37" />
        </g>
      );

    case 'fish':
      return (
        <g>
          <path
            d="M7 19.5C7 14 12.2 10 19.5 10C22.8 10 25.2 11.4 26 13.5C24.5 18.8 19.2 22.8 11.5 22.8C9 22.8 7 21.4 7 19.5Z"
            fill="#FF785A"
          />
          <path d="M12 13L14.5 21.5M17 11.2L19.5 19.5M21.8 11.4L23.5 16.5" stroke="#FFE6DF" strokeWidth="1.7" strokeLinecap="round" />
        </g>
      );

    case 'drink':
      return (
        <g>
          <path d="M9.5 7.5H22.5L20.8 24.5C20.6 25.6 19.7 26.5 18.5 26.5H13.5C12.3 26.5 11.4 25.6 11.2 24.5L9.5 7.5Z" fill="#FFFFFF" stroke="#9ACAF4" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M10.8 14.5H21.2L20.2 24.2C20.1 24.8 19.6 25.2 19 25.2H13C12.4 25.2 11.9 24.8 11.8 24.2L10.8 14.5Z" fill="#52ACFB" />
        </g>
      );

    case 'jar':
    default:
      return (
        <g>
          <rect x="9" y="5" width="14" height="3.6" rx="1.8" fill="#E06A3E" />
          <rect x="7.5" y="9.5" width="17" height="16.5" rx="4.5" fill="#FFFFFF" stroke="#D3C8E8" strokeWidth="1.6" />
          <rect x="10.5" y="13.5" width="11" height="7" rx="2" fill="#F4EFFD" />
          <circle cx="16" cy="17" r="1.8" fill="#8462E8" />
        </g>
      );
  }
}
