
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

export default async function AnalyticsPage() {
  const supabase = createAdminClient();

  const now = new Date();
  const start = new Date(
    now.getFullYear(),
    now.getMonth() - 11,
    1
  );

  const [
    paidResult,
    allOrdersResult,
    newResult,
    processingResult,
    shippedResult,
    cancelledResult,
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("total_price, created_at")
      .eq("payment_status", "paid")
      .gte("created_at", start.toISOString()),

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
      .eq("status", "processing"),

    supabase
      .from("orders")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "shipped"),

    supabase
      .from("orders")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "cancelled"),
  ]);

  const paidOrders = paidResult.data ?? [];

  const revenue = paidOrders.reduce(
    (sum, order) =>
      sum + Number(order.total_price || 0),
    0
  );

  const average = paidOrders.length
    ? revenue / paidOrders.length
    : 0;

  const months = Array.from(
    { length: 12 },
    (_, index) => {
      const date = new Date(
        now.getFullYear(),
        now.getMonth() - 11 + index,
        1
      );

      const matching = paidOrders.filter((order) => {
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
        revenue: matching.reduce(
          (sum, order) =>
            sum + Number(order.total_price || 0),
          0
        ),
        count: matching.length,
      };
    }
  );

  const maxRevenue = Math.max(
    ...months.map((month) => month.revenue),
    1
  );

  const totalOrders = allOrdersResult.count ?? 0;

  const statusItems = [
    {
      label: "Nové objednávky",
      value: newResult.count ?? 0,
    },
    {
      label: "Připravují se",
      value: processingResult.count ?? 0,
    },
    {
      label: "Odeslané",
      value: shippedResult.count ?? 0,
    },
    {
      label: "Zrušené",
      value: cancelledResult.count ?? 0,
    },
  ];

  return (
    <main className="adminMain adminDetailPage">
      <div className="adminPageHeader">
        <div>
          <div className="adminEyebrow">
            DASHBOARD / ANALYTIKA
          </div>

          <h1>Analytika</h1>

          <p>
            Podrobný přehled tržeb a vývoje objednávek.
          </p>
        </div>

        <Link
          href="/admin"
          className="adminBackLink"
        >
          ← Zpět na Dashboard
        </Link>
      </div>

      <section className="adminStats">
        <article className="adminStatCard">
          <span>TRŽBY ZA 12 MĚSÍCŮ</span>
          <strong>{formatPrice(revenue)}</strong>
          <small>Podle zaplacených objednávek</small>
        </article>

        <article className="adminStatCard">
          <span>ZAPLACENÉ OBJEDNÁVKY</span>
          <strong>{paidOrders.length}</strong>
          <small>Za posledních 12 měsíců</small>
        </article>

        <article className="adminStatCard">
          <span>PRŮMĚRNÁ OBJEDNÁVKA</span>
          <strong>{formatPrice(average)}</strong>
          <small>Průměrná hodnota zaplaceného nákupu</small>
        </article>

        <article className="adminStatCard">
          <span>VŠECHNY OBJEDNÁVKY</span>
          <strong>{totalOrders}</strong>
          <small>Celkem v databázi</small>
        </article>
      </section>

      <section className="adminAnalyticsGrid">
        <article className="adminAnalyticsPanel">
          <div className="adminAnalyticsPanelHeader">
            <div>
              <span>FINANCE</span>
              <h2>Měsíční tržby</h2>
            </div>

            <span>12 měsíců</span>
          </div>

          <div className="adminAnalyticsChart">
            {months.map((month, index) => (
              <div
                className="adminAnalyticsBarColumn"
                key={`${month.label}-${index}`}
              >
                <div className="adminAnalyticsBarTrack">
                  <div
                    className="adminAnalyticsBar"
                    style={{
                      height: `${
                        month.revenue > 0
                          ? Math.max(
                              (month.revenue / maxRevenue) * 100,
                              4
                            )
                          : 0
                      }%`,
                    }}
                    title={formatPrice(month.revenue)}
                  />
                </div>

                <span>{month.label}</span>
              </div>
            ))}
          </div>

          <div className="adminAnalyticsLegend">
            <span>
              <i />
              Tržby ze zaplacených objednávek
            </span>
          </div>
        </article>

        <article className="adminAnalyticsPanel">
          <div className="adminAnalyticsPanelHeader">
            <div>
              <span>OBJEDNÁVKY</span>
              <h2>Stav objednávek</h2>
            </div>

            <Link href="/admin/objednavky">
              Detail →
            </Link>
          </div>

          <div className="adminAnalyticsStatuses">
            {statusItems.map((item) => (
              <div
                className="adminAnalyticsStatus"
                key={item.label}
              >
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
        </article>
      </section>
    </main>
  );
}
