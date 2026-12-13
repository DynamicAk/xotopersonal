"use client";

import * as m from "motion/react-m";

/** The one orchestrated moment on the landing: the phones are dealt onto the band once, each a beat after the last. Only position and tilt move, never opacity, so the phones are visible before the script loads and the band is never blank. */
export function Deal({ i, className, children, as = "li" }: { i: number; className?: string; children: React.ReactNode; as?: "li" | "div" }) {
  const Tag = as === "li" ? m.li : m.div;
  return (
    <Tag
      className={className}
      initial={{ y: 70, rotate: (i - 1) * 7 }}
      whileInView={{ y: 0, rotate: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ type: "spring", duration: 0.8, bounce: 0.22, delay: i * 0.12 }}
    >
      {children}
    </Tag>
  );
}
