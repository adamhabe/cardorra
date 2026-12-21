
"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireAdmin } from "../../../../lib/admin/requireAdmin";
import { createAdminClient } from "../../../../lib/supabase/admin";
import { deleteStoredProductImage } from "../../../../lib/admin/productImages";

export async function deleteProduct(formData: FormData) {
  const adminUser = await requireAdmin();
  const supabase = createAdminClient();

  const id = String(formData.get("id") || "").trim();

  if (!id) {
    redirect("/admin/produkty");
  }

  // Nejdříve načteme údaje potřebné pro úklid a audit.
  const { data: product, error: fetchError } = await supabase
    .from("products")
    .select("id, name, slug, image_path")
    .eq("id", id)
    .maybeSingle();

  if (fetchError || !product) {
    redirect(
      `/admin/produkty?error=${encodeURIComponent(
        fetchError?.message || "Produkt nebyl nalezen."
      )}`
    );
  }

  // Smažeme pouze produkt. Objednávek ani jejich položek se nedotýkáme.
  const { error: deleteError } = await supabase
    .from("products")
    .delete()
    .eq("id", id);

  if (deleteError) {
    redirect(
      `/admin/produkty?error=${encodeURIComponent(
        deleteError.message
      )}`
    );
  }

  // Odstraníme případný samostatný skladový záznam.
  const { error: inventoryError } = await supabase
    .from("product_inventory")
    .delete()
    .eq("product_slug", product.slug);

  if (inventoryError) {
    console.error("PRODUCT INVENTORY DELETE ERROR:", inventoryError);
  }

  // Odstraníme obrázek ze Storage, pokud ho produkt měl.
  if (product.image_path) {
    await deleteStoredProductImage(product.image_path);
  }

  // Zaznamenáme administrátorskou akci.
  const { error: auditError } = await supabase
    .from("admin_audit_log")
    .insert({
      admin_user_id: adminUser.userId,
      action: "DELETE_PRODUCT",
      entity_type: "product",
      entity_id: id,
      details: {
        name: product.name,
        slug: product.slug,
      },
    });

  if (auditError) {
    console.error("PRODUCT DELETE AUDIT ERROR:", auditError);
  }

  // Obnovíme stránky, na kterých se produkt mohl zobrazovat.
  revalidatePath("/admin");
  revalidatePath("/admin/produkty");
  revalidatePath("/");
  revalidatePath("/pokemon");
  revalidatePath(`/produkt/${product.slug}`);

  redirect("/admin/produkty");
}
