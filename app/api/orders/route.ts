import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createCustomerServerClient } from "../../../lib/supabase/customer-server";
import { sendOrderConfirmationEmail } from "../../../lib/email/send-order-confirmation";

export const runtime = "nodejs";

const MAX_REQUEST_SIZE = 64 * 1024;

const PACKETA_VALIDATION_URL =
  "https://widget.packeta.com/v6/pps/api/widget/v1/validate";

const COD_FEE = 30;

type IncomingOrderItem = {
  slug: string;
  quantity: number;
};

type OrderRequest = {
  customer: {
    name: string;
    email: string;
    phone: string;
    street?: string;
    houseNumber?: string;
    city?: string;
    zip?: string;
  };
  shipping: string;
  shippingPoint?: {
    id?: string;
    name?: string;
  };
  payment: string;
  items: IncomingOrderItem[];
};

type PacketaValidationResponse = {
  isValid?: boolean;
  point?: {
    name?: string;
  };
  errors?: unknown;
};

function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidCzechPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");

  if (digits.startsWith("00420") && digits.length === 14) {
    return true;
  }

  if (digits.startsWith("420") && digits.length === 12) {
    return true;
  }

  return digits.length === 9;
}

function getClientIp(request: Request) {
  const forwarded =
    request.headers.get("x-vercel-forwarded-for") ||
    request.headers.get("x-forwarded-for") ||
    request.headers.get("x-real-ip");

  return forwarded?.split(",")[0]?.trim() || null;
}

async function validatePacketaPickupPoint(pointId: string) {
  const apiKey = process.env.PACKETA_API_KEY;

  if (!apiKey) {
    return {
      success: false as const,
      unavailable: true,
      name: "",
    };
  }

  try {
    const response = await fetch(PACKETA_VALIDATION_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        apiKey,
        point: {
          id: pointId,
        },
        options: {
          country: "cz",
          vendors: [
            { country: "cz" },
            { country: "cz", group: "zbox" },
          ],
          cashOnDelivery: true,
        },
      }),
    });

    let result: PacketaValidationResponse;

    try {
      result = await response.json();
    } catch {
      console.error("PACKETA VALIDATION INVALID RESPONSE");

      return {
        success: false as const,
        unavailable: true,
        name: "",
      };
    }

    if (!response.ok) {
      console.error("PACKETA VALIDATION HTTP ERROR:", response.status);

      return {
        success: false as const,
        unavailable: true,
        name: "",
      };
    }

    if (
      result.isValid !== true ||
      typeof result.point?.name !== "string" ||
      !result.point.name.trim()
    ) {
      return {
        success: false as const,
        unavailable: false,
        name: "",
      };
    }

    return {
      success: true as const,
      unavailable: false,
      name: cleanText(result.point.name, 300),
    };
  } catch (error) {
    console.error("PACKETA VALIDATION ERROR:", error);

    return {
      success: false as const,
      unavailable: true,
      name: "",
    };
  }
}

export async function POST(request: Request) {
  try {
    /*
     * KONTROLA VELIKOSTI POŽADAVKU
     */

    const contentLength = request.headers.get("content-length");

    if (contentLength !== null) {
      const parsedLength = Number(contentLength);

      if (
        !Number.isSafeInteger(parsedLength) ||
        parsedLength < 0
      ) {
        return NextResponse.json(
          { error: "Neplatná velikost požadavku." },
          { status: 400 }
        );
      }

      if (parsedLength > MAX_REQUEST_SIZE) {
        return NextResponse.json(
          { error: "Požadavek je příliš velký." },
          { status: 413 }
        );
      }
    }

    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return NextResponse.json(
        { error: "Neplatný formát požadavku." },
        { status: 415 }
      );
    }

    if (!request.body) {
      return NextResponse.json(
        { error: "Chybí obsah požadavku." },
        { status: 400 }
      );
    }

    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalSize = 0;

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalSize += value.byteLength;

      if (totalSize > MAX_REQUEST_SIZE) {
        await reader.cancel();

        return NextResponse.json(
          { error: "Požadavek je příliš velký." },
          { status: 413 }
        );
      }

      chunks.push(value);
    }

    const bodyBytes = new Uint8Array(totalSize);
    let offset = 0;

    for (const chunk of chunks) {
      bodyBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    let body: OrderRequest;

    try {
      const bodyText = new TextDecoder("utf-8", {
        fatal: true,
      }).decode(bodyBytes);

      body = JSON.parse(bodyText) as OrderRequest;
    } catch {
      return NextResponse.json(
        { error: "Požadavek neobsahuje platný JSON." },
        { status: 400 }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Neplatná objednávka." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

    if (!supabaseUrl || !supabaseSecretKey) {
      return NextResponse.json(
        { error: "Server není správně nastavený." },
        { status: 500 }
      );
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseSecretKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    /*
     * OCHRANA PROTI ZAHLCENÍ API
     */

    const clientIp = getClientIp(request);

    if (!clientIp) {
      return NextResponse.json(
        { error: "Nepodařilo se ověřit požadavek." },
        { status: 503 }
      );
    }

    const ipHash = createHash("sha256")
      .update(clientIp)
      .digest("hex");

    const {
      data: allowed,
      error: rateLimitError,
    } = await supabase.rpc("consume_order_api_rate_limit", {
      p_ip_hash: ipHash,
    });

    if (rateLimitError) {
      console.error("ORDER RATE LIMIT ERROR:", rateLimitError);

      return NextResponse.json(
        { error: "Objednávkový systém je momentálně nedostupný." },
        { status: 503 }
      );
    }

    if (allowed !== true) {
      return NextResponse.json(
        {
          error:
            "Odeslal jsi příliš mnoho požadavků. Zkus to znovu za 15 minut.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": "900",
          },
        }
      );
    }

    /*
     * ZÁKAZNÍK
     */

    const customerName = cleanText(body.customer?.name, 120);
    const customerEmail = cleanText(body.customer?.email, 200).toLowerCase();
    const customerPhone = cleanText(body.customer?.phone, 40);

    const street = cleanText(body.customer?.street, 200);
    const houseNumber = cleanText(body.customer?.houseNumber, 30);
    const city = cleanText(body.customer?.city, 120);
    const zip = cleanText(body.customer?.zip, 20);

    if (!customerName || !customerEmail || !customerPhone) {
      return NextResponse.json(
        { error: "Chybí kontaktní údaje." },
        { status: 400 }
      );
    }

    if (!isValidEmail(customerEmail)) {
      return NextResponse.json(
        { error: "E-mail nemá platný formát." },
        { status: 400 }
      );
    }

    if (!isValidCzechPhone(customerPhone)) {
      return NextResponse.json(
        {
          error:
            "Telefonní číslo musí obsahovat přesně 9 číslic. Použij české číslo, případně předvolbu +420.",
        },
        { status: 400 }
      );
    }

    /*
     * DOPRAVA
     */

    const shippingPrices: Record<string, number> = {
      pickup: 79,
      address: 109,
    };

    if (
      !Object.prototype.hasOwnProperty.call(
        shippingPrices,
        body.shipping
      )
    ) {
      return NextResponse.json(
        { error: "Neplatný způsob dopravy." },
        { status: 400 }
      );
    }

    const shipping = body.shipping;
    const baseShippingPrice = shippingPrices[shipping];

    if (
      shipping === "address" &&
      (!street || !houseNumber || !city || !zip)
    ) {
      return NextResponse.json(
        { error: "Chybí kompletní doručovací adresa." },
        { status: 400 }
      );
    }

    const shippingPointId = cleanText(body.shippingPoint?.id, 100);

    let shippingPointName = "";

    if (shipping === "pickup") {
      if (!shippingPointId) {
        return NextResponse.json(
          { error: "Vyber prosím výdejní místo." },
          { status: 400 }
        );
      }

      const validation = await validatePacketaPickupPoint(
        shippingPointId
      );

      if (validation.unavailable) {
        return NextResponse.json(
          {
            error:
              "Ověření výdejního místa je momentálně nedostupné. Zkus to prosím později.",
          },
          { status: 503 }
        );
      }

      if (!validation.success) {
        return NextResponse.json(
          {
            error:
              "Vybrané výdejní místo není platné. Vyber prosím jiné.",
          },
          { status: 400 }
        );
      }

      shippingPointName = validation.name;
    }

    /*
     * PLATBA
     */

    const payment = cleanText(body.payment, 30);

    if (payment !== "card" && payment !== "cod") {
      return NextResponse.json(
        { error: "Neplatný způsob platby." },
        { status: 400 }
      );
    }

    if (payment === "card") {
      return NextResponse.json(
        { error: "Platby kartou zatím nejsou aktivní." },
        { status: 503 }
      );
    }

    const codFee = payment === "cod" ? COD_FEE : 0;

    /*
     * CELKOVÁ CENA DOPRAVY
     *
     * Do databáze se ukládá doprava včetně dobírky.
     */

    const shippingPrice =
      baseShippingPrice + codFee;

    /*
     * POLOŽKY
     */

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Objednávka neobsahuje produkty." },
        { status: 400 }
      );
    }

    if (body.items.length > 50) {
      return NextResponse.json(
        { error: "Objednávka obsahuje příliš mnoho položek." },
        { status: 400 }
      );
    }

    /*
     * SLOUČENÍ DUPLICIT
     */

    const requestedItems = new Map<string, number>();

    for (const item of body.items) {
      if (
        !item ||
        typeof item.slug !== "string" ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        return NextResponse.json(
          { error: "Objednávka obsahuje neplatnou položku." },
          { status: 400 }
        );
      }

      const slug = item.slug.trim();

      if (!slug || slug.length > 200) {
        return NextResponse.json(
          { error: "Objednávka obsahuje neplatný produkt." },
          { status: 400 }
        );
      }

      const previous = requestedItems.get(slug) || 0;
      const quantity = previous + item.quantity;

      if (!Number.isSafeInteger(quantity)) {
        return NextResponse.json(
          { error: "Neplatné množství produktu." },
          { status: 400 }
        );
      }

      requestedItems.set(slug, quantity);
    }

    /*
     * PRODUKTY Z DATABÁZE
     */

    const requestedSlugs = Array.from(requestedItems.keys());

    const {
      data: databaseProducts,
      error: productsError,
    } = await supabase
      .from("products")
      .select("slug, name, price, active")
      .in("slug", requestedSlugs)
      .eq("active", true);

    if (productsError) {
      console.error("ORDER PRODUCTS ERROR:", productsError);

      return NextResponse.json(
        { error: "Nepodařilo se ověřit produkty." },
        { status: 500 }
      );
    }

    const verifiedItems: {
      slug: string;
      name: string;
      price: number;
      quantity: number;
    }[] = [];

    let productsPrice = 0;

    for (const [slug, quantity] of requestedItems) {
      const product = databaseProducts?.find(
        (item) => item.slug === slug
      );

      if (!product) {
        return NextResponse.json(
          {
            error: `Produkt "${slug}" neexistuje nebo není aktivní.`,
          },
          { status: 400 }
        );
      }

      const price = Number(product.price);

      if (!Number.isSafeInteger(price) || price < 0) {
        return NextResponse.json(
          { error: "Neplatná cena produktu." },
          { status: 500 }
        );
      }

      productsPrice += price * quantity;

      verifiedItems.push({
        slug: product.slug,
        name: product.name,
        price,
        quantity,
      });
    }

    const finalPrice =
      productsPrice + shippingPrice;

    if (!Number.isSafeInteger(finalPrice) || finalPrice < 0) {
      return NextResponse.json(
        { error: "Neplatná celková cena objednávky." },
        { status: 400 }
      );
    }

    /*
     * OVĚŘENÍ PŘIHLÁŠENÉHO ZÁKAZNÍKA
     */

    let customerUserId: string | null = null;

    try {
      const authClient = await createCustomerServerClient();

      const {
        data: { user },
        error: authError,
      } = await authClient.auth.getUser();

      if (authError) {
        console.error("ORDER AUTH ERROR:", authError);
      } else if (user) {
        customerUserId = user.id;
      }
    } catch (authError) {
      console.error("ORDER AUTH CRASH:", authError);
    }

    /*
     * ČÍSLO OBJEDNÁVKY
     */

    const today = new Date()
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, "");

    const random = randomUUID()
      .slice(0, 8)
      .toUpperCase();

    const orderNumber = `TCG-${today}-${random}`;

    /*
     * ATOMICKÉ VYTVOŘENÍ OBJEDNÁVKY
     */

    const {
      data,
      error,
    } = await supabase.rpc("create_order_with_stock_v4", {
      p_order_number: orderNumber,
      p_customer_name: customerName,
      p_customer_email: customerEmail,
      p_customer_phone: customerPhone,
      p_customer_user_id: customerUserId,
      p_street: shipping === "address" ? street : "",
      p_house_number: shipping === "address" ? houseNumber : "",
      p_city: shipping === "address" ? city : "",
      p_zip: shipping === "address" ? zip : "",
      p_shipping_method: shipping,
      p_shipping_point_id: shipping === "pickup" ? shippingPointId : "",
      p_shipping_point_name: shipping === "pickup" ? shippingPointName : "",
      p_payment_method: "cod",
      p_products_price: productsPrice,
      p_shipping_price: shippingPrice,
      p_total_price: finalPrice,
      p_items: verifiedItems,
    });

    if (error) {
      console.error("ORDER RPC ERROR:", error);

      if (error.message.includes("OUT_OF_STOCK:")) {
        return NextResponse.json(
          {
            error:
              "Některý produkt už není v požadovaném množství skladem.",
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { error: "Objednávku se nepodařilo uložit." },
        { status: 500 }
      );
    }

    const result = Array.isArray(data) ? data[0] : data;

    if (!result || !result.order_number) {
      return NextResponse.json(
        { error: "Objednávku se nepodařilo dokončit." },
        { status: 500 }
      );
    }

    /*
     * SOUKROMÝ ODKAZ NA OBJEDNÁVKU
     */

    const {
      data: createdOrder,
      error: tokenError,
    } = await supabase
      .from("orders")
      .select("customer_token")
      .eq("order_number", result.order_number)
      .maybeSingle();

    if (tokenError) {
      console.error("ORDER TOKEN ERROR:", tokenError);
    }

    const orderToken = createdOrder?.customer_token || null;

    /*
     * POTVRZOVACÍ E-MAIL
     */

    await sendOrderConfirmationEmail({
      customerName,
      customerEmail,
      orderNumber: result.order_number,
      orderToken,
      items: verifiedItems.map((item) => ({
        name: item.name,
        price: item.price,
        quantity: item.quantity,
      })),
      productsPrice,
      baseShippingPrice,
      codFee,
      shippingPrice,
      totalPrice: finalPrice,
      shippingMethod: shipping,
      shippingPointName:
        shipping === "pickup" ? shippingPointName : undefined,
      street: shipping === "address" ? street : undefined,
      city: shipping === "address" ? city : undefined,
      zip: shipping === "address" ? zip : undefined,
    });

    /*
     * ÚSPĚŠNÁ OBJEDNÁVKA
     */

    return NextResponse.json(
      {
        success: true,
        orderNumber: result.order_number,
        orderToken,
        paymentMethod: "cod",
        paymentStatus: "pending",
        productsPrice,
        baseShippingPrice,
        codFee,
        shippingPrice,
        finalPrice,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("ORDER API CRASH:", error);

    return NextResponse.json(
      { error: "Neočekávaná chyba serveru." },
      { status: 500 }
    );
  }
}