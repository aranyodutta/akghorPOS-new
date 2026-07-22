/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Check, Clock3, ShoppingBag, Wifi, WifiOff, Zap } from "lucide-react";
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
  const account = useMemo(() => state?.zelleAccounts.filter((item) => item.active).sort((a, b) => a.sortOrder - b.sortOrder)[0], [state?.zelleAccounts]);
  if (loading && !state) return <main className="display-loading"><div className="display-logo">AK</div><span>Connecting display…</span></main>;
  if (!state || !station || !display) return <main className="display-loading"><WifiOff /><strong>Display unavailable</strong><span>{error || "Check the station link."}</span></main>;

  const idle = display.stage === "idle";
  const received = display.paymentStatus === "received";
  return <main className={`customer-display display-${display.stage} ${received ? "display-received" : ""}`} style={{ "--brand": state.event.primaryColor } as CSSProperties}>
    {idle && <div className="display-media" aria-hidden="true">
      {state.event.displayMediaUrl && (isVideo(state.event.displayMediaUrl) ? <video src={state.event.displayMediaUrl} autoPlay muted loop playsInline /> : <img src={state.event.displayMediaUrl} alt="" />)}
      <div className="display-media-overlay" />
      <div className="display-orb orb-one" /><div className="display-orb orb-two" />
    </div>}
    <header className="display-header"><div className="display-brand"><div className="display-brand-mark">AK</div><div><strong>{state.event.brandName}</strong><span>{state.event.tagline}</span></div></div><div className={`display-connection ${online ? "online" : "offline"}`}>{online ? <Wifi size={15} /> : <WifiOff size={15} />}<span>{station.id} · {online ? "Live" : "Offline"}</span></div></header>

    {idle ? <section className="idle-message"><span className="display-kicker">Welcome</span><h1>Good food.<br />Made with joy.</h1><p>Your order will appear here as it’s entered.</p><div className="idle-rule"><span /></div></section> : <section className="display-order-layout">
      <div className="display-order-copy">
        {display.stage === "payment" ? received ? <><span className="display-status-icon received"><Check /></span><span className="display-kicker">All set</span><h1>Payment received</h1><p>Thank you! Your order is being prepared.</p></> : display.paymentMethod === "Zelle" ? <><span className="display-status-icon pending"><Clock3 /></span><span className="display-kicker">Order #{display.orderNumber}</span><h1>Thanks—we’re checking your Zelle.</h1><p>You can continue to pickup. The cashier will see the confirmation when it arrives.</p></> : <><span className="display-status-icon received"><Check /></span><span className="display-kicker">Order #{display.orderNumber}</span><h1>Payment complete</h1><p>Thank you! Your order is being prepared.</p></> : <><span className="display-status-icon cart"><ShoppingBag /></span><span className="display-kicker">Your order</span><h1>Looking good.</h1><p>Please check the items and total as the cashier adds them.</p></>}
        {display.paymentMethod === "Zelle" && !received && account && <div className="display-zelle-account"><div className="display-zelle-copy"><Zap size={20} /><div><span>Send Zelle to</span><strong>{account.label || account.code}</strong><small>{account.bank}</small></div></div>{account.qrUrl && <img src={account.qrUrl} alt={`${account.label} Zelle QR code`} />}</div>}
      </div>
      <aside className="display-receipt">
        <div className="receipt-top"><span>{display.stage === "payment" ? `ORDER #${display.orderNumber}` : "CURRENT ORDER"}</span><strong>{display.items.reduce((sum, item) => sum + item.quantity, 0)} items</strong></div>
        <div className="receipt-items">{display.items.map((item) => <div className="receipt-item" key={item.productId}><span className="receipt-qty">{item.quantity}</span><span>{item.name}</span><strong>{formatMoney(item.priceCents * item.quantity)}</strong></div>)}</div>
        <div className="receipt-total"><span>Total</span><strong>{formatMoney(display.totalCents)}</strong></div>
      </aside>
    </section>}
    <footer className="display-footer"><span>{state.event.name} · {state.days.find((day) => day.id === display.dayId)?.label || display.dayId}</span><strong>Thank you for supporting AK Ghor</strong></footer>
  </main>;
}
