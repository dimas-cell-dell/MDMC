"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClipboardCopy, ClipboardList, Hourglass, ListChecks, Send, ShieldCheck, UserCheck } from "lucide-react";
import { DasarAturan } from "@/components/DasarAturan";
import { useMdis } from "@/components/shell/MdisProvider";
import { buildActionSummary } from "@/lib/live/actions/summaryText";
import { canManageLiveCards, CARD_ACTION_REQUIRED_NOTICE } from "@/lib/live/actions/cardPermissions";
import { formatAsOfShort } from "@/lib/live/impact/impactView";
import type { ActionCard, ActionPriority } from "@/lib/live/actions/actionTypes";
import type { ImpactAssessment } from "@/lib/live/impact/impactTypes";

interface ActionsResponse {
  ok: boolean;
  closed?: boolean;
  closedNote?: string | null;
  generatedAt?: string;
  cards?: ActionCard[];
  thresholdNotice?: string;
  notice?: string;
  error?: string;
}

export interface ActionCardsPanelProps {
  incidentId: string;
  hazard: string;
  regionLabel: string;
  assessment?: ImpactAssessment;
}

const PRIORITY_STYLE: Record<ActionPriority, string> = {
  SEGERA: "border-2 border-slate-900 bg-slate-900 text-white",
  HARI_INI: "border-2 border-slate-700 bg-white text-slate-900",
  PANTAU: "border border-slate-400 bg-slate-100 text-slate-700",
};

const ASPECT_LABEL: Record<string, string> = {
  VERIFIKASI: "Verifikasi", DAMPAK: "Dampak", KEBUTUHAN: "Kebutuhan", SUMBER_DAYA: "Sumber daya", PERINGATAN: "Peringatan",
  KOORDINASI: "Koordinasi", PEMULIHAN: "Pemulihan", DATA_KURANG: "Data kurang", LAPORAN_WARGA: "Laporan warga", RAPAT: "Rapat",
};

const KIND_LABEL: Record<string, string> = {
  informasi: "Koordinasi: informasi",
  peringatan: "Koordinasi: peringatan",
  permintaan_data: "Koordinasi: permintaan data",
  tawaran_asistensi: "Koordinasi: tawaran asistensi",
  tugas_internal: "Tugas internal",
};

const STATE_LABEL: Record<string, string> = { BARU: "Baru", DIKERJAKAN: "Dikerjakan", SELESAI: "Selesai", DITUNDA: "Ditunda" };

function deadlineText(card: ActionCard, generatedAt: string | undefined): string {
  const base = generatedAt ? Date.parse(generatedAt) : Number.NaN;
  const due = Date.parse(card.dueBy);
  if (!Number.isFinite(base) || !Number.isFinite(due)) return card.priority;
  const hours = Math.max(1, Math.round((due - base) / 3_600_000));
  const label = card.priority === "SEGERA" ? "SEGERA" : card.priority === "HARI_INI" ? "HARI INI" : "PANTAU";
  return `${label} — dalam ${hours} jam`;
}

export function ActionCardsPanel({ incidentId, hazard, regionLabel, assessment }: ActionCardsPanelProps) {
  const { apiFetch, activeRole, session } = useMdis();
  const [data, setData] = useState<ActionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [postponing, setPostponing] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  const canAct = Boolean(session) && canManageLiveCards(activeRole);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/live/incidents/${encodeURIComponent(incidentId)}/actions`, { cache: "no-store" });
      const body = (await res.json()) as ActionsResponse;
      if (!res.ok || !body.ok) throw new Error(body.error ?? "Kartu tindakan tidak dapat dimuat.");
      setData(body);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kartu tindakan tidak dapat dimuat.");
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async (card: ActionCard, command: string, extra: Record<string, unknown> = {}): Promise<void> => {
    setBusy(`${card.id}:${command}`);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/live/incidents/${encodeURIComponent(incidentId)}/actions/${encodeURIComponent(card.id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ command, ...extra }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; note?: string; assignmentId?: string; dryRun?: boolean };
      if (!res.ok || !body.ok) {
        setNotice(body.error ?? (res.status === 401 ? "Masuk terlebih dahulu untuk mengubah kartu." : "Aksi gagal."));
        return;
      }
      setNotice(
        command === "ground_check"
          ? "Tugas ground check dibuat dan tercatat di audit."
          : command === "kotak_keluar"
            ? "Draf dicatat di kotak keluar (DRY_RUN): tidak ada pesan yang dikirim."
            : command === "tunda"
              ? "Kartu ditunda; alasan tersimpan dan aksi tercatat di audit."
              : "Status kartu diperbarui dan tercatat di audit."
      );
      setPostponing(null);
      setReason("");
      await load();
    } catch {
      setNotice("Aksi gagal: jaringan tidak tersedia.");
    } finally {
      setBusy(null);
    }
  };

  const copyDraft = async (card: ActionCard): Promise<void> => {
    const draft = card.how.draftMessage ?? "";
    try {
      await navigator.clipboard.writeText(draft);
      setNotice("Draf pesan disalin ke papan klip. Kirim hanya sebagai Koordinasi, bukan Instruksi.");
    } catch {
      setNotice("Penyalinan otomatis tidak tersedia; pilih dan salin teks draf secara manual.");
    }
  };

  const cards = data?.cards ?? [];
  const summary = buildActionSummary({ hazard, region: regionLabel, assessment, cards: cards.filter((c) => c.state !== "SELESAI") });

  return (
    <section
      data-testid="action-cards-panel"
      aria-labelledby="action-cards-heading"
      className="rounded-2xl border-2 border-slate-800 bg-white p-4 shadow-xs sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="action-cards-heading" className="flex items-center gap-2 text-base font-black text-slate-950">
          <ListChecks className="h-5 w-5" aria-hidden="true" /> Yang perlu dilakukan
        </h2>
        <span className="rounded border-2 border-slate-700 px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-900">
          Internal MDMC (usulan)
        </span>
      </div>

      <div data-testid="action-summary" className="rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-900" aria-live="polite">
        {loading ? "Memuat ringkasan…" : summary.text}
      </div>

      <p className="text-xs text-slate-600">
        Kartu ini usulan deterministik (bukan LLM, bukan Status Resmi, bukan Instruksi). Tindak lanjut hanya berupa Koordinasi atau tugas internal.
        {data?.thresholdNotice ? ` ${data.thresholdNotice}.` : ""}
      </p>

      {!canAct && (
        <p data-testid="action-cards-auth-reason" className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-800">
          {CARD_ACTION_REQUIRED_NOTICE}
        </p>
      )}

      <div role="status" aria-live="polite" className="min-h-[1rem]">
        {notice && (
          <p data-testid="action-cards-notice" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-950">
            {notice}
          </p>
        )}
      </div>

      {loading && <p className="text-sm text-slate-600">Memuat kartu tindakan…</p>}
      {error && <p data-testid="action-cards-error" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}
      {data?.closed && (
        <p data-testid="action-cards-closed" className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-sm text-slate-800">
          {data.closedNote ?? "Seluruh kartu tindakan ditutup."}
        </p>
      )}
      {!loading && !error && !data?.closed && cards.length === 0 && (
        <p className="text-sm text-slate-700">Belum ada kartu tindakan untuk kejadian ini.</p>
      )}

      <ol className="space-y-3">
        {cards.map((card) => {
          const open = card.state === "BARU" || card.state === "DIKERJAKAN" || card.state === "DITUNDA";
          return (
            <li
              key={card.id}
              data-testid={`action-card-${card.basis.ruleId}`}
              data-card-id={card.id}
              data-state={card.state}
              className={`rounded-xl border p-3 sm:p-4 space-y-3 ${card.state === "SELESAI" ? "border-slate-200 bg-slate-50 opacity-80" : "border-slate-300 bg-white"}`}
            >
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span data-testid={`action-priority-${card.basis.ruleId}`} className={`rounded px-2 py-0.5 font-black ${PRIORITY_STYLE[card.priority]}`}>
                  {deadlineText(card, data?.generatedAt)}
                </span>
                <span className="rounded border border-slate-400 px-2 py-0.5 font-semibold text-slate-800">{ASPECT_LABEL[card.aspect] ?? card.aspect}</span>
                <span className="rounded border-2 border-slate-700 px-2 py-0.5 font-black uppercase text-slate-900">{card.badge}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">{STATE_LABEL[card.state] ?? card.state}</span>
                {card.proposedResponseClass && (
                  <span
                    data-testid="action-response-class"
                    className="rounded-sm border-4 border-double border-slate-900 bg-white px-2 py-0.5 text-sm font-black uppercase text-slate-900"
                    title="Usulan Kelas Respons internal MDMC, bukan status resmi"
                  >
                    Kelas {card.proposedResponseClass}
                  </span>
                )}
                {card.numbersUnconfirmed && (
                  <span className="rounded border border-dashed border-violet-700 bg-violet-50 px-2 py-0.5 font-semibold text-violet-900">angka belum terverifikasi</span>
                )}
              </div>

              <h3 className="text-sm font-black leading-snug text-slate-950 sm:text-base">{card.headline}</h3>

              <dl className="grid gap-2 text-xs sm:grid-cols-2">
                <div>
                  <dt className="font-black text-slate-900">Mengapa</dt>
                  <dd className="mt-0.5 text-slate-800">{card.why.text}</dd>
                  {card.why.figures.length > 0 && (
                    <dd className="mt-1">
                      <ul className="space-y-0.5 text-[11px] text-slate-700">
                        {card.why.figures.slice(0, 6).map((f) => (
                          <li key={`${f.field}-${f.valueText}`}>
                            <strong>{f.valueText}</strong> · {f.basis} · {formatAsOfShort(f.asOf)} · {f.sourceName}
                          </li>
                        ))}
                      </ul>
                    </dd>
                  )}
                </div>
                <div className="space-y-2">
                  <div>
                    <dt className="font-black text-slate-900">Siapa → kepada siapa → lewat jalur</dt>
                    <dd className="mt-0.5 flex flex-wrap items-center gap-1 text-slate-800">
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> {card.who.ownerUnit}
                      {card.who.counterpart ? <> → <strong>{card.who.counterpart}</strong></> : null}
                      {" · "}
                      {KIND_LABEL[card.how.kind] ?? card.how.kind} ({card.who.channel === "KOORDINASI" ? "jalur Koordinasi" : "internal"})
                    </dd>
                  </div>
                  <div>
                    <dt className="font-black text-slate-900">Kapan</dt>
                    <dd className="mt-0.5 flex items-center gap-1 text-slate-800">
                      <Hourglass className="h-3.5 w-3.5" aria-hidden="true" /> Batas {formatAsOfShort(card.dueBy).replace("per ", "")} · tinjau ulang {formatAsOfShort(card.reviewAt).replace("per ", "")}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-black text-slate-900">Data yang kurang</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {card.missing.length ? (
                        <ul className="list-disc pl-4">{card.missing.map((m) => <li key={m}>{m}</li>)}</ul>
                      ) : (
                        "Tidak ada yang disorot."
                      )}
                    </dd>
                  </div>
                </div>
              </dl>

              <div>
                <p className="flex items-center gap-1 text-xs font-black text-slate-900"><ClipboardList className="h-3.5 w-3.5" aria-hidden="true" /> Langkah</p>
                <ul className="mt-0.5 list-disc pl-5 text-xs text-slate-800">
                  {card.how.checklist.map((c) => <li key={c}>{c}</li>)}
                </ul>
              </div>

              {card.how.draftMessage && (
                <details className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
                  <summary className="cursor-pointer font-bold text-slate-900">Draf pesan Koordinasi</summary>
                  <pre data-testid={`action-draft-${card.basis.ruleId}`} className="mt-2 whitespace-pre-wrap break-words font-sans text-slate-800">{card.how.draftMessage}</pre>
                </details>
              )}

              <div className="flex items-start gap-1 text-[11px] text-slate-700">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <DasarAturan decision={card.basis.decision} compact showManageLink={false} />
                  <p className="mt-1">Ambang usulan {card.basis.ruleId}: {card.basis.demoThreshold ? "ambang demo (belum ditinjau praktisi)" : "telah ditinjau"}.</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {open && card.state !== "DIKERJAKAN" && (
                  <button
                    type="button"
                    data-testid={`action-btn-dikerjakan-${card.basis.ruleId}`}
                    disabled={!canAct || busy !== null}
                    title={!canAct ? CARD_ACTION_REQUIRED_NOTICE : undefined}
                    onClick={() => void send(card, "dikerjakan")}
                    className="min-h-11 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    Tandai dikerjakan
                  </button>
                )}
                {card.state !== "SELESAI" && (
                  <button
                    type="button"
                    data-testid={`action-btn-selesai-${card.basis.ruleId}`}
                    disabled={!canAct || busy !== null}
                    title={!canAct ? CARD_ACTION_REQUIRED_NOTICE : undefined}
                    onClick={() => void send(card, "selesai")}
                    className="min-h-11 rounded-lg border-2 border-slate-900 bg-white px-3 text-xs font-bold text-slate-900 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-500"
                  >
                    Tandai selesai
                  </button>
                )}
                {card.state !== "SELESAI" && card.state !== "DITUNDA" && (
                  <button
                    type="button"
                    data-testid={`action-btn-tunda-${card.basis.ruleId}`}
                    disabled={!canAct || busy !== null}
                    title={!canAct ? CARD_ACTION_REQUIRED_NOTICE : undefined}
                    onClick={() => setPostponing(postponing === card.id ? null : card.id)}
                    className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 text-xs font-bold text-slate-800 disabled:cursor-not-allowed disabled:text-slate-500"
                  >
                    Tunda + alasan
                  </button>
                )}
                {(card.state === "SELESAI" || card.state === "DITUNDA") && (
                  <button
                    type="button"
                    data-testid={`action-btn-buka-${card.basis.ruleId}`}
                    disabled={!canAct || busy !== null}
                    title={!canAct ? CARD_ACTION_REQUIRED_NOTICE : undefined}
                    onClick={() => void send(card, "buka_kembali")}
                    className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 text-xs font-bold text-slate-800 disabled:cursor-not-allowed disabled:text-slate-500"
                  >
                    Buka kembali
                  </button>
                )}
                {card.affordances.includes("salin_draf") && (
                  <button
                    type="button"
                    data-testid={`action-btn-salin-${card.basis.ruleId}`}
                    onClick={() => void copyDraft(card)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-sky-700 bg-sky-50 px-3 text-xs font-bold text-sky-950"
                  >
                    <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" /> Salin draf pesan
                  </button>
                )}
                {card.affordances.includes("ground_check") && (
                  <button
                    type="button"
                    data-testid={`action-btn-groundcheck-${card.basis.ruleId}`}
                    disabled={!canAct || busy !== null}
                    title={!canAct ? CARD_ACTION_REQUIRED_NOTICE : undefined}
                    onClick={() => void send(card, "ground_check")}
                    className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 text-xs font-bold text-slate-800 disabled:cursor-not-allowed disabled:text-slate-500"
                  >
                    Buat tugas ground check
                  </button>
                )}
                {card.affordances.includes("kotak_keluar") && (
                  <button
                    type="button"
                    data-testid={`action-btn-kotak-${card.basis.ruleId}`}
                    disabled={!canAct || busy !== null}
                    title={!canAct ? CARD_ACTION_REQUIRED_NOTICE : undefined}
                    onClick={() => void send(card, "kotak_keluar")}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-400 bg-white px-3 text-xs font-bold text-slate-800 disabled:cursor-not-allowed disabled:text-slate-500"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" /> Masukkan ke kotak keluar (DRY_RUN)
                  </button>
                )}
              </div>

              {postponing === card.id && (
                <form
                  className="space-y-2 rounded-lg border border-slate-300 bg-slate-50 p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send(card, "tunda", { reason });
                  }}
                >
                  <label htmlFor={`tunda-${card.id}`} className="block text-xs font-bold text-slate-900">Alasan menunda (wajib)</label>
                  <textarea
                    id={`tunda-${card.id}`}
                    data-testid={`action-tunda-reason-${card.basis.ruleId}`}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={500}
                    required
                    rows={2}
                    className="w-full rounded-md border border-slate-400 p-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      data-testid={`action-tunda-submit-${card.basis.ruleId}`}
                      disabled={reason.trim().length === 0 || busy !== null}
                      className="min-h-11 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white disabled:bg-slate-300 disabled:text-slate-600"
                    >
                      Simpan penundaan
                    </button>
                    <button type="button" onClick={() => { setPostponing(null); setReason(""); }} className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 text-xs font-bold text-slate-800">
                      Batal
                    </button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
