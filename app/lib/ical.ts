// iCalendar (RFC 5545) do jeito que o calendário da ENYLA precisa. Puro.
// - gerarIcs: a agenda "ENYLA" que o Google Agenda assina por link (eventos de dia inteiro).
// - lerIcs: os compromissos do Google Agenda do Felipe (pelo "endereço secreto no formato iCal"), com as repetições
//   mais comuns (diária, semanal, mensal, anual; INTERVAL, COUNT, UNTIL, BYDAY) e as exceções (EXDATE).
import type { EventoCalendario } from "./calendario"

// ── Gerar ────────────────────────────────────────────────────────────────────
const escapar = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n")
// Linhas de no máximo 75 bytes; a continuação começa com espaço
function dobrar(linha: string): string {
  const partes: string[] = []
  let atual = "", bytes = 0
  for (const ch of linha) {
    const b = Buffer.byteLength(ch)
    if (bytes + b > (partes.length ? 74 : 75)) { partes.push(atual); atual = ""; bytes = 0 }
    atual += ch; bytes += b
  }
  partes.push(atual)
  return partes.join("\r\n ")
}
const dataIcs = (iso: string) => iso.slice(0, 10).replace(/-/g, "")
const diaSeguinte = (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export function gerarIcs(eventos: EventoCalendario[], a: { nome: string; agora: Date; link?: string }): string {
  const carimbo = a.agora.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
  const linhas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ENYLA//Calendario//PT", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapar(a.nome)}`, "X-WR-TIMEZONE:America/Sao_Paulo", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
  ]
  for (const e of eventos) {
    const titulo = `${e.atrasado ? "ATRASADO · " : ""}${e.titulo}${e.valor != null ? ` · ${brl(e.valor)}` : ""}`
    linhas.push("BEGIN:VEVENT", `UID:${e.id}@enyla.com.br`, `DTSTAMP:${carimbo}`,
      `DTSTART;VALUE=DATE:${dataIcs(e.data)}`, `DTEND;VALUE=DATE:${dataIcs(diaSeguinte(e.data))}`,
      `SUMMARY:${escapar(titulo)}`, ...(e.detalhe || a.link ? [`DESCRIPTION:${escapar([e.detalhe, a.link].filter(Boolean).join("\n"))}`] : []),
      "TRANSP:TRANSPARENT", "END:VEVENT")
  }
  linhas.push("END:VCALENDAR")
  return linhas.map(dobrar).join("\r\n") + "\r\n"
}

// ── Ler ──────────────────────────────────────────────────────────────────────
type Prop = { nome: string; params: Record<string, string>; valor: string }
function propriedades(bloco: string[]): Prop[] {
  return bloco.map(l => {
    const i = l.indexOf(":"); if (i < 0) return null
    const [nome, ...ps] = l.slice(0, i).split(";")
    const params = Object.fromEntries(ps.map(p => { const [k, v = ""] = p.split("="); return [k.toUpperCase(), v.replace(/^"|"$/g, "")] }))
    return { nome: nome.toUpperCase(), params, valor: l.slice(i + 1) }
  }).filter((p): p is Prop => !!p)
}
const desescapar = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1")

// Hora de São Paulo de um instante UTC (o Brasil não tem horário de verão desde 2019: UTC−3)
const deUtc = (ms: number) => { const d = new Date(ms - 3 * 3600_000); return { data: d.toISOString().slice(0, 10), hora: d.toISOString().slice(11, 16) } }

/** Data/hora de um DTSTART/EXDATE. Sem hora: dia inteiro. Com Z: UTC. Com TZID ou flutuante: hora local (tratada como SP). */
function quando(p: Prop | undefined): { data: string; hora?: string; ms: number } | null {
  if (!p) return null
  const v = p.valor.trim()
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v)
  if (!m) return null
  const [, a, mo, d, h, mi, , z] = m
  if (!h || p.params.VALUE === "DATE") return { data: `${a}-${mo}-${d}`, ms: Date.UTC(+a, +mo - 1, +d, 12) }
  if (z) { const ms = Date.UTC(+a, +mo - 1, +d, +h, +mi); return { ...deUtc(ms), ms } }
  return { data: `${a}-${mo}-${d}`, hora: `${h}:${mi}`, ms: Date.UTC(+a, +mo - 1, +d, +h + 3, +mi) }
}

const DIAS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }
const MAX_REPETICOES = 1500

/** Datas (yyyy-mm-dd) de um evento repetido entre `de` e `ate` (inclusive). */
function repetir(inicio: string, rrule: string, de: string, ate: string, excecoes: Set<string>): string[] {
  const r = Object.fromEntries(rrule.split(";").map(x => x.split("=")).map(([k, v]) => [k.toUpperCase(), v]))
  const freq = r.FREQ, intervalo = Math.max(1, Number(r.INTERVAL) || 1), count = r.COUNT ? Number(r.COUNT) : Infinity
  const ateRegra = r.UNTIL ? `${r.UNTIL.slice(0, 4)}-${r.UNTIL.slice(4, 6)}-${r.UNTIL.slice(6, 8)}` : null
  const limite = ateRegra && ateRegra < ate ? ateRegra : ate
  const byday = r.BYDAY ? r.BYDAY.split(",").map(x => DIAS[x.slice(-2)]).filter(x => x != null) : null
  const d0 = new Date(`${inicio}T12:00:00Z`)
  const fora: string[] = []
  let n = 0
  const conta = (iso: string) => { n++; if (iso >= de && iso <= limite && !excecoes.has(iso)) fora.push(iso) }
  if (freq === "WEEKLY" && byday?.length) {
    const semana0 = new Date(d0); semana0.setUTCDate(d0.getUTCDate() - d0.getUTCDay())
    for (let w = 0; n < count && n < MAX_REPETICOES; w += intervalo) {
      const base = new Date(semana0); base.setUTCDate(semana0.getUTCDate() + 7 * w)
      if (base.toISOString().slice(0, 10) > limite) break
      for (const dia of [...byday].sort()) {
        const x = new Date(base); x.setUTCDate(base.getUTCDate() + dia)
        const iso = x.toISOString().slice(0, 10)
        if (iso < inicio || n >= count) continue
        if (iso > limite) break
        conta(iso)
      }
    }
    return fora
  }
  const passo = (i: number) => {
    const x = new Date(d0)
    if (freq === "DAILY") x.setUTCDate(d0.getUTCDate() + i * intervalo)
    else if (freq === "WEEKLY") x.setUTCDate(d0.getUTCDate() + 7 * i * intervalo)
    else if (freq === "MONTHLY") x.setUTCMonth(d0.getUTCMonth() + i * intervalo)
    else if (freq === "YEARLY") x.setUTCFullYear(d0.getUTCFullYear() + i * intervalo)
    else return null
    return x.toISOString().slice(0, 10)
  }
  for (let i = 0; n < count && i < MAX_REPETICOES; i++) {
    const iso = passo(i)
    if (!iso || iso > limite) break
    conta(iso)
  }
  return fora
}

/** Compromissos entre `de` e `ate` (yyyy-mm-dd), como eventos do tipo "google". */
export function lerIcs(texto: string, de: string, ate: string): EventoCalendario[] {
  const linhas = texto.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/)
  const blocos: string[][] = []
  let atual: string[] | null = null
  for (const l of linhas) {
    if (l === "BEGIN:VEVENT") atual = []
    else if (l === "END:VEVENT") { if (atual) blocos.push(atual); atual = null }
    else if (atual) atual.push(l)
  }
  // Ocorrências alteradas (RECURRENCE-ID) substituem a original daquele dia
  const alteradas = new Map<string, Set<string>>()
  const props = blocos.map(propriedades)
  for (const ps of props) {
    const uid = ps.find(p => p.nome === "UID")?.valor, rid = quando(ps.find(p => p.nome === "RECURRENCE-ID"))
    if (uid && rid) { const s = alteradas.get(uid) ?? new Set(); s.add(rid.data); alteradas.set(uid, s) }
  }
  const eventos: EventoCalendario[] = []
  for (const ps of props) {
    const get = (n: string) => ps.find(p => p.nome === n)
    if (get("STATUS")?.valor === "CANCELLED") continue
    const ini = quando(get("DTSTART")); if (!ini) continue
    const uid = get("UID")?.valor ?? `${ini.data}-${eventos.length}`
    const titulo = desescapar(get("SUMMARY")?.valor ?? "(sem título)")
    const local = get("LOCATION")?.valor ? desescapar(get("LOCATION")!.valor) : undefined
    const rrule = get("RRULE")?.valor
    const excecoes = new Set<string>([...(alteradas.get(uid) ?? [])])
    for (const p of ps.filter(p => p.nome === "EXDATE")) for (const v of p.valor.split(",")) { const q = quando({ ...p, valor: v }); if (q) excecoes.add(q.data) }
    const datas = rrule && !get("RECURRENCE-ID") ? repetir(ini.data, rrule, de, ate, excecoes) : ini.data >= de && ini.data <= ate ? [ini.data] : []
    for (const data of datas) eventos.push({ id: `google-${uid}-${data}`, data, hora: ini.hora, tipo: "google", titulo, detalhe: local })
  }
  return eventos.sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? "").localeCompare(b.hora ?? ""))
}
