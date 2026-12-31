"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/actions/auth";
import { LogOut, ChevronDown, CircleInfo as Info } from "@coolicons/react";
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

// Grup jarang dibuka dilipat supaya menu harian tidak sumpek;
// grup yang berisi halaman aktif selalu terbuka.
const FOLDED_BY_DEFAULT = new Set(["Laporan", "Pengaturan"]);

export function Sidebar({ role, fullName, avatarUrl, permissions }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const items = filterNavByPermissions(NAV[role], permissions);
  const notificationCounts = useNotificationCounts();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const navRef = useRef<HTMLElement>(null);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const groups: { name: string; items: NavItem[] }[] = [];
  for (const item of items) {
    const name = item.group ?? "Menu";
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.items.push(item);
    else groups.push({ name, items: [item] });
  }

  function isOpen(group: { name: string; items: NavItem[] }) {
    if (group.items.some((i) => i.href === pathname)) return true;
    return openGroups[group.name] ?? !FOLDED_BY_DEFAULT.has(group.name);
  }

  function updateScrollHint() {
    const el = navRef.current;
    if (!el) return;
    setCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 8);
  }

  useEffect(() => {
    updateScrollHint();
    window.addEventListener("resize", updateScrollHint);
    return () => window.removeEventListener("resize", updateScrollHint);
  }, [openGroups, pathname, items.length]);

  async function handleLogout() {
    await signOutAction();
    router.replace("/login");
    router.refresh();
  }

  return (
    <aside className={styles.desktop}>
      <div className={styles.content}>
        <div className={styles.logo}>
          <Image src="/logo.png" alt="Politeknik SSR" width={110} height={32} className="h-auto w-auto" priority />
          <div className={styles.logoText}>Politeknik SSR</div>
        </div>
        <div className={styles.navWrap}>
          <nav ref={navRef} className={styles.nav} onScroll={updateScrollHint} aria-label="Menu utama">
            {groups.map((group) => {
              const open = isOpen(group);
              const folded = FOLDED_BY_DEFAULT.has(group.name);
              return (
                <div key={group.name} className={styles.group}>
                  {folded ? (
                    <button
                      type="button"
                      className={styles.groupToggle}
                      aria-expanded={open}
                      onClick={() => setOpenGroups((s) => ({ ...s, [group.name]: !open }))}
                    >
                      <span>{group.name}</span>
                      <span className={styles.groupCount}>{group.items.length} menu</span>
                      <ChevronDown className={cn(styles.groupChevron, open && styles.groupChevronOpen)} />
                    </button>
                  ) : (
                    <div className={styles.groupLabel}>{group.name}</div>
                  )}
                  {open && group.items.map((item) => {
                    const active = pathname === item.href;
                    const Icon = item.icon;
                    const badgeCount = notificationCounts[item.href] ?? 0;
                    return (
                      <Link key={item.href} href={item.href} className={styles.link} aria-current={active ? "page" : undefined}>
                        {active && (
                          <motion.div layoutId="sidebar-active" className={styles.activeBg} transition={{ type: "spring", stiffness: 400, damping: 32 }} />
                        )}
                        <span className={cn(styles.linkText, active ? styles.linkActive : styles.linkInactive)}>
                          <Icon className="h-5 w-5 shrink-0" />
                          <span className={styles.linkLabel}>{item.label}</span>
                        </span>
                        {badgeCount > 0 && <span className={styles.badge}>{badgeCount > 99 ? "99+" : badgeCount}</span>}
                      </Link>
                    );
                  })}
                </div>
              );
            })}
          </nav>
          {canScrollDown && <div className={styles.scrollHint} aria-hidden="true"><ChevronDown className="h-4 w-4" /></div>}
        </div>

        <div className={styles.userSection}>
          <div className={styles.userInfo}>
            <div className={styles.avatar}>
              {avatarUrl ? <img src={avatarUrl} alt={fullName} className="w-full h-full rounded-full object-cover" /> : fullName.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className={styles.userName}>{fullName}</p>
              <p className={styles.userRole}><RoleIcon role={role} /> {roleMeta(role).label}</p>
            </div>
          </div>
          <AboutButton className={styles.iconBtn}>
            <Info className="h-5 w-5" />
          </AboutButton>
          <button onClick={handleLogout} className={styles.iconBtn} title="Keluar" aria-label="Keluar">
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
