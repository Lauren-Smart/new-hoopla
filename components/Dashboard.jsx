"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import SmartIcon from "./SmartIcon";
import { SALES_TEAM, PERFORMANCE_TEAM, FY_START } from "../lib/rosters";
import { CSS } from "./styles";

const STATE_POLL_MS = 15000;     // check for new celebration events every 15 s
const SYNC_MS = 5 * 60 * 1000;   // HubSpot safety-net sync every 5 min
const SCREEN_ROTATE_MS = 10000;  // rotate screens every 20 s
const CELEBRATION_MS = 14000;
const DRUMROLL_MS = 2800;         // deal sound opens with a drumroll; the reveal lands on the cymbal crash
const HEARTBEAT_MS = 2 * 60 * 1000; // tell the server this screen is alive every 2 min
const MAX_CATCH_UP = 8;            // most missed celebrations to replay in one go
const BRAND_CONFETTI = ["#B91982", "#B41E1E", "#FA7855", "#FAB419", "#82E196", "#46C1BE", "#6EC8F5", "#FFFFFF"];

// ── helpers ─────────────────────────────────────────────────
function fmtMoney(n) {
  if (n >= 1_000_000) return `A$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `A$${Math.round(n / 1_000)}K`;
  return `A$${Math.round(n).toLocaleString()}`;
}
const fmtMoneyFull = (n) => `A$${Math.round(n).toLocaleString("en-AU")}`;
// Planner emails arrive with subjects like "P2250 - KFC - Mansfield is now
// complete and handed over!". Strip that tail so the screen wording reads cleanly.
const cleanProject = (p) =>
  String(p || "").replace(/\s*(is\s+)?now\s+complete(d)?\s+and\s+handed\s+over!?\s*$/i, "").trim();
function fmtDate(d) {
  if (!d) return "";
  try { return new Date(d + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" }); }
  catch { return d; }
}
const sydneyTime = () =>
  new Date().toLocaleTimeString("en-AU", { timeZone: "Australia/Sydney", hour: "2-digit", minute: "2-digit" });

function buildBoard(deals, roster) {
  const totals = {};
  Object.keys(roster).forEach((id) => (totals[id] = { name: roster[id], total: 0, count: 0 }));
  deals.forEach((d) => {
    if (roster[d.ownerId]) {
      totals[d.ownerId].total += Number(d.amount) || 0;
      totals[d.ownerId].count += 1;
    }
  });
  return Object.values(totals).sort((a, b) => b.total - a.total);
}

// ── celebration bits ────────────────────────────────────────
function Confetti() {
  const pieces = useRef(
    Array.from({ length: 130 }, (_, i) => ({
      id: i, left: Math.random() * 100, delay: Math.random() * 2.2,
      duration: 3.2 + Math.random() * 2.6, size: 7 + Math.random() * 9,
      color: BRAND_CONFETTI[i % BRAND_CONFETTI.length],
      tilt: Math.random() * 360, drift: (Math.random() - 0.5) * 180,
    }))
  );
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {pieces.current.map((p) => (
        <span key={p.id} style={{
          position: "absolute", top: "-4%", left: `${p.left}%`,
          width: p.size, height: p.size * 0.5, background: p.color,
          transform: `rotate(${p.tilt}deg)`,
          animation: `sw-fall ${p.duration}s linear ${p.delay}s infinite`,
          "--drift": `${p.drift}px`,
        }} />
      ))}
    </div>
  );
}

function Celebration({ event, onDone }) {
  // Keep the latest onDone in a ref so the timer is NOT restarted every
  // time the dashboard re-renders (it re-renders every 5 s when it polls,
  // which previously kept resetting the 14 s timer forever).
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const isDeal = event.kind === "deal";
  // Deals start with a drumroll build-up, then reveal on the crash.
  const [revealed, setRevealed] = useState(!isDeal);
  useEffect(() => {
    const lead = isDeal ? DRUMROLL_MS : 0;
    const r = setTimeout(() => setRevealed(true), lead);
    const t = setTimeout(() => doneRef.current(), CELEBRATION_MS + lead);
    return () => { clearTimeout(r); clearTimeout(t); };
  }, [event]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!revealed) {
    return (
      <div className="sw-celebration">
        <div className="sw-celebration-inner sw-drumroll">
          <div className="sw-celebration-icon"><SmartIcon size={140} mono spin /></div>
          <div className="sw-eyebrow">{event.test ? "Test run" : "Incoming"}</div>
          <h1 className="sw-headline">Drumroll please</h1>
        </div>
      </div>
    );
  }
  return (
    <div className="sw-celebration">
      <Confetti />
      <div className="sw-celebration-inner">
        <div className="sw-celebration-icon"><SmartIcon size={110} mono spin /></div>
        {isDeal ? (
          <>
            <div className="sw-eyebrow">{event.test ? "Test run" : event.team === "performance" ? "Service contract won" : "Project sold"}</div>
            <h1 className="sw-headline">Deal Closed</h1>
            <p className="sw-dealname">{event.dealname}</p>
            {!event.test && <div className="sw-amount">{fmtMoneyFull(event.amount)}</div>}
            <p className="sw-credit">Congratulations <strong>{event.owner}</strong></p>
          </>
        ) : (
          <>
            <div className="sw-eyebrow">Project delivered</div>
            <h1 className="sw-headline">Great News</h1>
            <p className="sw-delivery-msg">
              <strong>{cleanProject(event.project)}</strong> has now been completed and handed over to
              Performance. Well done to the team on delivering another successful project!
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// ── screens ─────────────────────────────────────────────────
function Board({ title, subtitle, rows, accent, total }) {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return (
    <section className="sw-board" style={{ "--accent": accent }}>
      <header className="sw-board-head">
        <div>
          <div className="sw-board-eyebrow">{subtitle}</div>
          <h2>{title}</h2>
        </div>
        <div className="sw-board-total"><span>{fmtMoney(total)}</span><small>FYTD</small></div>
      </header>
      <ol className="sw-rows">
        {rows.map((r, i) => (
          <li key={r.name} className="sw-row">
            <span className={`sw-rank ${i === 0 && r.total > 0 ? "sw-rank-top" : ""}`}>{i + 1}</span>
            <div className="sw-row-body">
              <div className="sw-row-line">
                <span className="sw-name">{r.name}</span>
                <span className="sw-val">
                  {r.total > 0 ? fmtMoney(r.total) : "—"}
                  {r.count > 0 && <em> · {r.count} {r.count === 1 ? "win" : "wins"}</em>}
                </span>
              </div>
              <div className="sw-bar"><div className="sw-bar-fill" style={{ width: `${(r.total / max) * 100}%` }} /></div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SalesScreen({ deals }) {
  const salesRows = buildBoard(deals, SALES_TEAM);
  const perfRows = buildBoard(deals, PERFORMANCE_TEAM);
  return (
    <main className="sw-main sw-sales">
      <header className="sw-screen-head">
        <div className="sw-board-eyebrow">Sales Leaderboards · FYTD</div>
        <h2>The Wins Board</h2>
      </header>
      <div className="sw-two-col">
        <Board title="Project Sales" subtitle="Solar · Storage · EV Projects"
          rows={salesRows} accent="#FAB419" total={salesRows.reduce((s, r) => s + r.total, 0)} />
        <Board title="Performance" subtitle="Service Contracts · Asset Care"
          rows={perfRows} accent="#46C1BE" total={perfRows.reduce((s, r) => s + r.total, 0)} />
      </div>
    </main>
  );
}

function ProjectsScreen({ deliveries }) {
  const fytd = deliveries.filter((d) => !d.date || d.date >= FY_START);
  return (
    <main className="sw-main sw-projects">
      <header className="sw-screen-head">
        <div className="sw-board-eyebrow">Delivery</div>
        <h2>Projects Delivered</h2>
      </header>
      <div className="sw-projects-body">
        <div className="sw-tally">
          <div className="sw-board-eyebrow">FYTD tally</div>
          <div className="sw-tally-number">{fytd.length}</div>
          <div className="sw-tally-sub">handed over to Performance</div>
        </div>
        <div className="sw-delivery-list">
          <div className="sw-board-eyebrow">Most recent</div>
          {fytd.length === 0 && <p className="sw-empty">The first delivery of the financial year is coming soon…</p>}
          <ul>
            {fytd.slice(0, 8).map((d, i) => (
              <li key={`${d.project}-${i}`}>
                <span className="sw-delivery-name">{cleanProject(d.project)}</span>
                <span className="sw-delivery-date">{fmtDate(d.date)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </main>
  );
}

function AnnouncementsScreen() { return null; } // replaced by ThisMonthScreen (kept as safe stub)

// Small decorative confetti flecks that DON'T animate — just a festive garnish.
function ConfettiFlecks({ count = 14 }) {
  const flecks = useRef(
    Array.from({ length: count }, (_, i) => ({
      id: i, x: Math.random() * 100, y: Math.random() * 100,
      size: 5 + Math.random() * 8, tilt: Math.random() * 360,
      color: BRAND_CONFETTI[i % BRAND_CONFETTI.length],
      opacity: 0.35 + Math.random() * 0.45,
    }))
  );
  return (
    <div className="sw-flecks" aria-hidden="true">
      {flecks.current.map((f) => (
        <span key={f.id} style={{
          left: `${f.x}%`, top: `${f.y}%`,
          width: f.size, height: f.size * 0.5,
          background: f.color, transform: `rotate(${f.tilt}deg)`,
          opacity: f.opacity,
        }} />
      ))}
    </div>
  );
}

// Tiny brand pinwheel used as a bullet on the This Month screen.
function MiniPinwheel({ color = "#FAB419" }) {
  return (
    <svg viewBox="-50 -50 100 100" width={16} height={16} aria-hidden="true">
      {[0,1,2,3,4,5,6,7].map((i) => (
        <path key={i} d="M -8,-46 L 12,-41 L 8,-17 L -12,-22 Z"
          fill={color} transform={`rotate(${i * 45})`} opacity={0.85} />
      ))}
    </svg>
  );
}

function ThisMonthScreen({ birthdays, anniversaries, announcements }) {
  const isEmpty = !birthdays.length && !anniversaries.length && !announcements.length;
  return (
    <main className="sw-main sw-thismonth">
      <ConfettiFlecks />
      <header className="sw-thismonth-head sw-screen-head">
        <div className="sw-board-eyebrow">Team news</div>
        <h2>This Month at Smart</h2>
      </header>

      {isEmpty ? (
        <p className="sw-empty">Nothing to report yet this month — post something at /admin.</p>
      ) : (
        <div className="sw-thismonth-grid">
          <section className="sw-tm-panel" style={{ "--accent": "#B91982" }}>
            <div className="sw-tm-panel-head">
              <MiniPinwheel color="#B91982" />
              <h3>Birthdays</h3>
            </div>
            {birthdays.length === 0 ? (
              <p className="sw-tm-empty">No birthdays this month.</p>
            ) : (
              <ul>
                {birthdays.map((p, i) => (
                  <li key={`b-${i}`} className={p.isToday ? "sw-today" : ""}>
                    <span className="sw-tm-name">
                      {p.name}
                      {p.isToday && <em className="sw-today-tag">Today!</em>}
                    </span>
                    <span className="sw-tm-detail">
                      {fmtDate(`2026-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="sw-tm-panel" style={{ "--accent": "#FA7855" }}>
            <div className="sw-tm-panel-head">
              <MiniPinwheel color="#FA7855" />
              <h3>Anniversaries</h3>
            </div>
            {anniversaries.length === 0 ? (
              <p className="sw-tm-empty">No anniversaries this month.</p>
            ) : (
              <ul>
                {anniversaries.map((p, i) => (
                  <li key={`a-${i}`} className={p.isToday ? "sw-today" : ""}>
                    <span className="sw-tm-name">
                      {p.name}
                      {p.isToday && <em className="sw-today-tag">Today!</em>}
                    </span>
                    <span className="sw-tm-detail">{p.years} {p.years === 1 ? "year" : "years"}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="sw-tm-panel sw-tm-panel-wide" style={{ "--accent": "#6EC8F5" }}>
            <div className="sw-tm-panel-head">
              <MiniPinwheel color="#6EC8F5" />
              <h3>Announcements</h3>
            </div>
            {announcements.length === 0 ? (
              <p className="sw-tm-empty">No announcements posted.</p>
            ) : (
              <ul>
                {announcements.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <span className="sw-tm-msg">{a.message}</span>
                    {a.date && <span className="sw-tm-detail">{fmtDate(a.date)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function SmartZeroScreen({ smartZero }) {
  const { stages = [], sold = 0, goal = 250000 } = smartZero || {};
  const pctToGoal = Math.min(100, (sold / goal) * 100);
  const maxStageDollars = Math.max(...stages.map((s) => s.dollars), 1);
  const totalInFunnel = stages.reduce((s, x) => s + x.dollars, 0);
  const totalDeals = stages.reduce((s, x) => s + x.count, 0);

  return (
    <main className="sw-main sw-zero">
      <header className="sw-zero-head sw-screen-head">
        <div className="sw-board-eyebrow">Pipeline</div>
        <h2>Smart Zero</h2>
      </header>
      <div className="sw-zero-goal">
        <div className="sw-board-eyebrow">Sold toward $250K</div>
        <div className="sw-zero-goal-number">{fmtMoney(sold)}</div>
        <div className="sw-zero-goal-of">of {fmtMoney(goal)}</div>
        <div className="sw-zero-goal-bar">
          <div className="sw-zero-goal-fill" style={{ width: `${pctToGoal}%` }} />
        </div>
        <div className="sw-zero-goal-pct">{pctToGoal.toFixed(0)}% of goal</div>
        <div className="sw-zero-summary">
          <div>
            <span className="sw-zero-summary-n">{totalDeals}</span>
            <span className="sw-zero-summary-l">deals in play</span>
          </div>
          <div>
            <span className="sw-zero-summary-n">{fmtMoney(totalInFunnel)}</span>
            <span className="sw-zero-summary-l">pipeline value</span>
          </div>
        </div>
      </div>

      <div className="sw-zero-funnel">
        <div className="sw-board-eyebrow">Pipeline stages</div>
        <ul>
          {stages.map((s, i) => {
            const width = (s.dollars / maxStageDollars) * 100;
            return (
              <li key={s.id}>
                <div className="sw-zero-stage-head">
                  <span className="sw-zero-stage-name">{s.name}</span>
                  <span className="sw-zero-stage-nums">
                    {s.count} {s.count === 1 ? "deal" : "deals"} · {fmtMoney(s.dollars)}
                  </span>
                </div>
                <div className="sw-zero-bar">
                  <div className="sw-zero-bar-fill" style={{
                    width: `${Math.max(width, s.dollars > 0 ? 4 : 0)}%`,
                    opacity: 0.55 + (i * 0.15),
                  }} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}

function GpScreen({ gp }) {
  const { avgPercent = 0, goalPercent = 20, dealsCounted = 0, totalDollars = 0 } = gp || {};
  const displayPercent = avgPercent * 100;
  const onTarget = displayPercent >= goalPercent;
  const gap = displayPercent - goalPercent;
  return (
    <main className="sw-main sw-gp">
      <header className="sw-screen-head">
        <div className="sw-board-eyebrow">Performance</div>
        <h2>GP Margin Watch</h2>
      </header>
      <div className="sw-gp-inner">
        <div className="sw-board-eyebrow">Average gross margin · FYTD</div>
        <div className={`sw-gp-number ${onTarget ? "sw-gp-on" : "sw-gp-off"}`}>
          {(avgPercent * 100).toFixed(1)}<span className="sw-gp-percent">%</span>
        </div>
        <div className="sw-gp-target">
          Target <strong>{goalPercent}%</strong>
          {dealsCounted > 0 && (
            <span className="sw-gp-gap">
              {onTarget ? "▲" : "▼"} {Math.abs(gap).toFixed(1)} pts {onTarget ? "above" : "below"} target
            </span>
          )}
        </div>
        <div className="sw-gp-basis">
          Weighted across {dealsCounted} closed-won {dealsCounted === 1 ? "deal" : "deals"}
          {totalDollars > 0 && ` (${fmtMoney(totalDollars)})`}
        </div>
      </div>
    </main>
  );
}



// Styles for the Forecast Deals screen (brand colours from the 2026 guideline).
// Sizes use vh so the cards always fit on the TV, whatever its resolution.
const FORECAST_CSS = `
.sw-forecast { display: flex; flex-direction: column; min-height: 0; }
.sw-forecast-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; }
.sw-forecast-total { text-align: right; }
.sw-forecast-total-n {
  font-family: 'Barlow', sans-serif; font-weight: 300; line-height: 1;
  font-size: clamp(34px, 6vh, 72px); color: #FAB419; letter-spacing: 0.02em;
}
.sw-forecast-total-l {
  font-family: 'Overpass', sans-serif; font-weight: 800; font-size: clamp(11px, 1.4vh, 15px);
  letter-spacing: 0.24em; text-transform: uppercase; color: #6EC8F5; margin-top: 6px;
}
.sw-forecast-grid {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2.2vh 22px; margin-top: 2.6vh; align-content: start;
}
.sw-forecast-card {
  background: rgba(250,250,252,0.06); border-top: 3px solid #82E196;
  border-radius: 0 0 12px 12px; padding: 2vh 22px 2.2vh;
  display: flex; flex-direction: column; gap: 1.2vh;
  height: 28vh; min-height: 0; overflow: hidden; box-sizing: border-box;
}
.sw-forecast-name {
  font-family: 'Barlow', sans-serif; font-weight: 400; color: #FFFFFF;
  font-size: clamp(15px, 2.5vh, 30px); line-height: 1.25; letter-spacing: 0.01em;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
}
.sw-forecast-amount {
  font-family: 'Barlow', sans-serif; font-weight: 300; line-height: 1;
  font-size: clamp(24px, 4.2vh, 48px); color: #FAB419; margin-top: auto;
}
.sw-forecast-meta {
  display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  font-family: 'Overpass', sans-serif; font-weight: 600; font-size: clamp(11px, 1.5vh, 17px);
  color: #9DD9F7;
}
.sw-forecast-meta strong { color: #FAFAFC; font-weight: 800; }
`;
const FORECAST_PER_SLIDE = 8; // 4 across, 2 down; more deals spill onto extra slides

function ForecastScreen({ forecast, page = 0, pages = 1 }) {
  const total = forecast.reduce((s, d) => s + (Number(d.amount) || 0), 0);
  const shown = forecast.slice(page * FORECAST_PER_SLIDE, (page + 1) * FORECAST_PER_SLIDE);
  return (
    <main className="sw-main sw-forecast">
      <style dangerouslySetInnerHTML={{ __html: FORECAST_CSS }} />
      <div className="sw-forecast-top">
        <header className="sw-screen-head">
          <div className="sw-board-eyebrow">
            Sales Pipeline · Forecast stage{pages > 1 ? ` · ${page + 1} of ${pages}` : ""}
          </div>
          <h2>Forecast Deals</h2>
        </header>
        <div className="sw-forecast-total">
          <div className="sw-forecast-total-n">{fmtMoney(total)}</div>
          <div className="sw-forecast-total-l">{forecast.length} {forecast.length === 1 ? "deal" : "deals"} in forecast</div>
        </div>
      </div>
      <div className="sw-forecast-grid">
        {shown.map((d) => (
          <article key={d.id} className="sw-forecast-card">
            <div className="sw-forecast-name">{d.dealname}</div>
            <div className="sw-forecast-amount">{fmtMoneyFull(d.amount)}</div>
            <div className="sw-forecast-meta">
              <span><strong>{d.owner}</strong></span>
              <span>Closing {fmtDate(d.closedate) || "TBC"}</span>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

function CelebrantsScreen() { return null; } // replaced by ThisMonthScreen (kept as safe stub)

function PhotosScreen({ photos, tick }) {
  if (!photos.length) return null;
  const photo = photos[tick % photos.length];
  return (
    <main className="sw-main sw-photos">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt="" className="sw-photo" />
    </main>
  );
}


// ── Marketing screens ───────────────────────────────────────
function TrendArrow({ change, isPositiveBetter = true, isPercentPoints = false }) {
  if (change == null) return null;
  const up = change >= 0;
  const good = up === isPositiveBetter;
  const cls = `sw-mkt-trend ${good ? "sw-mkt-up" : "sw-mkt-down"}`;
  const sign = up ? "▲" : "▼";
  const magnitude = Math.abs(change);
  const suffix = isPercentPoints ? "pts" : "%";
  return <span className={cls}>{sign} {magnitude.toFixed(magnitude >= 100 ? 0 : 1)}{suffix}</span>;
}

function MktCard({ label, value, unit = "", change, isPositiveBetter = true, isPercentPoints = false, comingSoon = false }) {
  const display = comingSoon
    ? "Coming soon"
    : value == null
    ? "—"
    : unit === "%" ? `${Number(value).toFixed(1)}${unit}`
    : unit === "$" ? fmtMoney(Number(value))
    : typeof value === "number" ? Math.round(value).toLocaleString("en-AU")
    : value;
  return (
    <div className={`sw-mkt-card${comingSoon ? " sw-mkt-card-soon" : ""}`}>
      <div className="sw-mkt-label">{label}</div>
      <div className="sw-mkt-value">{display}</div>
      {!comingSoon && <TrendArrow change={change} isPositiveBetter={isPositiveBetter} isPercentPoints={isPercentPoints} />}
    </div>
  );
}

function MarketingLeadsScreen({ marketing }) {
  const m = marketing || {};
  const sold = m.leads?.sold ?? 0;
  const goal = m.leads?.goal ?? 7_000_000;
  const pct = Math.min(100, (sold / goal) * 100);
  const pipeline = m.pipeline;
  return (
    <main className="sw-main sw-mkt sw-mkt-leads">
      <header className="sw-screen-head">
        <div className="sw-board-eyebrow">FY27 Marketing Goal</div>
        <h2>Marketing · Leads &amp; Pipeline</h2>
      </header>
      <div className="sw-mkt-goal">
        <div className="sw-board-eyebrow">Sold (closed-won) from marketing leads · FYTD</div>
        <div className="sw-mkt-goal-number">{fmtMoney(sold)}</div>
        <div className="sw-mkt-goal-of">of {fmtMoney(goal)} FY27 goal</div>
        <div className="sw-mkt-goal-bar">
          <div className="sw-mkt-goal-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="sw-mkt-goal-pct">{pct.toFixed(1)}% of goal</div>
      </div>
      <div className="sw-mkt-lp">
        <div className="sw-board-eyebrow">Open pipeline</div>
        <div className="sw-mkt-lp-row sw-mkt-lp-row-single">
          <MktCard label="$ in Marketing Pipeline" value={pipeline} unit="$" />
        </div>
      </div>
    </main>
  );
}

const DRUMROLL_CSS = `
.sw-drumroll { animation: swDrumPulse 0.35s ease-in-out infinite alternate; }
@keyframes swDrumPulse { from { transform: scale(0.97); opacity: 0.85; } to { transform: scale(1.03); opacity: 1; } }
`;

// ── main ────────────────────────────────────────────────────
export default function Dashboard() {
  const [state, setState] = useState({
    deals: [], deliveries: [], announcements: [], photos: [],
    birthdays: [], anniversaries: [],
    smartZero: { stages: [], sold: 0, goal: 250000 },
    gp: { avgPercent: 0, goalPercent: 20, dealsCounted: 0, totalDollars: 0 },
    marketing: null, forecast: [],
  });
  const [queue, setQueue] = useState([]);
  const [active, setActive] = useState(null);
  const [screen, setScreen] = useState(0);
  const [photoTick, setPhotoTick] = useState(0);
  const [status, setStatus] = useState("Connecting…");
  const [clock, setClock] = useState("");
  const [soundOn, setSoundOn] = useState(false);
  const versionRef = useRef(null);        // version of the board this screen loaded
  // Celebrations this screen has already shown (kept across refreshes and
  // restarts), and ones currently waiting, so nothing plays twice.
  const shownRef = useRef(new Set());
  const queuedRef = useRef(new Set());
  const lastShownRef = useRef({ name: "", at: 0 });
  const screenIdRef = useRef("");
  const screenNameRef = useRef("Unnamed screen");
  const wakeLockRef = useRef(null);
  const [visible, setVisible] = useState(true);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const audioRef = useRef(null);          // fanfare — plays on deal celebrations
  const deliveryAudioRef = useRef(null);  // separate sound for project deliveries

  // Remember the sound preference; browsers still need one click per
  // session before audio is allowed, which the speaker button provides.
  useEffect(() => {
    try {
      if (localStorage.getItem("wb-sound") === "on") setSoundOn(true);
      const saved = JSON.parse(localStorage.getItem("wb-shown") || "[]");
      shownRef.current = new Set(saved);
      // Give each screen an ID, and a name if the address has ?screen=TV
      let id = localStorage.getItem("wb-screen-id");
      if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem("wb-screen-id", id); }
      screenIdRef.current = id;
      const fromUrl = new URLSearchParams(window.location.search).get("screen");
      if (fromUrl) localStorage.setItem("wb-screen-name", fromUrl);
      screenNameRef.current = localStorage.getItem("wb-screen-name") || "Unnamed screen";
    } catch {}
  }, []);

  const unlockAudio = useCallback(() => {
    [audioRef.current, deliveryAudioRef.current].forEach((a) => {
      if (!a) return;
      a.volume = 0;
      a.play().then(() => { a.pause(); a.currentTime = 0; a.volume = 1; setSoundBlocked(false); })
        .catch(() => setSoundBlocked(true));
    });
  }, []);

  // If sound is meant to be on, check straight away whether the browser will
  // actually allow it, and let any click or key press on the page unlock it.
  useEffect(() => {
    if (!soundOn) { setSoundBlocked(false); return; }
    unlockAudio();
    const onGesture = () => unlockAudio();
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [soundOn, unlockAudio]);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    localStorage.setItem("wb-sound", next ? "on" : "off");
    // The click itself unlocks audio for the whole page.
    if (next) unlockAudio();
  };

  // Play the matching sound when a celebration takes the screen —
  // fanfare (crowd cheer) for deal closes, delivery sound for project handovers.
  useEffect(() => {
    if (!active || !soundOn) return;
    const a = active.kind === "delivery" ? deliveryAudioRef.current : audioRef.current;
    if (!a) return;
    a.currentTime = 0;
    a.volume = 1;
    a.play().catch(() => setSoundBlocked(true));
  }, [active, soundOn]);

  const ownerNameOf = useCallback(
    (id) => SALES_TEAM[id] || PERFORMANCE_TEAM[id] || "The team", []
  );

  const hasThisMonth = state.birthdays.length || state.anniversaries.length || state.announcements.length;
  const hasSmartZero = (state.smartZero?.stages || []).some((s) => s.count > 0);
  const hasGp = (state.gp?.dealsCounted || 0) > 0;
  const hasMarketing = !!state.marketing;
  const forecastPages = Math.ceil((state.forecast || []).length / FORECAST_PER_SLIDE);

  const screens = [
    "sales",
    ...(hasGp ? ["gp"] : []),
    ...Array.from({ length: forecastPages }, (_, i) => `forecast-${i}`),
    "projects",
    ...(hasSmartZero ? ["smartzero"] : []),
    ...(hasMarketing ? ["mktleads"] : []),
    ...(hasThisMonth ? ["thismonth"] : []),
    ...(state.photos.length ? ["photos"] : []),
  ];
  const current = screens[screen % screens.length];

  const pollState = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const data = await res.json();
      setState({
        deals: data.deals || [], deliveries: data.deliveries || [],
        announcements: data.announcements || [], photos: data.photos || [],
        birthdays: data.birthdays || [], anniversaries: data.anniversaries || [],
        smartZero: data.smartZero || { stages: [], sold: 0, goal: 250000 },
        gp: data.gp || { avgPercent: 0, goalPercent: 20, dealsCounted: 0, totalDollars: 0 },
        marketing: data.marketing || null,
        forecast: data.forecast || [],
      });
      // Queue every recent celebration this screen hasn't shown yet. This is
      // what makes it foolproof: if the screen was asleep, refreshed or off
      // when a win came in, it still plays as soon as the screen is back.
      const missed = (data.recent || [])
        .filter((e) => e.id != null && !shownRef.current.has(e.id) && !queuedRef.current.has(e.id))
        .sort((a, b) => a.id - b.id)
        .slice(-MAX_CATCH_UP);
      if (missed.length) {
        missed.forEach((e) => queuedRef.current.add(e.id));
        setQueue((q) => [...q, ...missed]);
      }
      // Spot a new deployment: remember the first version we see, and flag a
      // reload if the server later reports a different one.
      if (data.version) {
        if (versionRef.current === null) versionRef.current = data.version;
        else if (data.version !== versionRef.current) setNeedsReload(true);
      }
      setStatus(`Live · updated ${sydneyTime()}`);
    } catch {
      setStatus("Connection hiccup — retrying…");
    }
  }, []);

  const sync = useCallback(() => { fetch("/api/sync", { cache: "no-store" }).catch(() => {}); }, []);

  useEffect(() => {
    setClock(sydneyTime());
    sync();
    pollState();
    const stateId = setInterval(pollState, STATE_POLL_MS);
    const syncId = setInterval(sync, SYNC_MS);
    const clockId = setInterval(() => setClock(sydneyTime()), 15000);
    return () => { clearInterval(stateId); clearInterval(syncId); clearInterval(clockId); };
  }, [pollState, sync]);

  // Screen rotation — pauses while a celebration is on screen
  useEffect(() => {
    if (active) return;
    const id = setInterval(() => {
      setScreen((s) => s + 1);
      setPhotoTick((t) => t + 1);
    }, SCREEN_ROTATE_MS);
    return () => clearInterval(id);
  }, [active]);

  // Auto-update: once a new version is live, wait until no celebration is
  // showing or waiting, then reload the page to pick up the new code.
  useEffect(() => {
    if (!needsReload || active || queue.length) return;
    window.location.reload();
  }, [needsReload, active, queue]);

  // Celebration queue. Waits while the board isn't on screen (e.g. another
  // window is in front), so celebrations play when people can see them.
  useEffect(() => {
    if (!active && queue.length && visible) {
      setActive(queue[0]);
      setQueue((q) => q.slice(1));
    }
  }, [queue, active, visible]);

  // Once a celebration has finished, remember it so it never replays here.
  const finishCelebration = useCallback(() => {
    setActive((ev) => {
      if (ev && ev.id != null) {
        shownRef.current.add(ev.id);
        queuedRef.current.delete(ev.id);
        lastShownRef.current = { name: ev.kind === "deal" ? ev.dealname : cleanProject(ev.project), at: Date.now() };
        try { localStorage.setItem("wb-shown", JSON.stringify([...shownRef.current].slice(-300))); } catch {}
      }
      return null;
    });
  }, []);

  // Keep the screen from going to sleep while the board is showing, and
  // notice when the board is hidden behind another window or tab.
  useEffect(() => {
    const requestWake = async () => {
      try {
        if ("wakeLock" in navigator && document.visibilityState === "visible") {
          wakeLockRef.current = await navigator.wakeLock.request("screen");
          wakeLockRef.current.addEventListener("release", () => { wakeLockRef.current = null; });
        }
      } catch {}
    };
    const onVis = () => {
      const v = document.visibilityState === "visible";
      setVisible(v);
      if (v) { requestWake(); pollState(); }
    };
    onVis();
    document.addEventListener("visibilitychange", onVis);
    const wakeId = setInterval(() => { if (!wakeLockRef.current) requestWake(); }, 60000);
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(wakeId); };
  }, [pollState]);

  // Check in with the server so /admin can show whether this screen is
  // awake, visible, has sound working, and what it last celebrated.
  const visibleRef = useRef(true);
  const soundRef = useRef("off");
  visibleRef.current = visible;
  soundRef.current = !soundOn ? "off" : soundBlocked ? "blocked" : "on";
  useEffect(() => {
    const beat = () => {
      if (!screenIdRef.current) return;
      fetch("/api/heartbeat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: screenIdRef.current, name: screenNameRef.current,
          visible: visibleRef.current, sound: soundRef.current,
          awake: !!wakeLockRef.current, version: (versionRef.current || "").slice(0, 12),
          lastShown: lastShownRef.current.name, lastShownAt: lastShownRef.current.at,
        }),
      }).catch(() => {});
    };
    const first = setTimeout(beat, 5000);
    const id = setInterval(beat, HEARTBEAT_MS);
    return () => { clearTimeout(first); clearInterval(id); };
  }, []);

  const tag = {
    sales: "Wins Board",
    gp: "Margin Watch",
    projects: "Delivery Board",
    smartzero: "Smart Zero Pipeline",
    mktleads: "Marketing Goals",
    thismonth: "This Month at Smart",
    photos: "Gallery",
  }[current] || (String(current).startsWith("forecast-") ? "Forecast Deals" : "");

  return (
    <div className="sw-root">
      <style dangerouslySetInnerHTML={{ __html: CSS + DRUMROLL_CSS }} />
      <div className="sw-circle sw-circle-a" aria-hidden="true" />
      <div className="sw-circle sw-circle-b" aria-hidden="true" />

      <header className="sw-header">
        <div className="sw-brand">
          <SmartIcon size={44} />
          <div>
            <span className="sw-logo-word">Smart Commercial Energy</span>
            <span className="sw-logo-tag">{tag}</span>
          </div>
        </div>
        <div className="sw-header-right">
          <span className="sw-status">{status}</span>
          <span className="sw-clock">{clock} AEST</span>
          {soundBlocked && <span className="sw-status" style={{ color: "#FAB419" }}>Click anywhere to allow sound</span>}
          <button className="sw-sound" onClick={toggleSound}
            title={soundOn ? "Sound on" : "Sound off"}>
            {soundOn ? "\u{1F50A}" : "\u{1F507}"}
          </button>
        </div>
      </header>
      <audio ref={audioRef} src="/deal-drumroll.mp3" preload="auto" />
      <audio ref={deliveryAudioRef} src="/delivery-v2.mp3" preload="auto" />

      <div className="sw-screen" key={current + (current === "photos" ? photoTick : "")}>
        {current === "sales" && <SalesScreen deals={state.deals} />}
        {current === "gp" && <GpScreen gp={state.gp} />}
        {String(current).startsWith("forecast-") && (
          <ForecastScreen forecast={state.forecast} page={Number(current.split("-")[1])} pages={forecastPages} />
        )}
        {current === "projects" && <ProjectsScreen deliveries={state.deliveries} />}
        {current === "smartzero" && <SmartZeroScreen smartZero={state.smartZero} />}
        {current === "mktleads" && <MarketingLeadsScreen marketing={state.marketing} />}
        {current === "thismonth" && (
          <ThisMonthScreen
            birthdays={state.birthdays}
            anniversaries={state.anniversaries}
            announcements={state.announcements}
          />
        )}
        {current === "photos" && <PhotosScreen photos={state.photos} tick={photoTick} />}
      </div>

      <footer className="sw-footer">
        <div className="sw-dots">
          {screens.map((s, i) => (
            <button key={s} className={`sw-dot ${i === screen % screens.length ? "sw-dot-on" : ""}`}
              onClick={() => setScreen(i)} aria-label={s} />
          ))}
        </div>
      </footer>

      {active && <Celebration key={active.id ?? "e"} event={active} onDone={finishCelebration} />}
    </div>
  );
}
