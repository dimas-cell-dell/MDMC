"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Compass,
  MapPin,
  Mountain,
  Search,
  X,
} from "lucide-react";
import {
  searchLocalMapIndex,
  type LocalSearchCategory,
  type LocalSearchItem,
} from "@/lib/map/localSearchIndex";

export interface MapSearchBoxProps {
  index: readonly LocalSearchItem[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectResult: (item: LocalSearchItem) => void;
  className?: string;
}

const CATEGORY_META: Record<
  LocalSearchCategory,
  { label: string; badgeClass: string }
> = {
  insiden: {
    label: "Kejadian",
    badgeClass: "bg-rose-100 text-rose-900 border-rose-300",
  },
  gunung_api: {
    label: "Gunung Api",
    badgeClass: "bg-orange-100 text-orange-950 border-orange-300",
  },
  kalurahan_diy: {
    label: "Kalurahan DIY",
    badgeClass: "bg-indigo-100 text-indigo-950 border-indigo-300",
  },
  aset_aum: {
    label: "Aset AUM",
    badgeClass: "bg-emerald-100 text-emerald-950 border-emerald-300",
  },
  kabupaten: {
    label: "Kab/Kota",
    badgeClass: "bg-sky-100 text-sky-950 border-sky-300",
  },
  provinsi: {
    label: "Provinsi",
    badgeClass: "bg-slate-100 text-slate-900 border-slate-300",
  },
};

function CategoryIcon({ category }: { category: LocalSearchCategory }) {
  switch (category) {
    case "insiden":
      return <AlertTriangle className="h-3.5 w-3.5 text-rose-600 shrink-0" aria-hidden="true" />;
    case "gunung_api":
      return <Mountain className="h-3.5 w-3.5 text-orange-600 shrink-0" aria-hidden="true" />;
    case "aset_aum":
      return <Building2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />;
    case "provinsi":
      return <Compass className="h-3.5 w-3.5 text-slate-600 shrink-0" aria-hidden="true" />;
    default:
      return <MapPin className="h-3.5 w-3.5 text-sky-700 shrink-0" aria-hidden="true" />;
  }
}

export function MapSearchBox({
  index,
  isOpen,
  onOpenChange,
  onSelectResult,
  className = "",
}: MapSearchBoxProps) {
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  const results = useMemo(
    () => searchLocalMapIndex(index, query, 10),
    [index, query]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        onOpenChange(false);
      }
    };
    const handleClickOutside = (ev: MouseEvent) => {
      if (
        containerRef.current &&
        ev.target instanceof Node &&
        !containerRef.current.contains(ev.target)
      ) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onOpenChange]);

  const showDropdown = isOpen && query.trim().length > 0;

  return (
    <div
      ref={containerRef}
      data-testid="map-search-box"
      className={`relative ${className}`}
    >
      <div className="flex items-center gap-1.5 rounded-xl border border-slate-300/95 bg-white/95 px-2.5 py-1.5 shadow-lg backdrop-blur-md focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-500/25">
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
        <input
          type="text"
          value={query}
          data-testid="map-search-input"
          aria-label="Cari wilayah, kalurahan DIY, gunung api, aset RS PKU, atau kejadian (100% luring)"
          placeholder="Cari lokasi, Merapi, Glagaharjo, RS PKU..."
          onFocus={() => onOpenChange(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) onOpenChange(true);
          }}
          className="w-full min-w-0 bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
        {query.length > 0 && (
          <button
            type="button"
            data-testid="map-search-clear-btn"
            aria-label="Hapus pencarian peta"
            onClick={() => {
              setQuery("");
              onOpenChange(false);
            }}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          role="listbox"
          aria-label="Hasil pencarian peta lokal"
          data-testid="map-search-results"
          className="absolute left-0 right-0 top-full mt-1.5 max-h-[300px] overflow-y-auto rounded-xl border border-slate-300 bg-white/98 p-1.5 shadow-2xl backdrop-blur-md z-40"
        >
          {results.length === 0 ? (
            <div
              data-testid="map-search-empty"
              className="px-2.5 py-3 text-center text-[11px] text-slate-500"
            >
              Tidak ditemukan lokasi atau kejadian lokal untuk &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <ul className="space-y-1">
              {results.map((item) => {
                const meta = CATEGORY_META[item.category];
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      data-testid={`map-search-result-${item.id}`}
                      onClick={() => {
                        onSelectResult(item);
                        setQuery(item.label);
                        onOpenChange(false);
                      }}
                      className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-emerald-50"
                    >
                      <span className="mt-0.5">
                        <CategoryIcon category={item.category} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-900">
                            {item.label}
                          </span>
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-slate-600">
                          {item.subtitle}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-1 border-t border-slate-100 px-2 pt-1 text-[9.5px] font-medium text-slate-500">
            Indeks 100% lokal/luring ({index.length} entitas · 0 panggilan API luar)
          </div>
        </div>
      )}
    </div>
  );
}
