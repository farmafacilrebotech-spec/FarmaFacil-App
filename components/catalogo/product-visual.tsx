import { resolveMasterCategoryIcon } from '@/lib/catalog/category-icons';
import { resolveProductIllustration } from '@/lib/catalog/product-illustration';
import { resolveCatalogCategoryIcon } from '@/lib/catalog/taxonomy';

export function ProductVisual({
  name,
  category,
  subcategory,
  imageUrl,
  authorizedPhoto = false,
  className,
  size = 96,
}: {
  name: string;
  category?: string | null;
  subcategory?: string | null;
  imageUrl?: string | null;
  authorizedPhoto?: boolean;
  className?: string;
  size?: number;
}) {
  const categoryIcon = resolveCatalogCategoryIcon(category ?? null) ?? resolveMasterCategoryIcon(category ?? null);
  const illustration = resolveProductIllustration(
    { name, category: category ?? null, subcategory: subcategory ?? null },
    categoryIcon ? { src: categoryIcon.iconSrc, slug: categoryIcon.slug } : null
  );
  const src = authorizedPhoto && imageUrl ? imageUrl : illustration.src;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className={className ?? 'h-full w-full object-contain'}
      data-illustration-kind={authorizedPhoto && imageUrl ? 'photo' : illustration.kind}
      data-illustration-slug={authorizedPhoto && imageUrl ? 'authorized-photo' : illustration.slug}
      draggable={false}
    />
  );
}
