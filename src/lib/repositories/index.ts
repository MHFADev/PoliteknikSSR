// ============================================================
// Repository Layer — Barrel & Registry (Neon)
// ============================================================
// Semua akses database melalui repository ini atau query builder
// server (lib/db/table). Provider tunggal: Neon Postgres via pg,
// atau store demo in-memory bila PKL_DEMO_MODE=1 (builder yang sama).
// Tidak ada lagi Supabase / DATABASE_PROVIDER switching.
// ============================================================

export type {
  User, UserRole, StudyProgram, StudentMentor, AttendanceSession,
  AttendanceRecord, AttendanceStatus, LeaveRequest, LeaveType,
  LeaveStatus, LogbookEntry, CalendarEvent, EventType,
  AllowedLocation, Announcement, AttendanceStatsQuery,
  AttendanceStats, MonthlyAttendance, CreateUserInput,
  CreateEventInput, CreateLeaveInput, CreateAnnouncementInput,
  CreateLocationInput, PendingUser,
} from "./types";

export type { IUserRepository } from "./interfaces/IUserRepository";
export type { IAttendanceRepository } from "./interfaces/IAttendanceRepository";
export type { ICalendarRepository } from "./interfaces/ICalendarRepository";
export type { ILeaveRepository } from "./interfaces/ILeaveRepository";
export type { ILogbookRepository } from "./interfaces/ILogbookRepository";
export type { IAnnouncementRepository } from "./interfaces/IAnnouncementRepository";
export type { ILocationRepository } from "./interfaces/ILocationRepository";
export type { IStudyProgramRepository } from "./interfaces/IStudyProgramRepository";
export type { IAuthProvider, AuthUser } from "./interfaces/IAuthProvider";
export type { IStorageProvider, StorageFile } from "./interfaces/IStorageProvider";

import type { IUserRepository } from "./interfaces/IUserRepository";
import type { IAttendanceRepository } from "./interfaces/IAttendanceRepository";
import type { ICalendarRepository } from "./interfaces/ICalendarRepository";
import type { ILeaveRepository } from "./interfaces/ILeaveRepository";
import type { ILogbookRepository } from "./interfaces/ILogbookRepository";
import type { IAnnouncementRepository } from "./interfaces/IAnnouncementRepository";
import type { ILocationRepository } from "./interfaces/ILocationRepository";
import type { IStudyProgramRepository } from "./interfaces/IStudyProgramRepository";
import {
  PgUserRepository, PgAttendanceRepository, PgCalendarRepository,
  PgLeaveRepository, PgLogbookRepository, PgAnnouncementRepository,
  PgLocationRepository, PgStudyProgramRepository,
} from "./postgresql";
import { PgStorageProvider } from "./postgresql/PgStorageProvider";
import type { IStorageProvider } from "./interfaces/IStorageProvider";

class RepositoryRegistry {
  private static _user: IUserRepository | null = null;
  private static _attendance: IAttendanceRepository | null = null;
  private static _calendar: ICalendarRepository | null = null;
  private static _leave: ILeaveRepository | null = null;
  private static _logbook: ILogbookRepository | null = null;
  private static _announcement: IAnnouncementRepository | null = null;
  private static _location: ILocationRepository | null = null;
  private static _studyProgram: IStudyProgramRepository | null = null;
  private static _storage: IStorageProvider | null = null;

  // Setter untuk dependency injection / testing
  static setUserRepository(repo: IUserRepository) { this._user = repo; }
  static setAttendanceRepository(repo: IAttendanceRepository) { this._attendance = repo; }
  static setCalendarRepository(repo: ICalendarRepository) { this._calendar = repo; }
  static setLeaveRepository(repo: ILeaveRepository) { this._leave = repo; }
  static setLogbookRepository(repo: ILogbookRepository) { this._logbook = repo; }
  static setAnnouncementRepository(repo: IAnnouncementRepository) { this._announcement = repo; }
  static setLocationRepository(repo: ILocationRepository) { this._location = repo; }
  static setStudyProgramRepository(repo: IStudyProgramRepository) { this._studyProgram = repo; }
  static setStorageProvider(repo: IStorageProvider) { this._storage = repo; }

  static getUserRepository() { return (this._user ??= new PgUserRepository()); }
  static getAttendanceRepository() { return (this._attendance ??= new PgAttendanceRepository()); }
  static getCalendarRepository() { return (this._calendar ??= new PgCalendarRepository()); }
  static getLeaveRepository() { return (this._leave ??= new PgLeaveRepository()); }
  static getLogbookRepository() { return (this._logbook ??= new PgLogbookRepository()); }
  static getAnnouncementRepository() { return (this._announcement ??= new PgAnnouncementRepository()); }
  static getLocationRepository() { return (this._location ??= new PgLocationRepository()); }
  static getStudyProgramRepository() { return (this._studyProgram ??= new PgStudyProgramRepository()); }
  static getStorageProvider() { return (this._storage ??= new PgStorageProvider()); }
}

export const Repositories = {
  users: () => RepositoryRegistry.getUserRepository(),
  attendance: () => RepositoryRegistry.getAttendanceRepository(),
  calendar: () => RepositoryRegistry.getCalendarRepository(),
  leave: () => RepositoryRegistry.getLeaveRepository(),
  logbook: () => RepositoryRegistry.getLogbookRepository(),
  announcement: () => RepositoryRegistry.getAnnouncementRepository(),
  location: () => RepositoryRegistry.getLocationRepository(),
  studyProgram: () => RepositoryRegistry.getStudyProgramRepository(),
  storage: () => RepositoryRegistry.getStorageProvider(),
};
