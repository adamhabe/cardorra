"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdmin } from "../../../../lib/admin/requireAdmin";
import { createAdminClient } from "../../../../lib/supabase/admin";

function getText(formData: FormData, name: string, maxLength = 500) {
  return String(formData.get(name) ?? "").trim().slice(0, maxLength);
}

export async function recordStockMovement(formData: FormData) {
  const admin = await requireAdmin();
  const supabase = createAdminClient();

  const productSlug = getText(formData, "product_slug", 200);
  const movementType = getText(formData, "movement_type", 30);
  const quantity = Number(formData.get("quantity_delta"));
  const unitCostRaw = getText(formData, "unit_cost", 50);
  const note = getText(formData, "note", 500);

  const allowedTypes = ["purchase", "adjustment", "return"];

  if (
    !productSlug ||
    !allowedTypes.includes(movementType) ||
    !Number.isSafeInteger(quantity) ||
    quantity === 0
  ) {
    redirect("/admin/sklad?error=invalid");
  }

  if (
    (movementType === "purchase" || movementType === "return") &&
    quantity < 1
  ) {
    redirect("/admin/sklad?error=direction");
  }

  let unitCost: number | null = null;

  if (unitCostRaw !== "") {
    unitCost = Number(unitCostRaw);

    if (!Number.isFinite(unitCost) || unitCost < 0) {
      redirect("/admin/sklad?error=cost");
    }
  }

  const { error } = await supabase.rpc(
    "admin_record_stock_movement_for_admin",
    {
      p_admin_user_id: admin.userId,
      p_product_slug: productSlug,
      p_quantity_delta: quantity,
      p_movement_type: movementType,
      p_unit_cost: unitCost,
      p_note: note || null,
    }
  );

  if (error) {
    console.error("STOCK MOVEMENT ERROR:", error);
    redirect(
      `/admin/sklad?error=${encodeURIComponent(error.message.slice(0, 150))}`
    );
  }

  revalidatePath("/admin");
  revalidatePath("/admin/sklad");
  revalidatePath("/admin/analytika");
  revalidatePath("/admin/produkty");
  revalidatePath("/");

  redirect("/admin/sklad?saved=movement");
}

export async function updateLowStockThreshold(formData: FormData) {
  await requireAdmin();

  const supabase = createAdminClient();

  const productSlug = getText(formData, "product_slug", 200);
  const threshold = Number(formData.get("low_stock_threshold"));

  if (
    !productSlug ||
    !Number.isSafeInteger(threshold) ||
    threshold < 0 ||
    threshold > 9999
  ) {
    redirect("/admin/sklad?error=threshold");
  }

  const { error } = await supabase
    .from("products")
    .update({
      low_stock_threshold: threshold,
    })
    .eq("slug", productSlug);

  if (error) {
    console.error("LOW STOCK THRESHOLD ERROR:", error);
    redirect("/admin/sklad?error=threshold-save");
  }

  revalidatePath("/admin");
  revalidatePath("/admin/sklad");

  redirect("/admin/sklad?saved=threshold");
}