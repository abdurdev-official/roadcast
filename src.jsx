import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@fontsource-variable/inter";
import {
  Truck,
  Route,
  ShieldCheck,
  ArrowUpDown,
  MapPin,
  LocateFixed,
  CloudSun,
  Play,
  Pause,
  Plus,
  Minus,
  Scan,
  ChevronRight,
  X,
  Clock3,
  LoaderCircle,
  BookOpen,
} from "lucide-react";
import example from "./example.json";
import "./style.css";

const levels = ["Low", "Moderate", "High", "Severe", "No Travel"];
const colors = ["#10996e", "#e7a212", "#ef681d", "#e43845", "#831e72"];
const inks = ["#2364e9", "#7454cb", "#53687c"];
const letters = "ABC";
const fmt = (t) =>
  new Date(t * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const duration = (t) =>
  Math.floor(Math.round(t / 60) / 60) + "h " + (Math.round(t / 60) % 60) + "m";
const local = (d) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
const initial = new Date(Math.ceil(Date.now() / 3600000 + 1) * 3600000);
const shift = Math.floor(Date.now() / 3600000) * 3600 - example.base;
example.base += shift;
example.departure += shift;
for (const r of example.routes) for (const p of r.points) p.eta += shift;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function Risk({ level }) {
  return (
    <span className="risk" style={{ "--risk": colors[level] }}>
      <i />
      {levels[level]}
    </span>
  );
}
function Checkpoint({ p }) {
  return (
    <>
      <b>Mile {+p.mile.toFixed(1)}</b> <Risk level={p.level} />
      <div>ETA {fmt(p.eta)}</div>
      <div>
        Wind {p.conditions[0]} mph · Rain {p.conditions[1]} in/h · Snow{" "}
        {p.conditions[2]} in/h
      </div>
    </>
  );
}
function Atlas({ trip, active, choose, inspect }) {
  const el = useRef(),
    map = useRef(),
    layer = useRef(),
    fit = useRef(),
    [hour, setHour] = useState(0),
    [playing, play] = useState(false),
    [heat, toggle] = useState(true);
  useEffect(() => {
    const m = (map.current = L.map(el.current, {
      zoomControl: false,
      zoomSnap: 0.1,
      preferCanvas: true,
    }));
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    const pane = m.createPane("weather");
    pane.style.zIndex = 350;
    pane.style.pointerEvents = "none";
    layer.current = L.layerGroup().addTo(m);
    const resize = new ResizeObserver(() => {
      m.invalidateSize();
      fit.current?.();
    });
    resize.observe(el.current);
    return () => {
      resize.disconnect();
      m.remove();
    };
  }, []);
  useEffect(() => {
    setHour(0);
    play(false);
    fit.current = () =>
      map.current.fitBounds(
        trip.routes.flatMap((r) => r.line),
        {
          paddingTopLeft: [65, 115],
          paddingBottomRight: [65, 185],
          animate: false,
        },
      );
    fit.current();
  }, [trip]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setHour((h) => (h + 1) % 49), 600);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => {
    const m = map.current,
      group = layer.current;
    group.clearLayers();
    const marker = (pos, html, cls) =>
      L.marker(pos, {
        icon: L.divIcon({ className: cls, html, iconSize: [0, 0] }),
      }).addTo(group);
    const routes = trip.routes;
    const order = routes
      .map((_, i) => i)
      .sort((a, b) => (a === active) - (b === active));
    for (const i of order) {
      const r = routes[i],
        on = i === active;
      L.polyline(r.line, {
        color: "white",
        weight: on ? 9 : 7,
        interactive: false,
      }).addTo(group);
      L.polyline(r.line, {
        color: inks[i],
        weight: on ? 5.5 : 4,
        opacity: on ? 1 : 0.85,
      })
        .addTo(group)
        .on("click", () => choose(i));
      for (const p of r.points.slice(1, -1)) {
        const dot = L.circleMarker(p.pos, {
          radius: on ? 6 : 4.5,
          color: "#fff",
          weight: 2,
          fillColor: colors[p.level],
          fillOpacity: 1,
        }).addTo(group);
        dot.bindTooltip(
          "<b>Route " +
            letters[i] +
            " · " +
            p.mile +
            " mi · " +
            levels[p.level] +
            "</b><br>ETA " +
            fmt(p.eta) +
            "<br>Wind " +
            p.conditions[0] +
            " mph · Rain " +
            p.conditions[1] +
            " in/h<br>Snow " +
            p.conditions[2] +
            " in/h",
        );
        dot.on("click", () => {
          choose(i);
          dot.openTooltip();
        });
      }
      const p =
        r.points[Math.floor((r.points.length - 1) * [0.43, 0.62, 0.7][i])];
      marker(
        p.pos,
        '<span style="--ink:' +
          inks[i] +
          '"><b>' +
          letters[i] +
          "</b>" +
          duration(r.duration) +
          "</span>",
        "tag tag" + i,
      ).on("click", () => {
        choose(i);
        inspect("details");
      });
    }
    const pts = routes[active].points;
    for (const [point, title] of [
      [pts[0], trip.origin],
      [pts.at(-1), trip.destination],
    ]) {
      const node = document.createElement("div");
      node.textContent = title.split(",")[0];
      marker(point.pos, node, "place").bindTooltip(
        fmt(point.eta) + " · " + levels[point.level],
      );
    }
  }, [trip, active]);
  useEffect(() => {
    if (!heat) return;
    const m = map.current,
      canvas = L.DomUtil.create("canvas", "heat", m.getPane("weather"));
    const paint = () => {
      const size = m.getSize();
      canvas.width = size.x;
      canvas.height = size.y;
      L.DomUtil.setPosition(canvas, m.containerPointToLayerPoint([0, 0]));
      const ctx = canvas.getContext("2d");
      const rad = Math.min(
        140,
        Math.max(50, trip.spacing * 2 ** (m.getZoom() - 5.6)),
      );
      for (const p of trip.routes
        .flatMap((r) => r.points)
        .sort((a, b) => a.heat[hour] - b.heat[hour])) {
        const { x, y } = m.latLngToContainerPoint(p.pos),
          g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(
          0,
          colors[p.heat[hour]] + (trip.spacing === 10 ? "32" : "63"),
        );
        g.addColorStop(1, colors[p.heat[hour]] + "00");
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    };
    paint();
    m.on("moveend resize zoomend", paint);
    return () => {
      m.off("moveend resize zoomend", paint);
      canvas.remove();
    };
  }, [trip, hour, heat]);
  return (
    <main>
      <div ref={el} className="map" />
      <div className="legend float">
        {levels.map((l, i) => (
          <Risk key={l} level={i} />
        ))}
      </div>
      <div className="controls float">
        {[
          [Plus, "Zoom in", () => map.current.zoomIn()],
          [Minus, "Zoom out", () => map.current.zoomOut()],
          [Scan, "Fit routes", () => fit.current()],
        ].map(([Icon, title, fn]) => (
          <button key={title} aria-label={title} onClick={fn}>
            <Icon size={19} />
          </button>
        ))}
      </div>
      <div className="forecast float">
        <div className="row">
          <CloudSun color="#245edb" size={21} />
          <strong>Weather heatmap</strong>
          <button
            role="switch"
            aria-label="Weather heatmap"
            aria-checked={heat}
            className="switch"
            onClick={() => {
              toggle(!heat);
              play(false);
            }}
          />
          <span className="right">{fmt(trip.base + hour * 3600)}</span>
        </div>
        {heat && (
          <div className="time">
            <button
              aria-label={playing ? "Pause" : "Play"}
              onClick={() => play(!playing)}
            >
              {playing ? (
                <Pause size={15} />
              ) : (
                <Play fill="currentColor" size={15} />
              )}
            </button>
            <div>
              <input
                aria-label="Forecast hour"
                type="range"
                min="0"
                max="48"
                value={hour}
                onChange={(e) => {
                  play(false);
                  setHour(+e.target.value);
                }}
              />
              <div className="ticks">
                {[0, 12, 24, 36, 48].map((n) => (
                  <span key={n}>
                    {n ? "+" + n + "h" : trip.demo ? "Start" : "Now"}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
function App() {
  const [trip, setTrip] = useState(example),
    [active, choose] = useState(0),
    [modal, inspect] = useState(""),
    [loading, busy] = useState(false),
    [error, fail] = useState("");
  const [form, set] = useState({
    origin: "Chicago, IL",
    destination: "Detroit, MI",
    departure: local(initial),
    load: 32000,
    spacing: 25,
  });
  const field = (k) => ({
    value: form[k],
    required: true,
    onChange: (e) => set({ ...form, [k]: e.target.value }),
  });
  const r = trip.routes[active];
  async function submit(e) {
    e.preventDefault();
    busy(true);
    fail("");
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          departure: new Date(form.departure).toISOString(),
          load: +form.load,
        }),
        signal: AbortSignal.timeout(35000),
      });
      const data = await res.json();
      if (!data.routes?.length) throw Error(data.error || "No routes found.");
      setTrip(data);
      choose(0);
    } catch (err) {
      fail(
        (err instanceof SyntaxError
          ? "Provider unavailable. Try again."
          : err.message) + " Previous results shown.",
      );
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <header>
        <div className="brand">
          <Truck size={24} />
        </div>
        Roadcast
        <span className="divider" />
        <span className="nav">
          <Route size={17} />
          Route planner
        </span>
        <button onClick={() => inspect("guide")}>
          <BookOpen size={17} />
          Risk guide
        </button>
      </header>
      <section>
        <aside>
          <form onSubmit={submit}>
            <h2>Trip details</h2>
            <div className="locations">
              <label>
                <LocateFixed color="#2966ec" />
                Origin
                <input aria-label="Origin" {...field("origin")} />
              </label>
              <label>
                <MapPin color="#e34b47" />
                Destination
                <input aria-label="Destination" {...field("destination")} />
              </label>
              <button
                type="button"
                aria-label="Swap locations"
                onClick={() =>
                  set({
                    ...form,
                    origin: form.destination,
                    destination: form.origin,
                  })
                }
              >
                <ArrowUpDown size={16} />
              </button>
            </div>
            <div className="pair">
              <label>
                Departure
                <input type="datetime-local" {...field("departure")} />
              </label>
              <label>
                Load (lb)
                <input type="number" min="0" max="1000000" {...field("load")} />
              </label>
            </div>
            <div className="row spacing">
              Checkpoints
              {[10, 25, 50].map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-pressed={form.spacing === n}
                  onClick={() => set({ ...form, spacing: n })}
                >
                  {n} mi
                </button>
              ))}
            </div>
            <button className="primary" disabled={loading}>
              {loading ? (
                <LoaderCircle className="spin" />
              ) : (
                <Route size={18} />
              )}
              {loading ? "Checking forecasts…" : "Compare routes"}
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
          <article>
            <div className="row">
              <h2>Route options</h2>
              <span className="status">
                {trip.demo ? "Sample trip" : "Forecast at ETA"}
              </span>
            </div>
            <small>
              {trip.origin.split(",")[0]} → {trip.destination.split(",")[0]} ·{" "}
              {trip.load.toLocaleString()} lb · {trip.spacing} mi
            </small>
            {trip.demo && (
              <p className="hint">
                Illustrative weather. Compare routes for a live forecast.
              </p>
            )}
            {trip.routes.length < 3 && (
              <p>Only {trip.routes.length} distinct route(s) available.</p>
            )}
            {trip.routes[0].peak === 4 && (
              <p role="alert">No travel recommended on any route.</p>
            )}
            {trip.routes.map((a, i) => (
              <div
                key={i}
                className={"card " + (i === active ? "selected" : "")}
                style={{ "--ink": inks[i] }}
              >
                <button className="cardbody" onClick={() => choose(i)}>
                  <div className="row">
                    <b className="letter">{letters[i]}</b>
                    <strong>{a.name}</strong>
                    {i === 0 && a.peak < 4 && (
                      <em>
                        <ShieldCheck size={13} />
                        Recommended
                      </em>
                    )}
                  </div>
                  <div className="row stats">
                    <Clock3 size={14} />
                    {duration(a.duration)}
                    <span>·</span>
                    {Math.round(a.miles)} mi
                    <Risk level={a.peak} />
                  </div>
                  <div className="bar">
                    {a.totals.map((m, j) => (
                      <div
                        key={j}
                        style={{
                          width: (m / a.miles) * 100 + "%",
                          background: colors[j],
                        }}
                      />
                    ))}
                  </div>
                </button>
                <button
                  className="detail"
                  aria-label={"Route " + letters[i] + " details"}
                  onClick={() => {
                    choose(i);
                    inspect("details");
                  }}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            ))}
            <small>
              Times in {zone.replaceAll("_", " ")} · General driving routes
            </small>
          </article>
        </aside>
        <Atlas {...{ trip, active, choose, inspect }} />
      </section>
      {modal && (
        <dialog
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onCancel={() => inspect("")}
        >
          <button
            className="close"
            aria-label="Close"
            onClick={() => inspect("")}
          >
            <X />
          </button>
          {modal === "guide" ? (
            <>
              <h2>Weather risk guide</h2>
              <p>
                The highest of wind, rain and snow determines checkpoint risk.
                Each interval uses the worse of its two endpoints.
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Risk</th>
                    <th>Wind mph</th>
                    <th>Rain in/h</th>
                    <th>Snow in/h</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["<25", "<0.10", "<0.5"],
                    ["25–<35", "0.10–<0.25", "0.5–<1"],
                    ["35–<45", "0.25–<0.50", "1–<2"],
                    ["45–<55", "0.50–1", "2–3"],
                    ["≥55", ">1", ">3"],
                  ].map((row, i) => (
                    <tr key={i}>
                      <td>
                        <Risk level={i} />
                      </td>
                      {row.map((x) => (
                        <td key={x}>{x}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3>Load adjustments</h3>
              <p>
                Above 30,000 lb, winds from 45 mph mean No Travel. Above 40,000
                lb, winds from 35 to under 45 mph mean Severe.
              </p>
              <h3>How routes are ranked</h3>
              <p>
                No Travel disqualifies a route. We minimize Severe miles, then
                High miles, then average risk per mile, then driving time.
              </p>
              <p>
                The heatmap shows the selected hour across the corridor. Dots
                reflect estimated arrivals. Times use {zone}. Enter a US city
                and state or ZIP code.
              </p>
              <p>
                OSRM driving routes do not check truck clearances, restrictions,
                rest breaks or traffic. Verify conditions before dispatch.
                Weather and geocoding by Open-Meteo.
              </p>
            </>
          ) : (
            <>
              <h2>
                Route {letters[active]} · {r.name}
              </h2>
              <p>
                {trip.demo ? "Sample trip · " : ""}
                {trip.origin} → {trip.destination}
                <br />
                {fmt(trip.departure)} → {fmt(r.points.at(-1).eta)}
                <br />
                {duration(r.duration)} · {r.miles.toFixed(1)} mi · Average risk{" "}
                {r.average.toFixed(2)}/4
              </p>
              {r.totals.map((v, i) => (
                <div key={i} className="row total">
                  <Risk level={i} />
                  <b>{v.toFixed(1)} mi</b>
                </div>
              ))}
              <h3>
                {r.points.length} checkpoints · {zone}
              </h3>
              {r.points.map((p) => (
                <div className="point" key={p.mile}>
                  <Checkpoint p={p} />
                </div>
              ))}
            </>
          )}
        </dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
