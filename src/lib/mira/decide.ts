// Mesin keputusan 3 zona Mira.
// Panggil Claude untuk DAPAT rekomendasi + alasan, lalu ENFORCEMENT di kode:
// aturan-aturan hard-stop di bawah selalu MENIMPA output AI.
//
// Catatan arsitektur: Mira belum MENULIS ke fund_requests (integrasi ke
// sistem Pengajuan Dana + realisasi Purchasing adalah fase berikutnya).
// Untuk sekarang keputusan dicatat di ai_cfo_decisions + ai_cfo_audit_log,
// dan notifikasi dikirim via ai_cfo_messages + push FCM.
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
  input: DecideInput
): Promise<DecideResult> {
  const cfg = await getMiraConfig();
  const vars = defaultVars(cfg);
  const BATAS = Number(vars.BATAS_AUTO_ACC) || 500000;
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
          BATAS_AUTO_ACC: BATAS,
          KAS_MINIMUM: MIN,
          PERSEN_PERINGATAN: Number(vars.PERSEN_PERINGATAN) || 80,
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

  // --- Hard rule 1: nominal > BATAS → maks kuning (tidak boleh auto-ACC) ---
  if (input.nominal > BATAS) {
    if (zona === "hijau") {
      alasan.push(
        `Nominal (Rp ${input.nominal.toLocaleString("id-ID")}) melebihi batas auto-ACC (Rp ${BATAS.toLocaleString("id-ID")}).`
      );
    }
    if (zona === "hijau") zona = "kuning";
  }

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
  // Frekuensi pengajuan TIDAK lagi membatasi auto-ACC. Nominal besar tetap kena
  // hard rule 1 (> BATAS → eskalasi). splitCount tetap dihitung untuk konteks AI.

  // --- Hard rule 6: nominal jauh di atas kewajaran riwayat (median) → MERAH ---
  if (median !== null && input.nominal > median * 3 && zona !== "merah") {
    alasan.push(
      `Nominal (Rp ${input.nominal.toLocaleString("id-ID")}) >3× median riwayat kategori (Rp ${median.toLocaleString("id-ID")}) — di atas kewajaran, diteruskan ke Admin.`
    );
    zona = "kuning"; // eskalasi, bukan tolak — biar manusia yang nilai
  }
  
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
    config: { BATAS_AUTO_ACC: BATAS, KAS_MINIMUM: MIN },
    kas: kas ? { kas: kas.kas, asOf: kas.asOf } : null,
    kas_sesudah: kasSesudah,
    cashflow_bulanan: cashflowBulanan,
    anggaran_per_kategori_status: "tidak_ada_sistem",
    riwayat_kategori_count: riwayat.length,
    riwayat_kategori_median: median,
    pengajuan_7hari: splitCount,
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
