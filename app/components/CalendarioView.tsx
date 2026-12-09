"use client"
// Calendário: entregas, a receber, a pagar, volta de fornecedores e Google Agenda num lugar só.
// Agenda (padrão): o que vem pela frente, dia a dia, com os atrasados no topo. Semana e Mês: a grade.
// Cada item tem a ação certa ali mesmo: dar baixa (Recebido/Pago), remarcar a data ou abrir o pedido.
import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, ChevronDown, Truck, ArrowDownLeft, ArrowUpRight, Factory, CalendarDays, AlertCircle, Check, CalendarClock, ExternalLink, X } from "lucide-react"
import { GoogleAgendaPainel } from "./GoogleAgendaPainel"
import { Pagina, CabecalhoPagina, Cartao, Botao, Segmentado, COR } from "./ds"
import {
  eventosDoSistema, semanasDoMes, diasDaSemana, porDia, ROTULO_TIPO, resumoAgenda, diasDaAgenda, totaisDoDia, valorCurto, somarDiasIso,
  type EventoCalendario, type TipoEvento,
} from "../lib/calendario"
import type { KanbanCard, LancamentoFinanceiro } from "../types"
import type { Configuracoes } from "../config"

const COR_TIPO: Record<TipoEvento, string> = { entrega: COR.acento, receber: COR.sucesso, pagar: COR.alerta, fornecedor: COR.info, google: COR.neutro }
const ICONE: Record<TipoEvento, (c: string) => React.ReactNode> = {
  entrega: c => <Truck className={c} />, receber: c => <ArrowDownLeft className={c} />, pagar: c => <ArrowUpRight className={c} />,
  fornecedor: c => <Factory className={c} />, google: c => <CalendarDays className={c} />,
}
const TIPOS: TipoEvento[] = ["entrega", "receber", "pagar", "fornecedor"]
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
const dia = (iso: string) => Number(iso.slice(8, 10))
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const dataLonga = (iso: string) => maiuscula(new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }))
const nomeCurto = (e: EventoCalendario) => e.titulo.replace(/^(Entrega|Receber|Pagar|Volta do fornecedor) · /, "")
type Visao = "agenda" | "semana" | "mes"
const CHAVE_VISAO = "calendario:visao"

function rotuloDia(d: string, hoje: string) {
  if (d === hoje) return "Hoje"
  if (d === somarDiasIso(hoje, 1)) return "Amanhã"
  return maiuscula(new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long" }))
}
function diasAtras(d: string, hoje: string) {
  const n = Math.round((new Date(`${hoje}T12:00:00`).getTime() - new Date(`${d}T12:00:00`).getTime()) / 86_400_000)
  return n === 1 ? "ontem" : `há ${n} dias`
}

export function CalendarioView({ kanban, lancamentos, config, onAbrirCard, onAtualizarLancamento, google = true }: {
  kanban: KanbanCard[]; lancamentos: LancamentoFinanceiro[]; config: Configuracoes
  onAbrirCard: (card: KanbanCard) => void
  onAtualizarLancamento?: (id: string, mudancas: Partial<LancamentoFinanceiro>) => void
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

  const [visao, setVisaoBruta] = useState<Visao>(() => {
    try { const v = localStorage.getItem(CHAVE_VISAO); if (v === "agenda" || v === "semana" || v === "mes") return v } catch { /* sem armazenamento */ }
    return "agenda"
  })
  const setVisao = useCallback((v: Visao) => { setVisaoBruta(v); try { localStorage.setItem(CHAVE_VISAO, v) } catch { /* sem armazenamento */ } }, [])
  const [ref, setRef] = useState(hoje)            // dia de referência do mês/semana na tela
  const [sel, setSel] = useState(hoje)            // dia aberto no painel ao lado
  const [painel, setPainel] = useState<"dia" | "atrasados">("dia")
  const [verAtrasados, setVerAtrasados] = useState(false)
  const [diasAgenda, setDiasAgenda] = useState(14)
  const [ocultos, setOcultos] = useState<Set<TipoEvento>>(new Set())
  const [feitos, setFeitos] = useState<Set<string>>(new Set())   // baixas dadas agora (somem com animação)

  const todos = useMemo(() => [...eventosDoSistema({
    kanban, lancamentos, movimentos: config.producao?.movimentos, fornecedores: config.producao?.fornecedores, hoje,
  }), ...extras].sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? "").localeCompare(b.hora ?? "")), [kanban, lancamentos, config.producao, extras, hoje])
  const visiveis = useMemo(() => todos.filter(e => !ocultos.has(e.tipo)), [todos, ocultos])
  const mapa = useMemo(() => porDia(visiveis), [visiveis])
  const resumo = useMemo(() => resumoAgenda(visiveis, hoje), [visiveis, hoje])
  const atrasados = useMemo(() => visiveis.filter(e => e.atrasado && e.tipo !== "google"), [visiveis])
  const agenda = useMemo(() => diasDaAgenda(visiveis, hoje, diasAgenda), [visiveis, hoje, diasAgenda])
  const tiposComEvento = [...TIPOS, ...(extras.length ? ["google" as const] : [])]

  const ano = Number(ref.slice(0, 4)), mes = Number(ref.slice(5, 7)) - 1
  const semanas = visao === "mes" ? semanasDoMes(ano, mes) : [diasDaSemana(ref)]
  const andar = useCallback((n: number) => {
    setRef(r => {
      const d = new Date(`${r}T12:00:00`)
      if (visao === "mes") { d.setDate(1); d.setMonth(d.getMonth() + n) } else d.setDate(d.getDate() + 7 * n)
      return d.toLocaleDateString("sv-SE")
    })
  }, [visao])
  const irHoje = useCallback(() => { setRef(hoje); setSel(hoje); setPainel("dia") }, [hoje])

  // Atalhos: ← → andam, T volta para hoje, A/S/M trocam a visão (fora de campos de texto)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || alvo?.closest("input, textarea, select, [contenteditable=true]")) return
      const k = e.key.toLowerCase()
      if (k === "arrowleft" && visao !== "agenda") andar(-1)
      else if (k === "arrowright" && visao !== "agenda") andar(1)
      else if (k === "t") irHoje()
      else if (k === "a") setVisao("agenda")
      else if (k === "s") setVisao("semana")
      else if (k === "m") setVisao("mes")
      else return
      e.preventDefault()
    }
    window.addEventListener("keydown", tecla)
    return () => window.removeEventListener("keydown", tecla)
  }, [andar, irHoje, setVisao, visao])

  const titulo = visao === "mes" ? `${MESES[mes]} de ${ano}` : (() => { const s = semanas[0], m0 = Number(s[0].slice(5, 7)) - 1, m6 = Number(s[6].slice(5, 7)) - 1
    return m0 === m6 ? `${dia(s[0])} a ${dia(s[6])} de ${MESES[m6]}` : `${dia(s[0])} de ${MESES[m0]} a ${dia(s[6])} de ${MESES[m6]}` })()

  const abrirCard = (e: EventoCalendario) => { const c = e.cardId ? kanban.find(k => k.id === e.cardId) : null; if (c) onAbrirCard(c) }
  const darBaixa = (e: EventoCalendario) => {
    if (!e.lancamentoId || !onAtualizarLancamento) return
    setFeitos(f => new Set(f).add(e.id))
    setTimeout(() => onAtualizarLancamento(e.lancamentoId!, { status: "pago", dataPagamento: hoje }), 350)
  }
  const remarcar = (e: EventoCalendario, data: string) => { if (e.lancamentoId && onAtualizarLancamento && data) onAtualizarLancamento(e.lancamentoId, { dataVencimento: data }) }
  const acoes = { abrirCard, darBaixa: onAtualizarLancamento ? darBaixa : undefined, remarcar: onAtualizarLancamento ? remarcar : undefined, feitos, hoje }

  const abrirAtrasados = () => { if (visao === "agenda") setVerAtrasados(true); else setPainel("atrasados") }
  const kpis: { rotulo: string; valor: string; sub: string; cor: string; destaque?: boolean; onClick: () => void }[] = [
    { rotulo: "Hoje", valor: String(resumo.hoje), sub: resumo.hoje === 1 ? "compromisso" : "compromissos", cor: COR.acento, destaque: true, onClick: () => { irHoje(); if (visao !== "agenda") setPainel("dia") } },
    { rotulo: "Entregas em 7 dias", valor: String(resumo.entregasSemana), sub: resumo.entregasSemana === 1 ? "pedido" : "pedidos", cor: COR_TIPO.entrega, onClick: () => setVisao("agenda") },
    { rotulo: "A receber em 7 dias", valor: valorCurto(resumo.receberSemana.total), sub: `${resumo.receberSemana.n} ${resumo.receberSemana.n === 1 ? "lançamento" : "lançamentos"}`, cor: COR_TIPO.receber, onClick: () => setVisao("agenda") },
    { rotulo: "A pagar em 7 dias", valor: valorCurto(resumo.pagarSemana.total), sub: `${resumo.pagarSemana.n} ${resumo.pagarSemana.n === 1 ? "conta" : "contas"}`, cor: COR_TIPO.pagar, onClick: () => setVisao("agenda") },
    { rotulo: "Atrasados", valor: String(resumo.atrasados.n), destaque: true,
      sub: resumo.atrasados.n ? [resumo.atrasados.receber ? `${valorCurto(resumo.atrasados.receber)} a receber` : "", resumo.atrasados.pagar ? `${valorCurto(resumo.atrasados.pagar)} a pagar` : ""].filter(Boolean).join(" · ") || "itens" : "tudo em dia",
      cor: resumo.atrasados.n ? COR.perigo : COR.sucesso, onClick: abrirAtrasados },
  ]

  return (
    <Pagina>
      <CabecalhoPagina titulo="Calendário" sub="Entregas, contas, fornecedores e Google Agenda num lugar só"
        acoes={<>
          <Segmentado valor={visao} onChange={setVisao} opcoes={[{ v: "agenda", nome: "Agenda" }, { v: "semana", nome: "Semana" }, { v: "mes", nome: "Mês" }]} />
          <Botao variante="fantasma" onClick={() => setVerGoogle(v => !v)} icone={<CalendarDays className="w-4 h-4" />}>Google Agenda</Botao>
          <Botao onClick={irHoje} title="Hoje (T)">Hoje</Botao>
          {visao !== "agenda" && <>
            <Botao variante="fantasma" onClick={() => andar(-1)} icone={<ChevronLeft className="w-4 h-4" />} title="Anterior (←)" />
            <Botao variante="fantasma" onClick={() => andar(1)} icone={<ChevronRight className="w-4 h-4" />} title="Próximo (→)" />
          </>}
        </>} />

      {verGoogle && <GoogleAgendaPainel onFechar={() => setVerGoogle(false)} onGoogleMudou={carregarGoogle} />}
      {erroGoogle && <p className="text-[12px]" style={{ color: COR.alerta }}>Google Agenda: {erroGoogle}</p>}

      {/* Resumo de bater o olho */}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
        {kpis.map(k => (
          <button key={k.rotulo} type="button" onClick={k.onClick}
            className={`ds-toque text-left rounded-2xl bg-white ds-borda px-4 py-3 hover:shadow-md hover:-translate-y-px transition-all ${k.rotulo === "Atrasados" ? "col-span-2 md:col-span-1" : ""}`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8E8E93]">{k.rotulo}</p>
            <p className="text-[22px] font-semibold ds-num leading-tight mt-1" style={{ color: k.destaque ? k.cor : "#191625" }}>{k.valor}</p>
            <p className="text-[11.5px] mt-0.5 truncate" style={{ color: k.rotulo === "Atrasados" && resumo.atrasados.n ? COR.perigo : "#898892" }}>{k.sub}</p>
            <span className="block h-[3px] w-8 rounded-full mt-2" style={{ background: k.cor }} />
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {visao !== "agenda" && <p className="text-[17px] font-semibold text-[#191625] mr-2">{maiuscula(titulo)}</p>}
        {tiposComEvento.map(t => {
          const on = !ocultos.has(t)
          return (
            <button key={t} type="button" onClick={() => setOcultos(o => { const n = new Set(o); if (on) n.add(t); else n.delete(t); return n })}
              className="ds-toque h-7 px-2.5 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors"
              style={{ color: on ? COR_TIPO[t] : "#9b9aa3", background: on ? `${COR_TIPO[t]}14` : "rgba(116,116,128,0.06)" }}>
              {ICONE[t]("w-3 h-3")}{ROTULO_TIPO[t]}
            </button>
          )
        })}
        <span className="ml-auto text-[11px] text-[#aeaeb2] hidden md:inline">Atalhos: A agenda · S semana · M mês · T hoje{visao !== "agenda" ? " · ← →" : ""}</span>
      </div>

      {visao === "agenda" ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_300px] items-start">
        <div className="space-y-4 min-w-0">
          {atrasados.length > 0 && (
            <Cartao padding={false} className="overflow-hidden">
              <button type="button" onClick={() => setVerAtrasados(v => !v)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[rgba(116,116,128,0.04)]">
                <AlertCircle className="w-[18px] h-[18px] shrink-0" style={{ color: COR.perigo }} />
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] font-semibold" style={{ color: COR.perigo }}>{atrasados.length} atrasado{atrasados.length > 1 ? "s" : ""}</p>
                  <p className="text-[11.5px] text-[#898892] truncate">{resumoAtrasados(atrasados)}</p>
                </div>
                <span className="text-[11.5px] text-[#898892]">{verAtrasados ? "Esconder" : "Ver"}</span>
                <ChevronDown className={`w-4 h-4 text-[#898892] transition-transform ${verAtrasados ? "rotate-180" : ""}`} />
              </button>
              {verAtrasados && (
                <div className="p-1.5 border-t border-[rgba(60,60,67,0.06)] max-h-[420px] overflow-y-auto">
                  {[...atrasados].sort((a, b) => b.data.localeCompare(a.data)).map(e => <LinhaEvento key={e.id} e={e} quando={diasAtras(e.data, hoje)} {...acoes} />)}
                </div>
              )}
            </Cartao>
          )}

          {agenda.map(({ data, eventos }) => {
            const t = totaisDoDia(eventos)
            return (
              <div key={data}>
                <div className="flex items-baseline gap-2 px-1 mb-1.5">
                  <p className="text-[14px] font-semibold" style={{ color: data === hoje ? COR.acento : "#191625" }}>{rotuloDia(data, hoje)}</p>
                  <p className="text-[12px] text-[#898892]">{new Date(`${data}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}</p>
                  <span className="ml-auto flex gap-3 text-[11.5px] font-semibold ds-num">
                    {t.entra > 0 && <span style={{ color: COR.sucesso }}>+{brl(t.entra)}</span>}
                    {t.sai > 0 && <span style={{ color: COR.alerta }}>−{brl(t.sai)}</span>}
                  </span>
                </div>
                <Cartao padding={false} className="overflow-hidden">
                  {eventos.length === 0
                    ? <p className="px-4 py-3.5 text-[12.5px] text-[#898892]">Nada marcado para hoje.</p>
                    : <div className="p-1.5">{eventos.map(e => <LinhaEvento key={e.id} e={e} {...acoes} />)}</div>}
                </Cartao>
              </div>
            )
          })}
          <div className="flex justify-center pt-1">
            <Botao variante="secundario" onClick={() => setDiasAgenda(d => d + 14)}>Ver mais 14 dias</Botao>
          </div>
        </div>
        <MiniMes mapa={mapa} hoje={hoje} onDia={d => { setRef(d); setSel(d); setPainel("dia"); setVisao("semana") }} />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px] items-start">
          <Cartao padding={false} className="overflow-hidden">
            <div className="grid grid-cols-7 border-b border-[rgba(60,60,67,0.08)]">
              {SEMANA.map(s => <p key={s} className="py-2 text-center text-[10.5px] font-semibold uppercase tracking-wide text-[#8E8E93]">{s}</p>)}
            </div>
            {semanas.map(s => (
              <div key={s[0]} className="grid grid-cols-7 border-b last:border-b-0 border-[rgba(60,60,67,0.06)]">
                {s.map(d => {
                  const lista = mapa.get(d) ?? []
                  const foraDoMes = visao === "mes" && Number(d.slice(5, 7)) - 1 !== mes
                  const ehHoje = d === hoje, ehSel = d === sel && painel === "dia"
                  const limite = visao === "mes" ? 3 : 14
                  const t = totaisDoDia(lista)
                  return (
                    <button key={d} type="button" onClick={() => { setSel(d); setPainel("dia") }}
                      className={`group flex flex-col items-stretch justify-start text-left p-1.5 border-r last:border-r-0 border-[rgba(60,60,67,0.06)] transition-colors ${visao === "mes" ? "min-h-[118px]" : "min-h-[460px]"} ${ehSel ? "bg-[#8456e8]/[0.06] ring-1 ring-inset ring-[#8456e8]/25" : ehHoje ? "bg-[#8456e8]/[0.03]" : d < hoje ? "bg-[rgba(116,116,128,0.025)] hover:bg-[rgba(116,116,128,0.05)]" : "hover:bg-[rgba(116,116,128,0.04)]"} ${foraDoMes ? "opacity-40" : ""}`}>
                      <span className="flex items-center gap-1">
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[12px] font-semibold ds-num ${ehHoje ? "bg-[#8456e8] text-white" : d < hoje ? "text-[#aeaeb2]" : "text-[#191625]"}`}>{dia(d)}</span>
                        {visao === "semana" && ehHoje && <span className="text-[10.5px] font-semibold" style={{ color: COR.acento }}>Hoje</span>}
                      </span>
                      <div className="mt-1 space-y-0.5">
                        {lista.slice(0, limite).map(e => <Chip key={e.id} e={e} grande={visao === "semana"} />)}
                        {lista.length > limite && <p className="text-[10.5px] font-medium text-[#8456e8] px-1 group-hover:underline">+{lista.length - limite} mais</p>}
                      </div>
                      {(t.entra > 0 || t.sai > 0) && (
                        <div className="mt-auto pt-1 flex flex-wrap gap-x-2 text-[10px] font-semibold ds-num">
                          {t.entra > 0 && <span style={{ color: COR.sucesso }}>+{valorCurto(t.entra)}</span>}
                          {t.sai > 0 && <span style={{ color: COR.alerta }}>−{valorCurto(t.sai)}</span>}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </Cartao>

          <Cartao className="lg:sticky lg:top-4" padding={false}>
            {painel === "atrasados" ? (<>
              <div className="flex items-start gap-2 px-4 pt-4">
                <div className="flex-1">
                  <p className="text-[13.5px] font-semibold" style={{ color: COR.perigo }}>{atrasados.length} atrasado{atrasados.length === 1 ? "" : "s"}</p>
                  <p className="text-[11.5px] text-[#898892] mt-0.5">{resumoAtrasados(atrasados)}</p>
                </div>
                <button type="button" onClick={() => setPainel("dia")} aria-label="Fechar" className="p-1 rounded-lg text-[#898892] hover:bg-[rgba(116,116,128,0.08)]"><X className="w-4 h-4" /></button>
              </div>
              <div className="p-1.5 mt-1 max-h-[calc(100vh-220px)] overflow-y-auto">
                {[...atrasados].sort((a, b) => b.data.localeCompare(a.data)).map(e => <LinhaEvento key={e.id} e={e} quando={diasAtras(e.data, hoje)} compacto {...acoes} />)}
              </div>
            </>) : (() => {
              const doDia = mapa.get(sel) ?? [], t = totaisDoDia(doDia)
              return (<>
                <div className="px-4 pt-4">
                  <p className="text-[13.5px] font-semibold text-[#191625]">{sel === hoje ? "Hoje · " : ""}{dataLonga(sel)}</p>
                  <p className="text-[11.5px] text-[#898892] mt-0.5">
                    {doDia.length ? `${doDia.length} ${doDia.length === 1 ? "item" : "itens"}` : "Nada marcado"}
                    {t.entra > 0 && <span className="font-semibold" style={{ color: COR.sucesso }}> · +{brl(t.entra)}</span>}
                    {t.sai > 0 && <span className="font-semibold" style={{ color: COR.alerta }}> · −{brl(t.sai)}</span>}
                  </p>
                </div>
                <div className="p-1.5 mt-1 max-h-[calc(100vh-220px)] overflow-y-auto">
                  {doDia.map(e => <LinhaEvento key={e.id} e={e} compacto {...acoes} />)}
                  {!doDia.length && <p className="px-2.5 pb-3 text-[12px] text-[#aeaeb2]">Clique em outro dia para ver o que tem nele.</p>}
                </div>
              </>)
            })()}
          </Cartao>
        </div>
      )}
    </Pagina>
  )
}

function resumoAtrasados(l: EventoCalendario[]) {
  const n = (t: TipoEvento) => l.filter(e => e.tipo === t).length
  return [
    n("receber") && `${n("receber")} a receber`, n("pagar") && `${n("pagar")} a pagar`,
    n("entrega") && `${n("entrega")} ${n("entrega") === 1 ? "entrega" : "entregas"}`, n("fornecedor") && `${n("fornecedor")} de fornecedor`,
  ].filter(Boolean).join(" · ")
}

/** Item na grade do mês/semana: ícone, nome e valor curto; atrasado ganha a borda vermelha. */
function Chip({ e, grande }: { e: EventoCalendario; grande?: boolean }) {
  const cor = COR_TIPO[e.tipo]
  return (
    <p title={`${e.titulo}${e.valor != null ? ` · ${brl(e.valor)}` : ""}${e.detalhe ? `\n${e.detalhe}` : ""}${e.atrasado ? "\nAtrasado" : ""}`}
      className={`flex items-center gap-1 leading-tight rounded px-1 py-[3px] font-medium ${grande ? "text-[11.5px]" : "text-[10.5px]"}`}
      style={{ color: cor, background: `${cor}12`, boxShadow: e.atrasado ? `inset 2px 0 0 ${COR.perigo}` : undefined }}>
      <span className="shrink-0 opacity-80">{ICONE[e.tipo]("w-3 h-3")}</span>
      <span className="truncate flex-1 min-w-0">{e.hora ? `${e.hora} ` : ""}{nomeCurto(e)}</span>
      {e.valor != null && <span className="shrink-0 opacity-75 ds-num">{valorCurto(e.valor).replace("R$ ", "")}</span>}
    </p>
  )
}

/** Linha da agenda e do painel: o que é, de quem, quanto, e a ação certa. */
function LinhaEvento({ e, quando, compacto, abrirCard, darBaixa, remarcar, feitos, hoje }: {
  e: EventoCalendario; quando?: string; compacto?: boolean; hoje: string; feitos: Set<string>
  abrirCard: (e: EventoCalendario) => void
  darBaixa?: (e: EventoCalendario) => void
  remarcar?: (e: EventoCalendario, data: string) => void
}) {
  const [remarcando, setRemarcando] = useState(false)
  const cor = COR_TIPO[e.tipo]
  const feito = feitos.has(e.id)
  const lanc = !!e.lancamentoId
  const temAcao = (lanc && (!!darBaixa || !!remarcar)) || !!e.cardId
  const partes = [quando ? maiuscula(quando) : null, e.detalhe ?? null, !quando && e.atrasado ? "Atrasado" : null].filter((x): x is string => !!x)
  const botoes = temAcao ? (
    <div className={`flex flex-wrap items-center gap-1.5 ${compacto ? "mt-1.5" : "md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity"}`}>
      {lanc && darBaixa && (
        <button type="button" onClick={() => darBaixa(e)} className="h-7 px-2.5 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1 text-white"
          style={{ background: e.tipo === "receber" ? COR.sucesso : COR.alerta }}>
          <Check className="w-3.5 h-3.5" />{e.tipo === "receber" ? "Recebido" : "Pago"} hoje
        </button>
      )}
      {lanc && remarcar && (remarcando ? (
        <input type="date" autoFocus defaultValue={e.data < hoje ? hoje : e.data}
          onChange={ev => { if (/^20\d\d-\d\d-\d\d$/.test(ev.target.value)) { remarcar(e, ev.target.value); setRemarcando(false) } }} onBlur={() => setRemarcando(false)}
          className="h-7 px-2 rounded-lg text-[11.5px] bg-white ds-borda text-[#191625]" />
      ) : (
        <button type="button" onClick={() => setRemarcando(true)} className="h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 text-[#5e5c68] bg-white ds-borda hover:text-[#191625]">
          <CalendarClock className="w-3.5 h-3.5" />Remarcar
        </button>
      ))}
      {e.cardId && (
        <button type="button" onClick={() => abrirCard(e)} className="h-7 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 text-[#5e5c68] bg-white ds-borda hover:text-[#191625]">
          <ExternalLink className="w-3.5 h-3.5" />Abrir pedido
        </button>
      )}
    </div>
  ) : null
  return (
    <div className={`group rounded-xl px-2.5 py-2 transition-all duration-300 hover:bg-[rgba(116,116,128,0.05)] ${feito ? "opacity-0 -translate-x-2 max-h-0 !py-0 overflow-hidden" : "max-h-[240px]"}`}>
      <div className="flex items-center gap-2.5">
        <span className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center self-start" style={{ color: cor, background: `${cor}14` }}>{ICONE[e.tipo]("w-4 h-4")}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[#191625] leading-snug">
            {e.hora && <span className="ds-num mr-1" style={{ color: cor }}>{e.hora}</span>}{e.titulo}
          </p>
          {partes.length > 0 && (
            <p className="text-[11.5px] text-[#5e5c68] mt-0.5 leading-snug">
              {partes.map((x, i) => {
                const vermelho = x === "Atrasado" || (!!quando && i === 0)
                return <span key={i} className={vermelho ? "font-semibold" : ""} style={vermelho ? { color: COR.perigo } : undefined}>{i > 0 && " · "}{x}</span>
              })}
            </p>
          )}
          {compacto && botoes}
        </div>
        {!compacto && <div className="hidden md:block shrink-0">{botoes}</div>}
        {e.valor != null && <p className="text-[13px] font-semibold ds-num shrink-0 self-start mt-1.5" style={{ color: e.tipo === "pagar" ? COR.alerta : e.tipo === "receber" ? COR.sucesso : "#191625" }}>{brl(e.valor)}</p>}
      </div>
      {!compacto && botoes && <div className="md:hidden mt-1.5 pl-[42px]">{botoes}</div>}
    </div>
  )
}

/** Mês pequeno ao lado da agenda: pontinhos coloridos mostram onde há o quê; clicar abre a semana daquele dia. */
function MiniMes({ mapa, hoje, onDia }: { mapa: Map<string, EventoCalendario[]>; hoje: string; onDia: (d: string) => void }) {
  const [ref, setRef] = useState(hoje)
  const ano = Number(ref.slice(0, 4)), mes = Number(ref.slice(5, 7)) - 1
  const andar = (n: number) => { const d = new Date(ano, mes + n, 1, 12); setRef(d.toLocaleDateString("sv-SE")) }
  return (
    <Cartao className="lg:sticky lg:top-4">
      <div className="flex items-center gap-1">
        <p className="flex-1 text-[13.5px] font-semibold text-[#191625]">{maiuscula(MESES[mes])} {ano}</p>
        <button type="button" onClick={() => andar(-1)} aria-label="Mês anterior" className="p-1 rounded-lg text-[#898892] hover:bg-[rgba(116,116,128,0.08)]"><ChevronLeft className="w-4 h-4" /></button>
        <button type="button" onClick={() => andar(1)} aria-label="Próximo mês" className="p-1 rounded-lg text-[#898892] hover:bg-[rgba(116,116,128,0.08)]"><ChevronRight className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-7 mt-2">
        {SEMANA.map(s => <p key={s} className="text-center text-[10px] font-semibold text-[#aeaeb2] pb-1">{s[0]}</p>)}
        {semanasDoMes(ano, mes).flat().map(d => {
          const lista = mapa.get(d) ?? []
          const tipos = [...new Set(lista.map(e => e.tipo))].slice(0, 3)
          const fora = Number(d.slice(5, 7)) - 1 !== mes, ehHoje = d === hoje
          return (
            <button key={d} type="button" onClick={() => onDia(d)} title={lista.length ? `${lista.length} ${lista.length === 1 ? "item" : "itens"}` : undefined}
              className={`h-9 rounded-lg flex flex-col items-center justify-center gap-[3px] hover:bg-[rgba(116,116,128,0.08)] ${fora ? "opacity-35" : ""}`}>
              <span className={`text-[11.5px] ds-num leading-none w-5 h-5 rounded-full inline-flex items-center justify-center ${ehHoje ? "bg-[#8456e8] text-white font-semibold" : d < hoje ? "text-[#aeaeb2]" : "text-[#191625]"}`}>{dia(d)}</span>
              <span className="flex gap-[2px] h-[4px]">
                {tipos.map(t => <span key={t} className="w-[4px] h-[4px] rounded-full" style={{ background: lista.some(e => e.tipo === t && e.atrasado) ? COR.perigo : COR_TIPO[t] }} />)}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-3 pt-3 border-t border-[rgba(60,60,67,0.06)] grid grid-cols-2 gap-y-1.5 gap-x-2">
        {(["entrega", "receber", "pagar", "fornecedor"] as TipoEvento[]).map(t => (
          <span key={t} className="flex items-center gap-1.5 text-[11px] text-[#5e5c68]"><span className="w-2 h-2 rounded-full" style={{ background: COR_TIPO[t] }} />{ROTULO_TIPO[t]}</span>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-[#aeaeb2]">Clique num dia para abrir a semana dele.</p>
    </Cartao>
  )
}
