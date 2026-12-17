const { env } = require("./config");
require("./app").listen(env.PORT, () =>
  console.log("NextChair listening on port", env.PORT),
);
