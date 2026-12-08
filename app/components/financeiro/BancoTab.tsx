"use client"

// Aba Banco: o extrato que chega da Pluggy (Meu Pluggy), com a sugestão de cada transação.
// Já lançado à mão → vincula; pagamento da conta do fornecedor → abate a conta; o resto a IA sugere e você confere.
// Nada entra nos lançamentos sem o seu clique (enquanto o modo automático estiver desligado). Tudo dá para desfazer.

import { useCallback, useEffect, useRef, useState } from "react"
import { RefreshCw, Link2, Plus, EyeOff, Undo2, Settings2, Sparkles, Landmark, Check, X, Loader2, AlertCircle, ArrowDownLeft, ArrowUpRight, Layers, Keyboard, Zap, Wallet } from "lucide-react"
import type { KanbanCard, LancamentoFinanceiro } from "../../types"
import type { Configuracoes } from "../../config"
import { chaveContraparte, contaDoBanco, REGRA_CONFIAVEL, pagamentoDaConta, possiveisDuplicados, duplicadosNoLote, type TxBanco, type SugestaoBanco } from "../../lib/banco"
import { ModalLancamento } from "../FinanceiroView"
import { Botao, Selo, Segmentado, Vazio } from "../ds"

type Estado = "pendente" | "vinculada" | "criada" | "ignorada"
type RespostaSync = {
  ok?: boolean; novas?: number; sugeridas?: number; restantes?: number; erro?: string; aviso?: string
  porConta?: { conta: string; novas: number; ultimaTransacao: string | null; atualizadoEm?: string | null }[]
  pedidoResync?: { pedido: boolean; concluido: boolean; lastSyncedAt: string | null }
}
const quandoBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
// Mensagem da atualização: novas por conta, última transação de cada banco, quando o banco atualizou e o aviso do resync
function textoDaSincronizacao(r: RespostaSync): string {
  const partes: string[] = []
  const contas = r.porConta ?? []
  partes.push(`${r.novas ?? 0} linha(s) nova(s)${contas.length ? ": " + contas.map(c => `${c.conta} ${c.novas}`).join(", ") : ""}`)
  const ultimas = contas.filter(c => c.ultimaTransacao).map(c => `${c.conta}: ${c.ultimaTransacao!.length > 10 ? quandoBR(c.ultimaTransacao!) : c.ultimaTransacao!.split("-").reverse().join("/")}`)
  if (ultimas.length) partes.push(`última transação — ${ultimas.join("; ")}`)
  if (r.pedidoResync?.lastSyncedAt) partes.push(`banco atualizou em ${quandoBR(r.pedidoResync.lastSyncedAt)}`)
  if (r.sugeridas) partes.push(`${r.sugeridas} com sugestão${r.restantes ? ` · preparando as outras ${r.restantes}…` : ""}`)
  if (r.aviso) partes.push(r.aviso)
  if (r.erro) partes.push(r.erro)
  return partes.join(" · ")
}

type Resposta = { configurada: boolean; tabela: boolean; erro: string | null; status: { em: string; contas: { id: string; nome: string; saldo: number | null; historico?: boolean }[]; novas: number; erro?: string | null; bancos?: { banco: string; atualizadoEm: string | null; parado: boolean; motivo: string | null; historico?: boolean }[] } | null; pendentes: number; transacoes: TxBanco[] }

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const dataBR = (d: string) => d.split("-").reverse().slice(0, 2).join("/")
// Hora da transação no banco (horário de Brasília), quando o banco manda
const horaBR = (iso?: string | null) => iso && iso.includes("T") ? new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : null
// Quando o lançamento à mão foi digitado ("26/08/2026, 11:40:25" → "26/08 11:40")
const digitadoEm = (s?: string) => { const m = (s ?? "").match(/^(\d{2})\/(\d{2})\/\d{4},?\s*(\d{2}):(\d{2})/); return m ? `${m[1]}/${m[2]} ${m[3]}:${m[4]}` : null }
const campo = "h-8 rounded-lg px-2.5 text-[12px] text-[#191625] bg-white focus:outline-none focus:ring-2 focus:ring-[#8456e8]/20 focus:border-[#8456e8] ds-borda"

export function BancoTab({ config, lancamentos, kanban, onUpdateConfig, onAdd, onUpdate, onDelete }: {
  config: Configuracoes
  lancamentos: LancamentoFinanceiro[]
  kanban: KanbanCard[]
  onUpdateConfig: (c: Configuracoes) => void
  onAdd: (l: LancamentoFinanceiro) => void
  onUpdate: (id: string, campos: Partial<LancamentoFinanceiro>) => void
  onDelete: (id: string) => void
}) {
  const [estado, setEstado] = useState<Estado>("pendente")
  const [dados, setDados] = useState<Resposta | null>(null)
  const [sincronizando, setSincronizando] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [verConfig, setVerConfig] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [corrigindo, setCorrigindo] = useState<{ tx: TxBanco; inicial: Partial<LancamentoFinanceiro> } | null>(null)
  const salvos = useRef<LancamentoFinanceiro[]>([])
  // Sugestões em pedaços (cada chamada tem 1 minuto): enquanto houver transação sem sugestão, pede o próximo pedaço
  const [preparando, setPreparando] = useState<number | null>(null)
  const rodando = useRef(false)
  const [verAprendizado, setVerAprendizado] = useState(false)

  const carregar = useCallback(() => {
    fetch(`/api/banco/transacoes?estado=${estado}`).then(r => r.json()).then(setDados).catch(() => {})
  }, [estado])
  useEffect(() => { carregar() }, [carregar])

  const prepararTudo = useCallback(async () => {
    if (rodando.current) return
    rodando.current = true
    for (let i = 0; i < 40; i++) {
      const r = await fetch("/api/banco/sugerir", { method: "POST" }).then(x => x.json()).catch(() => null) as { feitas: number; restantes: number } | null
      if (!r) break
      setPreparando(r.restantes || null)
      carregar()
      if (!r.restantes || !r.feitas) break
    }
    setPreparando(null)
    rodando.current = false
  }, [carregar])
  const semSugestao = (dados?.transacoes ?? []).filter(t => !t.sugestao).length
  // Ao abrir: o servidor também refaz sugestões antigas que precisam (ex.: sem subcategoria); se não houver nada, volta na hora
  const abriu = useRef(false)
  useEffect(() => { if (estado === "pendente" && dados && !abriu.current) { abriu.current = true; void prepararTudo() } }, [estado, dados, prepararTudo])
  useEffect(() => {
    if (estado !== "pendente" || semSugestao === 0) return
    const t = setTimeout(prepararTudo, 0)
    return () => clearTimeout(t)
  }, [estado, semSugestao, prepararTudo])

  const pluggy = config.pluggy ?? {}
  const nomeCat = (id?: string) => [...(config.categoriasDespesa ?? []), ...(config.categoriasReceita ?? [])].find(c => c.id === id)?.nome ?? id
  const nomeForn = (id?: string) => (config.fornecedores ?? []).find(f => f.id === id)?.nome
  const lancPorId = (id: string) => lancamentos.find(l => l.id === id)

  async function sincronizar() {
    setSincronizando(true); setMsg(null)
    const r = await fetch("/api/banco/sincronizar", { method: "POST" }).then(x => x.json()).catch(() => null) as RespostaSync | null
    setSincronizando(false)
    setMsg(r ? textoDaSincronizacao(r) : "Sem conexão.")
    carregar()
    if (r?.restantes) prepararTudo()
  }

  // Envia a decisão e reflete na tela os lançamentos criados/atualizados/removidos pelo servidor
  async function decidir(tx: TxBanco, decisao: Record<string, unknown>) {
    setOcupado(tx.id)
    const r = await fetch("/api/banco/aplicar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: tx.id, decisao }) }).then(x => x.json()).catch(() => null)
    setOcupado(null)
    if (!r?.ok) { alert(r?.erro ?? "Não aplicou."); return }
    for (const l of r.criados ?? []) onAdd(l)
    for (const u of r.atualizados ?? []) onUpdate(u.id, u.campos)
    for (const id of r.removidos ?? []) onDelete(id)
    setDados(d => d ? { ...d, transacoes: d.transacoes.filter(t => t.id !== tx.id), pendentes: d.pendentes + (decisao.acao === "desfazer" ? 1 : estado === "pendente" ? -1 : 0) } : d)
  }

  const trocarSugestao = (id: string, sugestao: SugestaoBanco) => setDados(d => d ? { ...d, transacoes: d.transacoes.map(t => t.id === id ? { ...t, sugestao } : t) } : d)

  const aceitar = (tx: TxBanco, s: SugestaoBanco) => {
    if (s.acao === "vincular") return decidir(tx, { acao: "vincular", lancamentoId: s.lancamentoId })
    if (s.acao === "vincularVarios") return decidir(tx, { acao: "vincularVarios", lancamentoIds: s.lancamentoIds })
    if (s.acao === "atualizar") return decidir(tx, { acao: "atualizar", lancamentoId: s.lancamentoId, campos: s.campos })
    if (s.acao === "criar") return decidir(tx, { acao: "criar", lancamentos: s.lancamentos })
    if (s.acao === "ignorar") return decidir(tx, { acao: "ignorar" })
  }
  const abrirCorrecao = (tx: TxBanco, s: SugestaoBanco | null) => {
    salvos.current = []
    const base = s?.acao === "criar" ? s.lancamentos[0] : {}
    // Conta do cadastro pelo mapa do banco (antes da conta padrão); só vale se ainda existir e estiver ativa
    const mapeada = contaDoBanco(config.contasDoBanco, tx.conta_id)
    const contaMapeada = (config.contas ?? []).some(c => c.id === mapeada && c.ativa) ? mapeada : undefined
    setCorrigindo({ tx, inicial: { tipo: tx.tipo === "entrada" ? "receita" : "despesa", descricao: tx.contraparte_nome ?? tx.descricao, valor: tx.valor, dataVencimento: tx.data, dataPagamento: tx.data, status: "pago", ...(contaMapeada ? { contaId: contaMapeada } : {}), ...base } })
  }

  const exatos = (dados?.transacoes ?? []).filter(t => t.sugestao?.acao === "vincular" || t.sugestao?.acao === "atualizar" || t.sugestao?.acao === "vincularVarios")
  async function aceitarExatos() {
    if (!confirm(`Vincular ${exatos.length} transações aos lançamentos que você já tinha feito?`)) return
    for (const t of exatos) await aceitar(t, t.sugestao!)
  }

  // Lote: o que vem das suas regras sai de uma vez
  const dasRegras = (dados?.transacoes ?? []).filter(t => t.sugestao?.acao === "criar" && t.sugestao.origem === "regra")
  // Lote: antes de lançar, confere duplicados (mesmo valor no mesmo dia já lançado, ou repetido no próprio lote)
  type Passo = { tx: TxBanco; decisao: Record<string, unknown> }
  const [revisaoLote, setRevisaoLote] = useState<{ titulo: string; plano: Passo[]; suspeitos: ReturnType<typeof duplicadosNoLote> } | null>(null)
  // Em cada suspeita: "lancar" (não é duplicado) ou o id do lançamento que já é ela (vincula, não lança de novo)
  const [escolhas, setEscolhas] = useState<Record<string, string>>({})
  const [lancandoLote, setLancandoLote] = useState<string | null>(null)
  async function rodarLote(plano: Passo[]) {
    setRevisaoLote(null)
    for (let i = 0; i < plano.length; i++) { setLancandoLote(`${i + 1} de ${plano.length}`); await decidir(plano[i].tx, plano[i].decisao) }
    setLancandoLote(null)
  }
  function lote(titulo: string, plano: Passo[]) {
    if (!plano.length) return
    const categoriaDe = (d: Record<string, unknown>) => (d.lancamentos as { categoria?: string }[] | undefined)?.[0]?.categoria
    const suspeitos = duplicadosNoLote(plano.map(p => ({ tx: p.tx, categoria: categoriaDe(p.decisao) })), lancamentos)
    if (!suspeitos.length) { if (confirm(`${titulo}?`)) void rodarLote(plano); return }
    setEscolhas({})
    setRevisaoLote({ titulo, plano, suspeitos })
  }
  const decisaoDe = (s: SugestaoBanco): Record<string, unknown> | null =>
    s.acao === "vincular" ? { acao: "vincular", lancamentoId: s.lancamentoId } : s.acao === "vincularVarios" ? { acao: "vincularVarios", lancamentoIds: s.lancamentoIds } : s.acao === "atualizar" ? { acao: "atualizar", lancamentoId: s.lancamentoId, campos: s.campos }
      : s.acao === "criar" ? { acao: "criar", lancamentos: s.lancamentos } : s.acao === "ignorar" ? { acao: "ignorar" } : null
  function aceitarRegras() {
    lote(`Lançar as ${dasRegras.length} transações como as suas regras sugerem`, dasRegras.map(t => ({ tx: t, decisao: decisaoDe(t.sugestao!)! })))
  }
  // Mesma pessoa do outro lado: ficam juntas, e dá para lançar todas como a primeira
  const grupoDe = (tx: TxBanco) => `${tx.tipo}|${chaveContraparte(tx)}`
  // Mais recente primeiro: cada grupo entra na posição da sua transação mais nova, e dentro dele da mais nova à mais antiga
  const maisNova = new Map<string, string>()
  for (const t of dados?.transacoes ?? []) { const g = grupoDe(t); if ((maisNova.get(g) ?? "") < t.data) maisNova.set(g, t.data) }
  // Filtro por tipo de sugestão: trabalha um bloco de cada vez
  type Tipo = "todas" | "vincular" | "regra" | "ia" | "escolher" | "revisar" | "ignorar" | "outros"
  const tipoDe = (t: TxBanco): Exclude<Tipo, "todas"> => {
    const s = t.sugestao
    if (!s) return "outros"
    if (s.acao === "vincular" || s.acao === "atualizar" || s.acao === "vincularVarios") return "vincular"
    if (s.acao === "criar") return s.origem === "regra" ? "regra" : s.origem === "ia" ? "ia" : "outros"
    return s.acao === "escolher" || s.acao === "revisar" || s.acao === "ignorar" ? s.acao : "outros"
  }
  const [filtro, setFiltro] = useState<Tipo>("todas")
  const contagem = (dados?.transacoes ?? []).reduce<Record<string, number>>((m, t) => { const k = tipoDe(t); m[k] = (m[k] ?? 0) + 1; return m }, {})
  const lista = estado === "pendente"
    ? [...(dados?.transacoes ?? [])].filter(t => filtro === "todas" || tipoDe(t) === filtro)
      .sort((a, b) => maisNova.get(grupoDe(b))!.localeCompare(maisNova.get(grupoDe(a))!) || grupoDe(a).localeCompare(grupoDe(b)) || b.data.localeCompare(a.data))
    : dados?.transacoes ?? []
  const paraIgnorar = (dados?.transacoes ?? []).filter(t => t.sugestao?.acao === "ignorar")
  function ignorarSugeridas() {
    if (!confirm(`Ignorar as ${paraIgnorar.length} que a IA marcou como pessoais ou sem efeito no caixa? Elas ficam em "Ignoradas" e dá para desfazer uma a uma.`)) return
    void rodarLote(paraIgnorar.map(t => ({ tx: t, decisao: { acao: "ignorar" } })))
  }
  const tamanhoGrupo = (tx: TxBanco) => lista.filter(t => grupoDe(t) === grupoDe(tx)).length
  async function lancarGrupoComo(modelo: TxBanco) {
    const s = modelo.sugestao
    if (s?.acao !== "criar" || s.lancamentos.length !== 1) return
    const doGrupo = lista.filter(t => grupoDe(t) === grupoDe(modelo))
    const m = s.lancamentos[0]
    lote(`Lançar as ${doGrupo.length} de ${modelo.contraparte_nome ?? modelo.descricao} como esta (${nomeCat(m.categoria) ?? "sem categoria"}${m.subcategoria ? ` › ${m.subcategoria}` : ""})`, doGrupo.map(t => {
      const propria = t.sugestao?.acao === "criar" && t.sugestao.lancamentos.length === 1 ? t.sugestao.lancamentos[0] : null
      const vinculo = propria ? { cardId: propria.cardId, cardNumero: propria.cardNumero, loteId: propria.loteId, loteNumero: propria.loteNumero, nomeCliente: propria.nomeCliente } : {}
      return { tx: t, decisao: { acao: "criar", lancamentos: [{ tipo: m.tipo, categoria: m.categoria, subcategoria: m.subcategoria, fornecedorId: m.fornecedorId, contaId: m.contaId, formaPagamento: m.formaPagamento,
        descricao: m.descricao, valor: t.valor, status: "pago", dataVencimento: t.data, dataPagamento: t.data, ...(t.id === modelo.id ? { cardId: m.cardId, cardNumero: m.cardNumero, loteId: m.loteId, loteNumero: m.loteNumero, nomeCliente: m.nomeCliente } : vinculo) }] } }
    }))
  }
  // Teclado: ↑/↓ (ou K/J) anda, Enter aceita a sugestão, E corrige, I ignora
  const [foco, setFoco] = useState(0)
  const linhas = useRef<Record<string, HTMLDivElement | null>>({})
  useEffect(() => {
    if (estado !== "pendente") return
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (corrigindo || ocupado || e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(alvo.tagName) || alvo.isContentEditable) return
      if (!lista.length) return
      const i = Math.min(foco, lista.length - 1), tx = lista[i]
      const mover = (n: number) => { e.preventDefault(); const j = Math.max(0, Math.min(lista.length - 1, i + n)); setFoco(j); linhas.current[lista[j].id]?.scrollIntoView({ block: "nearest", behavior: "smooth" }) }
      if (e.key === "ArrowDown" || e.key === "j") mover(1)
      else if (e.key === "ArrowUp" || e.key === "k") mover(-1)
      else if (e.key === "Enter" && tx.sugestao && tx.sugestao.acao !== "revisar" && tx.sugestao.acao !== "escolher") { e.preventDefault(); void aceitar(tx, tx.sugestao) }
      else if (e.key === "e" || e.key === "E") { e.preventDefault(); abrirCorrecao(tx, tx.sugestao) }
      else if (e.key === "i" || e.key === "I") { e.preventDefault(); void decidir(tx, { acao: "ignorar" }) }
    }
    window.addEventListener("keydown", tecla)
    return () => window.removeEventListener("keydown", tecla)
  })

  const salvarPluggy = (p: typeof pluggy) => onUpdateConfig({ ...config, pluggy: p })

  return (
    <div className="space-y-4">
      {/* Situação da conexão */}
      <div className="rounded-xl p-4 bg-white ds-cartao">
        <div className="flex items-start gap-3 flex-wrap">
          <Landmark className="w-5 h-5 text-[#8456e8] mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[13.5px] font-semibold text-[#191625]">Banco (Pluggy · Open Finance)</p>
            {!dados ? <p className="text-[12px] text-[#898892]">Carregando…</p>
              : !dados.configurada ? <p className="text-[12px] text-[#b26b00]">Nenhuma fonte do extrato configurada: faltam as chaves da Pluggy, da Openi ou do Asaas na Vercel (depois, um novo deploy).</p>
              : !dados.tabela ? <p className="text-[12px] text-[#b26b00]">Falta rodar o SQL da tabela do extrato no Supabase (supabase/migrations/20261104_banco.sql).</p>
              : !(pluggy.itens ?? []).length ? <p className="text-[12px] text-[#b26b00]">Cole o Item ID de cada banco conectado (em Configurar).</p>
              : <p className="text-[12px] text-[#5e5c68]">
                  {dados.status ? `Última sincronização ${new Date(dados.status.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "Ainda não sincronizado"}
                  {" · "}a partir de {dataBR(pluggy.dataCorte ?? new Date().toLocaleDateString("sv-SE"))}
                  {" · "}{pluggy.automatico ? "automático para o que não tem dúvida" : "só sugerindo (você aprova tudo)"}
                </p>}
            {!!dados?.status?.contas?.length && (
              <div className="flex gap-1.5 flex-wrap mt-2">
                {dados.status.contas.filter(c => !c.historico).map(c => <span key={c.id} className="text-[11px] px-2 py-0.5 rounded-md bg-[rgba(116,116,128,0.08)] text-[#5e5c68]">{c.nome}{c.saldo != null ? ` · ${brl(c.saldo)}` : ""}</span>)}
                {dados.status.bancos?.filter(b => b.historico).map(b => <span key={`h-${b.banco}`} className="text-[11px] px-2 py-0.5 rounded-md bg-[rgba(116,116,128,0.05)] text-[#898892]">{b.banco} · histórico{b.atualizadoEm ? ` (até ${new Date(b.atualizadoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })})` : ""}</span>)}
              </div>
            )}
            {dados?.status?.bancos?.filter(b => b.parado && !b.historico).map(b => (
              <p key={b.banco} className="text-[11.5px] mt-1.5 text-[#d33a3c]">
                {b.banco}: o banco não manda dados novos {b.atualizadoEm ? `desde ${new Date(b.atualizadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "(nunca atualizou)"}.
                {b.motivo ? ` Motivo da Pluggy: ${b.motivo}` : ""}
              </p>
            ))}
            {(dados?.status?.erro || msg) && <p className={`text-[11.5px] mt-1.5 ${dados?.status?.erro || (msg && /Pluggy|Openi|Asaas|Só uma atualização|Limite de|Não consegui|Sem conexão/.test(msg)) ? "text-[#d33a3c]" : "text-[#009351]"}`}>{msg ?? dados?.status?.erro}</p>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Botao variante="fantasma" icone={<Settings2 className="w-4 h-4" />} onClick={() => setVerConfig(v => !v)}>Configurar</Botao>
            <Botao variante="primario" disabled={sincronizando || !dados?.configurada} icone={sincronizando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} onClick={sincronizar}>
              {sincronizando ? "Atualizando…" : "Atualizar extrato"}
            </Botao>
          </div>
        </div>
        {verConfig && <ConfigBanco valor={pluggy} onSalvar={p => { salvarPluggy(p); setVerConfig(false) }} />}
      </div>

      {preparando != null && (
        <div className="rounded-xl px-4 py-2.5 flex items-center gap-2 text-[12.5px] bg-[rgba(132,86,232,0.07)] text-[#5b36c4]">
          <Loader2 className="w-4 h-4 animate-spin" />Preparando as sugestões… faltam {preparando}. Pode ir conferindo as que já estão prontas.
        </div>
      )}

      {/* O que a IA aprendeu */}
      <div className="rounded-xl bg-white ds-cartao">
        <button onClick={() => setVerAprendizado(v => !v)} className="w-full px-4 py-3 flex items-center gap-2 text-left">
          <Sparkles className="w-4 h-4 text-[#8456e8]" />
          <span className="text-[13px] font-semibold text-[#191625]">O que a IA aprendeu com você</span>
          <span className="text-[11.5px] text-[#898892]">· lições, regras e correções (dá para corrigir aqui)</span>
          <span className="ml-auto text-[11.5px] font-semibold text-[#8456e8]">{verAprendizado ? "Fechar" : "Abrir"}</span>
        </button>
        {verAprendizado && <PainelAprendizado nomeCat={nomeCat} nomeForn={nomeForn} />}
      </div>

      {/* Estados */}
      <div className="flex items-center gap-3 flex-wrap">
        <Segmentado<Estado> valor={estado} onChange={setEstado} opcoes={[
          { v: "pendente", nome: dados?.pendentes ? `Para conferir · ${dados.pendentes}` : "Para conferir" },
          { v: "vinculada", nome: "Vinculadas" }, { v: "criada", nome: "Lançadas" }, { v: "ignorada", nome: "Ignoradas" },
        ]} />
        {estado === "pendente" && exatos.length > 1 && (
          <Botao icone={<Link2 className="w-4 h-4" />} onClick={aceitarExatos}>Vincular os {exatos.length} que já estavam lançados</Botao>
        )}
        {estado === "pendente" && dasRegras.length > 1 && (
          <Botao icone={<Zap className="w-4 h-4" />} onClick={aceitarRegras}>Lançar as {dasRegras.length} das suas regras</Botao>
        )}
        {estado === "pendente" && paraIgnorar.length > 1 && (
          <Botao icone={<EyeOff className="w-4 h-4" />} onClick={ignorarSugeridas}>Ignorar as {paraIgnorar.length} pessoais</Botao>
        )}
        {estado === "pendente" && lista.length > 0 && (
          <span className="ml-auto text-[11px] text-[#898892] hidden md:inline-flex items-center gap-1.5"><Keyboard className="w-3.5 h-3.5" />↑ ↓ andar · Enter aceitar · E corrigir · I ignorar</span>
        )}
      </div>
      {estado === "pendente" && (dados?.transacoes ?? []).length > 0 && (
        <div className="flex gap-1.5 flex-wrap -mt-1">
          {([["todas", "Todas"], ["vincular", "Já lançado (vincular)"], ["regra", "Pelas suas regras"], ["ia", "IA sugere lançar"], ["escolher", "Escolher o lançamento"], ["revisar", "Sem pista"], ["ignorar", "IA sugere ignorar"], ["outros", "Outras"]] as [Tipo, string][])
            .filter(([k]) => k === "todas" || (contagem[k] ?? 0) > 0)
            .map(([k, nome]) => (
              <button key={k} onClick={() => { setFiltro(k); setFoco(0) }}
                className={`h-7 px-3 rounded-full text-[11.5px] font-semibold transition-colors ${filtro === k ? "bg-[#8456e8] text-white" : "bg-white ds-borda text-[#5e5c68] hover:border-[#8456e8]/40"}`}>
                {nome} · {k === "todas" ? (dados?.transacoes ?? []).length : contagem[k]}
              </button>
            ))}
        </div>
      )}

      {/* Transações */}
      <div className="rounded-xl bg-white ds-cartao overflow-hidden">
        {!dados?.transacoes.length ? (
          <Vazio icone={<Landmark className="w-7 h-7" />} titulo={estado === "pendente" ? "Nada para conferir" : "Nenhuma transação aqui"}
            sub={estado === "pendente" ? "As transações novas aparecem aqui todo dia (ou ao sincronizar)." : undefined} />
        ) : lista.map((tx, k) => {
          const s = tx.sugestao, entrada = tx.tipo === "entrada"
          const focada = estado === "pendente" && k === Math.min(foco, lista.length - 1)
          const nGrupo = estado === "pendente" ? tamanhoGrupo(tx) : 1
          const primeiroDoGrupo = k === 0 || grupoDe(lista[k - 1]) !== grupoDe(tx)
          return (
            <div key={tx.id} ref={el => { linhas.current[tx.id] = el }} onClick={() => estado === "pendente" && setFoco(k)}
              className={`px-4 py-3 flex gap-3 transition-colors ${focada ? "bg-[#8456e8]/[0.04] shadow-[inset_3px_0_0_#8456e8]" : ""}`}
              style={{ borderTop: k ? "1px solid rgba(60,60,67,0.08)" : undefined, opacity: ocupado === tx.id ? 0.5 : 1 }}>
              <span className="w-8 h-8 rounded-full grid place-items-center shrink-0" style={{ background: entrada ? "rgba(0,147,81,0.1)" : "rgba(211,58,60,0.08)" }}>
                {entrada ? <ArrowDownLeft className="w-4 h-4 text-[#009351]" /> : <ArrowUpRight className="w-4 h-4 text-[#d33a3c]" />}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="text-[13px] font-semibold text-[#191625] truncate">{tx.contraparte_nome ?? tx.descricao}</span>
                  <span className="ml-auto text-[13.5px] font-bold ds-num shrink-0" style={{ color: entrada ? "#009351" : "#d33a3c" }}>{entrada ? "+" : "−"}{brl(tx.valor)}</span>
                </div>
                <p className="text-[11px] text-[#898892] truncate">{dataBR(tx.data)}{horaBR(tx.hora) ? ` ${horaBR(tx.hora)}` : ""} · {tx.conta_nome ?? "conta"} · {tx.descricao}{tx.contraparte_doc ? ` · ${tx.contraparte_doc}` : ""}</p>

                {estado === "pendente" ? (
                  <div className="mt-2 rounded-lg px-3 py-2 bg-[rgba(132,86,232,0.05)] border border-[rgba(132,86,232,0.14)]">
                    <Sugestao s={s} nomeCat={nomeCat} nomeForn={nomeForn} lancPorId={lancPorId} />
                    {s?.acao === "criar" && (() => {
                      const dup = possiveisDuplicados(tx, lancamentos, s.lancamentos[0]?.categoria)
                      return dup.length > 0 && (
                        <div className="mt-1.5 text-[11.5px] text-[#b26b00] flex items-start gap-1.5"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                          <div>
                            <p>Pode ser duplicado. Você já lançou à mão:</p>
                            {dup.map(l => (
                              <p key={l.id} className="flex items-center gap-2 flex-wrap">
                                <span>“{l.descricao}” de {brl(l.valor)} em {dataBR((l.dataPagamento ?? l.dataVencimento).slice(0, 10))}{digitadoEm(l.criadoEm) ? ` (digitado em ${digitadoEm(l.criadoEm)})` : ""}</span>
                                <button onClick={() => decidir(tx, { acao: "vincular", lancamentoId: l.id })} className="font-semibold text-[#8456e8] hover:underline">É esta: vincular</button>
                              </p>
                            ))}
                          </div>
                        </div>
                      )
                    })()}
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      {s && s.acao !== "revisar" && s.acao !== "escolher" && (
                        <button onClick={() => aceitar(tx, s)} className="h-7 px-3 rounded-lg text-[11.5px] font-semibold text-white bg-[#8456e8] inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />{s.acao === "vincular" || s.acao === "vincularVarios" ? "Vincular" : s.acao === "atualizar" ? "Dar baixa" : s.acao === "ignorar" ? "Ignorar" : "Lançar"}
                        </button>
                      )}
                      {s?.acao === "escolher" && s.candidatos.map(id => (
                        <button key={id} onClick={() => decidir(tx, { acao: "vincular", lancamentoId: id })} className="h-7 px-2.5 rounded-lg text-[11.5px] font-semibold bg-white ds-borda text-[#191625]">
                          Vincular a: {lancPorId(id)?.descricao ?? id} ({lancPorId(id) ? dataBR((lancPorId(id)!.dataPagamento ?? lancPorId(id)!.dataVencimento).slice(0, 10)) : ""})
                        </button>
                      ))}
                      {nGrupo > 1 && primeiroDoGrupo && s?.acao === "criar" && s.lancamentos.length === 1 && (
                        <button onClick={() => lancarGrupoComo(tx)} title="Lança todas as transações desta pessoa com a mesma categoria, subcategoria, fornecedor e conta"
                          className="h-7 px-2.5 rounded-lg text-[11.5px] font-semibold bg-[#8456e8]/10 text-[#8456e8] inline-flex items-center gap-1"><Layers className="w-3.5 h-3.5" />Lançar os {nGrupo} iguais</button>
                      )}
                      <button onClick={() => abrirCorrecao(tx, s)} className="h-7 px-2.5 rounded-lg text-[11.5px] font-semibold bg-white ds-borda text-[#191625] inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" />{s?.acao === "criar" ? "Corrigir e lançar" : "Lançar"}</button>
                      {s?.acao !== "ignorar" && <button onClick={() => decidir(tx, { acao: "ignorar" })} className="h-7 px-2.5 rounded-lg text-[11.5px] font-semibold text-[#5e5c68] hover:bg-black/5 inline-flex items-center gap-1"><EyeOff className="w-3.5 h-3.5" />Ignorar</button>}
                      {tx.tipo === "saida" && !(s?.acao === "criar" && s.origem === "conta") && (config.fornecedores ?? []).filter(f => f.ativo && f.conta).map(f => (
                        <button key={f.id} onClick={() => decidir(tx, { acao: "criar", lancamentos: pagamentoDaConta(f, tx) })}
                          title={`Sai do caixa e abate o que você deve para ${f.nome}. Da próxima vez, quem recebeu já vem como pagamento dessa conta.`}
                          className="h-7 px-2.5 rounded-lg text-[11.5px] font-semibold text-[#5e5c68] hover:bg-black/5 inline-flex items-center gap-1"><Wallet className="w-3.5 h-3.5" />Abater na conta {f.nome}</button>
                      ))}
                      <button onClick={() => decidir(tx, { acao: "ignorar", sempre: true })} className="h-7 px-2.5 rounded-lg text-[11.5px] text-[#898892] hover:bg-black/5" title="Da próxima vez, quem está do outro lado já vem ignorado">Sempre ignorar este</button>
                    </div>
                    <EnsinarIA tx={tx} onNova={sg => trocarSugestao(tx.id, sg)} />
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                    {tx.lancamento_ids.map(id => <Selo key={id} tom={estado === "criada" ? "sucesso" : "info"}>{lancPorId(id)?.descricao ?? "lançamento"}{lancPorId(id)?.categoria ? ` · ${nomeCat(lancPorId(id)!.categoria)}` : ""}</Selo>)}
                    <span className="text-[10.5px] text-[#898892]">{tx.historico?.[tx.historico.length - 1]?.acao}</span>
                    {tx.historico?.[tx.historico.length - 1]?.detalhe?.includes("regra automática") && <Selo tom="info">automático</Selo>}
                    <button onClick={() => { if (confirm(estado === "criada" ? "Desfazer? O lançamento criado a partir do banco é apagado e a transação volta para conferir." : "Desfazer? A transação volta para conferir.")) decidir(tx, { acao: "desfazer" }) }}
                      className="ml-auto h-7 px-2.5 rounded-lg text-[11.5px] font-semibold text-[#5e5c68] hover:bg-black/5 inline-flex items-center gap-1"><Undo2 className="w-3.5 h-3.5" />Desfazer</button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {lancandoLote && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] rounded-full px-4 py-2 bg-[#191625] text-white text-[12.5px] flex items-center gap-2 shadow-lg">
          <Loader2 className="w-4 h-4 animate-spin" />Lançando {lancandoLote}…
        </div>
      )}
      {revisaoLote && (() => {
        const escolha = (id: string) => escolhas[id] ?? "lancar"
        const planoFinal = revisaoLote.plano.map(p => escolha(p.tx.id) === "lancar" ? p : { tx: p.tx, decisao: { acao: "vincular", lancamentoId: escolha(p.tx.id) } })
        const nVincular = planoFinal.filter(p => p.decisao.acao === "vincular" && revisaoLote.suspeitos.some(x => x.tx.id === p.tx.id)).length
        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" style={{ background: "rgba(25,22,37,0.38)" }} onClick={e => { if (e.target === e.currentTarget) setRevisaoLote(null) }}>
            <div className="w-full max-w-lg rounded-2xl bg-white p-5 space-y-3 shadow-2xl max-h-[88vh] flex flex-col">
              <div>
                <p className="text-[15px] font-semibold text-[#191625] flex items-center gap-2"><AlertCircle className="w-4 h-4 text-[#b26b00]" />{revisaoLote.suspeitos.length} {revisaoLote.suspeitos.length === 1 ? "pode estar duplicada" : "podem estar duplicadas"}</p>
                <p className="text-[12px] text-[#5e5c68] mt-0.5">{revisaoLote.titulo}. Nestes dias você já tinha lançado à mão algo parecido com o mesmo valor. Em cada uma, diga se é outra (lançar) ou se é a mesma (só vincula ao que já está lançado).</p>
              </div>
              <div className="overflow-y-auto divide-y divide-[rgba(60,60,67,0.08)] rounded-xl border border-[rgba(60,60,67,0.1)]">
                {revisaoLote.suspeitos.map(x => {
                  const h = horaBR((x.tx as TxBanco).hora)
                  const opc = (v: string, rotulo: React.ReactNode) => (
                    <label key={v} className={`flex items-start gap-2 px-2 py-1.5 rounded-lg cursor-pointer text-[12px] ${escolha(x.tx.id) === v ? "bg-[#8456e8]/[0.07]" : "hover:bg-black/[0.03]"}`}>
                      <input type="radio" className="mt-0.5 accent-[#8456e8]" checked={escolha(x.tx.id) === v} onChange={() => setEscolhas(e => ({ ...e, [x.tx.id]: v }))} />
                      <span className="text-[#191625]">{rotulo}</span>
                    </label>
                  )
                  return (
                    <div key={x.tx.id} className="px-3 py-2.5">
                      <p className="text-[12.5px] font-semibold text-[#191625] mb-1">No banco: {dataBR(x.tx.data)}{h ? ` às ${h}` : ""} · {brl(x.tx.valor)}</p>
                      {opc("lancar", <>Lançar: é outra (não é duplicado)</>)}
                      {x.existentes.map(l => opc(l.id, <>É esta, já lançada: <b>“{l.descricao}”</b> em {dataBR((l.dataPagamento ?? l.dataVencimento).slice(0, 10))}{digitadoEm(l.criadoEm) ? <span className="text-[#898892]"> (digitada em {digitadoEm(l.criadoEm)})</span> : null}</>))}
                    </div>
                  )
                })}
              </div>
              <div className="flex flex-wrap gap-2 justify-end pt-1">
                <Botao variante="fantasma" onClick={() => setRevisaoLote(null)}>Cancelar</Botao>
                <Botao variante="primario" onClick={() => void rodarLote(planoFinal)}>
                  {nVincular ? `Lançar ${planoFinal.length - nVincular} e vincular ${nVincular}` : `Lançar todas (${planoFinal.length})`}
                </Botao>
              </div>
            </div>
          </div>
        )
      })()}

      {corrigindo && (
        <ModalLancamento inicial={corrigindo.inicial} kanban={kanban}
          categoriasReceita={config.categoriasReceita} categoriasDespesa={config.categoriasDespesa} contas={config.contas} fornecedores={config.fornecedores}
          // A divisão por etapa chama onSave várias vezes: junta tudo e grava de uma vez ao fechar
          onSave={l => { salvos.current.push(l) }}
          onClose={() => {
            const tx = corrigindo.tx, ls = salvos.current
            setCorrigindo(null)
            if (ls.length) decidir(tx, { acao: "criar", lancamentos: ls })
          }} />
      )}
    </div>
  )
}

function Sugestao({ s, nomeCat, nomeForn, lancPorId }: { s: SugestaoBanco | null; nomeCat: (id?: string) => string | undefined; nomeForn: (id?: string) => string | undefined; lancPorId: (id: string) => LancamentoFinanceiro | undefined }) {
  if (!s) return <p className="text-[11.5px] text-[#898892] flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />Preparando sugestão…</p>
  const icone = s.acao === "criar" && s.origem === "ia" ? <Sparkles className="w-3.5 h-3.5 text-[#8456e8] shrink-0" /> : s.acao === "revisar" ? <AlertCircle className="w-3.5 h-3.5 text-[#b26b00] shrink-0" /> : s.acao === "ignorar" ? <X className="w-3.5 h-3.5 text-[#898892] shrink-0" /> : <Link2 className="w-3.5 h-3.5 text-[#8456e8] shrink-0" />
  return (
    <div className="text-[12px] text-[#191625]">
      <p className="flex items-start gap-1.5">{icone}<span>
        {s.acao === "vincular" && (s.junto?.length ? <>Faz parte de <b>{lancPorId(s.lancamentoId)?.descricao ?? "lançamento"}</b>: {s.motivo}. Só vincula.</> : <>Já está lançado: <b>{lancPorId(s.lancamentoId)?.descricao ?? "lançamento"}</b>. Só vincula, não cria nada.</>)}
        {s.acao === "vincularVarios" && <>Esta transação {s.motivo}: {s.lancamentoIds.map(id => lancPorId(id)?.descricao ?? "lançamento").join(", ")}. Só vincula.</>}
        {s.acao === "atualizar" && <>Dá baixa em <b>{lancPorId(s.lancamentoId)?.descricao ?? "lançamento"}</b> (estava pendente).</>}
        {s.acao === "escolher" && <>{/Qual/.test(s.motivo) ? s.motivo : "Há mais de um lançamento com esse valor e data. Qual é?"}</>}
        {s.acao === "ignorar" && <>Ignorar: {s.motivo}.</>}
        {s.acao === "revisar" && <>{/^devolu/.test(s.motivo) ? "Devolução de uma compra que ainda está na fila." : "Sem pista para sugerir. Lance ou ignore."}</>}
        {s.acao === "criar" && <>{s.origem === "conta" ? "Pagamento da conta do fornecedor: sai do caixa e abate o saldo devedor." : s.origem === "conciliacao" ? "Recebimento de cliente:" : s.origem === "devolucao" ? "Estorno de uma compra já lançada (volta para o caixa):" : s.origem === "regra" ? "Pela sua regra:" : "Sugestão da IA:"}</>}
      </span></p>
      {s.acao === "criar" && (
        <div className="mt-1 space-y-0.5 pl-5">
          {s.lancamentos.map((l, i) => (
            <p key={i} className="text-[11.5px] text-[#5e5c68]">
              <b className="text-[#191625]">{l.descricao}</b>{l.categoria ? ` · ${nomeCat(l.categoria)}` : ""}{l.subcategoria ? ` › ${l.subcategoria}` : ""}{l.fornecedorId ? ` · ${nomeForn(l.fornecedorId) ?? "fornecedor"}` : ""}{l.loteNumero || l.cardNumero ? ` · ${l.loteNumero ?? l.cardNumero}` : ""} · <b className="ds-num">{brl(Number(l.valor))}</b>
            </p>
          ))}
        </div>
      )}
      {s.acao !== "vincular" && s.acao !== "atualizar" && s.acao !== "escolher" && s.acao !== "vincularVarios" && <p className="text-[10.5px] text-[#898892] pl-5 mt-0.5">{s.motivo}</p>}
    </div>
  )
}

// Bancos conectados (Item ID do painel da Pluggy), data de corte e os seus CPF/CNPJ (Pix para você = distribuição de lucros)
function ConfigBanco({ valor, onSalvar }: { valor: NonNullable<Configuracoes["pluggy"]>; onSalvar: (v: NonNullable<Configuracoes["pluggy"]>) => void }) {
  const [itens, setItens] = useState(valor.itens ?? [])
  const [corte, setCorte] = useState(valor.dataCorte ?? new Date().toLocaleDateString("sv-SE"))
  const [docs, setDocs] = useState((valor.documentosProprios ?? []).join(", "))
  const [auto, setAuto] = useState(!!valor.automatico)
  const [novo, setNovo] = useState({ id: "", nome: "" })
  return (
    <div className="mt-4 pt-4 border-t border-[rgba(60,60,67,0.08)] space-y-3">
      <div>
        <p className="text-[11.5px] font-semibold text-[#5e5c68] mb-1">Bancos conectados (Item ID de cada um, no painel da Pluggy)</p>
        {itens.map(it => (
          <div key={it.id} className="flex items-center gap-2 text-[12px] py-1">
            <span className="font-semibold text-[#191625]">{it.nome || "Banco"}</span><span className="font-mono text-[11px] text-[#898892] truncate">{it.id}</span>
            <button onClick={() => setItens(l => l.filter(x => x.id !== it.id))} className="ml-auto text-[#898892] hover:text-[#d33a3c]" aria-label="Remover"><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
        <div className="flex gap-2 mt-1">
          <input value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} placeholder="Nome (ex.: Santander)" className={`${campo} w-40`} />
          <input value={novo.id} onChange={e => setNovo({ ...novo, id: e.target.value.trim() })} placeholder="Item ID" className={`${campo} flex-1 font-mono`} />
          <Botao disabled={!/^[\w-]{10,}$/.test(novo.id)} onClick={() => { setItens(l => [...l.filter(x => x.id !== novo.id), novo]); setNovo({ id: "", nome: "" }) }}>Adicionar</Botao>
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="text-[11.5px] font-semibold text-[#5e5c68]">Data de corte</span>
          <input type="date" value={corte} onChange={e => setCorte(e.target.value)} className={`${campo} w-full mt-1`} />
          <span className="text-[10.5px] text-[#898892]">Antes dessa data nada é mexido: o que você lançou à mão fica como está.</span>
        </label>
        <label className="block">
          <span className="text-[11.5px] font-semibold text-[#5e5c68]">Seus CPF/CNPJ, separados por vírgula (Pix para você vira distribuição de lucros)</span>
          <input value={docs} onChange={e => setDocs(e.target.value)} placeholder="Para reconhecer transferências entre as suas contas" className={`${campo} w-full mt-1`} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-[12px] cursor-pointer">
        <input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} className="mt-0.5" />
        <span><b>Modo automático</b> <span className="text-[#898892]">· vincula o que já estava lançado, abate conta de fornecedor e aplica as suas regras sem perguntar. Sugestões da IA continuam esperando você. Recomendo ligar depois de umas duas semanas conferindo.</span></span>
      </label>
      <div className="flex justify-end"><Botao variante="primario" onClick={() => onSalvar({ itens, dataCorte: corte, automatico: auto, documentosProprios: docs.split(",").map(d => d.trim()).filter(Boolean) })}>Salvar</Botao></div>
    </div>
  )
}

// Você explica o que é a transação; a IA refaz a sugestão e (se marcado) guarda como lição para as próximas
function EnsinarIA({ tx, onNova }: { tx: TxBanco; onNova: (s: SugestaoBanco) => void }) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState("")
  const [lembrar, setLembrar] = useState(true)
  const [indo, setIndo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function enviar() {
    setIndo(true); setErro(null)
    const r = await fetch("/api/banco/corrigir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: tx.id, instrucao: texto, lembrar }) }).then(x => x.json()).catch(() => null)
    setIndo(false)
    if (r?.ok && r.sugestao) { onNova(r.sugestao); setAberto(false); setTexto("") } else setErro(r?.erro ?? "Não refez.")
  }
  if (!aberto) return (
    <button onClick={() => setAberto(true)} className="mt-1.5 text-[11.5px] font-semibold text-[#8456e8] inline-flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" />Ensinar a IA o que é isso</button>
  )
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex gap-1.5">
        <input autoFocus value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && texto.trim()) enviar() }}
          placeholder="Ex.: é o aluguel do galpão · papel do lote MAU-007 · gasto pessoal · pagamento da Jerograf"
          className={`${campo} flex-1`} />
        <Botao variante="primario" disabled={indo || !texto.trim()} onClick={enviar} icone={indo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}>Refazer sugestão</Botao>
        <button onClick={() => setAberto(false)} className="text-[#898892] px-1" aria-label="Fechar"><X className="w-4 h-4" /></button>
      </div>
      <label className="flex items-center gap-1.5 text-[11px] text-[#5e5c68] cursor-pointer">
        <input type="checkbox" checked={lembrar} onChange={e => setLembrar(e.target.checked)} />Lembrar disso para as próximas transações
      </label>
      {erro && <p className="text-[11.5px] text-[#d33a3c]">{erro}</p>}
    </div>
  )
}

type Aprendido = {
  regras: { chave: string; tipo: string; acao: string; categoria?: string; subcategoria?: string; fornecedorId?: string; descricao?: string; vezes: number; seguidas?: number }[]
  licoes: { id: string; texto: string; em: string }[]
  exemplos: { contraparte: string; descricao: string; tipo: string; ia: string; voce: string; em: string }[]
}

// Lições escritas (você edita), regras aprendidas (quem pagou/recebeu → o que lançar) e as últimas correções
function PainelAprendizado({ nomeCat, nomeForn }: { nomeCat: (id?: string) => string | undefined; nomeForn: (id?: string) => string | undefined }) {
  const [a, setA] = useState<Aprendido | null>(null)
  const [nova, setNova] = useState("")
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  useEffect(() => { fetch("/api/banco/aprendizado").then(r => r.json()).then(setA).catch(() => {}) }, [])
  const mudar = (m: Record<string, unknown>) => fetch("/api/banco/aprendizado", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(m) }).then(r => r.json()).then(setA).catch(() => {})
  if (!a) return <p className="px-4 pb-4 text-[12px] text-[#898892]">Carregando…</p>
  return (
    <div className="px-4 pb-4 space-y-4 border-t border-[rgba(60,60,67,0.08)] pt-3">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#898892] mb-1.5">Lições ({a.licoes.length})</p>
        <p className="text-[11px] text-[#898892] mb-2">A IA lê isto antes de sugerir. Escreva do seu jeito, como explicaria a alguém do financeiro.</p>
        <div className="space-y-1">
          {a.licoes.map(l => (
            <div key={l.id} className="flex items-start gap-2 text-[12px] text-[#191625] group">
              {editando?.id === l.id ? (<>
                <input value={editando.texto} onChange={e => setEditando({ ...editando, texto: e.target.value })} className={`${campo} flex-1`} />
                <Botao onClick={() => { mudar({ editarLicao: editando }); setEditando(null) }}>Salvar</Botao>
              </>) : (<>
                <span className="flex-1">• {l.texto}</span>
                <button onClick={() => setEditando({ id: l.id, texto: l.texto })} className="text-[11px] text-[#8456e8] opacity-0 group-hover:opacity-100">editar</button>
                <button onClick={() => mudar({ tirarLicao: l.id })} className="text-[#898892] hover:text-[#d33a3c]" aria-label="Apagar"><X className="w-3.5 h-3.5" /></button>
              </>)}
            </div>
          ))}
        </div>
        <div className="flex gap-2 mt-2">
          <input value={nova} onChange={e => setNova(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && nova.trim()) { mudar({ novaLicao: nova }); setNova("") } }}
            placeholder="Ex.: Pix para a Papelaria Brás é sempre papel · Uber é deslocamento para fornecedor · iFood é pessoal" className={`${campo} flex-1`} />
          <Botao disabled={!nova.trim()} onClick={() => { mudar({ novaLicao: nova }); setNova("") }}>Adicionar</Botao>
        </div>
      </div>
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#898892] mb-1.5">Regras automáticas ({a.regras.length})</p>
        {!a.regras.length && <p className="text-[11.5px] text-[#898892]">Aparecem quando você lança ou ignora sempre alguém. Ex.: “Papelaria Brás → Materiais”.</p>}
        <div className="space-y-1">
          {a.regras.map(r => (
            <div key={r.chave + r.tipo} className="flex items-center gap-2 text-[12px]">
              <span className="font-mono text-[11px] text-[#5e5c68] truncate max-w-[220px]">{r.chave}</span>
              <span className="text-[#898892]">{r.tipo === "entrada" ? "entrada" : "saída"} →</span>
              <span className="text-[#191625] font-semibold truncate">{r.acao === "ignorar" ? "ignorar" : [r.subcategoria ? `${nomeCat(r.categoria)} › ${r.subcategoria}` : nomeCat(r.categoria), nomeForn(r.fornecedorId), r.descricao].filter(Boolean).join(" · ") || "lançar"}</span>
              <span className="text-[10.5px] text-[#898892]">{r.vezes}×</span>
              {r.acao === "lancar" && ((r.seguidas ?? 0) >= REGRA_CONFIAVEL
                ? <Selo tom="sucesso">lança sozinha</Selo>
                : <span className="text-[10.5px] text-[#898892]" title="Aceite sem mudar nada para ela passar a lançar sozinha">{r.seguidas ?? 0}/{REGRA_CONFIAVEL} para lançar sozinha</span>)}
              <button onClick={() => mudar({ tirarRegra: { chave: r.chave, tipo: r.tipo } })} className="ml-auto text-[#898892] hover:text-[#d33a3c]" aria-label="Apagar regra"><X className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
      </div>
      {!!a.exemplos.length && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#898892] mb-1.5">Correções recentes (a IA usa como exemplo)</p>
          <div className="space-y-1">
            {a.exemplos.map(e => (
              <div key={e.em} className="flex items-center gap-2 text-[11.5px]">
                <span className="text-[#191625] font-semibold truncate max-w-[180px]">{e.contraparte || e.descricao}</span>
                <span className="text-[#d33a3c] line-through truncate max-w-[200px]">{e.ia}</span>
                <span className="text-[#898892]">→</span>
                <span className="text-[#009351] truncate">{e.voce}</span>
                <button onClick={() => mudar({ tirarExemplo: e.em })} className="ml-auto text-[#898892] hover:text-[#d33a3c]" aria-label="Apagar"><X className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
