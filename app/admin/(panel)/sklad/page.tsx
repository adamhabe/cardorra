import Link from "next/link";

import { createAdminClient } from "../../../../lib/supabase/admin";
import {
  recordStockMovement,
  updateLowStockThreshold,
} from "./actions";

export const dynamic = "force-dynamic";

function formatPrice(value: number | null | undefined) {
  if (value === null || value === undefined) return "Neuvedeno";

  return (
    new Intl.NumberFormat("cs-CZ", {
      maximumFractionDigits: 2,
    }).format(value) + " Kč"
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("cs-CZ", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Prague",
  }).format(new Date(value));
}

const movementLabels: Record<string, string> = {
  initial: "Počáteční stav",
  purchase: "Příjem zboží",
  adjustment: "Úprava skladu",
  sale: "Prodej",
  return: "Vratka",
};

const stockGridColumns =
  "minmax(190px, 1.7fr) minmax(85px, .7fr) minmax(75px, .6fr) minmax(95px, .7fr) minmax(115px, .9fr) 80px";

type Props = {
  searchParams: Promise<{
    error?: string;
    saved?: string;
  }>;
};

export default async function StockPage({ searchParams }: Props) {
  const params = await searchParams;
  const supabase = createAdminClient();

  const [productsResult, inventoryResult, movementsResult] =
    await Promise.all([
      supabase
        .from("products")
        .select(
          "id, slug, name, image, emoji, price, purchase_price, active, low_stock_threshold"
        )
        .order("name", { ascending: true }),

      supabase
        .from("product_inventory")
        .select("product_slug, stock"),

      supabase
        .from("stock_movements")
        .select(
          "id, product_slug, product_name, movement_type, quantity_delta, stock_before, stock_after, unit_cost, note, created_by, created_at"
        )
        .order("created_at", { ascending: false })
        .limit(40),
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

  if (movementsResult.error) {
    throw new Error(
      `Nepodařilo se načíst historii skladu: ${movementsResult.error.message}`
    );
  }

  const inventoryMap = new Map(
    (inventoryResult.data ?? []).map((item) => [
      item.product_slug,
      Number(item.stock ?? 0),
    ])
  );

  const products = (productsResult.data ?? []).map((product) => ({
    ...product,
    stock: inventoryMap.get(product.slug) ?? 0,
    threshold: Number(product.low_stock_threshold ?? 2),
  }));

  const activeProducts = products.filter((product) => product.active);

  const totalUnits = activeProducts.reduce(
    (sum, product) => sum + product.stock,
    0
  );

  const lowStock = activeProducts.filter(
    (product) =>
      product.stock > 0 && product.stock <= product.threshold
  );

  const outOfStock = activeProducts.filter(
    (product) => product.stock === 0
  );

  const inactiveProducts = products.filter((product) => !product.active);

  const movements = movementsResult.data ?? [];

  const errorMessages: Record<string, string> = {
    invalid: "Zkontroluj vybraný produkt, typ pohybu a množství.",
    direction: "Příjem a vratka musí mít kladné množství.",
    cost: "Nákupní cena musí být platné nezáporné číslo.",
    threshold: "Limit nízkých zásob musí být celé číslo od 0 do 9999.",
    "threshold-save": "Limit zásob se nepodařilo uložit.",
  };

  const successMessages: Record<string, string> = {
    movement: "Skladový pohyb byl úspěšně zaznamenán.",
    threshold: "Limit nízkých zásob byl uložen.",
  };

  return (
    <main className="adminMain adminDetailPage">
      <div className="adminPageHeader">
        <div>
          <div className="adminEyebrow">DASHBOARD / SKLAD</div>
          <h1>Sklad a zásoby</h1>
          <p>
            Příjem zboží, skladové pohyby, nákupní ceny a upozornění na
            docházející zásoby.
          </p>
        </div>

        <Link href="/admin/produkty" className="adminBackLink">
          Správa produktů →
        </Link>
      </div>

      {params.error && (
        <div className="adminAnalyticsPanel" style={{ marginBottom: 20 }}>
          <strong>Akci se nepodařilo dokončit.</strong>
          <p>
            {errorMessages[params.error] ??
              `Chyba: ${params.error}`}
          </p>
        </div>
      )}

      {params.saved && (
        <div className="adminAnalyticsPanel" style={{ marginBottom: 20 }}>
          <strong>
            {successMessages[params.saved] ?? "Změny byly uloženy."}
          </strong>
        </div>
      )}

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
          <small>Pod nastaveným limitem produktu</small>
        </article>

        <article className="adminStatCard">
          <span>VYPRODÁNO</span>
          <strong>{outOfStock.length}</strong>
          <small>Aktivní produkty bez zásob</small>
        </article>
      </section>

      <section className="adminAnalyticsPanel" style={{ marginBottom: 24 }}>
        <div className="adminAnalyticsPanelHeader">
          <div>
            <span>SKLADOVÁ OPERACE</span>
            <h2>Zaznamenat pohyb</h2>
          </div>
        </div>

        <form
          action={recordStockMovement}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 14,
            padding: 18,
          }}
        >
          <label>
            <span>Produkt</span>
            <select
              name="product_slug"
              required
              defaultValue=""
              style={{ width: "100%", padding: 12, marginTop: 6 }}
            >
              <option value="" disabled>
                Vyber produkt
              </option>
              {products.map((product) => (
                <option key={product.id} value={product.slug}>
                  {product.name} ({product.stock} ks)
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Typ pohybu</span>
            <select
              name="movement_type"
              required
              defaultValue="purchase"
              style={{ width: "100%", padding: 12, marginTop: 6 }}
            >
              <option value="purchase">Příjem zboží</option>
              <option value="adjustment">Úprava skladu</option>
              <option value="return">Vratka</option>
            </select>
          </label>

          <label>
            <span>Množství (+ / −)</span>
            <input
              name="quantity_delta"
              type="number"
              step="1"
              required
              placeholder="Např. 10 nebo -2"
              style={{ width: "100%", padding: 12, marginTop: 6 }}
            />
          </label>

          <label>
            <span>Nákupní cena za kus</span>
            <input
              name="unit_cost"
              type="number"
              min="0"
              step="0.01"
              placeholder="Např. 850"
              style={{ width: "100%", padding: 12, marginTop: 6 }}
            />
          </label>

          <label style={{ gridColumn: "1 / -1" }}>
            <span>Poznámka</span>
            <input
              name="note"
              maxLength={500}
              placeholder="Např. Příjem od dodavatele..."
              style={{ width: "100%", padding: 12, marginTop: 6 }}
            />
          </label>

          <div style={{ gridColumn: "1 / -1" }}>
            <button type="submit" className="adminPrimaryButton">
              Zaznamenat pohyb
            </button>
          </div>
        </form>

        <p style={{ padding: "0 18px 18px", opacity: 0.7 }}>
          Příjem a vratka vždy přidávají kusy. U úpravy skladu můžeš použít
          kladné i záporné číslo. Vyplněná nákupní cena aktualizuje také
          aktuální nákupní cenu produktu.
        </p>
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
          <div
            className="adminStockTable"
            style={{ overflowX: "auto" }}
          >
            <div
              className="adminStockRow adminStockHead"
              style={{
                gridTemplateColumns: stockGridColumns,
                minWidth: 820,
              }}
            >
              <span>Produkt</span>
              <span>Cena</span>
              <span>Dostupnost</span>
              <span>Stav</span>
              <span>Limit</span>
              <span />
            </div>

            {products.map((product) => {
              const stockLabel = !product.active
                ? "Skrytý"
                : product.stock === 0
                  ? "Vyprodáno"
                  : product.stock <= product.threshold
                    ? "Nízký stav"
                    : "Skladem";

              const stockClass = !product.active
                ? "inactive"
                : product.stock === 0
                  ? "empty"
                  : product.stock <= product.threshold
                    ? "low"
                    : "available";

              return (
                <div
                  className="adminStockRow"
                  key={product.id}
                  style={{
                    gridTemplateColumns: stockGridColumns,
                    minWidth: 820,
                  }}
                >
                  <div className="adminStockProduct">
                    {product.image ? (
                      <img src={product.image} alt={product.name} />
                    ) : (
                      <span>{product.emoji || "◇"}</span>
                    )}

                    <div>
                      <strong>{product.name}</strong>
                      <small>/{product.slug}</small>
                      <small>
                        Nákup: {formatPrice(product.purchase_price)}
                      </small>
                    </div>
                  </div>

                  <strong className="adminStockPrice">
                    {formatPrice(Number(product.price || 0))}
                  </strong>

                  <strong className={`adminStockQuantity ${stockClass}`}>
                    {product.stock} ks
                  </strong>

                  <span className={`adminStockBadge ${stockClass}`}>
                    {stockLabel}
                  </span>

                  <form
                    action={updateLowStockThreshold}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <input
                      type="hidden"
                      name="product_slug"
                      value={product.slug}
                    />
                    <input
                      type="number"
                      name="low_stock_threshold"
                      min="0"
                      max="9999"
                      defaultValue={product.threshold}
                      aria-label={`Limit nízkých zásob pro ${product.name}`}
                      style={{ width: 62, padding: 7 }}
                    />
                    <button type="submit" className="adminStockEdit">
                      Uložit
                    </button>
                  </form>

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

      <section className="adminAnalyticsPanel" style={{ marginTop: 24 }}>
        <div className="adminAnalyticsPanelHeader">
          <div>
            <span>HISTORIE</span>
            <h2>Posledních 40 skladových pohybů</h2>
          </div>
          <span>{movements.length} záznamů</span>
        </div>

        {movements.length === 0 ? (
          <div className="adminDashboardEmpty">
            <strong>Zatím žádné pohyby</strong>
            <span>Nové příjmy, vratky a úpravy se zobrazí zde.</span>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {[
                    "Datum",
                    "Produkt",
                    "Typ",
                    "Změna",
                    "Před",
                    "Po",
                    "Cena / ks",
                    "Poznámka",
                  ].map((label) => (
                    <th
                      key={label}
                      style={{
                        textAlign: "left",
                        padding: 12,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td style={{ padding: 12, whiteSpace: "nowrap" }}>
                      {formatDate(movement.created_at)}
                    </td>
                    <td style={{ padding: 12 }}>
                      <strong>{movement.product_name}</strong>
                      <small style={{ display: "block", opacity: 0.6 }}>
                        {movement.product_slug}
                      </small>
                    </td>
                    <td style={{ padding: 12 }}>
                      {movementLabels[movement.movement_type] ??
                        movement.movement_type}
                    </td>
                    <td
                      style={{
                        padding: 12,
                        fontWeight: 700,
                        color:
                          movement.quantity_delta > 0
                            ? "#a7ff54"
                            : "#ff7777",
                      }}
                    >
                      {movement.quantity_delta > 0 ? "+" : ""}
                      {movement.quantity_delta}
                    </td>
                    <td style={{ padding: 12 }}>{movement.stock_before}</td>
                    <td style={{ padding: 12 }}>{movement.stock_after}</td>
                    <td style={{ padding: 12 }}>
                      {formatPrice(movement.unit_cost)}
                    </td>
                    <td style={{ padding: 12 }}>
                      {movement.note || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {inactiveProducts.length > 0 && (
        <p className="adminStockFootnote">
          V přehledu je také {inactiveProducts.length} skrytých produktů.
          Jejich zásoby se nezapočítávají do souhrnných statistik.
        </p>
      )}
    </main>
  );
}