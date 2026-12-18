// One-time provisioning for a dedicated, empty assessment database.
const { db } = require("./src/config");
const { readFileSync } = require("node:fs");
const bcrypt = require("bcryptjs");
async function setup() {
  const client = await db.connect();
  try {
    await client.query("SELECT pg_advisory_lock(70142)");
    const {
      rows: [r],
    } = await client.query("SELECT to_regclass('public.users') AS existing");
    if (!r.existing) {
      const files = ["01_schema", "02_seed"].map((name) =>
        readFileSync(__dirname + "/../database/" + name + ".sql", "utf8")
          .replace(/^BEGIN;$/m, "")
          .replace(/^COMMIT;\s*$/m, ""),
      );
      await client.query("BEGIN");
      for (const sql of files) await client.query(sql);
      for (const [email, password] of [
        ["eric@example.test", process.env.BARBER_PASSWORD],
        ["baraka@example.test", process.env.CUSTOMER_PASSWORD],
      ]) {
        if (
          !password ||
          password.length < 16 ||
          Buffer.byteLength(password) > 72
        )
          throw Error("Missing or invalid demo secret");
        const result = await client.query(
          "UPDATE users SET password_hash=$1 WHERE email=$2",
          [await bcrypt.hash(password, 12), email],
        );
        if (result.rowCount !== 1) throw Error("Seed account missing");
      }
      await client.query("COMMIT");
    }
    // Provision on existing deployments too. Never promote or reset a user.
    const bootstrap = process.env.ADMIN_BOOTSTRAP_PASSWORD;
    if (bootstrap) {
      const {
        rows: [admin],
      } = await client.query(
        "SELECT id,password_hash IS NULL AS pending FROM users WHERE email=$1 AND role='ADMIN'",
        ["admin@example.test"],
      );
      if (!admin) throw Error("Seed admin unavailable");
      if (admin.pending) {
        if (bootstrap.length < 16 || Buffer.byteLength(bootstrap) > 72)
          throw Error("Invalid bootstrap secret");
        await client.query(
          "UPDATE users SET password_hash=$1 WHERE id=$2 AND role='ADMIN' AND password_hash IS NULL",
          [await bcrypt.hash(bootstrap, 12), admin.id],
        );
      }
    }
    await client.query("SELECT ticket FROM queue_board LIMIT 1");
    console.log("NextChair database ready");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release(true);
  }
}
setup()
  .catch((err) => {
    console.error("Database setup failed", err.code || err.name);
    process.exitCode = 1;
  })
  .finally(() => db.end());
