import Link from "next/link";

import { createAdminClient } from "../../../lib/supabase/admin";

export const dynamic = "force-dynamic";

type Order = {
  id: string;
  order_number: string | null;
  customer_name: string | null;
  customer_email: string | null;
  total_price: number;
  status: string;
  created_at: string;
};

type InventoryItem = {
  product_slug: string;
  stock: number;
};

type Product = {
  id: string;
  slug: string;
  name: string;
  image: string | null;
  emoji: string | null;
  active: boolean;
  low_stock_threshold: number;
};

function formatPrice(price: number) {
  return (
    new Intl.NumberFormat("cs-CZ", {
      maximumFractionDigits: 0,
    }).format(price) + " Kč"
  );
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("cs-CZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Prague",
  }).format(new Date(date));
}

function getStatusLabel(status: string) {
  const labels: Record<string, string> = {
    new: "Nová",
    awaiting_payment: "Čeká na platbu",
    paid: "Zaplaceno",
    processing: "Zpracovává se",
    shipped: "Odesláno",
    completed: "Dokončeno",
    cancelled: "Zrušeno",
  };

  return labels[status] ?? status;
}

function getStatusClass(status: string) {
  const classes: Record<string, string> = {
    new: "new",
    awaiting_payment: "waiting",
    paid: "paid",
    processing: "processing",
    shipped: "shipped",
    completed: "completed",
    cancelled: "cancelled",
  };

  return classes[status] ?? "default";
}

const movementLabels: Record<string, string> = {
  initial: "Počáteční stav",
  purchase: "Příjem zboží",
  adjustment: "Úprava skladu",
  sale: "Prodej",
  return: "Vratka",
};

export default async function AdminDashboardPage() {
  const supabase = createAdminClient();

  const now = new Date();

  const sixMonthsAgo = new Date(
    now.getFullYear(),
    now.getMonth() - 5,
    1
  );

  const [
    ordersResult,
    newOrdersResult,
    waitingOrdersResult,
    recentOrdersResult,
    paidOrdersResult,
    inventoryResult,
    productsResult,
    movementsResult,
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true }),

    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "new"),

    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "awaiting_payment"),

    supabase
      .from("orders")
      .select(
        "id, order_number, customer_name, customer_email, total_price, status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(6),

    supabase
      .from("orders")
      .select("total_price, created_at, status, refunded_at")
      .eq("payment_status", "paid")
      .gte("created_at", sixMonthsAgo.toISOString()),

    supabase
      .from("product_inventory")
      .select("product_slug, stock"),

    supabase
      .from("products")
      .select(
        "id, slug, name, image, emoji, active, low_stock_threshold"
      )
      .eq("active", true),

    supabase
      .from("stock_movements")
      .select(
        "id, product_name, product_slug, movement_type, quantity_delta, stock_after, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(6),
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

  if (ordersResult.error) {
    throw new Error(
      `Nepodařilo se načíst objednávky: ${ordersResult.error.message}`
    );
  }

  if (newOrdersResult.error || waitingOrdersResult.error) {
    throw new Error("Nepodařilo se načíst čekající objednávky.");
  }

  if (recentOrdersResult.error) {
    throw new Error(
      `Nepodařilo se načíst poslední objednávky: ${recentOrdersResult.error.message}`
    );
  }

  if (paidOrdersResult.error) {
    throw new Error(
      `Nepodařilo se načíst tržby: ${paidOrdersResult.error.message}`
    );
  }

  if (movementsResult.error) {
    throw new Error(
      `Nepodařilo se načíst skladové pohyby: ${movementsResult.error.message}`
    );
  }

  const recentOrders = (recentOrdersResult.data ?? []) as Order[];
  const inventory = (inventoryResult.data ?? []) as InventoryItem[];
  const products = (productsResult.data ?? []) as Product[];
  const movements = movementsResult.data ?? [];

  const paidOrders = (paidOrdersResult.data ?? []).filter(
    (order) => order.status !== "cancelled" && !order.refunded_at
  );

  const totalOrders = ordersResult.count ?? 0;
  const newOrders = newOrdersResult.count ?? 0;
  const waitingOrders = waitingOrdersResult.count ?? 0;

  const inventoryBySlug = new Map(
    inventory.map((item) => [
      item.product_slug,
      Number(item.stock || 0),
    ])
  );

  const stockUnits = products.reduce(
    (total, product) =>
      total + (inventoryBySlug.get(product.slug) ?? 0),
    0
  );

  const stockAlertProducts = products
    .map((product) => ({
      id: product.id,
      slug: product.slug,
      name: product.name,
      image: product.image,
      emoji: product.emoji,
      stock: inventoryBySlug.get(product.slug) ?? 0,
      threshold: Number(product.low_stock_threshold ?? 2),
    }))
    .filter((product) => product.stock <= product.threshold)
    .sort((a, b) => a.stock - b.stock);

  const outOfStockProducts = stockAlertProducts.filter(
    (product) => product.stock === 0
  );

  const lowStockProducts = stockAlertProducts.filter(
    (product) => product.stock > 0
  );

  const totalRevenue = paidOrders.reduce(
    (total, order) => total + Number(order.total_price || 0),
    0
  );

  const averageOrderValue =
    paidOrders.length > 0
      ? totalRevenue / paidOrders.length
      : 0;

  const monthlyRevenue = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(
      now.getFullYear(),
      now.getMonth() - 5 + index,
      1
    );

    const monthOrders = paidOrders.filter((order) => {
      const orderDate = new Date(order.created_at);

      return (
        orderDate.getMonth() === date.getMonth() &&
        orderDate.getFullYear() === date.getFullYear()
      );
    });

    return {
      label: new Intl.DateTimeFormat("cs-CZ", {
        month: "short",
      }).format(date),
      revenue: monthOrders.reduce(
        (total, order) => total + Number(order.total_price || 0),
        0
      ),
    };
  });

  const maxMonthlyRevenue = Math.max(
    ...monthlyRevenue.map((month) => month.revenue),
    1
  );

  const alertCount =
    newOrders +
    waitingOrders +
    outOfStockProducts.length +
    lowStockProducts.length;

  return (
    <main className="adminDashboard">
      <header className="adminDashboardHeader">
        <div>
          <div className="adminEyebrow">CARDORRA / ADMIN</div>

          <h1>Přehled shopu</h1>

          <p>
            Aktuální přehled objednávek, tržeb a skladových zásob.
          </p>
        </div>

        <div className="adminDashboardHeaderRight">
          <span>
            {new Intl.DateTimeFormat("cs-CZ", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            }).format(now)}
          </span>

          <Link
            href="/admin/produkty/novy"
            className="adminPrimaryButton"
          >
            + Přidat produkt
          </Link>
        </div>
      </header>

      <section className="adminDashboardStats">
        <article className="adminDashboardStat">
          <div className="adminDashboardStatTop">
            <span>CELKEM OBJEDNÁVEK</span>
            <span className="adminDashboardStatIcon">▤</span>
          </div>

          <strong>{totalOrders}</strong>
          <small>Všechny objednávky v systému</small>
        </article>

        <article className="adminDashboardStat">
          <div className="adminDashboardStatTop">
            <span>TRŽBY ZA 6 MĚSÍCŮ</span>
            <span className="adminDashboardStatIcon">↗</span>
          </div>

          <strong>{formatPrice(totalRevenue)}</strong>

          <small>
            Průměrná objednávka: {formatPrice(averageOrderValue)}
          </small>
        </article>

        <article className="adminDashboardStat">
          <div className="adminDashboardStatTop">
            <span>ČEKAJÍCÍ OBJEDNÁVKY</span>
            <span className="adminDashboardStatIcon">◷</span>
          </div>

          <strong>{newOrders + waitingOrders}</strong>

          <small>
            {newOrders} nových · {waitingOrders} čeká na platbu
          </small>
        </article>

        <article className="adminDashboardStat">
          <div className="adminDashboardStatTop">
            <span>SKLADOVÉ ZÁSOBY</span>
            <span className="adminDashboardStatIcon">◇</span>
          </div>

          <strong>{stockUnits}</strong>

          <small>
            {stockAlertProducts.length} produktů k doplnění
          </small>
        </article>
      </section>

      <section className="adminDashboardGrid">
        <article className="adminDashboardPanel adminRevenuePanel">
          <div className="adminPanelHeader">
            <div>
              <span>FINANCE</span>
              <h2>Vývoj tržeb</h2>
            </div>

            <span className="adminPanelPeriod">
              Posledních 6 měsíců
            </span>
          </div>

          <div className="adminRevenueTotal">
            {formatPrice(totalRevenue)}
          </div>

          <div className="adminRevenueChart">
            {monthlyRevenue.map((month, index) => (
              <div
                className="adminRevenueColumn"
                key={`${month.label}-${index}`}
              >
                <div className="adminRevenueBarWrapper">
                  <div
                    className="adminRevenueBar"
                    style={{
                      height: `${
                        Math.max(
                          (month.revenue / maxMonthlyRevenue) * 100,
                          month.revenue > 0 ? 5 : 0
                        )
                      }%`,
                    }}
                    title={formatPrice(month.revenue)}
                  />
                </div>

                <span>{month.label}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="adminDashboardPanel adminQuickPanel">
          <div className="adminPanelHeader">
            <div>
              <span>NAVIGACE</span>
              <h2>Rychlé akce</h2>
            </div>
          </div>

          <div className="adminQuickActions">
            <Link href="/admin/produkty/novy">
              <span>＋</span>
              <div>
                <strong>Přidat produkt</strong>
                <small>Vytvořit nový produkt v shopu</small>
              </div>
              <b>→</b>
            </Link>

            <Link href="/admin/sklad">
              <span>◇</span>
              <div>
                <strong>Příjem zboží</strong>
                <small>Zapsat dodávku a nákupní cenu</small>
              </div>
              <b>→</b>
            </Link>

            <Link href="/admin/objednavky">
              <span>▤</span>
              <div>
                <strong>Správa objednávek</strong>
                <small>Zobrazit a vyřídit objednávky</small>
              </div>
              <b>→</b>
            </Link>

            <Link href="/admin/analytika">
              <span>↗</span>
              <div>
                <strong>Analytika</strong>
                <small>Tržby, náklady a marže</small>
              </div>
              <b>→</b>
            </Link>

            <Link href="/admin/zakaznici">
              <span>◎</span>
              <div>
                <strong>Zákazníci</strong>
                <small>Profily a historie nákupů</small>
              </div>
              <b>→</b>
            </Link>

            <Link href="/">
              <span>↗</span>
              <div>
                <strong>Otevřít Cardorru</strong>
                <small>Přejít do veřejného shopu</small>
              </div>
              <b>→</b>
            </Link>
          </div>
        </article>
      </section>

      <section className="adminDashboardGrid adminDashboardBottom">
        <article className="adminDashboardPanel adminRecentOrders">
          <div className="adminPanelHeader">
            <div>
              <span>PŘEHLED PRODEJŮ</span>
              <h2>Poslední objednávky</h2>
            </div>

            <Link href="/admin/objednavky">
              Zobrazit všechny →
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="adminDashboardEmpty">
              <strong>Zatím žádné objednávky</strong>
              <span>
                Jakmile zákazník vytvoří objednávku, zobrazí se tady.
              </span>
            </div>
          ) : (
            <div className="adminDashboardOrderList">
              {recentOrders.map((order) => (
                <Link
                  href={`/admin/objednavky/${order.id}`}
                  className="adminDashboardOrder"
                  key={order.id}
                >
                  <div className="adminDashboardOrderMain">
                    <strong>
                      #{order.order_number ?? order.id.slice(0, 8)}
                    </strong>

                    <span>
                      {order.customer_name || "Neznámý zákazník"}
                    </span>
                  </div>

                  <div className="adminDashboardOrderMeta">
                    <span>{formatDate(order.created_at)}</span>

                    <span
                      className={`adminDashboardStatus ${getStatusClass(
                        order.status
                      )}`}
                    >
                      {getStatusLabel(order.status)}
                    </span>

                    <strong>
                      {formatPrice(Number(order.total_price || 0))}
                    </strong>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </article>

        <article className="adminDashboardPanel adminLowStock">
          <div className="adminPanelHeader">
            <div>
              <span>UPOZORNĚNÍ</span>
              <h2>Důležité události</h2>
            </div>

            <span>{alertCount} upozornění</span>
          </div>

          <div className="adminLowStockList">
            {newOrders > 0 && (
              <Link
                href="/admin/objednavky?status=new"
                className="adminLowStockItem"
              >
                <div className="adminLowStockProduct">
                  <span>▤</span>
                  <strong>Nové objednávky</strong>
                </div>
                <span className="adminLowStockCount">{newOrders}</span>
              </Link>
            )}

            {waitingOrders > 0 && (
              <Link
                href="/admin/objednavky?status=awaiting_payment"
                className="adminLowStockItem"
              >
                <div className="adminLowStockProduct">
                  <span>◷</span>
                  <strong>Čekají na platbu</strong>
                </div>
                <span className="adminLowStockCount">
                  {waitingOrders}
                </span>
              </Link>
            )}

            {outOfStockProducts.length > 0 && (
              <Link href="/admin/sklad" className="adminLowStockItem">
                <div className="adminLowStockProduct">
                  <span>!</span>
                  <strong>Vyprodané produkty</strong>
                </div>
                <span className="adminLowStockCount empty">
                  {outOfStockProducts.length}
                </span>
              </Link>
            )}

            {lowStockProducts.length > 0 && (
              <Link href="/admin/sklad" className="adminLowStockItem">
                <div className="adminLowStockProduct">
                  <span>◇</span>
                  <strong>Nízké zásoby</strong>
                </div>
                <span className="adminLowStockCount">
                  {lowStockProducts.length}
                </span>
              </Link>
            )}

            {alertCount === 0 && (
              <div className="adminDashboardEmpty">
                <strong>Všechno v pořádku</strong>
                <span>Žádná nová objednávka ani nízká zásoba.</span>
              </div>
            )}
          </div>

          {stockAlertProducts.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="adminPanelHeader">
                <div>
                  <span>SKLAD</span>
                  <h2>Produkty k doplnění</h2>
                </div>

                <Link href="/admin/sklad">Sklad →</Link>
              </div>

              <div className="adminLowStockList">
                {stockAlertProducts.slice(0, 5).map((product) => (
                  <Link
                    href={`/admin/produkty/${product.id}`}
                    className="adminLowStockItem"
                    key={product.id}
                  >
                    <div className="adminLowStockProduct">
                      {product.image ? (
                        <img src={product.image} alt={product.name} />
                      ) : (
                        <span>{product.emoji || "◇"}</span>
                      )}

                      <strong>{product.name}</strong>
                    </div>

                    <span
                      className={
                        product.stock === 0
                          ? "adminLowStockCount empty"
                          : "adminLowStockCount"
                      }
                    >
                      {product.stock} / {product.threshold} ks
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </article>
      </section>

      <section className="adminDashboardPanel" style={{ marginTop: 22 }}>
        <div className="adminPanelHeader">
          <div>
            <span>SKLAD</span>
            <h2>Poslední skladové pohyby</h2>
          </div>

          <Link href="/admin/sklad">Otevřít sklad →</Link>
        </div>

        {movements.length === 0 ? (
          <div className="adminDashboardEmpty">
            <strong>Zatím žádné skladové pohyby</strong>
            <span>
              Příjmy, vratky a úpravy zásob se budou zobrazovat zde.
            </span>
          </div>
        ) : (
          <div className="adminCustomerOrders">
            {movements.map((movement) => (
              <div className="adminCustomerOrder" key={movement.id}>
                <div>
                  <strong>{movement.product_name}</strong>
                  <span>
                    {movementLabels[movement.movement_type] ??
                      movement.movement_type}
                    {" · "}
                    {formatDate(movement.created_at)}
                  </span>
                </div>

                <div>
                  <strong
                    style={{
                      color:
                        movement.quantity_delta > 0
                          ? "#a7ff54"
                          : "#ff7777",
                    }}
                  >
                    {movement.quantity_delta > 0 ? "+" : ""}
                    {movement.quantity_delta} ks
                  </strong>
                  <span>Nový stav: {movement.stock_after} ks</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}