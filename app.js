const $ = (selector) => document.querySelector(selector);
const api = async (path, options = {}) => {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
};
let currentUser = null;
let authMode = "login";

function showMessage(selector, message, isError = false) {
  const el = $(selector);
  el.textContent = message;
  el.style.color = isError ? "#b42318" : "#1769c2";
}
function openModal(id) { $(id).hidden = false; document.body.style.overflow = "hidden"; }
function closeModal(backdrop) { backdrop.hidden = true; document.body.style.overflow = ""; }
function setAuthMode(mode) {
  authMode = mode;
  $("#name-field").hidden = mode !== "register";
  $("#auth-name").required = mode === "register";
  $("#auth-password").autocomplete = mode === "register" ? "new-password" : "current-password";
  $("#auth-title").textContent = mode === "register" ? "Create your account." : "Welcome back.";
  $("#auth-submit").textContent = mode === "register" ? "Create account ↗" : "Log in ↗";
  document.querySelectorAll("[data-auth-tab]").forEach(btn => btn.classList.toggle("active", btn.dataset.authTab === mode));
  showMessage("#auth-message", "");
}
function openAuth(mode = "login") { setAuthMode(mode); openModal("#auth-modal"); }
async function refreshUser() {
  try { const data = await api("/api/auth/me"); currentUser = data.user; }
  catch { currentUser = null; }
  $("#open-auth").textContent = currentUser ? "My account" : "Log in";
}
async function openDashboard() {
  if (!currentUser) return openAuth("login");
  $("#dashboard-greeting").textContent = `Hello, ${currentUser.name.split(" ")[0]}.`;
  $("#dashboard").hidden = false;
  document.body.style.overflow = "hidden";
  await loadShipments();
}
async function loadShipments() {
  const list = $("#dashboard-list");
  list.textContent = "Loading your deliveries…";
  try {
    const data = await api("/api/shipments");
    list.innerHTML = "";
    if (!data.shipments.length) { list.textContent = "No shipments yet. Create your first delivery to get started."; return; }
    for (const item of data.shipments) {
      const row = document.createElement("div");
      row.className = "shipment-row";
      const left = document.createElement("div");
      const code = document.createElement("strong");
      code.textContent = item.tracking_code;
      const details = document.createElement("small");
      details.textContent = `${item.pickup_address} → ${item.delivery_address}`;
      left.append(code, details);
      const right = document.createElement("div");
      right.className = "shipment-row-actions";
      const status = document.createElement("strong");
      status.textContent = item.status;
      const date = document.createElement("small");
      date.textContent = item.estimated_delivery ? `Est. ${item.estimated_delivery}` : "";
      right.append(status, date);
      if (currentUser && currentUser.role === "admin") {
        const editor = document.createElement("div");
        editor.className = "admin-status-editor";
        const select = document.createElement("select");
        select.setAttribute("aria-label", `Update status for ${item.tracking_code}`);
        ["Pending","Confirmed","Picked up","In transit","Out for delivery","Delivered","Cancelled"].forEach(value => {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = value;
          option.selected = value === item.status;
          select.append(option);
        });
        const note = document.createElement("input");
        note.placeholder = "Optional admin note";
        note.maxLength = 500;
        note.setAttribute("aria-label", `Admin note for ${item.tracking_code}`);
        const save = document.createElement("button");
        save.type = "button";
        save.className = "btn btn-small";
        save.textContent = "Save status";
        save.addEventListener("click", async () => {
          save.disabled = true;
          try {
            await api(`/api/admin/shipments/${encodeURIComponent(item.tracking_code)}`, {
              method: "PATCH",
              body: JSON.stringify({ status: select.value, admin_note: note.value })
            });
            await loadShipments();
          } catch (error) {
            save.disabled = false;
            alert(error.message);
          }
        });
        editor.append(select, note, save);
        right.append(editor);
      }
      row.append(left, right);
      list.append(row);
    }
  } catch (error) { list.textContent = error.message; }
}
function openOrder() {
  if (!currentUser) { openAuth("login"); showMessage("#auth-message", "Log in or create an account before booking a delivery."); return; }
  openModal("#order-modal");
}
function statusResult(shipment) {
  const box = $("#tracking-result");
  box.hidden = false;
  box.replaceChildren();
  const title = document.createElement("strong");
  title.textContent = shipment.tracking_code;
  const status = document.createElement("p");
  status.innerHTML = `<span class="result-status"></span>`;
  status.querySelector("span").textContent = shipment.status;
  const route = document.createElement("p");
  route.textContent = `${shipment.pickup_address} → ${shipment.delivery_address}`;
  const eta = document.createElement("p");
  eta.textContent = shipment.estimated_delivery ? `Estimated delivery: ${shipment.estimated_delivery}` : "Delivery estimate pending.";
  const updated = document.createElement("small");
  updated.textContent = `Last updated: ${shipment.updated_at}`;
  box.append(title, status, route, eta, updated);
}
document.addEventListener("DOMContentLoaded", async () => {
  $("#year").textContent = new Date().getFullYear();
  $("#menu-toggle").addEventListener("click", () => {
    const nav = $("#main-nav");
    nav.classList.toggle("open");
    $("#menu-toggle").setAttribute("aria-expanded", nav.classList.contains("open"));
  });
  $("#main-nav").querySelectorAll("a").forEach(a => a.addEventListener("click", () => $("#main-nav").classList.remove("open")));
  $("#open-auth").addEventListener("click", () => currentUser ? openDashboard() : openAuth());
  $("#nav-order").addEventListener("click", openOrder);
  ["#hero-order", "#photo-order", "#cta-order", "#dashboard-order"].forEach(id => $(id).addEventListener("click", openOrder));
  document.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", () => closeModal(btn.closest(".modal-backdrop"))));
  document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.addEventListener("click", e => { if (e.target === backdrop) closeModal(backdrop); }));
  document.querySelectorAll("[data-auth-tab]").forEach(btn => btn.addEventListener("click", () => setAuthMode(btn.dataset.authTab)));
  $("#auth-form").addEventListener("submit", async e => {
    e.preventDefault();
    const button = $("#auth-submit"); button.disabled = true; showMessage("#auth-message", "Please wait…");
    try {
      const payload = { email: $("#auth-email").value.trim(), password: $("#auth-password").value };
      if (authMode === "register") payload.name = $("#auth-name").value.trim();
      const data = await api(`/api/auth/${authMode === "register" ? "register" : "login"}`, { method: "POST", body: JSON.stringify(payload) });
      currentUser = data.user; closeModal($("#auth-modal")); $("#auth-form").reset(); await openDashboard();
    } catch (error) { showMessage("#auth-message", error.message, true); }
    finally { button.disabled = false; }
  });
  $("#order-form").addEventListener("submit", async e => {
    e.preventDefault();
    const button = e.submitter; button.disabled = true; showMessage("#order-message", "Creating your shipment request…");
    const payload = {
      sender_name: $("#sender-name").value, sender_phone: $("#sender-phone").value,
      receiver_name: $("#receiver-name").value, receiver_phone: $("#receiver-phone").value,
      pickup_address: $("#pickup-address").value, delivery_address: $("#delivery-address").value,
      package_type: $("#package-type").value, package_description: $("#package-description").value,
      delivery_speed: $("#delivery-speed").value
    };
    try {
      const data = await api("/api/shipments", { method: "POST", body: JSON.stringify(payload) });
      showMessage("#order-message", `Request created. Your tracking number is ${data.tracking_code}. Save it to track your package.`);
      $("#order-form").reset();
      await refreshUser();
    } catch (error) { showMessage("#order-message", error.message, true); }
    finally { button.disabled = false; }
  });
  $("#track-form").addEventListener("submit", async e => {
    e.preventDefault(); showMessage("#track-message", "Searching for your shipment…"); $("#tracking-result").hidden = true;
    try {
      const code = $("#tracking-code").value.trim();
      const data = await api(`/api/track?code=${encodeURIComponent(code)}`);
      showMessage("#track-message", "Shipment found.");
      statusResult(data.shipment);
    } catch (error) { showMessage("#track-message", error.message, true); }
  });
  $("#logout-btn").addEventListener("click", async () => {
    try { await api("/api/auth/logout", { method: "POST", body: "{}" }); } finally {
      currentUser = null; $("#dashboard").hidden = true; document.body.style.overflow = ""; await refreshUser();
    }
  });
  $("#close-dashboard").addEventListener("click", () => { $("#dashboard").hidden = true; document.body.style.overflow = ""; });
  await refreshUser();
});
