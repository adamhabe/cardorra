import Link from "next/link";

import { createAdminClient } from "../../../../lib/supabase/admin";

export const dynamic = "force-dynamic";

type CustomerProfile = {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  created_at: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("cs-CZ", {
    dateStyle: "medium",
    timeZone: "Europe/Prague",
  }).format(new Date(value));
}

function formatPrice(value: number) {
  return (
    new Intl.NumberFormat("cs-CZ", {
      maximumFractionDigits: 0,
    }).format(value) + " Kč"
  );
}

export default async function CustomersPage() {
  const supabase = createAdminClient();

  const [profilesResult, ordersResult] = await Promise.all([
    supabase
      .from("customer_profiles")
      .select("user_id, first_name, last_name, phone, created_at")
      .order("created_at", { ascending: false }),

    supabase
      .from("orders")
      .select(
        "customer_user_id, customer_email, total_price, payment_status, status, refunded_at"
      ),
  ]);

  if (profilesResult.error) {
    throw new Error(
      `Nepodařilo se načíst zákazníky: ${profilesResult.error.message}`
    );
  }

  if (ordersResult.error) {
    throw new Error(
      `Nepodařilo se načíst objednávky zákazníků: ${ordersResult.error.message}`
    );
  }

  const customers = (profilesResult.data ?? []) as CustomerProfile[];
  const orders = ordersResult.data ?? [];

  const orderStats = new Map<
    string,
    { count: number; spent: number; email: string | null }
  >();

  for (const order of orders) {
    if (!order.customer_user_id) continue;

    const current = orderStats.get(order.customer_user_id) ?? {
      count: 0,
      spent: 0,
      email: null,
    };

    current.count += 1;

    if (!current.email && order.customer_email) {
      current.email = order.customer_email;
    }

    if (
      order.payment_status === "paid" &&
      order.status !== "cancelled" &&
      !order.refunded_at
    ) {
      current.spent += Number(order.total_price || 0);
    }

    orderStats.set(order.customer_user_id, current);
  }

  const emails = new Map<string, string>();

  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 1000,
    });

    if (error) {
      console.error("CUSTOMER AUTH LIST ERROR:", error);
      break;
    }

    for (const user of data.users) {
      if (user.email) {
        emails.set(user.id, user.email);
      }
    }

    if (data.users.length < 1000) break;
  }

  const totalSpent = Array.from(orderStats.values()).reduce(
    (sum, customer) => sum + customer.spent,
    0
  );

  const totalCustomerOrders = Array.from(orderStats.values()).reduce(
    (sum, customer) => sum + customer.count,
    0
  );

  return (
    <main className="adminMain adminDetailPage">
      <div className="adminPageHeader">
        <div>
          <div className="adminEyebrow">DASHBOARD / ZÁKAZNÍCI</div>
          <h1>Zákazníci</h1>
          <p>
            Registrované účty, kontaktní údaje a hodnota zákazníků.
          </p>
        </div>

        <Link href="/admin" className="adminBackLink">
          ← Zpět na Dashboard
        </Link>
      </div>

      <section className="adminStats">
        <article className="adminStatCard">
          <span>REGISTROVANÍ ZÁKAZNÍCI</span>
          <strong>{customers.length}</strong>
          <small>Profily v databázi</small>
        </article>

        <article className="adminStatCard">
          <span>OBJEDNÁVKY ZÁKAZNÍKŮ</span>
          <strong>{totalCustomerOrders}</strong>
          <small>Vytvořené objednávky registrovaných účtů</small>
        </article>

        <article className="adminStatCard">
          <span>CELKEM ZAPLACENO</span>
          <strong>{formatPrice(totalSpent)}</strong>
          <small>Bez zrušených a vrácených objednávek</small>
        </article>
      </section>

      <section className="adminAnalyticsPanel adminCustomerPanel">
        <div className="adminAnalyticsPanelHeader">
          <div>
            <span>ZÁKAZNICKÁ DATABÁZE</span>
            <h2>Registrované účty</h2>
          </div>

          <span>{customers.length} zákazníků</span>
        </div>

        {customers.length === 0 ? (
          <div className="adminDashboardEmpty">
            <strong>Zatím žádní zákazníci</strong>
            <span>
              Registrované zákaznické profily se zobrazí zde.
            </span>
          </div>
        ) : (
          <div className="adminCustomerTable">
            <div
              className="adminCustomerRow adminCustomerHead"
              style={{
                gridTemplateColumns:
                  "minmax(180px, 1.4fr) minmax(180px, 1.5fr) minmax(110px, 0.8fr) minmax(100px, 0.7fr) minmax(120px, 0.9fr) 80px",
              }}
            >
              <span>Zákazník</span>
              <span>E-mail</span>
              <span>Objednávky</span>
              <span>Registrace</span>
              <span>Celkem zaplaceno</span>
              <span />
            </div>

            {customers.map((customer) => {
              const name =
                [customer.first_name, customer.last_name]
                  .filter(Boolean)
                  .join(" ") || "Bez jména";

              const stats = orderStats.get(customer.user_id);
              const email =
                emails.get(customer.user_id) || stats?.email || "Neuvedeno";

              return (
                <div
                  className="adminCustomerRow"
                  key={customer.user_id}
                  style={{
                    gridTemplateColumns:
                      "minmax(180px, 1.4fr) minmax(180px, 1.5fr) minmax(110px, 0.8fr) minmax(100px, 0.7fr) minmax(120px, 0.9fr) 80px",
                  }}
                >
                  <div className="adminCustomerIdentity">
                    <div className="adminCustomerAvatar">
                      {name.charAt(0).toUpperCase()}
                    </div>

                    <div>
                      <strong>{name}</strong>
                      <small>
                        ID: {customer.user_id.slice(0, 8)}…
                      </small>
                    </div>
                  </div>

                  <span style={{ overflowWrap: "anywhere" }}>{email}</span>

                  <strong>{stats?.count ?? 0}</strong>

                  <span>{formatDate(customer.created_at)}</span>

                  <strong>
                    {formatPrice(stats?.spent ?? 0)}
                  </strong>

                  <Link
                    href={`/admin/zakaznici/${customer.user_id}`}
                    className="adminStockEdit"
                  >
                    Detail →
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}