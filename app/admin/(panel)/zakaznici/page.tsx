
import Link from "next/link";

import {
  createAdminClient,
} from "../../../../lib/supabase/admin";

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

export default async function CustomersPage() {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("customer_profiles")
    .select(
      "user_id, first_name, last_name, phone, created_at"
    )
    .order("created_at", {
      ascending: false,
    });

  if (error) {
    throw new Error(
      `Nepodařilo se načíst zákazníky: ${error.message}`
    );
  }

  const customers = (data ?? []) as CustomerProfile[];

  return (
    <main className="adminMain adminDetailPage">
      <div className="adminPageHeader">
        <div>
          <div className="adminEyebrow">
            DASHBOARD / ZÁKAZNÍCI
          </div>

          <h1>Zákazníci</h1>

          <p>
            Přehled registrovaných zákazníků Cardorry.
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
          <span>REGISTROVANÍ ZÁKAZNÍCI</span>
          <strong>{customers.length}</strong>
          <small>Profily v databázi</small>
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
            <div className="adminCustomerRow adminCustomerHead">
              <span>Zákazník</span>
              <span>Telefon</span>
              <span>Registrace</span>
              <span />
            </div>

            {customers.map((customer) => {
              const name = [
                customer.first_name,
                customer.last_name,
              ]
                .filter(Boolean)
                .join(" ") || "Bez jména";

              return (
                <div
                  className="adminCustomerRow"
                  key={customer.user_id}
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

                  <span>
                    {customer.phone || "Neuvedeno"}
                  </span>

                  <span>
                    {formatDate(customer.created_at)}
                  </span>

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
