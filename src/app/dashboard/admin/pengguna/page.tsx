import { createDbClient } from "@/lib/db/table";
import { Card, CardHeader } from "@/components/ui/Card";
import { AddStudentModal } from "@/components/admin/AddStudentModal";
import { AddMentorModal } from "@/components/admin/AddMentorModal";
import { PendingApprovals } from "@/components/admin/PendingApprovals";
import { UserActionsMenu } from "@/components/admin/UserActionsMenu";
import { ToastViewport } from "@/components/ui/Toast";
import { getPendingUsers } from "@/actions/admin";
import styles from "@/styles/pages/dashboard/admin/Pengguna.module.css";
import { getSessionUser } from "@/lib/auth/session";
import { RoleBadge } from "@/components/ui/RoleBadge";
import { AccessManager } from "@/components/admin/AccessManager";
import { PermissionBadges } from "@/components/ui/PermissionBadges";
import { hasPermission, effectivePermissions } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

const ROLE_BADGES: Record<string, { label: string; className: string }> = {
  root: { label: "Root", className: styles.roleRoot },
  owner: { label: "Owner", className: styles.roleOwner },
  admin: { label: "Admin", className: styles.roleAdmin },
  pembimbing: { label: "Pembimbing", className: styles.rolePembimbing },
  siswa: { label: "Siswa", className: styles.roleSiswa },
};

type Profile = {
  id: string;
  full_name: string;
  identity_number: string | null;
  kelas: string | null;
  schoolName: string | null;
  school_name?: string | null;
  role: string;
  approved: boolean | null;
  created_at: string;
  avatar_url: string | null;
  custom_permissions?: Record<string, boolean> | null;
  study_programs: { nama: string; school_name?: string | null } | null;
};

export default async function AdminUsersPage({ searchParams }: { searchParams?: { q?: string; role?: string; status?: string } }) {
  const db = createDbClient();

  const currentUser = await getSessionUser();
  const { data: myProfile } = currentUser
    ? await db
        .from("profiles")
        .select("role, custom_permissions")
        .eq("id", currentUser.id)
        .single()
    : { data: null };

  const baseSelect = "id, full_name, identity_number, kelas, school_name, role, approved, created_at, jurusan_id, avatar_url, study_programs!left(nama, school_name)";
  let { data } = await db.from("profiles").select(`${baseSelect}, custom_permissions`)
    .neq("role", "owner").neq("role", "root").order("created_at", { ascending: false });
  if (!data) {
    ({ data } = await db.from("profiles").select(baseSelect.replace("nama, school_name", "nama").replace("school_name,", ""))
      .neq("role", "owner").neq("role", "root").order("created_at", { ascending: false }));
  }
  if (!data) {
    ({ data } = await db.from("profiles").select(baseSelect.replace("nama, school_name", "nama").replace("school_name,", ""))
      .neq("role", "owner").neq("role", "root").order("created_at", { ascending: false }));
  }
  const allProfiles = (data ?? []) as unknown as Profile[];

  const myPermissions = myProfile
    ? effectivePermissions(myProfile.role as never, (myProfile as {custom_permissions?: unknown}).custom_permissions ?? null)
    : [];
  const canManageUsers = myPermissions.includes("users.manage");
  const canManageAccess =
    myProfile?.role === "owner" || myProfile?.role === "root" || myPermissions.includes("access.manage");
  if (myProfile && !canManageUsers && !canManageAccess) {
    return (<div className={styles.pageContainer}><div className={styles.pageHeader}><h1>Kelola Pengguna</h1><p role="alert">Kamu tidak punya hak “Kelola pengguna” atau “Atur hak akses pengguna”. Minta owner mengaktifkannya lewat tombol Hak Akses di daftar pengguna.</p></div></div>);
  }
  const pendingUsers = await getPendingUsers();
  const pendingIds = new Set(pendingUsers.map((u) => u.id));

  // Status dibedakan dari data yang ada: approved=false + ada di daftar
  // pending (metadata belum approved, belum diblokir) = menunggu;
  // approved=false tanpa pending = diblokir.
  function statusOf(p: Profile) {
    if (p.approved) return { label: "Aktif", short: "Aktif", className: styles.statusActive };
    if (pendingIds.has(p.id))
      return { label: "Menunggu persetujuan", short: "Menunggu", className: styles.statusPending };
    return { label: "Diblokir", short: "Diblokir", className: styles.statusBlocked };
  }

  function jurusanOf(p: Profile) {
    return p.study_programs?.nama || null;
  }

  function schoolOf(p: Profile) {
    return p.school_name || p.study_programs?.school_name || null;
  }

  const q = (searchParams?.q ?? "").trim().toLowerCase().slice(0, 80);
  const roleFilter = ["siswa", "pembimbing", "admin"].includes(searchParams?.role ?? "") ? searchParams!.role! : "";
  const statusFilter = ["aktif", "menunggu", "diblokir"].includes(searchParams?.status ?? "") ? searchParams!.status! : "";
  const isFiltered = Boolean(q || roleFilter || statusFilter);
  const profiles = allProfiles.filter((p) => {
    if (roleFilter && p.role !== roleFilter) return false;
    if (statusFilter && statusOf(p).short.toLowerCase() !== statusFilter) return false;
    if (!q) return true;
    const hay = [p.full_name, p.identity_number, p.kelas, jurusanOf(p), schoolOf(p), p.role]
      .filter(Boolean).join(" ").toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  });

  function avatar(p: Profile) {
    return (
      <span className={styles.avatar} aria-hidden="true">
        {p.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.avatar_url} alt="" className={styles.avatarImg} />
        ) : (
          p.full_name?.charAt(0).toUpperCase() || "?"
        )}
      </span>
    );
  }

  function accessButton(p: Profile) {
    if (!canManageAccess || currentUser?.id === p.id) return null;
    if (p.role === "owner" || p.role === "root") return null;
    return (
      <AccessManager
        userId={p.id}
        userName={p.full_name}
        role={p.role}
        custom={p.custom_permissions ?? null}
        callerRole={myProfile?.role ?? "admin"}
        callerPermissions={myPermissions}
      />
    );
  }

  function dotsMenu(p: Profile) {
    if (!canManageUsers) return null;
    return (
      <UserActionsMenu
        userId={p.id}
        userName={p.full_name}
        currentRole={p.role}
        isApproved={p.approved ?? false}
        currentUserId={currentUser?.id}
        callerRole={myProfile?.role ?? "admin"}
      />
    );
  }

  function menu(p: Profile) {
    return (
      <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {accessButton(p)}
        {dotsMenu(p)}
      </span>
    );
  }

  return (
    <div className={styles.pageContainer}>
      <div className={styles.pageHeader}>
        <h1>Kelola Pengguna</h1>
        <p>
          {canManageUsers
            ? "Lihat dan kelola semua pengguna (siswa, pembimbing, dan admin)."
            : "Kamu diberi hak mengatur hak akses pengguna lain oleh owner."}
        </p>
      </div>

      {canManageUsers && (
        <Card className={styles.outerCard}>
          <CardHeader title="Registrasi Menunggu Persetujuan" />
          <PendingApprovals pendingUsers={pendingUsers} />
        </Card>
      )}

      <Card className={styles.outerCard}>
        <CardHeader title="Daftar Pengguna" action={canManageUsers ? <span style={{display:"inline-flex",gap:8,flexWrap:"wrap"}}><AddMentorModal /><AddStudentModal /></span> : undefined} />

        {allProfiles.length === 0 ? (
          <div className={styles.emptyState}>
            <p>Belum ada pengguna.</p>
            <p className={styles.emptyHint}>
              Tambahkan siswa pertama lewat tombol Tambah Siswa di atas, atau
              tunggu pendaftaran baru masuk ke daftar persetujuan.
            </p>
          </div>
        ) : (
          <>
            <form method="get" className={styles.filterBar} role="search" aria-label="Cari dan saring pengguna">
              <label className={styles.filterField}>
                <span>Cari pengguna</span>
                <input type="search" name="q" defaultValue={searchParams?.q ?? ""} placeholder="Nama, NIS/NIP, kelas, jurusan, sekolah" autoComplete="off" />
              </label>
              <label className={styles.filterField}>
                <span>Role</span>
                <select name="role" defaultValue={roleFilter}>
                  <option value="">Semua role</option>
                  <option value="siswa">Siswa</option>
                  <option value="pembimbing">Pembimbing</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              <label className={styles.filterField}>
                <span>Status</span>
                <select name="status" defaultValue={statusFilter}>
                  <option value="">Semua status</option>
                  <option value="aktif">Aktif</option>
                  <option value="menunggu">Menunggu</option>
                  <option value="diblokir">Diblokir</option>
                </select>
              </label>
              <button type="submit" className={styles.filterButton}>Cari</button>
              {isFiltered && <a href="/dashboard/admin/pengguna" className={styles.filterReset}>Reset</a>}
            </form>
            <p className={styles.filterCount} role="status">
              Menampilkan {profiles.length} dari {allProfiles.length} pengguna{isFiltered ? " sesuai saringan" : ""}.
            </p>
            {profiles.length === 0 ? (
              <div className={styles.emptyState}>
                <p>Tidak ada pengguna yang cocok.</p>
                <p className={styles.emptyHint}>Coba kata kunci lain, atau <a href="/dashboard/admin/pengguna">reset saringan</a> untuk melihat semua pengguna.</p>
              </div>
            ) : (<>
            {/* Desktop / tablet lebar: tabel */}
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <colgroup><col className={styles.colName}/><col className={styles.colId}/><col className={styles.colKelas}/><col className={styles.colJurusan}/><col className={styles.colSekolah}/><col className={styles.colRole}/><col className={styles.colStatus}/><col className={styles.colHak}/><col className={styles.colAksi}/></colgroup>
                <thead>
                  <tr>
                    <th>Nama</th>
                    <th>NIS/NIP</th>
                    <th>Kelas</th>
                    <th>Jurusan</th>
                    <th>Asal Sekolah</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Hak Akses</th>
                    <th className={styles.actionHead}>
                      <span className={styles.srOnly}>Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {profiles.map((p) => {
                    const roleBadge = ROLE_BADGES[p.role] || ROLE_BADGES.siswa;
                    const status = statusOf(p);
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className={styles.nameCell}>
                            {avatar(p)}
                            <span className={styles.nameText}>
                              <span className={styles.nameMain}>
                                {p.full_name}
                                {currentUser?.id === p.id && (
                                  <span className={styles.selfTag}>Kamu</span>
                                )}
                              </span>
                              <span className={styles.createdSub}>
                                Dibuat {new Date(p.created_at).toLocaleDateString("id-ID", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                })}
                              </span>
                            </span>
                          </div>
                        </td>
                        <td className={styles.tableCellMuted}>
                          {p.identity_number || "-"}
                        </td>
                        <td className={styles.tableCellMuted}>{p.kelas || "-"}</td>
                        <td className={styles.tableCellMuted}>{jurusanOf(p) || "-"}</td>
                        <td className={`${styles.tableCellMuted} ${styles.schoolCell}`}>{schoolOf(p) || "-"}</td>
                        <td>
                          <RoleBadge role={p.role} />
                        </td>
                        <td>
                          <span className={`${styles.statusBadge} ${status.className}`}>
                            {status.label}
                          </span>
                        </td>
                        <td><PermissionBadges role={p.role} custom={p.custom_permissions ?? null} /></td>
                        <td className={styles.actionCell}>{menu(p)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* HP: kartu per pengguna, aksi selalu terlihat */}
            <ul className={styles.cardList}>
              {profiles.map((p) => {
                const status = statusOf(p);
                const access = accessButton(p);
                const hasHak = effectivePermissions(p.role as never, p.custom_permissions ?? null).length > 0;
                return (
                  <li key={p.id} className={styles.userCard}>
                    <div className={styles.cardTop}>
                      {avatar(p)}
                      <span className={styles.nameText}>
                        <span className={styles.nameMain}>
                          <span className={styles.nameLabel}>{p.full_name}</span>
                          {currentUser?.id === p.id && (
                            <span className={styles.selfTag}>Kamu</span>
                          )}
                        </span>
                        <span className={styles.detailGrid}>
                          <span className={styles.detailItem}>
                            <span className={styles.detailLabel}>NIS/NIP</span>
                            <span className={styles.detailValue}>{p.identity_number || "-"}</span>
                          </span>
                          <span className={styles.detailItem}>
                            <span className={styles.detailLabel}>Kelas</span>
                            <span className={styles.detailValue}>{p.kelas || "-"}</span>
                          </span>
                          <span className={styles.detailItem}>
                            <span className={styles.detailLabel}>Jurusan</span>
                            <span className={styles.detailValue}>{jurusanOf(p) || "-"}</span>
                          </span>
                          <span className={`${styles.detailItem} ${styles.detailWide}`}>
                            <span className={styles.detailLabel}>Asal sekolah</span>
                            <span className={styles.detailValue}>{schoolOf(p) || "-"}</span>
                          </span>
                        </span>
                      </span>
                      <span className={styles.cardMenu}>{dotsMenu(p)}</span>
                    </div>
                    <span className={styles.cardBadges}>
                      <RoleBadge role={p.role} />
                      <span className={`${styles.statusBadge} ${status.className}`} title={status.label}>
                        {status.short}
                      </span>
                      <PermissionBadges role={p.role} custom={p.custom_permissions ?? null} />
                    </span>
                    {(access || hasHak) && <span className={styles.cardBreak} aria-hidden="true" />}
                    {access && <span className={styles.cardAccess}>{access}</span>}
                  </li>
                );
              })}
            </ul>
            </>)}
          </>
        )}
      </Card>

      <ToastViewport />
    </div>
  );
}
