let token = sessionStorage.getItem("t"), db, tab = "orders";
const API_BASE_URL = "https://gift.stride-events.net";
const apiUrl = (path) => new URL(path, API_BASE_URL).href;
const $ = (s) => document.querySelector(s);
// Elements are built with textContent, so customer text can never run as code.
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter((k) => k != null));
  return n;
}
const say = (t) => { $("#msg").textContent = t; setTimeout(() => ($("#msg").textContent = ""), 4000); };
async function api(path, method = "GET", data) {
  const r = await fetch(apiUrl(path), { method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: data && JSON.stringify(data) });
  if (r.status === 401 && path !== "/api/login") { sessionStorage.clear(); location.reload(); }
  if (!r.ok) throw new Error((await r.json()).error);
  return r;
}
const dataUrl = (file) => new Promise((ok) => { if (!file) return ok(null); const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); });
const run = (fn) => async (e) => { e?.preventDefault(); try { await fn(e); } catch (x) { say(x.message); } };

$("#login").onsubmit = run(async () => {
  token = (await (await api("/api/login", "POST", { password: $("#pw").value })).json()).token;
  sessionStorage.setItem("t", token); await load();
});

async function load() {
  db = await (await api("/api/admin/data")).json();
  $("#login").hidden = true; $("#app").hidden = false;
  $("nav").replaceChildren(...["orders", "products", "designs", "fonts"].map((t) => el("button", { textContent: `${t} (${db[t].length})`, onclick: () => { tab = t; load(); } })));
  const cards = { orders: db.orders.map(order), products: [null, ...db.products].map(product), designs: [null, ...db.designs].map(design), fonts: [null, ...db.fonts].map(font) }[tab];
  $("main").replaceChildren(...cards);
  if (!cards.length) $("main").append(el("p", { textContent: "Nothing here yet." }));
}

function fileButton(label, name) {
  return el("button", { textContent: label, onclick: run(async () => {
    const blob = await (await api("/api/admin/file/" + name)).blob();
    el("a", { href: URL.createObjectURL(blob), download: name }).click();
  }) });
}
function order(o) {
  const img = el("img", { alt: "Order preview" });
  api("/api/admin/file/" + o.files.preview).then((r) => r.blob()).then((b) => (img.src = URL.createObjectURL(b)));
  const status = el("select", { onchange: run(async () => { await api("/api/admin/orders/" + o.id, "PUT", { status: status.value }); say("Saved"); }) },
    ...["new", "confirmed", "printing", "delivered", "cancelled"].map((s) => el("option", { textContent: s, selected: s === o.status })));
  const line = (k, v) => el("div", { textContent: `${k}: ${v || "-"}` });
  return el("div", { className: "card" }, el("b", { textContent: `#${o.id} · ${new Date(o.createdAt).toLocaleString()}` }), img,
    line("Product", `${o.productName} × ${o.qty}, size ${o.size}`), line("Colour", o.color), line("Text", o.text), line("Font", o.font),
    line("Customer note", o.note), line("Customer", o.customer.name), line("Phone", o.customer.phone), line("Address", o.customer.address),
    line("Total", o.price ? "AED " + o.price : "to be quoted"), status,
    el("div", { className: "row" }, fileButton("Print file", o.files.print), o.files.upload ? fileButton("Customer's upload", o.files.upload) : null));
}

// A generic edit card: fields are [key, label, type, value]
function editor(kind, item, title, fields, extra) {
  const inputs = {};
  const rows = fields.map(([key, label, type, value]) => {
    const i = el("input", { type });
    if (type === "checkbox") i.checked = value; else if (type !== "file") i.value = value;
    inputs[key] = i; return el("label", { textContent: label }, i);
  });
  const save = run(async () => {
    const data = {};
    for (const [key, , type] of fields) data[key] = type === "checkbox" ? inputs[key].checked : type === "file" ? await dataUrl(inputs[key].files[0]) : inputs[key].value;
    if (kind === "products") data.area = { x: data.x, y: data.y, w: data.w, h: data.h };
    await api(`/api/admin/${kind}/${item?.id ?? ""}`, item ? "PUT" : "POST", data); say("Saved"); await load();
  });
  const remove = item && el("button", { type: "button", textContent: "Delete", onclick: run(async () => {
    if (!confirm("Delete this? This cannot be undone.")) return;
    await api(`/api/admin/${kind}/${item.id}`, "DELETE"); await load();
  }) });
  return el("form", { className: "card", onsubmit: save }, el("b", { textContent: title }), extra, ...rows, el("div", { className: "row" }, el("button", { textContent: item ? "Save" : "Add" }), remove));
}
const product = (p) => editor("products", p, p ? p.name : "Add a product", [
  ["name", "Name", "text", p?.name ?? ""], ["price", "Price (AED)", "number", p?.price ?? 0],
  ["sizes", "Sizes, comma separated", "text", p?.sizes.join(",") ?? "Standard"],
  ["colors", "Colours, comma separated", "text", p?.colors.join(",") ?? "#ffffff,#1f1f1f,#c8102e"],
  ["x", "Print area left (0-1000)", "number", p?.area.x ?? 300], ["y", "Print area top", "number", p?.area.y ?? 300],
  ["w", "Print area width", "number", p?.area.w ?? 400], ["h", "Print area height", "number", p?.area.h ?? 400],
  ["photo", "Blank white product photo (transparent PNG)", "file"], ["active", "Show on website", "checkbox", p?.active ?? true],
]);
const design = (d) => editor("designs", d, d ? `${d.theme}: ${d.text}` : "Add a design", [
  ["theme", "Theme", "text", d?.theme ?? "christmas"], ["text", "Default text", "text", d?.text ?? ""],
  ["color", "Text colour", "color", d?.color ?? "#c8102e"], ["image", "Artwork (transparent PNG)", "file"], ["active", "Show on website", "checkbox", d?.active ?? true],
], d && el("img", { alt: "", style: "height:110px;width:110px;object-fit:contain", src: d.image ? apiUrl("/files/" + d.image) : "data:image/svg+xml;charset=utf-8," + encodeURIComponent(db.motifs[d.motif]) }));
const font = (f) => editor("fonts", f, f ? f.family : "Add a font", [
  ["family", "Font name (a Google Font name, or your own)", "text", f?.family ?? ""], ["fontFile", "Font file (only if not on Google Fonts)", "file"], ["active", "Show on website", "checkbox", f?.active ?? true],
]);

if (token) load().catch(() => {});
