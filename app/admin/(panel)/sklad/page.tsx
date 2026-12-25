
import Link from "next/link";

import {
  createAdminClient,
} from "../../../../lib/supabase/admin";

export const dynamic = "force-dynamic";

function formatPrice(value: number) {
  return (
    new Intl.NumberFormat("cs-CZ", {
      maximumFractionDigits: 0,
    }).format(value) + " Kč"
  );
}

export default async function StockPage() {
  const supabase = createAdminClient();

  const [
    productsResult,
    inventoryResult,
  ] = await Promise.all([
    supabase
      .from("products")
      .select("id, slug, name, image, emoji, price, active")
      .order("name", {
        ascending: true,
      }),

    supabase
      .from("product_inventory")
      .select("product_slug, stock"),
  ]);

  if (productsResult.error) {
    throw new Error(
      `Nepodařilo se načíst produkty: ${productsResult.error.message}`
    );
  }

  if (inventoryResult.error) {
    throw new Error(
      `Nepodařilo se načíst sklad: ${inventoryResult.error.message}`
    );
  }

  const inventoryMap = new Map(
    (inventoryResult.data ?? []).map((item) => [
      item.product_slug,
      Number(item.stock ?? 0),
    ])
  );

  const products = (productsResult.data ?? []).map(
    (product) => ({
      ...product,
      stock: inventoryMap.get(product.slug) ?? 0,
    })
  );

  const activeProducts = products.filter(
    (product) => product.active
  );

  const totalUnits = activeProducts.reduce(
    (sum, product) => sum + product.stock,
    0
  );

  const lowStock = activeProducts.filter(
    (product) =>
      product.stock > 0 && product.stock <= 2
  );

  const outOfStock = activeProducts.filter(
    (product) => product.stock === 0
  );

  const inactiveProducts = products.filter(
    (product) => !product.active
  );

  return (
    <main className="adminMain adminDetailPage">
      <div className="adminPageHeader">
        <div>
          <div className="adminEyebrow">
            DASHBOARD / SKLAD
          </div>

          <h1>Sklad a zásoby</h1>

          <p>
            Přehled dostupnosti produktů a aktuálních skladových zásob.
          </p>
        </div>

        <Link
          href="/admin/produkty"
          className="adminBackLink"
        >
          Správa produktů →
        </Link>
      </div>

      <section className="adminStats">
        <article className="adminStatCard">
          <span>AKTIVNÍ PRODUKTY</span>
          <strong>{activeProducts.length}</strong>
          <small>Viditelné v shopu</small>
        </article>

        <article className="adminStatCard">
          <span>KUSŮ SKLADEM</span>
          <strong>{totalUnits}</strong>
          <small>Součet aktivních produktů</small>
        </article>

        <article className="adminStatCard">
          <span>NÍZKÉ ZÁSOBY</span>
          <strong>{lowStock.length}</strong>
          <small>Jeden nebo dva kusy</small>
        </article>

        <article className="adminStatCard">
          <span>VYPRODÁNO</span>
          <strong>{outOfStock.length}</strong>
          <small>Aktivní produkty bez zásob</small>
        </article>
      </section>

      <section className="adminAnalyticsPanel adminStockPanel">
        <div className="adminAnalyticsPanelHeader">
          <div>
            <span>INVENTÁŘ</span>
            <h2>Všechny produkty</h2>
          </div>

          <span>{products.length} produktů celkem</span>
        </div>

        {products.length === 0 ? (
          <div className="adminDashboardEmpty">
            <strong>Žádné produkty</strong>
            <span>V katalogu zatím nejsou žádné produkty.</span>
          </div>
        ) : (
          <div className="adminStockTable">
            <div className="adminStockRow adminStockHead">
              <span>Produkt</span>
              <span>Cena</span>
              <span>Dostupnost</span>
              <span>Stav</span>
              <span />
            </div>

            {products.map((product) => {
              const stockLabel =
                !product.active
                  ? "Skrytý"
                  : product.stock === 0
                    ? "Vyprodáno"
                    : product.stock <= 2
                      ? "Nízký stav"
                      : "Skladem";

              const stockClass =
                !product.active
                  ? "inactive"
                  : product.stock === 0
                    ? "empty"
                    : product.stock <= 2
                      ? "low"
                      : "available";

              return (
                <div
                  className="adminStockRow"
                  key={product.id}
                >
                  <div className="adminStockProduct">
                    {product.image ? (
                      <img
                        src={product.image}
                        alt={product.name}
                      />
                    ) : (
                      <span>
                        {product.emoji || "◇"}
                      </span>
                    )}

                    <div>
                      <strong>{product.name}</strong>
                      <small>/{product.slug}</small>
                    </div>
                  </div>

                  <strong className="adminStockPrice">
                    {formatPrice(Number(product.price || 0))}
                  </strong>

                  <strong
                    className={`adminStockQuantity ${stockClass}`}
                  >
                    {product.stock} ks
                  </strong>

                  <span
                    className={`adminStockBadge ${stockClass}`}
                  >
                    {stockLabel}
                  </span>

                  <Link
                    href={`/admin/produkty/${product.id}`}
                    className="adminStockEdit"
                  >
                    Upravit →
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {inactiveProducts.length > 0 && (
        <p className="adminStockFootnote">
          V přehledu je také {inactiveProducts.length} skrytých produktů.
          Jejich skladové zásoby se nezapočítávají do souhrnných statistik.
        </p>
      )}
    </main>
  );
}
