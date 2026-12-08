"use client"
// Botão de tarefas acima da Forma: anota no Todoist do Felipe sem sair da tela e mostra o que está aberto
// (atrasadas e de hoje primeiro). Concluir aqui conclui no Todoist.
import { useCallback, useEffect, useRef, useState } from "react"
import { ListTodo, X, Plus, Loader2, RefreshCw, ExternalLink, Check, Repeat, Unlink } from "lucide-react"
import { grupoDa, rotuloPrazo, ordenarTarefas, type Grupo, type Tarefa } from "../lib/todoist"

const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
const TITULO: Record<Grupo, string> = { atrasada: "Atrasadas", hoje: "Hoje", depois: "Próximas", "sem-data": "Sem data" }
// Cores de prioridade do próprio Todoist (p1 vermelho, p2 laranja, p3 azul)
const COR_P: Record<number, string> = { 4: "#d1453b", 3: "#eb8909", 2: "#246fe0", 1: "var(--text-faint)" }

export function TarefasBubble() {
  const [aberto, setAberto] = useState(false)
  const [ligado, setLigado] = useState<boolean | null>(null)
  const [tarefas, setTarefas] = useState<Tarefa[]>([])
  const [carregando, setCarregando] = useState(false)
  const [texto, setTexto] = useState("")
  const [token, setToken] = useState("")
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [concluindo, setConcluindo] = useState<Set<string>>(new Set())
  const campo = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    const r = await fetch("/api/todoist").catch(() => null)
    const d = r ? await r.json().catch(() => null) : null
    if (r?.ok && d) { setLigado(d.ligado); setTarefas(d.tarefas ?? []); setErro(null) }
    else { setLigado(l => l ?? true); setErro(d?.erro ?? "Não consegui falar com o Todoist.") }
    setCarregando(false)
  }, [])

  // Na primeira carga e a cada 10 minutos (o número no botão), e ao abrir
  useEffect(() => {
    const primeira = setTimeout(carregar, 0)
    const t = setInterval(carregar, 10 * 60_000)
    return () => { clearTimeout(primeira); clearInterval(t) }
  }, [carregar])
  useEffect(() => {
    if (!aberto) return
    const t = setTimeout(() => { carregar(); campo.current?.focus() }, 0)
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false) }
    window.addEventListener("keydown", esc)
    return () => { clearTimeout(t); window.removeEventListener("keydown", esc) }
  }, [aberto, carregar])

  async function anotar() {
    const t = texto.trim(); if (!t || ocupado) return
    setOcupado(true); setErro(null)
    const r = await fetch("/api/todoist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: t }) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    if (r?.ok && d.tarefa) { setTarefas(l => ordenarTarefas([...l, d.tarefa])); setTexto("") }
    else setErro(d.erro ?? "Sem conexão. Tente de novo.")
    setOcupado(false)
    campo.current?.focus()
  }

  async function concluir(t: Tarefa) {
    setConcluindo(s => new Set(s).add(t.id))
    const r = await fetch("/api/todoist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ concluir: t.id }) }).catch(() => null)
    if (r?.ok) {
      // Repetida: o Todoist joga para a próxima data; buscamos de novo para mostrar a nova data
      if (t.repete) carregar(); else setTarefas(l => l.filter(x => x.id !== t.id))
    } else setErro("Não consegui concluir no Todoist. Tente de novo.")
    setConcluindo(s => { const n = new Set(s); n.delete(t.id); return n })
  }

  async function ligar() {
    setOcupado(true); setErro(null)
    const r = await fetch("/api/todoist", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    if (r?.ok) { setToken(""); setLigado(true); await carregar() } else setErro(d.erro ?? "Sem conexão. Tente de novo.")
    setOcupado(false)
  }
  async function desligar() {
    if (!window.confirm("Desligar o Todoist do sistema? Suas tarefas continuam no Todoist.")) return
    await fetch("/api/todoist", { method: "DELETE" }).catch(() => null)
    setLigado(false); setTarefas([])
  }

  const hoje = hojeSP()
  const urgentes = tarefas.filter(t => { const g = grupoDa(t, hoje); return g === "atrasada" || g === "hoje" }).length
  const atrasadas = tarefas.some(t => grupoDa(t, hoje) === "atrasada")
  const grupos = (["atrasada", "hoje", "depois", "sem-data"] as Grupo[])
    .map(g => ({ g, itens: tarefas.filter(t => grupoDa(t, hoje) === g) })).filter(x => x.itens.length)

  return (
    <div className="flex flex-col items-end gap-3">
      {aberto && (
        <div className={`w-[360px] ${ligado === false ? "max-h-[calc(100vh-200px)]" : "h-[min(540px,calc(100vh-200px))]"} rounded-2xl shadow-2xl overflow-hidden flex flex-col wa-espiar`}
          style={{ background: "var(--bg-surface)", border: "1px solid var(--border)", transformOrigin: "bottom right" }}>
          <div className="flex items-center gap-2 px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
            <ListTodo className="w-[18px] h-[18px] shrink-0" style={{ color: "var(--purple)" }} />
            <div className="flex-1 min-w-0">
              <p className="text-[13.5px] font-semibold leading-tight" style={{ color: "var(--text-main)" }}>Tarefas</p>
              <p className="text-[11px] leading-tight" style={{ color: "var(--text-faint)" }}>{ligado ? `${tarefas.length} abertas no Todoist` : "Integrado com o Todoist"}</p>
            </div>
            {ligado && <>
              <button onClick={carregar} title="Atualizar" className="p-1.5 rounded-lg hover:bg-[rgba(116,116,128,0.12)]" style={{ color: "var(--text-faint)" }}>
                <RefreshCw className={`w-4 h-4 ${carregando ? "animate-spin" : ""}`} />
              </button>
              <a href="https://app.todoist.com/app/today" target="_blank" rel="noreferrer" title="Abrir o Todoist" className="p-1.5 rounded-lg hover:bg-[rgba(116,116,128,0.12)]" style={{ color: "var(--text-faint)" }}>
                <ExternalLink className="w-4 h-4" />
              </a>
            </>}
            <button onClick={() => setAberto(false)} title="Fechar" className="p-1.5 rounded-lg hover:bg-[rgba(116,116,128,0.12)]" style={{ color: "var(--text-faint)" }}>
              <X className="w-4 h-4" />
            </button>
          </div>

          {ligado === false ? (
            <div className="p-4 space-y-3 overflow-y-auto">
              <p className="text-[12.5px] leading-relaxed" style={{ color: "var(--text-sub)" }}>Ligue uma vez e as tarefas que você anotar aqui caem direto no seu Todoist (e as de lá aparecem aqui).</p>
              <ol className="text-[12px] leading-relaxed list-decimal pl-4 space-y-0.5" style={{ color: "var(--text-sub)" }}>
                <li>No Todoist (computador), abra <strong>Configurações</strong> e depois <strong>Integrações</strong>.</li>
                <li>Na aba <strong>Desenvolvedor</strong>, copie o <strong>Token da API</strong>.</li>
                <li>Cole aqui e clique em Ligar.</li>
              </ol>
              <div className="flex gap-2">
                <input value={token} onChange={e => setToken(e.target.value)} onKeyDown={e => { if (e.key === "Enter") ligar() }} placeholder="Token da API do Todoist" type="password" autoComplete="off"
                  className="flex-1 min-w-0 h-9 rounded-lg px-2.5 text-[12px] bg-transparent focus:outline-none focus:ring-2 focus:ring-[#8456e8]/30"
                  style={{ border: "1px solid var(--border)", color: "var(--text-main)" }} />
                <button onClick={ligar} disabled={!token.trim() || ocupado}
                  className="h-9 px-3.5 rounded-lg text-[12.5px] font-semibold text-white bg-[#8456e8] hover:bg-[#7445d4] disabled:opacity-40 inline-flex items-center gap-1.5">
                  {ocupado && <Loader2 className="w-4 h-4 animate-spin" />}Ligar
                </button>
              </div>
              <p className="text-[11px]" style={{ color: "var(--text-faint)" }}>O token fica guardado só no servidor e não aparece de novo na tela.</p>
            </div>
          ) : (<>
            <div className="px-3 pt-3 pb-2">
              <div className="flex items-center gap-2 rounded-xl px-3 h-10" style={{ border: "1px solid var(--border)", background: "var(--bg-alt)" }}>
                <Plus className="w-4 h-4 shrink-0" style={{ color: "var(--text-faint)" }} />
                <input ref={campo} value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === "Enter") anotar() }}
                  placeholder="Anotar tarefa e Enter" maxLength={500}
                  className="flex-1 min-w-0 bg-transparent text-[13px] focus:outline-none" style={{ color: "var(--text-main)" }} />
                {ocupado && <Loader2 className="w-4 h-4 animate-spin shrink-0" style={{ color: "var(--text-faint)" }} />}
              </div>
              <p className="text-[10.5px] mt-1.5 px-1" style={{ color: "var(--text-faint)" }}>O Todoist entende datas e projetos no texto: &ldquo;ligar pro Maurício amanhã 10h #ENYLA p1&rdquo;</p>
            </div>

            <div className="flex-1 overflow-y-auto px-2 pb-3">
              {ligado === null && <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin" style={{ color: "var(--text-faint)" }} /></div>}
              {ligado && !carregando && !tarefas.length && !erro && (
                <p className="text-center text-[12.5px] py-10" style={{ color: "var(--text-faint)" }}>Nada aberto no Todoist.</p>
              )}
              {grupos.map(({ g, itens }) => (
                <div key={g} className="mt-2">
                  <p className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wide" style={{ color: g === "atrasada" ? "var(--error)" : "var(--text-faint)" }}>
                    {TITULO[g]} <span className="font-normal">· {itens.length}</span>
                  </p>
                  {itens.map(t => {
                    const prazo = rotuloPrazo(t, hoje), saindo = concluindo.has(t.id)
                    return (
                      <div key={t.id} className={`group flex items-start gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[rgba(116,116,128,0.08)] transition-opacity ${saindo ? "opacity-40" : ""}`}>
                        <button onClick={() => concluir(t)} disabled={saindo} title="Concluir"
                          className="mt-[2px] w-[18px] h-[18px] rounded-full shrink-0 flex items-center justify-center transition-colors"
                          style={{ border: `1.5px solid ${COR_P[t.prioridade]}`, background: t.prioridade > 1 ? `${COR_P[t.prioridade]}14` : undefined }}>
                          <Check className={`w-3 h-3 ${saindo ? "opacity-100" : "opacity-0 group-hover:opacity-60"}`} style={{ color: COR_P[t.prioridade] }} />
                        </button>
                        <a href={t.url} target="_blank" rel="noreferrer" className="flex-1 min-w-0">
                          <span className="block text-[13px] leading-snug break-words" style={{ color: "var(--text-main)" }}>{t.texto}</span>
                          {prazo && (
                            <span className="flex items-center gap-1 text-[11px] mt-0.5" style={{ color: g === "atrasada" ? "var(--error)" : g === "hoje" ? "var(--success)" : "var(--text-faint)" }}>
                              {t.repete && <Repeat className="w-3 h-3" />}{prazo}
                            </span>
                          )}
                        </a>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
            {ligado && (
              <div className="px-4 py-2 border-t flex justify-end" style={{ borderColor: "var(--border)" }}>
                <button onClick={desligar} className="text-[11px] inline-flex items-center gap-1 hover:underline" style={{ color: "var(--text-faint)" }}>
                  <Unlink className="w-3 h-3" />Desligar Todoist
                </button>
              </div>
            )}
          </>)}
          {erro && <p className="px-4 py-2 text-[12px] border-t" style={{ color: "var(--error)", borderColor: "var(--border)" }}>{erro}</p>}
        </div>
      )}

      <button onClick={() => setAberto(v => !v)} title="Tarefas (Todoist)" aria-label="Tarefas"
        className="relative w-12 h-12 mr-1 rounded-full flex items-center justify-center shadow-xl hover:scale-105 active:scale-95 transition-transform"
        style={{ background: "var(--bg-surface)", border: "1px solid var(--border)" }}>
        {aberto ? <X className="w-5 h-5" style={{ color: "var(--text-sub)" }} /> : <ListTodo className="w-5 h-5" style={{ color: "var(--purple)" }} />}
        {!aberto && urgentes > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold text-white flex items-center justify-center"
            style={{ background: atrasadas ? "var(--error)" : "var(--purple)" }}>{urgentes}</span>
        )}
      </button>
    </div>
  )
}
