"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/actions/auth";
import {
  LogOut,
  ChevronDown,
  CircleInfo as Info,
} from "@coolicons/react";
import { motion } from "framer-motion";
import { NAV, filterNavByPermissions } from "@/lib/navigation";
import type { NavItem } from "@/lib/navigation";
import { useNotificationCounts } from "@/components/layout/NotificationProvider";
import { AboutButton } from "@/components/AboutButton";
import { RoleIcon } from "@/components/ui/RoleBadge";
import { roleMeta } from "@/lib/role-meta";
import styles from "@/styles/components/layout/Sidebar.module.css";

interface SidebarProps {
  role: "siswa" | "pembimbing" | "admin" | "owner" | "root";
  fullName: string;
  avatarUrl?: string | null;
  permissions?: string[];
}

const MAX_VISIBLE = 5;

export function Sidebar({ role, fullName, avatarUrl, permissions }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const items = filterNavByPermissions(NAV[role], permissions);
  const notificationCounts = useNotificationCounts();
  const [showAll, setShowAll] = useState(false);
  const collapsed = !showAll && items.length > MAX_VISIBLE;
  const visibleItems = collapsed ? items.slice(0, MAX_VISIBLE) : items;

  // Render grouped items
  let lastGroup = "";
  const rendered: React.ReactNode[] = [];

  visibleItems.forEach((item: NavItem, idx: number) => {
    const active = pathname === item.href;
    const Icon = item.icon;

    // Group header
    if (item.group && item.group !== lastGroup) {
      lastGroup = item.group;
      rendered.push(
        <div key={`g-${idx}`} className={styles.groupLabel}>
          {item.group === "Utama" ? "◈" : item.group === "Manajemen" ? "▣" : item.group === "Data" ? "▤" : item.group === "Komunikasi" ? "◉" : item.group === "Laporan" ? "▣" : item.group === "Pengajuan" ? "▣" : item.group === "Info" ? "◉" : item.group === "Penilaian" ? "▣" : item.group === "Akun" ? "●" : "○"} {item.group}
        </div>
      );
    }

    const tourAttr = `${role}-${item.href.split("/").pop() || "dashboard"}`
    const badgeCount = notificationCounts[item.href] ?? 0;
    rendered.push(
      <Link key={item.href} href={item.href} className={styles.link} data-tour={tourAttr}>
        {active && (
          <motion.div
            layoutId="sidebar-active"
            className={styles.activeBg}
            transition={{ type: "spring", stiffness: 400, damping: 32 }}
          />
        )}
        <span className={cn(styles.linkText, active ? styles.linkActive : styles.linkInactive)}>
          <Icon className="h-5 w-5" />
          {item.label}
        </span>
        {badgeCount > 0 && (
          <span className={styles.badge}>{badgeCount > 99 ? "99+" : badgeCount}</span>
        )}
      </Link>
    );
  });

  async function handleLogout() {
    await signOutAction();
    router.replace("/login");
    router.refresh();
  }

  return (
    <aside className={styles.desktop}>
      <div className={styles.content}>
        <div className={styles.logo}>
          <Image src="/logo.png" alt="Politeknik SSR" width={140} height={40} className="h-auto w-auto" priority />
          <div className={styles.logoText}>Politeknik SSR</div>
        </div>
        <nav className={styles.nav}>
          {rendered}
          {collapsed && (
            <button onClick={() => setShowAll(true)} className={styles.showAllBtn} data-tour="expand-sidebar">
              Menu lainnya <ChevronDown className="h-4 w-4" />
            </button>
          )}
          {showAll && items.length > MAX_VISIBLE && (
            <button onClick={() => setShowAll(false)} className={styles.showAllBtn} data-tour="expand-sidebar">
              Sembunyikan <ChevronDown className="h-4 w-4 rotate-180" />
            </button>
          )}
        </nav>

        <div className={styles.userSection}>
          <div className={styles.userInfo}>
            <div className={styles.avatar}>
              {avatarUrl ? (
                <img src={avatarUrl} alt={fullName} className="w-full h-full rounded-full object-cover" />
              ) : (
                fullName.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <p className={styles.userName}>{fullName}</p>
              <p className={styles.userRole} style={{ display: "flex", alignItems: "center", gap: 6 }}><RoleIcon role={role} /> {roleMeta(role).label}</p>
            </div>
          </div>
          <button onClick={handleLogout} className={styles.logoutBtn}>
            <LogOut className="h-5 w-5" />
            Keluar
          </button>
          <AboutButton className={styles.aboutBtn}>
            <Info className="h-5 w-5" />
            Tentang Aplikasi
          </AboutButton>
        </div>
      </div>
    </aside>
  );
}