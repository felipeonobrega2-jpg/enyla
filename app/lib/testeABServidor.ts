// Leitura do teste A/B (por conjunto e por anúncio) para o detalhe de marketing da porta. Só leitura.
// Período: ?de=AAAA-MM-DD&ate=AAAA-MM-DD (padrão: últimos 7 dias).
import { lerConfigLinha } from "./configAtomica"
import { diaSP, somarDias, type Periodo } from "./marketing"
import { funilPorConjuntoEAnuncio } from "./funilTesteAB"

const DIA = /^\d{4}-\d{2}-\d{2}$/

export function periodoDaConsulta(q: URLSearchParams, hoje = diaSP(new Date())): Periodo {
  const ate = q.get("ate") ?? "", de = q.get("de") ?? ""
  const fim = DIA.test(ate) ? ate : hoje
  const ini = DIA.test(de) ? de : somarDias(fim, -6)
  return ini <= fim ? { de: ini, ate: fim } : { de: fim, ate: ini }
}

export async function testeABParaLeitura(q: URLSearchParams) {
  try {
    const { leadsDoAnuncio } = await import("./marketingServidor")
    const { data } = await lerConfigLinha()
    const leads = await leadsDoAnuncio((data?.data ?? {}) as Parameters<typeof leadsDoAnuncio>[0])
    return funilPorConjuntoEAnuncio(leads, periodoDaConsulta(q))
  } catch (e) {
    console.error("[teste A/B]", e)
    return { erro: "Não consegui montar a contagem por conjunto e anúncio agora." }
  }
}
