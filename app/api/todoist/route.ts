import { NextRequest, NextResponse } from "next/server"
import { listarTarefas, anotarTarefa, concluirTarefa, ligarTodoist, desligarTodoist, situacaoTodoist } from "@/app/lib/todoistServidor"

// Tarefas do Todoist do Felipe (com login).
//   GET                       tarefas abertas ({ ligado, tarefas })
//   GET ?situacao=1           se está ligado
//   POST { texto }            anota uma tarefa (entende "amanhã 10h", "#Projeto", "p1")
//   POST { concluir: id }     conclui
//   PUT { token }             liga (confere o token antes)
//   DELETE                    desliga
export const maxDuration = 30
const falha = (e: unknown, status = 400) => NextResponse.json({ erro: e instanceof Error ? e.message : "Não deu certo." }, { status })

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("situacao")) return NextResponse.json(await situacaoTodoist())
  try { return NextResponse.json(await listarTarefas()) } catch (e) { return falha(e, 502) }
}
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({})) as { texto?: string; concluir?: string }
  try {
    if (b.concluir) { await concluirTarefa(String(b.concluir)); return NextResponse.json({ ok: true }) }
    return NextResponse.json({ ok: true, tarefa: await anotarTarefa(String(b.texto ?? "")) })
  } catch (e) { return falha(e) }
}
export async function PUT(req: NextRequest) {
  const { token } = await req.json().catch(() => ({})) as { token?: string }
  try { await ligarTodoist(String(token ?? "")); return NextResponse.json({ ok: true }) } catch (e) { return falha(e) }
}
export async function DELETE() { await desligarTodoist(); return NextResponse.json({ ok: true }) }
