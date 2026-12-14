"use client";
// The square at the top of the sign-in pages: the Agency team logo when there is one, else the site's first letter.
import { useAdminBrand } from "./admin-brand-context";

export function EntryLogo({ name }: { name: string }) {
  const brand = useAdminBrand();
  if (brand.logoUrl)
    // eslint-disable-next-line @next/next/no-img-element -- the uploaded logo, shown as it is
    return <img className="oks-gate-logo" src={brand.logoUrl} alt="" width={40} height={40} />;
  return (
    <span className="oks-gate-logo" aria-hidden="true">
      {name.trim().charAt(0).toUpperCase() || "·"}
    </span>
  );
}
