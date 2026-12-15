// Leitura para a CMO (porta externa, ?o=detalhe&area=marketing): leads "sim" e "parcial" (perfil Hassan) por campanha e
// por semana, para ela dividir a verba da Meta e achar o custo de cada um. Só leitura; nada é enviado à Meta.
// Semana = segunda a domingo (data da segunda, em São Paulo). Lead sem campanha identificada fica em "sem-campanha".

import { SEM_CAMPANHA, diaSP, somarDias } from "./marketing"

export type ConversaDoAnuncio = { campanha: string | null; criado_em: string | null; perfil_hassan: string | null }
export type LinhaPerfilSemana = { semana: string; campanhaId: string; campanhaNome: string; sim: number; parcial: number }

export function segundaDaSemana(iso: string): string {
  const dia = diaSP(new Date(iso))
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay()   // 0 = domingo
  return somarDias(dia, -((dow + 6) % 7))
}

export function contarPerfilPorCampanhaSemana(conversas: ConversaDoAnuncio[]): LinhaPerfilSemana[] {
  const linhas = new Map<string, LinhaPerfilSemana>()
  for (const c of conversas) {
    if (c.perfil_hassan !== "sim" && c.perfil_hassan !== "parcial") continue
    let o: { canal?: string; campanhaId?: string; campanhaNome?: string; entrada?: string } = {}
    try { o = JSON.parse(c.campanha ?? "") } catch { continue }
    if (o.canal !== "anuncio") continue
    const entrada = o.entrada ?? c.criado_em
    if (!entrada || Number.isNaN(new Date(entrada).getTime())) continue
    const semana = segundaDaSemana(entrada), campanhaId = o.campanhaId ?? SEM_CAMPANHA
    const k = `${semana}|${campanhaId}`
    const l = linhas.get(k) ?? { semana, campanhaId, campanhaNome: o.campanhaNome ?? "Anúncio (campanha a identificar)", sim: 0, parcial: 0 }
    l[c.perfil_hassan]++
    linhas.set(k, l)
  }
  return [...linhas.values()].sort((a, b) => b.semana.localeCompare(a.semana) || a.campanhaId.localeCompare(b.campanhaId))
}

export const AJUDA_PERFIL_POR_CAMPANHA = "perfilPorCampanhaSemana: por semana (segunda) e campanha, quantos leads do anúncio são 'sim' (ICP) e 'parcial' (lead médio) no perfil Hassan. Divida a verba da Meta de cada campanha por esses números para achar o custo de cada um. Só leitura; nada é enviado à Meta."

// Lê as conversas do anúncio em páginas de 1.000 (o limite do Supabase) e conta. Falha não derruba a leitura.
export async function lerPerfilPorCampanhaSemana(): Promise<LinhaPerfilSemana[] | { erro: string }> {
  try {
    const { supabase } = await import("./supabase")
    const todas: ConversaDoAnuncio[] = []
    for (let de = 0; ; de += 1000) {
      const { data, error } = await supabase.from("whatsapp_conversas").select("campanha, criado_em, perfil_hassan")
        .ilike("campanha", "%anuncio%").in("perfil_hassan", ["sim", "parcial"]).order("jid").range(de, de + 999)
      if (error) throw error
      todas.push(...((data ?? []) as ConversaDoAnuncio[]))
      if ((data ?? []).length < 1000) break
    }
    return contarPerfilPorCampanhaSemana(todas)
  } catch (e) {
    console.error("[perfil por campanha]", e)
    return { erro: "Não consegui contar os leads por perfil agora." }
  }
}
