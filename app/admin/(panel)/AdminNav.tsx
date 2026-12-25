
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const dashboardItems = [
  {
    href: "/admin/analytika",
    label: "Analytika",
    icon: "↗",
  },
  {
    href: "/admin/sklad",
    label: "Sklad a zásoby",
    icon: "◇",
  },
  {
    href: "/admin/objednavky",
    label: "Objednávky",
    icon: "▤",
  },
  {
    href: "/admin/zakaznici",
    label: "Zákazníci",
    icon: "◎",
  },
];

export default function AdminNav() {
  const pathname = usePathname();

  const dashboardActive =
    pathname === "/admin" ||
    dashboardItems.some(
      (item) =>
        pathname === item.href ||
        pathname.startsWith(`${item.href}/`)
    );

  function isActive(path: string) {
    return (
      pathname === path ||
      pathname.startsWith(`${path}/`)
    );
  }

  return (
    <nav className="adminMenu">
      <Link
        href="/admin"
        className={
          pathname === "/admin"
            ? "adminMenuItem active"
            : "adminMenuItem"
        }
      >
        <span>⌂</span>
        Dashboard
      </Link>

      <div
        className={
          dashboardActive
            ? "adminSubmenu open"
            : "adminSubmenu"
        }
      >
        {dashboardItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={
              isActive(item.href)
                ? "adminSubmenuItem active"
                : "adminSubmenuItem"
            }
          >
            <span>{item.icon}</span>
            {item.label}
          </Link>
        ))}
      </div>

      <Link
        href="/admin/produkty"
        className={
          isActive("/admin/produkty")
            ? "adminMenuItem active"
            : "adminMenuItem"
        }
      >
        <span>◇</span>
        Produkty
      </Link>
    </nav>
  );
}
