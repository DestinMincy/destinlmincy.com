"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { marketingNav } from "@/lib/site";

/**
 * The marketing nav links with the current section marked (`aria-current`),
 * which draws the underline the boards show (M03 Work, M08 Notes...).
 */
export function NavLinks({ className }: { className: string }) {
  const pathname = usePathname();
  return (
    <>
      {marketingNav.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={className}
          aria-current={pathname === item.href || pathname.startsWith(`${item.href}/`) ? "page" : undefined}
        >
          {item.label}
        </Link>
      ))}
    </>
  );
}
