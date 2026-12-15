// Promessa repetida (issue #381, caso 5521966627476: "vou ver o melhor caminho pras 500 e já te falo" duas vezes, sem entregar).
// Parte pura: não lê banco, não chama a IA e não envia nada. O Atendente não repete "vou ver / já te falo" quando a nossa
// última promessa de retorno ficou sem preço; no lugar dela vai uma frase honesta (ou as duas opções da faixa 201–999).

export type MsgPromessa = { from_me: boolean; corpo?: string | null; tipo?: string | null }

// Promessa de voltar com resposta/preço/caminho
export const PROMETE_VOLTAR = /j[áa] te (falo|retorno|aviso|respondo|passo|mando|digo)|\bte (retorno|respondo|aviso)\b|\bvou (ver|verificar|checar|consultar|analisar|olhar)\b|\bt[ôo] (vendo|olhando|verificando|analisando)\b|\bdeixa eu (ver|verificar|checar)\b|\bj[áa] volto\b|\bvolto (j[áa]|a falar|com)\b/i

// Houve preço (valor em reais, link de pedido ou documento) na mensagem?
const temPreco = (m: MsgPromessa) => /R\$\s*\d|\/d\/DIG-\d+/i.test(m.corpo ?? "") || /document/i.test(m.tipo ?? "")

// A última mensagem nossa que prometeu voltar ficou sem preço depois dela?
export function promessaSemRetorno(mensagens: MsgPromessa[]): boolean {
  const ultimas = mensagens.map((m, k) => ({ m, k })).filter(x => x.m.from_me)
  const ult = ultimas[ultimas.length - 1]
  if (!ult || !PROMETE_VOLTAR.test(ult.m.corpo ?? "")) return false
  return !mensagens.slice(ult.k + 1).some(x => x.from_me && temPreco(x))
}

// Faixa em que o Digital não orça (acima de 200) e o Offset ainda não vale (abaixo de 1.000)
export const faixaSemOrcamento = (q: number | null | undefined) => typeof q === "number" && q >= 201 && q <= 999

export const TEXTO_SEM_ORCAMENTO = "Esse pedido precisa de uma análise de orçamento que não consigo fechar por aqui. Já deixei registrado com os detalhes para a equipe."

export function textoFaixa(digital200?: string | null): string {
  const dig = digital200 ? `no Digital, até 200 unidades, 200 saem por R$ ${digital200}` : "no Digital, até 200 unidades"
  return `Nesse volume o unitário fica alto nos dois caminhos. Dá para reduzir e fazer ${dig}, ou aumentar para a partir de 1.000 no Offset, onde o custo dilui. Qual faz mais sentido para você?`
}

export type ResultadoPromessa = { resposta: string; reescrita: boolean; marcarOrcar: boolean; motivo: string | null }

// resposta: o texto que a IA gerou. Só age quando ele promete voltar E (a nossa promessa anterior ficou sem preço OU o
// volume está na faixa 201–999, onde não há o que orçar). Com preço/link na própria resposta, passa intacta.
export function travaPromessaRepetida(resposta: string, o: { mensagens: MsgPromessa[]; quantidade?: number | null; digital200?: string | null }): ResultadoPromessa {
  const intacta = { resposta, reescrita: false, marcarOrcar: false, motivo: null }
  if (!resposta.trim() || !PROMETE_VOLTAR.test(resposta) || temPreco({ from_me: true, corpo: resposta })) return intacta
  const faixa = faixaSemOrcamento(o.quantidade)
  const repetida = promessaSemRetorno(o.mensagens)
  if (!faixa && !repetida) return intacta
  return faixa
    ? { resposta: textoFaixa(o.digital200), reescrita: true, marcarOrcar: false, motivo: `faixa 201–999 (${o.quantidade}): oferece Digital até 200 ou Offset a partir de 1.000, sem promessa` }
    : { resposta: TEXTO_SEM_ORCAMENTO, reescrita: true, marcarOrcar: true, motivo: "promessa de retorno repetida sem preço: marcado para o Felipe orçar" }
}
