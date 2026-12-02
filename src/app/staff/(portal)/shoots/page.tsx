import { requireStaff } from "@/lib/auth";
import { myShoots, myAssignments, myShootRatings, type Assigned, type ShootRating } from "@/lib/staffData";
import { PageHead, Empty, fmtDate } from "@/components/admin/ui";

export const metadata = { title: "My shoots" };

function ShootRatingLine({ r }: { r?: ShootRating }) {
  if (!r) return null;
  return (
    <div className="mt-3 rounded border border-black/10 bg-black/[0.02] px-3 py-2">
      <p>Shoot rating: <b>{r.shoot_rating.toFixed(2)}</b> / 5</p>
      {r.mine !== null && <p>Your rating (professionalism and punctuality): <b>{r.mine.toFixed(2)}</b> / 5</p>}
      {(r.editing !== null || r.quality !== null) && <p className="text-black/60">Editing {r.editing ?? "–"}/5 · Photo/video quality {r.quality ?? "–"}/5</p>}
    </div>
  );
}

export default async function Shoots() {
  const u = await requireStaff();
  const [shoots, assigned, ratings] = await Promise.all([myShoots(u.id), myAssignments(u.id, u.email), myShootRatings(u.id)]);
  const byBooking = new Map<number, ShootRating>(ratings.map((r) => [r.booking_id, r]));
  const mineAll = ratings.map((r) => r.mine).filter((x): x is number => x !== null);
  const myAvg = mineAll.length ? mineAll.reduce((x, y) => x + y, 0) / mineAll.length : null;
  const today = new Date().toISOString().slice(0, 10);
  const isUpcoming = (b: (typeof shoots)[number]) => b.schedule.some((s) => s.date >= today);
  const List = ({ rows }: { rows: typeof shoots }) => (
    <div className="space-y-3">
      {rows.map((b) => (
        <div key={b.id} className="rounded-lg border border-black/10 bg-white p-5 text-sm">
          <h3 className="font-serif text-xl">{b.service_name}{b.addon ? ` + ${b.addon}` : ""}</h3>
          <p className="text-black/60">{b.ref} · {b.city}</p>
          <ul className="mt-2">{b.schedule.map((s, i) => <li key={i}><b>{fmtDate(`${s.date}T12:00:00`)}</b> {s.start}–{s.end}{s.venue ? ` · ${s.venue}` : ""}</li>)}</ul>
          <p className="mt-2"><span className="text-black/50">Address:</span> {b.venue_address}</p>
          <p><span className="text-black/50">Client:</span> {b.customer_name}{b.phone ? ` · ${b.phone}` : ""}</p>
          <ShootRatingLine r={byBooking.get(b.id)} />
        </div>
      ))}
    </div>
  );
  const up = shoots.filter(isUpcoming).reverse(), past = shoots.filter((b) => !isUpcoming(b));
  const aUp = assigned.filter((a) => !a.shoot_date || a.shoot_date >= today).reverse(), aPast = assigned.filter((a) => a.shoot_date && a.shoot_date < today);
  const AList = ({ rows }: { rows: Assigned[] }) => (
    <div className="mb-3 space-y-3">
      {rows.map((a) => (
        <div key={`a${a.id}`} className="rounded-lg border border-black/10 bg-white p-5 text-sm">
          <h3 className="font-serif text-xl">{a.type}</h3>
          <p className="text-black/60">{a.dates}{a.city ? ` · ${a.city}` : ""}</p>
          <ul className="mt-2">{a.sessions.map((s, i) => <li key={i}><b>{s.day}</b>{s.time ? ` ${s.time}` : ""}</li>)}</ul>
          <p className="mt-2 whitespace-pre-line"><span className="text-black/50">Location:</span> {a.location}</p>
          <p><span className="text-black/50">Compensation:</span> {a.pay}</p>
          {a.scope.length > 0 && (
            <details className="mt-2"><summary className="cursor-pointer text-black/60">Scope of work</summary>
              <ul className="mt-1 list-disc pl-5">{a.scope.map((x, i) => <li key={i}>{x}</li>)}</ul></details>
          )}
          {a.delivered && <p className="mt-2 text-emerald-700">Files delivered. Thank you!</p>}
        </div>
      ))}
    </div>
  );
  return (
    <>
      <PageHead title="My shoots" sub="Shoots you're confirmed for. Upload your files under Upload photos after each one." />
      {myAvg !== null && (
        <div className="mb-6 rounded-lg border border-[#ccba56]/50 bg-white p-5 text-sm">
          <p className="text-black/50">Your average rating from clients</p>
          <p className="font-serif text-3xl">{myAvg.toFixed(2)} <span className="text-base text-black/50">/ 5 across {mineAll.length} rated {mineAll.length === 1 ? "shoot" : "shoots"}</span></p>
        </div>
      )}
      <h2 className="mb-3 font-serif text-2xl">Upcoming</h2>
      {aUp.length > 0 && <AList rows={aUp} />}
      {up.length ? <List rows={up} /> : !aUp.length && <Empty>No upcoming shoots.</Empty>}
      <h2 className="mb-3 mt-8 font-serif text-2xl">Past</h2>
      {aPast.length > 0 && <AList rows={aPast} />}
      {past.length ? <List rows={past} /> : !aPast.length && <Empty>No past shoots yet.</Empty>}
    </>
  );
}
