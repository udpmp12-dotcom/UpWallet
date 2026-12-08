import type { Brand } from "@/modules/tenants/brand";

/** Cabecera con la marca del negocio para la pagina publica de registro. */
export function BrandHeader({ name, slug, brand }: { name: string; slug: string; brand: Brand }) {
  return (
    <header className="brand-head" style={{ background: brand.color, color: brand.textColor }}>
      {brand.logoVersion ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/brand/${slug}/logo?v=${brand.logoVersion}`} alt="" width={48} height={48} className="stamp-logo" />
      ) : (
        <span className="stamp-logo" aria-hidden="true">
          {name.charAt(0).toUpperCase()}
        </span>
      )}
      <h1>{name}</h1>
    </header>
  );
}
