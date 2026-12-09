// A Anthropic recusa esquema de saída estruturada grande demais ("The compiled grammar is too large").
// O que mais pesa é texto que pode ser null (["string","null"]). Aqui o esquema enviado troca esses campos por
// texto simples (vazio = null) e, na volta, o vazio vira null de novo: o resto do sistema vê o mesmo formato.
type No = Record<string, unknown>
// As duas formas de "texto ou null": type ["string","null"] e anyOf [{ type: "string" }, { type: "null" }] (texto livre, sem enum)
const textoLivre = (x: unknown) => !!x && typeof x === "object" && (x as No).type === "string" && !(x as No).enum
const ehNulo = (x: unknown) => !!x && typeof x === "object" && (x as No).type === "null"
const textoOuNulo = (n: No) =>
  (Array.isArray(n.type) && n.type.length === 2 && n.type.includes("string") && n.type.includes("null") && !n.enum) ||
  (Array.isArray(n.anyOf) && n.anyOf.length === 2 && n.anyOf.some(textoLivre) && n.anyOf.some(ehNulo))
const AVISO = "Quando não houver, devolva \"\" (texto vazio)."

/** Esquema para mandar à API: texto-ou-null vira texto, com o aviso de que vazio quer dizer "não há". */
export function compactarEsquema<T>(esquema: T): T {
  const andar = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(andar)
    if (!n || typeof n !== "object") return n
    const o: No = {}
    for (const [k, v] of Object.entries(n as No)) o[k] = k === "enum" || k === "required" ? v : andar(v)
    if (textoOuNulo(n as No)) {
      delete o.anyOf
      o.type = "string"
      o.description = [(n as No).description, AVISO].filter(Boolean).join(" ")
    }
    return o
  }
  return andar(esquema) as T
}

/** Na resposta, o "" dos campos que no esquema original aceitam null volta a ser null. */
export function restaurarNulos<T>(esquema: unknown, valor: T): T {
  const andar = (e: unknown, v: unknown): unknown => {
    if (!e || typeof e !== "object") return v
    const n = e as No
    if (textoOuNulo(n)) return v === "" ? null : v
    if (Array.isArray(v) && n.items) return v.map(x => andar(n.items, x))
    if (v && typeof v === "object" && !Array.isArray(v) && n.properties) {
      const props = n.properties as Record<string, unknown>
      const o: No = { ...(v as No) }
      for (const k of Object.keys(o)) if (props[k]) o[k] = andar(props[k], o[k])
      return o
    }
    return v
  }
  return andar(esquema, valor) as T
}
