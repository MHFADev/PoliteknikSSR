export function formatStudyProgram(nama?: string|null, schoolName?: string|null): string {
  if (!nama) return "-";
  return schoolName?.trim() ? `${nama} — ${schoolName.trim()}` : nama;
}
