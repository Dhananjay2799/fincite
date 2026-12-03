import { ImageResponse } from "next/og";

// The card shown when a link to FinCite is shared. Generated once at build time.
export const alt = "FinCite: money questions, answered with exact wording from official CFPB guidance.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px",
          background: "#f6f5ee",
          color: "#1f3a2b",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: "#29553f",
              color: "#f1f6e9",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 36,
              fontWeight: 700,
            }}
          >
            F
          </div>
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1 }}>FinCite.</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 76, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05 }}>Money questions.</div>
          <div style={{ fontSize: 76, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05, color: "#4c7a5a" }}>
            Official sources.
          </div>
          <div style={{ fontSize: 30, color: "#5d6b57", marginTop: 12, maxWidth: 900, lineHeight: 1.4 }}>
            Credit cards, credit reports and debt collection, answered with the exact wording of 163 CFPB articles.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "#7f846c" }}>
          <div>Every excerpt links to its source</div>
          <div>fincite-rouge.vercel.app</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
