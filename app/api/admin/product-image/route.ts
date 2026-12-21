import { NextResponse } from "next/server";

import { createClient } from "../../../../lib/supabase/server";
import { createAdminClient } from "../../../../lib/supabase/admin";

export const runtime = "nodejs";

const BUCKET = "product-images";

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const MAX_REQUEST_SIZE = 5 * 1024 * 1024;

const allowedTypes: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

class RequestTooLargeError extends Error {
  constructor() {
    super("REQUEST_TOO_LARGE");
  }
}

async function isAdmin() {
  const supabase = await createClient();

  const { data, error } = await supabase.auth.getClaims();

  const userId = data?.claims?.sub;

  if (error || !userId) {
    return false;
  }

  const admin = createAdminClient();

  const { data: adminRow, error: adminError } = await admin
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  return !adminError && !!adminRow;
}

function slugify(value: string) {
  const result = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "");

  return result || "product";
}

function isRealImage(buffer: Buffer, mime: string) {
  if (mime === "image/jpeg") {
    return (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
  }

  if (mime === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mime === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }

  return false;
}

/**
 * Načte request body postupně a nedovolí překročit
 * maximální velikost celého multipart požadavku.
 */
async function readLimitedBody(request: Request): Promise<Uint8Array> {
  const contentLength = request.headers.get("content-length");

  if (contentLength) {
    const parsedLength = Number(contentLength);

    if (
      !Number.isSafeInteger(parsedLength) ||
      parsedLength < 0
    ) {
      throw new Error("INVALID_CONTENT_LENGTH");
    }

    if (parsedLength > MAX_REQUEST_SIZE) {
      throw new RequestTooLargeError();
    }
  }

  if (!request.body) {
    throw new Error("EMPTY_REQUEST_BODY");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalSize = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      totalSize += value.byteLength;

      if (totalSize > MAX_REQUEST_SIZE) {
        await reader.cancel();
        throw new RequestTooLargeError();
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const result = new Uint8Array(totalSize);
  let offset = 0;

  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return result;
}

export async function POST(request: Request) {
  try {
    /*
      =========================
      OCHRANA PROTI CSRF
      =========================
    */

    const origin = request.headers.get("origin");

    if (!origin) {
      return NextResponse.json(
        {
          error: "Chybí Origin hlavička.",
        },
        {
          status: 403,
        }
      );
    }

    let requestOrigin: string;
    let expectedOrigin: string;

    try {
      requestOrigin = new URL(origin).origin;
      expectedOrigin = new URL(request.url).origin;
    } catch {
      return NextResponse.json(
        {
          error: "Neplatný původ požadavku.",
        },
        {
          status: 403,
        }
      );
    }

    if (requestOrigin !== expectedOrigin) {
      return NextResponse.json(
        {
          error: "Požadavek pochází z nepovoleného zdroje.",
        },
        {
          status: 403,
        }
      );
    }

    /*
      =========================
      ADMIN KONTROLA
      =========================
    */

    if (!(await isAdmin())) {
      return NextResponse.json(
        {
          error: "Nemáš oprávnění k uploadu.",
        },
        {
          status: 401,
        }
      );
    }

    /*
      =========================
      KONTROLA CONTENT-TYPE
      =========================
    */

    const contentType = request.headers.get("content-type");

    if (!contentType?.toLowerCase().includes("multipart/form-data")) {
      return NextResponse.json(
        {
          error: "Neplatný formát požadavku.",
        },
        {
          status: 400,
        }
      );
    }

    /*
      =========================
      LIMIT CELÉHO REQUESTU
      =========================
    */

    const rawBody = await readLimitedBody(request);

    /*
      =========================
      FORM DATA
      =========================
    */

    const headers = new Headers(request.headers);

    headers.delete("content-length");
    headers.delete("transfer-encoding");

    // Vytvoříme samostatný Uint8Array s vlastním ArrayBufferem.
    // Tím se vyhneme TypeScript chybě s Buffer<ArrayBufferLike>.
    const bodyBytes = new Uint8Array(rawBody.byteLength);
    bodyBytes.set(rawBody);

    const reconstructedRequest = new Request(request.url, {
      method: "POST",
      headers,
      body: bodyBytes,
    });

    const formData = await reconstructedRequest.formData();

    const file = formData.get("file");

    const slug = slugify(
      String(formData.get("slug") || "product")
    );

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        {
          error: "Nebyl vybrán obrázek.",
        },
        {
          status: 400,
        }
      );
    }

    /*
      =========================
      KONTROLA TYPU
      =========================
    */

    const extension = allowedTypes[file.type];

    if (!extension) {
      return NextResponse.json(
        {
          error: "Povolené jsou pouze JPG, PNG a WebP obrázky.",
        },
        {
          status: 400,
        }
      );
    }

    /*
      =========================
      KONTROLA VELIKOSTI SOUBORU
      =========================
    */

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        {
          error: "Obrázek je příliš velký. Maximum jsou 4 MB.",
        },
        {
          status: 400,
        }
      );
    }

    /*
      =========================
      KONTROLA OBSAHU SOUBORU
      =========================
    */

    const buffer = Buffer.from(await file.arrayBuffer());

    if (!isRealImage(buffer, file.type)) {
      return NextResponse.json(
        {
          error: "Soubor nevypadá jako platný obrázek.",
        },
        {
          status: 400,
        }
      );
    }

    /*
      =========================
      STORAGE PATH
      =========================
    */

    const filename = `${crypto.randomUUID()}.${extension}`;

    const path = `${slug}/${filename}`;

    /*
      =========================
      UPLOAD
      =========================
    */

    const admin = createAdminClient();

    const { error: uploadError } = await admin.storage
      .from(BUCKET)
      .upload(path, buffer, {
        contentType: file.type,
        cacheControl: "31536000",
        upsert: false,
      });

    if (uploadError) {
      console.error("PRODUCT IMAGE UPLOAD ERROR:", uploadError);

      return NextResponse.json(
        {
          error: "Obrázek se nepodařilo nahrát.",
        },
        {
          status: 500,
        }
      );
    }

    /*
      =========================
      PUBLIC URL
      =========================
    */

    const { data: publicData } = admin.storage
      .from(BUCKET)
      .getPublicUrl(path);

    return NextResponse.json({
      success: true,
      url: publicData.publicUrl,
      path,
    });
  } catch (error) {
    if (error instanceof RequestTooLargeError) {
      return NextResponse.json(
        {
          error: "Požadavek je příliš velký. Maximum je 5 MB.",
        },
        {
          status: 413,
        }
      );
    }

    if (
      error instanceof Error &&
      error.message === "INVALID_CONTENT_LENGTH"
    ) {
      return NextResponse.json(
        {
          error: "Neplatná velikost požadavku.",
        },
        {
          status: 400,
        }
      );
    }

    console.error("PRODUCT IMAGE API ERROR:", error);

    return NextResponse.json(
      {
        error: "Při uploadu nastala neočekávaná chyba.",
      },
      {
        status: 500,
      }
    );
  }
}