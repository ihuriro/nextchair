require("node:test")(
  "Salon CRUD, access control, appointments and queue order",
  async (t) => {
    t.after(() => require("../src/config").db.end());
    await require("../demo")();
  },
);
