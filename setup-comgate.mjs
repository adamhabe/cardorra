
import {
  readFile,
  writeFile,
  mkdir,
} from "node:fs/promises";

import path from "node:path";

const root = process.cwd();

async function read(relativePath) {
  return readFile(
    path.join(root, relativePath),
    "utf8"
  );
}

async function write(relativePath, content) {
  const fullPath = path.join(root, relativePath);

  await mkdir(path.dirname(fullPath), {
    recursive: true,
  });

  await writeFile(fullPath, content, "utf8");
}

function replaceOnce(content, oldText, newText, file) {
  const first = content.indexOf(oldText);

  if (first === -1) {
    throw new Error(
      "V souboru " + file +
      " nebyla nalezena očekávaná část:\n" +
      oldText.slice(0, 180)
    );
  }

  if (
    content.indexOf(
      oldText,
      first + oldText.length
    ) !== -1
  ) {
    throw new Error(
      "V souboru " + file +
      " se hledaná část vyskytuje vícekrát."
    );
  }

  return (
    content.slice(0, first) +
    newText +
    content.slice(first + oldText.length)
  );
}

const helper = String.raw`import "server-only";

type CreatePaymentInput = {
  price: number;
  refId: string;
  email: string;
  fullName: string;
  phone: string;
  urlPaid: string;
  urlCancelled: string;
  urlPending: string;
  delivery: "PICKUP" | "HOME_DELIVERY";
  homeDeliveryCity?: string;
  homeDeliveryStreet?: string;
  homeDeliveryPostalCode?: string;
};

type ComgateResponse = {
  code?: number;
  message?: string;
  transId?: string;
  redirect?: string;
  status?: string;
  test?: string;
  price?: string | number;
  curr?: string;
  refId?: string;
};

const API_URL = "https://payments.comgate.cz/v2.0";

function getCredentials() {
  const merchant = process.env.COMGATE_MERCHANT;
  const secret = process.env.COMGATE_SECRET;

  if (!merchant || !secret) {
    throw new Error(
      "Chybí COMGATE_MERCHANT nebo COMGATE_SECRET."
    );
  }

  return {
    merchant,
    secret,
    authorization:
      "Basic " +
      Buffer.from(merchant + ":" + secret).toString("base64"),
  };
}

function isTestMode() {
  return process.env.COMGATE_TEST_MODE !== "false";
}

async function parseResponse(response: Response) {
  return response.json().catch(() => null) as Promise<
    ComgateResponse | null
  >;
}

export async function createComgatePayment(
  input: CreatePaymentInput
) {
  const credentials = getCredentials();

  if (
    !Number.isSafeInteger(input.price) ||
    input.price < 100 ||
    input.price > 100000000
  ) {
    throw new Error("Neplatná částka Comgate platby.");
  }

  const response = await fetch(
    API_URL + "/payment.json",
    {
      method: "POST",
      headers: {
        Authorization: credentials.authorization,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        test: isTestMode(),
        country: "CZ",
        price: input.price,
        curr: "CZK",
        label: "Cardorra",
        refId: input.refId,

        method:
          "CARD_ALL+APPLEPAY_REDIRECT+GOOGLEPAY_REDIRECT",

        email: input.email,
        phone: input.phone,
        fullName: input.fullName,

        delivery: input.delivery,

        homeDeliveryCity:
          input.homeDeliveryCity,

        homeDeliveryStreet:
          input.homeDeliveryStreet,

        homeDeliveryPostalCode:
          input.homeDeliveryPostalCode,

        homeDeliveryCountry: "CZ",

        category: "PHYSICAL_GOODS_ONLY",
        lang: "cs",

        url_paid: input.urlPaid,
        url_cancelled: input.urlCancelled,
        url_pending: input.urlPending,
      }),
    }
  );

  const result = await parseResponse(response);

  if (
    !response.ok ||
    !result ||
    result.code !== 0 ||
    !result.transId ||
    !result.redirect
  ) {
    console.error(
      "COMGATE CREATE ERROR:",
      response.status,
      result
    );

    throw new Error(
      result?.message ||
      "Comgate se nepodařilo vytvořit platbu."
    );
  }

  const redirectUrl = new URL(result.redirect);

  const allowedHost =
    redirectUrl.hostname === "payments.comgate.cz" ||
    /^pay[1-6]\.comgate\.cz$/.test(
      redirectUrl.hostname
    );

  if (
    redirectUrl.protocol !== "https:" ||
    !allowedHost
  ) {
    throw new Error(
      "Comgate vrátil neplatnou platební adresu."
    );
  }

  return {
    transId: result.transId,
    redirectUrl: result.redirect,
  };
}

export async function getComgatePaymentStatus(
  transId: string
) {
  const credentials = getCredentials();

  const response = await fetch(
    API_URL +
      "/payment/transId/" +
      encodeURIComponent(transId) +
      ".json",
    {
      method: "GET",
      headers: {
        Authorization: credentials.authorization,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    }
  );

  const result = await parseResponse(response);

  if (
    !response.ok ||
    !result ||
    result.code !== 0
  ) {
    console.error(
      "COMGATE STATUS ERROR:",
      response.status,
      result
    );

    throw new Error(
      "Nepodařilo se ověřit platbu u Comgate."
    );
  }

  return result;
}

export async function cancelComgatePayment(
  transId: string
) {
  try {
    const credentials = getCredentials();

    const response = await fetch(
      API_URL +
        "/payment/transId/" +
        encodeURIComponent(transId) +
        ".json",
      {
        method: "DELETE",
        headers: {
          Authorization: credentials.authorization,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );

    const result = await parseResponse(response);

    if (
      !response.ok ||
      !result ||
      result.code !== 0
    ) {
      console.error(
        "COMGATE CANCEL ERROR:",
        response.status,
        result
      );

      return false;
    }

    return true;
  } catch (error) {
    console.error(
      "COMGATE CANCEL CRASH:",
      error
    );

    return false;
  }
}
`;

const webhook = String.raw`import "server-only";

import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { createAdminClient } from "../../../../../lib/supabase/admin";

import {
  getComgatePaymentStatus,
} from "../../../../../lib/payments/comgate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeSecretCompare(
  received: string,
  expected: string
) {
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);

  if (
    receivedBuffer.length !== expectedBuffer.length
  ) {
    return false;
  }

  return timingSafeEqual(
    receivedBuffer,
    expectedBuffer
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { received: false },
        { status: 400 }
      );
    }

    const merchant = process.env.COMGATE_MERCHANT || "";
    const secret = process.env.COMGATE_SECRET || "";

    if (!merchant || !secret) {
      console.error("COMGATE WEBHOOK: Missing credentials.");

      return NextResponse.json(
        { received: false },
        { status: 500 }
      );
    }

    const receivedSecret =
      typeof body.secret === "string"
        ? body.secret
        : "";

    if (
      body.merchant !== merchant ||
      !safeSecretCompare(receivedSecret, secret)
    ) {
      return NextResponse.json(
        { received: false },
        { status: 401 }
      );
    }

    const transId =
      typeof body.transId === "string"
        ? body.transId.trim()
        : "";

    const refId =
      typeof body.refId === "string"
        ? body.refId.trim()
        : "";

    if (!transId || !refId) {
      return NextResponse.json(
        { received: false },
        { status: 400 }
      );
    }

    const expectedTest =
      process.env.COMGATE_TEST_MODE !== "false"
        ? "true"
        : "false";

    if (
      String(body.test).toLowerCase() !== expectedTest
    ) {
      return NextResponse.json(
        { received: false },
        { status: 400 }
      );
    }

    // Push notifikaci nikdy nepovažujeme za důkaz zaplacení.
    // Skutečný stav zjišťujeme přímo přes Comgate API.

    const payment =
      await getComgatePaymentStatus(transId);

    if (
      payment.transId !== transId ||
      payment.refId !== refId ||
      payment.curr !== "CZK" ||
      String(payment.test).toLowerCase() !== expectedTest ||
      Number(payment.price) !== Number(body.price) ||
      payment.curr !== body.curr
    ) {
      console.error(
        "COMGATE WEBHOOK: Payment data mismatch.",
        transId
      );

      return NextResponse.json(
        { received: false },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    const {
      data: order,
      error: orderError,
    } = await supabase
      .from("orders")
      .select(
        "id, order_number, total_price, payment_method, payment_status, status"
      )
      .eq("order_number", refId)
      .maybeSingle();

    if (orderError) {
      console.error(
        "COMGATE ORDER LOOKUP ERROR:",
        orderError
      );

      return NextResponse.json(
        { received: false },
        { status: 500 }
      );
    }

    if (!order) {
      return NextResponse.json(
        { received: false },
        { status: 404 }
      );
    }

    if (
      order.payment_method !== "card" ||
      Number(payment.price) !==
        Number(order.total_price) * 100
    ) {
      console.error(
        "COMGATE ORDER AMOUNT MISMATCH:",
        refId
      );

      return NextResponse.json(
        { received: false },
        { status: 400 }
      );
    }

    if (order.payment_status === "paid") {
      return NextResponse.json(
        { received: true },
        { status: 200 }
      );
    }

    if (payment.status === "PAID") {
      const nextStatus =
        ["new", "awaiting_payment"].includes(order.status)
          ? "paid"
          : order.status;

      const { error: updateError } =
        await supabase
          .from("orders")
          .update({
            comgate_trans_id: transId,
            payment_status: "paid",
            paid_at: new Date().toISOString(),
            status: nextStatus,
          })
          .eq("id", order.id);

      if (updateError) {
        console.error(
          "COMGATE PAID UPDATE ERROR:",
          updateError
        );

        return NextResponse.json(
          { received: false },
          { status: 500 }
        );
      }
    } else if (payment.status === "CANCELLED") {
      const { error: updateError } =
        await supabase
          .from("orders")
          .update({
            comgate_trans_id: transId,
            payment_status: "failed",
          })
          .eq("id", order.id)
          .neq("payment_status", "paid");

      if (updateError) {
        console.error(
          "COMGATE CANCELLED UPDATE ERROR:",
          updateError
        );

        return NextResponse.json(
          { received: false },
          { status: 500 }
        );
      }
    } else if (payment.status === "PENDING") {
      const nextStatus =
        order.status === "new"
          ? "awaiting_payment"
          : order.status;

      const { error: updateError } =
        await supabase
          .from("orders")
          .update({
            comgate_trans_id: transId,
            payment_status: "pending",
            status: nextStatus,
          })
          .eq("id", order.id)
          .neq("payment_status", "paid");

      if (updateError) {
        console.error(
          "COMGATE PENDING UPDATE ERROR:",
          updateError
        );

        return NextResponse.json(
          { received: false },
          { status: 500 }
        );
      }
    }

    return NextResponse.json(
      { received: true },
      { status: 200 }
    );
  } catch (error) {
    console.error(
      "COMGATE WEBHOOK ERROR:",
      error
    );

    return NextResponse.json(
      { received: false },
      { status: 500 }
    );
  }
}
`;

const donePage = String.raw`import Link from "next/link";

export default async function OrderComplete({
  searchParams,
}: {
  searchParams: Promise<{
    order?: string;
    payment?: string;
  }>;
}) {
  const {
    order,
    payment,
  } = await searchParams;

  const isReturn = payment === "return";
  const isCancelled = payment === "cancelled";
  const isPending = payment === "pending";

  return (
    <main>
      <nav className="nav">
        <div className="navLeft">
          <Link
            href="/"
            className="logo"
          >
            Cardorra
          </Link>
        </div>
      </nav>

      <section className="orderComplete">
        <div className="successIcon">
          {isReturn || isPending ? "…" : isCancelled ? "!" : "✓"}
        </div>

        <div className="eyebrow">
          {isReturn
            ? "OVĚŘUJEME PLATBU"
            : isCancelled
              ? "PLATBA NEDOKONČENA"
              : isPending
                ? "PLATBA ČEKÁ NA DOKONČENÍ"
                : "OBJEDNÁVKA PŘIJATA"}
        </div>

        <h1>
          {isReturn
            ? "Vracíš se z platební brány."
            : isCancelled
              ? "Platba nebyla dokončena."
              : isPending
                ? "Platba ještě není dokončená."
                : "Díky za objednávku."}
        </h1>

        <p>
          {isReturn
            ? "Výsledek platby ověřujeme přímo u Comgate. Samotný návrat z platební brány ještě nepotvrzuje zaplacení."
            : isCancelled
              ? "Platba nebyla dokončena. Stav objednávky můžeš ověřit v potvrzovacím e-mailu."
              : isPending
                ? "Comgate zatím nepotvrdil konečný výsledek platby."
                : "Objednávku jsme přijali."}
        </p>

        {order && (
          <div className="orderNumber">
            <span>
              Číslo objednávky
            </span>

            <strong>
              {order}
            </strong>
          </div>
        )}

        <div className="orderCompleteActions">
          <Link
            href="/"
            className="button primary"
          >
            Zpět na hlavní stránku
          </Link>

          <Link
            href="/pokemon"
            className="button secondary"
          >
            Další produkty
          </Link>
        </div>
      </section>
    </main>
  );
}
`;

const migration = String.raw`-- Cardorra: Comgate
-- Ulozeni identifikatoru Comgate transakce.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS comgate_trans_id text;

CREATE UNIQUE INDEX IF NOT EXISTS
  orders_comgate_trans_id_unique
ON public.orders (comgate_trans_id)
WHERE comgate_trans_id IS NOT NULL;
`;

const updates = {};

// 1. Objednávkové API

let route = await read("app/api/orders/route.ts");

route = replaceOnce(
  route,
  'import { sendOrderConfirmationEmail } from "../../../lib/email/send-order-confirmation";',
  'import { sendOrderConfirmationEmail } from "../../../lib/email/send-order-confirmation";\nimport { cancelComgatePayment, createComgatePayment } from "../../../lib/payments/comgate";',
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  `    if (payment === "card") {
      return NextResponse.json(
        { error: "Platby kartou zatím nejsou aktivní." },
        { status: 503 }
      );
    }

`,
  "",
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  '      p_payment_method: "cod",',
  "      p_payment_method: payment,",
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  `    /*
     * ATOMICKÉ VYTVOŘENÍ OBJEDNÁVKY
     */`,
  `    let comgateTransaction: {
      transId: string;
      redirectUrl: string;
    } | null = null;

    if (payment === "card") {
      const baseUrl =
        process.env.NEXT_PUBLIC_SITE_URL?.replace(/\\/$/, "");

      if (!baseUrl) {
        return NextResponse.json(
          { error: "Chybí NEXT_PUBLIC_SITE_URL." },
          { status: 500 }
        );
      }

      const orderParam = encodeURIComponent(orderNumber);

      const phoneDigits = customerPhone.replace(/\\D/g, "");

      const internationalPhone =
        phoneDigits.startsWith("00420")
          ? "+420" + phoneDigits.slice(5)
          : phoneDigits.startsWith("420")
            ? "+" + phoneDigits
            : "+420" + phoneDigits;

      try {
        comgateTransaction = await createComgatePayment({
          price: finalPrice * 100,
          refId: orderNumber,
          email: customerEmail,
          fullName: customerName,
          phone: internationalPhone,

          urlPaid:
            baseUrl +
            "/objednavka/hotovo?order=" +
            orderParam +
            "&payment=return",

          urlCancelled:
            baseUrl +
            "/objednavka/hotovo?order=" +
            orderParam +
            "&payment=cancelled",

          urlPending:
            baseUrl +
            "/objednavka/hotovo?order=" +
            orderParam +
            "&payment=pending",

          delivery:
            shipping === "pickup"
              ? "PICKUP"
              : "HOME_DELIVERY",

          homeDeliveryCity:
            shipping === "address" ? city : undefined,

          homeDeliveryStreet:
            shipping === "address"
              ? street + " " + houseNumber
              : undefined,

          homeDeliveryPostalCode:
            shipping === "address" ? zip : undefined,
        });
      } catch (error) {
        console.error(
          "COMGATE CREATE ERROR:",
          error
        );

        return NextResponse.json(
          {
            error:
              process.env.COMGATE_MERCHANT &&
              process.env.COMGATE_SECRET
                ? "Platební brána momentálně nedokáže vytvořit platbu. Zkus to prosím znovu."
                : "Platby kartou zatím nejsou nakonfigurované.",
          },
          { status: 503 }
        );
      }
    }

    /*
     * ATOMICKÉ VYTVOŘENÍ OBJEDNÁVKY
     */`,
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  `    if (error) {
      console.error("ORDER RPC ERROR:", error);`,
  `    if (error) {
      console.error("ORDER RPC ERROR:", error);

      if (comgateTransaction) {
        await cancelComgatePayment(
          comgateTransaction.transId
        );
      }`,
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  `    if (!result || !result.order_number) {
      return NextResponse.json(`,
  `    if (!result || !result.order_number) {
      if (comgateTransaction) {
        await cancelComgatePayment(
          comgateTransaction.transId
        );
      }

      return NextResponse.json(`,
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  `    /*
     * SOUKROMÝ ODKAZ NA OBJEDNÁVKU
     */`,
  `    if (comgateTransaction) {
      const { error: paymentSaveError } =
        await supabase
          .from("orders")
          .update({
            comgate_trans_id:
              comgateTransaction.transId,
            payment_status: "pending",
            status: "awaiting_payment",
          })
          .eq("order_number", result.order_number);

      if (paymentSaveError) {
        // Webhook dohledá objednávku také podle refId.
        // Tím se neztratí ani platba při chybě zápisu ID.
        console.error(
          "COMGATE TRANSACTION SAVE ERROR:",
          paymentSaveError
        );
      }
    }

    /*
     * SOUKROMÝ ODKAZ NA OBJEDNÁVKU
     */`,
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  `      totalPrice: finalPrice,
      shippingMethod: shipping,`,
  `      totalPrice: finalPrice,
      paymentMethod: payment,
      shippingMethod: shipping,`,
  "app/api/orders/route.ts"
);

route = replaceOnce(
  route,
  `        paymentMethod: "cod",
        paymentStatus: "pending",`,
  `        paymentMethod: payment,
        paymentStatus: "pending",
        redirectUrl:
          comgateTransaction?.redirectUrl || null,`,
  "app/api/orders/route.ts"
);

updates["app/api/orders/route.ts"] = route;

// 2. Checkout

let checkout = await read("app/objednavka/page.tsx");

checkout = replaceOnce(
  checkout,
  `      clearCart();

      /*
        PŘESMĚROVÁNÍ
      */

      if (result.orderToken) {`,
  `      clearCart();

      /*
        PŘESMĚROVÁNÍ
      */

      if (result.redirectUrl) {
        window.location.assign(result.redirectUrl);
        return;
      }

      if (result.orderToken) {`,
  "app/objednavka/page.tsx"
);

checkout = replaceOnce(
  checkout,
  `                <div className="shippingOption disabledOption">
                  <input
                    type="radio"
                    disabled
                  />

                  <div>
                    <strong>
                      Platba kartou online
                    </strong>

                    <span>
                      Visa • Mastercard • Apple Pay • Google Pay
                    </span>
                  </div>

                  <b>
                    Připravujeme
                  </b>
                </div>`,
  `                <label
                  className={
                    payment === "card"
                      ? "shippingOption selected"
                      : "shippingOption"
                  }
                >
                  <input
                    type="radio"
                    name="payment"
                    value="card"
                    checked={payment === "card"}
                    onChange={() => setPayment("card")}
                  />

                  <div>
                    <strong>
                      Platba kartou online
                    </strong>

                    <span>
                      Visa • Mastercard • Apple Pay • Google Pay
                    </span>
                  </div>

                  <b>
                    Online
                  </b>
                </label>`,
  "app/objednavka/page.tsx"
);

checkout = replaceOnce(
  checkout,
  `              <p
                style={{
                  margin: "14px 0 0",
                  color: "#666",
                  fontSize: "11px",
                  lineHeight: "1.6",
                }}
              >
                Online platby kartou budou dostupné
                po spuštění platební brány Comgate.
              </p>`,
  `              <p
                style={{
                  margin: "14px 0 0",
                  color: "#666",
                  fontSize: "11px",
                  lineHeight: "1.6",
                }}
              >
                Online platba proběhne bezpečně
                přes platební bránu Comgate.
              </p>`,
  "app/objednavka/page.tsx"
);

checkout = replaceOnce(
  checkout,
  `            <button
              type="submit"
              className="placeOrderButton"
              disabled={submitting}
            >
              {submitting
                ? "Odesílám..."
                : "Objednat na dobírku →"}
            </button>`,
  `            <button
              type="submit"
              className="placeOrderButton"
              disabled={submitting}
            >
              {submitting
                ? "Odesílám..."
                : payment === "card"
                  ? "Zaplatit online →"
                  : "Objednat na dobírku →"}
            </button>`,
  "app/objednavka/page.tsx"
);

updates["app/objednavka/page.tsx"] = checkout;

// 3. E-mail

let email = await read(
  "lib/email/send-order-confirmation.ts"
);

email = replaceOnce(
  email,
  `  totalPrice: number;
  shippingMethod: string;`,
  `  totalPrice: number;
  paymentMethod: string;
  shippingMethod: string;`,
  "lib/email/send-order-confirmation.ts"
);

email = replaceOnce(
  email,
  `    const safeDeliveryDetails = escapeHtml(deliveryDetails);`,
  `    const safeDeliveryDetails = escapeHtml(deliveryDetails);

    const paymentLabel =
      order.paymentMethod === "card"
        ? "Online platba kartou – čeká na zaplacení"
        : "Dobírka";`,
  "lib/email/send-order-confirmation.ts"
);

email = replaceOnce(
  email,
  "<strong>Platba:</strong> Dobírka",
  "<strong>Platba:</strong> \${escapeHtml(paymentLabel)}",
  "lib/email/send-order-confirmation.ts"
);

email = replaceOnce(
  email,
  '"Platba: Dobírka",',
  '"Platba: " + paymentLabel,',
  "lib/email/send-order-confirmation.ts"
);

updates["lib/email/send-order-confirmation.ts"] = email;

// 4. Připravíme všechny soubory a teprve potom zapisujeme.

updates["lib/payments/comgate.ts"] = helper;

updates[
  "app/api/payments/comgate/webhook/route.ts"
] = webhook;

updates["app/objednavka/hotovo/page.tsx"] = donePage;

updates[
  "supabase/migrations/20261225_comgate.sql"
] = migration;

// Nejprve ověříme, že všechny úpravy prošly.
// Až potom se zapíší do projektu.

for (const [file, content] of Object.entries(updates)) {
  await write(file, content);
  console.log("OK:", file);
}

console.log("");
console.log("Comgate soubory byly připraveny.");
console.log("Teď spusť SQL migraci v Supabase.");
