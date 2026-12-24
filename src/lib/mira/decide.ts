// Mesin keputusan 3 PINTU Mira (ACC / TOLAK / ESKALASI).
// Panggil Claude untuk DAPAT rekomendasi + alasan, lalu ENFORCEMENT di kode.
// Pasca-3-pintu cuma ADA 2 hard-stop yang menimpa AI: kas belum tersambung
// (→ eskalasi) dan kas sesudah < minimum (→ tolak/rem). Selebihnya murni
// pertimbangan Mira — tidak ada plafon auto-ACC & tidak ada aturan median.
//
// Mira mencatat keputusan di ai_cfo_decisions + ai_cfo_audit_log, dan route
// menuliskan flag is_approved/is_rejected ke fund_requests + notif via
// ai_cfo_messages + push FCM.
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { AuthUser } from "@/lib/auth";
import {
  getAnthropic,
  getMiraConfig,
  getMiraModel,
} from "@/lib/mira/client";
import { buildSystemPromptDecide, defaultVars } from "@/lib/mira/prompt";
import {
  canSeeKas,
  countSplitPengajuan,
  getBusinessOverview,
  getCashflowHistory,
  getKasPosition,
  getRiwayatKategori,
  getSisaBudget,
  isConflictRole,
} from "@/lib/mira/data";

export type Zona = "hijau" | "kuning" | "merah";
export type Keputusan = "ACC" | "TOLAK" | "ESKALASI";

export type DecideInput = {
  nominal: number;
  kategori: string;
  keperluan: string;
  // true = pemohon menyertakan foto bukti (struk/nota/bukti transfer) saat
  // mengajukan DAN nominalnya sudah direkonsiliasi dengan bukti. Sinyal positif
  // untuk kewajaran nominal; tidak mengubah hard rules.
  ada_bukti?: boolean;
};

export type DecideResult = {
  decisionId: string;
  status: "acc_by_ai" | "rejected_by_ai" | "pending_human";
  zona: Zona;
  keputusan: Keputusan;
  alasan: string[];
  kas_sebelum: number | null;
  kas_sesudah: number | null;
  catatan: string;
  pesanPemohon: string;
  requesterIsApprover: boolean;
  context: Record<string, any>;
};

function parseJsonLoose(s: string): any | null {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {}
  const m = s.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      return JSON.parse(m[0]);
    } catch {}
  }
  return null;
}

// Median absolut riwayat kategori — dipakai gauge kewajaran.
function medianNominal(nums: number[]): number | null {
  const arr = nums.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (arr.length === 0) return null;
  const mid = Math.floor(arr.length / 2);
  return arr.length % 2 ? arr[mid] : Math.round((arr[mid - 1] + arr[mid]) / 2);
}

// Pesan natural untuk pemohon. Dipakai kalau pesan_pemohon dari AI kosong,
// bertentangan dengan keputusan final (karena ditimpa hard rule), atau bocor.
function fallbackPesanPemohon(zona: Zona, input: DecideInput): string {
  const nominal = `Rp ${input.nominal.toLocaleString("id-ID")}`;
  if (zona === "hijau") {
    return `Pengajuan ${nominal} untuk ${input.keperluan} sudah saya setujui. Pencairannya nanti diproses tim Purchasing ya.`;
  }
  if (zona === "merah") {
    return `Maaf, pengajuan ${nominal} untuk ${input.keperluan} belum bisa saya setujui karena kondisinya belum memungkinkan saat ini. Kalau perlu, silakan diskusikan dengan Admin.`;
  }
  return `Pengajuan ${nominal} untuk ${input.keperluan} sudah saya teruskan ke Admin untuk ditinjau. Nanti saya kabari begitu ada keputusan.`;
}

// Kata yang menandakan AI menyebut aturan internal → pakai fallback.
const LEAK_PATTERN = /(auto-?acc|batas|minimum|zona|median)/i;

export async function decidePengajuan(
  user: AuthUser,
  input: DecideInput,
  klarifikasi: Array<{ tanya: string; jawab: string }> = []
): Promise<DecideResult> {
  const cfg = await getMiraConfig();
  const vars = defaultVars(cfg);
  // BATAS_AUTO_ACC sengaja tidak dipakai lagi (3-pintu: tanpa plafon auto-ACC).
  const MIN = Number(vars.KAS_MINIMUM) || 5000000;

  const kas = await getKasPosition();
  const sisaBudget = await getSisaBudget(input.kategori); // selalu null (tidak ada sistem)
  const riwayat = await getRiwayatKategori(input.kategori, 10);
  const splitCount = await countSplitPengajuan(user.id, 7);
  // Konteks bisnis + tren cashflow 3 bln buat penilaian (data penuh — pesan
  // ke pemohon tetap difilter). Bikin Mira nilai lebih tepat.
  const bisnis = await getBusinessOverview(true);
  const cashflowBulanan = await getCashflowHistory(3);

  const kasSebelum = kas ? kas.kas : null;
  const kasSesudah =
    kasSebelum === null ? null : kasSebelum - Math.abs(input.nominal);
  const median = medianNominal(riwayat.map((r) => r.nominal));

  // ---- Panggil AI untuk rekomendasi awal ----
  const anthropic = getAnthropic();
  let aiJson: any = null;
  let aiRaw = "";
  if (anthropic) {
    try {
      const model = await getMiraModel();
      const sys = buildSystemPromptDecide(vars);
      const context = {
        pemohon: {
          id: user.id,
          nama: user.name,
          role: user.role,
          roles: user.roles,
        },
        pengajuan: input,
        ada_bukti: input.ada_bukti === true,
        konfig: {
          // 3-pintu: cuma kas minimum yang jadi rem keputusan.
          KAS_MINIMUM: MIN,
        },
        kas: kas ? { kas: kas.kas, asOf: kas.asOf } : null,
        kas_sesudah_pengajuan: kasSesudah,
        ringkasan_bisnis: bisnis,
        cashflow_bulanan: cashflowBulanan,
        anggaran_per_kategori:
          "TIDAK ADA — jangan jadikan ketiadaan budget sebagai alasan eskalasi",
        riwayat_kategori: riwayat.slice(0, 5),
        riwayat_kategori_median_nominal: median,
        pengajuan_pemohon_7hari: splitCount,
        pemohon_boleh_lihat_kas: canSeeKas(user),
        // Tanya-jawab klarifikasi dgn pemohon (kalau ada) — biar verdict final
        // memperhitungkan jawabannya.
        klarifikasi_pemohon: klarifikasi,
      };
      const resp = await anthropic.messages.create({
        model,
        max_tokens: 2048,
        system: sys,
        messages: [
          {
            role: "user",
            content:
              "Nilai PENGAJUAN DANA ini. Balas HANYA JSON sesuai format OUTPUT di system prompt — tanpa penjelasan tambahan, tanpa fence markdown.\n\nCONTEXT:\n" +
              JSON.stringify(context),
          },
        ],
      });
      aiRaw = (resp.content as any[])
        .filter((b) => b.type === "text")
        .map((b) => b.text ?? "")
        .join("");
      aiJson = parseJsonLoose(aiRaw);
    } catch (e) {
      console.error("[mira.decide] AI error:", e);
    }
  }

  // ---- ENFORCEMENT ----
  let zona: Zona = "kuning";
  let keputusan: Keputusan = "ESKALASI";
  const alasan: string[] = [];

  if (aiJson && typeof aiJson === "object") {
    const z = String(aiJson.zona ?? "").toLowerCase();
    const k = String(aiJson.keputusan ?? "").toUpperCase();
    if (z === "hijau" || z === "kuning" || z === "merah") zona = z as Zona;
    if (k === "ACC" || k === "TOLAK" || k === "ESKALASI") keputusan = k as Keputusan;
    if (Array.isArray(aiJson.alasan)) {
      for (const a of aiJson.alasan) {
        if (typeof a === "string" && a.trim()) alasan.push(a.trim());
      }
    }
  } else {
    alasan.push("Output AI tidak valid — dieskalasikan.");
    zona = "kuning";
    keputusan = "ESKALASI";
  }

  // --- Hard rule 1: DIHAPUS (3-pintu) — tidak ada lagi plafon auto-ACC. ---
  // Nominal besar TIDAK lagi otomatis dieskalasi kode; Mira yang menimbang.
  // Satu-satunya rem angka yang tersisa = kas minimum (hard rule 3 di bawah).

  // --- Hard rule 2: kas tidak diketahui → maks kuning ---
  if (kasSebelum === null) {
    if (zona === "hijau") {
      alasan.push("Posisi kas belum tersambung ke sistem — tidak boleh auto-ACC.");
      zona = "kuning";
    }
  }

  // --- Hard rule 3: kas sesudah < KAS_MINIMUM → MERAH (kas akan kritis) ---
  if (kasSesudah !== null && kasSesudah < MIN) {
    alasan.push(
      `Kas sesudah pencairan (Rp ${kasSesudah.toLocaleString("id-ID")}) akan di bawah minimum (Rp ${MIN.toLocaleString("id-ID")}).`
    );
    zona = "merah";
  }

  // --- Hard rule 4: pemohon ber-role approver ---
  // TIDAK lagi dieskalasi otomatis. Mira menilai pengajuan siapa pun murni dari
  // logika; cukup DITANDAI agar route bisa kirim notif "FYI" ke admin lain
  // (transparansi — jejak pemisahan wewenang tetap ada, tanpa menahan keputusan).
  const requesterIsApprover = isConflictRole([user.role, ...(user.roles ?? [])]);

  // --- Hard rule 5: DINONAKTIFKAN (kebijakan: pengajuan boleh berkali-kali) ---
  // Frekuensi pengajuan TIDAK membatasi keputusan. splitCount tetap dihitung
  // untuk konteks AI (Mira yang menilai, bukan hard-stop).

  // --- Hard rule 6: DIHAPUS (3-pintu) — kewajaran nominal vs median riwayat
  // BUKAN lagi aturan kaku kode. Median tetap dikirim ke AI sebagai KONTEKS
  // (bukan hard-stop) supaya Mira sendiri yang menilai kewajarannya. ---
  
  // Catatan konteks (bukan hard rule): kalau pengajuan menyertakan bukti dan
  // nominalnya sudah dicocokkan ke bukti, tandai di alasan sebagai sinyal
  // positif. TIDAK mengubah zona/keputusan.
  if (input.ada_bukti === true) {
    alasan.push("Bukti terlampir, nominal dicocokkan dengan bon.");
  }

  // Catatan: anggaran per kategori TIDAK ADA sistemnya — tidak dipaksa eskalasi
  // karena itu bukan kekurangan data, tapi memang belum ada sistem anggaran.
  void sisaBudget;

  // Sinkronisasi keputusan final mengikuti zona
  if (zona === "hijau") keputusan = "ACC";
  else if (zona === "merah") keputusan = "TOLAK";
  else keputusan = "ESKALASI";

  const status: DecideResult["status"] =
    zona === "hijau"
      ? "acc_by_ai"
      : zona === "merah"
      ? "rejected_by_ai"
      : "pending_human";

  const catatan =
    aiJson && typeof aiJson.catatan === "string" ? aiJson.catatan : "";

  // Pesan AI hanya dipakai kalau keputusannya sama dengan keputusan final
  // dan tidak menyebut aturan internal / angka kas ke yang tidak berhak.
  const aiKeputusan =
    aiJson && typeof aiJson === "object" ? String(aiJson.keputusan ?? "").toUpperCase() : "";
  const aiPesan =
    aiJson && typeof aiJson === "object" && typeof aiJson.pesan_pemohon === "string"
      ? aiJson.pesan_pemohon.trim()
      : "";
  const pesanBocor =
    LEAK_PATTERN.test(aiPesan) ||
    (!canSeeKas(user) &&
      /\b(kas|saldo|cashflow|arus kas|revenue|omzet|modal|margin|laba|profit|gaji|payroll|kasbon|cicilan)\b/i.test(
        aiPesan
      ));
  const pesanPemohon =
    aiPesan && aiKeputusan === keputusan && !pesanBocor
      ? aiPesan.slice(0, 500)
      : fallbackPesanPemohon(zona, input);

  const contextSnapshot = {
    pemohon: { id: user.id, nama: user.name, role: user.role, roles: user.roles },
    pengajuan: input,
    config: { KAS_MINIMUM: MIN },
    kas: kas ? { kas: kas.kas, asOf: kas.asOf } : null,
    kas_sesudah: kasSesudah,
    cashflow_bulanan: cashflowBulanan,
    anggaran_per_kategori_status: "tidak_ada_sistem",
    riwayat_kategori_count: riwayat.length,
    riwayat_kategori_median: median,
    pengajuan_7hari: splitCount,
    klarifikasi_pemohon: klarifikasi,
    ai_raw: aiRaw,
    ai_parsed: aiJson,
    pesan_pemohon: pesanPemohon,
  };

  // Insert decision record
  const { data: decRow, error: decErr } = await supabaseAdmin
    .from("ai_cfo_decisions")
    .insert({
      requester_id: user.id,
      nominal: input.nominal,
      kategori: input.kategori,
      keperluan: input.keperluan,
      status,
      zona,
      alasan,
      kas_sebelum: kasSebelum,
      kas_sesudah: kasSesudah,
      catatan,
      context_snapshot: contextSnapshot,
    })
    .select("id")
    .single();

  if (decErr || !decRow) {
    console.error("[mira.decide] gagal insert decision:", decErr);
    return {
      decisionId: "",
      status,
      zona,
      keputusan,
      alasan,
      kas_sebelum: kasSebelum,
      kas_sesudah: kasSesudah,
      catatan,
      pesanPemohon,
      requesterIsApprover,
      context: contextSnapshot,
    };
  }

  const decisionId = String((decRow as any).id);

  await supabaseAdmin.from("ai_cfo_audit_log").insert({
    decision_id: decisionId,
    user_id: user.id,
    event: "decided_by_ai",
    payload: { status, zona, keputusan, alasan, context: contextSnapshot },
  });

  return {
    decisionId,
    status,
    zona,
    keputusan,
    alasan,
    kas_sebelum: kasSebelum,
    kas_sesudah: kasSesudah,
    catatan,
    pesanPemohon,
    requesterIsApprover,
    context: contextSnapshot,
  };
}

// ---- GATE NANYA-BALIK: cek apakah Mira perlu 1 info lagi dari pemohon SEBELUM
// memutuskan. Panggilan AI ringan & TERPISAH dari mesin keputusan — TIDAK
// menulis apa pun ke DB. Return pertanyaan (string) kalau perlu nanya, atau
// null kalau sudah siap diputuskan. Cap putaran dipegang pemanggil (route).
export async function needKlarifikasi(
  user: AuthUser,
  input: DecideInput,
  klarifikasi: Array<{ tanya: string; jawab: string }>
): Promise<string | null> {
  const anthropic = getAnthropic();
  if (!anthropic) return null; // tanpa AI → jangan nahan, langsung putuskan

  try {
    const model = await getMiraModel();
    const kas = await getKasPosition();
    const riwayat = await getRiwayatKategori(input.kategori, 10);
    const context = {
      pengajuan: input,
      kas: kas ? { kas: kas.kas } : null,
      riwayat_kategori: riwayat.slice(0, 5),
      klarifikasi_sudah_ada: klarifikasi,
    };
    const sys =
      "Kamu Mira, CFO Solit 03, lagi menilai PENGAJUAN DANA. SEBELUM memutuskan, cek: " +
      "adakah SATU fakta penting yang BELUM kamu tahu, HANYA bisa dijawab oleh PEMOHON, " +
      "dan kalau tahu bikin keputusanmu jauh lebih tepat? (mis. ini keperluan pribadi atau " +
      "operasional? barang sekali pakai atau aset? sudah ada stok serupa?). " +
      "Kalau kategori & keperluannya sudah jelas dan wajar operasional, JANGAN nanya — langsung siap putuskan. " +
      "Kalau keputusan sudah jelas dari data (mis. kas jelas tidak cukup), JANGAN nanya. " +
      "JANGAN interogasi, JANGAN nanya hal yang bisa kamu simpulkan sendiri dari data, dan JANGAN mengulang " +
      "pertanyaan yang sudah dijawab di 'klarifikasi_sudah_ada'. " +
      'Balas HANYA JSON: {"perlu_tanya":boolean,"pertanyaan":string}. ' +
      "pertanyaan = 1 kalimat singkat & sopan ke pemohon kalau perlu_tanya true; kalau false, string kosong.";
    const resp = await anthropic.messages.create({
      model,
      max_tokens: 300,
      system: sys,
      messages: [{ role: "user", content: "CONTEXT:\n" + JSON.stringify(context) }],
    });
    const t = (resp.content as any[])
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("");
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) return null;
    const j = JSON.parse(m[0]);
    if (j && j.perlu_tanya === true && typeof j.pertanyaan === "string" && j.pertanyaan.trim()) {
      return j.pertanyaan.trim().slice(0, 300);
    }
    return null;
  } catch (e) {
    console.error("[mira.needKlarifikasi] error:", e);
    return null; // error → jangan nahan, langsung putuskan
  }
}
