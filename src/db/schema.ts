import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const worldState = sqliteTable("world_state", {
  id: integer("id").primaryKey(),
  seed: integer("seed").notNull().default(2026),
  currentTime: text("current_time")
    .notNull()
    .default("2026-12-07T05:30:00+07:00"),
  lastBeat: text("last_beat").notNull().default("init"),
  mode: text("mode").notNull().default("simulasi"),
  updatedAt: text("updated_at")
    .notNull()
    .default("2026-12-07T05:30:00+07:00"),
});

export const worldEvents = sqliteTable("world_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  seq: integer("seq").notNull(),
  type: text("type").notNull(),
  actorRole: text("actor_role").notNull(),
  payloadJson: text("payload_json").notNull(),
  causeId: integer("cause_id"),
  causeKey: text("cause_key").unique(),
  depth: integer("depth").notNull().default(0),
  worldTime: text("world_time").notNull(),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  worldTime: text("world_time").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  detailJson: text("detail_json").notNull(),
  mode: text("mode").notNull().default("simulasi"),
});

export const orgUnits = sqliteTable("org_units", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  level: text("level").notNull(),
  orgType: text("org_type").notNull(),
  parentId: text("parent_id"),
  kabupaten: text("kabupaten"),
  kapanewon: text("kapanewon"),
  kalurahan: text("kalurahan"),
  lat: real("lat"),
  lng: real("lng"),
  capacityStatus: text("capacity_status").notNull().default("unknown"),
  capacityJson: text("capacity_json"),
  hasMdmcUnit: integer("has_mdmc_unit", { mode: "boolean" })
    .notNull()
    .default(true),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const aumAssets = sqliteTable("aum_assets", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  orgUnitId: text("org_unit_id").notNull(),
  kabupaten: text("kabupaten").notNull(),
  kapanewon: text("kapanewon").notNull(),
  kalurahan: text("kalurahan").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  capacityStatus: text("capacity_status").notNull().default("unknown"),
  capacityJson: text("capacity_json"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const fictionalPersonnel = sqliteTable("fictional_personnel", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  jenisKelamin: text("jenis_kelamin").notNull(),
  roleType: text("role_type").notNull(),
  orgUnitId: text("org_unit_id").notNull(),
  kabupaten: text("kabupaten").notNull(),
  competenciesJson: text("competencies_json").notNull(),
  phoneFiktif: text("phone_fiktif").notNull(),
  healthChecked: integer("health_checked", { mode: "boolean" })
    .notNull()
    .default(false),
  oriented: integer("oriented", { mode: "boolean" }).notNull().default(false),
  assignmentStatus: text("assignment_status").notNull().default("siaga"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const simSnapshots = sqliteTable("sim_snapshots", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull(),
  worldTime: text("world_time").notNull(),
  updatedByBeat: text("updated_by_beat").notNull(),
});

export const liveCache = sqliteTable("live_cache", {
  key: text("key").primaryKey(),
  payloadJson: text("payload_json").notNull(),
  fetchedAt: integer("fetched_at").notNull(),
  source: text("source").notNull(),
});

export const ruleDocuments = sqliteTable("rule_documents", {
  id: text("id").primaryKey(),
  docId: text("doc_id").notNull().unique(),
  title: text("title").notNull(),
  shortTitle: text("short_title").notNull(),
  rank: integer("rank").notNull(),
  category: text("category").notNull(),
  rawText: text("raw_text").notNull(),
  disclaimer: text("disclaimer").notNull(),
  uploadedByRole: text("uploaded_by_role").notNull(),
  uploadedAtWorldTime: text("uploaded_at_world_time").notNull(),
  isSeed: integer("is_seed", { mode: "boolean" }).notNull().default(false),
});

export const governanceRules = sqliteTable("governance_rules", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  docId: text("doc_id").notNull(),
  docTitle: text("doc_title").notNull(),
  refId: text("ref_id"),
  citation: text("citation").notNull(),
  quoteText: text("quote_text").notNull(),
  sourceRank: integer("source_rank").notNull(),
  sourceCategory: text("source_category").notNull(),
  decisionTypesJson: text("decision_types_json").notNull(),
  levelsJson: text("levels_json").notNull(),
  normKey: text("norm_key"),
  normPolarity: text("norm_polarity"),
  status: text("status").notNull().default("USULAN"),
  citationStatus: text("citation_status").notNull().default("ok"),
  conflictWithRuleId: text("conflict_with_rule_id"),
  conflictReason: text("conflict_reason"),
  origin: text("origin").notNull().default("seed"),
  ratifiedByRole: text("ratified_by_role"),
  ratifiedByJabatan: text("ratified_by_jabatan"),
  ratifiedAtWorldTime: text("ratified_at_world_time"),
  createdAtWorldTime: text("created_at_world_time")
    .notNull()
    .default("2026-12-07T05:30:00+07:00"),
  isSeed: integer("is_seed", { mode: "boolean" }).notNull().default(false),
});

export const laneCoordinations = sqliteTable("lane_coordinations", {
  id: text("id").primaryKey(),
  fromUnitId: text("from_unit_id").notNull(),
  toUnitId: text("to_unit_id").notNull(),
  kind: text("kind").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  dasarPersetujuan: text("dasar_persetujuan").notNull(),
  ruleRef: text("rule_ref").notNull().default("QUPP2013-PS7-2"),
  actorRole: text("actor_role").notNull(),
  sentAtWorldTime: text("sent_at_world_time").notNull(),
  status: text("status").notNull().default("terkirim"),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const laneInstructions = sqliteTable("lane_instructions", {
  id: text("id").primaryKey(),
  batchId: text("batch_id").notNull(),
  fromUnitId: text("from_unit_id").notNull(),
  toUnitId: text("to_unit_id").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  ruleRef: text("rule_ref").notNull().default("SK264-INSTRUKSI; ADART-PS9"),
  actorRole: text("actor_role").notNull(),
  sentAtWorldTime: text("sent_at_world_time").notNull(),
  ackDeadlineMinutes: integer("ack_deadline_minutes").notNull().default(30),
  status: text("status").notNull().default("menunggu"),
  ackedAtWorldTime: text("acked_at_world_time"),
  ackedByRole: text("acked_by_role"),
  escalatedToParentId: text("escalated_to_parent_id"),
  escalatedAtWorldTime: text("escalated_at_world_time"),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const laneReportUps = sqliteTable("lane_report_ups", {
  id: text("id").primaryKey(),
  reportType: text("report_type").notNull(),
  originUnitId: text("origin_unit_id").notNull(),
  executorUnitId: text("executor_unit_id").notNull(),
  subject: text("subject").notNull(),
  summary: text("summary").notNull(),
  routeJson: text("route_json").notNull(),
  reachedPusat: integer("reached_pusat", { mode: "boolean" })
    .notNull()
    .default(true),
  fallbackTriggered: integer("fallback_triggered", { mode: "boolean" })
    .notNull()
    .default(false),
  fallbackRuleCode: text("fallback_rule_code"),
  fallbackReason: text("fallback_reason"),
  actorRole: text("actor_role").notNull(),
  submittedAtWorldTime: text("submitted_at_world_time").notNull(),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const qrdDispatches = sqliteTable("qrd_dispatches", {
  id: text("id").primaryKey(),
  scenarioKey: text("scenario_key").notNull(),
  hazardType: text("hazard_type").notNull(),
  targetLabel: text("target_label").notNull(),
  targetLat: real("target_lat").notNull(),
  targetLng: real("target_lng").notNull(),
  selectedUnitsJson: text("selected_units_json").notNull(),
  commsStatus: text("comms_status").notNull().default("normal"),
  radioScript: text("radio_script"),
  status: text("status").notNull().default("disetujui"),
  actorRole: text("actor_role").notNull(),
  dispatchedAtWorldTime: text("dispatched_at_world_time").notNull(),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const commandPosts = sqliteTable("command_posts", {
  id: text("id").primaryKey(),
  postType: text("post_type").notNull(),
  name: text("name").notNull(),
  kelas: text("kelas").notNull().default("C"),
  assetId: text("asset_id").notNull(),
  assetName: text("asset_name").notNull(),
  kabupaten: text("kabupaten").notNull(),
  kapanewon: text("kapanewon").notNull(),
  kalurahan: text("kalurahan").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  safeFromHazard: integer("safe_from_hazard", { mode: "boolean" })
    .notNull()
    .default(true),
  distanceToHazardKm: real("distance_to_hazard_km").notNull().default(0),
  servedKalurahanJson: text("served_kalurahan_json").notNull().default("[]"),
  psychosocialTeamSize: integer("psychosocial_team_size"),
  dapurUmumTeams: integer("dapur_umum_teams").notNull().default(1),
  structureJson: text("structure_json").notNull(),
  skNumber: text("sk_number"),
  ruleRef: text("rule_ref").notNull().default("PDB2019-P24"),
  actorRole: text("actor_role").notNull(),
  openedAtWorldTime: text("opened_at_world_time").notNull(),
  status: text("status").notNull().default("aktif"),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const volunteerAssignments = sqliteTable("volunteer_assignments", {
  id: text("id").primaryKey(),
  personnelId: text("personnel_id").notNull().unique(),
  poskoId: text("posko_id"),
  poskoName: text("posko_name"),
  dispatchId: text("dispatch_id"),
  suratTugasNumber: text("surat_tugas_number"),
  suratTugasIssued: integer("surat_tugas_issued", { mode: "boolean" })
    .notNull()
    .default(false),
  healthChecked: integer("health_checked", { mode: "boolean" })
    .notNull()
    .default(false),
  oriented: integer("oriented", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("siaga"),
  updatedByRole: text("updated_by_role").notNull(),
  updatedAtWorldTime: text("updated_at_world_time").notNull(),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const fieldReports = sqliteTable("field_reports", {
  id: text("id").primaryKey(),
  clientTempId: text("client_temp_id"),
  kalurahan: text("kalurahan").notNull(),
  kapanewon: text("kapanewon").notNull(),
  kabupaten: text("kabupaten").notNull(),
  hazardType: text("hazard_type").notNull(),
  reporterName: text("reporter_name").notNull(),
  reporterUnit: text("reporter_unit").notNull(),
  summary: text("summary").notNull(),
  severity: text("severity").notNull().default("sedang"),
  status: text("status").notNull().default("menunggu_verifikasi"),
  verifiedByRole: text("verified_by_role"),
  verifiedAtWorldTime: text("verified_at_world_time"),
  submittedByRole: text("submitted_by_role").notNull(),
  submittedAtWorldTime: text("submitted_at_world_time").notNull(),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const assessments = sqliteTable("assessments", {
  id: text("id").primaryKey(),
  clientTempId: text("client_temp_id"),
  kabupaten: text("kabupaten").notNull(),
  originUnitId: text("origin_unit_id").notNull().default("mdmc_pdm_sleman"),
  hazardType: text("hazard_type").notNull(),
  windowHours: text("window_hours").notNull().default("3-12 jam"),
  sectionsJson: text("sections_json").notNull(),
  reportUpId: text("report_up_id"),
  status: text("status").notNull().default("terkirim"),
  actorRole: text("actor_role").notNull(),
  submittedAtWorldTime: text("submitted_at_world_time").notNull(),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const sitrepReports = sqliteTable("sitrep_reports", {
  id: text("id").primaryKey(),
  sitrepNumber: integer("sitrep_number").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull().default("draf"),
  sectionsJson: text("sections_json").notNull(),
  waText: text("wa_text").notNull(),
  waCharCount: integer("wa_char_count").notNull(),
  fingerprintRef: text("fingerprint_ref").notNull(),
  reportUpId: text("report_up_id"),
  createdByRole: text("created_by_role").notNull(),
  approvedByRole: text("approved_by_role"),
  approvedByJabatan: text("approved_by_jabatan"),
  createdAtWorldTime: text("created_at_world_time").notNull(),
  approvedAtWorldTime: text("approved_at_world_time"),
  watermark: text("watermark").notNull().default("DRAF · SIMULASI"),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const hoaxReports = sqliteTable("hoax_reports", {
  id: text("id").primaryKey(),
  rumorTitle: text("rumor_title").notNull(),
  channel: text("channel").notNull(),
  rumorExcerpt: text("rumor_excerpt").notNull(),
  factStatus: text("fact_status").notNull().default("HOAKS"),
  verificationRef: text("verification_ref").notNull(),
  clarificationDraft: text("clarification_draft").notNull(),
  publishedClarification: text("published_clarification"),
  publishedByRole: text("published_by_role"),
  publishedAtWorldTime: text("published_at_world_time"),
  detectedAtWorldTime: text("detected_at_world_time").notNull(),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const mealFeedbacks = sqliteTable("meal_feedbacks", {
  id: text("id").primaryKey(),
  posyanName: text("posyan_name").notNull(),
  kabupaten: text("kabupaten").notNull(),
  category: text("category").notNull().default("keluhan"),
  reporterLabel: text("reporter_label").notNull(),
  topic: text("topic").notNull(),
  detail: text("detail").notNull(),
  vulnerableGroupsJson: text("vulnerable_groups_json").notNull().default("[]"),
  fikihRef: text("fikih_ref").notNull().default("FIKIH-RENTAN"),
  needsAdjustment: text("needs_adjustment"),
  status: text("status").notNull().default("masuk"),
  responseNote: text("response_note"),
  handledByRole: text("handled_by_role"),
  handledAtWorldTime: text("handled_at_world_time"),
  submittedAtWorldTime: text("submitted_at_world_time").notNull(),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const lazismuDonations = sqliteTable("lazismu_donations", {
  id: text("id").primaryKey(),
  donationType: text("donation_type").notNull(),
  donorLabel: text("donor_label").notNull(),
  accountNumber: text("account_number").notNull(),
  amountIdr: integer("amount_idr").notNull().default(0),
  itemName: text("item_name"),
  quantity: integer("quantity").notNull().default(0),
  unit: text("unit"),
  notes: text("notes"),
  actorRole: text("actor_role").notNull(),
  receivedAtWorldTime: text("received_at_world_time").notNull(),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const lazismuDistributions = sqliteTable("lazismu_distributions", {
  id: text("id").primaryKey(),
  posyanName: text("posyan_name").notNull(),
  kabupaten: text("kabupaten").notNull(),
  spmSector: text("spm_sector").notNull().default("pangan"),
  amountIdr: integer("amount_idr").notNull().default(0),
  itemName: text("item_name").notNull(),
  quantity: integer("quantity").notNull().default(0),
  unit: text("unit").notNull().default("paket"),
  beneficiariesCount: integer("beneficiaries_count").notNull().default(0),
  vulnerablePrioritized: integer("vulnerable_prioritized", { mode: "boolean" })
    .notNull()
    .default(true),
  actorRole: text("actor_role").notNull(),
  distributedAtWorldTime: text("distributed_at_world_time").notNull(),
  source: text("source").notNull().default("user"),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const lazismuReports = sqliteTable("lazismu_reports", {
  id: text("id").primaryKey(),
  reportDate: text("report_date").notNull(),
  submittedToUnit: text("submitted_to_unit").notNull().default("pwm_diy"),
  ccUnitsJson: text("cc_units_json").notNull().default('["mdmc_pp","lazismu_pp"]'),
  totalCashInIdr: integer("total_cash_in_idr").notNull().default(0),
  totalCashOutIdr: integer("total_cash_out_idr").notNull().default(0),
  totalNaturaIn: integer("total_natura_in").notNull().default(0),
  totalNaturaOut: integer("total_natura_out").notNull().default(0),
  auditLppkStatus: text("audit_lppk_status").notNull().default("Belum"),
  notes: text("notes"),
  actorRole: text("actor_role").notNull(),
  submittedAtWorldTime: text("submitted_at_world_time").notNull(),
  dataStatus: text("data_status").notNull().default("SIMULASI"),
});

export const osintSignals = sqliteTable("osint_signals", {
  id: text("id").primaryKey(),
  platform: text("platform").notNull(),
  postUrl: text("post_url"),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  locationText: text("location_text").notNull(),
  hazardType: text("hazard_type").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  kabupatenCodesJson: text("kabupaten_codes_json").notNull().default("[]"),
  kabupatenNamesJson: text("kabupaten_names_json").notNull().default("[]"),
  kalurahanNamesJson: text("kalurahan_names_json").notNull().default("[]"),
  osintStatus: text("osint_status").notNull().default("BELUM_DIVERIFIKASI"),
  actorRole: text("actor_role").notNull().default("operator_diy"),
  createdAt: text("created_at").notNull(),
  mode: text("mode").notNull().default("live"),
});

export const verificationAssignments = sqliteTable(
  "verification_assignments",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id").notNull(),
    incidentTitle: text("incident_title").notNull(),
    regionName: text("region_name").notNull(),
    hazardType: text("hazard_type").notNull(),
    assignedUnit: text("assigned_unit").notNull(),
    assigneeName: text("assignee_name").notNull(),
    assigneeContact: text("assignee_contact"),
    deadlineMinutes: integer("deadline_minutes").notNull().default(45),
    checklistJson: text("checklist_json").notNull(),
    notes: text("notes"),
    status: text("status").notNull().default("ASSIGNED"),
    resultSummary: text("result_summary"),
    confirmedHazardType: text("confirmed_hazard_type"),
    confirmedAffected: integer("confirmed_affected"),
    confirmedDisplaced: integer("confirmed_displaced"),
    confirmedSource: text("confirmed_source"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_verification_assignments_incident_id").on(table.incidentId),
  ]
);

export const liveIncidents = sqliteTable(
  "live_incidents",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    hazardType: text("hazard_type").notNull(),
    province: text("province").notNull(),
    regency: text("regency").notNull(),
    localMention: text("local_mention"),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    geoPrecision: text("geo_precision").notNull().default("kabupaten"),
    trustTier: text("trust_tier").notNull().default("TIER_3_PERLU_VERIFIKASI"),
    lifecycleStatus: text("lifecycle_status")
      .notNull()
      .default("AKTIF_TERKONFIRMASI"),
    confirmationState: text("confirmation_state"),
    officialStatus: text("official_status"),
    internalAlertLevel: text("internal_alert_level"),
    damagedHouses: integer("damaged_houses"),
    submergedHouses: integer("submerged_houses"),
    waterLevelCm: integer("water_level_cm"),
    affectedEstimate: integer("affected_estimate"),
    displacedEstimate: integer("displaced_estimate"),
    shakemapUrl: text("shakemap_url"),
    feltReport: text("felt_report"),
    sourcesJson: text("sources_json").notNull().default("[]"),
    metadataJson: text("metadata_json").notNull().default("{}"),
    firstSeenAt: text("first_seen_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    eventTime: text("event_time").notNull(),
  },
  (table) => [
    index("idx_live_incidents_event_time").on(table.eventTime),
    index("idx_live_incidents_lifecycle").on(table.lifecycleStatus),
  ]
);

export const liveIncidentTimeline = sqliteTable(
  "live_incident_timeline",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id").notNull(),
    eventType: text("event_type").notNull(),
    sourceName: text("source_name").notNull(),
    summary: text("summary").notNull(),
    sourceUrl: text("source_url"),
    occurredAt: text("occurred_at").notNull(),
  },
  (table) => [
    index("idx_live_incident_timeline_incident_id").on(table.incidentId),
  ]
);

/**
 * N20-3 — umpan balik manusia pada berita Live. Satu baris per (insiden, peran): peran yang sama mengubah
 * pendapatnya = baris diperbarui. Menyimpan potret judul agar antrean tinjauan tetap terbaca setelah berita
 * hilang dari peta. TIDAK pernah menyentuh `world_events`; sejak N21-1 tabel ini hidup di `opsDb` (bukan `simDb`).
 */
export const newsFeedback = sqliteTable(
  "news_feedback",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id").notNull(),
    incidentTitle: text("incident_title").notNull(),
    hazardType: text("hazard_type").notNull().default(""),
    sourceName: text("source_name").notNull().default(""),
    incidentOccurredAt: text("incident_occurred_at").notNull().default(""),
    /** Salah satu dari `NEWS_FEEDBACK_REASONS` (divalidasi di lapisan rute/toko). */
    reason: text("reason").notNull(),
    reportedByRole: text("reported_by_role").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_news_feedback_incident_id").on(table.incidentId),
    index("idx_news_feedback_reason").on(table.reason),
  ]
);

/**
 * N20-3 — kandidat frasa kamus penolak judul. Lahir `USULAN`; hanya klik manusia berwenang (`rule:ratify`)
 * yang mengubahnya menjadi `DISAHKAN` (aktif di gerbang berita) atau `DITOLAK`. Tidak ada pembelajaran otomatis.
 */
export const newsDictionaryCandidates = sqliteTable(
  "news_dictionary_candidates",
  {
    id: text("id").primaryKey(),
    phrase: text("phrase").notNull(),
    kind: text("kind").notNull(),
    supportCount: integer("support_count").notNull(),
    exampleTitlesJson: text("example_titles_json").notNull().default("[]"),
    status: text("status").notNull().default("USULAN"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    decidedByRole: text("decided_by_role"),
    decidedByJabatan: text("decided_by_jabatan"),
    decidedAt: text("decided_at"),
  },
  (table) => [index("idx_news_dictionary_candidates_status").on(table.status)]
);

/**
 * N20-5 — keadaan pemantau per sumber data Live (satu baris per `LiveSourceDef.id`): sukses terakhir, kegagalan
 * beruntun, butir feed terbaru, jeda otomatis, dan peringatan aktif (untuk audit sekali-per-perubahan). Hanya
 * jalur Live; TIDAK pernah menyentuh `world_events` (master I-6). Sejak N21-1 tabel ini ikut `news_feedback` di `opsDb`.
 */
export const sourceHealthState = sqliteTable("source_health_state", {
  sourceId: text("source_id").primaryKey(),
  firstTrackedMs: integer("first_tracked_ms").notNull(),
  lastStatus: text("last_status").notNull().default("offline"),
  lastStatusMs: integer("last_status_ms").notNull(),
  lastSuccessMs: integer("last_success_ms"),
  /** Nilai `nextRetryAt` (ms) terakhir yang terlihat; berubah = ada percobaan gagal baru. */
  retryMarkerMs: integer("retry_marker_ms"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  firstFailureMs: integer("first_failure_ms"),
  /** Tanggal terbit terbaru (ms) di antara butir feed yang pernah terlihat. */
  newestItemMs: integer("newest_item_ms"),
  /** 0/1 (boolean SQLite). */
  paused: integer("paused").notNull().default(0),
  pausedAtMs: integer("paused_at_ms"),
  pausedReason: text("paused_reason"),
  resumedAtMs: integer("resumed_at_ms"),
  resumedByRole: text("resumed_by_role"),
  /** JSON `Array<{ code, sinceMs }>` peringatan yang sedang aktif pada siklus terakhir. */
  activeAlertsJson: text("active_alerts_json").notNull().default("[]"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * N20-5 — ledger butir feed 7 hari: SATU baris per (sumber, butir) sejak pertama terlihat, dengan hasil gerbang
 * (lolos/ditolak/prasaring/usang/duplikat). Dasar hitungan diambil/lolos/ditolak per sumber dan atribusi umpan balik
 * manusia ke sumber (lewat `incident_id` butir yang lolos). Dipangkas setelah retensi (35 hari).
 */
export const sourceItemLog = sqliteTable(
  "source_item_log",
  {
    sourceId: text("source_id").notNull(),
    itemKey: text("item_key").notNull(),
    firstSeenMs: integer("first_seen_ms").notNull(),
    outcome: text("outcome").notNull(),
    incidentId: text("incident_id"),
  },
  (table) => [
    primaryKey({ columns: [table.sourceId, table.itemKey] }),
    index("idx_source_item_log_seen").on(table.firstSeenMs),
    index("idx_source_item_log_incident").on(table.incidentId),
  ]
);

/**
 * N21-1 — log audit operasional (Mode Live & tata kelola) pada `opsDb`. Padanan `audit_logs` simulasi yang TIDAK
 * dihapus `world/reset`. `prevHash`/`hash` diisi oleh rantai hash `N21-3`; sebelum itu `NULL`.
 * Hanya hidup di `opsDb` (lihat `src/db/opsSchema.ts`).
 */
export const auditLogsOps = sqliteTable(
  "audit_logs_ops",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Waktu NYATA (ISO 8601) kejadian — bukan jam dunia simulasi. */
    occurredAt: text("occurred_at").notNull(),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    detailJson: text("detail_json").notNull(),
    mode: text("mode").notNull().default("live"),
    prevHash: text("prev_hash"),
    hash: text("hash"),
  },
  (table) => [index("idx_audit_logs_ops_entity").on(table.entityType, table.entityId)]
);

/**
 * N21-2 — akun pengguna Mode Live. Hanya di `opsDb`. `passwordHash` = `scrypt$…` (lihat `lib/auth/password.ts`);
 * kolom ini boleh `NULL` (mis. akun dipulihkan dari cadangan yang menyunting hash) — akun demikian tidak bisa masuk
 * sampai kata sandinya disetel ulang oleh `admin_pusat`.
 */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  /** Nama tampilan FIKTIF atau jabatan (tidak pernah nama orang nyata dalam repo/seed). */
  displayName: text("display_name").notNull(),
  roleId: text("role_id").notNull(),
  /** Unit organisasi tempat pengguna terikat (id `org_units` di simDb), mis. `mdmc_pdm_sleman`. */
  orgUnitId: text("org_unit_id").notNull(),
  passwordHash: text("password_hash"),
  mustChangePassword: integer("must_change_password", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("aktif"),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: text("locked_until"),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by").notNull(),
  updatedAt: text("updated_at").notNull(),
  lastLoginAt: text("last_login_at"),
});

/** N21-2 — sesi. `id` = SHA-256 token (token mentah TIDAK pernah disimpan). Tidak ikut cadangan. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    /** Batas mutlak. */
    expiresAt: text("expires_at").notNull(),
    /** Batas tanpa aktivitas (digeser aktivitas, tidak pernah melewati `expiresAt`). */
    idleExpiresAt: text("idle_expires_at").notNull(),
    revokedAt: text("revoked_at"),
  },
  (table) => [index("idx_sessions_user").on(table.userId)]
);

/** N21-2 — ember pembatasan laju percobaan masuk (kunci = SHA-256 klien/pengguna). Tidak ikut cadangan. */
export const loginAttempts = sqliteTable("login_attempts", {
  key: text("key").primaryKey(),
  windowStart: text("window_start").notNull(),
  count: integer("count").notNull().default(0),
});

/**
 * N21-3 — rekam persetujuan eksplisit penerima notifikasi (hanya di `opsDb`). `subjectRef` = id pseudonim
 * (mis. `usr_…`); tidak pernah nomor telepon/email. Lihat `src/lib/privacy/consent.ts`.
 */
export const consentRecords = sqliteTable(
  "consent_records",
  {
    id: text("id").primaryKey(),
    subjectRef: text("subject_ref").notNull(),
    purpose: text("purpose").notNull(),
    channel: text("channel").notNull(),
    policyVersion: text("policy_version").notNull(),
    grantedAt: text("granted_at").notNull(),
    grantedVia: text("granted_via").notNull(),
    withdrawnAt: text("withdrawn_at"),
  },
  // Keunikan (subject_ref, purpose, channel) ditegakkan oleh DDL `opsSchema.ts` (UNIQUE).
  (table) => [index("idx_consent_records_subject").on(table.subjectRef)]
);

export const notificationOutbox = sqliteTable(
  "notification_outbox",
  {
    id: text("id").primaryKey(),
    channel: text("channel").notNull(),
    recipientId: text("recipient_id").notNull(),
    templateId: text("template_id").notNull(),
    kind: text("kind").notNull(),
    payloadJson: text("payload_json").notNull(),
    status: text("status").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    idempotencyKey: text("idempotency_key").notNull(),
    notBefore: text("not_before"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    sentAt: text("sent_at"),
  },
  // Keunikan `idempotency_key` ditegakkan oleh DDL `opsSchema.ts` (UNIQUE).
  (table) => [index("idx_notification_outbox_recipient").on(table.recipientId, table.channel, table.createdAt)]
);

export const notificationEndpoints = sqliteTable(
  "notification_endpoints",
  {
    id: text("id").primaryKey(),
    recipientId: text("recipient_id").notNull(),
    channel: text("channel").notNull(),
    address: text("address").notNull(),
    unitLabel: text("unit_label").notNull(),
    unitLevel: text("unit_level").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  // Keunikan (recipient_id, channel) ditegakkan oleh DDL `opsSchema.ts` (UNIQUE).
  (table) => [index("idx_notification_endpoints_recipient").on(table.recipientId)]
);

export const resourceRegistry = sqliteTable(
  "resource_registry",
  {
    id: text("id").primaryKey(),
    unitId: text("unit_id").notNull(),
    kind: text("kind").notNull(),
    qty: integer("qty").notNull(),
    status: text("status").notNull(),
    confidence: text("confidence").notNull().default("sedang"),
    updatedBy: text("updated_by").notNull(),
    updatedRole: text("updated_role").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  // Keunikan (unit_id, kind) ditegakkan oleh DDL `opsSchema.ts` (UNIQUE).
  (table) => [index("idx_resource_registry_unit").on(table.unitId)]
);

export type ResourceRegistryRow = typeof resourceRegistry.$inferSelect;
export type NotificationOutboxRow = typeof notificationOutbox.$inferSelect;
export type NotificationEndpointRow = typeof notificationEndpoints.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type ConsentRecordRow = typeof consentRecords.$inferSelect;
export type WorldStateRow = typeof worldState.$inferSelect;
export type WorldEventRow = typeof worldEvents.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
export type AuditLogOpsRow = typeof auditLogsOps.$inferSelect;
export type OrgUnitRow = typeof orgUnits.$inferSelect;
export type AumAssetRow = typeof aumAssets.$inferSelect;
export type FictionalPersonnelRow = typeof fictionalPersonnel.$inferSelect;
export type SimSnapshotRow = typeof simSnapshots.$inferSelect;
export type LiveCacheRow = typeof liveCache.$inferSelect;
export type RuleDocumentRow = typeof ruleDocuments.$inferSelect;
export type GovernanceRuleRow = typeof governanceRules.$inferSelect;
export type LaneCoordinationRow = typeof laneCoordinations.$inferSelect;
export type LaneInstructionRow = typeof laneInstructions.$inferSelect;
export type LaneReportUpRow = typeof laneReportUps.$inferSelect;
export type QrdDispatchRow = typeof qrdDispatches.$inferSelect;
export type CommandPostRow = typeof commandPosts.$inferSelect;
export type VolunteerAssignmentRow = typeof volunteerAssignments.$inferSelect;
export type FieldReportRow = typeof fieldReports.$inferSelect;
export type AssessmentRow = typeof assessments.$inferSelect;
export type SitrepReportRow = typeof sitrepReports.$inferSelect;
export type HoaxReportRow = typeof hoaxReports.$inferSelect;
export type MealFeedbackRow = typeof mealFeedbacks.$inferSelect;
export type LazismuDonationRow = typeof lazismuDonations.$inferSelect;
export type LazismuDistributionRow = typeof lazismuDistributions.$inferSelect;
export type LazismuReportRow = typeof lazismuReports.$inferSelect;
export type OsintSignalRow = typeof osintSignals.$inferSelect;
export type VerificationAssignmentRow = typeof verificationAssignments.$inferSelect;
export type LiveIncidentRow = typeof liveIncidents.$inferSelect;
/** N25-7 - riwayat dampak (puncak-sekarang) dan koreksi manusia; opsDb saja. */
export const liveImpactSnapshot = sqliteTable(
  "live_impact_snapshot",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id").notNull(),
    asOf: text("as_of").notNull(),
    phase: text("phase").notNull(),
    contentHash: text("content_hash").notNull(),
    headlineBasis: text("headline_basis").notNull(),
    sourcesJson: text("sources_json").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_live_impact_snapshot_incident").on(table.incidentId, table.asOf)]
);

export const liveImpactCorrection = sqliteTable(
  "live_impact_correction",
  {
    id: text("id").primaryKey(),
    incidentId: text("incident_id").notNull(),
    field: text("field").notNull(),
    action: text("action").notNull(),
    minValue: real("min_value"),
    maxValue: real("max_value"),
    reason: text("reason").notNull(),
    actorRole: text("actor_role").notNull(),
    actorUserId: text("actor_user_id"),
    originalJson: text("original_json"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_live_impact_correction_incident").on(table.incidentId, table.createdAt)]
);

/** N25-10 - baris impor laporan resmi BNPB/BPBD (manusia): USULAN -> DISAHKAN/DITOLAK; opsDb saja. */
export const officialImportRow = sqliteTable(
  "official_import_row",
  {
    id: text("id").primaryKey(),
    batchId: text("batch_id").notNull(),
    rowIndex: integer("row_index").notNull(),
    status: text("status").notNull(),
    hazard: text("hazard").notNull(),
    hazardsJson: text("hazards_json").notNull(),
    province: text("province"),
    regency: text("regency").notNull(),
    sourceLabel: text("source_label").notNull(),
    docTitle: text("doc_title"),
    publisher: text("publisher"),
    docDate: text("doc_date"),
    periodLabel: text("period_label"),
    valuesJson: text("values_json").notNull(),
    rawLine: text("raw_line").notNull(),
    warningsJson: text("warnings_json").notNull(),
    incidentId: text("incident_id"),
    createdIncident: integer("created_incident").notNull().default(0),
    decidedByRole: text("decided_by_role"),
    decidedByUser: text("decided_by_user"),
    decidedAt: text("decided_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_official_import_row_status").on(table.status, table.createdAt),
    index("idx_official_import_row_incident").on(table.incidentId),
  ]
);
export type OfficialImportRowRecord = typeof officialImportRow.$inferSelect;

export const actionCardState = sqliteTable(
  "action_card_state",
  {
    cardId: text("card_id").primaryKey(),
    incidentId: text("incident_id").notNull(),
    state: text("state").notNull(),
    reason: text("reason"),
    byRole: text("by_role").notNull(),
    byUserId: text("by_user_id"),
    outboxStatus: text("outbox_status"),
    assignmentId: text("assignment_id"),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_action_card_state_incident").on(table.incidentId)]
);

export type ActionCardStateRow = typeof actionCardState.$inferSelect;
export type LiveImpactSnapshotRow = typeof liveImpactSnapshot.$inferSelect;
export type LiveImpactCorrectionRow = typeof liveImpactCorrection.$inferSelect;
export type LiveIncidentTimelineRow = typeof liveIncidentTimeline.$inferSelect;
export type NewsFeedbackRow = typeof newsFeedback.$inferSelect;
export type NewsDictionaryCandidateRow = typeof newsDictionaryCandidates.$inferSelect;
export type SourceHealthStateRow = typeof sourceHealthState.$inferSelect;
export type SourceItemLogRow = typeof sourceItemLog.$inferSelect;

/** N22-1 — pembacaan hidrologi & cuaca Mode Live (opsDb). `level` NULL = tidak tersedia, bukan 0. */
export const hydroObservations = sqliteTable(
  "hydro_observations",
  {
    id: text("id").primaryKey(),
    stationId: text("station_id").notNull(),
    river: text("river").notNull(),
    metric: text("metric").notNull(),
    level: real("level"),
    unit: text("unit").notNull(),
    thresholdSiaga: real("threshold_siaga"),
    thresholdAwas: real("threshold_awas"),
    observedAt: text("observed_at").notNull(),
    sourceName: text("source_name").notNull(),
    dataOrigin: text("data_origin").notNull(),
    fetchedAt: text("fetched_at").notNull(),
  },
  // Keunikan (station_id, metric, observed_at) ditegakkan oleh DDL `opsSchema.ts` (UNIQUE).
  (table) => [index("idx_hydro_observations_station").on(table.stationId, table.metric, table.observedAt)]
);

export type HydroObservationRow = typeof hydroObservations.$inferSelect;
