
import Link from "next/link";

import { createAdminClient } from "../../../../lib/supabase/admin";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{
    period?: string;
  }>;
};

type Period = "30" | "90" | "365" | "all";

function formatPrice(value: number) {
  return (
    new Intl.NumberFormat("cs-CZ", {
      maximumFractionDigits: 0,
    }).format(value) + " Kč"
  );
}

function formatPercent(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)} %`;
}

function getPeriodLabel(period: Period) {
  if (period === "30") return "30 dní";
  if (period === "90") return "90 dní";
  if (period === "365") return "12 měsíců";
  return "Celé období";
}

export default async function AnalyticsPage({ searchParams }: Props) {
  const params = await searchParams;

  const allowedPeriods: Period[] = ["30", "90", "365", "all"];

  const period: Period = allowedPeriods.includes(params.period as Period)
    ? (params.period as Period)
    : "365";

  const supabase = createAdminClient();
  const now = new Date();

  const periodDays = period === "all" ? null : Number(period);

  const currentStart = periodDays
    ? new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000)
    : null;

  const previousStart = periodDays
    ? new Date(now.getTime() - periodDays * 2 * 24 * 60 * 60 * 1000)
    : null;

  const chartStart = new Date(
    now.getFullYear(),
    now.getMonth() - 11,
    1
  );

  // Načteme historii potřebnou pro graf i srovnání období.
  let ordersQuery = supabase
    .from("orders")
    .select(
      "id, created_at, status, payment_status, total_price, products_price, shipping_price, refunded_at"
    )
    .order("created_at", { ascending: false });

  if (periodDays && previousStart) {
    const queryStart =
      previousStart < chartStart ? previousStart : chartStart;

    ordersQuery = ordersQuery.gte(
      "created_at",
      queryStart.toISOString()
    );
  }

  const [ordersResult, allOrdersResult, statusResult] =
    await Promise.all([
      ordersQuery,

      supabase
        .from("orders")
        .select("id", { count: "exact", head: true }),

      supabase
        .from("orders")
        .select("status"),
    ]);

  if (ordersResult.error) {
    throw new Error(
      `Nepodařilo se načíst objednávky: ${ordersResult.error.message}`
    );
  }

  if (statusResult.error) {
    throw new Error(
      `Nepodařilo se načíst stavy objednávek: ${statusResult.error.message}`
    );
  }

  const allFetchedOrders = ordersResult.data ?? [];

  // Započítáváme pouze zaplacené, nestornované a nevrácené objednávky.
  const validPaidOrders = allFetchedOrders.filter(
    (order) =>
      order.payment_status === "paid" &&
      order.status !== "cancelled" &&
      !order.refunded_at
  );

  const currentOrders = validPaidOrders.filter((order) => {
    if (!currentStart) return true;
    return new Date(order.created_at) >= currentStart;
  });

  const previousOrders = periodDays
    ? validPaidOrders.filter((order) => {
        if (!previousStart || !currentStart) return false;

        const date = new Date(order.created_at);

        return date >= previousStart && date < currentStart;
      })
    : [];

  const orderIds = validPaidOrders.map((order) => order.id);

  let items: {
    order_id: string;
    price: number;
    quantity: number;
    purchase_price: number | null;
  }[] = [];

  if (orderIds.length > 0) {
    const itemsResult = await supabase
      .from("order_items")
      .select("order_id, price, quantity, purchase_price")
      .in("order_id", orderIds);

    if (itemsResult.error) {
      throw new Error(
        `Nepodařilo se načíst položky objednávek: ${itemsResult.error.message}`
      );
    }

    items = (itemsResult.data ?? []) as typeof items;
  }

  const currentOrderIds = new Set(
    currentOrders.map((order) => order.id)
  );

  const previousOrderIds = new Set(
    previousOrders.map((order) => order.id)
  );

  function calculatePeriod(orderSet: Set<string>) {
    const matchingItems = items.filter((item) =>
      orderSet.has(item.order_id)
    );

    const revenue = matchingItems.reduce(
      (sum, item) =>
        sum + Number(item.price || 0) * Number(item.quantity || 0),
      0
    );

    const knownCostItems = matchingItems.filter(
      (item) => item.purchase_price !== null
    );

    const knownCost = knownCostItems.reduce(
      (sum, item) =>
        sum +
        Number(item.purchase_price || 0) *
          Number(item.quantity || 0),
      0
    );

    const knownProfit = matchingItems
      .filter((item) => item.purchase_price !== null)
      .reduce(
        (sum, item) =>
          sum +
          (Number(item.price || 0) -
            Number(item.purchase_price || 0)) *
            Number(item.quantity || 0),
        0
      );

    return {
      revenue,
      knownCost,
      knownProfit,
      itemCount: matchingItems.length,
      knownCostCount: knownCostItems.length,
      orderCount: orderSet.size,
    };
  }

  const current = calculatePeriod(currentOrderIds);
  const previous = calculatePeriod(previousOrderIds);

  const revenueChange =
    previous.revenue > 0
      ? ((current.revenue - previous.revenue) / previous.revenue) *
        100
      : null;

  const profitChange =
    previous.knownProfit !== 0
      ? ((current.knownProfit - previous.knownProfit) /
          Math.abs(previous.knownProfit)) *
        100
      : null;

  const completeness =
    current.itemCount > 0
      ? (current.knownCostCount / current.itemCount) * 100
      : 0;

  const averageOrder =
    current.orderCount > 0
      ? current.revenue / current.orderCount
      : 0;

  // Vývoj tržeb a známé hrubé marže za posledních 12 měsíců.
  const monthlyRevenue = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(
      now.getFullYear(),
      now.getMonth() - 11 + index,
      1
    );

    const monthOrders = validPaidOrders.filter((order) => {
      const orderDate = new Date(order.created_at);

      return (
        orderDate.getMonth() === date.getMonth() &&
        orderDate.getFullYear() === date.getFullYear() &&
        orderDate >= chartStart
      );
    });

    const monthOrderIds = new Set(
      monthOrders.map((order) => order.id)
    );

    const monthItems = items.filter((item) =>
      monthOrderIds.has(item.order_id)
    );

    const revenue = monthItems.reduce(
      (sum, item) =>
        sum + Number(item.price || 0) * Number(item.quantity || 0),
      0
    );

    const profit = monthItems
      .filter((item) => item.purchase_price !== null)
      .reduce(
        (sum, item) =>
          sum +
          (Number(item.price || 0) -
            Number(item.purchase_price || 0)) *
            Number(item.quantity || 0),
        0
      );

    return {
      label: new Intl.DateTimeFormat("cs-CZ", {
        month: "short",
      }).format(date),
      revenue,
      profit,
    };
  });

  const maxRevenue = Math.max(
    ...monthlyRevenue.map((month) => month.revenue),
    1
  );

  const maxProfit = Math.max(
    ...monthlyRevenue.map((month) => Math.max(month.profit, 0)),
    1
  );

  const statusCounts = new Map<string, number>();

  for (const order of statusResult.data ?? []) {
    statusCounts.set(
      order.status,
      (statusCounts.get(order.status) ?? 0) + 1
    );
  }

  const statusItems = [
    {
      label: "Nové objednávky",
      value: statusCounts.get("new") ?? 0,
    },
    {
      label: "Čekají na platbu",
      value: statusCounts.get("awaiting_payment") ?? 0,
    },
    {
      label: "Připravují se",
      value: statusCounts.get("processing") ?? 0,
    },
    {
      label: "Odeslané",
      value: statusCounts.get("shipped") ?? 0,
    },
    {
      label: "Dokončené",
      value: statusCounts.get("completed") ?? 0,
    },
    {
      label: "Zrušené",
      value: statusCounts.get("cancelled") ?? 0,
    },
  ];

  const totalOrders = allOrdersResult.count ?? 0;

  return (
    <main className="adminMain adminDetailPage">
      <div className="adminPageHeader">
        <div>
          <div className="adminEyebrow">
            DASHBOARD / ANALYTIKA
          </div>

          <h1>Analytika</h1>

          <p>
            Tržby, vývoj prodejů, nákupní náklady a hrubá marže.
          </p>
        </div>

        <Link href="/admin" className="adminBackLink">
          ← Zpět na Dashboard
        </Link>
      </div>

      <section
        className="adminAnalyticsPanel"
        style={{ marginBottom: 20, padding: 18 }}
      >
        <form
          method="GET"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <strong>Sledované období</strong>

          <select
            name="period"
            defaultValue={period}
            style={{ padding: 10, minWidth: 170 }}
          >
            <option value="30">Posledních 30 dní</option>
            <option value="90">Posledních 90 dní</option>
            <option value="365">Posledních 12 měsíců</option>
            <option value="all">Celá historie</option>
          </select>

          <button type="submit" className="adminPrimaryButton">
            Zobrazit
          </button>
        </form>
      </section>

      <section className="adminStats">
        <article className="adminStatCard">
          <span>TRŽBY ZA OBDOBÍ</span>

          <strong>{formatPrice(current.revenue)}</strong>

          <small>
            {revenueChange === null
              ? "Bez srovnatelného předchozího období"
              : `${formatPercent(revenueChange)} oproti předchozímu období`}
          </small>
        </article>

        <article className="adminStatCard">
          <span>OBJEDNÁVKY</span>

          <strong>{current.orderCount}</strong>

          <small>
            Průměrná hodnota: {formatPrice(averageOrder)}
          </small>
        </article>

        <article className="adminStatCard">
          <span>ZNÁMÁ HRUBÁ MARŽE</span>

          <strong>{formatPrice(current.knownProfit)}</strong>

          <small>
            {profitChange === null
              ? "Není k dispozici srovnání"
              : `${formatPercent(profitChange)} oproti předchozímu období`}
          </small>
        </article>

        <article className="adminStatCard">
          <span>ÚPLNOST NÁKUPNÍCH CEN</span>

          <strong>{completeness.toFixed(0)} %</strong>

          <small>
            {current.knownCostCount} z {current.itemCount} položek má
            nákupní cenu
          </small>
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
            {monthlyRevenue.map((month, index) => (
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
              Tržby z produktů v zaplacených objednávkách
            </span>
          </div>
        </article>

        <article className="adminAnalyticsPanel">
          <div className="adminAnalyticsPanelHeader">
            <div>
              <span>MARŽE</span>
              <h2>Známá hrubá marže</h2>
            </div>

            <span>12 měsíců</span>
          </div>

          <div className="adminAnalyticsChart">
            {monthlyRevenue.map((month, index) => (
              <div
                className="adminAnalyticsBarColumn"
                key={`${month.label}-profit-${index}`}
              >
                <div className="adminAnalyticsBarTrack">
                  <div
                    className="adminAnalyticsBar"
                    style={{
                      height: `${
                        month.profit > 0
                          ? Math.max(
                              (month.profit / maxProfit) * 100,
                              4
                            )
                          : 0
                      }%`,
                    }}
                    title={formatPrice(month.profit)}
                  />
                </div>

                <span>{month.label}</span>
              </div>
            ))}
          </div>

          <p style={{ padding: "0 18px 18px", opacity: 0.7 }}>
            Výpočet zahrnuje pouze položky, u kterých je uložená nákupní
            cena. Nezahrnuje provozní náklady, poplatky ani případné
            vratky.
          </p>
        </article>
      </section>

      <section
        className="adminAnalyticsGrid"
        style={{ marginTop: 20 }}
      >
        <article className="adminAnalyticsPanel">
          <div className="adminAnalyticsPanelHeader">
            <div>
              <span>SROVNÁNÍ</span>
              <h2>Aktuální vs. předchozí období</h2>
            </div>

            <span>{getPeriodLabel(period)}</span>
          </div>

          <div className="adminAnalyticsStatuses">
            <div className="adminAnalyticsStatus">
              <span>Tržby nyní</span>
              <strong>{formatPrice(current.revenue)}</strong>
            </div>

            <div className="adminAnalyticsStatus">
              <span>Tržby předtím</span>
              <strong>{formatPrice(previous.revenue)}</strong>
            </div>

            <div className="adminAnalyticsStatus">
              <span>Známé náklady na zboží</span>
              <strong>{formatPrice(current.knownCost)}</strong>
            </div>

            <div className="adminAnalyticsStatus">
              <span>Známá hrubá marže</span>
              <strong>{formatPrice(current.knownProfit)}</strong>
            </div>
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

      <p style={{ marginTop: 18, opacity: 0.65 }}>
        Tržby a marže se počítají z položek zaplacených objednávek bez
        stornovaných a označených jako vrácené. Marže je pouze známá
        hrubá marže zboží: nezahrnuje dopravu, provozní náklady ani
        poplatky. U starších objednávek bez uložené nákupní ceny je
        výsledek neúplný. Celkový počet objednávek v databázi:{" "}
        {totalOrders}.
      </p>
    </main>
  );
}
