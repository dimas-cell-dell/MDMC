"use client";

import React from "react";

export interface BentoGridProps {
  children?: React.ReactNode;
  columns?: 2 | 3 | 4;
  className?: string;
  testId?: string;
}

const COLUMN_CLASSES: Record<NonNullable<BentoGridProps["columns"]>, string> = {
  2: "grid-cols-1 md:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
};

export function BentoGrid({
  children,
  columns = 3,
  className = "",
  testId,
}: BentoGridProps) {
  return (
    <div
      data-testid={testId}
      className={`grid gap-3.5 ${COLUMN_CLASSES[columns]} ${className}`}
    >
      {children}
    </div>
  );
}

export interface BentoCardProps {
  title: string;
  subtitle?: string;
  badge?: string;
  accent?: "emerald" | "cyan" | "amber" | "coral";
  colSpan?: 1 | 2;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  testId?: string;
}

const ACCENT_STYLES: Record<
  NonNullable<BentoCardProps["accent"]>,
  {
    beam: string;
    badge: string;
    iconBg: string;
  }
> = {
  emerald: {
    beam: "from-emerald-400/70 via-teal-300/30 to-transparent",
    badge: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
    iconBg: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
  },
  cyan: {
    beam: "from-cyan-400/70 via-sky-300/30 to-transparent",
    badge: "border-cyan-400/40 bg-cyan-500/15 text-cyan-200",
    iconBg: "bg-cyan-500/15 text-cyan-300 border-cyan-400/30",
  },
  amber: {
    beam: "from-amber-400/75 via-yellow-300/30 to-transparent",
    badge: "border-amber-400/45 bg-amber-500/20 text-amber-200",
    iconBg: "bg-amber-500/15 text-amber-300 border-amber-400/30",
  },
  coral: {
    beam: "from-rose-400/75 via-pink-300/30 to-transparent",
    badge: "border-rose-400/45 bg-rose-500/20 text-rose-200",
    iconBg: "bg-rose-500/15 text-rose-300 border-rose-400/30",
  },
};

export function BentoCard({
  title,
  subtitle,
  badge,
  accent = "emerald",
  colSpan = 1,
  icon,
  children,
  className = "",
  testId,
}: BentoCardProps) {
  const styles = ACCENT_STYLES[accent];
  return (
    <article
      data-testid={testId}
      className={`mdis-bento-card rounded-2xl p-4 text-slate-50 shadow-lg ${
        colSpan === 2 ? "md:col-span-2" : ""
      } ${className}`}
    >
      {/* Garis cahaya atas (border beam) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${styles.beam}`}
      />
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && (
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${styles.iconBg}`}
            >
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-bold tracking-tight text-slate-50 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] text-slate-400 leading-snug">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {badge && (
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${styles.badge}`}
          >
            {badge}
          </span>
        )}
      </div>

      <div className="mt-3">{children}</div>
    </article>
  );
}
