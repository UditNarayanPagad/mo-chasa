import { useState } from "react";
import { type Row } from "./resources";
import { offsetDay, shortDate } from "./reports";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  CalendarPlus,
  Wheat,
  CheckCircle2,
  Circle,
} from "lucide-react";

function calendar(day: string, title: string, id: string) {
  const date = day.replaceAll("-", "");
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+/, "");
  const safe = title
    .replaceAll("\\", "\\\\")
    .replace(/[,;]/g, "\\$&")
    .replace(/[\r\n]/g, " ");
  const event = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mo Chasa//Farm calendar//EN",
    "BEGIN:VEVENT",
    "UID:" + id + "-" + date + "@mo-chasa",
    "DTSTAMP:" + stamp,
    "DTSTART;VALUE=DATE:" + date,
    "DTEND;VALUE=DATE:" + offsetDay(day, 1).replaceAll("-", ""),
    "SUMMARY:" + safe,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([event], { type: "text/calendar;charset=utf-8" }),
  );
  a.download = "mo-chasa-" + date + ".ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export function Planner({
  tasks,
  fields,
  locale,
  t,
  today,
  add,
  change,
  busy,
}: {
  tasks: Row[];
  fields: Row[];
  locale: string;
  t: (key: string) => string;
  today: string;
  add: (date: string) => void;
  change: (r: Row) => void;
  busy: boolean;
}) {
  const [chosen, choose] = useState(today);
  const first = offsetDay(chosen, -((new Date(chosen).getUTCDay() + 6) % 7));
  const events = [
    ...tasks,
    ...fields
      .filter((r) => r.target)
      .map((r): Row => ({
        ...r,
        date: r.target,
        name: t("target") + " · " + r.name,
      })),
  ];
  const overdue = tasks.filter((r) => r.status === "planned" && r.date < today);
  const chosenEvents = events.filter((r) => r.date === chosen);
  return (
    <article className="planner">
      <div className="sectionTitle">
        <h2>{t("agenda")}</h2>
        <button onClick={() => add(chosen)}>
          <Plus size={18} />
          {t("addTask")}
        </button>
      </div>
      <div className="dateControls">
        <button
          aria-label={t("prevWeek")}
          onClick={() => choose(offsetDay(chosen, -7))}
        >
          <ChevronLeft size={19} />
        </button>
        <input
          type="date"
          value={chosen}
          aria-label={t("date")}
          onChange={(e) => {
            if (e.target.value) choose(e.target.value);
          }}
        />
        <button
          aria-label={t("nextWeek")}
          onClick={() => choose(offsetDay(chosen, 7))}
        >
          <ChevronRight size={19} />
        </button>
        <button className="today" onClick={() => choose(today)}>
          {t("today")}
        </button>
      </div>
      <div className="dayPicker">
        {Array.from({ length: 7 }, (_, i) => {
          const day = offsetDay(first, i);
          const date = new Date(day);
          const marked = events.some(
            (r) => r.date === day && r.status !== "done",
          );
          return (
            <button
              key={day}
              aria-label={shortDate(day, locale)}
              aria-pressed={day === chosen}
              className={day === chosen ? "solid" : ""}
              onClick={() => choose(day)}
            >
              {date.toLocaleDateString(locale, {
                weekday: "short",
                timeZone: "Asia/Kolkata",
              })}
              <strong>{date.getUTCDate()}</strong>
              <i className={marked ? "mark" : ""} />
            </button>
          );
        })}
      </div>
      {!chosenEvents.length && <p className="subText">{t("clearDay")}</p>}
      {chosenEvents.map((r) => {
        const field = fields.find((f) => f.id === r.fieldId);
        const title = r.name + (field ? " · " + field.name : "");
        const harvest = r.kind === "farm";
        return (
          <div className="planEvent" key={r.kind + "-" + r.id}>
            {harvest ? (
              <Wheat />
            ) : (
              <button
                disabled={busy}
                aria-label={
                  t(r.status === "done" ? "again" : "finish") + " · " + r.name
                }
                onClick={() => change(r)}
              >
                {r.status === "done" ? <CheckCircle2 /> : <Circle />}
              </button>
            )}
            <div className={r.status === "done" ? "done" : ""}>{title}</div>
            <button
              aria-label={t("calendarFile") + " · " + title}
              title={t("calendarFile")}
              onClick={() => calendar(chosen, title, r.kind + "-" + r.id)}
            >
              <CalendarPlus size={20} />
            </button>
          </div>
        );
      })}
      {overdue.length > 0 && (
        <button
          className="late"
          onClick={() => choose(String(overdue.map((r) => r.date).sort()[0]))}
        >
          {t("overdue")} · {overdue.length}
          <ChevronRight size={16} />
        </button>
      )}
    </article>
  );
}
