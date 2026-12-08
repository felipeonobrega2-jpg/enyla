"use client"
// Calendário: entregas, a receber, a pagar e volta de fornecedores num lugar só (mês ou semana). Clicar no dia mostra
// a lista ao lado; clicar numa entrega abre o pedido.
import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, Truck, ArrowDownLeft, ArrowUpRight, Factory, CalendarDays, AlertCircle } from "lucide-react"
import { GoogleAgendaPainel } from "./GoogleAgendaPainel"
import { Pagina, CabecalhoPagina, Cartao, Botao, Segmentado, COR } from "./ds"
import { eventosDoSistema, semanasDoMes, diasDaSemana, porDia, ROTULO_TIPO, type EventoCalendario, type TipoEvento } from "../lib/calendario"
import type { KanbanCard, LancamentoFinanceiro } from "../types"
import type { Configuracoes } from "../config"

const COR_TIPO: Record<TipoEvento, string> = { entrega: COR.acento, receber: COR.sucesso, pagar: COR.alerta, fornecedor: COR.info, google: COR.neutro }
const ICONE: Record<TipoEvento, React.ReactNode> = {
  entrega: <Truck className="w-3.5 h-3.5" />, receber: <ArrowDownLeft className="w-3.5 h-3.5" />, pagar: <ArrowUpRight className="w-3.5 h-3.5" />,
  fornecedor: <Factory className="w-3.5 h-3.5" />, google: <CalendarDays className="w-3.5 h-3.5" />,
}
const TIPOS: TipoEvento[] = ["entrega", "receber", "pagar", "fornecedor"]
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
const dia = (iso: string) => Number(iso.slice(8, 10))
const dataLonga = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })

export function CalendarioView({ kanban, lancamentos, config, onAbrirCard, google = true }: {
  kanban: KanbanCard[]; lancamentos: LancamentoFinanceiro[]; config: Configuracoes
  onAbrirCard: (card: KanbanCard) => void
  google?: boolean                 // busca os compromissos do Google Agenda (desligado no simulador de telas)
}) {
  const hoje = hojeSP()
  // Compromissos do Google Agenda do Felipe (se ligado)
  const [extras, setExtras] = useState<EventoCalendario[]>([])
  const [erroGoogle, setErroGoogle] = useState<string | null>(null)
  const [verGoogle, setVerGoogle] = useState(false)
  const carregarGoogle = useCallback(() => {
    if (!google) return
    fetch("/api/calendario/google").then(r => r.ok ? r.json() : null).then((d: { eventos?: EventoCalendario[]; erro?: string } | null) => {
      setExtras(d?.eventos ?? []); setErroGoogle(d?.erro ?? null)
    }).catch(() => {})
  }, [google])
  useEffect(() => { carregarGoogle() }, [carregarGoogle])
  const [modo, setModo] = useState<"mes" | "semana">("mes")
  const [ref, setRef] = useState(hoje)           // dia de referência do mês/semana na tela
  const [sel, setSel] = useState(hoje)           // dia aberto na lista
  const [ocultos, setOcultos] = useState<Set<TipoEvento>>(new Set())

  const todos = useMemo(() => [...eventosDoSistema({
    kanban, lancamentos, movimentos: config.producao?.movimentos, fornecedores: config.producao?.fornecedores, hoje,
  }), ...extras].sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? "").localeCompare(b.hora ?? "")), [kanban, lancamentos, config.producao, extras, hoje])
  const visiveis = useMemo(() => todos.filter(e => !ocultos.has(e.tipo)), [todos, ocultos])
  const mapa = useMemo(() => porDia(visiveis), [visiveis])
  const tiposComEvento = [...TIPOS, ...(extras.length ? ["google" as const] : [])]

  const ano = Number(ref.slice(0, 4)), mes = Number(ref.slice(5, 7)) - 1
  const semanas = modo === "mes" ? semanasDoMes(ano, mes) : [diasDaSemana(ref)]
  const andar = (n: number) => {
    const d = new Date(`${ref}T12:00:00`)
    if (modo === "mes") { d.setDate(1); d.setMonth(d.getMonth() + n) } else d.setDate(d.getDate() + 7 * n)
    setRef(d.toLocaleDateString("sv-SE"))
  }
  const titulo = modo === "mes" ? `${MESES[mes]} de ${ano}` : (() => { const s = semanas[0], m0 = Number(s[0].slice(5, 7)) - 1, m6 = Number(s[6].slice(5, 7)) - 1
    return m0 === m6 ? `${dia(s[0])} a ${dia(s[6])} de ${MESES[m6]}` : `${dia(s[0])} de ${MESES[m0]} a ${dia(s[6])} de ${MESES[m6]}` })()
  const atrasados = visiveis.filter(e => e.atrasado && e.tipo !== "google")
  const doDia = mapa.get(sel) ?? []
  const abrir = (e: EventoCalendario) => { const c = e.cardId ? kanban.find(k => k.id === e.cardId) : null; if (c) onAbrirCard(c) }
  const limite = modo === "mes" ? 3 : 12

  return (
    <Pagina>
      <CabecalhoPagina titulo="Calendário" sub="Entregas, contas e fornecedores num lugar só"
        acoes={<>
          <Segmentado valor={modo} onChange={setModo} opcoes={[{ v: "mes", nome: "Mês" }, { v: "semana", nome: "Semana" }]} />
          <Botao variante="fantasma" onClick={() => setVerGoogle(v => !v)} icone={<CalendarDays className="w-4 h-4" />}>Google Agenda</Botao>
          <Botao onClick={() => { setRef(hoje); setSel(hoje) }}>Hoje</Botao>
          <Botao variante="fantasma" onClick={() => andar(-1)} icone={<ChevronLeft className="w-4 h-4" />} title="Anterior" />
          <Botao variante="fantasma" onClick={() => andar(1)} icone={<ChevronRight className="w-4 h-4" />} title="Próximo" />
        </>} />

      {verGoogle && <GoogleAgendaPainel onFechar={() => setVerGoogle(false)} onGoogleMudou={carregarGoogle} />}
      {erroGoogle && <p className="text-[12px]" style={{ color: COR.alerta }}>Google Agenda: {erroGoogle}</p>}

      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-[17px] font-semibold text-[#191625] mr-2">{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</p>
        {tiposComEvento.map(t => {
          const on = !ocultos.has(t)
          return (
            <button key={t} type="button" onClick={() => setOcultos(o => { const n = new Set(o); if (on) n.add(t); else n.delete(t); return n })}
              className="ds-toque h-7 px-2.5 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors"
              style={{ color: on ? COR_TIPO[t] : "#9b9aa3", background: on ? `${COR_TIPO[t]}14` : "rgba(116,116,128,0.06)" }}>
              <span className="w-2 h-2 rounded-full" style={{ background: on ? COR_TIPO[t] : "#c7c7cc" }} />{ROTULO_TIPO[t]}
            </button>
          )
        })}
        {atrasados.length > 0 && (
          <span className="ml-auto text-[12px] font-medium inline-flex items-center gap-1.5" style={{ color: COR.perigo }}>
            <AlertCircle className="w-4 h-4" />{atrasados.length} atrasado{atrasados.length > 1 ? "s" : ""}
          </span>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px] items-start">
        <Cartao padding={false} className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-[rgba(60,60,67,0.08)]">
            {SEMANA.map(s => <p key={s} className="py-2 text-center text-[10.5px] font-semibold uppercase tracking-wide text-[#8E8E93]">{s}</p>)}
          </div>
          {semanas.map(s => (
            <div key={s[0]} className="grid grid-cols-7 border-b last:border-b-0 border-[rgba(60,60,67,0.06)]">
              {s.map(d => {
                const lista = mapa.get(d) ?? []
                const foraDoMes = modo === "mes" && Number(d.slice(5, 7)) - 1 !== mes
                const ehHoje = d === hoje, ehSel = d === sel
                return (
                  <button key={d} type="button" onClick={() => setSel(d)}
                    className={`flex flex-col items-stretch justify-start text-left p-1.5 border-r last:border-r-0 border-[rgba(60,60,67,0.06)] transition-colors ${modo === "mes" ? "min-h-[104px]" : "min-h-[420px]"} ${ehSel ? "bg-[#8456e8]/[0.05]" : "hover:bg-[rgba(116,116,128,0.04)]"} ${foraDoMes ? "opacity-45" : ""}`}>
                    <span className={`self-start inline-flex items-center justify-center w-6 h-6 rounded-full text-[12px] font-semibold ds-num ${ehHoje ? "bg-[#8456e8] text-white" : "text-[#191625]"}`}>{dia(d)}</span>
                    <div className="mt-1 space-y-0.5">
                      {lista.slice(0, limite).map(e => (
                        <p key={e.id} title={e.titulo} className="text-[10.5px] leading-tight truncate rounded px-1 py-0.5 font-medium"
                          style={{ color: e.atrasado ? COR.perigo : COR_TIPO[e.tipo], background: `${e.atrasado ? COR.perigo : COR_TIPO[e.tipo]}12` }}>
                          {e.hora ? `${e.hora} ` : ""}{e.titulo.replace(/^(Entrega|Receber|Pagar|Volta do fornecedor) · /, "")}
                        </p>
                      ))}
                      {lista.length > limite && <p className="text-[10.5px] text-[#8E8E93] px-1">+{lista.length - limite} mais</p>}
                    </div>
                  </button>
                )
              })}
            </div>
          ))}
        </Cartao>

        <Cartao className="lg:sticky lg:top-4">
          <p className="text-[13.5px] font-semibold text-[#191625]">{dataLonga(sel).charAt(0).toUpperCase() + dataLonga(sel).slice(1)}</p>
          <p className="text-[11.5px] text-[#898892] mt-0.5">{doDia.length ? `${doDia.length} ${doDia.length === 1 ? "item" : "itens"}` : "Nada marcado"}</p>
          <div className="mt-3 space-y-2">
            {doDia.map(e => {
              const cor = e.atrasado ? COR.perigo : COR_TIPO[e.tipo]
              const clicavel = !!e.cardId
              return (
                <div key={e.id} onClick={clicavel ? () => abrir(e) : undefined}
                  className={`flex gap-2.5 rounded-xl px-3 py-2.5 ${clicavel ? "cursor-pointer hover:bg-[rgba(116,116,128,0.06)]" : ""}`}
                  style={{ background: `${cor}0d` }}>
                  <span className="mt-0.5 shrink-0" style={{ color: cor }}>{ICONE[e.tipo]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-[#191625] leading-snug">{e.hora ? `${e.hora} · ` : ""}{e.titulo}</p>
                    {e.detalhe && <p className="text-[11.5px] text-[#5e5c68] mt-0.5 leading-snug">{e.detalhe}</p>}
                    {e.atrasado && <p className="text-[11px] font-semibold mt-0.5" style={{ color: COR.perigo }}>Atrasado</p>}
                  </div>
                  {e.valor != null && <p className="text-[12px] font-semibold ds-num shrink-0" style={{ color: e.tipo === "pagar" ? COR.alerta : "#191625" }}>{brl(e.valor)}</p>}
                </div>
              )
            })}
          </div>
        </Cartao>
      </div>
    </Pagina>
  )
}
