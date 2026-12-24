"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Spinner as Loader2,
  CalendarCheck,
  FileClockCorner as FileClock,
  Notebook as NotebookPen,
  CircleWarning as AlertCircle,
  CalendarDays,
  Clock,
  TrendingUp,
  CalendarOff,
} from "@coolicons/react";
import { Card, CardHeader } from "@/components/ui/Card";
import { StatCard } from "@/components/dashboard/StatCard";
import { Badge } from "@/components/ui/Badge";
import { createClient } from "@/lib/supabase/client";
import { getEvents, getStudentAttendanceByMonth } from "@/actions/kalender";
import { getAttendanceSettings } from "@/actions/attendance";
import {
  ATTENDANCE_LEGEND_KEYS,
  ATTENDANCE_STATUS_META,
  CALENDAR_EVENT_META,
  recordStatusByWibDate,
  resolveStudentDayStatus,
  todayWib,
  wibDateString,
  type AttendanceStatusMeta,
} from "@/lib/attendance-status";
import styles from "@/styles/pages/dashboard/siswa/Kalender.module.css";

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  eventDate: string;
  endDate: string | null;
  tipe: "libur" | "event";
  studentId: string | null;
};
type AttendanceRecord = { scannedAt: string; status: string };
type LeaveRequest = {
  startDate: string;
  endDate: string;
  type: string;
  status: string;
};

function getDayStatus(
  dayStr: string,
  records: AttendanceRecord[],
  leaves: LeaveRequest[],
  events: CalendarEvent[],
  opts: { todayStr: string; joinDate: string | null; workDays: number[] },
): AttendanceStatusMeta | null {
  return resolveStudentDayStatus({
    dateStr: dayStr,
    recordStatus: recordStatusByWibDate(records).get(dayStr),
    leaves: leaves.map((l) => ({
      startDate: l.startDate,
      endDate: l.endDate,
      type: l.type,
    })),
    isLibur: events.some(
      (e) =>
        e.tipe === "libur" &&
        dayStr >= e.eventDate &&
        dayStr <= (e.endDate ?? e.eventDate),
    ),
    todayStr: opts.todayStr,
    joinDate: opts.joinDate,
    workDays: opts.workDays,
  });
}

function formatDateShort(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

function getDaysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export default function SiswaKalenderPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [studentSince, setStudentSince] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(() => todayWib());
  const [workDays, setWorkDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [stats, setStats] = useState({
    hadir: 0,
    sakit: 0,
    izin: 0,
    alfa: 0,
    total: 0,
    persentase: 0,
  });

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const todayStr = todayWib();
  const joinDate = studentSince ? wibDateString(studentSince) : null;
  const statusOpts = { todayStr, joinDate, workDays };

  const loadData = useCallback(
    (silent = false) => {
      if (!silent) setLoading(true);
      const supabase = createClient();

      supabase.auth.getUser().then(({ data: { user } }) => {
        if (!user) return;

        Promise.all([
          getEvents(year, month + 1, user.id),
          getStudentAttendanceByMonth(user.id, year, month + 1),
          getAttendanceSettings(),
        ]).then(([evts, data, settings]) => {
          const days = settings.workDays?.length ? settings.workDays : [1, 2, 3, 4, 5];
          setWorkDays(days);
          setEvents(evts as unknown as CalendarEvent[]);
          setRecords(data.records as unknown as AttendanceRecord[]);
          setLeaves(data.leaves as unknown as LeaveRequest[]);
          setStudentSince(data.studentSince || null);

          const joinDate = data.studentSince
            ? wibDateString(data.studentSince)
            : null;

          const daysInMonth = new Date(year, month + 1, 0).getDate();
          let hadir = 0,
            sakit = 0,
            izin = 0,
            alfa = 0;

          for (let day = 1; day <= daysInMonth; day++) {
            const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            if (dateStr > todayStr) break;
            if (joinDate && dateStr < joinDate) continue;
            const status = getDayStatus(
              dateStr,
              data.records,
              data.leaves,
              evts as unknown as CalendarEvent[],
              { todayStr, joinDate, workDays: days },
            );
            // Libur/weekend/hari non-aktif netral: tidak masuk
            // hitungan efektif dan bukan alfa palsu.
            if (!status || status.key === "libur") continue;
            if (status.key === "hadir" || status.key === "telat") hadir++;
            else if (status.key === "sakit") sakit++;
            else if (status.key === "izin" || status.key === "cuti") izin++;
            else if (status.key === "alfa") alfa++;
          }

          const total = hadir + sakit + izin + alfa;
          setStats({
            hadir,
            sakit,
            izin,
            alfa,
            total,
            persentase: total > 0 ? Math.round((hadir / total) * 100) : 0,
          });
          if (!silent) setLoading(false);
        });
      });
    },
    [year, month],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("calendar-changes-siswa")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calendar_events" },
        () => loadData(true),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  function prevMonth() {
    setCurrentDate(new Date(year, month - 1));
  }
  function nextMonth() {
    setCurrentDate(new Date(year, month + 1));
  }
  function goToday() {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDate(todayWib(now));
  }

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Get upcoming events (next 7 days)
  const upcomingEvents = events
    .filter((ev) => {
      const evDate = new Date(ev.eventDate);
      const now = new Date();
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);
      return evDate >= now && evDate <= nextWeek;
    })
    .sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime())
    .slice(0, 5);

  // Get today's status
  const todayStatus = getDayStatus(todayStr, records, leaves, events, statusOpts);

  const calendarCells = [];
  for (let i = 0; i < firstDay; i++) {
    calendarCells.push(
      <div
        key={`empty-${i}`}
        className={`${styles.calendarCell} ${styles.calendarCellDefault}`}
      />,
    );
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const isToday = dateStr === todayStr;
    const status = getDayStatus(dateStr, records, leaves, events, statusOpts);
    const isPast = dateStr < todayStr;
    const isBeforeJoin = joinDate ? dateStr < joinDate : false;
    const dayEvent = events.find(
      (e) =>
        e.tipe === "event" &&
        dateStr >= e.eventDate &&
        dateStr <= (e.endDate ?? e.eventDate),
    );

    let cellClass = styles.calendarCellDefault;
    if (isToday && !status) {
      cellClass = styles.calendarCellToday;
    } else if (isPast && !status) {
      cellClass = styles.calendarCellPast;
    }

    const isSelected = dateStr === selectedDate;
    calendarCells.push(
      <div
        key={day}
        role="button"
        tabIndex={0}
        aria-label={`${day} ${MONTHS[month]} ${year}${isToday ? ", hari ini" : ""}${status ? `, ${status.label}` : ""}`}
        aria-pressed={isSelected}
        onClick={() => setSelectedDate(dateStr)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSelectedDate(dateStr);
          }
        }}
        className={`${styles.calendarCell} ${cellClass} ${isSelected ? styles.calendarCellSelected : ""}`}
        style={
          status
            ? { background: status.bg, borderColor: status.border }
            : undefined
        }
      >
        <div
          className={`${styles.calendarDayNumber} ${isToday ? styles.calendarDayToday : styles.calendarDayNormal}`}
        >
          {day}
        </div>
        {status && (
          <div className={styles.calendarStatus}>
            <span
              className={styles.calendarStatusDot}
              style={{ background: status.dot }}
              aria-hidden="true"
            />
            <span
              className={styles.calendarStatusLabel}
              style={{ color: status.text }}
            >
              {status.label}
            </span>
          </div>
        )}
        {isPast && !status && isBeforeJoin && (
          <div className={styles.calendarStatus}>
            <span
              className={styles.calendarStatusDot}
              style={{ background: "#9CA3AF" }}
              aria-hidden="true"
            />
            <span className={styles.calendarStatusLabel}>—</span>
          </div>
        )}
        {dayEvent && status?.key !== "libur" && (
          <div className={styles.calendarStatus}>
            <span
              className={styles.calendarStatusDot}
              style={{ background: CALENDAR_EVENT_META.dot }}
              aria-hidden="true"
            />
            <span
              className={styles.calendarStatusLabel}
              style={{ color: CALENDAR_EVENT_META.text }}
            >
              Event
            </span>
          </div>
        )}
      </div>,
    );
  }

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <div>
          <h1>Kalender PKL</h1>
          <p>Pantau status absensi harian kamu.</p>
        </div>
        {todayStatus && (
          <div className={styles.todayBadge}>
            <span className={styles.todayBadgeDot} style={{ background: todayStatus.dot }} />
            <span>Hari ini: {todayStatus.label}</span>
          </div>
        )}
      </div>

      <div className={styles.statGrid} data-tour="kalender-stats">
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconGreen}`}>
            <CalendarCheck className="h-5 w-5" />
          </div>
          <div className={styles.statContent}>
            <span className={styles.statValue}>{stats.hadir}</span>
            <span className={styles.statLabel}>Hadir</span>
          </div>
          {stats.total > 0 && (
            <div className={styles.statProgress}>
              <div
                className={styles.statProgressBar}
                style={{
                  width: `${(stats.hadir / stats.total) * 100}%`,
                  background: "#22C55E",
                }}
              />
            </div>
          )}
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconOrange}`}>
            <AlertCircle className="h-5 w-5" />
          </div>
          <div className={styles.statContent}>
            <span className={styles.statValue}>{stats.sakit}</span>
            <span className={styles.statLabel}>Sakit</span>
          </div>
          {stats.total > 0 && (
            <div className={styles.statProgress}>
              <div
                className={styles.statProgressBar}
                style={{
                  width: `${(stats.sakit / stats.total) * 100}%`,
                  background: "#F97316",
                }}
              />
            </div>
          )}
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconYellow}`}>
            <FileClock className="h-5 w-5" />
          </div>
          <div className={styles.statContent}>
            <span className={styles.statValue}>{stats.izin}</span>
            <span className={styles.statLabel}>Izin</span>
          </div>
          {stats.total > 0 && (
            <div className={styles.statProgress}>
              <div
                className={styles.statProgressBar}
                style={{
                  width: `${(stats.izin / stats.total) * 100}%`,
                  background: "#FBBF24",
                }}
              />
            </div>
          )}
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconRed}`}>
            <NotebookPen className="h-5 w-5" />
          </div>
          <div className={styles.statContent}>
            <span className={styles.statValue}>{stats.alfa}</span>
            <span className={styles.statLabel}>Alfa</span>
          </div>
          {stats.total > 0 && (
            <div className={styles.statProgress}>
              <div
                className={styles.statProgressBar}
                style={{
                  width: `${(stats.alfa / stats.total) * 100}%`,
                  background: "#EF4444",
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Attendance Percentage */}
      {stats.total > 0 && (
        <div className={styles.percentageCard}>
          <div className={styles.percentageInfo}>
            <TrendingUp className="h-5 w-5" style={{ color: stats.persentase >= 80 ? "#22C55E" : stats.persentase >= 60 ? "#FBBF24" : "#EF4444" }} />
            <span className={styles.percentageLabel}>Persentase Kehadiran</span>
          </div>
          <div className={styles.percentageBar}>
            <div
              className={styles.percentageFill}
              style={{
                width: `${stats.persentase}%`,
                background: stats.persentase >= 80 ? "#22C55E" : stats.persentase >= 60 ? "#FBBF24" : "#EF4444",
              }}
            />
          </div>
          <span className={styles.percentageValue}>{stats.persentase}%</span>
        </div>
      )}

      <div className={styles.contentLayout}>
        <div className={styles.calendarSection}>
          <Card data-tour="kalender-grid">
            <div className={styles.calendarNav}>
              <div className={styles.calendarNavGroup}>
                <button type="button" onClick={prevMonth} className={styles.calendarNavBtn} aria-label="Bulan sebelumnya">
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button type="button" onClick={goToday} className={styles.todayBtn}>
                  Hari Ini
                </button>
                <button type="button" onClick={nextMonth} className={styles.calendarNavBtn} aria-label="Bulan berikutnya">
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
              <h3 className={styles.calendarNavTitle} aria-live="polite">
                {MONTHS[month]} {year}
              </h3>
            </div>

            <div className={styles.dayHeaders}>
              {DAYS.map((d) => (
                <div key={d} className={styles.dayHeader}>
                  {d}
                </div>
              ))}
            </div>

            {loading ? (
              <div className={styles.loadingSpinner} role="status" aria-label="Memuat kalender">
                <Loader2 className="h-6 w-6 animate-spin" style={{ color: "#64748B" }} />
              </div>
            ) : (
              <div className={styles.calendarGrid}>{calendarCells}</div>
            )}

            <div className={styles.agenda}>
              <h4 className={styles.agendaTitle}>
                Agenda {Number(selectedDate.slice(8, 10))}{" "}
                {MONTHS[Number(selectedDate.slice(5, 7)) - 1]}{" "}
                {selectedDate.slice(0, 4)}
              </h4>
              {(() => {
                const dayEvents = events.filter(
                  (e) =>
                    selectedDate >= e.eventDate &&
                    selectedDate <= (e.endDate ?? e.eventDate),
                );
                const dayStatus = getDayStatus(
                  selectedDate,
                  records,
                  leaves,
                  events,
                  statusOpts,
                );
                if (dayEvents.length === 0 && !dayStatus) {
                  return (
                    <p className={styles.agendaEmpty}>
                      Tidak ada event atau catatan kehadiran di tanggal ini.
                      Ketuk tanggal lain untuk melihat detailnya.
                    </p>
                  );
                }
                return (
                  <ul className={styles.agendaList}>
                    {dayStatus && (
                      <li className={styles.agendaItem}>
                        <span
                          className={styles.calendarStatusDot}
                          style={{ background: dayStatus.dot }}
                          aria-hidden="true"
                        />
                        <span>
                          Status presensi:{" "}
                          <strong style={{ color: dayStatus.text }}>
                            {dayStatus.label}
                          </strong>
                        </span>
                      </li>
                    )}
                    {dayEvents.map((ev) => (
                      <li key={ev.id} className={styles.agendaItem}>
                        <span
                          className={styles.legendDot}
                          style={{
                            background:
                              ev.tipe === "libur" ? "#7C3AED" : "#4338CA",
                          }}
                          aria-hidden="true"
                        />
                        <span className={styles.agendaItemText}>
                          <strong>{ev.title}</strong>
                          <span className={styles.agendaItemMeta}>
                            {ev.tipe === "libur" ? "Libur PKL" : "Event"}
                            {ev.endDate
                              ? ` · sampai ${formatDateShort(ev.endDate)}`
                              : ""}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                );
              })()}
            </div>
          </Card>

          <div className={styles.legendContainer} aria-label="Keterangan warna status presensi">
            {ATTENDANCE_LEGEND_KEYS.map((key) => {
              const meta = ATTENDANCE_STATUS_META[key];
              return (
                <span key={key} className={styles.legendItem}>
                  <span
                    className={styles.legendDot}
                    style={{ background: meta.dot }}
                    aria-hidden="true"
                  />
                  {meta.label}
                </span>
              );
            })}
            <span className={styles.legendItem}>
              <span
                className={styles.legendDot}
                style={{ background: CALENDAR_EVENT_META.dot }}
                aria-hidden="true"
              />
              Event
            </span>
          </div>
        </div>

        <div className={styles.sidebar}>
          {/* Upcoming Events */}
          <Card className={styles.sidebarCard} data-tour="kalender-events">
            <CardHeader
              title="Event Mendatang"
              action={
                <Badge tone="sky" className="text-xs">
                  {upcomingEvents.length}
                </Badge>
              }
            />
            <div className={styles.eventList}>
              {upcomingEvents.length === 0 ? (
                <div className={styles.emptyState}>
                  <CalendarOff className="h-8 w-8" style={{ color: "#64748B" }} />
                  <p>Tidak ada event mendatang dalam 7 hari ke depan. Event baru dari admin/pembimbing akan muncul di sini.</p>
                </div>
              ) : (
                upcomingEvents.map((ev) => {
                  const daysUntil = getDaysUntil(ev.eventDate);
                  return (
                    <div key={ev.id} className={styles.eventItem}>
                      <div
                        className={styles.eventDot}
                        style={{
                          background: ev.tipe === "libur" ? "#7C3AED" : "#4338CA",
                        }}
                      />
                      <div className={styles.eventInfo}>
                        <span className={styles.eventTitle}>{ev.title}</span>
                        <span className={styles.eventDate}>
                          {formatDateShort(ev.eventDate)}
                          {ev.endDate && ` — ${formatDateShort(ev.endDate)}`}
                        </span>
                      </div>
                      <Badge
                        tone={ev.tipe === "libur" ? "success" : "sky"}
                        className="text-xs"
                      >
                        {daysUntil === 0
                          ? "Hari ini"
                          : daysUntil === 1
                            ? "Besok"
                            : `${daysUntil} hari`}
                      </Badge>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          {/* Quick Stats */}
          <Card className={styles.sidebarCard} data-tour="kalender-summary">
            <CardHeader title="Ringkasan Bulan" />
            <div className={styles.quickStats}>
              <div className={styles.quickStatItem}>
                <span className={styles.quickStatLabel}>Total Hari Efektif</span>
                <span className={styles.quickStatValue}>{stats.total}</span>
              </div>
              <div className={styles.quickStatItem}>
                <span className={styles.quickStatLabel}>Hari Libur</span>
                <span className={styles.quickStatValue}>
                  {events.filter((e) => e.tipe === "libur").length}
                </span>
              </div>
              <div className={styles.quickStatItem}>
                <span className={styles.quickStatLabel}>Total Event</span>
                <span className={styles.quickStatValue}>
                  {events.filter((e) => e.tipe === "event").length}
                </span>
              </div>
              <div className={styles.quickStatItem}>
                <span className={styles.quickStatLabel}>Tingkat Kehadiran</span>
                <span
                  className={styles.quickStatHighlight}
                  style={{
                    color: stats.persentase >= 80 ? "#22C55E" : stats.persentase >= 60 ? "#FBBF24" : "#EF4444",
                  }}
                >
                  {stats.persentase}%
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
