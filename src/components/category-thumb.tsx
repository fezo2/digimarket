import { Icon } from "./icons";

// A category's artwork, or a neutral grid icon when it has none.
export function CategoryThumb({
  category,
  className = "h-10 w-10 rounded-xl text-xl",
}: {
  category: { imageUrl?: string | null; icon?: string | null };
  className?: string;
}) {
  return category.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={category.imageUrl} alt="" loading="lazy" className={`shrink-0 object-cover ${className}`} />
  ) : (
    <span className={`flex shrink-0 items-center justify-center bg-brand-50 text-brand-700 ${className}`}>
      <Icon name="grid" className="h-1/2 w-1/2" />
    </span>
  );
}
