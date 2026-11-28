import { NextRequest, NextResponse } from "next/server"
import { assinarState, validarState, urlLogin, trocarCodePorTokenLongo, inscreverWebhook } from "@/app/lib/instagram"
import { gravarConexao, nomeDaConta, statusConexao } from "@/app/lib/instagramServidor"

// Login do Instagram (Instagram API with Instagram Login). Rota atrás do login do sistema (proxy.ts).
// GET sem parâmetros: manda para o Instagram com o state assinado. GET com code: callback (code → token curto → longo).
// POST: situação da conexão (nunca devolve o token).
const volta = (req: NextRequest, resultado: string) => NextResponse.redirect(new URL(`/?instagram=${resultado}`, req.url))

export async function GET(req: NextRequest) {
  const appId = process.env.INSTAGRAM_APP_ID, appSecret = process.env.INSTAGRAM_APP_SECRET
  if (!appId || !appSecret) return NextResponse.json({ erro: "INSTAGRAM_APP_ID e INSTAGRAM_APP_SECRET não configurados." }, { status: 503 })
  const redirectUri = `${new URL(req.url).origin}/api/social/oauth`
  const p = req.nextUrl.searchParams

  if (!p.has("code") && !p.has("error")) return NextResponse.redirect(urlLogin(appId, redirectUri, assinarState(appSecret)))

  if (!validarState(appSecret, p.get("state"))) return volta(req, "state_invalido")
  if (p.has("error") || !p.get("code")) return volta(req, "negado")
  const code = (p.get("code") ?? "").replace(/#_$/, "")   // o Instagram pode acrescentar "#_" ao code

  const r = await trocarCodePorTokenLongo({ appId, appSecret, redirectUri, code })
  if (!r.ok) return volta(req, "falhou")
  const conta = await nomeDaConta(r.token)
  const userId = conta.userId ?? r.userId
  const webhook = await inscreverWebhook(userId, r.token)   // falha só é registrada, não quebra o login
  if (!webhook.ok) console.warn("[instagram] assinatura do webhook falhou:", webhook.erro)
  await gravarConexao({ token: r.token, expiraEm: r.expiraEm, userId, username: conta.username, webhook })
  return volta(req, "conectado")
}

export async function POST() {
  return NextResponse.json({ ...(await statusConexao()), configurado: !!(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET) })
}
