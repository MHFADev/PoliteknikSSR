"use client";


import { useState, useEffect, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash as Trash2,
  Pencil as Edit,
  Spinner as Loader2,
  CalendarCheck,
  Users,
  CalendarDays,
  Search,
  Tag,
  Palette,
  X,
  Check,
} from "@coolicons/react";
import {
  CalendarCheck as CalendarCheckDuo,
  CalendarDays as CalendarDaysDuo,
  Users as UsersDuo,
} from "@coolicons/react/duotone/round";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/dashboard/StatCard";
import {
  getAllEvents,
  addEvent,
  updateEvent,
  deleteEvent,
  getAdminCalendarStats,
  getStudents,
  getCalendarAttendanceSummary,
  getCalendarAttendancePeople,
  getEvents,
  type CalendarPresentPerson,
} from "@/actions/kalender";
import {
  ATTENDANCE_LEGEND_KEYS,
  ATTENDANCE_STATUS_META,
  todayWib,
  type StaffDayCounts,
} from "@/lib/attendance-status";
import type { CalendarEvent, User } from "@/lib/repositories";
import { usePolling } from "@/lib/use-polling";
import { formatDate } from "@/lib/utils";
import styles from "@/styles/pages/dashboard/admin/Kalender.module.css";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusIcon } from "@/components/ui/StatusBadge";

interface EventTypeConfig {
  id: string;
  label: string;
  color: string;
  bgColor: string;
  textColor: string;
  dotColor: string;
}

const DEFAULT_EVENT_TYPES: EventTypeConfig[] = [
  {
    id: "libur",
    label: "Libur PKL",
    color: "#7C3AED",
    bgColor: "#F5F3FF",
    textColor: "#6D28D9",
    dotColor: "#7C3AED",
  },
  {
    id: "event",
    label: "Event",
    color: "#4338CA",
    bgColor: "#EEF2FF",
    textColor: "#4338CA",
    dotColor: "#4338CA",
  },
];

const COLOR_PRESETS = [
  "#22C55E",
  "#3B82F6",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
  "#F97316",
  "#3b82f6",
  "#6366F1",
];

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

function loadEventTypes(): EventTypeConfig[] {
  if (typeof window === "undefined") return DEFAULT_EVENT_TYPES;
  try {
    const saved = localStorage.getItem("calendar_event_types");
    if (saved) {
      const parsed = JSON.parse(saved);
      // Merge with defaults to ensure libur and event always exist
      const merged = [...DEFAULT_EVENT_TYPES];
      parsed.forEach((et: EventTypeConfig) => {
        if (!merged.find((m) => m.id === et.id)) {
          merged.push(et);
        }
      });
      return merged;
    }
  } catch {}
  return DEFAULT_EVENT_TYPES;
}

function saveEventTypes(types: EventTypeConfig[]) {
  try {
    localStorage.setItem("calendar_event_types", JSON.stringify(types));
  } catch {}
}

export function StaffCalendar({ variant = "admin" }: { variant?: "admin" | "pembimbing" }) {
  const canManageEvents = variant === "admin";
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [stats, setStats] = useState({
    totalEvents: 0,
    upcomingEvents: 0,
    totalSiswa: 0,
  });
  const [students, setStudents] = useState<User[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<string>("");
  const [showStudentPicker, setShowStudentPicker] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");

  // Event types management
  const [eventTypes, setEventTypes] = useState<EventTypeConfig[]>([]);
  const [showTypeManager, setShowTypeManager] = useState(false);
  const [editingType, setEditingType] = useState<EventTypeConfig | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [newTypeLabel, setNewTypeLabel] = useState("");
  const [newTypeColor, setNewTypeColor] = useState(COLOR_PRESETS[0]);

  // Selected event type in form
  const [selectedEventType, setSelectedEventType] = useState("event");
  const [selectedDate, setSelectedDate] = useState(() => todayWib());
  const [attendanceDays, setAttendanceDays] = useState<Record<string, StaffDayCounts>>({});
  const [presentPeople, setPresentPeople] = useState<Record<string, CalendarPresentPerson[]>>({});
  const [totalScopeStudents, setTotalScopeStudents] = useState(0);
  const [presetDate, setPresetDate] = useState("");

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  useEffect(() => {
    setEventTypes(loadEventTypes());
  }, []);

  const loadData = useCallback(
    (silent = false) => {
      if (!silent) setLoading(true);
      Promise.all([
        canManageEvents ? getAllEvents(search || undefined) : getEvents(year, month + 1),
        canManageEvents
          ? getAdminCalendarStats()
          : Promise.resolve({ totalEvents: 0, upcomingEvents: 0, totalSiswa: 0 }),
        canManageEvents ? getStudents() : Promise.resolve([]),
        getCalendarAttendanceSummary(year, month + 1),
        getCalendarAttendancePeople(year, month + 1),
      ]).then(([evts, st, stds, summary, people]) => {
        setEvents(evts as unknown as CalendarEvent[]);
        setStats(st);
        setStudents(stds as unknown as User[]);
        setAttendanceDays(summary.days);
        setPresentPeople(people);
        setTotalScopeStudents(summary.totalStudents);
        if (!silent) setLoading(false);
      });
    },
    [search, year, month, canManageEvents],
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Polling pengganti realtime kalender (20 dtk, tab terlihat saja).
  usePolling(() => loadData(true));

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
  const todayStr = todayWib();

  const monthEvents = events.filter((ev) => {
    const d = ev.eventDate.slice(0, 7);
    const target = `${year}-${String(month + 1).padStart(2, "0")}`;
    return d === target;
  });

  const eventMap = new Map<string, CalendarEvent[]>();
  monthEvents.forEach((ev) => {
    if (!eventMap.has(ev.eventDate)) eventMap.set(ev.eventDate, []);
    eventMap.get(ev.eventDate)!.push(ev);
  });

  function getEventsForDate(dateStr: string) {
    return events.filter((ev) => ev.eventDate === dateStr);
  }

  function getEventTypeConfig(tipe: string): EventTypeConfig {
    return (
      eventTypes.find((et) => et.id === tipe) || {
        id: tipe,
        label: tipe,
        color: "#64748B",
        bgColor: "rgba(100, 116, 139, 0.12)",
        textColor: "#475569",
        dotColor: "#64748B",
      }
    );
  }

  function openAdd(date?: string) {
    setEditing(null);
    setPresetDate(date ?? "");
    setSelectedStudent("");
    setSelectedEventType("event");
    setError(null);
    setModalOpen(true);
  }

  function openEdit(ev: CalendarEvent) {
    setEditing(ev);
    setSelectedStudent(ev.studentId ?? "");
    setSelectedEventType(ev.tipe);
    setError(null);
    setModalOpen(true);
  }

  const filteredStudents = students.filter(
    (s) =>
      s.fullName.toLowerCase().includes(studentSearch.toLowerCase()) ||
      s.identityNumber?.toLowerCase().includes(studentSearch.toLowerCase()) ||
      s.studyProgramName?.toLowerCase().includes(studentSearch.toLowerCase()),
  );

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const form = new FormData(e.currentTarget);
    const title = form.get("title") as string;
    const description = (form.get("description") as string) || null;
    const event_date = form.get("event_date") as string;
    const end_date = (form.get("end_date") as string) || null;
    const tipe = selectedEventType as "libur" | "event";
    const student_id = (form.get("student_id") as string) || null;

    if (!title || !event_date) {
      setError("Judul dan tanggal harus diisi.");
      setIsSubmitting(false);
      return;
    }

    let result;
    if (editing) {
      result = await updateEvent(
        editing.id,
        title,
        description,
        event_date,
        end_date,
        tipe,
        student_id,
      );
    } else {
      result = await addEvent(
        title,
        description,
        event_date,
        end_date,
        tipe,
        student_id,
      );
    }

    setIsSubmitting(false);
    if (!result.success) {
      setError(result.message ?? "Gagal menyimpan.");
      return;
    }

    setModalOpen(false);
    setEditing(null);
    loadData();
  }

  async function handleDelete(id: string) {
    setConfirmDeleteId(id);
  }

  const confirmDeleteAction = async () => {
    if (!confirmDeleteId) return;
    await deleteEvent(confirmDeleteId);
    setConfirmDeleteId(null);
    loadData();
  }

  // Event type management
  function addEventType() {
    if (!newTypeLabel.trim()) return;
    const id = `custom_${Date.now()}`;
    const newType: EventTypeConfig = {
      id,
      label: newTypeLabel.trim(),
      color: newTypeColor,
      bgColor: `${newTypeColor}1F`,
      textColor: newTypeColor,
      dotColor: newTypeColor,
    };
    const updated = [...eventTypes, newType];
    setEventTypes(updated);
    saveEventTypes(updated);
    setNewTypeLabel("");
    setNewTypeColor(COLOR_PRESETS[0]);
  }

  function deleteEventType(id: string) {
    if (["libur", "event"].includes(id)) return; // Can't delete defaults
    const updated = eventTypes.filter((et) => et.id !== id);
    setEventTypes(updated);
    saveEventTypes(updated);
  }

  function updateEventType(id: string, label: string, color: string) {
    const updated = eventTypes.map((et) =>
      et.id === id
        ? {
            ...et,
            label,
            color,
            bgColor: `${color}1F`,
            textColor: color,
            dotColor: color,
          }
        : et,
    );
    setEventTypes(updated);
    saveEventTypes(updated);
    setEditingType(null);
  }

  const calendarCells = [];
  for (let i = 0; i < firstDay; i++) {
    calendarCells.push(
      <div key={`empty-${i}`} className={styles.calendarCell} />,
    );
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayEvents = getEventsForDate(dateStr);
    const dayCounts = attendanceDays[dateStr];
    const isToday = dateStr === todayStr;

    const isSelected = dateStr === selectedDate;
    calendarCells.push(
      <div
        key={day}
        role="button"
        tabIndex={0}
        aria-label={`${day} ${MONTHS[month]} ${year}${isToday ? ", hari ini" : ""}${dayCounts ? `, masuk ${dayCounts.hadir}, terlambat ${dayCounts.telat}, izin ${dayCounts.izin}, sakit ${dayCounts.sakit}, alfa ${dayCounts.alfa}` : ""}${dayEvents.length ? `, ${dayEvents.length} event` : ""}`}
        aria-pressed={isSelected}
        onClick={() => setSelectedDate(dateStr)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSelectedDate(dateStr);
          }
        }}
        className={`${styles.calendarCell} ${isToday ? styles.calendarCellToday : ""} ${isSelected ? styles.calendarCellSelected : ""}`}
      >
        <div
          className={`${styles.calendarDayNumber} ${isToday ? styles.calendarDayToday : styles.calendarDayNormal}`}
        >
          {day}
        </div>
        {dayCounts && (
          <div className={styles.attendanceChips} aria-hidden="true">
            {ATTENDANCE_LEGEND_KEYS.filter(
              (key) => key !== "libur" && dayCounts[key as keyof StaffDayCounts] > 0,
            ).map((key) => {
              const meta = ATTENDANCE_STATUS_META[key];
              return (
                <span
                  key={key}
                  className={styles.attendanceChip}
                  style={{ background: meta.bg, color: meta.text }}
                  title={`${meta.label}: ${dayCounts[key as keyof StaffDayCounts]}`}
                >
                  <StatusIcon status={key} />
                  {dayCounts[key as keyof StaffDayCounts]}
                </span>
              );
            })}
          </div>
        )}
        {(presentPeople[dateStr]?.length ?? 0) > 0 && (
          <div className={styles.presentStack} aria-label={`${presentPeople[dateStr].length} siswa hadir`}>
            {presentPeople[dateStr].slice(0, 4).map((person) => (
              <span
                key={person.studentId}
                className={`${styles.presentAvatar} ${person.status === "telat" ? styles.presentAvatarLate : ""}`}
                data-tooltip={`${person.fullName} · ${person.status === "telat" ? "Terlambat" : "Masuk"} ${new Date(person.scannedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" })}`}
                title={`${person.fullName} · ${person.status === "telat" ? "Terlambat" : "Masuk"}`}
              >
                {person.avatarUrl ? (
                  <img src={person.avatarUrl} alt={person.fullName} loading="lazy" />
                ) : (
                  person.fullName.charAt(0).toUpperCase()
                )}
              </span>
            ))}
            {presentPeople[dateStr].length > 4 && (
              <span className={`${styles.presentAvatar} ${styles.presentMore}`} title={`${presentPeople[dateStr].length - 4} siswa hadir lainnya`}>
                +{presentPeople[dateStr].length - 4}
              </span>
            )}
          </div>
        )}
        <div className={styles.calendarEvents}>
          {dayEvents.slice(0, 2).map((ev) => {
            const typeConfig = getEventTypeConfig(ev.tipe);
            return (
              <button
                key={ev.id}
                type="button"
                title={ev.title}
                aria-label={canManageEvents ? `Edit event ${ev.title}` : `Event ${ev.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (canManageEvents) openEdit(ev);
                  else setSelectedDate(dateStr);
                }}
                className={styles.calendarEventItem}
                style={{
                  background: typeConfig.bgColor,
                  color: typeConfig.textColor,
                }}
              >
                <span className="truncate flex items-center gap-1"><StatusIcon status={ev.tipe} />{ev.title}</span>
              </button>
            );
          })}
          {dayEvents.length > 2 && (
            <span className={styles.eventMoreText}>
              +{dayEvents.length - 2} lainnya
            </span>
          )}
        </div>
      </div>,
    );
  }

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeaderRow}>
        <div className={styles.pageHeader}>
          <h1>{canManageEvents ? "Kalender PKL" : "Kalender Siswa Bimbingan"}</h1>
          <p>
            {canManageEvents
              ? "Lihat siapa yang hadir tiap tanggal, atur event dan libur PKL."
              : "Foto siswa bimbinganmu yang hadir muncul di tiap tanggal. Ketuk tanggal untuk detail lengkapnya."}
          </p>
        </div>
        {canManageEvents && <div className={styles.headerActions}>
          <Button
            variant="ghost"
            onClick={() => setShowTypeManager(true)}
            className={styles.typeManagerBtn}
          >
            <Tag className="h-4 w-4" /> Kelola Tipe
          </Button>
          <Button onClick={() => openAdd()} className={styles.addBtn}>
            <Plus className="h-4 w-4" /> Tambah Event
          </Button>
        </div>}
      </div>

      <div className={styles.statGrid}>
        <StatCard
          label="Total Event"
          value={stats.totalEvents}
          icon={<CalendarDaysDuo className="h-5 w-5" />}
          accent="teal"
        />
        <StatCard
          label="Event Mendatang"
          value={stats.upcomingEvents}
          icon={<CalendarCheckDuo className="h-5 w-5" />}
          accent="sky"
        />
        <StatCard
          label={canManageEvents ? "Total Siswa" : "Siswa Bimbingan"}
          value={canManageEvents ? stats.totalSiswa : totalScopeStudents}
          icon={<UsersDuo className="h-5 w-5" />}
          accent="sun"
        />
      </div>

      <Card>
        <div className={styles.calendarNav}>
          <div className={styles.calendarNavGroup}>
            <Button variant="ghost" onClick={prevMonth} aria-label="Bulan sebelumnya">
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button variant="ghost" onClick={goToday}>
              Hari Ini
            </Button>
            <Button variant="ghost" onClick={nextMonth} aria-label="Bulan berikutnya">
              <ChevronRight className="h-5 w-5" />
            </Button>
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
            <Loader2 className="h-6 w-6 animate-spin text-steel" />
          </div>
        ) : (
          <div className={styles.calendarGrid}>{calendarCells}</div>
        )}

        <div className={styles.agenda}>
          <div className={styles.agendaHeader}>
            <h4 className={styles.agendaTitle}>
              Agenda {Number(selectedDate.slice(8, 10))}{" "}
              {MONTHS[Number(selectedDate.slice(5, 7)) - 1]}{" "}
              {selectedDate.slice(0, 4)}
            </h4>
            {canManageEvents && (
              <Button variant="ghost" onClick={() => openAdd(selectedDate)}>
                <Plus className="h-4 w-4" /> Tambah di tanggal ini
              </Button>
            )}
          </div>
          {attendanceDays[selectedDate] && (
            <div className={styles.agendaSummary}>
              <span className={styles.agendaSummaryTitle}>
                Ringkasan presensi ({attendanceDays[selectedDate].total} siswa)
              </span>
              <span className={styles.attendanceChips}>
                {ATTENDANCE_LEGEND_KEYS.filter((key) => key !== "libur").map(
                  (key) => {
                    const meta = ATTENDANCE_STATUS_META[key];
                    const count =
                      attendanceDays[selectedDate][key as keyof StaffDayCounts];
                    return (
                      <span
                        key={key}
                        className={styles.attendanceChip}
                        style={{ background: meta.bg, color: meta.text }}
                      >
                        <StatusIcon status={key} />
                        {meta.label} {count}
                      </span>
                    );
                  },
                )}
              </span>
            </div>
          )}
          <div className={styles.presentPanel}>
            <h5 className={styles.presentTitle}>
              Yang hadir ({presentPeople[selectedDate]?.length ?? 0})
            </h5>
            {(presentPeople[selectedDate]?.length ?? 0) === 0 ? (
              <p className={styles.presentEmpty}>
                Belum ada siswa {canManageEvents ? "" : "bimbinganmu "}yang tercatat hadir di tanggal ini.
              </p>
            ) : (
              <ul className={styles.presentList}>
                {presentPeople[selectedDate].map((person) => (
                  <li key={person.studentId} className={styles.presentItem}>
                    <span className={`${styles.presentPhoto} ${person.status === "telat" ? styles.presentAvatarLate : ""}`}>
                      {person.avatarUrl ? (
                        <img src={person.avatarUrl} alt={`Foto ${person.fullName}`} loading="lazy" />
                      ) : (
                        person.fullName.charAt(0).toUpperCase()
                      )}
                    </span>
                    <span className={styles.presentInfo}>
                      <strong>{person.fullName}</strong>
                      <span>
                        {[person.identityNumber, person.kelas, person.jurusan].filter(Boolean).join(" · ") || "Identitas belum lengkap"}
                      </span>
                      {person.schoolName && <span>Asal sekolah: {person.schoolName}</span>}
                    </span>
                    <span className={styles.presentMeta}>
                      <span className={person.status === "telat" ? styles.presentLateBadge : styles.presentBadge}>
                        {person.status === "telat" ? "Terlambat" : "Masuk"}
                      </span>
                      <time dateTime={person.scannedAt}>
                        {new Date(person.scannedAt).toLocaleTimeString("id-ID", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Asia/Jakarta",
                        })} WIB
                      </time>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {getEventsForDate(selectedDate).length === 0 ? (
            <p className={styles.agendaEmpty}>
              Tidak ada event di tanggal ini.{canManageEvents ? " Ketuk tanggal lain, atau tambah event baru di tanggal ini." : ""}
            </p>
          ) : (
            <ul className={styles.agendaList}>
              {getEventsForDate(selectedDate).map((ev) => {
                const typeConfig = getEventTypeConfig(ev.tipe);
                return (
                  <li key={ev.id} className={styles.agendaItem}>
                    <span style={{ color: typeConfig.dotColor, display: "inline-flex" }}><StatusIcon status={ev.tipe} /></span>
                    <span className={styles.agendaItemText}>
                      <strong>{ev.title}</strong>
                      <span className={styles.agendaItemMeta}>
                        {typeConfig.label}
                        {ev.endDate ? ` · sampai ${formatDate(ev.endDate)}` : ""}
                      </span>
                    </span>
                    {canManageEvents && <span className={styles.agendaActions}>
                      <button
                        type="button"
                        onClick={() => openEdit(ev)}
                        className={styles.eventListActionBtn}
                        aria-label={canManageEvents ? `Edit event ${ev.title}` : `Event ${ev.title}`}
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(ev.id)}
                        className={styles.eventListActionBtn}
                        aria-label={`Hapus event ${ev.title}`}
                      >
                        <Trash2 className="h-4 w-4 text-danger" />
                      </button>
                    </span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      <div className={styles.legendContainer} aria-label="Keterangan warna">
        {ATTENDANCE_LEGEND_KEYS.map((key) => {
          const meta = ATTENDANCE_STATUS_META[key];
          return (
            <span key={key} className={styles.legendItem}>
              <span style={{ color: meta.dot, display: "inline-flex" }}><StatusIcon status={key} /></span>{" "}
              {meta.label}
            </span>
          );
        })}
        {eventTypes
          .filter((et) => et.id !== "libur")
          .map((et) => (
          <span key={et.id} className={styles.legendItem}>
            <span style={{ color: et.dotColor, display: "inline-flex" }}><StatusIcon status={et.id} /></span>{" "}
            {et.label}
          </span>
        ))}
      </div>

      {canManageEvents && <Card className={styles.eventListCard}>
        <CardHeader
          title="Semua Event"
          action={
            <div className={styles.searchWrapper}>
              <Search className={styles.searchIcon} />
              <input
                aria-label="Cari event atau siswa"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari event atau siswa..."
                className={styles.searchInput}
              />
            </div>
          }
        />
        <div className={styles.eventList}>
          {loading ? (
            <div className={styles.loadingSpinner}>
              <Loader2 className="h-5 w-5 animate-spin text-steel" />
            </div>
          ) : events.length === 0 ? (
            <p className={styles.emptyText}>Belum ada event. Tambah event pertama lewat tombol &quot;Tambah Event&quot; di atas, atau ketuk tanggal di kalender.</p>
          ) : (
            events.map((ev) => {
              const typeConfig = getEventTypeConfig(ev.tipe);
              return (
                <div key={ev.id} className={styles.eventListItem}>
                  <div className={styles.eventListInfo}>
                    <span style={{ color: typeConfig.dotColor, display: "inline-flex" }}><StatusIcon status={ev.tipe} className="h-5 w-5" /></span>
                    <div className="min-w-0">
                      <p className={styles.eventListTitle}>{ev.title}</p>
                      <p className={styles.eventListMeta}>
                        <Badge
                          tone="neutral"
                          className="text-xs"
                        >
                          {typeConfig.label}
                        </Badge>
                        <span>
                          {formatDate(ev.eventDate)}
                          {ev.endDate && ` — ${formatDate(ev.endDate)}`}
                          {ev.creatorName && ` · ${ev.creatorName}`}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className={styles.eventListActions}>
                    <button
                      onClick={() => openEdit(ev)}
                      className={styles.eventListActionBtn}
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(ev.id)}
                      className={styles.eventListActionBtn}
                    >
                      <Trash2 className="h-4 w-4 text-danger" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>}

      {/* Add/Edit Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
          setError(null);
        }}
        title={editing ? "Edit Event" : "Tambah Event"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className={styles.formField}>
            <label className={styles.formLabel}>Judul</label>
            <input
              name="title"
              type="text"
              required
              defaultValue={editing?.title ?? ""}
              placeholder="Judul event..."
              className={styles.formInput}
            />
          </div>
          <div className={styles.formField}>
            <label className={styles.formLabel}>Deskripsi (opsional)</label>
            <textarea
              name="description"
              rows={2}
              defaultValue={editing?.description ?? ""}
              placeholder="Keterangan..."
              className={styles.formTextarea}
            />
          </div>
          <div className={styles.formGrid2Col}>
            <div className={styles.formField}>
              <label className={styles.formLabel}>Tanggal Mulai</label>
              <input
                name="event_date"
                type="date"
                required
                defaultValue={editing?.eventDate ?? presetDate}
                className={styles.formInput}
              />
            </div>
            <div className={styles.formField}>
              <label className={styles.formLabel}>
                Tanggal Selesai (opsional)
              </label>
              <input
                name="end_date"
                type="date"
                defaultValue={editing?.endDate ?? ""}
                className={styles.formInput}
              />
            </div>
          </div>
          <div className={styles.formField}>
            <label className={styles.formLabel}>Tipe Kegiatan</label>
            <div className={styles.eventTypeGrid}>
              {eventTypes.map((et) => (
                <button
                  key={et.id}
                  type="button"
                  onClick={() => setSelectedEventType(et.id)}
                  className={`${styles.eventTypeOption} ${selectedEventType === et.id ? styles.eventTypeActive : ""}`}
                  style={{
                    borderColor:
                      selectedEventType === et.id ? et.color : undefined,
                    background:
                      selectedEventType === et.id ? et.bgColor : undefined,
                  }}
                >
                  <span
                    className={styles.eventTypeDot}
                    style={{ background: et.color }}
                  />
                  <span>{et.label}</span>
                </button>
              ))}
            </div>
            <input type="hidden" name="tipe" value={selectedEventType} />
          </div>
          <div className={styles.formField}>
            <label className={styles.formLabel}>
              Siswa (opsional — kosongkan jika untuk semua)
            </label>
            <div className="relative">
              <input
                value={
                  showStudentPicker
                    ? studentSearch
                    : editing
                      ? students.find((s) => s.id === editing?.studentId)
                          ?.fullName || "Semua Siswa"
                      : selectedStudent
                        ? students.find((s) => s.id === selectedStudent)
                            ?.fullName || "Semua Siswa"
                        : "Semua Siswa"
                }
                onChange={(e) => {
                  setShowStudentPicker(true);
                  setStudentSearch(e.target.value);
                }}
                onFocus={() => setShowStudentPicker(true)}
                placeholder="Cari siswa..."
                className={styles.studentPickerInput}
              />
              {showStudentPicker && (
                <div className={styles.studentPickerDropdown}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStudent("");
                      setShowStudentPicker(false);
                      setStudentSearch("");
                    }}
                    className={`${styles.studentPickerOption} ${!selectedStudent ? styles.studentPickerOptionActive : ""}`}
                  >
                    Semua Siswa (Global)
                  </button>
                  {filteredStudents.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedStudent(s.id);
                        setShowStudentPicker(false);
                        setStudentSearch("");
                      }}
                      className={`${styles.studentPickerOption} ${selectedStudent === s.id ? styles.studentPickerOptionActive : ""}`}
                    >
                      <span className={styles.studentPickerName}>
                        {s.fullName}
                      </span>
                      <span className={styles.studentPickerMeta}>
                        {s.studyProgramName || "-"}
                      </span>
                    </button>
                  ))}
                  {filteredStudents.length === 0 && (
                    <p className={styles.studentPickerEmpty}>Tidak ditemukan</p>
                  )}
                </div>
              )}
              <input type="hidden" name="student_id" value={selectedStudent} />
            </div>
          </div>
          {error && <p className={styles.formError}>{error}</p>}
          <div className={styles.formActions}>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
                setError(null);
              }}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Simpan" : "Tambah"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Event Type Manager Modal */}
      <Modal
        open={showTypeManager}
        onClose={() => {
          setShowTypeManager(false);
          setEditingType(null);
          setNewTypeLabel("");
        }}
        title="Kelola Tipe Kegiatan"
      >
        <div className={styles.typeManagerContent}>
          <div className={styles.typeList}>
            {eventTypes.map((et) => (
              <div key={et.id} className={styles.typeItem}>
                {editingType?.id === et.id ? (
                  <div className={styles.typeEditForm}>
                    <input
                      value={editingType.label}
                      onChange={(e) =>
                        setEditingType({ ...editingType, label: e.target.value })
                      }
                      className={styles.typeEditInput}
                      placeholder="Nama tipe"
                    />
                    <div className={styles.colorPickerRow}>
                      {COLOR_PRESETS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setEditingType({ ...editingType, color: c })
                          }
                          className={`${styles.colorDot} ${editingType.color === c ? styles.colorDotActive : ""}`}
                          style={{ background: c }}
                        />
                      ))}
                    </div>
                    <div className={styles.typeEditActions}>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setEditingType(null)}
                        className="text-xs"
                      >
                        Batal
                      </Button>
                      <Button
                        type="button"
                        onClick={() =>
                          updateEventType(
                            editingType.id,
                            editingType.label,
                            editingType.color,
                          )
                        }
                        className="text-xs"
                      >
                        Simpan
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className={styles.typeItemContent}>
                    <div className={styles.typeItemInfo}>
                      <span
                        className={styles.typeItemDot}
                        style={{ background: et.color }}
                      />
                      <span className={styles.typeItemLabel}>{et.label}</span>
                      {["libur", "event"].includes(et.id) && (
                        <Badge tone="neutral" className="text-xs opacity-60">
                          Default
                        </Badge>
                      )}
                    </div>
                    <div className={styles.typeItemActions}>
                      <button
                        onClick={() => setEditingType(et)}
                        className={styles.typeActionBtn}
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                      {!["libur", "event"].includes(et.id) && (
                        <button
                          onClick={() => deleteEventType(et.id)}
                          className={styles.typeActionBtnDanger}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className={styles.addTypeSection}>
            <div className={styles.sectionDivider}>
              <span>Tipe Baru</span>
            </div>
            <div className={styles.addTypeForm}>
              <input
                value={newTypeLabel}
                onChange={(e) => setNewTypeLabel(e.target.value)}
                placeholder="Nama tipe kegiatan..."
                className={styles.typeEditInput}
              />
              <div className={styles.colorPickerRow}>
                {COLOR_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewTypeColor(c)}
                    className={`${styles.colorDot} ${newTypeColor === c ? styles.colorDotActive : ""}`}
                    style={{ background: c }}
                  />
                ))}
              </div>
              <Button
                type="button"
                onClick={addEventType}
                disabled={!newTypeLabel.trim()}
                className="w-full"
              >
                <Plus className="h-4 w-4" /> Tambah Tipe
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={confirmDeleteAction}
        title="Hapus Event"
        message="Hapus event ini?"
        confirmLabel="Hapus"
        variant="danger"
      />
    </div>
  );
}
