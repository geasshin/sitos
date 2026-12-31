import { useEffect, useState } from 'react';
import type { DishStyle, FoodCategory } from '../domain/types';

import dishPasta from '../assets/dishes/pasta.webp';
import dishCurry from '../assets/dishes/curry.webp';
import dishBowl from '../assets/dishes/bowl.webp';
import dishGnocchi from '../assets/dishes/gnocchi.webp';
import dishSoup from '../assets/dishes/soup.webp';
import dishUdon from '../assets/dishes/udon.webp';
import dishChili from '../assets/dishes/chili.webp';
import dishSalad from '../assets/dishes/salad.webp';

import { FoodIcon2D } from './FoodIcons2D';

const DISH_PHOTOS: Record<DishStyle, string> = {
  pasta: dishPasta,
  curry: dishCurry,
  bowl: dishBowl,
  gnocchi: dishGnocchi,
  soup: dishSoup,
  udon: dishUdon,
  chili: dishChili,
  tacos: dishChili,
  salad: dishSalad,
  roast: dishGnocchi,
  galette: dishSalad,
  breakfast: dishBowl,
  dessert: dishSoup,
  default: dishBowl,
};

/**
 * Photographie culinaire studio en vue du dessus (bols céramique blancs) :
 * - Utilise `coverUrl` si la recette a sa propre photo,
 * - Sinon affiche la photo studio locale assortie, fondue sans couture sur la carte.
 */
export function DishVisual({
  style = 'default',
  coverUrl,
  size = 84,
  alt = '',
  className = '',
}: {
  style?: DishStyle;
  coverUrl?: string;
  size?: number;
  alt?: string;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [coverUrl]);

  if (coverUrl && !imgFailed) {
    return (
      <div
        className={`studio-dish-wrap shrink-0 overflow-hidden select-none ${className}`}
        style={{ width: size, height: size }}
      >
        <img
          src={coverUrl}
          alt={alt}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
          draggable={false}
        />
      </div>
    );
  }

  const src = DISH_PHOTOS[style] ?? DISH_PHOTOS.default;

  return (
    <div
      className={`relative shrink-0 select-none flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="w-full h-full object-contain mix-blend-multiply"
        style={{ filter: 'contrast(1.02) saturate(1.04)' }}
      />
    </div>
  );
}

/**
 * Illustration vectorielle 2D éditoriale plate pour chaque aliment (zéro 3D, zéro emoji).
 */
export function FoodChipVisual({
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
  return <FoodIcon2D category={category} foodId={foodId} size={size} naked={naked} />;
}
