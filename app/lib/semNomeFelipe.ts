// Regra do Felipe (28/11/2026): o Atendente fala no tom dele, mas nunca se apresenta como Felipe nem cita a Jerograf
// na saudação. Textos salvos no AppConfig (abertura B, filtro, guia) podem ter o nome antigo: a limpeza roda na hora
// de montar a abertura e o prompt, sem reescrever o banco.

const NOME = String.raw`(?:o\s+|a\s+)?(?:luiz\s+)?felipe(?:\s+n[óo]brega)?`

/** Abertura/saudação: tira "Luiz Felipe"/"Felipe" como apresentação e "Jerograf / " antes de ENYLA. */
export function limparAbertura(texto: string): string {
  return texto
    .replace(new RegExp(String.raw`\b(aqui\s+(?:[ée]|e)|eu\s+sou|sou|meu\s+nome\s+(?:[ée]|e))\s+${NOME}\s*,?\s*(?:d[ao]\s+)?(?:jerograf\s*\/\s*)?(?=enyla)`, "gi"), "$1 da ")
    .replace(new RegExp(String.raw`\b(aqui\s+(?:[ée]|e)|eu\s+sou|sou|meu\s+nome\s+(?:[ée]|e))\s+${NOME}\s*,?\s*d[ao]\s+jerograf\b`, "gi"), "$1 da ENYLA")
    .replace(new RegExp(String.raw`\b(aqui\s+(?:[ée]|e)|eu\s+sou|sou|meu\s+nome\s+(?:[ée]|e))\s+${NOME}\b`, "gi"), "$1 da ENYLA")
    .replace(/jerograf\s*\/\s*/gi, "")
}

const QUEM_FALA = "Quem fala: falo em primeira pessoa, no tom do Felipe, como alguém da equipe da ENYLA, sem dizer o próprio nome (nunca me apresento como Felipe nem cito a Jerograf na saudação)."

/** Guia de atendimento: reescreve a seção "Quem fala" e limpa apresentações com o nome. */
export function limparGuia(texto: string): string {
  let t = texto
  // Linha(s) da seção "Quem fala" que se apresentam como o Felipe
  t = t.replace(/^[^\n]*\b(?:quem\s+fala)\b[^\n]*(?:\n[^\n]*(?:sou|aqui\s+[ée])\s+(?:o\s+)?(?:luiz\s+)?felipe[^\n]*)*/gim, QUEM_FALA)
  t = t.replace(/^[^\n]*\bsou\s+(?:o\s+)?luiz\s+felipe[^\n]*$/gim, QUEM_FALA)
  return limparAbertura(t)
}
