import React, { useEffect, useState } from "react";
import {
  RefreshCw,
  ChartNoAxesCombined,
  Users,
  CalendarDays,
  Scissors,
  KeyRound,
} from "lucide-react";
import "./admin.css";
const tabs = [
  ["Overview", ChartNoAxesCombined],
  ["Visits", CalendarDays],
  ["Accounts", Users],
  ["Services", Scissors],
  ["Password", KeyRound],
];
const fields = {
  customers: "Customers",
  salons: "Salons",
  barbers: "Barbers",
  braiders: "Braiders",
  active_queues: "Active queues",
  waiting: "In line",
  in_service: "In service",
  pending: "Pending appointments",
  completed: "Completed",
  cancelled: "Cancelled",
  no_shows: "No-shows",
  total: "Total visits",
};
const fmt = (d) =>
  new Date(d).toLocaleString("en-GB", {
    timeZone: "Africa/Kigali",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
function Visits({ rows }) {
  return (
    <div className="scrolltable">
      <table>
        <thead>
          <tr>
            {[
              "Ticket",
              "Customer",
              "Service",
              "Professional",
              "Status",
              "Kigali time",
            ].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>#{r.id}</td>
              <td>{r.customer}</td>
              <td>
                {r.service}
                <p>{r.kind.replaceAll("_", " ")}</p>
              </td>
              <td>
                {r.professional}
                <p>{r.salon}</p>
              </td>
              <td>
                <span className={"badge " + r.status}>
                  {r.status.replaceAll("_", " ")}
                </span>
              </td>
              <td>
                {fmt(r.updated_at)}
                {r.scheduled_start && (
                  <p>Booked for {fmt(r.scheduled_start)}</p>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No matching visits.</p>}
    </div>
  );
}
export default function Admin({ api, user }) {
  const [tab, go] = useState("Overview"),
    [page, setPage] = useState(1),
    [filters, set] = useState({}),
    [data, show] = useState(null),
    [tick, bump] = useState(0),
    [error, fail] = useState(""),
    [notice, notify] = useState(""),
    [busy, lock] = useState(false),
    [service, edit] = useState(null);
  const reload = () => bump((i) => i + 1);
  function reset() {
    show(null);
    fail("");
    notify("");
    setPage(1);
  }
  function open(t) {
    reset();
    set({});
    edit(null);
    go(t);
  }
  useEffect(() => {
    if (tab === "Password") return;
    let valid = true,
      timer;
    async function load() {
      try {
        const query = new URLSearchParams({ page, ...filters });
        let result;
        if (tab === "Overview") {
          const [stats, activity] = await Promise.all([
            api("admin/overview"),
            api("admin/visits"),
          ]);
          result = { stats, activity };
        } else if (tab === "Services") result = await api("services");
        else
          result = await api(
            "admin/" + (tab === "Accounts" ? "users" : "visits") + "?" + query,
          );
        if (valid) {
          show(result);
          fail("");
        }
      } catch (e) {
        if (valid) fail("Could not refresh. " + e.message);
      } finally {
        if (valid && tab === "Overview") timer = setTimeout(load, 15000);
      }
    }
    load();
    return () => {
      valid = false;
      clearTimeout(timer);
    };
  }, [tab, filters, page, tick]);
  function filter(key, title, options) {
    return (
      <select
        aria-label={title}
        value={filters[key] || ""}
        onChange={(e) => {
          reset();
          const copy = { ...filters };
          if (e.target.value) copy[key] = e.target.value;
          else delete copy[key];
          set(copy);
        }}
      >
        <option value="">{title}</option>
        {options.map((x) => (
          <option key={x} value={x}>
            {x.replaceAll("_", " ")}
          </option>
        ))}
      </select>
    );
  }
  async function save(path, method, body) {
    lock(true);
    notify("");
    fail("");
    try {
      await api(path, method, body);
      if (tab === "Password") {
        sessionStorage.removeItem("jwt");
        location.reload();
        return;
      }
      edit(null);
      notify(method === "DELETE" ? "Service removed." : "Service saved.");
      reload();
    } catch (e) {
      fail(
        method === "DELETE" && e.message.includes("referenced")
          ? "This service is linked to a professional and cannot be deleted."
          : e.message,
      );
    } finally {
      lock(false);
    }
  }
  const services = tab === "Services";
  return (
    <div className="admin">
      <div className="admhead">
        <div>
          <div className="eyebrow">ADMINISTRATOR · {user.full_name}</div>
          <h2>Salon operations</h2>
        </div>
        {tab !== "Password" && (
          <button className="light" onClick={reload}>
            <RefreshCw />
            Refresh
          </button>
        )}
      </div>
      <div className="admtabs">
        {tabs.map(([label, Icon]) => (
          <button
            key={label}
            disabled={busy}
            aria-pressed={label === tab}
            onClick={() => open(label)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {error && <aside role="alert">{error}</aside>}
      {notice && <p role="status">{notice}</p>}
      {tab === "Overview" && data && (
        <>
          <div className="admhead">
            <h3>Across all salons</h3>
            <p>Updated {fmt(data.stats.snapshot)} CAT · every 15 seconds</p>
          </div>
          <div className="metrics">
            {Object.entries(fields).map(([key, label]) => (
              <div key={key}>
                <span>{label}</span>
                <b>{data.stats[key]}</b>
              </div>
            ))}
          </div>
          <p>
            Visit outcomes are all-time totals. Professionals offering both
            specialties count in both groups.
          </p>
          <div className="admhead">
            <h3>Latest visit updates</h3>
            <button className="plain" onClick={() => open("Visits")}>
              All visits →
            </button>
          </div>
          <Visits rows={data.activity.items.slice(0, 6)} />
        </>
      )}
      {tab === "Visits" && (
        <>
          <div className="admhead">
            <h3>Visits</h3>
            <div className="flex flex-wrap gap-2">
              {filter("kind", "All types", [
                "REMOTE",
                "WALK_IN",
                "APPOINTMENT",
              ])}
              {filter("status", "All statuses", [
                "WAITING",
                "CONFIRMED",
                "ARRIVED",
                "IN_SERVICE",
                "DONE",
                "NO_SHOW",
                "CANCELLED",
              ])}
            </div>
          </div>
          {data && <Visits rows={data.items} />}
        </>
      )}
      {tab === "Accounts" && (
        <>
          <div className="admhead">
            <h3>Accounts</h3>
            {filter("role", "All roles", [
              "CUSTOMER",
              "PROFESSIONAL",
              "OWNER",
              "ADMIN",
            ])}
          </div>
          {data && (
            <div className="scrolltable">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Created · CAT</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((u) => (
                    <tr key={u.id}>
                      <td>#{u.id}</td>
                      <td>{u.full_name}</td>
                      <td>{u.role}</td>
                      <td>{fmt(u.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!data.items.length && <p>No accounts in this group.</p>}
            </div>
          )}
        </>
      )}
      {data && ["Visits", "Accounts"].includes(tab) && (
        <div className="admhead">
          <button
            disabled={page === 1}
            onClick={() => {
              show(null);
              setPage(page - 1);
            }}
          >
            Previous
          </button>
          Page {page}
          <button
            disabled={!data.hasMore}
            onClick={() => {
              show(null);
              setPage(page + 1);
            }}
          >
            Next
          </button>
        </div>
      )}
      {services && (
        <>
          <div className="admhead">
            <h3>Service catalogue</h3>
            <button disabled={busy} onClick={() => edit({})}>
              Add service
            </button>
          </div>
          {service && (
            <form
              key={service.id || "new"}
              onSubmit={(e) => {
                e.preventDefault();
                save(
                  service.id ? "services/" + service.id : "services",
                  service.id ? "PATCH" : "POST",
                  Object.fromEntries(new FormData(e.target)),
                );
              }}
            >
              <label>
                Service name
                <input
                  autoFocus
                  name="name"
                  maxLength={100}
                  required
                  defaultValue={service.name}
                />
              </label>
              <label>
                Description
                <input
                  name="description"
                  maxLength={500}
                  defaultValue={service.description || ""}
                />
              </label>
              <div className="flex gap-2">
                <button disabled={busy}>Save service</button>
                <button
                  type="button"
                  className="light"
                  disabled={busy}
                  onClick={() => edit(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
          {data?.map((s) => (
            <div className="servicerow" key={s.id}>
              <div>
                <b>{s.name}</b>
                <p>{s.description}</p>
              </div>
              <div className="flex gap-1">
                <button
                  className="light"
                  disabled={busy}
                  onClick={() => {
                    edit(s);
                    window.scrollTo(0, 0);
                  }}
                >
                  Edit
                </button>
                <button
                  className="plain"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Delete " + s.name + "?"))
                      save("services/" + s.id, "DELETE");
                  }}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </>
      )}
      {tab === "Password" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const { current_password, new_password, again } =
              Object.fromEntries(new FormData(e.target));
            if (again !== new_password || new_password === current_password)
              return fail("Use a different password and repeat it exactly.");
            save("auth/change-password", "PATCH", {
              current_password,
              new_password,
            });
          }}
        >
          <h3>Change administrator password</h3>
          <p>
            Use 16 or more characters and at most 72 UTF-8 bytes. Sign in again
            after saving.
          </p>
          <label>
            Current password
            <input
              name="current_password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          <label>
            New password
            <input
              name="new_password"
              type="password"
              required
              minLength={16}
              autoComplete="new-password"
            />
          </label>
          <label>
            Repeat new password
            <input
              name="again"
              type="password"
              required
              autoComplete="new-password"
            />
          </label>
          <button disabled={busy}>Save and sign out</button>
        </form>
      ) : (
        !data && !error && <p>Loading…</p>
      )}
    </div>
  );
}
