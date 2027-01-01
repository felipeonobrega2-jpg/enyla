// Click-to-WhatsApp: o referral que o WhatsApp manda na 1ª mensagem do lead (Evolution: contextInfo.externalAdReply;
// Cloud API: referral) é o dado exato do anúncio. Aqui só funções puras: extrair, resolver pela leitura da Meta
// (só leitura, já em metaAdsLeitura) e juntar no JSON `campanha` da conversa. Nada é escrito na Meta.

export type ReferralAnuncio = { adId: string; sourceUrl?: string; headline?: string; ctwaClid?: string; tipoMidia?: string }
export type AnuncioMeta = { id: string; nome?: unknown; conjuntoId?: unknown; campanhaId?: unknown }
export type ItemMeta = { id: string; nome?: unknown }
export type LeituraAnuncios = { campanhas?: ItemMeta[]; conjuntos?: ItemMeta[]; anuncios?: AnuncioMeta[] }
export type DadosAnuncio = { adId: string; adNome?: string; conjuntoId?: string; conjuntoNome?: string; campanhaId?: string; campanhaNome?: string }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null
const txt = (v: unknown): string | undefined => typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined
const primeiro = (...v: unknown[]) => v.map(txt).find(Boolean)

// mediaType do Baileys é número (1 imagem, 2 vídeo); o Cloud API manda "image"/"video"
const MIDIA: Record<string, string> = { "0": "nenhum", "1": "imagem", "2": "video", image: "imagem", video: "video" }

const CAMPOS_ANUNCIO = ["source_id", "sourceId", "source_url", "sourceUrl", "ctwa_clid", "ctwaClid", "headline", "title", "media_type", "mediaType"] as const

function pareceAnuncio(c: Obj) {
  return CAMPOS_ANUNCIO.some(k => c[k] != null)
}

function coletar(v: unknown, saida: Obj[], visto: Set<unknown>, profundidade: number) {
  if (profundidade > 8 || v == null || typeof v !== "object") return
  if (visto.has(v)) return
  visto.add(v)
  if (Array.isArray(v)) { for (const x of v) coletar(x, saida, visto, profundidade + 1); return }
  const o = v as Obj
  const referral = obj(o.referral); if (referral && pareceAnuncio(referral)) saida.push(referral)
  const ad = obj(o.externalAdReply); if (ad && pareceAnuncio(ad)) saida.push(ad)
  for (const x of Object.values(o)) coletar(x, saida, visto, profundidade + 1)
}

// Procura o referral em qualquer tipo de mensagem (texto, imagem, áudio...): contextInfo.externalAdReply ou referral
export function extrairReferral(data: unknown): ReferralAnuncio | null {
  const candidatos: Obj[] = []
  coletar(data, candidatos, new Set(), 0)
  for (const c of candidatos) {
    const adId = primeiro(c.source_id, c.sourceId)
    if (!adId) continue
    const midia = primeiro(c.media_type, c.mediaType)
    return {
      adId,
      sourceUrl: primeiro(c.source_url, c.sourceUrl),
      headline: primeiro(c.headline, c.title),
      ctwaClid: primeiro(c.ctwa_clid, c.ctwaClid),
      tipoMidia: midia ? (MIDIA[midia] ?? midia) : undefined,
    }
  }
  return null
}

// id do anúncio → anúncio, conjunto e campanha, pela leitura da Meta (null se a Meta não conhece o anúncio)
export function resolverAnuncio(adId: string, meta: LeituraAnuncios | null | undefined): DadosAnuncio | null {
  const ad = meta?.anuncios?.find(a => a.id === adId)
  if (!ad) return null
  const conjuntoId = txt(ad.conjuntoId), campanhaId = txt(ad.campanhaId)
  const conj = conjuntoId ? meta?.conjuntos?.find(c => c.id === conjuntoId) : undefined
  const camp = campanhaId ? meta?.campanhas?.find(c => c.id === campanhaId) : undefined
  return { adId, adNome: txt(ad.nome), conjuntoId, conjuntoNome: txt(conj?.nome), campanhaId, campanhaNome: txt(camp?.nome) }
}

// GET pontual /{adId} (só leitura), quando o anúncio não está nos 200 da leitura da porta
export function dadosDoAnuncioGraph(adId: string, j: Obj | null | undefined): DadosAnuncio | null {
  if (!j || j.error) return null
  const id = txt(j.id) ?? adId
  if (id !== adId && txt(j.id) !== adId) return null
  const adset = obj(j.adset), campaign = obj(j.campaign)
  return {
    adId,
    adNome: txt(j.name),
    conjuntoId: txt(j.adset_id) ?? txt(adset?.id),
    conjuntoNome: txt(adset?.name),
    campanhaId: txt(j.campaign_id) ?? txt(campaign?.id),
    campanhaNome: txt(campaign?.name),
  }
}

// Junta o referral (e o que a Meta resolveu) ao JSON `campanha` da conversa. Dado exato: provavel false.
// Mantém a entrada (data do 1º contato). Sem a Meta, grava só o referral e mantém a campanha inferida de antes.
export function origemComReferral(atual: Obj | null, ref: ReferralAnuncio, resolvido: DadosAnuncio | null, agora: string): Obj {
  const base: Obj = { ...(atual ?? {}), canal: "anuncio", entrada: atual?.entrada ?? agora }
  const out: Obj = { ...base, adId: ref.adId, referral: { sourceUrl: ref.sourceUrl, headline: ref.headline, ctwaClid: ref.ctwaClid, tipoMidia: ref.tipoMidia } }
  if (resolvido) {
    for (const k of ["adNome", "conjuntoId", "conjuntoNome", "campanhaId", "campanhaNome"] as const) if (resolvido[k]) out[k] = resolvido[k]
    if (resolvido.campanhaId) out.provavel = false
  }
  return out
}

// Origem já exata (veio do referral): a classificação do dia não pode sobrescrever
export const origemExata = (o: Obj | null | undefined) => !!o?.adId
