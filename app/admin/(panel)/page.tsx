
import Link from "next/link";

import {
  createAdminClient,
} from "../../../lib/supabase/admin";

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
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("id", {
        count: "exact",
        head: true,
      }),

    supabase
      .from("orders")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "new"),

    supabase
      .from("orders")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "awaiting_payment"),

    supabase
      .from("orders")
      .select(`
        id,
        order_number,
        customer_name,
        customer_email,
        total_price,
        status,
        created_at
      `)
      .order("created_at", {
        ascending: false,
      })
      .limit(6),

    supabase
      .from("orders")
      .select("total_price, created_at")
      .eq("payment_status", "paid")
      .gte(
        "created_at",
        sixMonthsAgo.toISOString()
      ),

    supabase
      .from("product_inventory")
      .select("product_slug, stock"),

    supabase
      .from("products")
      .select("id, slug, name, image, emoji, active")
      .eq("active", true),
  ]);

  const recentOrders =
    (recentOrdersResult.data ?? []) as Order[];

  const inventory =
    (inventoryResult.data ?? []) as InventoryItem[];

  const products =
    (productsResult.data ?? []) as Product[];

  const paidOrders =
    paidOrdersResult.data ?? [];

  const totalOrders =
    ordersResult.count ?? 0;

  const newOrders =
    newOrdersResult.count ?? 0;

  const waitingOrders =
    waitingOrdersResult.count ?? 0;

  const stockUnits = inventory.reduce(
    (total, item) =>
      total + Number(item.stock || 0),
    0
  );

  const inventoryBySlug = new Map(
    inventory.map((item) => [
      item.product_slug,
      Number(item.stock || 0),
    ])
  );

  const lowStockProducts = products
    .map((product) => ({
      id: product.id,
      slug: product.slug,
      name: product.name,
      image: product.image,
      emoji: product.emoji,
      stock: inventoryBySlug.get(product.slug) ?? 0,
    }))
    .filter((product) => product.stock <= 2)
    .sort((a, b) => a.stock - b.stock);

  const totalRevenue = paidOrders.reduce(
    (total, order) =>
      total + Number(order.total_price || 0),
    0
  );

  const averageOrderValue =
    paidOrders.length > 0
      ? totalRevenue / paidOrders.length
      : 0;

  const monthlyRevenue = Array.from(
    { length: 6 },
    (_, index) => {
      const date = new Date(
        now.getFullYear(),
        now.getMonth() - 5 + index,
        1
      );

      const monthOrders = paidOrders.filter(
        (order) => {
          const orderDate = new Date(order.created_at);

          return (
            orderDate.getMonth() === date.getMonth() &&
            orderDate.getFullYear() === date.getFullYear()
          );
        }
      );

      return {
        label: new Intl.DateTimeFormat("cs-CZ", {
          month: "short",
        }).format(date),
        revenue: monthOrders.reduce(
          (total, order) =>
            total + Number(order.total_price || 0),
          0
        ),
      };
    }
  );

  const maxMonthlyRevenue = Math.max(
    ...monthlyRevenue.map((month) => month.revenue),
    1
  );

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

  return (
    <main className="adminDashboard">
      <header className="adminDashboardHeader">
        <div>
          <div className="adminEyebrow">
            CARDORRA / ADMIN
          </div>

          <h1>
            Přehled shopu
          </h1>

          <p>
            Vítej zpět. Tady máš aktuální přehled
            toho, co se v Cardorře děje.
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
            {lowStockProducts.length} produktů s nízkým skladem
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
            {monthlyRevenue.map((month) => (
              <div
                className="adminRevenueColumn"
                key={month.label}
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

            <Link href="/admin/objednavky">
              <span>▤</span>
              <div>
                <strong>Správa objednávek</strong>
                <small>Zobrazit a vyřídit objednávky</small>
              </div>
              <b>→</b>
            </Link>

            <Link href="/admin/produkty">
              <span>◇</span>
              <div>
                <strong>Správa produktů</strong>
                <small>Upravit produkty a sklad</small>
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
                Jakmile zákazník vytvoří objednávku,
                zobrazí se tady.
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
              <span>SKLAD</span>
              <h2>Nízké zásoby</h2>
            </div>

            <Link href="/admin/produkty">
              Produkty →
            </Link>
          </div>

          {lowStockProducts.length === 0 ? (
            <div className="adminDashboardEmpty">
              <strong>Všechno v pořádku</strong>
              <span>
                Žádný aktivní produkt nemá sklad dva kusy nebo méně.
              </span>
            </div>
          ) : (
            <div className="adminLowStockList">
              {lowStockProducts.slice(0, 6).map((product) => (
                <Link
                  href={`/admin/produkty/${product.id}`}
                  className="adminLowStockItem"
                  key={product.id}
                >
                  <div className="adminLowStockProduct">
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

                    <strong>{product.name}</strong>
                  </div>

                  <span
                    className={
                      product.stock === 0
                        ? "adminLowStockCount empty"
                        : "adminLowStockCount"
                    }
                  >
                    {product.stock} ks
                  </span>
                </Link>
              ))}
            </div>
          )}
        </article>
      </section>
    </main>
  );
}
