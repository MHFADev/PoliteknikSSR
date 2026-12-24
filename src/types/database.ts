/*
 * Tipe baris database Neon (subset yang dipakai kode).
 * Skema otoritatif: db/neon-schema.sql.
 */
export type Json =
  | string | number | boolean | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface CalendarEventRow {
  id: string;
  title: string;
  description: string | null;
  event_date: string;
  end_date: string | null;
  tipe: "libur" | "event";
  student_id: string | null;
  created_by: string;
  created_at: string;
}

export type Database = {
  public: {
    Tables: {
      calendar_events: {
        Row: CalendarEventRow;
        Insert: Partial<CalendarEventRow> & Pick<CalendarEventRow, "title" | "event_date" | "created_by">;
        Update: Partial<CalendarEventRow>;
      };
    };
  };
};
