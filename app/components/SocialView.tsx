"use client"

// Escritório → Social: conexão com o Instagram e as conversas recebidas. Parte 1: só recebe, não envia nada.

import React, { useEffect, useState } from "react"
import { Cartao, Selo, Esqueleto } from "./ds"

type Status = { conectado: boolean; usuario: string | null; diasRestantes: number | null; configurado: boolean; webhook: { ok: boolean; erro: string | null; em: string | null } | null }
type Thread = {
  id: string; igsid: string; handle: string | null; nome: string | null; ultima_mensagem: string | null; ultima_mensagem_em: string | null
  janela_24h_ate: string | null; janela_7d_ate: string | null; estado: string; kanban_card_id: string | null
}
const ESTADO: Record<string, { nome: string; tom: "neutro" | "info" | "sucesso" | "perigo" | "alerta" }> = {
  novo: { nome: "Novo", tom: "info" }, em_conversa: { nome: "Em conversa", tom: "alerta" }, mql: { nome: "MQL", tom: "sucesso" },
  descartado: { nome: "Descartado", tom: "neutro" }, nao_quer_receber: { nome: "Não quer receber", tom: "perigo" },
}
const aberta = (ate: string | null) => !!ate && new Date(ate).getTime() > Date.now()

export function SocialView() {
  const [st, setSt] = useState<Status | null>(null)
  const [threads, setThreads] = useState<Thread[] | null>(null)
  const [aviso] = useState<string | null>(() => {
    const r = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("instagram")
    return !r ? null : r === "conectado" ? "Instagram conectado." : "Não foi possível conectar o Instagram (" + r.replace("_", " ") + ")."
  })
  useEffect(() => {
    fetch("/api/social/oauth", { method: "POST" }).then(r => r.ok ? r.json() : null).then(setSt).catch(() => setSt(null))
    fetch("/api/social/threads").then(r => r.ok ? r.json() : null).then(x => setThreads(x?.threads ?? [])).catch(() => setThreads([]))
  }, [])
  if (!st || !threads) return <Esqueleto linhas={4} />
  return (
    <div className="space-y-3">
      <Cartao>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-[14px] font-semibold text-[#191625]">Instagram</p>
            <p className="text-[12px] text-[#898892]">
              {st.conectado ? `Conectado${st.usuario ? ` como @${st.usuario}` : ""}${st.diasRestantes != null ? ` · token vale mais ${st.diasRestantes} dias (renova sozinho)` : ""}`
                : st.configurado ? "Não conectado." : "Faltam INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET na Vercel."}
            </p>
            {st.conectado && st.webhook && (st.webhook.ok
              ? <p className="text-[12px] text-[#1f8f4e] mt-1">Webhook assinado: DMs e comentários chegam aqui.</p>
              : <p className="text-[12px] text-[#c0392b] mt-1">Webhook não assinado: {st.webhook.erro ?? "erro desconhecido"} Use Reconectar para tentar de novo.</p>)}
            {aviso &&<p className="text-[12px] text-[#8456e8] mt-1">{aviso}</p>}
          </div>
          <div className="flex items-center gap-2">
            <Selo tom={st.conectado ? "sucesso" : "neutro"}>{st.conectado ? "Conectado" : "Desconectado"}</Selo>
            {st.configurado && <a href="/api/social/oauth" className="h-8 px-3 inline-flex items-center rounded-lg bg-[#8456e8] text-white text-[12.5px] font-semibold">{st.conectado ? "Reconectar" : "Conectar Instagram"}</a>}
          </div>
        </div>
      </Cartao>
      <Cartao>
        <p className="text-[13px] font-semibold text-[#191625] mb-2">Conversas recebidas</p>
        {threads.length === 0 && <p className="text-[12.5px] text-[#898892]">Nada recebido ainda.</p>}
        <ul className="divide-y divide-[rgba(60,60,67,0.08)]">
          {threads.map(t => {
            const e = ESTADO[t.estado] ?? ESTADO.novo
            return (
              <li key={t.id} className="py-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[#191625] truncate">{t.nome || (t.handle ? `@${t.handle}` : t.igsid)}</p>
                  <p className="text-[12px] text-[#5e5c68] truncate">{t.ultima_mensagem ?? "(sem texto)"}</p>
                  <p className="text-[11px] text-[#898892]">
                    {t.ultima_mensagem_em ? new Date(t.ultima_mensagem_em).toLocaleString("pt-BR") : ""}
                    {" · "}janela 24h: {aberta(t.janela_24h_ate) ? "aberta" : "fechada"} · 7 dias: {aberta(t.janela_7d_ate) ? "aberta" : "fechada"}
                  </p>
                </div>
                <Selo tom={e.tom}>{e.nome}</Selo>
              </li>
            )
          })}
        </ul>
      </Cartao>
    </div>
  )
}
