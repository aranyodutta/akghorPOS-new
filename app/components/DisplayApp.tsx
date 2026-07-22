/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Check, ShoppingBag, Wifi, WifiOff, Zap } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { useLlposState } from "./useLlposState";

function isVideo(url: string) {
  return /\.(mp4|webm|mov)(\?.*)?$/i.test(url);
}

export default function DisplayApp() {
  const { state, loading, error, online } = useLlposState(1200);
  const [stationId] = useState(() => typeof window === "undefined" ? "POS1" : new URLSearchParams(window.location.search).get("station") || "POS1");
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  const station = state?.stations.find((item) => item.id === stationId) || state?.stations[0];
  const display = station ? state?.displays[station.id] : undefined;
  const account = state?.zelleAccounts.find((item) => item.id === state.zelleSettings.currentAccountId && item.active) || state?.zelleAccounts.filter((item) => item.active).sort((a, b) => a.sortOrder - b.sortOrder)[0];
  if (loading && !state) return <main className="display-loading"><div className="display-logo">AK</div><span>Connecting display…</span></main>;
  if (!state || !station || !display) return <main className="display-loading"><WifiOff /><strong>Display unavailable</strong><span>{error || "Check the station link."}</span></main>;

  const idle = display.stage === "idle";
  const received = display.paymentStatus === "received";
  const zellePending = display.paymentMethod === "Zelle" && !received;
  const displayScale = (station.displayScale || 100) / 100;
  return <main className={`customer-display display-${display.stage} ${received ? "display-received" : ""} ${zellePending ? "display-zelle-payment" : ""}`} style={{ "--brand": state.event.primaryColor, "--display-zoom": String(displayScale), "--display-width": `${100 / displayScale}vw`, "--display-height": `${100 / displayScale}dvh` } as CSSProperties}>
    {idle && <div className="display-media" aria-hidden="true">
      {state.event.displayMediaUrl && (isVideo(state.event.displayMediaUrl) ? <video src={state.event.displayMediaUrl} autoPlay muted loop playsInline /> : <img src={state.event.displayMediaUrl} alt="" />)}
      <div className="display-media-overlay" />
      <div className="display-orb orb-one" /><div className="display-orb orb-two" />
    </div>}
    <header className="display-header"><div className="display-brand"><img className={`display-brand-logo ${idle ? "white-logo" : ""}`} src={idle ? state.event.sidebarLogoUrl : state.event.logoUrl} alt="AK Ghor" /><div><strong>{state.event.brandName}</strong><span>{state.event.tagline}</span></div></div><div className={`display-connection ${online ? "online" : "offline"}`}>{online ? <Wifi size={15} /> : <WifiOff size={15} />}<span>{station.id} · {online ? "Live" : "Offline"}</span></div></header>

    {idle ? <section className="idle-message"><span className="display-kicker">Welcome</span><h1>Good food.<br />Made with joy.</h1><p>Your order will appear here as it’s entered.</p><div className="idle-rule"><span /></div></section> : <section className="display-order-layout">
      <div className="display-order-copy">
        {display.stage === "payment" ? received ? <><span className="display-status-icon received"><Check /></span><span className="display-kicker">All set</span><h1>Payment received</h1><p>Thank you! Your order is being prepared.</p></> : display.paymentMethod === "Zelle" ? <><span className="display-kicker">Order #{display.orderNumber}</span><h1>Scan to pay<br />with Zelle</h1><p>Use your phone’s camera, then confirm the exact total shown on the right.</p></> : <><span className="display-status-icon received"><Check /></span><span className="display-kicker">Order #{display.orderNumber}</span><h1>Payment complete</h1><p>Thank you! Your order is being prepared.</p></> : <><span className="display-status-icon cart"><ShoppingBag /></span><span className="display-kicker">Your order</span><h1>Looking good.</h1><p>Please check the items and total as the cashier adds them.</p></>}
        {zellePending && account && <div className={`display-zelle-account ${account.qrUrl ? "has-qr" : "no-qr"}`}>{account.qrUrl ? <img src={account.qrUrl} alt={`${account.label} Zelle QR code`} /> : <div className="display-qr-missing"><Zap size={34} /><span>QR code not uploaded</span></div>}<div className="display-zelle-copy"><Zap size={22} /><div><span>Send payment to</span><strong>{account.label || account.code}</strong><small>{account.bank || "Zelle account"}</small></div></div></div>}
      </div>
      <aside className="display-receipt">
        <div className="receipt-top"><span>{display.stage === "payment" ? `ORDER #${display.orderNumber}` : "CURRENT ORDER"}</span><strong>{display.items.reduce((sum, item) => sum + item.quantity, 0)} items</strong></div>
        <div className="receipt-items">{display.items.map((item) => <div className="receipt-item" key={item.productId}><span className="receipt-qty">{item.quantity}</span><span>{item.name}</span><strong>{formatMoney(item.priceCents * item.quantity)}</strong></div>)}</div>
        <div className="receipt-total">{display.paymentMethod === "Zelle" ? <div className="receipt-charge-summary"><div><span>Subtotal</span><strong>{formatMoney(display.subtotalCents)}</strong></div><div className="zelle-fee-line"><span>Zelle processing fee</span><strong>{formatMoney(display.zelleFeeCents || 0)}</strong></div><div className="receipt-grand-total"><span>Total to send</span><strong>{formatMoney(display.totalCents)}</strong></div></div> : <div className="receipt-grand-total"><span>Total</span><strong>{formatMoney(display.totalCents)}</strong></div>}</div>
      </aside>
    </section>}
    <footer className="display-footer"><span>{state.event.name} · {state.days.find((day) => day.id === display.dayId)?.label || display.dayId}</span><strong>Thank you for supporting AK Ghor</strong></footer>
  </main>;
}
