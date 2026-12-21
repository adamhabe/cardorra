
"use client";

import { useState } from "react";
import { deleteProduct } from "./deleteAction";

type Props = {
  id: string;
};

export default function DeleteProductButton({ id }: Props) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        className="productHideButton"
        style={{
          borderColor: "#713b3b",
          color: "#ff9292",
        }}
        onClick={() => setConfirming(true)}
      >
        Smazat natrvalo
      </button>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "8px",
        flexWrap: "wrap",
      }}
    >
      <form action={deleteProduct}>
        <input type="hidden" name="id" value={id} />

        <button
          type="submit"
          className="productHideButton"
          style={{
            borderColor: "#713b3b",
            background: "#351719",
            color: "#ff9292",
          }}
        >
          Ano, smazat produkt
        </button>
      </form>

      <button
        type="button"
        className="productHideButton"
        onClick={() => setConfirming(false)}
      >
        Zrušit
      </button>
    </div>
  );
}
