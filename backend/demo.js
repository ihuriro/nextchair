const { db, env } = require("./src/config");
const { randomBytes } = require("node:crypto");
const bcrypt = require("bcryptjs");
const assert = require("node:assert/strict");
async function demo(keep = false) {
  if (
    !["127.0.0.1", "localhost", "::1"].includes(env.PGHOST) ||
    process.env.NODE_ENV === "production"
  )
    throw Error("Use a local development database");
  const tag = randomBytes(6).toString("hex");
  const password = randomBytes(12).toString("hex");
  const hash = await bcrypt.hash(password, 12);
  const server = require("./src/app").listen(0, "127.0.0.1");
  await require("events").once(server, "listening");
  const tokens = {},
    emails = {},
    ids = [];
  let salon,
    service,
    pro,
    success = false;
  async function api(role, method, path, status, body) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1" + path,
      {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + tokens[role],
        },
        body: JSON.stringify(body),
      },
    );
    const json = res.status === 204 ? {} : await res.json();
    console.log(method, path, res.status);
    assert.equal(res.status, status, path + " " + (json.error || ""));
    return json.data;
  }
  try {
    for (const role of ["ADMIN", "OWNER", "PROFESSIONAL", "CUSTOMER"]) {
      const email = (emails[role] =
        role.toLowerCase() + tag + "@example.invalid");
      const r = await db.query(
        "INSERT INTO users(full_name,email,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id",
        ["Demo " + role, email, hash, role],
      );
      ids.push(r.rows[0].id);
      tokens[role] = (
        await api(null, "POST", "/auth/login", 200, { email, password })
      ).access_token;
    }
    const admin = api.bind(null, "ADMIN"),
      owner = api.bind(null, "OWNER"),
      barber = api.bind(null, "PROFESSIONAL"),
      customer = api.bind(null, "CUSTOMER");
    await admin("GET", "/admin/stats", 200);
    const tmp = await admin("POST", "/services", 201, { name: "Trim " + tag });
    await admin("PATCH", "/services/" + tmp.id, 200, {
      name: "Beard trim " + tag,
    });
    await admin("GET", "/services/" + tmp.id, 200);
    await admin("DELETE", "/services/" + tmp.id, 204);
    salon = await owner("POST", "/salons", 201, {
      name: "Remera Demo " + tag,
      slug: "demo-" + tag,
      location: "Remera, Kigali",
    });
    service = await admin("POST", "/services", 201, { name: "Haircut " + tag });
    pro = await owner("POST", "/professionals", 201, {
      specialty: "BARBER",
      salon_id: salon.id,
      email: emails.PROFESSIONAL,
    });
    const path = "/professionals/" + pro.id;
    await barber("PATCH", path, 200, { availability: "OPEN" });
    await owner("PUT", path + "/services", 200, {
      service_id: service.id,
      price_rwf: 3000,
      duration_min: 30,
      active: true,
    });
    const offer = { professional_id: pro.id, service_id: service.id };
    const action = (v, action, code = 200) =>
      barber("PATCH", "/visits/" + v.id, code, { action });
    const walk = (guest_name) =>
      barber("POST", "/walk-ins", 201, { ...offer, guest_name });
    const first = await walk("Guest A");
    await action(first, "START");
    const remote = await customer("POST", "/visits", 201, offer);
    await customer("POST", "/visits", 409, offer);
    const last = await walk("Guest B");
    const board = await customer("GET", path + "/queue", 200);
    assert.deepEqual(
      board.map((t) => t.ticket),
      [first.id, remote.id, last.id],
    );
    await customer("PATCH", "/visits/" + first.id, 403, { action: "COMPLETE" });
    const slot = {
      ...offer,
      scheduled_start: new Date(Date.now() + 86400000).toISOString(),
    };
    const appt = await customer("POST", "/appointments", 201, slot);
    await customer("POST", "/appointments", 409, slot);
    await customer("PATCH", "/visits/" + appt.id, 200, { action: "CANCEL" });
    if (keep) {
      console.table(emails);
      console.log("Postman tag:", tag);
      console.log("Local demo password:", password, "\nIDs:", {
        ...offer,
        first: first.id,
        remote: remote.id,
        last: last.id,
      });
    } else {
      await action(first, "COMPLETE");
      await action(last, "START", 409);
      await action(remote, "CALL");
      await action(remote, "NO_SHOW", 409);
      await action(remote, "ARRIVE");
      await action(remote, "START");
      await action(remote, "COMPLETE");
      await action(last, "START");
    }
    success = true;
  } finally {
    server.close();
    if (!keep || !success) {
      if (pro) {
        await db.query("DELETE FROM visits WHERE professional_id=$1", [pro.id]);
        await db.query(
          "DELETE FROM professional_services WHERE professional_id=$1",
          [pro.id],
        );
        await db.query("DELETE FROM professionals WHERE id=$1", [pro.id]);
      }
      if (service)
        await db.query("DELETE FROM services WHERE id=$1", [service.id]);
      if (salon) await db.query("DELETE FROM salons WHERE id=$1", [salon.id]);
      await db.query("DELETE FROM users WHERE id=ANY($1::int[])", [ids]);
    }
  }
}
if (require.main === module)
  demo(true)
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => db.end());
module.exports = demo;
