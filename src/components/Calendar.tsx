"use client";

/**
 * Calendar — kalender bulanan date-only (event libur/event + status harian).
 * Pola UX dari FullCalendar (toolbar prev/today/next, chip event, "+N lagi")
 * dan ReUI Event Calendar (agenda list di bawah grid untuk layar sempit),
 * tanpa library baru: data tidak punya jam, jadi tidak ada time-grid/drag.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
} from "@coolicons/react";
import { Card } from "@/components/ui/Card";
import { StatusIcon } from "@/components/ui/StatusBadge";
import styles from "@/styles/components/shared/Calendar.module.css";
import { getCalendarAttendancePeople, type CalendarPresentPerson } from "@/actions/kalender";

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

type CalendarEvent = {
  id: string;
  title: string;
  event_date: string;
  tipe: "libur" | "event";
};

type DayStatus = {
  key?: string;
  label: string;
  dot: string;
  bg?: string;
  text?: string;
  border?: string;
};

export type CalendarLegendItem = { label: string; dot: string; statusKey?: string };

interface CalendarProps {
  events?: CalendarEvent[];
  getDayStatus?: (dayStr: string) => DayStatus | null;
  /** Legenda status presensi tambahan (warna dari attendance-status). */
  statusLegend?: CalendarLegendItem[];
  /** Tampilkan foto siswa hadir per tanggal + panel Yang hadir (staff). */
  showPresentPeople?: boolean;
}

function toDateStr(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function Calendar({ events = [], getDayStatus, statusLegend = [], showPresentPeople = false }: CalendarProps) {
  const todayStr = toDateStr(new Date());
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const eventMap = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    for (const e of events) {
      if (!e.event_date.startsWith(prefix)) continue;
      const list = map.get(e.event_date) ?? [];
      list.push(e);
      map.set(e.event_date, list);
    }
    return map;
  }, [events, year, month]);

  const monthEvents = useMemo(
    () =>
      [...eventMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .flatMap(([date, list]) => list.map((ev) => ({ date, ev }))),
    [eventMap],
  );

  const [presentPeople, setPresentPeople] = useState<Record<string, CalendarPresentPerson[]>>({});
  useEffect(() => {
    if (!showPresentPeople) return;
    let alive = true;
    getCalendarAttendancePeople(year, month + 1)
      .then((data) => { if (alive) setPresentPeople(data ?? {}); })
      .catch(() => { if (alive) setPresentPeople({}); });
    return () => { alive = false; };
  }, [showPresentPeople, year, month]);

  const selectedEvents = eventMap.get(selectedDate) ?? [];
  const selectedStatus = getDayStatus?.(selectedDate);
  const selectedInMonth = selectedDate.startsWith(
    `${year}-${String(month + 1).padStart(2, "0")}`,
  );

  function goMonth(delta: number) {
    setCurrentDate(new Date(year, month + delta, 1));
  }
  function goToday() {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDate(toDateStr(now));
  }

  const cells: React.ReactNode[] = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push(<div key={`empty-${i}`} className={styles.emptyCell} aria-hidden="true" />);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const isToday = dateStr === todayStr;
    const isSelected = dateStr === selectedDate;
    const dayEvents = eventMap.get(dateStr) ?? [];
    const status = getDayStatus?.(dateStr);
    const labelParts = [
      `${day} ${MONTHS[month]} ${year}`,
      isToday ? "hari ini" : null,
      status ? status.label : null,
      ...dayEvents.map((e) => e.title),
    ].filter(Boolean);

    cells.push(
      <button
        key={day}
        type="button"
        onClick={() => setSelectedDate(dateStr)}
        aria-label={labelParts.join(", ")}
        aria-current={isToday ? "date" : undefined}
        aria-pressed={isSelected}
        className={[
          styles.dayCell,
          isToday && !status ? styles.dayCellToday : "",
          isSelected ? styles.dayCellSelected : "",
        ].join(" ")}
        style={
          status?.bg
            ? { background: status.bg, borderColor: status.border }
            : undefined
        }
      >
        <span className={`${styles.dayNumber} ${isToday ? styles.dayNumberToday : ""}`}>
          {day}
        </span>
        {status && (
          <span className={styles.statusLine}>
            {status.key ? <StatusIcon status={status.key} className="h-4 w-4" /> : <span className={styles.statusDot} style={{ background: status.dot }} aria-hidden="true" />}
            <span
              className={styles.statusLabel}
              style={status.text ? { color: status.text } : undefined}
            >
              {status.label}
            </span>
          </span>
        )}
        {showPresentPeople && (presentPeople[dateStr]?.length ?? 0) > 0 && (
          <span className={styles.presentStack} aria-label={`${presentPeople[dateStr].length} siswa hadir`}>
            {presentPeople[dateStr].slice(0, 4).map((person) => (
              <span
                key={person.studentId}
                className={`${styles.presentAvatar} ${person.status === "telat" ? styles.presentAvatarLate : ""}`}
                title={`${person.fullName} · ${person.status === "telat" ? "Terlambat" : "Masuk"} ${new Date(person.scannedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })}`}
              >
                {person.avatarUrl ? <img src={person.avatarUrl} alt={person.fullName} loading="lazy" /> : person.fullName.charAt(0).toUpperCase()}
              </span>
            ))}
            {presentPeople[dateStr].length > 4 && (
              <span className={`${styles.presentAvatar} ${styles.presentMore}`}>+{presentPeople[dateStr].length - 4}</span>
            )}
          </span>
        )}
        <span className={styles.chipList}>
          {dayEvents.slice(0, 2).map((ev) => (
            <span
              key={ev.id}
              className={`${styles.chip} ${ev.tipe === "libur" ? styles.chipLibur : styles.chipEvent}`}
            >
              <StatusIcon status={ev.tipe} className="h-4 w-4" /> {ev.title}
            </span>
          ))}
          {dayEvents.length > 2 && (
            <span className={styles.moreText}>+{dayEvents.length - 2} lagi</span>
          )}
        </span>
        {dayEvents.length > 0 && (
          <span className={styles.dotRow} aria-hidden="true">
            {dayEvents.slice(0, 3).map((ev) => (
              <span
                key={ev.id}
                className={`${styles.eventDot} ${ev.tipe === "libur" ? styles.eventDotLibur : styles.eventDotEvent}`}
              />
            ))}
          </span>
        )}
      </button>,
    );
  }

  const agendaItems = selectedInMonth
    ? selectedEvents.map((ev) => ({ date: selectedDate, ev }))
    : monthEvents;

  return (
    <div className={styles.wrapper}>
      <Card className={styles.card}>
        <div className={styles.toolbar}>
          <h3 className={styles.title} aria-live="polite">
            {MONTHS[month]} {year}
          </h3>
          <div className={styles.toolbarNav}>
            <button type="button" onClick={() => goMonth(-1)} className={styles.navButton} aria-label="Bulan sebelumnya">
              <ChevronLeft aria-hidden="true" />
            </button>
            <button type="button" onClick={goToday} className={styles.todayButton}>
              Hari Ini
            </button>
            <button type="button" onClick={() => goMonth(1)} className={styles.navButton} aria-label="Bulan berikutnya">
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className={styles.dayHeader} aria-hidden="true">
          {DAYS.map((d) => (
            <div key={d} className={styles.dayHeaderText}>{d}</div>
          ))}
        </div>
        <div className={styles.grid} role="group" aria-label={`Kalender ${MONTHS[month]} ${year}`}>
          {cells}
        </div>

        <div className={styles.legend} aria-label="Keterangan warna">
          {statusLegend.map((item) => (
            <span key={item.label} className={styles.legendItem}>
              {item.statusKey ? <span style={{ color: item.dot, display: "inline-flex" }}><StatusIcon status={item.statusKey} /></span> : <span className={styles.eventDot} style={{ background: item.dot }} aria-hidden="true" />}{" "}
              {item.label}
            </span>
          ))}
          <span className={styles.legendItem}>
            <span style={{ color: "#7C3AED", display: "inline-flex" }}><StatusIcon status="libur" /></span> Libur PKL
          </span>
          <span className={styles.legendItem}>
            <span style={{ color: "#4338CA", display: "inline-flex" }}><StatusIcon status="event" /></span> Event
          </span>
          <span className={styles.legendItem}>
            <span className={styles.legendToday} aria-hidden="true" /> Hari ini
          </span>
          <span className={styles.legendItem}>
            <span className={styles.legendSelected} aria-hidden="true" /> Tanggal dipilih
          </span>
        </div>

        <div className={styles.agenda}>
          <h4 className={styles.agendaTitle}>
            {selectedInMonth
              ? `Agenda ${Number(selectedDate.slice(8, 10))} ${MONTHS[month]} ${year}`
              : `Agenda ${MONTHS[month]} ${year}`}
          </h4>
          {selectedInMonth && selectedStatus && (
            <p className={styles.agendaStatus}>
              Status presensi:{" "}
              {selectedStatus.key && <StatusIcon status={selectedStatus.key} />}{" "}
              <strong
                style={
                  selectedStatus.text
                    ? { color: selectedStatus.text }
                    : undefined
                }
              >
                {selectedStatus.label}
              </strong>
            </p>
          )}
          {showPresentPeople && selectedInMonth && (
            <div className={styles.presentPanel}>
              <h5 className={styles.presentTitle}>Yang hadir ({presentPeople[selectedDate]?.length ?? 0})</h5>
              {(presentPeople[selectedDate]?.length ?? 0) === 0 ? (
                <p className={styles.agendaEmpty}>Belum ada yang tercatat hadir di tanggal ini.</p>
              ) : (
                <ul className={styles.presentList}>
                  {presentPeople[selectedDate].map((person) => (
                    <li key={person.studentId} className={styles.presentItem}>
                      <span className={`${styles.presentPhoto} ${person.status === "telat" ? styles.presentAvatarLate : ""}`}>
                        {person.avatarUrl ? <img src={person.avatarUrl} alt={`Foto ${person.fullName}`} loading="lazy" /> : person.fullName.charAt(0).toUpperCase()}
                      </span>
                      <span className={styles.presentInfo}>
                        <strong>{person.fullName}</strong>
                        <span>{[person.identityNumber, person.kelas, person.jurusan].filter(Boolean).join(" · ") || "Identitas belum lengkap"}</span>
                        {person.schoolName && <span>Asal sekolah: {person.schoolName}</span>}
                      </span>
                      <span className={styles.presentMeta}>
                        <span className={person.status === "telat" ? styles.presentLateBadge : styles.presentBadge}>{person.status === "telat" ? "Terlambat" : "Masuk"}</span>
                        <time dateTime={person.scannedAt}>{new Date(person.scannedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })} WIB</time>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {agendaItems.length === 0 ? (
            <p className={styles.agendaEmpty}>
              {selectedInMonth
                ? "Tidak ada event di tanggal ini. Ketuk tanggal lain untuk melihat agendanya."
                : `Belum ada event di ${MONTHS[month]} ${year}.`}
            </p>
          ) : (
            <ul className={styles.agendaList}>
              {agendaItems.map(({ date, ev }) => (
                <li key={ev.id} className={styles.agendaItem}>
                  <span style={{ color: ev.tipe === "libur" ? "#7C3AED" : "#4338CA", display: "inline-flex" }}><StatusIcon status={ev.tipe} /></span>
                  <span className={styles.agendaItemText}>
                    <strong>{ev.title}</strong>
                    <span className={styles.agendaItemMeta}>
                      {ev.tipe === "libur" ? "Libur PKL" : "Event"} ·{" "}
                      {Number(date.slice(8, 10))} {MONTHS[month]} {year}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
