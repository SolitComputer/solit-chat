// Broadcast SINYAL dari server (bukan isi pesan). Client yang nerima sinyal
// lalu refetch pesan lewat API route ter-auth. Jadi isi chat nggak pernah
// lewat channel publik — aman walau channel belum private.
// Pakai HTTP endpoint realtime (stateless, cocok buat API route).
export async function broadcast(
  topic: string,
  event: string,
  payload: Record<string, any>
) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({ messages: [{ topic, event, payload }] }),
    });
  } catch (err) {
    console.error("[broadcast]", err);
  }
}
