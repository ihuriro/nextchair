import Admin from "./Admin.jsx";
import "@fontsource-variable/playfair-display";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Scissors,
  MapPin,
  ArrowRight,
  Clock,
  Users,
  LogOut,
  Ticket,
  CalendarDays,
  X,
  Armchair,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "./style.css";
const money = (n) => n.toLocaleString("en-US") + " RWF";
const date = (d) =>
  new Date(d).toLocaleString("en-GB", {
    timeZone: "Africa/Kigali",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
const active = (v) => !["DONE", "CANCELLED", "NO_SHOW"].includes(v.status);
async function api(path, method = "GET", body) {
  const res = await fetch("/api/v1/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + (sessionStorage.jwt || ""),
    },
    body: JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const json = await res.json();
  if (res.status === 401 && sessionStorage.jwt) {
    sessionStorage.removeItem("jwt");
    location.reload();
  }
  if (!res.ok) throw Error(json.details?.[0]?.message || json.error);
  return json.data;
}
const photo = (x) =>
  "/photos/" +
  (x?.specialty === "BRAIDER"
    ? 15576674
    : x?.specialty === "BOTH"
      ? 7697396
      : 10775080) +
  ".jpg";
function App() {
  const [slide, setSlide] = useState(0);
  const [data, setData] = useState({ pros: [], visits: [], user: null }),
    [filter, setFilter] = useState("All"),
    [page, setPage] = useState("Find"),
    [modal, setModal] = useState(""),
    [selected, select] = useState(0),
    [sid, setSid] = useState(0),
    [msg, say] = useState(""),
    [busy, lock] = useState(false),
    [sync, setSync] = useState("Connecting…");
  const serial = useRef(0),
    dialog = useRef();
  const { pros, visits, user } = data;
  const staff = user?.role === "PROFESSIONAL";
  const p = pros.find((x) => x.id === selected);
  async function refresh() {
    const current = ++serial.current;
    try {
      const [people, shops, me] = await Promise.all([
        api("professionals"),
        api("salons"),
        sessionStorage.jwt ? api("auth/me") : null,
      ]);
      if (me?.role === "ADMIN") {
        if (current === serial.current)
          setData({ pros: [], visits: [], user: me });
        return;
      }
      const history = ["CUSTOMER", "PROFESSIONAL"].includes(me?.role)
        ? await api("visits")
        : [];
      const list = await Promise.all(
        people.map(async (x) => {
          const root = "professionals/" + x.id;
          const [queue, offers] = await Promise.all([
            api(root + "/queue"),
            api(root + "/services"),
          ]);
          return {
            ...x,
            shop: shops.find((s) => s.id === x.salon_id),
            queue,
            offers,
          };
        }),
      );
      if (current === serial.current) {
        setData({ pros: list, visits: history, user: me });
        setSync("Updated " + new Date().toLocaleTimeString("en-GB"));
      }
    } catch (e) {
      if (current === serial.current) setSync("Offline · retrying");
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 12000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (modal) dialog.current.showModal();
    else dialog.current.close();
    say("");
  }, [modal]);
  function choose(x) {
    select(x.id);
    setSid(x.offers[0]?.service_id || 0);
    setModal("Book");
  }
  async function run(fn) {
    if (busy) return;
    lock(true);
    say("");
    try {
      await fn();
      setModal("");
      await refresh();
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    run(async () => {
      if (["Sign in", "Register"].includes(modal)) {
        if (modal === "Register") {
          await api("auth/register", "POST", b);
          delete b.full_name;
        }
        sessionStorage.jwt = (await api("auth/login", "POST", b)).access_token;
        setPage("Find");
      } else {
        const walk = modal === "Walk-in";
        if (b.scheduled_start)
          b.scheduled_start = new Date(
            b.scheduled_start + ":00+02:00",
          ).toISOString();
        await api(
          walk ? "walk-ins" : b.scheduled_start ? "appointments" : "visits",
          "POST",
          { ...b, professional_id: p.id, service_id: sid },
        );
        setPage("Visits");
      }
    });
  }
  function action(v, a, delay) {
    if (a === "CANCEL" && !confirm("Cancel ticket #" + v.id + "?")) return;
    run(() => api("visits/" + v.id, "PATCH", { action: a, delay_min: delay }));
  }
  function row(v) {
    const pro = pros.find((x) => x.id === v.professional_id);
    const pos = pro?.queue.find((x) => x.ticket === v.id);
    const commands = {
      WAITING: ["CALL", "ARRIVE"],
      CONFIRMED: ["ARRIVE", "NO_SHOW"],
      ARRIVED: ["START"],
      IN_SERVICE: ["COMPLETE", "DELAY"],
    };
    return (
      <article key={v.id}>
        <div className="flex justify-between items-center gap-2">
          <h3>
            #{v.id} · {staff ? v.guest_name || "Customer" : pro?.full_name}
          </h3>
          <small>{v.status.replace("_", " ")}</small>
        </div>
        <p>
          {pro?.offers.find((o) => o.service_id === v.service_id)?.name ||
            v.kind}{" "}
          · {money(v.price_rwf)} ·{" "}
          {v.scheduled_start
            ? date(v.scheduled_start) + " CAT"
            : date(v.created_at)}
        </p>
        {pos && (
          <p>
            <b>{pos.people_ahead} ahead</b> · {pos.workload_ahead_min || 0} min
            planned work ahead
          </p>
        )}
        {v.status === "CONFIRMED" && (
          <p>Called · arrive by {date(v.confirm_by)} CAT</p>
        )}
        {active(v) && (
          <div className="flex flex-wrap gap-2 mt-3">
            {(staff
              ? commands[v.status]
              : v.status === "IN_SERVICE"
                ? []
                : ["CANCEL"]
            ).map((a) => (
              <button
                key={a}
                disabled={busy}
                onClick={() =>
                  action(v, a, a === "DELAY" ? v.delay_min + 15 : undefined)
                }
              >
                {
                  {
                    CALL: "Call next",
                    ARRIVE: "Mark arrived",
                    START: "Start service",
                    COMPLETE: "Complete",
                    DELAY: "+15 min",
                    NO_SHOW: "No-show",
                    CANCEL: "Cancel",
                  }[a]
                }
              </button>
            ))}
          </div>
        )}
      </article>
    );
  }
  const shown = pros.filter(
    (x) =>
      filter === "All" ||
      x.specialty === filter.toUpperCase() ||
      x.specialty === "BOTH",
  );
  const mine = pros.find((x) => x.id === user?.professional_id);
  return (
    <>
      <header>
        <nav>
          <strong>
            <Scissors />
            NextChair
          </strong>
          <span className="city">
            <MapPin /> Kigali, Rwanda
          </span>
          {user && (
            <>
              <button
                hidden={staff || user.role === "ADMIN"}
                className="plain"
                onClick={() => setPage(page === "Find" ? "Visits" : "Find")}
              >
                {page === "Find"
                  ? staff
                    ? "My chair"
                    : "My visits"
                  : "Explore"}
              </button>
              <button
                className="plain"
                title="Sign out"
                onClick={() => {
                  sessionStorage.removeItem("jwt");
                  location.reload();
                }}
              >
                <LogOut />
              </button>
            </>
          )}
          {!user && (
            <button onClick={() => setModal("Sign in")}>
              Sign in <ArrowRight />
            </button>
          )}
        </nav>
      </header>
      <main>
        {msg && !modal && <aside role="alert">{msg}</aside>}
        {user?.role === "ADMIN" ? (
          <Admin api={api} user={user} />
        ) : !staff && page === "Find" ? (
          <>
            <section>
              <img
                key={slide}
                className="cover"
                src={slide ? "/photos/6910806.jpg" : "/photos/7447148.jpg"}
                alt={
                  slide
                    ? "A braided updo"
                    : "A barber shaping a fade with clippers"
                }
              />
              <div className="pitch">
                <label>KIGALI · BARBERS &amp; BRAIDERS</label>
                <h1>
                  Keep your place.
                  <br />
                  <em>Keep your day.</em>
                </h1>
                <p>
                  Join your barber’s queue from anywhere or reserve a time for
                  braids.
                </p>
                <a className="cta" href="#explore">
                  Find your chair <ArrowRight />
                </a>
              </div>
              <div className="slides">
                {["Haircuts", "Braids"].map((title, n) => (
                  <button
                    aria-label={"Show " + title}
                    aria-pressed={slide === n}
                    key={n}
                    onClick={() => setSlide(n)}
                  >
                    {title}
                  </button>
                ))}
              </div>
            </section>
            <div
              id="explore"
              className="flex flex-wrap justify-between items-center gap-3 my-7"
            >
              <div>
                <h2>Choose a professional</h2>
                <button className="sync" onClick={refresh}>
                  {sync} ↻
                </button>
              </div>
              <div className="flex gap-1">
                {["All", "Barber", "Braider"].map((f) => (
                  <button
                    className={filter === f ? "" : "light"}
                    key={f}
                    onClick={() => {
                      setFilter(f);
                      setSlide(f === "Braider" ? 1 : 0);
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid md:grid-cols-2 gap-5">
              {shown.map((x) => (
                <article className="pro" key={x.id}>
                  <div className="shot">
                    <img src={photo(x)} alt="" />
                    <small data-state={x.availability}>{x.availability}</small>
                  </div>
                  <div className="flex items-center justify-between">
                    <h3>{x.full_name}</h3>
                    <span className="type">
                      {x.specialty === "BOTH"
                        ? "Barber & braider"
                        : x.specialty.toLowerCase()}
                    </span>
                  </div>
                  <p>
                    {x.shop?.name} · {x.shop?.location}
                  </p>
                  <div className="strip">
                    <Users /> {x.queue.length} in line <Clock />{" "}
                    {x.offers.length +
                      (x.offers.length === 1 ? " service" : " services")}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <b>
                      {x.offers.length
                        ? "From " +
                          money(Math.min(...x.offers.map((o) => o.price_rwf)))
                        : "No services"}
                    </b>
                    <button
                      disabled={x.availability !== "OPEN" || !x.offers.length}
                      onClick={() => choose(x)}
                    >
                      View services <ArrowRight />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="banner">
              <img src={staff ? photo(mine) : "/photos/7697396.jpg"} alt="" />
              <h2>
                {staff ? "My chair" : "My visits"} · {user?.full_name}
              </h2>
            </div>
            <button className="sync" onClick={refresh}>
              {sync} ↻
            </button>
            {staff && mine && (
              <div className="flex gap-2 my-4 flex-wrap">
                <button
                  onClick={() => {
                    select(mine.id);
                    setSid(mine.offers[0]?.service_id);
                    setModal("Walk-in");
                  }}
                >
                  + Walk-in
                </button>
                <select
                  aria-label="Availability"
                  value={mine.availability}
                  onChange={(e) =>
                    run(() =>
                      api("professionals/" + mine.id, "PATCH", {
                        availability: e.target.value,
                      }),
                    )
                  }
                >
                  {["OPEN", "PAUSED", "CLOSED"].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid gap-3 my-5">
              {visits
                .filter(active)
                .sort((a, b) => a.id - b.id)
                .map(row)}
              {!visits.some(active) && <p>No active tickets.</p>}
            </div>
            <details>
              <summary>Visit history</summary>
              {visits.filter((v) => !active(v)).map(row)}
            </details>
          </>
        )}
        <footer>
          <span>
            NextChair · Kigali
            <br />
            Illustrative photography via Pexels
          </span>{" "}
          <a href="/docs/">API documentation ↗</a>
        </footer>
      </main>
      <dialog ref={dialog} onCancel={() => setModal("")}>
        {modal && (
          <img
            className="dialogimg"
            src={
              ["Sign in", "Register"].includes(modal)
                ? "/photos/7697396.jpg"
                : photo(p)
            }
            alt=""
          />
        )}
        <div className="flex justify-between">
          <h2>{modal === "Book" ? p?.full_name : modal}</h2>
          <button
            className="plain"
            aria-label="Close"
            onClick={() => setModal("")}
          >
            <X />
          </button>
        </div>
        <form onSubmit={submit} key={modal}>
          {modal === "Register" || modal === "Sign in" ? (
            <>
              {modal === "Register" && (
                <input
                  required
                  name="full_name"
                  placeholder="Full name"
                  minLength="2"
                />
              )}
              <input
                required
                type="email"
                name="email"
                placeholder="Email address"
              />
              <input
                required
                type="password"
                minLength="10"
                name="password"
                placeholder="Password · 10+ characters"
              />
              <button disabled={busy}>{modal}</button>
              <button
                type="button"
                className="plain"
                onClick={() =>
                  setModal(modal === "Register" ? "Sign in" : "Register")
                }
              >
                {modal === "Register" ? "Back to sign in" : "Create an account"}
              </button>
            </>
          ) : (
            p && (
              <>
                {p.offers.map((o) => (
                  <button
                    type="button"
                    key={o.service_id}
                    className={sid === o.service_id ? "" : "light"}
                    onClick={() => setSid(o.service_id)}
                  >
                    {o.name} · {o.duration_min} min · {money(o.price_rwf)}
                  </button>
                ))}
                {modal === "Walk-in" ? (
                  <>
                    <input
                      required
                      name="guest_name"
                      placeholder="Guest name"
                    />
                    <button disabled={busy}>Add walk-in</button>
                  </>
                ) : !user ? (
                  <button type="button" onClick={() => setModal("Sign in")}>
                    Sign in to continue
                  </button>
                ) : (
                  <>
                    {modal === "Book" ? (
                      <>
                        <button disabled={busy}>
                          <Ticket /> Join queue
                        </button>
                        <button
                          type="button"
                          className="light"
                          onClick={() => setModal("Appointment")}
                        >
                          <CalendarDays /> Book a time
                        </button>
                      </>
                    ) : (
                      <>
                        <label>
                          Start time in Kigali (CAT)
                          <input
                            type="datetime-local"
                            required
                            name="scheduled_start"
                          />
                        </label>
                        <button disabled={busy}>Book appointment</button>
                      </>
                    )}
                  </>
                )}
              </>
            )
          )}
          {msg && <aside role="alert">{msg}</aside>}
        </form>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
