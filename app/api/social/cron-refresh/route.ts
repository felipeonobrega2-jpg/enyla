import { NextResponse } from "next/server"
import { renovarSeNecessario } from "@/app/lib/instagramServidor"

// Agendado na Vercel (vercel.json), todo dia: renova o token de longa duração do Instagram quando faltam menos de 20 dias.
// Mesmo padrão de /api/meta/cron-refresh: com CRON_SECRET exige o Bearer; sem ele, só o agendador da Vercel.
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET
  const autorizado = cronSecret
    ? request.headers.get("authorization") === `Bearer ${cronSecret}`
    : /^vercel-cron\//.test(request.headers.get("user-agent") ?? "")
  if (!autorizado) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const r = await renovarSeNecessario()
  return NextResponse.json(r, { status: r.ok ? 200 : 502 })
}
