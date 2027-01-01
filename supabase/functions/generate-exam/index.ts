// Supabase Edge Function: generate-exam
// Deploy in Supabase Dashboard -> Edge Functions -> Deploy a new function -> Via Editor (name: generate-exam)
// Add Secret GEMINI_API_KEY in Edge Functions -> Secrets (free key from https://aistudio.google.com/apikey)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "Missing GEMINI_API_KEY secret" }), {
        status: 500,
        headers: { ...CORS, "Content-Type": "application/json" },
      });
    }

    const { blueprint, focus } = await req.json();
    const slotGuide = (blueprint.slots || []).map((s: any) => ({
      slot: s.slot,
      topic: s.topic,
      points: s.points,
      sample_patterns: (s.pool || []).map((p: any) => ({ pattern: p.pattern, years: p.years, example_q: p.q })),
    }));

    const prompt = [
      `Bạn là giảng viên ra đề thi đại học tại ${blueprint.faculty} (HUS-VNU).`,
      `Biên soạn 1 đề thi MỚI cho học phần "${blueprint.subject}" (${blueprint.code}), thời gian ${blueprint.duration} phút, tổng 10 điểm.`,
      `Bám sát cấu trúc từng câu (slot, topic, points) dưới đây nhưng BIẾN TẤU số liệu/chất/hàm số mới và DỰ ĐOÁN trọng tâm sát thực tế nhất.`,
      `Công thức Toán & Hóa viết chuẩn LaTeX kẹp trong $...$ hoặc $$...$$. Ghi lời giải chi tiết vào "answer" và lý do dự đoán 1 câu vào "forecast_reason".`,
      focus ? `Yêu cầu thêm: ${focus}` : "",
      `Ma trận:\n${JSON.stringify(slotGuide)}`,
      `Trả về JSON thuần: {"title": string, "questions": [{"slot": string, "topic": string, "points": number, "pattern": string, "forecast_reason": string, "q": string, "answer": string}]}`,
    ]
      .filter(Boolean)
      .join("\n");

    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
        }),
      }
    );

    const data = await r.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    return new Response(raw, {
      status: 200,
      headers: { ...CORS, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...CORS, "Content-Type": "application/json" },
    });
  }
});
