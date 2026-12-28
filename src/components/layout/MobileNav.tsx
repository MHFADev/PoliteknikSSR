"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/actions/auth";
import {
  LogOut,
  ChevronUp,
  MoreHorizontal,
  CircleInfo as Info,
} from "@coolicons/react";
import { motion, AnimatePresence } from "framer-motion";
import { MAIN_NAV, MORE_NAV, filterNavByPermissions, type NavItem } from "@/lib/navigation";
import { useNotificationCounts } from "@/components/layout/NotificationProvider";
import { AboutButton } from "@/components/AboutButton";
import { RoleIcon } from "@/components/ui/RoleBadge";
import { roleMeta } from "@/lib/role-meta";
import styles from "@/styles/components/layout/MobileNav.module.css";

type Props = {
  role: "siswa" | "pembimbing" | "admin" | "owner" | "root";
  fullName: string;
  avatarUrl?: string | null;
  permissions?: string[];
};

/**
 * Label pendek khusus bottom nav: di 360px ada 5 item (±72px/item),
 * label panjang seperti "Kegiatan Harian"/"Pengajuan Izin" terpotong
 * ellipsis. Label penuh tetap jadi aria-label/title dan tampil utuh
 * di sheet "Lainnya" serta sidebar.
 */
const SHORT_LABEL: Record<string, string> = {
  Dashboard: "Beranda",
  "Absensi QR": "Absensi",
  "Pengajuan Izin": "Izin",
  "Persetujuan Izin": "Izin",
  "Kegiatan Harian": "Kegiatan",
  "Penilaian Kegiatan": "Kegiatan",
};

export function MobileNav({ role, fullName, avatarUrl, permissions }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [showMore, setShowMore] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Owner/root memakai dashboard admin (tidak ada /dashboard/owner/*),
  // sama seperti navigation.ts yang mengarahkan profil/pengaturan
  // owner/root ke /dashboard/admin/profile & /settings.
  const dashboardBase = role === "owner" || role === "root" ? "admin" : role;

  const mainItems = filterNavByPermissions(MAIN_NAV[role], permissions);
  const moreItems = filterNavByPermissions(MORE_NAV[role], permissions);
  const notificationCounts = useNotificationCounts();
  const moreCount = moreItems.reduce((sum, item) => sum + (notificationCounts[item.href] ?? 0), 0);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  async function handleLogout() {
    await signOutAction();
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      {/* Mobile Top Header */}
      <header className={styles.topHeader}>
        <div className={styles.headerLeft}>
          <span className={styles.headerTitle}>Politeknik SSR</span>
        </div>
        <div className={styles.headerRight}>
          <AboutButton className={styles.aboutBtn}>
            <Info className="h-5 w-5" />
          </AboutButton>
          <div className={styles.avatarWrapper} ref={menuRef}>
            <button
              onClick={() => setShowMenu(!showMenu)}
              className={styles.avatarBtn}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={fullName}
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <span className={styles.avatarText}>
                  {fullName.charAt(0).toUpperCase()}
                </span>
              )}
            </button>
            <AnimatePresence>
              {showMenu && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className={styles.dropdown}
                >
                  <div className={styles.dropdownUser}>
                    <span className={styles.dropdownName}>{fullName}</span>
                    <span className={styles.dropdownRole} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><RoleIcon role={role} /> {roleMeta(role).label}</span>
                  </div>
                  <Link
                    href={`/dashboard/${dashboardBase}/profile`}
                    className={styles.dropdownItem}
                    onClick={() => setShowMenu(false)}
                  >
                    Profil Saya
                  </Link>
                  <Link
                    href={`/dashboard/${dashboardBase}/settings`}
                    className={styles.dropdownItem}
                    onClick={() => setShowMenu(false)}
                  >
                    Pengaturan
                  </Link>
                  <div className={styles.dropdownDivider} />
                  <button onClick={handleLogout} className={styles.logoutItem}>
                    <LogOut className="w-4 h-4" />
                    Keluar
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav className={styles.bottomNav}>
        {mainItems.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          const badgeCount = notificationCounts[item.href] ?? 0;
          const tourAttr = `${role}-${item.href.split("/").pop() || "dashboard"}`
          return (
            <Link
              key={item.href}
              href={item.href}
              data-tour={tourAttr}
              aria-label={item.label}
              title={item.label}
              className={cn(styles.navItem, active && styles.navItemActive)}
            >
              <div className={styles.navIconWrap}>
                <Icon className={cn(styles.navIcon, active && styles.navIconActive)} />
                {badgeCount > 0 && (
                  <span className={styles.badge}>{badgeCount > 99 ? "99+" : badgeCount}</span>
                )}
              </div>
              <span className={cn(styles.navLabel, active && styles.navLabelActive)}>
                {SHORT_LABEL[item.label] ?? item.label}
              </span>
            </Link>
          );
        })}

        {/* More button */}
        {moreItems.length > 0 && (
          <div className={styles.moreWrapper}>
            <button
              onClick={() => setShowMore(!showMore)}
              data-tour="expand-more"
              className={cn(styles.navItem, showMore && styles.navItemActive)}
            >
              <div className={styles.navIconWrap}>
                <MoreHorizontal className={cn(styles.navIcon, showMore && styles.navIconActive)} />
                {moreCount > 0 && (
                  <span className={styles.badge}>{moreCount > 99 ? "99+" : moreCount}</span>
                )}
              </div>
              <span className={cn(styles.navLabel, showMore && styles.navLabelActive)}>Lainnya</span>
            </button>

            <AnimatePresence>
              {showMore && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className={styles.moreSheet}
                >
                  <div className={styles.moreSheetInner}>
                    {moreItems.map((item) => {
                      const active = pathname === item.href;
                      const Icon = item.icon;
                      const tourAttr = `${role}-${item.href.split("/").pop() || "dashboard"}`
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          data-tour={tourAttr}
                          onClick={() => setShowMore(false)}
                          className={cn(styles.moreItem, active && styles.moreItemActive)}
                        >
                          <Icon className={styles.moreItemIcon} />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => setShowMore(false)}
                    className={styles.moreClose}
                  >
                    <ChevronUp className="w-5 h-5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </nav>
    </>
  );
}