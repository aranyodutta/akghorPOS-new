/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  Archive,
  BarChart3,
  Check,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  Download,
  ExternalLink,
  Fullscreen,
  LayoutDashboard,
  Minus,
  MonitorUp,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShoppingBag,
  SlidersHorizontal,
  Ticket,
  Trash2,
  TriangleAlert,
  Upload,
  Users,
  Wifi,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { formatMoney, formatShortDate, formatTime, minutesSince, slugify } from "@/lib/format";
import type {
  AppState,
  DayConfig,
  InventoryAdjustment,
  Order,
  PaymentMethod,
  PaymentStatus,
  Product,
  StateAction,
  Station,
  ZelleAccount,
} from "@/lib/types";
import { ApiError, useLlposState } from "./useLlposState";

type View = "sell" | "orders" | "inventory" | "analytics" | "zelle" | "manage";
type Mutate = (action: StateAction) => Promise<{ orderId?: string; orderNumber?: number; duplicate?: boolean }>;

const NAV: Array<{ id: View; label: string; icon: typeof ShoppingBag }> = [
  { id: "sell", label: "Sell", icon: ShoppingBag },
  { id: "orders", label: "Orders", icon: ClipboardList },
  { id: "inventory", label: "Inventory", icon: Package },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "zelle", label: "Zelle Control", icon: Zap },
  { id: "manage", label: "Manage", icon: Settings2 },
];

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  received: "Received",
  waiting: "Waiting",
  review: "Review",
  overdue: "Overdue",
  missing: "Missing",
};

function StatusPill({ status }: { status: PaymentStatus }) {
  return <span className={`status-pill status-${status}`}><span />{PAYMENT_LABELS[status]}</span>;
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return <button type="button" className="switch" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><span /></button>;
}

function EmptyState({ icon: Icon = ShoppingBag, title, body }: { icon?: typeof ShoppingBag; title: string; body: string }) {
  return <div className="empty-state"><Icon size={30} /><h3>{title}</h3><p>{body}</p></div>;
}

function SkeletonApp() {
  return <main className="loading-shell"><div className="loading-mark">AK</div><div><strong>Opening SMPOS</strong><span>Preparing the registers…</span></div></main>;
}

function Toast({ message, kind, onClose }: { message: string; kind: "good" | "bad"; onClose: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 4200);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);
  return <div className={`toast toast-${kind}`} role="status">{kind === "good" ? <Check size={18} /> : <TriangleAlert size={18} />}<span>{message}</span><button onClick={onClose} aria-label="Close"><X size={16} /></button></div>;
}

function getInventory(state: AppState, dayId: string, productId: string) {
  return state.inventory.find((row) => row.dayId === dayId && row.productId === productId);
}

function ProductVisual({ product }: { product: Product }) {
  if (product.imageUrl) return <img className="product-image" src={product.imageUrl} alt="" />;
  return <div className="product-monogram" style={{ "--accent": product.accent } as CSSProperties}><span>{product.code.slice(0, 3)}</span></div>;
}

function TicketSummary({ rows, state }: { rows: Array<{ product: Product; quantity: number }>; state: AppState }) {
  const tickets = [...state.ticketTypes].sort((a, b) => a.sortOrder - b.sortOrder);
  const counts = Object.fromEntries(tickets.map(({ id }) => [id, rows.filter((row) => row.product.ticketColor === id).reduce((sum, row) => sum + row.quantity, 0)])) as Record<string, number>;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return <section className={`ticket-summary ${total ? "has-tickets" : "no-tickets"}`} aria-label="Tickets to hand out">
    <div className="ticket-summary-title"><Ticket size={21} /><span><strong>Tickets to hand out</strong><small>{total ? `${total} total ticket${total === 1 ? "" : "s"}` : "This order does not need tickets"}</small></span></div>
    {total ? <div className="ticket-count-grid">{tickets.map(({ id, name, color }) => <div className={`ticket-count ${counts[id] ? "active" : "zero"}`} style={{ background: color }} key={id}><strong>{counts[id]}</strong><span>{name}</span></div>)}</div> : <strong className="no-ticket-message">NO TICKETS</strong>}
  </section>;
}

function PaymentButtons({ station, busy, onPay, zelleFeeCents, subtotalCents }: { station: Station; busy: boolean; onPay: (method: PaymentMethod) => void; zelleFeeCents: number; subtotalCents: number }) {
  return <div className="payment-buttons">
    {station.acceptsCash && <button className="pay-button pay-cash" disabled={busy} onClick={() => onPay("Cash")}><span className="pay-icon"><CircleDollarSign size={22} /></span><span><strong>Cash</strong><small>Complete sale</small></span></button>}
    {station.acceptsZelle && <button className="pay-button pay-zelle" disabled={busy} onClick={() => onPay("Zelle")}><span className="pay-icon"><Zap size={22} /></span><span><strong>Zelle {formatMoney(subtotalCents + zelleFeeCents)}</strong><small>{zelleFeeCents ? `Includes ${formatMoney(zelleFeeCents)} fee` : "Track payment"}</small></span></button>}
  </div>;
}

function RecentZelle({ orders, mutate }: { orders: Order[]; mutate: Mutate }) {
  const recent = orders.filter((order) => order.paymentMethod === "Zelle" && order.status !== "void").slice(0, 3);
  return <section className="recent-zelle panel">
    <div className="section-heading"><div><span className="eyebrow">Live check</span><h2>Recent Zelle</h2></div><Zap size={20} /></div>
    {recent.length === 0 ? <p className="soft-copy">Zelle orders will appear here for quick follow-up.</p> : <div className="compact-order-list">
      {recent.map((order) => <div className="compact-order" key={order.id}>
        <div><strong>#{order.orderNumber}</strong><span>{formatTime(order.createdAt)} · {formatMoney(order.totalCents)}</span></div>
        <StatusPill status={order.paymentStatus} />
        {order.paymentStatus !== "received" && <button className="icon-button success" aria-label={`Mark order ${order.orderNumber} received`} onClick={() => void mutate({ type: "UPDATE_PAYMENT_STATUS", payload: { orderId: order.id, paymentStatus: "received" } })}><Check size={16} /></button>}
      </div>)}
    </div>}
  </section>;
}

function SellView({ state, station, dayId, mutate, queueOrder, notify }: {
  state: AppState;
  station: Station;
  dayId: string;
  mutate: Mutate;
  queueOrder: (action: Extract<StateAction, { type: "CREATE_ORDER" }>) => void;
  notify: (message: string, kind?: "good" | "bad") => void;
}) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState<{ orderNumber?: number; queued?: boolean; method: PaymentMethod } | null>(null);
  const lastSynced = useRef("");

  const products = useMemo(() => state.products
    .filter((product) => product.active && product.dayIds.includes(dayId))
    .sort((a, b) => a.sortOrder - b.sortOrder), [dayId, state.products]);
  const categories = ["All", ...Array.from(new Set(products.map((product) => product.category)))];
  const filtered = products.filter((product) => (category === "All" || product.category === category) && `${product.name} ${product.code}`.toLowerCase().includes(search.toLowerCase()));
  const cartRows = products.filter((product) => cart[product.id]).map((product) => ({ product, quantity: cart[product.id] }));
  const total = cartRows.reduce((sum, row) => sum + row.product.priceCents * row.quantity, 0);
  const count = cartRows.reduce((sum, row) => sum + row.quantity, 0);

  useEffect(() => {
    if (completed || cartRows.length === 0) return;
    const signature = JSON.stringify([station.id, dayId, cartRows.map((row) => [row.product.id, row.quantity])]);
    if (signature === lastSynced.current) return;
    const timer = window.setTimeout(() => {
      lastSynced.current = signature;
      void mutate({ type: "SYNC_DISPLAY_CART", payload: { stationId: station.id, dayId, items: cartRows.map((row) => ({ productId: row.product.id, quantity: row.quantity })) } }).catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [cartRows, completed, dayId, mutate, station.id]);

  const add = (product: Product) => {
    if (completed) return;
    const inventory = getInventory(state, dayId, product.id);
    const current = cart[product.id] || 0;
    if (inventory?.track && current >= inventory.current) {
      notify(`${product.name} has no more stock available.`, "bad");
      return;
    }
    setCart((value) => ({ ...value, [product.id]: current + 1 }));
  };

  const changeQuantity = (productId: string, delta: number) => {
    if (completed) return;
    setCart((value) => {
      const next = Math.max(0, (value[productId] || 0) + delta);
      const copy = { ...value };
      if (!next) delete copy[productId]; else copy[productId] = next;
      return copy;
    });
  };

  const pay = async (method: PaymentMethod) => {
    if (!cartRows.length || busy) return;
    setBusy(true);
    const action: Extract<StateAction, { type: "CREATE_ORDER" }> = {
      type: "CREATE_ORDER",
      payload: {
        clientRequestId: crypto.randomUUID(),
        stationId: station.id,
        dayId,
        paymentMethod: method,
        items: cartRows.map((row) => ({ productId: row.product.id, quantity: row.quantity })),
      },
    };
    try {
      const result = await mutate(action);
      setCompleted({ orderNumber: result.orderNumber, method });
      notify(`Order #${result.orderNumber} saved.`);
    } catch (caught) {
      if (!(caught instanceof ApiError) || caught.status === 0 || caught.status >= 500) {
        queueOrder(action);
        setCompleted({ queued: true, method });
        notify("Order saved offline and queued for sync.");
      } else notify(caught.message, "bad");
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    await mutate({ type: "CLEAR_DISPLAY", payload: { stationId: station.id } }).catch(() => undefined);
    setCart({});
    setCompleted(null);
    lastSynced.current = "";
  };

  return <div className="sell-layout">
    <section className="catalog-panel">
      <div className="catalog-toolbar">
        <label className="search-box"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search menu" aria-label="Search menu" /></label>
        <div className="category-tabs" role="tablist">{categories.map((item) => <button key={item} className={category === item ? "active" : ""} onClick={() => setCategory(item)}>{item}</button>)}</div>
      </div>
      {filtered.length ? <div className="product-grid">{filtered.map((product) => {
        const stock = getInventory(state, dayId, product.id);
        const quantity = cart[product.id] || 0;
        const soldOut = Boolean(stock?.track && stock.current <= 0);
        const low = Boolean(stock?.track && stock.current > 0 && stock.current <= 10);
        return <button className={`product-card ${soldOut ? "sold-out" : ""}`} disabled={soldOut || Boolean(completed)} key={product.id} onClick={() => add(product)}>
          <ProductVisual product={product} />
          <span className="product-card-copy"><span className="product-code">{product.code}</span><strong>{product.name}</strong><span className="product-price">{formatMoney(product.priceCents)}</span></span>
          {quantity > 0 && <span className="cart-quantity">{quantity}</span>}
          {stock?.track && <span className={`stock-chip ${low || soldOut ? "stock-low" : ""}`}>{soldOut ? "Sold out" : `${stock.current} left`}</span>}
          {product.ticketColor !== "none" && <span className="product-ticket-badge" style={{ background: state.ticketTypes.find((ticket) => ticket.id === product.ticketColor)?.color || "#6b7280" }}><Ticket size={11} /> {state.ticketTypes.find((ticket) => ticket.id === product.ticketColor)?.name || product.ticketColor}</span>}
        </button>;
      })}</div> : <EmptyState icon={Search} title="No menu items found" body="Try another search or category." />}
    </section>

    <aside className="checkout-column">
      <section className="cart-panel panel">
        <div className="section-heading"><div><span className="eyebrow">Current sale</span><h2>Order <span>{count || ""}</span></h2></div>{cartRows.length > 0 && !completed && <button className="text-button danger" onClick={() => void clear()}>Clear</button>}</div>
        {cartRows.length > 0 && <TicketSummary rows={cartRows} state={state} />}
        {completed ? <div className={`sale-complete ${completed.method === "Zelle" ? "is-zelle" : ""}`}>
          <span className="complete-icon">{completed.queued ? <WifiOff /> : completed.method === "Zelle" ? <Zap /> : <Check />}</span>
          <h3>{completed.queued ? "Saved offline" : completed.method === "Zelle" ? "Zelle order saved" : "Payment complete"}</h3>
          <p>{completed.queued ? "This order will sync automatically when the connection returns." : completed.orderNumber ? `Order #${completed.orderNumber} is ready for the next step.` : "Order saved."}</p>
          <button className="primary-button large" onClick={() => void clear()}>Next customer</button>
        </div> : cartRows.length ? <>
          <div className="cart-list">{cartRows.map(({ product, quantity }) => <div className="cart-row" key={product.id}>
            <div className="cart-row-main"><strong>{product.name}</strong><span>{formatMoney(product.priceCents)} each</span></div>
            <div className="stepper"><button onClick={() => changeQuantity(product.id, -1)} aria-label={`Remove one ${product.name}`}><Minus size={15} /></button><strong>{quantity}</strong><button onClick={() => add(product)} aria-label={`Add one ${product.name}`}><Plus size={15} /></button></div>
            <strong className="line-total">{formatMoney(product.priceCents * quantity)}</strong>
          </div>)}</div>
          <div className="cart-total"><span>Total</span><strong>{formatMoney(total)}</strong></div>
          <PaymentButtons station={station} busy={busy} onPay={pay} subtotalCents={total} zelleFeeCents={state.zelleSettings.processingFeeEnabled ? state.zelleSettings.processingFeeCents : 0} />
          <p className="checkout-note">Stock is rechecked when the order saves, protecting the final item across registers.</p>
        </> : <EmptyState icon={ShoppingBag} title="Ready for an order" body="Tap menu items to add them here." />}
      </section>
      {station.acceptsZelle && <RecentZelle orders={state.orders} mutate={mutate} />}
    </aside>
  </div>;
}

function OrdersView({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("All");
  const [status, setStatus] = useState("All");
  const orders = state.orders.filter((order) => {
    const haystack = `#${order.orderNumber} ${order.stationId} ${order.items.map((item) => item.name).join(" ")}`.toLowerCase();
    return haystack.includes(search.toLowerCase()) && (method === "All" || order.paymentMethod === method) && (status === "All" || order.status === status || order.paymentStatus === status);
  });

  const exportCsv = () => {
    const rows = [["Order", "Day", "Register", "Time", "Payment", "Payment status", "Order status", "Items", "Total"], ...orders.map((order) => [
      String(order.orderNumber), order.dayId, order.stationId, new Date(order.createdAt).toISOString(), order.paymentMethod, order.paymentStatus, order.status,
      order.items.map((item) => `${item.quantity}x ${item.name}`).join("; "), (order.totalCents / 100).toFixed(2),
    ])];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = `${slugify(state.event.name)}-orders.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const voidOrder = async (order: Order) => {
    const reason = window.prompt(`Why are you voiding order #${order.orderNumber}?`, "Customer cancellation");
    if (reason === null) return;
    try {
      await mutate({ type: "VOID_ORDER", payload: { orderId: order.id, reason } });
      notify(`Order #${order.orderNumber} voided and stock restored.`);
    } catch (caught) { notify(caught instanceof Error ? caught.message : "Unable to void order.", "bad"); }
  };

  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">Audit trail</span><h1>Order tracking</h1><p>Find, review, export, or safely void any sale.</p></div><button className="secondary-button" onClick={exportCsv}><Download size={17} /> Export CSV</button></div>
    <section className="filter-bar panel"><label className="search-box"><Search size={18} /><input placeholder="Order, item, or register" value={search} onChange={(event) => setSearch(event.target.value)} /></label><label className="select-wrap"><span>Payment</span><select value={method} onChange={(event) => setMethod(event.target.value)}><option>All</option><option>Cash</option><option>Zelle</option></select><ChevronDown size={15} /></label><label className="select-wrap"><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option>All</option><option value="open">Open</option><option value="received">Received</option><option value="waiting">Waiting</option><option value="review">Review</option><option value="overdue">Overdue</option><option value="missing">Missing</option><option value="void">Void</option></select><ChevronDown size={15} /></label></section>
    <section className="table-panel panel">
      {orders.length ? <div className="orders-table-wrap"><table className="data-table orders-table"><thead><tr><th>Order</th><th>Time</th><th>Items</th><th>Register</th><th>Payment</th><th>Status</th><th>Total</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{orders.map((order) => <tr className={order.status === "void" ? "is-void" : ""} key={order.id}><td data-label="Order"><strong>#{order.orderNumber}</strong><small>{order.dayId}</small></td><td data-label="Time">{formatTime(order.createdAt)}<small>{formatShortDate(order.createdAt)}</small></td><td data-label="Items"><span className="item-summary">{order.items.map((item) => `${item.quantity}× ${item.name}`).join(", ")}</span></td><td data-label="Register">{order.stationId}</td><td data-label="Payment"><span className={`method-chip method-${order.paymentMethod.toLowerCase()}`}>{order.paymentMethod}</span></td><td data-label="Status">{order.status === "void" ? <span className="status-pill status-void"><span />Void</span> : <StatusPill status={order.paymentStatus} />}</td><td data-label="Total"><strong>{formatMoney(order.totalCents)}</strong></td><td><button className="icon-button" disabled={order.status === "void"} title="Void order" onClick={() => void voidOrder(order)}><MoreHorizontal size={18} /></button></td></tr>)}</tbody></table></div> : <EmptyState icon={ClipboardList} title="No matching orders" body="Orders appear as soon as a register completes a sale." />}
    </section>
  </div>;
}

function InventoryView({ state, dayId, mutate, notify }: { state: AppState; dayId: string; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const [filter, setFilter] = useState<"all" | "low" | "out">("all");
  const [mode, setMode] = useState<"live" | "setup">("live");
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const tracked = state.products.filter((product) => product.active && product.dayIds.includes(dayId) && getInventory(state, dayId, product.id)?.track).sort((a, b) => a.sortOrder - b.sortOrder);
  const rows = tracked.filter((product) => {
    const current = getInventory(state, dayId, product.id)?.current ?? 0;
    return filter === "all" || (filter === "low" && current > 0 && current <= 10) || (filter === "out" && current <= 0);
  });
  const low = tracked.filter((product) => (getInventory(state, dayId, product.id)?.current ?? 0) > 0 && (getInventory(state, dayId, product.id)?.current ?? 0) <= 10).length;
  const out = tracked.filter((product) => (getInventory(state, dayId, product.id)?.current ?? 0) <= 0).length;

  const adjust = async (product: Product, sign: 1 | -1, reason: InventoryAdjustment["reason"]) => {
    const amount = Math.max(0, Math.round(Number(amounts[product.id] || 0)));
    if (!amount) return notify("Enter an adjustment amount first.", "bad");
    try {
      await mutate({ type: "ADJUST_INVENTORY", payload: { dayId, productId: product.id, delta: amount * sign, reason } });
      setAmounts((value) => ({ ...value, [product.id]: "" }));
      notify(`${product.name} stock updated.`);
    } catch (caught) { notify(caught instanceof Error ? caught.message : "Unable to adjust stock.", "bad"); }
  };

  const setOpening = async (product: Product) => {
    const amount = Math.max(0, Math.round(Number(amounts[product.id] || 0)));
    try {
      await mutate({ type: "SET_INVENTORY", payload: { dayId, productId: product.id, initial: amount, current: amount, track: true } });
      setAmounts((value) => ({ ...value, [product.id]: "" }));
      notify(`${product.name} opening stock set to ${amount}.`);
    } catch (caught) { notify(caught instanceof Error ? caught.message : "Unable to set opening stock.", "bad"); }
  };

  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">{mode === "live" ? "Live stock" : "Before opening"}</span><h1>Inventory</h1><p>{mode === "live" ? "See what needs attention, then make a clearly labeled adjustment." : "Set the opening quantity for every tracked item before the selling day begins."}</p></div><div className="inventory-mode"><button className={mode === "live" ? "active" : ""} onClick={() => setMode("live")}>Live adjustments</button><button className={mode === "setup" ? "active" : ""} onClick={() => { setMode("setup"); setFilter("all"); }}>Opening setup</button></div></div>
    <div className="metric-grid inventory-metrics"><button className={filter === "all" ? "metric-card selected" : "metric-card"} onClick={() => setFilter("all")}><Package /><span>Tracked items</span><strong>{tracked.length}</strong><small>For {dayId}</small></button><button className={filter === "low" ? "metric-card selected warning" : "metric-card warning"} onClick={() => setFilter("low")}><TriangleAlert /><span>Running low</span><strong>{low}</strong><small>10 or fewer</small></button><button className={filter === "out" ? "metric-card selected danger" : "metric-card danger"} onClick={() => setFilter("out")}><Archive /><span>Sold out</span><strong>{out}</strong><small>Needs restock</small></button></div>
    <section className="inventory-grid">{rows.map((product) => {
      const row = getInventory(state, dayId, product.id)!;
      const percent = row.initial > 0 ? Math.min(100, (row.current / row.initial) * 100) : 0;
      return <article className="inventory-card panel" key={product.id}><div className="inventory-card-head"><ProductVisual product={product} /><div><span>{product.code}</span><h3>{product.name}</h3></div><strong className={row.current <= 10 ? "low-number" : ""}>{row.current}</strong></div><div className="stock-bar"><span style={{ width: `${percent}%`, background: product.accent }} /></div><div className="stock-meta"><span>Started {row.initial}</span><span>Sold {Math.max(0, row.initial - row.current)}</span></div>{mode === "setup" ? <div className="opening-row"><input type="number" min="0" inputMode="numeric" value={amounts[product.id] || ""} onChange={(event) => setAmounts((value) => ({ ...value, [product.id]: event.target.value }))} placeholder={`Current: ${row.initial}`} aria-label={`Opening stock for ${product.name}`} /><button className="primary-button" onClick={() => void setOpening(product)}>Set opening stock</button></div> : <div className="adjust-row"><input type="number" min="1" inputMode="numeric" value={amounts[product.id] || ""} onChange={(event) => setAmounts((value) => ({ ...value, [product.id]: event.target.value }))} placeholder="Qty" aria-label={`Adjustment amount for ${product.name}`} /><button className="adjust-add" onClick={() => void adjust(product, 1, "restock")}><Plus size={15} /> Restock</button><button className="adjust-remove" onClick={() => void adjust(product, -1, "correction")}><Minus size={15} /> Remove</button></div>}</article>;
    })}</section>
    {rows.length === 0 && <section className="panel"><EmptyState icon={Check} title={filter === "all" ? "No tracked inventory" : "Nothing needs attention"} body={filter === "all" ? "Turn on stock tracking from Manage → Products." : "All tracked items are currently above this threshold."} /></section>}
    <section className="panel activity-panel"><div className="section-heading"><div><span className="eyebrow">Audit history</span><h2>Recent stock activity</h2></div></div>{state.adjustments.filter((item) => item.dayId === dayId).slice(0, 12).map((item) => { const product = state.products.find((candidate) => candidate.id === item.productId); return <div className="activity-row" key={item.id}><span className={item.delta > 0 ? "delta-positive" : "delta-negative"}>{item.delta > 0 ? "+" : ""}{item.delta}</span><div><strong>{product?.name || "Archived item"}</strong><small>{item.reason} · {formatTime(item.createdAt)}{item.stationId ? ` · ${item.stationId}` : ""}</small></div></div>; })}{!state.adjustments.length && <p className="soft-copy">Stock changes and sales will be recorded here.</p>}</section>
  </div>;
}

function AnalyticsView({ state, dayId }: { state: AppState; dayId: string }) {
  const orders = state.orders.filter((order) => order.dayId === dayId && order.status !== "void");
  const revenue = orders.reduce((sum, order) => sum + order.totalCents, 0);
  const units = orders.reduce((sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.quantity, 0), 0);
  const cash = orders.filter((order) => order.paymentMethod === "Cash").reduce((sum, order) => sum + order.totalCents, 0);
  const zelle = revenue - cash;
  const receivedZelle = orders.filter((order) => order.paymentMethod === "Zelle" && order.paymentStatus === "received").reduce((sum, order) => sum + order.totalCents, 0);
  const pendingZelle = zelle - receivedZelle;
  const itemTotals = new Map<string, number>();
  orders.forEach((order) => order.items.forEach((item) => itemTotals.set(item.name, (itemTotals.get(item.name) || 0) + item.quantity)));
  const topItems = [...itemTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxItem = Math.max(1, ...topItems.map((item) => item[1]));
  const stationTotals = state.stations.map((station) => ({ station, total: orders.filter((order) => order.stationId === station.id).reduce((sum, order) => sum + order.totalCents, 0) }));
  const maxStation = Math.max(1, ...stationTotals.map((item) => item.total));
  const zelleAngle = revenue ? Math.round((zelle / revenue) * 360) : 0;

  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">At a glance</span><h1>Analytics</h1><p>A visual read of today’s sales—without digging through tables.</p></div></div>
    <div className="metric-grid analytics-metrics"><article className="metric-card"><CircleDollarSign /><span>Net sales</span><strong>{formatMoney(revenue)}</strong><small>{orders.length} completed orders</small></article><article className="metric-card"><ShoppingBag /><span>Items sold</span><strong>{units}</strong><small>{orders.length ? (units / orders.length).toFixed(1) : "0"} per order</small></article><article className="metric-card"><BarChart3 /><span>Average order</span><strong>{formatMoney(orders.length ? Math.round(revenue / orders.length) : 0)}</strong><small>Across all registers</small></article><article className={`metric-card ${pendingZelle ? "warning" : ""}`}><Zap /><span>Zelle to review</span><strong>{formatMoney(pendingZelle)}</strong><small>{pendingZelle ? "Needs reconciliation" : "All clear"}</small></article></div>
    <div className="analytics-grid">
      <section className="panel chart-panel"><div className="section-heading"><div><span className="eyebrow">Product mix</span><h2>Best sellers</h2></div></div>{topItems.length ? <div className="bar-chart">{topItems.map(([name, quantity], index) => <div className="bar-row" key={name}><span className="bar-rank">{index + 1}</span><span className="bar-label">{name}</span><span className="bar-track"><span style={{ width: `${(quantity / maxItem) * 100}%` }} /></span><strong>{quantity}</strong></div>)}</div> : <EmptyState icon={BarChart3} title="No sales yet" body="Charts build automatically as orders come in." />}</section>
      <section className="panel payment-chart"><div className="section-heading"><div><span className="eyebrow">Payment mix</span><h2>Cash vs Zelle</h2></div></div><div className="donut-wrap"><div className="donut" style={{ background: `conic-gradient(#8d1937 0 ${360 - zelleAngle}deg, #f1a545 ${360 - zelleAngle}deg 360deg)` }}><span><strong>{orders.length}</strong><small>orders</small></span></div><div className="legend"><div><span className="legend-dot cash-dot" /><span>Cash</span><strong>{formatMoney(cash)}</strong></div><div><span className="legend-dot zelle-dot" /><span>Zelle</span><strong>{formatMoney(zelle)}</strong></div></div></div></section>
      <section className="panel station-chart"><div className="section-heading"><div><span className="eyebrow">Register view</span><h2>Sales by POS</h2></div></div><div className="station-bars">{stationTotals.map(({ station, total }) => <div key={station.id}><div><strong>{station.id}</strong><span>{station.name}</span><b>{formatMoney(total)}</b></div><span className="station-track"><span style={{ width: `${(total / maxStation) * 100}%` }} /></span></div>)}</div></section>
      <section className="panel closeout-card"><div><span className="eyebrow">Closeout snapshot</span><h2>Ready to reconcile</h2><p>Use these numbers with the cash box and Zelle Control at the end of the shift.</p></div><dl><div><dt>Cash expected</dt><dd>{formatMoney(cash)}</dd></div><div><dt>Zelle received</dt><dd>{formatMoney(receivedZelle)}</dd></div><div><dt>Zelle unresolved</dt><dd>{formatMoney(pendingZelle)}</dd></div><div><dt>Voided orders</dt><dd>{state.orders.filter((order) => order.dayId === dayId && order.status === "void").length}</dd></div></dl></section>
    </div>
  </div>;
}

function ZelleView({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const zelleOrders = state.orders.filter((order) => order.paymentMethod === "Zelle" && order.status !== "void");
  const pending = zelleOrders.filter((order) => order.paymentStatus !== "received");
  const activeAccounts = state.zelleAccounts.filter((account) => account.active).sort((a, b) => a.sortOrder - b.sortOrder);
  const currentAccount = activeAccounts.find((account) => account.id === state.zelleSettings.currentAccountId);
  const [feeEnabled, setFeeEnabled] = useState(state.zelleSettings.processingFeeEnabled);
  const [feeAmount, setFeeAmount] = useState((state.zelleSettings.processingFeeCents / 100).toFixed(2));
  const accountById = (id: string | null | undefined) => state.zelleAccounts.find((account) => account.id === id);
  const setStatus = async (order: Order, paymentStatus: PaymentStatus) => {
    try { await mutate({ type: "UPDATE_PAYMENT_STATUS", payload: { orderId: order.id, paymentStatus } }); notify(`Order #${order.orderNumber} marked ${PAYMENT_LABELS[paymentStatus].toLowerCase()}.`); }
    catch (caught) { notify(caught instanceof Error ? caught.message : "Unable to update payment.", "bad"); }
  };
  const switchAccount = async (account: ZelleAccount) => {
    try { await mutate({ type: "SWITCH_ZELLE_ACCOUNT", payload: { accountId: account.id } }); notify(`Zelle switched to ${account.code}.`); }
    catch (caught) { notify(caught instanceof Error ? caught.message : "Unable to switch account.", "bad"); }
  };
  const saveFee = async (event: FormEvent) => {
    event.preventDefault();
    const amountCents = Math.max(0, Math.min(2000, Math.round(Number(feeAmount || 0) * 100)));
    try { await mutate({ type: "SAVE_ZELLE_FEE", payload: { enabled: feeEnabled, amountCents } }); setFeeAmount((amountCents / 100).toFixed(2)); notify("Zelle processing fee saved."); }
    catch (caught) { notify(caught instanceof Error ? caught.message : "Unable to save the fee.", "bad"); }
  };
  const accountTotals = activeAccounts.map((account) => {
    const orders = zelleOrders.filter((order) => order.zelleAccountId === account.id);
    return { account, count: orders.length, total: orders.reduce((sum, order) => sum + order.totalCents, 0) };
  });

  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">Payment operations</span><h1>Zelle Control</h1><p>Choose the receiving account, control the fee, and reconcile incoming payments.</p></div></div>
    <section className="zelle-operations-grid">
      <article className="zelle-control-card panel current-account-card">
        <div className="section-heading"><div><span className="eyebrow">Receiving now</span><h2>Current account</h2></div><Zap size={20} /></div>
        <div className="current-account-display"><span>{currentAccount?.code || "—"}</span><div><strong>{currentAccount?.label || "No active account"}</strong><small>{currentAccount?.bank || "Choose an account below"}</small></div></div>
        <div className="account-switch-grid">{activeAccounts.map((account) => <button className={account.id === currentAccount?.id ? "active" : ""} disabled={account.id === currentAccount?.id} onClick={() => void switchAccount(account)} key={account.id}><strong>{account.code}</strong><span>{account.id === currentAccount?.id ? "Current" : "Switch"}</span></button>)}</div>
      </article>
      <form className="zelle-control-card panel fee-control-card" onSubmit={(event) => void saveFee(event)}>
        <div className="section-heading"><div><span className="eyebrow">Checkout rule</span><h2>Processing fee</h2></div><Switch checked={feeEnabled} label="Enable Zelle processing fee" onChange={setFeeEnabled} /></div>
        <p>When enabled, this amount is automatically added only to Zelle orders.</p>
        <label className={feeEnabled ? "" : "disabled"}><span>Fee amount</span><span className="money-field"><b>$</b><input aria-label="Zelle fee amount" type="number" min="0" max="20" step="0.01" disabled={!feeEnabled} value={feeAmount} onChange={(event) => setFeeAmount(event.target.value)} /></span></label>
        <button className="primary-button" type="submit">Save fee settings</button>
      </form>
      <article className="zelle-control-card panel switch-log-card">
        <div className="section-heading"><div><span className="eyebrow">Audit trail</span><h2>Account switch log</h2></div>{state.zelleSettings.switchLog.length > 0 && <button className="text-button danger" onClick={() => void mutate({ type: "CLEAR_ZELLE_SWITCH_LOG" })}>Clear</button>}</div>
        {state.zelleSettings.switchLog.length ? <div className="switch-log-list">{state.zelleSettings.switchLog.slice(0, 8).map((entry) => <div className="switch-log-row" key={entry.id}><span>{formatTime(entry.createdAt)}</span><strong>{accountById(entry.fromAccountId)?.code || "—"} <b>→</b> {accountById(entry.toAccountId)?.code || "—"}</strong></div>)}</div> : <p className="switch-log-empty">No account switches recorded yet.</p>}
      </article>
    </section>
    <div className="account-total-grid">{accountTotals.map(({ account, count, total }) => <article className={account.id === currentAccount?.id ? "active" : ""} key={account.id}><span>{account.code}</span><strong>{formatMoney(total)}</strong><small>{count} order{count === 1 ? "" : "s"}</small></article>)}</div>
    <div className="metric-grid zelle-metrics"><article className="metric-card warning"><Zap /><span>Awaiting review</span><strong>{pending.length}</strong><small>{formatMoney(pending.reduce((sum, order) => sum + order.totalCents, 0))}</small></article><article className="metric-card"><Check /><span>Confirmed</span><strong>{zelleOrders.filter((order) => order.paymentStatus === "received").length}</strong><small>{formatMoney(zelleOrders.filter((order) => order.paymentStatus === "received").reduce((sum, order) => sum + order.totalCents, 0))}</small></article><article className="metric-card"><Users /><span>Active accounts</span><strong>{activeAccounts.length}</strong><small>Managed in Manage → Zelle & QR</small></article></div>
    <section className="zelle-queue panel"><div className="section-heading"><div><span className="eyebrow">Newest first</span><h2>Payment queue</h2></div></div>{zelleOrders.length ? <div className="zelle-card-list">{zelleOrders.map((order) => {
      const account = accountById(order.zelleAccountId);
      return <article className="zelle-order-card" key={order.id}><div className="zelle-order-number"><span>ORDER</span><strong>#{order.orderNumber}</strong><small>{order.stationId} · {formatTime(order.createdAt)}</small></div><div className="zelle-order-detail"><strong>{formatMoney(order.totalCents)}</strong><span>{order.items.reduce((sum, item) => sum + item.quantity, 0)} items · {minutesSince(order.createdAt)} min ago</span><small>{account ? `Sent to ${account.code}` : "Account not recorded"}{order.zelleFeeCents ? ` · ${formatMoney(order.zelleFeeCents)} fee` : ""}</small></div><StatusPill status={order.paymentStatus} /><div className="zelle-actions"><button className="status-action received" onClick={() => void setStatus(order, "received")}><Check size={15} /> Received</button><button className="status-action review" onClick={() => void setStatus(order, "review")}><Search size={15} /> Review</button><button className="status-action missing" onClick={() => void setStatus(order, "missing")}><X size={15} /> Missing</button><button className="icon-button" title="Reset to waiting" onClick={() => void setStatus(order, "waiting")}><RefreshCw size={16} /></button></div></article>;
    })}</div> : <EmptyState icon={Zap} title="No Zelle orders yet" body="Zelle sales from enabled registers will appear here." />}</section>
  </div>;
}

function EventSettings({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const [draft, setDraft] = useState(state.event);
  const [newDay, setNewDay] = useState("");
  const save = async (event: FormEvent) => { event.preventDefault(); await mutate({ type: "SAVE_EVENT", payload: draft }); notify("Event and display branding saved."); };
  const saveDay = async (day: DayConfig) => { await mutate({ type: "UPSERT_DAY", payload: day }); notify(`${day.label} updated.`); };
  const addDay = async () => {
    const label = newDay.trim(); if (!label) return;
    const id = slugify(label).replaceAll("-", "_").toUpperCase();
    await mutate({ type: "UPSERT_DAY", payload: { id, label, shortLabel: label.slice(0, 3), active: true, sortOrder: state.days.length * 10 + 10 } });
    setNewDay(""); notify(`${label} added.`);
  };
  return <div className="settings-stack"><form className="settings-card panel" onSubmit={(event) => void save(event)}><div className="settings-card-heading"><div><span className="eyebrow">Annual setup</span><h2>Event & brand</h2><p>Update these details each year without touching the code.</p></div><button className="primary-button" type="submit">Save changes</button></div><div className="form-grid"><label><span>Event name</span><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label><label><span>Year</span><input type="number" value={draft.year} onChange={(event) => setDraft({ ...draft, year: Number(event.target.value) })} /></label><label><span>Display brand</span><input value={draft.brandName} onChange={(event) => setDraft({ ...draft, brandName: event.target.value })} /></label><label><span>Display tagline</span><input value={draft.tagline} onChange={(event) => setDraft({ ...draft, tagline: event.target.value })} /></label><label><span>Brand color</span><span className="color-field"><input type="color" value={draft.primaryColor} onChange={(event) => setDraft({ ...draft, primaryColor: event.target.value })} /><input value={draft.primaryColor} onChange={(event) => setDraft({ ...draft, primaryColor: event.target.value })} /></span></label><label className="wide"><span>AK Ghor logo URL</span><input value={draft.logoUrl} onChange={(event) => setDraft({ ...draft, logoUrl: event.target.value })} /></label><label className="wide"><span>Idle display video or image URL</span><input placeholder="/media/stall-loop.mp4 or https://…" value={draft.displayMediaUrl} onChange={(event) => setDraft({ ...draft, displayMediaUrl: event.target.value })} /><small>For best offline reliability, add media under public/media and use a /media/… path.</small></label></div></form><section className="settings-card panel"><div className="settings-card-heading"><div><span className="eyebrow">Schedule</span><h2>Selling days</h2><p>Friday is included, and you can add any future day here.</p></div></div><div className="day-settings">{state.days.map((day) => <div className="day-setting" key={day.id}><div className="day-icon">{day.shortLabel}</div><div><strong>{day.label}</strong><span>{day.id}</span></div><Switch checked={day.active} label={`${day.label} active`} onChange={(active) => void saveDay({ ...day, active })} /></div>)}<div className="add-inline"><input placeholder="Add another day" value={newDay} onChange={(event) => setNewDay(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addDay(); } }} /><button className="secondary-button" onClick={() => void addDay()}><Plus size={16} /> Add day</button></div></div></section></div>;
}

function TicketSettings({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const blank = () => ({ id: `ticket-${crypto.randomUUID()}`, name: "", color: "#6b7280", sortOrder: state.ticketTypes.length * 10 + 10 });
  const [selectedId, setSelectedId] = useState(state.ticketTypes[0]?.id || "");
  const selected = state.ticketTypes.find((ticket) => ticket.id === selectedId);
  const [draft, setDraft] = useState(selected || blank());
  const choose = (ticket: (typeof state.ticketTypes)[number]) => { setSelectedId(ticket.id); setDraft(ticket); };
  const add = () => { const next = blank(); setSelectedId(""); setDraft(next); };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim()) return notify("Enter a ticket name.", "bad");
    const id = selectedId || slugify(draft.name) || draft.id;
    await mutate({ type: "UPSERT_TICKET_TYPE", payload: { ...draft, id } });
    setSelectedId(id);
    notify(`${draft.name} ticket saved.`);
  };
  const remove = async () => {
    if (!selected || !window.confirm(`Permanently delete the ${selected.name} ticket type? Products using it will change to No ticket. Previous orders will be kept.`)) return;
    await mutate({ type: "DELETE_TICKET_TYPE", payload: { ticketTypeId: selected.id } });
    const remaining = state.ticketTypes.filter((ticket) => ticket.id !== selected.id);
    setSelectedId(remaining[0]?.id || "");
    setDraft(remaining[0] || blank());
    notify(`${selected.name} ticket deleted.`);
  };
  return <div className="manage-split ticket-manager"><section className="manage-list panel"><div className="settings-card-heading"><div><span className="eyebrow">Cashier handoff</span><h2>Ticket types</h2></div><button className="primary-button small" onClick={add}><Plus size={16} /> New</button></div><div className="ticket-type-list">{[...state.ticketTypes].sort((a, b) => a.sortOrder - b.sortOrder).map((ticket) => <button className={selectedId === ticket.id ? "selected" : ""} key={ticket.id} onClick={() => choose(ticket)}><i style={{ background: ticket.color }} /><span><strong>{ticket.name}</strong><small>{state.products.filter((product) => product.ticketColor === ticket.id).length} assigned products</small></span></button>)}</div></section><form className="settings-card panel ticket-editor" onSubmit={(event) => void save(event)}><div className="settings-card-heading"><div><span className="eyebrow">{selected ? "Edit ticket" : "New ticket"}</span><h2>{draft.name || "Untitled ticket"}</h2><p>Ticket changes immediately update the cashier handoff panel and product choices.</p></div><div className="button-row">{selected && <button type="button" className="danger-button" onClick={() => void remove()}><Trash2 size={15} /> Delete ticket</button>}<button className="primary-button" type="submit">Save ticket</button></div></div><div className="ticket-preview" style={{ background: draft.color }}><Ticket size={27} /><strong>{draft.name || "Ticket preview"}</strong></div><div className="form-grid"><label><span>Ticket name</span><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Example: Orange" /></label><label><span>Ticket color</span><span className="color-field"><input type="color" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} /><input value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} /></span></label></div><div className="ticket-manager-note"><strong>No ticket</strong><span>Products that do not need a physical ticket can always use the built-in “No ticket” choice.</span></div></form></div>;
}

function ProductsSettings({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const blank = (): Product => ({ id: `product-${crypto.randomUUID()}`, code: "", name: "", category: "Menu", priceCents: 0, ticketColor: "none", active: true, trackInventory: true, dayIds: state.days.filter((day) => day.active).map((day) => day.id), sortOrder: state.products.length * 10 + 10, imageUrl: "", accent: state.event.primaryColor });
  const [selectedId, setSelectedId] = useState(state.products[0]?.id || "");
  const selected = state.products.find((product) => product.id === selectedId);
  const [draft, setDraft] = useState<Product>(selected || blank());
  const chooseProduct = (product: Product) => { setSelectedId(product.id); setDraft(product); };
  const save = async (event: FormEvent) => { event.preventDefault(); if (!draft.name.trim() || !draft.code.trim()) return notify("Item name and code are required.", "bad"); await mutate({ type: "UPSERT_PRODUCT", payload: { ...draft, code: draft.code.trim().toUpperCase(), name: draft.name.trim() } }); setSelectedId(draft.id); notify(`${draft.name} saved.`); };
  const newProduct = () => { const next = blank(); setSelectedId(""); setDraft(next); };
  const archive = async () => { if (!draft.id || !window.confirm(`Remove ${draft.name} from the active menu? Previous orders will be kept.`)) return; await mutate({ type: "ARCHIVE_PRODUCT", payload: { productId: draft.id } }); notify(`${draft.name} removed from the active menu.`); };
  const deleteProduct = async () => { if (!selected || !window.confirm(`Permanently delete ${selected.name}? Inventory setup will also be removed. Previous completed orders will still be kept. This cannot be undone.`)) return; await mutate({ type: "DELETE_PRODUCT", payload: { productId: selected.id } }); const remaining = state.products.filter((product) => product.id !== selected.id); setSelectedId(remaining[0]?.id || ""); setDraft(remaining[0] || blank()); notify(`${selected.name} permanently deleted.`); };
  const ticket = state.ticketTypes.find((item) => item.id === draft.ticketColor);
  return <div className="manage-split">
    <section className="manage-list panel">
      <div className="settings-card-heading"><div><span className="eyebrow">Menu</span><h2>Products</h2></div><button className="primary-button small" onClick={newProduct}><Plus size={16} /> New</button></div>
      <div className="product-manage-list">{[...state.products].sort((a, b) => a.sortOrder - b.sortOrder).map((product) => <button className={selectedId === product.id ? "selected" : ""} key={product.id} onClick={() => chooseProduct(product)}><span className="manage-swatch" style={{ background: product.accent }} /><span><strong>{product.name}</strong><small>{product.code} · {formatMoney(product.priceCents)}</small></span>{!product.active && <Archive size={15} />}</button>)}</div>
    </section>
    <form className="settings-card panel product-editor" onSubmit={(event) => void save(event)}>
      <div className="settings-card-heading"><div><span className="eyebrow">{selected ? "Edit item" : "New item"}</span><h2>{draft.name || "Untitled item"}</h2></div><div className="button-row product-actions">{selected && <button type="button" className="secondary-button" onClick={() => void archive()}><Archive size={15} /> Archive</button>}{selected && <button type="button" className="danger-button" onClick={() => void deleteProduct()}><Trash2 size={15} /> Delete permanently</button>}<button className="primary-button" type="submit">Save item</button></div></div>
      <div className="form-grid">
        <label><span>Item name</span><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label><span>Short code</span><input maxLength={6} value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} /></label>
        <label><span>Price</span><span className="money-field"><b>$</b><input type="number" min="0" step="0.01" value={(draft.priceCents / 100).toString()} onChange={(event) => setDraft({ ...draft, priceCents: Math.round(Number(event.target.value) * 100) })} /></span></label>
        <label><span>Category</span><input value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></label>
        <label className="ticket-setting-field"><span>Ticket type</span><span className="ticket-select-row"><i className="ticket-dot" style={{ background: draft.ticketColor === "none" ? "#ded8d4" : ticket?.color || "#6b7280" }} /><select value={draft.ticketColor} onChange={(event) => setDraft({ ...draft, ticketColor: event.target.value })}><option value="none">No ticket</option>{[...state.ticketTypes].sort((a, b) => a.sortOrder - b.sortOrder).map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></span><small>Add or recolor choices in Manage → Ticket Types.</small></label>
        <label><span>Card color</span><span className="color-field"><input type="color" value={draft.accent} onChange={(event) => setDraft({ ...draft, accent: event.target.value })} /><input value={draft.accent} onChange={(event) => setDraft({ ...draft, accent: event.target.value })} /></span></label>
        <label className="wide"><span>Item image URL (optional)</span><input value={draft.imageUrl} onChange={(event) => setDraft({ ...draft, imageUrl: event.target.value })} /></label>
      </div>
      <fieldset className="check-fieldset"><legend>Available days</legend>{state.days.map((day) => <label key={day.id}><input type="checkbox" checked={draft.dayIds.includes(day.id)} onChange={() => setDraft({ ...draft, dayIds: draft.dayIds.includes(day.id) ? draft.dayIds.filter((id) => id !== day.id) : [...draft.dayIds, day.id] })} /><span>{day.label}</span></label>)}</fieldset>
      <div className="toggle-grid"><div className="toggle-card"><span><strong>Active on menu</strong><small>Turn off without losing history</small></span><Switch checked={draft.active} label="Active on menu" onChange={(active) => setDraft({ ...draft, active })} /></div><div className="toggle-card"><span><strong>Track inventory</strong><small>Warn and block when sold out</small></span><Switch checked={draft.trackInventory} label="Track inventory" onChange={(trackInventory) => setDraft({ ...draft, trackInventory })} /></div></div>
    </form>
  </div>;
}

function StationEditor({ station, mutate, notify }: { station: Station; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const [draft, setDraft] = useState(station);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft.acceptsCash && !draft.acceptsZelle) return notify("Enable at least one payment method.", "bad");
    await mutate({ type: "UPSERT_STATION", payload: draft });
    notify(`${draft.id} settings saved.`);
  };
  return <form className="station-setting" onSubmit={(event) => void save(event)}>
    <div className="station-badge">{draft.id.replace("POS", "")}</div>
    <div className="station-setting-main">
      <label><span>Register name</span><input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
      <div className="station-toggles"><label><input type="checkbox" checked={draft.acceptsCash} onChange={(event) => setDraft({ ...draft, acceptsCash: event.target.checked })} /> Cash</label><label><input type="checkbox" checked={draft.acceptsZelle} onChange={(event) => setDraft({ ...draft, acceptsZelle: event.target.checked })} /> Zelle</label><label><input type="checkbox" checked={draft.displayEnabled} onChange={(event) => setDraft({ ...draft, displayEnabled: event.target.checked })} /> Customer display</label><label><input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} /> Active</label></div>
      <div className="station-scale-controls">
        <label><span>Cashier interface size</span><select value={draft.registerScale} onChange={(event) => setDraft({ ...draft, registerScale: Number(event.target.value) })}><option value="85">Compact · 85%</option><option value="100">Standard · 100%</option><option value="115">Large · 115%</option><option value="125">Extra large · 125%</option></select></label>
        <label><span>Customer display size</span><select value={draft.displayScale} onChange={(event) => setDraft({ ...draft, displayScale: Number(event.target.value) })}><option value="85">Compact · 85%</option><option value="100">Standard · 100%</option><option value="115">Large · 115%</option><option value="125">Extra large · 125%</option></select></label>
      </div>
    </div>
    <div className="station-actions"><button className="primary-button small" type="submit">Save settings</button><a className="secondary-button" href={`/display?station=${draft.id}`} target="_blank" rel="noreferrer"><MonitorUp size={16} /> Preview display <ExternalLink size={13} /></a></div>
  </form>;
}

function StationsSettings({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  return <div className="settings-stack"><section className="settings-card panel"><div className="settings-card-heading"><div><span className="eyebrow">Registers</span><h2>POS stations & screen sizing</h2><p>Configure payments and independently size each cashier and customer screen.</p></div></div><div className="station-settings">{state.stations.map((station) => <StationEditor station={station} mutate={mutate} notify={notify} key={station.id} />)}</div></section></div>;
}

function ZelleSettings({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const [drafts, setDrafts] = useState(state.zelleAccounts);
  const updateDraft = (id: string, values: Partial<ZelleAccount>) => setDrafts((items) => items.map((item) => item.id === id ? { ...item, ...values } : item));
  const save = async (account: ZelleAccount) => { await mutate({ type: "UPSERT_ZELLE_ACCOUNT", payload: account }); notify(`${account.code || "Zelle account"} saved.`); };
  const add = () => setDrafts((items) => [...items, { id: `zelle-${crypto.randomUUID()}`, code: "", label: "New account", bank: "", qrUrl: "", active: true, sortOrder: items.length * 10 + 10 }]);
  const upload = (account: ZelleAccount, file?: File) => {
    if (!file) return;
    if (file.size > 750_000) return notify("Please use a QR image smaller than 750 KB.", "bad");
    const reader = new FileReader();
    reader.onload = () => updateDraft(account.id, { qrUrl: String(reader.result || "") });
    reader.readAsDataURL(file);
  };
  return <div className="settings-stack"><section className="settings-card panel"><div className="settings-card-heading"><div><span className="eyebrow">Payment destinations</span><h2>Zelle accounts & QR codes</h2><p>Add, update, or deactivate accounts without editing the app.</p></div><button className="primary-button small" onClick={add}><Plus size={16} /> Add account</button></div><div className="account-grid">{drafts.map((account) => <article className="account-editor" key={account.id}><div className="qr-preview">{account.qrUrl ? <img src={account.qrUrl} alt={`${account.code} Zelle QR code`} /> : <Zap size={28} />}<label className="upload-button"><Upload size={15} /> Upload QR<input type="file" accept="image/*" onChange={(event) => upload(account, event.target.files?.[0])} /></label></div><div className="account-fields"><label><span>Code</span><input value={account.code} onChange={(event) => updateDraft(account.id, { code: event.target.value.toUpperCase() })} /></label><label><span>Label</span><input value={account.label} onChange={(event) => updateDraft(account.id, { label: event.target.value })} /></label><label><span>Bank</span><input value={account.bank} onChange={(event) => updateDraft(account.id, { bank: event.target.value })} /></label><label className="wide"><span>QR image URL (optional)</span><input value={account.qrUrl.startsWith("data:") ? "Uploaded image" : account.qrUrl} disabled={account.qrUrl.startsWith("data:")} onChange={(event) => updateDraft(account.id, { qrUrl: event.target.value })} /></label><label className="inline-toggle"><input type="checkbox" checked={account.active} onChange={(event) => updateDraft(account.id, { active: event.target.checked })} /> Active</label><button className="secondary-button" onClick={() => void save(account)}>Save account</button></div></article>)}</div></section></div>;
}

function ManageView({ state, mutate, notify }: { state: AppState; mutate: Mutate; notify: (message: string, kind?: "good" | "bad") => void }) {
  const [section, setSection] = useState<"event" | "tickets" | "products" | "stations" | "zelle">("event");
  return <div className="page-stack"><div className="page-title-row"><div><span className="eyebrow">No code required</span><h1>Manage SMPOS</h1><p>Set up next year’s menu, tickets, schedule, registers, displays, and payment accounts.</p></div></div><div className="manage-tabs"><button className={section === "event" ? "active" : ""} onClick={() => setSection("event")}><LayoutDashboard size={17} /> Event & days</button><button className={section === "tickets" ? "active" : ""} onClick={() => setSection("tickets")}><Ticket size={17} /> Ticket Types</button><button className={section === "products" ? "active" : ""} onClick={() => setSection("products")}><ShoppingBag size={17} /> Products</button><button className={section === "stations" ? "active" : ""} onClick={() => setSection("stations")}><SlidersHorizontal size={17} /> Registers & Displays</button><button className={section === "zelle" ? "active" : ""} onClick={() => setSection("zelle")}><Zap size={17} /> Zelle & QR</button></div>{section === "event" && <EventSettings state={state} mutate={mutate} notify={notify} />}{section === "tickets" && <TicketSettings state={state} mutate={mutate} notify={notify} />}{section === "products" && <ProductsSettings state={state} mutate={mutate} notify={notify} />}{section === "stations" && <StationsSettings state={state} mutate={mutate} notify={notify} />}{section === "zelle" && <ZelleSettings state={state} mutate={mutate} notify={notify} />}</div>;
}

export default function LlposApp() {
  const { state, loading, error, online, outboxCount, mutate, queueOrder, refresh } = useLlposState();
  const [view, setView] = useState<View>("sell");
  const [stationId, setStationId] = useState(() => typeof window === "undefined" ? "POS1" : new URLSearchParams(window.location.search).get("station") || localStorage.getItem("llpos-station") || "POS1");
  const [dayId, setDayId] = useState(() => typeof window === "undefined" ? "FRI" : localStorage.getItem("llpos-day") || "FRI");
  const [toast, setToast] = useState<{ message: string; kind: "good" | "bad" } | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => typeof window !== "undefined" && localStorage.getItem("llpos-sidebar-collapsed") === "true");

  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  useEffect(() => { localStorage.setItem("llpos-station", stationId); }, [stationId]);
  useEffect(() => { localStorage.setItem("llpos-day", dayId); }, [dayId]);
  useEffect(() => { localStorage.setItem("llpos-sidebar-collapsed", String(sidebarCollapsed)); }, [sidebarCollapsed]);

  const notify = (message: string, kind: "good" | "bad" = "good") => setToast({ message, kind });
  if (loading && !state) return <SkeletonApp />;
  if (!state) return <main className="fatal-state"><TriangleAlert /><h1>SMPOS could not open</h1><p>{error}</p><button className="primary-button" onClick={() => void refresh()}>Try again</button></main>;
  const station = state.stations.find((item) => item.id === stationId) || state.stations[0];
  const activeDays = state.days.filter((day) => day.active).sort((a, b) => a.sortOrder - b.sortOrder);
  if (!activeDays.some((day) => day.id === dayId) && activeDays[0]) setTimeout(() => setDayId(activeDays[0].id), 0);

  const selectView = (next: View) => { setView(next); setNavOpen(false); window.scrollTo({ top: 0, behavior: "smooth" }); };
  return <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`} style={{ "--brand": state.event.primaryColor } as CSSProperties}>
    <aside className={`app-sidebar ${navOpen ? "open" : ""}`}>
      <div className="brand-lockup"><img className="brand-logo sidebar-white-logo" src={state.event.sidebarLogoUrl} alt="AK Ghor" /><div className="brand-copy"><strong>SMPOS</strong><span>{state.event.year} Edition</span></div><button className="sidebar-collapse" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}>{sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button><button className="mobile-close" onClick={() => setNavOpen(false)} aria-label="Close navigation"><X /></button></div>
      <nav>{NAV.map(({ id, label, icon: Icon }) => <button key={id} className={view === id ? "active" : ""} onClick={() => selectView(id)}><Icon size={19} /><span>{label}</span>{id === "zelle" && state.orders.some((order) => order.paymentMethod === "Zelle" && order.status !== "void" && order.paymentStatus !== "received") && <b className="nav-alert" />}</button>)}</nav>
      <div className="sidebar-footer"><div className={`connection-card ${online ? "online" : "offline"}`}>{online ? <Wifi size={17} /> : <WifiOff size={17} />}<div><strong>{online ? "Live & synced" : "Working offline"}</strong><span>{outboxCount ? `${outboxCount} order${outboxCount === 1 ? "" : "s"} queued` : "Cloud backup active"}</span></div></div><span className="version-label">SMPOS · Festival edition</span></div>
    </aside>
    {navOpen && <button className="nav-scrim" onClick={() => setNavOpen(false)} aria-label="Close navigation" />}
    <div className="app-main">
      <header className="topbar"><button className="mobile-menu" aria-label="Open navigation" onClick={() => setNavOpen(true)}><span /><span /><span /></button><img className="mobile-brand-logo" src={state.event.logoUrl} alt="AK Ghor" /><div className="topbar-title"><span>{state.event.name}</span><strong>{NAV.find((item) => item.id === view)?.label}</strong></div><div className="topbar-controls"><label className="top-select"><span>Day</span><select value={dayId} onChange={(event) => setDayId(event.target.value)}>{activeDays.map((day) => <option value={day.id} key={day.id}>{day.label}</option>)}</select><ChevronDown size={14} /></label><label className="top-select station-select"><span>Register</span><select value={station.id} onChange={(event) => setStationId(event.target.value)}>{state.stations.filter((item) => item.active).map((item) => <option value={item.id} key={item.id}>{item.id} · {item.name}</option>)}</select><ChevronDown size={14} /></label><a className="display-button" href={`/display?station=${station.id}`} target="_blank" rel="noreferrer"><MonitorUp size={17} /><span>Customer display</span></a><button className="fullscreen-button" aria-label="Enter full screen" onClick={() => void document.documentElement.requestFullscreen?.()}><Fullscreen size={18} /></button></div></header>
      {!online && <div className="offline-banner"><WifiOff size={15} /><span>Connection lost. New orders can be saved to this device and will sync automatically.</span>{outboxCount > 0 && <strong>{outboxCount} queued</strong>}</div>}
      <main className="content-area" style={{ "--register-zoom": String((station.registerScale || 100) / 100), "--register-width": `${10000 / (station.registerScale || 100)}%` } as CSSProperties}>
        {view === "sell" && <SellView key={`${station.id}-${dayId}`} state={state} station={station} dayId={dayId} mutate={mutate} queueOrder={queueOrder} notify={notify} />}
        {view === "orders" && <OrdersView state={state} mutate={mutate} notify={notify} />}
        {view === "inventory" && <InventoryView state={state} dayId={dayId} mutate={mutate} notify={notify} />}
        {view === "analytics" && <AnalyticsView state={state} dayId={dayId} />}
        {view === "zelle" && <ZelleView state={state} mutate={mutate} notify={notify} />}
        {view === "manage" && <ManageView state={state} mutate={mutate} notify={notify} />}
      </main>
    </div>
    <nav className="bottom-nav">{NAV.slice(0, 5).map(({ id, label, icon: Icon }) => <button key={id} className={view === id ? "active" : ""} onClick={() => selectView(id)}><Icon size={19} /><span>{label === "Zelle Control" ? "Zelle" : label}</span></button>)}<button className={view === "manage" ? "active" : ""} onClick={() => selectView("manage")}><Settings2 size={19} /><span>Manage</span></button></nav>
    {toast && <Toast message={toast.message} kind={toast.kind} onClose={() => setToast(null)} />}
  </div>;
}
