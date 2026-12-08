"use client"
// Ligação com o Google Agenda pelos links iCal (sem login do Google no sistema):
// 1. a agenda ENYLA aparece no Google (link secreto que o Google assina);
// 2. os compromissos do Google aparecem no calendário (o "endereço secreto no formato iCal" que o Felipe cola).
import { useEffect, useState } from "react"
import { Copy, Check, Link2, Unlink, Loader2, CalendarDays, X } from "lucide-react"
import { Cartao, Botao, Selo, COR } from "./ds"

export function GoogleAgendaPainel({ onFechar, onGoogleMudou }: { onFechar: () => void; onGoogleMudou: () => void }) {
  const [link, setLink] = useState<{ ativo: boolean; url?: string } | null>(null)
  const [google, setGoogle] = useState<{ ligado: boolean } | null>(null)
  const [endereco, setEndereco] = useState("")
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    fetch("/api/calendario/link").then(r => r.json()).then(setLink).catch(() => setLink({ ativo: false }))
    fetch("/api/calendario/google?situacao=1").then(r => r.json()).then(setGoogle).catch(() => setGoogle({ ligado: false }))
  }, [])

  async function gerarLink() {
    setOcupado("link"); setErro(null)
    const r = await fetch("/api/calendario/link", { method: "POST" }).catch(() => null)
    const d = r?.ok ? await r.json() : null
    if (d?.url) setLink(d); else setErro("Não consegui gerar o link. Tente de novo.")
    setOcupado(null)
  }
  async function desligarLink() {
    setOcupado("link")
    await fetch("/api/calendario/link", { method: "DELETE" }).catch(() => null)
    setLink({ ativo: false }); setOcupado(null)
  }
  async function salvarGoogle() {
    setOcupado("google"); setErro(null)
    const r = await fetch("/api/calendario/google", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: endereco }) }).catch(() => null)
    const d = r ? await r.json().catch(() => ({})) : {}
    if (r?.ok) { setGoogle({ ligado: true }); setEndereco(""); onGoogleMudou() } else setErro(d.erro ?? "Sem conexão. Tente de novo.")
    setOcupado(null)
  }
  async function desligarGoogle() {
    setOcupado("google")
    await fetch("/api/calendario/google", { method: "DELETE" }).catch(() => null)
    setGoogle({ ligado: false }); setOcupado(null); onGoogleMudou()
  }
  const copiar = async () => { if (!link?.url) return; await navigator.clipboard.writeText(link.url).catch(() => null); setCopiado(true); setTimeout(() => setCopiado(false), 1800) }

  const passo = "text-[12px] text-[#5e5c68] leading-relaxed"
  return (
    <Cartao>
      <div className="flex items-start gap-3">
        <CalendarDays className="w-5 h-5 mt-0.5 shrink-0" style={{ color: COR.acento }} />
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-semibold text-[#191625]">Google Agenda</p>
          <p className="text-[12px] text-[#898892] mt-0.5">Os dois sentidos são independentes: ligue um, o outro ou os dois.</p>
        </div>
        <button type="button" onClick={onFechar} aria-label="Fechar" className="p-1 rounded-lg text-[#898892] hover:bg-[rgba(116,116,128,0.08)]"><X className="w-4 h-4" /></button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl p-4 bg-[rgba(116,116,128,0.05)] space-y-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-[13px] font-semibold text-[#191625]">A ENYLA no seu Google Agenda</p>
            {link?.ativo && <Selo tom="sucesso">Ligado</Selo>}
          </div>
          <p className={passo}>Entregas, contas e fornecedores aparecem no Google Agenda do celular, numa agenda chamada ENYLA. O Google atualiza sozinho a cada poucas horas.</p>
          {!link ? <Loader2 className="w-4 h-4 animate-spin text-[#898892]" />
            : link.url ? (<>
              <div className="flex gap-2">
                <input readOnly value={link.url} onFocus={e => e.target.select()} className="flex-1 min-w-0 h-9 rounded-lg px-2.5 text-[11.5px] text-[#191625] bg-white ds-borda" />
                <Botao onClick={copiar} icone={copiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}>{copiado ? "Copiado" : "Copiar"}</Botao>
              </div>
              <ol className={`${passo} list-decimal pl-4 space-y-0.5`}>
                <li>No computador, abra o Google Agenda.</li>
                <li>Ao lado de &ldquo;Outras agendas&rdquo;, clique em <strong>+</strong> e em <strong>Do URL</strong>.</li>
                <li>Cole o link e clique em <strong>Adicionar agenda</strong>.</li>
              </ol>
              <p className="text-[11px] text-[#898892]">O link é secreto: quem tiver ele vê a agenda. Este link só aparece agora; se perder, gere outro.</p>
            </>) : link.ativo ? (
              <p className={passo}>O link já está ligado. Para ver de novo, gere outro (o antigo para de funcionar e precisa ser trocado no Google).</p>
            ) : null}
          <div className="flex gap-2 flex-wrap">
            <Botao variante={link?.ativo ? "secundario" : "primario"} onClick={gerarLink} disabled={!!ocupado} icone={ocupado === "link" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}>
              {link?.ativo ? "Gerar outro link" : "Gerar link"}
            </Botao>
            {link?.ativo && <Botao variante="fantasma" onClick={desligarLink} disabled={!!ocupado} icone={<Unlink className="w-4 h-4" />}>Desligar</Botao>}
          </div>
        </div>

        <div className="rounded-xl p-4 bg-[rgba(116,116,128,0.05)] space-y-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-[13px] font-semibold text-[#191625]">O seu Google Agenda aqui</p>
            {google?.ligado && <Selo tom="sucesso">Ligado</Selo>}
          </div>
          <p className={passo}>Reuniões, visitas e compromissos aparecem no calendário da ENYLA, em cinza. Só leitura: o sistema não mexe na sua agenda.</p>
          {google?.ligado ? (
            <Botao variante="fantasma" onClick={desligarGoogle} disabled={!!ocupado} icone={ocupado === "google" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlink className="w-4 h-4" />}>Desligar</Botao>
          ) : (<>
            <ol className={`${passo} list-decimal pl-4 space-y-0.5`}>
              <li>No Google Agenda (computador), clique na engrenagem e em <strong>Configurações</strong>.</li>
              <li>À esquerda, clique na sua agenda e desça até <strong>Integrar agenda</strong>.</li>
              <li>Copie o <strong>Endereço secreto no formato iCal</strong> e cole aqui.</li>
            </ol>
            <div className="flex gap-2">
              <input value={endereco} onChange={e => setEndereco(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
                className="flex-1 min-w-0 h-9 rounded-lg px-2.5 text-[11.5px] text-[#191625] bg-white ds-borda focus:outline-none focus:ring-2 focus:ring-[#8456e8]/20" />
              <Botao variante="primario" onClick={salvarGoogle} disabled={!endereco.trim() || !!ocupado} icone={ocupado === "google" ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}>Ligar</Botao>
            </div>
          </>)}
        </div>
      </div>
      {erro && <p className="mt-3 text-[12px]" style={{ color: COR.perigo }}>{erro}</p>}
    </Cartao>
  )
}
