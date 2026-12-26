import Link from "next/link";
import { notFound } from "next/navigation";

import { createAdminClient } from "../../../../../lib/supabase/admin";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{
    id: string;
  }>;
};

function formatPrice(value: number) {
  return (
    new Intl.NumberFormat("cs-CZ", {
      maximumFractionDigits: 0,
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

const statusLabels: Record<string, string> = {
  new: "Nová",
  awaiting_payment: "Čeká na platbu",
  paid: "Zaplaceno",
  processing: "Zpracovává se",
  shipped: "Odesláno",
  completed: "Dokončeno",
  cancelled: "Zrušeno",
};

export default async function CustomerDetailPage({ params }: Props) {
  const { id } = await params;
  const supabase = createAdminClient();

  const [profileResult, ordersResult, authResult] = await Promise.all([
    supabase
      .from("customer_profiles")
      .select("user_id, first_name, last_name, phone, created_at")
      .eq("user_id", id)
      .maybeSingle(),

    supabase
      .from("orders")
      .select(
        "id, order_number, total_price, status, payment_status, customer_email, refunded_at, created_at"
      )
      .eq("customer_user_id", id)
      .order("created_at", { ascending: false }),

    supabase.auth.admin.getUserById(id),
  ]);

  if (!profileResult.data) {
    notFound();
  }

  if (ordersResult.error) {
    throw new Error(
      `Nepodařilo se načíst objednávky: ${ordersResult.error.message}`
    );
  }

  const profile = profileResult.data;
  const orders = ordersResult.data ?? [];

  const name =
    [profile.first_name, profile.last_name]
      .filter(Boolean)
      .join(" ") || "Bez jména";

  const email =
    authResult.data.user?.email ||
    orders.find((order) => order.customer_email)?.customer_email ||
    "Neuvedeno";

  const validPaidOrders = orders.filter(
    (order) =>
      order.payment_status === "paid" &&
      order.status !== "cancelled" &&
      !order.refunded_at
  );

  const totalSpent = validPaidOrders.reduce(
    (sum, order) => sum + Number(order.total_price || 0),
    0
  );

  const paidOrders = validPaidOrders.length;

  const averageOrder =
    paidOrders > 0 ? totalSpent / paidOrders : 0;

  return (
    <main className="adminMain adminDetailPage">
      <div className="adminPageHeader">
        <div>
          <div className="adminEyebrow">ZÁKAZNÍCI / DETAIL</div>
          <h1>{name}</h1>
          <p>Kontaktní údaje, historie nákupů a hodnota zákazníka.</p>
        </div>

        <Link href="/admin/zakaznici" className="adminBackLink">
          ← Zpět na zákazníky
        </Link>
      </div>

      <section className="adminStats">
        <article className="adminStatCard">
          <span>OBJEDNÁVKY</span>
          <strong>{orders.length}</strong>
          <small>Celkem vytvořených objednávek</small>
        </article>

        <article className="adminStatCard">
          <span>ZAPLACENO</span>
          <strong>{formatPrice(totalSpent)}</strong>
          <small>Bez zrušených a vrácených objednávek</small>
        </article>

        <article className="adminStatCard">
          <span>PRŮMĚRNÁ OBJEDNÁVKA</span>
          <strong>{formatPrice(averageOrder)}</strong>
          <small>Započítávají se platné zaplacené objednávky</small>
        </article>

        <article className="adminStatCard">
          <span>REGISTRACE</span>
          <strong>{formatDate(profile.created_at)}</strong>
          <small>Datum vytvoření profilu</small>
        </article>
      </section>

      <section className="adminAnalyticsGrid">
        <article className="adminAnalyticsPanel">
          <div className="adminAnalyticsPanelHeader">
            <div>
              <span>PROFIL</span>
              <h2>Kontaktní údaje</h2>
            </div>
          </div>

          <div className="adminCustomerDetails">
            <div>
              <span>Jméno</span>
              <strong>{name}</strong>
            </div>

            <div>
              <span>E-mail</span>
              <strong style={{ overflowWrap: "anywhere" }}>
                {email}
              </strong>
            </div>

            <div>
              <span>Telefon</span>
              <strong>{profile.phone || "Neuvedeno"}</strong>
            </div>

            <div>
              <span>ID účtu</span>
              <strong className="adminCustomerId">
                {profile.user_id}
              </strong>
            </div>
          </div>
        </article>

        <article className="adminAnalyticsPanel">
          <div className="adminAnalyticsPanelHeader">
            <div>
              <span>HISTORIE</span>
              <h2>Objednávky zákazníka</h2>
            </div>

            <Link href="/admin/objednavky">Všechny →</Link>
          </div>

          {orders.length === 0 ? (
            <div className="adminDashboardEmpty">
              <strong>Žádné objednávky</strong>
              <span>
                Tento zákazník zatím nemá žádnou objednávku.
              </span>
            </div>
          ) : (
            <div className="adminCustomerOrders">
              {orders.map((order) => (
                <Link
                  href={`/admin/objednavky/${order.id}`}
                  key={order.id}
                  className="adminCustomerOrder"
                >
                  <div>
                    <strong>
                      #{order.order_number || order.id.slice(0, 8)}
                    </strong>
                    <span>{formatDate(order.created_at)}</span>
                  </div>

                  <div>
                    <span>
                      {statusLabels[order.status] ?? order.status}
                      {order.payment_status === "paid"
                        ? " · Zaplaceno"
                        : ""}
                      {order.refunded_at ? " · Vráceno" : ""}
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
      </section>
    </main>
  );
}