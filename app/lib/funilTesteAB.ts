// Teste A/B da CMO dentro da mesma campanha: leads → MQL → orçamentos → pedidos por conjunto e por anúncio, num período.
// Só leitura. Usa o anúncio gravado na conversa pelo referral do Click-to-WhatsApp (adId, conjuntoId); lead sem esses
// dados (origem inferida) aparece em "semAnuncio".
import { dentro, type Periodo } from "./marketing"
import type { LeadFunil } from "./funilCampanhas"

export type LeadAB = LeadFunil & { adId?: string; adNome?: string; conjuntoId?: string; conjuntoNome?: string }
export type LinhaAB = { id: string; nome: string | null; campanhaId?: string; leads: number; mql: number; orcamentos: number; pedidos: number }

const nova = (id: string, nome: string | null, campanhaId?: string): LinhaAB => ({ id, nome, campanhaId, leads: 0, mql: 0, orcamentos: 0, pedidos: 0 })

export function funilPorConjuntoEAnuncio(leads: LeadAB[], p: Periodo) {
  const conjuntos = new Map<string, LinhaAB>(), anuncios = new Map<string, LinhaAB & { conjuntoId?: string }>()
  let semAnuncio = 0
  const somar = (f: LinhaAB, l: LeadAB) => { f.leads++; if (l.qualidade === "mql") f.mql++; if (l.orcamentos) f.orcamentos++; if (l.pedidos) f.pedidos++ }
  for (const l of leads.filter(x => dentro(x.entrada, p))) {
    if (!l.adId) { semAnuncio++; continue }
    const a = anuncios.get(l.adId) ?? { ...nova(l.adId, l.adNome ?? null, l.campanhaId), conjuntoId: l.conjuntoId }
    somar(a, l); anuncios.set(l.adId, a)
    if (l.conjuntoId) { const c = conjuntos.get(l.conjuntoId) ?? nova(l.conjuntoId, l.conjuntoNome ?? null, l.campanhaId); somar(c, l); conjuntos.set(l.conjuntoId, c) }
  }
  const ordem = (a: LinhaAB, b: LinhaAB) => b.leads - a.leads
  return { periodo: p, porConjunto: [...conjuntos.values()].sort(ordem), porAnuncio: [...anuncios.values()].sort(ordem), semAnuncio }
}
