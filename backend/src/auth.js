const router = require("express").Router();
const { z } = require("zod");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { db, env } = require("./config");
const name = z.string().trim().min(2).max(100);
const password = z
  .string()
  .min(10)
  .refine((v) => Buffer.byteLength(v) <= 72);
const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email(),
  password,
});
const fields = "id,full_name,email,role";
const unauthorized = (res) =>
  res.status(401).json({ error: "Authentication failed" });
const dummy = bcrypt.hashSync("disabled", 12);
const options = { issuer: "nextchair", audience: "nextchair-api" };

router.post("/register", async (req, res) => {
  const input = credentials.extend({ full_name: name }).parse(req.body);
  const hash = await bcrypt.hash(input.password, 12);
  const result = await db.query(
    "INSERT INTO users(full_name,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING " +
      fields,
    [input.full_name, input.email, hash],
  );
  if (!result.rowCount)
    return res.status(409).json({ error: "Email already registered" });
  res.status(201).json({ data: result.rows[0] });
});

router.post("/login", async (req, res) => {
  const input = credentials.parse(req.body);
  const {
    rows: [user],
  } = await db.query("SELECT id,password_hash FROM users WHERE email=$1", [
    input.email,
  ]);
  const valid = await bcrypt.compare(
    input.password,
    user?.password_hash || dummy,
  );
  if (!valid || !user?.password_hash) return unauthorized(res);
  const access_token = jwt.sign({}, env.JWT_SECRET, {
    ...options,
    subject: String(user.id),
    expiresIn: "30m",
    algorithm: "HS256",
  });
  res.json({ data: { access_token, expires_in: 1800 } });
});

async function authenticate(req, res, next) {
  let claims;
  try {
    const token = /^Bearer (\S+)$/i.exec(req.get("authorization"))?.[1];
    claims = jwt.verify(token, env.JWT_SECRET, {
      ...options,
      algorithms: ["HS256"],
    });
  } catch {
    return unauthorized(res);
  }
  const {
    rows: [user],
  } = await db.query(
    "SELECT " +
      fields + ",(SELECT id FROM professionals WHERE user_id=users.id) AS professional_id" +
      " FROM users WHERE id=$1 AND password_hash IS NOT NULL",
    [claims.sub],
  );
  if (!user) return unauthorized(res);
  req.user = user;
  next();
}
const roles =
  (...allowed) =>
  (req, res, next) =>
    allowed.includes(req.user.role)
      ? next()
      : res.status(403).json({ error: "Forbidden" });
router.get("/me", authenticate, (req, res) => res.json({ data: req.user }));
router.patch("/me", authenticate, async (req, res) => {
  const { full_name } = z.strictObject({ full_name: name }).parse(req.body);
  const result = await db.query(
    "UPDATE users SET full_name=$1 WHERE id=$2 RETURNING " + fields,
    [full_name, req.user.id],
  );
  res.json({ data: result.rows[0] });
});
router.patch("/change-password", authenticate, async (req, res) => {
  const input = z
    .strictObject({ current_password: password, new_password: password })
    .parse(req.body);
  const {
    rows: [user],
  } = await db.query("SELECT password_hash FROM users WHERE id=$1", [
    req.user.id,
  ]);
  if (!(await bcrypt.compare(input.current_password, user.password_hash)))
    return unauthorized(res);
  const update = await db.query(
    "UPDATE users SET password_hash=$1 WHERE id=$2 AND password_hash=$3",
    [
      await bcrypt.hash(input.new_password, 12),
      req.user.id,
      user.password_hash,
    ],
  );
  if (!update.rowCount) return unauthorized(res);
  res.sendStatus(204);
});
module.exports = { router, authenticate, roles };
