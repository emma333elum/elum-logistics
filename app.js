import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";

const $ = (selector) => document.querySelector(selector);
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
let currentUser = null;
let authMode = "login";
const statuses = ["Pending", "Confirmed", "Picked up", "In transit", "Out for delivery", "Delivered", "Cancelled"];
function showMessage(selector, message, isError = false) {
  const el = $(selector); if (!el) return;
  el.textContent = message; el.style.color = isError ? "#b42318" : "#1769c2";
}
function openModal(id) { $(id).hidden = false; document.body.style.overflow = "hidden"; }
function closeModal(backdrop) { backdrop.hidden = true; document.body.style.overflow = ""; }
function setAuthMode(mode) {
  authMode = mode; $("#name-field").hidden = mode !== "register";
  $("#auth-name").required = mode === "register";
  $("#auth-password").autocomplete = mode === "register" ? "new-password" : "current-password";
  $("#auth-title").textContent = mode === "register" ? "Create your account." : "Welcome back.";
  $("#auth-submit").textContent = mode === "register" ? "Create account ↗" : "Log in ↗";
  document.querySelectorAll("[data-auth-tab]").forEach(b => b.classList.toggle("active", b.dataset.authTab === mode));
  showMessage("#auth-message", "");
}
function openAuth(mode = "login") { setAuthMode(mode); openModal("#auth-modal"); }
async function refreshUser() {
  const { data: { user } } = await supabase.auth.getUser();
  currentUser = user;
  $("#open-auth").textContent = user ? "My account" : "Log in";
}
async function getProfile() {
  if (!currentUser) return null;
  const { data, error } = await supabase.from("profiles").select("full_name, role").eq("id", currentUser.id).maybeSingle();
  if (error) throw error; return data;
}
async function loadShipments() {
  const list = $("#dashboard-list"); list.textContent = "Loading your deliveries…";
  try {
    const profile = await getProfile();
    let query = supabase.from("shipments").select("*").order("created_at", { ascending: false });
    if (profile?.role !== "admin") query = query.eq("user_id", currentUser.id);
    const { data, error } = await query; if (error) throw error;
    list.replaceChildren();
    if (!data?.length) { list.textContent = "No shipments yet. Create your first delivery to get started."; return; }
    for (const item of data) {
      const row = document.createElement("div"); row.className = "shipment-row";
      const left = document.createElement("div"); const code = document.createElement("strong"); code.textContent = item.tracking_code;
      const details = document.createElement("small"); details.textContent = `${item.pickup_address} → ${item.delivery_address}`; left.append(code, details);
      const right = document.createElement("div"); right.className = "shipment-row-actions";
      const status = document.createElement("strong"); status.textContent = item.status; const date = document.createElement("small"); date.textContent = item.estimated_delivery ? `Est. ${item.estimated_delivery}` : ""; right.append(status, date);
      if (profile?.role === "admin") {
        const editor = document.createElement("div"); editor.className = "admin-status-editor";
        const select = document.createElement("select"); select.setAttribute("aria-label", `Update status for ${item.tracking_code}`);
        statuses.forEach(value => { const option = document.createElement("option"); option.value = value; option.textContent = value; option.selected = value === item.status; select.append(option); });
        const note = document.createElement("input"); note.placeholder = "Optional admin note"; note.maxLength = 500;
        const save = document.createElement("button"); save.type = "button"; save.className = "btn btn-small"; save.textContent = "Save status";
        save.addEventListener("click", async () => { save.disabled = true; const { error } = await supabase.from("shipments").update({ status: select.value, admin_note: note.value, updated_at: new Date().toISOString() }).eq("id", item.id); if (error) { alert(error.message); save.disabled = false; } else await loadShipments(); });
        editor.append(select, note, save); right.append(editor);
      }
      row.append(left, right); list.append(row);
    }
  } catch (error) { list.textContent = error.message; }
}
async function openDashboard() {
  if (!currentUser) return openAuth("login");
  let profile; try { profile = await getProfile(); } catch (e) { alert(e.message); return; }
  $("#dashboard-greeting").textContent = `Hello, ${(profile?.full_name || currentUser.email || "Customer").split(" ")[0]}.`;
  $("#dashboard").hidden = false; document.body.style.overflow = "hidden"; await loadShipments();
}
function openOrder() { if (!currentUser) { openAuth("login"); showMessage("#auth-message", "Log in or create an account before booking a delivery."); return; } openModal("#order-modal"); }
function statusResult(shipment) {
  const box = $("#tracking-result"); box.hidden = false; box.replaceChildren();
  const title = document.createElement("strong"); title.textContent = shipment.tracking_code;
  const status = document.createElement("p"); status.textContent = `Status: ${shipment.status}`;
  const route = document.createElement("p"); route.textContent = `${shipment.pickup_address} → ${shipment.delivery_address}`;
  const eta = document.createElement("p"); eta.textContent = shipment.estimated_delivery ? `Estimated delivery: ${shipment.estimated_delivery}` : "Delivery estimate pending.";
  box.append(title, status, route, eta);
}
function makeTrackingCode() { return `ELM-${crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`; }
document.addEventListener("DOMContentLoaded", async () => {
  $("#year").textContent = new Date().getFullYear();
  if (SUPABASE_PUBLISHABLE_KEY.includes("PASTE_YOUR")) { console.warn("Add the Supabase publishable key in supabase-config.js"); }
  $("#menu-toggle").addEventListener("click", () => { const nav = $("#main-nav"); nav.classList.toggle("open"); $("#menu-toggle").setAttribute("aria-expanded", nav.classList.contains("open")); });
  $("#main-nav").querySelectorAll("a").forEach(a => a.addEventListener("click", () => $("#main-nav").classList.remove("open")));
  $("#open-auth").addEventListener("click", () => currentUser ? openDashboard() : openAuth()); $("#nav-order").addEventListener("click", openOrder);
  ["#hero-order", "#photo-order", "#cta-order", "#dashboard-order"].forEach(id => $(id)?.addEventListener("click", openOrder));
  document.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", () => closeModal(btn.closest(".modal-backdrop"))));
  document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.addEventListener("click", e => { if (e.target === backdrop) closeModal(backdrop); }));
  document.querySelectorAll("[data-auth-tab]").forEach(btn => btn.addEventListener("click", () => setAuthMode(btn.dataset.authTab)));
  $("#auth-form").addEventListener("submit", async e => {
    e.preventDefault(); const button = $("#auth-submit"); button.disabled = true; showMessage("#auth-message", "Please wait…");
    const email = $("#auth-email").value.trim(); const password = $("#auth-password").value;
    try {
      if (authMode === "register") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: $("#auth-name").value.trim() } } });
        if (error) throw error;
        if (!data.session) { showMessage("#auth-message", "Account created. Check your email to confirm your address, then log in."); return; }
      } else { const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) throw error; }
      await refreshUser(); closeModal($("#auth-modal")); $("#auth-form").reset(); await openDashboard();
    } catch (error) { showMessage("#auth-message", error.message, true); } finally { button.disabled = false; }
  });
  $("#order-form").addEventListener("submit", async e => {
    e.preventDefault(); const button = e.submitter; button.disabled = true; showMessage("#order-message", "Creating your shipment request…");
    const now = new Date(); const eta = new Date(now); eta.setDate(eta.getDate() + ($("#delivery-speed").value === "express" ? 2 : 5));
    const payload = { tracking_code: makeTrackingCode(), user_id: currentUser.id, sender_name: $("#sender-name").value.trim(), sender_phone: $("#sender-phone").value.trim(), receiver_name: $("#receiver-name").value.trim(), receiver_phone: $("#receiver-phone").value.trim(), pickup_address: $("#pickup-address").value.trim(), delivery_address: $("#delivery-address").value.trim(), package_type: $("#package-type").value, package_description: $("#package-description").value.trim(), delivery_speed: $("#delivery-speed").value, estimated_delivery: eta.toISOString().slice(0,10) };
    try { const { data, error } = await supabase.from("shipments").insert(payload).select("tracking_code").single(); if (error) throw error; showMessage("#order-message", `Request created. Your tracking number is ${data.tracking_code}. Save it to track your package.`); $("#order-form").reset(); }
    catch (error) { showMessage("#order-message", error.message, true); } finally { button.disabled = false; }
  });
  $("#track-form").addEventListener("submit", async e => {
    e.preventDefault(); showMessage("#track-message", "Searching for your shipment…"); $("#tracking-result").hidden = true;
    try { const code = $("#tracking-code").value.trim().toUpperCase(); const { data, error } = await supabase.rpc("track_shipment", { tracking_code_input: code }); if (error) throw error; if (!data?.length) throw new Error("No shipment found. Check the tracking number."); showMessage("#track-message", "Shipment found."); statusResult(data[0]); }
    catch (error) { showMessage("#track-message", error.message, true); }
  });
  $("#logout-btn").addEventListener("click", async () => { await supabase.auth.signOut(); currentUser = null; $("#dashboard").hidden = true; document.body.style.overflow = ""; await refreshUser(); });
  $("#close-dashboard").addEventListener("click", () => { $("#dashboard").hidden = true; document.body.style.overflow = ""; });
  await refreshUser();
  supabase.auth.onAuthStateChange((_event, session) => { currentUser = session?.user || null; $("#open-auth").textContent = currentUser ? "My account" : "Log in"; });
});
