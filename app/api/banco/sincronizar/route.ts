import { NextResponse } from "next/server"
import { sincronizarManual } from "@/app/lib/bancoManual"

export const maxDuration = 60

// "Atualizar extrato": pede o resync à Openi, puxa Openi, Asaas e Pluggy agora e prepara as sugestões. Rota protegida pelo login.
// Divide com a ação sincronizar_banco da porta externa o limite de 1 a cada 5 minutos e 20 por dia (429 se estourar).
// O cron horário e o webhook da Openi não passam por aqui (não pedem resync e não entram na conta).
export async function POST() {
  const r = await sincronizarManual()
  return NextResponse.json(r.corpo, { status: r.status })
}
