"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Scale,
} from "lucide-react";
import type { GovernanceRuleDto } from "@/lib/engines/rules";

export interface DasarAturanProps {
  decision: string;
  level?: string;
  compact?: boolean;
  refreshKey?: number;
  showManageLink?: boolean;
  onRulesLoaded?: (rules: GovernanceRuleDto[]) => void;
}

interface RulesForApiPayload {
  ok: boolean;
  decision: string;
  level: string | null;
  rules: GovernanceRuleDto[];
  hasApprovedRules: boolean;
  fallbackNotice: string | null;
  demoBanner: string;
}

const DEFAULT_FALLBACK_NOTICE =
  "Belum ada aturan yang disahkan — keputusan ini bersifat demo";

export function DasarAturan({
  decision,
  level,
  compact = false,
  refreshKey = 0,
  showManageLink = true,
  onRulesLoaded,
}: DasarAturanProps) {
  const [data, setData] = useState<RulesForApiPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ decision });
      if (level) {
        qs.set("level", level);
      }
      const res = await fetch(`/api/v1/rules/for?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const body = (await res.json()) as RulesForApiPayload;
        if (body.ok) {
          setData(body);
          onRulesLoaded?.(body.rules);
        }
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [decision, level, onRulesLoaded]);

  useEffect(() => {
    void loadRules();
  }, [loadRules, refreshKey]);

  return (
    <div
      data-testid="dasar-aturan-panel"
      data-decision={decision}
      data-level={level ?? "semua"}
      className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <BookOpen className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span>Dasar Aturan Terverifikasi</span>
          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
            {decision}
            {level ? ` · ${level}` : ""}
          </span>
        </div>

        {showManageLink && (
          <Link
            href="/aturan"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 hover:underline"
          >
            Pustaka Aturan
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="text-[11px] text-slate-500">
          Memeriksa aturan berstatus DISAHKAN...
        </div>
      ) : data?.hasApprovedRules && data.rules.length > 0 ? (
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-950 border border-emerald-300">
            <CheckCircle2 className="h-3 w-3 text-emerald-700" aria-hidden="true" />
            {data.rules.length} aturan DISAHKAN · {data.demoBanner}
          </div>

          <ul className="space-y-2">
            {(compact ? data.rules.slice(0, 2) : data.rules).map((rule) => (
              <li
                key={rule.id}
                data-testid={`dasar-aturan-item-${rule.code}`}
                className="rounded-md border border-emerald-200 bg-white p-2.5 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-slate-900">
                    {rule.docTitle}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                    <Scale className="h-2.5 w-2.5" aria-hidden="true" />
                    Peringkat {rule.sourceRank} ({rule.sourceCategory})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-bold text-emerald-800">
                    {rule.code}
                  </span>
                  <span className="text-slate-600 font-semibold">
                    {rule.citation}
                  </span>
                </div>
                <blockquote className="border-l-2 border-emerald-500 pl-2.5 text-[11px] italic text-slate-700 leading-relaxed">
                  &ldquo;{rule.quoteText}&rdquo;
                </blockquote>
              </li>
            ))}
          </ul>

          {compact && data.rules.length > 2 && (
            <div className="text-[10px] text-slate-500">
              + {data.rules.length - 2} aturan disahkan lainnya di{" "}
              <Link href="/aturan" className="underline font-semibold text-emerald-800">
                /aturan
              </Link>
              .
            </div>
          )}
        </div>
      ) : (
        <div
          data-testid="dasar-aturan-notice"
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2"
        >
          <AlertTriangle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <div>
            <div className="font-bold">
              {data?.fallbackNotice ?? DEFAULT_FALLBACK_NOTICE}
            </div>
            <p className="mt-0.5 text-[10px] text-amber-900">
              Buka{" "}
              <Link href="/aturan" className="font-bold underline">
                Pustaka Aturan (/aturan)
              </Link>{" "}
              dengan peran Ketua PWM DIY atau Admin MDMC PP untuk mengesahkan aturan rujukan secara demo.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
