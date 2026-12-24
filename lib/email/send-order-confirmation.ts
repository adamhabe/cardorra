import "server-only";

import { Resend } from "resend";

type OrderEmailItem = {
  name: string;
  price: number;
  quantity: number;
};

type OrderConfirmationEmailData = {
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  orderToken: string | null;
  items: OrderEmailItem[];
  productsPrice: number;
  baseShippingPrice: number;
  codFee: number;
  shippingPrice: number;
  totalPrice: number;
  shippingMethod: string;
  shippingPointName?: string;
  street?: string;
  city?: string;
  zip?: string;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatPrice(price: number) {
  return new Intl.NumberFormat("cs-CZ").format(price) + " Kč";
}

export async function sendOrderConfirmationEmail(
  order: OrderConfirmationEmailData
): Promise<boolean> {
  console.log("====================================");
  console.log("CARDORRA EMAIL: FUNCTION STARTED");
  console.log("ORDER NUMBER:", order.orderNumber);
  console.log("EMAIL RECIPIENT:", order.customerEmail);
  console.log(
    "RESEND API KEY EXISTS:",
    Boolean(process.env.RESEND_API_KEY)
  );
  console.log(
    "RESEND FROM:",
    process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev"
  );
  console.log("====================================");

  try {
    const apiKey = process.env.RESEND_API_KEY;

    if (!apiKey) {
      console.error("RESEND ERROR: Chybí RESEND_API_KEY.");
      return false;
    }

    if (!order.customerEmail) {
      console.error("RESEND ERROR: Chybí e-mail příjemce.");
      return false;
    }

    const resend = new Resend(apiKey);

    const from =
      process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";

    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

    const orderUrl = order.orderToken
      ? new URL(
          `/objednavka/moje/${encodeURIComponent(order.orderToken)}`,
          baseUrl
        ).toString()
      : null;

    const shippingLabel =
      order.shippingMethod === "pickup"
        ? "Výdejní místo"
        : order.shippingMethod === "address"
          ? "Doručení na adresu"
          : order.shippingMethod;

    const deliveryDetails =
      order.shippingMethod === "pickup"
        ? order.shippingPointName || "Výdejní místo"
        : [
            order.street,
            [order.zip, order.city].filter(Boolean).join(" "),
          ]
            .filter(Boolean)
            .join(", ");

    const itemRows = order.items
      .map((item) => {
        const name = escapeHtml(item.name);

        return `
          <tr>
            <td style="padding:12px 0;border-bottom:1px solid #eeeeee;">
              ${name}
              <span style="color:#777777;"> × ${item.quantity}</span>
            </td>
            <td style="padding:12px 0;border-bottom:1px solid #eeeeee;text-align:right;white-space:nowrap;">
              ${formatPrice(item.price * item.quantity)}
            </td>
          </tr>
        `;
      })
      .join("");

    const safeCustomerName = escapeHtml(order.customerName);
    const safeOrderNumber = escapeHtml(order.orderNumber);
    const safeShippingLabel = escapeHtml(shippingLabel);
    const safeDeliveryDetails = escapeHtml(deliveryDetails);

    const html = `
      <!DOCTYPE html>
      <html lang="cs">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>Potvrzení objednávky Cardorra</title>
        </head>

        <body style="margin:0;padding:30px 12px;background:#f4f4f4;font-family:Arial,Helvetica,sans-serif;color:#171717;">
          <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;">

            <div style="padding:28px 30px;background:#090a0c;color:#ffffff;">
              <div style="font-size:27px;font-weight:800;letter-spacing:-1px;">
                Cardorra
                <span style="color:#a7ff54;">.</span>
              </div>

              <p style="margin:12px 0 0;color:#bdbdbd;font-size:13px;">
                Pokémon TCG obchod
              </p>
            </div>

            <div style="padding:30px;">
              <h1 style="margin:0 0 12px;font-size:24px;">
                Objednávku jsme přijali!
              </h1>

              <p style="margin:0 0 24px;color:#555555;line-height:1.6;">
                Dobrý den, ${safeCustomerName},<br />
                děkujeme za nákup. Tvoje objednávka byla úspěšně vytvořena.
              </p>

              <div style="padding:16px;background:#f5f5f5;border-radius:8px;margin-bottom:26px;">
                <div style="font-size:12px;color:#777777;margin-bottom:6px;">
                  ČÍSLO OBJEDNÁVKY
                </div>

                <strong style="font-size:18px;">
                  ${safeOrderNumber}
                </strong>
              </div>

              <h2 style="font-size:17px;margin:0 0 12px;">
                Objednané produkty
              </h2>

              <table style="width:100%;border-collapse:collapse;font-size:14px;">
                <tbody>
                  ${itemRows}
                </tbody>
              </table>

              <table style="width:100%;border-collapse:collapse;margin-top:18px;font-size:14px;">
                <tbody>
                  <tr>
                    <td style="padding:7px 0;color:#666666;">Produkty</td>
                    <td style="padding:7px 0;text-align:right;">${formatPrice(order.productsPrice)}</td>
                  </tr>

                  <tr>
                    <td style="padding:7px 0;color:#666666;">Doprava</td>
                    <td style="padding:7px 0;text-align:right;">${formatPrice(order.baseShippingPrice)}</td>
                  </tr>

                  <tr>
                    <td style="padding:7px 0;color:#666666;">Dobírka</td>
                    <td style="padding:7px 0;text-align:right;">${formatPrice(order.codFee)}</td>
                  </tr>

                  <tr>
                    <td style="padding:14px 0;border-top:1px solid #dddddd;font-size:17px;font-weight:bold;">
                      Celkem
                    </td>
                    <td style="padding:14px 0;border-top:1px solid #dddddd;text-align:right;font-size:17px;font-weight:bold;">
                      ${formatPrice(order.totalPrice)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style="margin-top:25px;padding:18px;background:#f5f5f5;border-radius:8px;">
                <h2 style="font-size:16px;margin:0 0 12px;">
                  Doručení a platba
                </h2>

                <p style="font-size:14px;line-height:1.6;margin:0;color:#555555;">
                  <strong>Doprava:</strong> ${safeShippingLabel}<br />
                  <strong>Místo doručení:</strong> ${safeDeliveryDetails || "—"}<br />
                  <strong>Platba:</strong> Dobírka
                </p>
              </div>

              ${
                orderUrl
                  ? `
                    <div style="margin-top:28px;text-align:center;">
                      <a
                        href="${escapeHtml(orderUrl)}"
                        style="display:inline-block;padding:15px 25px;background:#a7ff54;color:#090a0c;text-decoration:none;font-weight:bold;border-radius:7px;"
                      >
                        Zobrazit objednávku
                      </a>

                      <p style="font-size:12px;color:#777777;line-height:1.5;margin-top:14px;">
                        Přes tento odkaz můžeš sledovat stav objednávky a případně požádat o její zrušení.
                        Odkaz nesdílej s ostatními.
                      </p>
                    </div>
                  `
                  : ""
              }

              <p style="margin:30px 0 0;color:#777777;font-size:13px;line-height:1.6;">
                Děkujeme za důvěru a přejeme hezký den.<br />
                <strong>Tým Cardorra</strong>
              </p>
            </div>

            <div style="padding:18px 30px;background:#f5f5f5;color:#888888;font-size:11px;text-align:center;">
              Cardorra · Potvrzení objednávky
            </div>

          </div>
        </body>
      </html>
    `;

    const text = [
      "CARDORRA – POTVRZENÍ OBJEDNÁVKY",
      "",
      `Dobrý den, ${order.customerName},`,
      "děkujeme za nákup. Objednávku jsme přijali.",
      "",
      `Číslo objednávky: ${order.orderNumber}`,
      "",
      "PRODUKTY:",
      ...order.items.map(
        (item) =>
          `${item.name} – ${item.quantity}× ${formatPrice(item.price)} = ${formatPrice(item.price * item.quantity)}`
      ),
      "",
      `Produkty: ${formatPrice(order.productsPrice)}`,
      `Doprava: ${formatPrice(order.baseShippingPrice)}`,
      `Dobírka: ${formatPrice(order.codFee)}`,
      `Celkem: ${formatPrice(order.totalPrice)}`,
      "",
      `Doprava: ${shippingLabel}`,
      `Místo doručení: ${deliveryDetails || "—"}`,
      "Platba: Dobírka",
      "",
      orderUrl ? `Detail objednávky: ${orderUrl}` : "",
      "",
      "Děkujeme za nákup.",
      "Tým Cardorra",
    ].join("\n");

    console.log("RESEND: Sending email now...");

    const { data, error } = await resend.emails.send({
      from,
      to: order.customerEmail,
      subject: `Potvrzení objednávky ${order.orderNumber} | Cardorra`,
      html,
      text,
    });

    if (error) {
      console.error("====================================");
      console.error("RESEND SEND ERROR:");
      console.error(JSON.stringify(error, null, 2));
      console.error("====================================");
      return false;
    }

    if (!data?.id) {
      console.error("RESEND ERROR: Chybí ID odeslaného e-mailu.");
      console.error("RESEND RESPONSE:", data);
      return false;
    }

    console.log("====================================");
    console.log("ORDER CONFIRMATION EMAIL SENT");
    console.log("ORDER NUMBER:", order.orderNumber);
    console.log("RESEND EMAIL ID:", data.id);
    console.log("====================================");

    return true;
  } catch (error) {
    console.error("====================================");
    console.error("ORDER EMAIL CRASH:");
    console.error(error);
    console.error("====================================");
    return false;
  }
}