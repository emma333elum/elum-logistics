const SESSION_DAYS = 7;
const STATUS_VALUES = ["Pending", "Confirmed", "Picked up", "In transit", "Out for delivery", "Delivered", "Cancelled"];

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}
function fail(message, status = 400) { return json({ error: message }, status); }
function randomId(bytes = 16) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return [...data].map(v => v.toString(16).padStart(2, "0")).join("");
}
function toBase64Url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function digest(value) {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return toBase64Url(new Uint8Array(hash));
}
async function derivePassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 210000, hash: "SHA-256" },
    key, 256
  );
  return toBase64Url(new Uint8Array(bits));
}
function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function clearCookie() {
  return "elum_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
function readCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const item = raw.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return item ? item.slice(name.length + 1) : null;
}
function validEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 190;
}
function clean(value, max = 180) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  return origin === new URL(request.url).origin;
}
async function currentUser(request, env) {
  const token = readCookie(request, "elum_session");
  if (!token) return null;
  const tokenHash = await digest(token);
  const row = await env.DB.prepare(`
    SELECT users.id, users.name, users.email, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > datetime('now')
  `).bind(tokenHash).first();
  return row || null;
}
async function requireUser(request, env) {
  const user = await currentUser(request, env);
  return user ? { user } : { response: fail("Please log in to continue.", 401) };
}
async function requireAdmin(request, env) {
  const auth = await requireUser(request, env);
  if (auth.response) return auth;
  if (auth.user.role !== "admin") return { response: fail("Administrator access required.", 403) };
  return auth;
}
async function createSession(userId, env) {
  const token = randomId(32);
  const tokenHash = await digest(token);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString().replace("T", " ").slice(0, 19);
  await env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,?)")
    .bind(randomId(), userId, tokenHash, expires).run();
  return token;
}
function makeTrackingCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return "ELM-" + [...bytes].map(b => chars[b % chars.length]).join("");
}
async function api(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === "GET" && path === "/api/health") {
    return json({ ok: true, app: env.APP_NAME || "Elum Logistics", database: "connected" });
  }

  if (method !== "GET" && !sameOrigin(request)) return fail("Request origin could not be verified.", 403);

  if (method === "POST" && path === "/api/auth/register") {
    const body = await request.json().catch(() => null);
    if (!body) return fail("Invalid request.");
    const name = clean(body.name, 90);
    const email = clean(body.email, 190).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (name.length < 2) return fail("Enter your full name.");
    if (!validEmail(email)) return fail("Enter a valid email address.");
    if (password.length < 10 || password.length > 128) return fail("Password must be 10–128 characters.");
    const salt = randomId(16);
    const hash = await derivePassword(password, salt);
    const userId = randomId();
    try {
      await env.DB.prepare("INSERT INTO users (id,name,email,password_hash,password_salt) VALUES (?,?,?,?,?)")
        .bind(userId, name, email, hash, salt).run();
    } catch {
      return fail("An account with that email may already exist.", 409);
    }
    const token = await createSession(userId, env);
    return json({ user: { id: userId, name, email, role: "customer" } }, 201, {
      "Set-Cookie": cookie("elum_session", token, SESSION_DAYS * 86400)
    });
  }

  if (method === "POST" && path === "/api/auth/login") {
    const body = await request.json().catch(() => null);
    if (!body) return fail("Invalid request.");
    const email = clean(body.email, 190).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!validEmail(email) || !password) return fail("Enter your email and password.");
    const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
    if (!user) return fail("Email or password is incorrect.", 401);
    const hash = await derivePassword(password, user.password_salt);
    if (hash !== user.password_hash) return fail("Email or password is incorrect.", 401);
    const token = await createSession(user.id, env);
    return json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } }, 200, {
      "Set-Cookie": cookie("elum_session", token, SESSION_DAYS * 86400)
    });
  }

  if (method === "POST" && path === "/api/auth/logout") {
    const token = readCookie(request, "elum_session");
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await digest(token)).run();
    return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
  }

  if (method === "GET" && path === "/api/auth/me") {
    return json({ user: await currentUser(request, env) });
  }

  if (method === "GET" && path === "/api/track") {
    const code = clean(url.searchParams.get("code"), 40).toUpperCase();
    if (!code) return fail("Enter a tracking number.");
    const shipment = await env.DB.prepare(`
      SELECT tracking_code, sender_name, receiver_name, pickup_address, delivery_address,
             package_type, delivery_speed, status, estimated_delivery, created_at, updated_at
      FROM shipments WHERE tracking_code = ?
    `).bind(code).first();
    if (!shipment) return fail("No shipment was found with that tracking number.", 404);
    return json({ shipment });
  }

  if (method === "POST" && path === "/api/shipments") {
    const auth = await requireUser(request, env);
    if (auth.response) return auth.response;
    const body = await request.json().catch(() => null);
    if (!body) return fail("Invalid request.");
    const fields = {
      sender_name: clean(body.sender_name, 100), sender_phone: clean(body.sender_phone, 35),
      receiver_name: clean(body.receiver_name, 100), receiver_phone: clean(body.receiver_phone, 35),
      pickup_address: clean(body.pickup_address, 300), delivery_address: clean(body.delivery_address, 300),
      package_type: clean(body.package_type, 60), package_description: clean(body.package_description, 500),
      delivery_speed: ["standard", "express"].includes(body.delivery_speed) ? body.delivery_speed : "standard"
    };
    for (const [key, value] of Object.entries(fields)) {
      if (key !== "package_description" && !value) return fail("Please complete all required shipment fields.");
    }
    const id = randomId();
    let tracking = makeTrackingCode();
    for (let attempt = 0; attempt < 3; attempt++) {
      const exists = await env.DB.prepare("SELECT id FROM shipments WHERE tracking_code = ?").bind(tracking).first();
      if (!exists) break;
      tracking = makeTrackingCode();
    }
    await env.DB.prepare(`
      INSERT INTO shipments (id,tracking_code,user_id,sender_name,sender_phone,receiver_name,receiver_phone,
      pickup_address,delivery_address,package_type,package_description,delivery_speed,estimated_delivery)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).bind(id, tracking, auth.user.id, fields.sender_name, fields.sender_phone, fields.receiver_name,
      fields.receiver_phone, fields.pickup_address, fields.delivery_address, fields.package_type,
      fields.package_description, fields.delivery_speed,
      new Date(Date.now() + (fields.delivery_speed === "express" ? 2 : 5) * 86400000).toISOString().slice(0,10)).run();
    return json({ message: "Shipment request created.", tracking_code: tracking }, 201);
  }

  if (method === "GET" && path === "/api/shipments") {
    const auth = await requireUser(request, env);
    if (auth.response) return auth.response;
    const rows = auth.user.role === "admin"
      ? await env.DB.prepare("SELECT tracking_code, sender_name, receiver_name, pickup_address, delivery_address, package_type, delivery_speed, status, estimated_delivery, created_at FROM shipments ORDER BY created_at DESC LIMIT 100").all()
      : await env.DB.prepare("SELECT tracking_code, sender_name, receiver_name, pickup_address, delivery_address, package_type, delivery_speed, status, estimated_delivery, created_at FROM shipments WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").bind(auth.user.id).all();
    return json({ shipments: rows.results || [] });
  }

  if (method === "PATCH" && path.startsWith("/api/admin/shipments/")) {
    const auth = await requireAdmin(request, env);
    if (auth.response) return auth.response;
    const code = clean(decodeURIComponent(path.split("/").pop()), 40).toUpperCase();
    const body = await request.json().catch(() => null);
    if (!body || !STATUS_VALUES.includes(body.status)) return fail("Choose a valid shipment status.");
    const note = clean(body.admin_note, 500);
    const result = await env.DB.prepare("UPDATE shipments SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE tracking_code = ?")
      .bind(body.status, note, code).run();
    if (!result.meta.changes) return fail("Shipment not found.", 404);
    return json({ message: "Shipment updated." });
  }

  return fail("API route not found.", 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try { return await api(request, env); }
      catch (error) {
        console.error("API error:", error);
        return fail("A server error occurred. Please try again.", 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
