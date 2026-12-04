// Tarefas do Todoist no sistema: o formato que a tela usa e a ordem da lista. Puro (servidor e tela).
export type Tarefa = {
  id: string
  texto: string
  data?: string        // yyyy-mm-dd
  hora?: string        // HH:mm (quando o prazo tem horário)
  prazoTexto?: string  // como o Todoist escreve ("toda segunda", "amanhã 10h")
  repete?: boolean
  prioridade: 1 | 2 | 3 | 4 // como no Todoist: 4 = urgente (p1), 1 = normal
  url: string
}

type DueTodoist = { date?: string; datetime?: string | null; string?: string; is_recurring?: boolean } | null | undefined
export type TarefaTodoist = { id: string; content: string; priority?: number; due?: DueTodoist; checked?: boolean }

/** Converte a tarefa da API v1 do Todoist. A hora vem em `date` ("2026-12-03T10:00:00") ou em `datetime`. */
export function daTodoist(t: TarefaTodoist): Tarefa {
  const bruto = t.due?.datetime || t.due?.date || ""
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(bruto)
  const p = Math.min(4, Math.max(1, Number(t.priority) || 1)) as Tarefa["prioridade"]
  return {
    id: String(t.id), texto: t.content, prioridade: p,
    ...(m ? { data: m[1], ...(m[2] ? { hora: m[2] } : {}) } : {}),
    ...(t.due?.string ? { prazoTexto: t.due.string } : {}),
    ...(t.due?.is_recurring ? { repete: true } : {}),
    url: `https://app.todoist.com/app/task/${t.id}`,
  }
}

/** Atrasadas e de hoje primeiro (por data e hora), depois as futuras, por fim as sem data; prioridade desempata. */
export function ordenarTarefas(lista: Tarefa[]): Tarefa[] {
  return [...lista].sort((a, b) =>
    (a.data ? 0 : 1) - (b.data ? 0 : 1) ||
    (a.data ?? "").localeCompare(b.data ?? "") ||
    (a.hora ?? "99").localeCompare(b.hora ?? "99") ||
    b.prioridade - a.prioridade)
}

export type Grupo = "atrasada" | "hoje" | "depois" | "sem-data"
export function grupoDa(t: Tarefa, hoje: string): Grupo {
  if (!t.data) return "sem-data"
  return t.data < hoje ? "atrasada" : t.data === hoje ? "hoje" : "depois"
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
/** "hoje 10:00", "amanhã", "ontem", "5 dez". */
export function rotuloPrazo(t: Tarefa, hoje: string): string | null {
  if (!t.data) return null
  const dia = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
  const dif = Math.round((dia(t.data) - dia(hoje)) / 86_400_000)
  const base = dif === 0 ? "hoje" : dif === 1 ? "amanhã" : dif === -1 ? "ontem" : `${+t.data.slice(8, 10)} ${MESES[+t.data.slice(5, 7) - 1]}`
  return t.hora ? `${base} ${t.hora}` : base
}
