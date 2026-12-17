const test = require("node:test");
const assert = require("node:assert/strict");
const { db } = require("../src/config");
const app = require("../src/app");
test("NextChair HTTP and PostgreSQL integration", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/api/v1";
  const email = require("node:crypto").randomUUID() + "@example.invalid";
  let id,
    token = "";
  t.after(async () => {
    server.close();
    if (id)
      await db.query("DELETE FROM users WHERE id=$1 AND email=$2", [id, email]);
    await db.end();
  });
  async function check(method, path, status, body) {
    const r = await fetch(url + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
    assert.equal(
      r.status,
      status,
      path + " expected " + status + " got " + r.status,
    );
    console.log(method, path, status);
    if (status !== 204) return (await r.json()).data;
  }
  const login = { email, password: "Testing1234!" };
  const user = { ...login, full_name: "Test Customer" };
  await check("GET", "/health", 200);
  await check("GET", "/auth/me", 401);
  await check("POST", "/auth/register", 400, { ...user, role: "ADMIN" });
  const account = await check("POST", "/auth/register", 201, user);
  id = account.id;
  assert.equal(account.role, "CUSTOMER");
  assert.ok(!("password_hash" in account));
  await check("POST", "/auth/register", 409, user);
  token = (await check("POST", "/auth/login", 200, login)).access_token;
  assert.equal((await check("GET", "/auth/me", 200)).id, id);
  await check("GET", "/admin/stats", 403);
  await check("PATCH", "/auth/me", 200, { full_name: "Edited Name" });
  await check("PATCH", "/auth/change-password", 204, {
    current_password: login.password,
    new_password: "Changed1234!",
  });
  await check("POST", "/auth/login", 401, login);
  await check("POST", "/auth/login", 200, { email, password: "Changed1234!" });
});
