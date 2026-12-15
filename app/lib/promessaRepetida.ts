// Promessa repetida do Atendente (#381): "vou ver o melhor caminho e já te falo" dita uma vez e nunca cumprida não pode
// ser dita de novo. Caso real 14-15/12 (lead ...7476, 500 caixas): a promessa saiu duas vezes sem preço no meio.
// Módulo puro (sem banco, sem envio): quem chama grava o passo "orcar" e troca a resposta.

type Msg = { from_me: boolean; corpo: string | null }

// "já te falo", "vou ver", "te retorno", "tô vendo o melhor caminho"... (promessa de voltar, sem entregar nada)
const PROMESSA_DE_VOLTAR = new RegExp([
  String.raw`\bj[aá] te (falo|aviso|retorno|respondo|digo|conto)\b`,
  String.raw`\bte (retorno|aviso|falo|respondo)\b`,
  String.raw`\bvou (ver|verificar|checar|consultar|avaliar|olhar|analisar)\b`,
  String.raw`\b(t[oô]|estou|to) (vendo|verificando|checando|analisando|avaliando)\b`,
  String.raw`\b(volto|retorno) (j[aá]|logo|em breve|com)\b`,
  String.raw`\bmelhor caminho\b`,
].join("|"), "i")
export const prometeVoltar = (t: string) => PROMESSA_DE_VOLTAR.test(t ?? "")

// Preço entregue: valor em reais ou link de pedido do Digital
const TEM_PRECO = /R\$\s*\d|\/d\/DIG-\d+/i

// A última mensagem nossa prometeu voltar e não trouxe preço
export function jaPrometeuSemPreco(mensagens: Msg[]): boolean {
  const ultima = [...mensagens].reverse().find(m => m.from_me && m.corpo)
  return !!ultima?.corpo && prometeVoltar(ultima.corpo) && !TEM_PRECO.test(ultima.corpo)
}

// Faixa em que o Digital não orça (201 a 999): fica com o Felipe
export const foraDoMotorDigital = (q: number | null | undefined) => typeof q === "number" && q >= 201 && q <= 999

// Fora da faixa: uma frase curta, primeira pessoa, sem prometer horário nem citar equipe ou o Felipe (texto final passa pelo Felipe)
export const TEXTO_SEM_PROMESSA = "Esse aqui eu preciso ver com calma pra te passar certinho."
// Faixa 201-999: oferece as duas opções que existem (Digital até 200, Offset a partir de 1.000)
export const TEXTO_FAIXA_201_999 = "Pra essa quantidade eu tenho dois caminhos: até 200 unidades no Digital, com o preço na hora quando a cotação fecha, ou a partir de 1.000 unidades no Offset. Qual dos dois faz mais sentido pra você?"

export type DecisaoPromessa = { reescrever: false } | { reescrever: true; resposta: string; nota: string }

// Chamado com a resposta que a IA montou. Repetiu a promessa: resposta curta e honesta + conversa marcada como "orcar".
export function decidirPromessaRepetida(o: { resposta: string; mensagens: Msg[]; quantidade?: number | null; resumo?: string | null }): DecisaoPromessa {
  if (!o.resposta || !prometeVoltar(o.resposta) || TEM_PRECO.test(o.resposta)) return { reescrever: false }
  if (!jaPrometeuSemPreco(o.mensagens)) return { reescrever: false }
  const partes = [typeof o.quantidade === "number" ? `${o.quantidade.toLocaleString("pt-BR")} un` : "", foraDoMotorDigital(o.quantidade) ? "faixa 201-999" : "", o.resumo ?? ""].filter(Boolean)
  return { reescrever: true, resposta: foraDoMotorDigital(o.quantidade) ? TEXTO_FAIXA_201_999 : TEXTO_SEM_PROMESSA, nota: (partes.join(" · ") || "prometeu voltar e não orçou").slice(0, 120) }
}
