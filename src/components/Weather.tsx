import { describe, getJobWeather } from "@/lib/weather";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const CLOUD = "M7 18h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.1 9.2 4.4 4.4 0 0 0 7 18z";

function Icon({ kind }: { kind: ReturnType<typeof describe>["icon"] }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" {...S}>
      {kind === "sun" && (<><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></>)}
      {kind === "partly" && (<><circle cx="8" cy="8" r="3" /><path d="M8 2.5v1.5M2.5 8H4M4.1 4.1l1.1 1.1M11.9 4.1l-1.1 1.1" /><path d="M9 20h8.5a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 9.2 12.3 3.9 3.9 0 0 0 9 20z" /></>)}
      {kind === "cloud" && <path d={CLOUD} />}
      {kind === "fog" && (<><path d="M7 14h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.1 5.2 4.4 4.4 0 0 0 7 14z" /><path d="M5 17.5h14M7 20.5h10" /></>)}
      {kind === "rain" && (<><path d="M7 15h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.1 6.2 4.4 4.4 0 0 0 7 15z" /><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5" /></>)}
      {kind === "storm" && (<><path d="M7 14h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.1 5.2 4.4 4.4 0 0 0 7 14z" /><path d="M12.5 15.5l-2 3h3l-2 3" /></>)}
      {kind === "snow" && (<><path d="M7 14h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.1 5.2 4.4 4.4 0 0 0 7 14z" /><path d="M8.5 18v.01M12 20v.01M15.5 18v.01M10.2 21.5v.01M13.8 17.5v.01" strokeWidth={2.2} /></>)}
    </svg>
  );
}

/** Small 7-day forecast for the jobsite. Renders nothing if the address can't be located or the service is down. */
export async function Weather({ address }: { address: string | null | undefined }) {
  const w = await getJobWeather(address);
  if (!w) return null;
  return (
    <aside className="wx" aria-label={`7-day weather forecast for ${w.place}`}>
      <div className="wx-head"><span>Jobsite weather</span><span>{w.place}</span></div>
      <div className="wx-days">
        {w.days.map((d, i) => {
          const { label, icon } = describe(d.code);
          const wet = d.rain != null && d.rain >= 30;
          const day = i === 0 ? "Today" : new Date(d.date + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
          return (
            <div className={`wx-day${wet ? " wet" : ""}`} key={d.date} title={`${label}${d.rain != null ? ` · ${d.rain}% chance of rain` : ""}`}>
              <span className="wx-dow">{day}</span>
              <Icon kind={icon} />
              <span className="wx-hi">{d.hi}°</span>
              <span className="wx-lo">{d.lo}°</span>
              <span className="wx-rain">{d.rain != null && d.rain >= 10 ? `${d.rain}%` : " "}</span>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
