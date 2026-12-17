const fs = require("node:fs");
const env = fs.readFileSync(".env", "utf8");
if (!/^JWT_SECRET=/m.test(env))
  fs.appendFileSync(
    ".env",
    "\nJWT_SECRET=" +
      require("node:crypto").randomBytes(48).toString("hex") +
      "\n",
  );
fs.chmodSync(".env", 0o600);
console.log("Local configuration ready. Existing values preserved.");
