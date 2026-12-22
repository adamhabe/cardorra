
"use client";

import Script from "next/script";
import { useState } from "react";

export type PacketaPickupPoint = {
  id: string;
  name: string;
};

type PacketaWidgetPoint = {
  id?: string;
  name?: string;
  error?: string | null;
};

declare global {
  interface Window {
    Packeta?: {
      Widget?: {
        pick: (
          apiKey: string,
          callback: (point: PacketaWidgetPoint | null) => void,
          options?: Record<string, unknown>
        ) => void;
      };
    };
  }
}

type Props = {
  selectedPoint: PacketaPickupPoint | null;
  onSelect: (point: PacketaPickupPoint | null) => void;
};

export default function PacketaPickupSelector({
  selectedPoint,
  onSelect,
}: Props) {
  const [widgetReady, setWidgetReady] = useState(false);
  const [widgetError, setWidgetError] = useState(false);

  const apiKey = process.env.NEXT_PUBLIC_PACKETA_API_KEY;

  function openWidget() {
    if (!apiKey || !window.Packeta?.Widget) {
      setWidgetError(true);
      return;
    }

    window.Packeta.Widget.pick(
      apiKey,
      (point) => {
        if (!point) return;

        if (
          typeof point.id !== "string" ||
          typeof point.name !== "string" ||
          point.error
        ) {
          setWidgetError(true);
          return;
        }

        onSelect({
          id: point.id,
          name: point.name,
        });

        setWidgetError(false);
      },
      {
        country: "cz",
        language: "cs",
        vendors: [
          { country: "cz" },
          { country: "cz", group: "zbox" },
        ],
      }
    );
  }

  return (
    <div style={{ marginTop: 16 }}>
      <Script
        src="https://widget.packeta.com/v6/www/js/library.js"
        strategy="afterInteractive"
        onLoad={() => setWidgetReady(true)}
        onError={() => setWidgetError(true)}
      />

      {selectedPoint ? (
        <div
          style={{
            padding: 14,
            border: "1px solid #a7ff54",
            borderRadius: 10,
            background: "rgba(167,255,84,0.06)",
          }}
        >
          <strong style={{ display: "block", marginBottom: 6 }}>
            Vybrané výdejní místo
          </strong>

          <span style={{ display: "block", fontSize: 13 }}>
            {selectedPoint.name}
          </span>

          <button
            type="button"
            onClick={openWidget}
            style={{
              marginTop: 12,
              cursor: "pointer",
              background: "transparent",
              border: 0,
              color: "#a7ff54",
              padding: 0,
              fontWeight: 600,
            }}
          >
            Změnit výdejní místo
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={openWidget}
          disabled={!widgetReady || !apiKey}
          style={{
            width: "100%",
            padding: "13px 16px",
            borderRadius: 9,
            border: "1px solid #a7ff54",
            background: "#a7ff54",
            color: "#090a0c",
            fontWeight: 700,
            cursor: widgetReady && apiKey ? "pointer" : "not-allowed",
            opacity: widgetReady && apiKey ? 1 : 0.55,
          }}
        >
          {!apiKey
            ? "Čeká na nastavení API klíče"
            : widgetReady
              ? "Vybrat výdejní místo"
              : "Načítám mapu..."}
        </button>
      )}

      {widgetError && (
        <p style={{ color: "#ff8585", fontSize: 12, marginTop: 10 }}>
          Výběr výdejního místa se nepodařilo načíst. Zkus to prosím znovu.
        </p>
      )}
    </div>
  );
}
