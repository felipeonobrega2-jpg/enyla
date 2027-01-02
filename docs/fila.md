# Fila de construção

Fila única, compartilhada entre o Diego (CTO, código construído pelo Claude Code via GitHub Action `@claude`) e o Felipe com o Claude Code. O trabalho entra por aqui. Quem não está nesta fila não começa.

## Regras

1. Quem pega um item marca o status **antes** de começar, neste arquivo, no mesmo pull request do trabalho. Os status são só estes: **livre**, **Diego**, **Claude Code**.
2. Cada item tem prioridade, se precisa do Aprovo do Felipe, e o link do pull request. Sem pull request aberto, o link fica vazio.
3. Um item por pull request. O pull request entra na main com o CI verde (testes e build). Não se commita direto na main.
4. Em conflito, o trabalho do Felipe com o Claude Code tem prioridade. O Diego larga o item, devolve o status para **Claude Code** e não mexe nos mesmos arquivos.
5. Item com **Aprovo: sim** não se constrói enquanto o Felipe não aprovar o que está escrito na seção do item. Construção automática (Aprovo: não) pode seguir, dentro do que a seção manda.
6. A decisão mais recente em [docs/decisoes.md](decisoes.md) vale mais que esta fila, se as duas discordarem.

## Tabela

| # | Item | Quem pediu | Prioridade | Prazo | Status | Aprovo | PR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | CI e coordenação | CTO | — | — | Diego | não | https://github.com/felipeonobrega2-jpg/enyla/pull/1 |
| 1 | Conexão com a Meta Ads | CMO | 1 | 30/11/2026 | livre | sim | |
| 2 | Detectar orçamento já enviado e lead perdido | CCO (aprovada) | 2 | 30/11/2026 | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/55 (na main) |
| 3 | Diretor aciona Atendente e Follow-up por lead | CCO (aprovada) | 3 | 11/12/2026 | Claude Code | sim | https://github.com/felipeonobrega2-jpg/enyla/pull/56 (aberto, esperando o Aprovo) |
| 4 | Status "aguardando pagamento" no pedido | COO (aprovada) | 4 (junto com o 5) | 11/12/2026 | Claude Code | sim | https://github.com/felipeonobrega2-jpg/enyla/pull/57 (na main) |
| 5 | Dispensar pendência com motivo | COO (aprovada) | 4 (junto com o 4) | 11/12/2026 | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/58 (na main) |
| 6 | Enviar pedido de ferramenta ao Claude Code | CTO | depois das 5 | depois do item 5 | livre | sim | |
| 7 | Integração com o Claude Code / vaga Desenvolvedor de ferramentas | CTO | depois das 5 | depois do item 5 | livre | sim | |
| 8 | Prospector de Parceiros (base, nota e funil) | operação | esta leva | — | Diego | aprovado 23/11/2026 22:27 | https://github.com/felipeonobrega2-jpg/enyla/pull/2 (na main) |
| 9 | Prospector: importador gratuito dos dados abertos de CNPJ | operação | esta leva | — | Diego | não | (PR do importador, issue #6) |
| 10 | Porta externa: ação gasto_fixo para o CFO | CFO | — | — | Claude Code | não | (PR da issue #10) |
| 11 | Porta externa: leitura ao vivo da Meta Ads para a CMO (`?o=meta_ads`) | CMO | — | — | Claude Code | liberado pelo Felipe em 24/11/2026 | https://github.com/felipeonobrega2-jpg/enyla/pull/25 |
| 12 | Porta externa: CMO liga, pausa e ajusta verba diária de campanha existente (`acao=meta_ads`) | CMO | — | — | Claude Code | liberado pelo Felipe em 24/11/2026 (7h33–7h34) | (PR da issue #29) |
| 13 | Prospector: envio automático (primeiro contato e lembrete) | operação | esta leva | — | Diego | sim (o Felipe aprova o merge; chave `prospector_envio_ativo` nasce desligada) | (PR da issue #11) |
| 14 | Porta externa: leitura financeira (`?o=financeiro`) para o CFO | CFO | — | — | Claude Code | não | (PR da issue #24) |
| 15 | Porta externa: verba do conjunto (ABO) na leitura e no ajuste (`acao=meta_ads`, `conjuntoId`) | CMO | — | — | Claude Code | liberado pelo Felipe em 24/11/2026 (mesmas regras por conjunto) | (PR da issue #32) |
| 16 | Porta externa: escrita financeira do CFO (`acao=lancamento`, `conciliacao`, `categoria`) | CFO | — | — | Claude Code | liberado pelo Felipe em 24/11/2026, 7h31 ("Libera para o Otávio") | (PR da issue #35) |
| 17 | Porta externa: leitura financeira ignora lançamentos estornados (`incluirEstornados`) | CFO | — | — | Claude Code | pedido do Felipe na issue #41 | (PR da issue #41) |
| 18 | Cadastro de parceiros: cenário-exemplo e preço de referência por serviço | Felipe | — | — | Claude Code | pedido pelo Felipe em 24/11/2026 | (PR da issue #36) |
| 19 | Porta externa: code 100 da Meta na escrita não vira "não achou" (`erroGraph`) | CMO | — | — | Claude Code | não (correção de erro) | (PR da issue #43) |
| 20 | Agente: segurar saudação automática do WhatsApp Business do lead e não contar como resposta | COO | — | — | Claude Code | aprovado pelo Felipe em 24/11/2026, 8:38 ("Aprovo as mudanças do Rafael") | https://github.com/felipeonobrega2-jpg/enyla/pull/54 |
| 21 | Referência interna da laminação fosca: R$ 450,00 | Felipe | — | — | Claude Code | não (o Felipe já confirmou o valor) | #63 (issue #62) |
| 22 | Correção: R$ 450 é do verniz UV total; laminação fosca volta a R$ 765,28 (regra do sistema) | Felipe | — | — | Claude Code | não (o Felipe corrigiu o destino do R$ 450; a fosca veio do cadastro e do motor) | (PR da issue #66) |
| 23 | Detectar orçamento enviado pelo Felipe e lead perdido com motivo (porta: `acao=lead`, CCO e COO). Follow-up só para leads que já são do agente | CCO | 2 | 30/11/2026 | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/55 (na main, b590a1f) |
| 24 | CCO e CMO acionam Atendente, Follow-up e Reativação por lead (só envia com o Aprovo) | CCO/CMO | 3 | 11/12/2026 | Claude Code | sim (esperando o Aprovo do Felipe) | https://github.com/felipeonobrega2-jpg/enyla/pull/56 (aberto) |
| 25 | Pedido "aguardando pagamento do cliente" (para o relógio de atraso; `acao=pedido`, COO e CFO) | COO | 4 | 11/12/2026 | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/57 (na main, 296d13d) |
| 26 | Dispensar pendência com motivo, sem apagar (`dispensar_pendencia` / `reabrir_pendencia`) | COO | 4 | 11/12/2026 | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/58 (na main, 3cf9093) |
| 27 | Meta Ads: aviso de campanha parada | CMO | — | — | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/59 (na main, 58c0574) |
| 28 | Porta externa: data de entrada em cada etapa da produção | COO | — | — | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/60 (na main, 95cc331) |
| 29 | Porta externa: funil e custo por MQL por campanha para a CMO | CMO | — | — | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/61 (na main, 88ad864) |
| 30 | Porta externa: diretor põe tarefa no "Depende de você" do Felipe (`acao=tarefa_felipe`) | CFO | — | — | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/65 (na main, 6311505) |
| 31 | Medidor de IA por tipo de token e origem | CTO (custo de IA) | esta leva | — | Diego | não | https://github.com/felipeonobrega2-jpg/enyla/pull/21 (na main) |
| 32 | Follow-up confere a cota da hora antes de chamar a IA | CTO (custo de IA) | esta leva | — | Diego | não | https://github.com/felipeonobrega2-jpg/enyla/pull/22 (na main) |
| 33 | WhatsApp: sugestão só ao clicar em "Gerar sugestão" | CTO (custo de IA) | esta leva | — | Diego | liberado pelo Felipe em 24/11/2026 | https://github.com/felipeonobrega2-jpg/enyla/pull/23 (na main) |
| 34 | Classificação inline só com mensagem nova do cliente (migração aditiva `classificacao_guardada` aplicada em produção em 24/11/2026) | CTO (custo de IA) | esta leva | — | Diego | não | https://github.com/felipeonobrega2-jpg/enyla/pull/28 (na main) |
| 35 | Script de comparação do classificador Opus × Sonnet × Haiku (só leitura, não executado) | CTO (custo de IA) | esta leva | — | Diego | não | https://github.com/felipeonobrega2-jpg/enyla/pull/30 (na main) |
| 36 | Script de comparação do follow-up Opus × Sonnet (só leitura, não executado) | CTO (custo de IA) | esta leva | — | Diego | liberado pelo Felipe em 24/11/2026 | https://github.com/felipeonobrega2-jpg/enyla/pull/37 (na main) |
| 37 | Prospector: importador não trava quando a BrasilAPI falha (grava com os dados do arquivo, `falhasCadastro`) | operação | — | — | Claude Code | não (correção de erro) | (PR da issue #88) |
| 38 | Atendente não responde sozinha a gráficas do Prospector | operação | — | — | Claude Code | não | (PR da issue #34) |
| 39 | Prospector: janela de envio 8h–20h (seg-sex), cron `0 11-22 * * 1-5` | Felipe (decisão 24/11/2026, 17:56) | — | — | Claude Code | não | (PR da issue #99) |
| 40 | Atendente: não dizer «segue o orçamento» sem link ou PDF real de proposta existente | Felipe | — | — | Claude Code | **NÃO JUNTAR sem o Aprovo do Felipe** (mexe na fala do Atendente com cliente) | (PR da issue #104) |
| 41 | Porta: ordem a lead sai direto pelo agente; cliente A/B/C e indefinido seguem no Aprovo; `cancelar_ordem`; nível na leitura (`?o=perto`, detalhe comercial) | Felipe (regra de 25/11/2026, 7h51, confirmada 8h10) | — | — | Claude Code | **NÃO JUNTAR sem revisão do CTO** (mexe na trava que protege os clientes A, B e C) | (PR da issue #108) |
| 42 | Prospector: e-mail sem teto diário; WhatsApp com teto de 10 por dia; limite técnico por execução; pausa e retry 429 na Resend | Felipe (decisão 25/11/2026, 8h28) | — | — | Claude Code | não | (PR da issue #112) |
| 43 | Kanban: X do card marca como Perdido (motivo obrigatório); excluir de verdade só no detalhe, admin, digitando o nome | Felipe | — | — | Claude Code | não | (PR da issue #218) |
| 43 | Atendente: aceitar caixa de medicamento e de qualquer marca; quem nunca comprou é lead (nível) | Felipe (decisão 25/11/2026, 8h29) | — | — | Claude Code | não (ordem do Felipe) | (PR da issue #114) |
| 67 | Porta externa: leitura `?o=facas` (modelos por chapa de cada faca salva, só leitura) | CCO | — | — | Claude Code | não | (PR da issue #117) |
| 66 | Facas salvas: campo `modelosPorChapa` (reusa cavidades e `encaixar`, máquina da Jerograf 48 × 45) | Felipe (regra de 25/11/2026, ~8h33) | — | — | Claude Code | não (mudança aditiva, sem tocar em preço) | (PR da issue #115) |
| 44 | Porta externa: leitura de parceiros (`?o=parceiros` e `?o=detalhe&area=parceiros`): cadastros de /parceiros e respostas do Prospector, só leitura, CCO e CMO | CCO | hoje | — | Claude Code | não | (PR da issue #144) |
| 45 | WhatsApp: busca acha "Alisson" em "Allison" (sem acento, sem letra dobrada, por telefone) e acha conversas antigas fora das 1.000 da lista | Felipe | — | — | Claude Code | não (correção de erro) | https://github.com/felipeonobrega2-jpg/enyla/pull/149 |
| 66 | Porta externa: paginar `?o=detalhe&area=comercial` (`pagina`, `jid`; não corta lead no meio) | CCO (pedido do Felipe) | — | — | Claude Code | não | (PR da issue #102) |
| 49 | Perfil diretor: login por usuário (admin/diretor), 7 interruptores de bloqueio desligados por padrão, auditoria (quem, quando, antes e depois) e tela de administração | Felipe (Aprovo 26/11/2026, 6h26 e 6h28) | — | — | Claude Code | **aprovado pelo Felipe** (cobre construir e juntar); migration aditiva `20261129_usuarios_acesso.sql` roda no SQL Editor | (PR da issue #214) |
| 50 | Acompanhamento Digital usa prazo e arte gravados (`gravar_digital`) e guarda todas as edições (`edicoesAcomp`) | Felipe | urgente | — | Claude Code | não | (PR da issue #230) |
| 69 | Prospector: biblioteca de textos com versões e registro da versão enviada a cada contato (teste A/B); texto padrão novo (sem «caixinhas/papel cartão»); `{nome}` só com nome de gente; porta `area=prospector_textos`, `guardar_texto_prospector`, `ativar_texto_prospector` | Felipe (CMO e copywriter) | — | — | Claude Code | não (não muda teto, janela, espaçamento, exclusão nem lembrete; versão nova nasce desligada) | (PR da issue #239) |
| 70 | Calendário: entregas, a receber, a pagar e fornecedores (mês e semana); depois link iCal para o Google e Google Agenda dentro | Felipe (30/11/2026) | — | — | Claude Code | não (pedido do Felipe) | (PR calendario) |
| 71 | Campanha digital v2: primeira mensagem só pergunta (quantidade e medida), sem orçamento/link; só lead novo (exclui os 160 da v1 e finais 0414/0141); medição de sinal pago por envio (`?o=campanha_digital`); nasce desligada até o dry-run | CCO (Bianca; Felipe aprovou 1/12 8h16) | urgente | teste de 7 dias | Diego | aprovado 1/12/2026 8h16 (pedido de C-level já vem aprovado, inclusive mensagem a cliente; regra salva 30/11) |
| 72 | Campanha digital v2: a rodada confere até 100 da fila (não só os 25 primeiros) quando o topo está barrado; travas do #307 e o filtro do #305 não mudam | CCO (seguiu o teste aprovado em 1/12 8h16) | urgente | hoje | Diego | aprovado 1/12/2026 8h16 (mesmo pedido; regra de 30/11) |
| 73 | Livro financeiro: ler `LancamentoFinanceiro` em páginas de 1.000 (`lerTodosLancamentos`); só leitura | Felipe (issue #320) | — | — | Claude Code | não (só leitura, sem mudança de regra) | (PR da issue #320) |
| 74 | Banco: extrato e saldo do Asaas na aba Banco (API do Asaas, só leitura; `ingerirAsaas`, vínculo por `paymentId`, taxas como sugestão) | Felipe (issue #323) | — | — | Claude Code | não (pedido do Felipe; só leitura do Asaas) | (PR da issue #323) |
| 51 | Porta externa: `acao=importar_prospectos` e ordem direta a gráfica do Prospector, sem Aprovo, só 8h–20h e fora da exclusão (regra do Felipe de 26/11/2026, 9h44; 1º PR da issue #242; verificar_whatsapp, responder_prospecto e decidir_cadastro_parceiro vêm depois) | CCO | urgente | — | Claude Code | não | (PR da issue #242) |
| 54 | Chave `aprovoObrigatorio` (padrão false): sem o Aprovo, a mensagem sai direto pelo funcionário, com as travas, conferência do a receber ao centavo e histórico (`aprovoDesligadoLog`) | Felipe (ordem de 26/11/2026, 9h44) | urgente | — | Claude Code | não (ordem do Felipe) | (PR da issue #244) |
| 52 | `/parceiros`: nova capa da rede de gráficas parceiras, sem "embalagem" nos textos (só texto) | Felipe | — | — | Claude Code | não (só texto) | (PR da issue #241) |
| 53 | Atendente responde sozinho, pela IA, as gráficas do Prospector (modo parceiro: sem orçamento, link `app.enyla.com.br/parceiros`, 3 perguntas sem resposta oficial vão ao Felipe, opt-out); troca o item 38 | Felipe (ordem de 26/11/2026: "tem que ser tudo automático") | urgente | — | Claude Code | não (CI e preview verdes, o Felipe junta) | (PR da issue #242, parte do Atendente) |
| 54 | `/parceiros`: aceite obrigatório dos Termos de Parceria (versão 0.3, RASCUNHO, tabela `termos_parceria`), página `/parceiros/termos`, aceite por token para quem já cadastrou. Só exibe e grava; sem cobrança, desconto ou multa | Felipe | depois das #242 e #245 | — | Claude Code | não (texto final entra como nova versão no registro) | (PR da issue #256) |
| 55 | Prospector: "Abriram" deixa de ficar zerado sem o webhook da Resend: pixel próprio de abertura no e-mail (`/api/prospector/o/[token]`) e aviso no painel quando falta `RESEND_WEBHOOK_SECRET`. Sem mexer na Resend nem na Vercel | Felipe | — | — | Claude Code | não | (PR da issue #212, comentário de 26/11/2026) |
| 56 | A receber: mesmo total na porta (`?o=financeiro&parte=receber`) e na tela inicial, com os três números (pedidos sem comissão, comissão pendente, total) numa função só. Só leitura | Felipe | — | — | Claude Code | não | (PR da issue #220) |
| 75 | Banco: botão «Atualizar extrato» (resync da Openi, novas por conta, sem exigir Pluggy) e `acao=sincronizar_banco` na porta (CFO; 1 a cada 5 min e 20 por dia, gravado no banco, dividido com o botão) | CFO (pedido do Felipe, issue #327; pedido de C-level já vem aprovado) | — | — | Claude Code | não | (PR da issue #327) |
| 76 | Banco: recebimento de cliente com regra aprendida não pula a conciliação do pedido (etapa 4 antes da 3 nas entradas; refaz sugestões "criar" de regra) | Felipe (issue #359) | — | — | Claude Code | não | (PR da issue #359) |
| 77 | Atendente e Vigia (Retomada, Ninguém sem resposta) respondem lead 24 h x 7 dias; produto que não fazemos (sacola, saco de lixo) recebe resposta curta; Follow-up segue 8h–20h; travas iguais. Item 5 (conversa viva): MQL, "precisa de você" e preço de Offset avisam o Felipe mas não calam a IA (desconto, reclamação, 24h do Felipe e travas firmes seguem). Desfazer: `agenteAuto.janelaLeads = true` / `agenteAuto.conversaViva = false` ou revert | Felipe (ordem de 15/12/2026, 9h08, issue #385) | urgente | — | Claude Code | não (ordem do Felipe) | (PR da issue #385) |

Os prazos dos itens 3, 4 e 5 vêm da decisão de 23/11/2026: as cinco ferramentas da diretoria até 11/12/2026. Os itens 1 e 2 vencem antes, em 30/11/2026.

## 0. CI e coordenação

**Status:** Diego. **Aprovo:** aprovado pelo Felipe em 23/11/2026 22:27 (ver `docs/decisoes.md`). **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/1

**O que já existe.** O `package.json` tem `lint` (`eslint`), `test` (`vitest run`) e `build` (`vitest run && next build`). Há 98 arquivos em `tests/`. Não há script de typecheck. O build não depende de variável de ambiente: o cliente do Supabase em `app/lib/supabase.ts` só é criado no primeiro uso.

**O que falta.** Nada além deste pull request: o workflow em `.github/workflows/ci.yml`, esta fila, `docs/decisoes.md` e a seção de coordenação no `CLAUDE.md`.

**Critério de aceite.** O check de CI deste pull request fica verde. O lint roda e não bloqueia, porque a main já falha nele por erros anteriores. Testes e build passam. Nenhum código de produto, dado, chave, segredo, variável de ambiente ou configuração de deploy muda.

**Como testar.** No pull request, o job "Lint, testes e build" termina verde. No computador: `npm ci`, `npm test` e `npm run build`. O `npm run lint` hoje termina com erro; isso é o comportamento antigo, e o CI deixa esse passo passar.

## 1. Conexão com a Meta Ads

**Status:** livre. **Aprovo:** sim. **PR:** vazio. Pedido do CMO. Prioridade 1. Prazo 30/11/2026.

O Aprovo ainda espera a aprovação na tela e o acesso da conta de anúncios. Sem isso, não se constrói.

**O que já existe.** A tela Campanhas (`app/components/MetaAdsView.tsx`, aba `meta`) mostra as campanhas. `app/lib/gastos.ts` acompanha o gasto de anúncios da conta (saldo, média e alerta de saldo baixo). `app/lib/metaSaldo.ts` lê o saldo e avisa quando a conta está parada ou o saldo acaba (menos de 2 dias ou menos de R$ 100). A rotina do token da Meta roda às 8h (Brasília): `vercel.json` chama `/api/meta/cron-refresh` às 11h UTC. O retorno por campanha (`app/lib/retornoCampanhas.ts`) junta cliente, venda e margem. Nada disso avisa quando uma campanha específica para de gastar.

**O que falta.** Aviso quando uma campanha específica para de gastar. Não recarrega nada: não adiciona saldo, não mexe em verba, não publica e não altera campanha.

**Critério de aceite.** Com uma campanha que gastava e passou a gastar zero, o sistema avisa qual campanha parou. O saldo da conta e as campanhas continuam iguais ao que estavam. Sem o Aprovo do Felipe (tela e acesso da conta), o item permanece livre.

**Como testar.** Caso real, antes de liberar: uma campanha ativa que para de gastar aparece no aviso, com o nome dela. Uma campanha que segue gastando não entra no aviso. Conferir na tela Campanhas que nenhum valor foi recarregado. Os testes atuais de saldo (`tests/metaSaldo.test.ts`, `tests/gastos.test.ts`) continuam passando.

## 2. Detectar orçamento já enviado e lead perdido

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/55 (na main). Pedido do CCO, já aprovada. Prioridade 2. Prazo 30/11/2026. Construção automática.

**O que já existe.** O funil do WhatsApp (`app/lib/funilWhatsapp.ts`) marca "Orçamento enviado" quando o cliente ligado tem orçamento aberto no sistema (coluna 0) e "Perdido" depois de 14 dias sem o cliente falar, ou à mão. `app/lib/metaMql.ts` pergunta se o MQL recebeu PDF, preço no texto ou orçamento no sistema (`estadoDoMql`). Isso não lê o histórico para cravar que foi o Felipe quem orçou, nem passa o lead ao Follow-up, nem grava perdido com motivo.

**O que falta.** Ler o histórico do WhatsApp e marcar "orçado pelo Felipe" quando ele mandou preço ou PDF. Passar esse lead ao Follow-up. Marcar "perdido com motivo" sem apagar o lead. Não envia mensagem.

**Critério de aceite.** Conversa em que o Felipe mandou preço ou PDF fica "orçado pelo Felipe" e entra no Follow-up. Conversa perdida ganha motivo e o lead continua no sistema, com o histórico. Nenhuma mensagem sai para o cliente.

**Como testar.** Caso real, antes de liberar: uma conversa em que o Felipe já mandou PDF ou preço (R$) é marcada sem ninguém digitar. Uma conversa só com orçamento aberto no sistema continua no funil como hoje. Um lead marcado perdido com motivo ainda aparece na busca e o histórico do WhatsApp segue lá. `tests/funilWhatsapp.test.ts` e `tests/metaMql.test.ts` continuam passando, mais o teste novo desta regra.

## 3. Diretor aciona Atendente e Follow-up por lead

**Status:** Claude Code. **Aprovo:** sim. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/56 (aberto, esperando o Aprovo). Pedido do CCO, já aprovada. Prioridade 3. Prazo 11/12/2026.

Precisa do Aprovo porque manda mensagem a cliente. A mensagem só sai com o Aprovo do Felipe, no molde de `ordenar_funcionario`.

**O que já existe.** `ordenar_funcionario` (`app/lib/conversaDiretor.ts`, `app/lib/funcionariosServidor.ts`) faz o funcionário escrever a mensagem de um cliente. Ela fica com status "aguardando" e só segue depois do Aprovo. Hoje os funcionários contratados para isso são Pós-venda (`posvenda`) e Cobrança (`cobranca`), em `app/lib/rh.ts`. O Atendente (`app/lib/atendenteServidor.ts`) e o Follow-up (rotina `followup` em `app/lib/agendador.ts`) existem, mas o diretor não os aciona por lead por essa porta.

**O que falta.** O diretor poder acionar o Atendente e o Follow-up para um lead, do mesmo jeito: a mensagem é escrita e espera o Aprovo. Sem Aprovo, não envia.

**Critério de aceite.** Uma ordem do diretor para o Atendente ou para o Follow-up, em um lead, gera a mensagem e para no Aprovo. Nada é enviado ao WhatsApp do cliente antes do Aprovo. Pós-venda e Cobrança continuam como já estão.

**Como testar.** Caso real, antes de liberar: o diretor pede o Follow-up de um lead conhecido. A mensagem aparece para o Felipe aprovar e o cliente não recebe nada enquanto o Aprovo não acontece. Repetir com o Atendente. Recusar o Aprovo não envia.

## 4. Status "aguardando pagamento" no pedido

**Status:** Claude Code. **Aprovo:** sim. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/57 (na main). Pedido do COO, já aprovada. Prioridade 4, junto com o item 5. Prazo 11/12/2026.

Precisa do Aprovo porque o critério de atraso fica ligado a pagamento.

**O que já existe.** Na expedição, o texto do prazo já diz "pronto · aguardando pagamento" quando ainda há valor a receber (`prazoDoPedido` em `app/lib/pendencias.ts`). Isso é rótulo de tela, não um status do pedido. O relógio de atraso segue, e o Vigia (`app/lib/vigiaServidor.ts`, a cada 5 minutos) não é silenciado por esse texto.

**O que falta.** Um status "aguardando pagamento" no pedido. Enquanto estiver marcado, o relógio de atraso para e o Vigia fica em silêncio para esse pedido. Não é baixa de cobrança: não quita, não apaga lançamento e não mexe no valor a receber.

**Critério de aceite.** Pedido marcado não conta como atrasado e o Vigia não cobra nem avisa por causa dele. Ao desmarcar, o relógio volta. O financeiro do pedido permanece igual.

**Como testar.** Caso real, antes de liberar: marcar um pedido que estaria atrasado. Ele sai da lista de atraso e o Vigia não fala dele. O valor a receber e os lançamentos continuam os mesmos. Desmarcar devolve o pedido ao relógio. Só construir depois do Aprovo do critério.

## 5. Dispensar pendência com motivo

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/58 (na main). Pedido do COO, já aprovada. Prioridade 4, junto com o item 4. Prazo 11/12/2026. Construção automática.

**O que já existe.** `/api/perto` aceita `acao: "dispensar"` (`app/api/perto/route.ts`). Isso tira uma sugestão da lista "Perto de você" e não volta a sugerir aquele contato. É outra lista. Não dispensa pendência de decisão nem do Vigia, e não pede motivo.

**O que falta.** Dispensar uma pendência de decisão ou do Vigia com motivo registrado. O histórico fica. A pendência não volta a aparecer.

**Critério de aceite.** A pendência some da lista aberta, o motivo fica gravado junto do histórico, e uma nova rodada do Vigia não a recoloca. Nada é apagado.

**Como testar.** Caso real, antes de liberar: dispensar uma pendência com um motivo escrito. Ela não está mais na lista. O motivo aparece no histórico. Rodar o Vigia de novo (ou esperar a rodada) e confirmar que ela não voltou. A lista "Perto de você" não muda. `tests/perto.test.ts` continua passando.

## 6. Enviar pedido de ferramenta ao Claude Code

**Status:** livre. **Aprovo:** sim. **PR:** vazio. Pedido do CTO. Prioridade: depois dos itens 1 a 5.

Precisa do Aprovo por causa dos acessos.

**O que já existe.** O diretor pede ferramenta com `pedir_ferramenta` (nome, para quê, motivo). O pedido entra na lista do CTO e espera o Felipe aprovar (`app/lib/conversaDiretor.ts`). Não há envio desse pedido ao Claude Code.

**O que falta.** Levar o pedido já aprovado ao Claude Code, para ele construir. Sem o Aprovo dos acessos, não se conecta nada.

**Critério de aceite.** Um pedido de ferramenta aprovado pelo Felipe chega ao Claude Code com nome, para quê e motivo. Pedido ainda não aprovado não sai. Nenhuma chave nova é criada neste item sem o Aprovo.

**Como testar.** Caso real, antes de liberar: um pedido aprovado aparece para o Claude Code abrir o trabalho na fila. Um pedido só "pedida" não aparece. Conferir que nenhum acesso foi gravado no repositório.

## 7. Integração com o Claude Code / vaga Desenvolvedor de ferramentas

**Status:** livre. **Aprovo:** sim. **PR:** vazio. Pedido do CTO. Prioridade: depois dos itens 1 a 5.

Precisa do Aprovo por causa de chaves, acessos e da contratação.

**O que já existe.** `pedir_contratacao` manda o RH desenhar a vaga e espera o Felipe contratar (`app/lib/rh.ts`, `app/lib/rhServidor.ts`). A coordenação deste repositório está em `docs/fila.md`, `docs/decisoes.md` e `CLAUDE.md`. Não existe a vaga "Desenvolvedor de ferramentas" nem a integração que a coloca para trabalhar com o Claude Code.

**O que falta.** A integração e a vaga. Contratação e chaves só com o Aprovo do Felipe.

**Critério de aceite.** A vaga existe no quadro só depois que o Felipe contratar. O desenvolvedor de ferramentas entra pelo mesmo caminho do Claude Code (fila, decisões, pull request, CI). Nenhuma chave fica no repositório.

**Como testar.** Caso real, antes de liberar: com a vaga ainda não contratada, ninguém executa por ela. Depois do Aprovo e da contratação, um item da fila pode ser marcado **Claude Code** e sair em pull request com o CI verde, sem chave commitada.

## 8. Prospector de Parceiros (base, nota e funil)

**Status:** Diego. **Aprovo:** aprovado pelo Felipe em 23/11/2026 22:27 (ver `docs/decisoes.md`). **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/2. Pedido da operação. Esta leva. Não entra na frente dos itens 1 a 7: é outra frente, e não manda mensagem, não mexe em cobrança, não apaga dado e não cria chave.

**O que já existe.** O cadastro público em `/parceiros` e a aprovação na tela Fornecedores (`CadastrosParceirosCard`). A aprovação continua com o Felipe, do jeito que está.

**O que falta neste item.** A tabela `prospectos_parceiros`, a nota de 0 a 100, o mapeamento de CNAE e o bloco só leitura na tela Fornecedores. O desenho completo, inclusive o que fica para depois, está em `docs/prospector.md`. A coleta dos dados abertos da Receita é o item 9. A abordagem (e-mail e WhatsApp) não é este item. A abordagem precisa de Aprovo do Felipe e não se constrói aqui.

**Critério de aceite.** A migração só cria a tabela nova. A nota, o CNAE, a distância e o funil têm teste. A tela mostra a contagem e as qualificadas, sem botão de envio. Cadastro em `/parceiros` com o mesmo CNPJ só registra no histórico do prospecto (`cadastro recebido (aguardando aprovação do Felipe)`); a etapa vai para `cadastrou` quando o Felipe aprova o cadastro, sem mudar o resto do cadastro. Quem marcou "não quero receber" não volta.

**Como testar.** `npm test` cobre `tests/prospector.test.ts`. Na tela Fornecedores, o bloco aparece embaixo dos cadastros. Sem a tabela no Supabase, o bloco pede para rodar o SQL e a aprovação de parceiro segue igual.

## 9. Prospector: importador gratuito dos dados abertos de CNPJ

**Status:** Diego. **Aprovo:** não (só lê dados públicos e grava na tabela que já existe em produção, com RLS e zero linhas). **PR:** o PR desta issue (#6). Não junta sozinho.

**O que já existe.** A tabela `prospectos_parceiros` (já criada em produção), `notaDoProspect` e `CNAES_PROSPECTO` em `app/lib/prospector.ts`.

**O que entra.** Importador em fluxo dos dados abertos da Receita, UF = SP, situação ativa e os CNAEs da tabela, com cursor e teto por execução. Rota `/api/prospector/importar` com a autenticação dos outros crons. Detalhes em `docs/prospector.md`.

**Critério de aceite.** Idempotente por CNPJ. Não reabre `descartado` nem `opt_out`, não volta etapa, não apaga. Nenhuma mensagem sai. Sem secret novo. A importação não é disparada em produção por este PR.

**Como testar.** `npm test` cobre `tests/prospectorImportador.test.ts`. Depois do merge, chamar a rota uma vez com o Bearer do `CRON_SECRET` e conferir as linhas em `prospectos_parceiros`.

## 11. Porta externa: leitura ao vivo da Meta Ads

**Status:** Claude Code. **Aprovo:** o Felipe liberou a Lívia (CMO) em 24/11/2026. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/25

`GET /api/externo?o=meta_ads`, só com a chave da CMO (as outras recebem 403). Só leitura na Graph API: conta, campanhas, conjuntos e anúncios, hoje/7/30 dias, cache de 3 minutos. Não liga, não pausa, não ajusta verba. Não entrega o aviso de campanha parada: o item 1 continua livre.

## 12. Porta externa: escrita limitada da CMO na Meta Ads

**Status:** Claude Code. **Aprovo:** o Felipe liberou a Lívia (CMO) em 24/11/2026, 7h33–7h34. **PR:** o PR da issue #29. Não junta sozinho.

`POST /api/externo` com `{ acao: "meta_ads", operacao: "ligar" | "pausar" | "ajustar_verba", campanhaId, verbaDiaria }`, só com a chave da CMO (as outras recebem 403). Só campanha que já existe na conta configurada. Mudança de verba de no máximo 20% sobre a atual e nunca acima de R$ 200 por campanha: fora disso, 400 e nada muda (não corta). Cada ação e cada recusa fica em `dados_sistema` (coleção `metaAdsAcoes`) com diretor, hora, antes e depois. Criar campanha, conjunto ou anúncio e publicar continuam com o Felipe. Não entrega o aviso de campanha parada (item 1).

## 13. Prospector: envio automático (primeiro contato e lembrete)

**Status:** Diego (no mesmo PR da issue #11). **Aprovo:** o Felipe aprova o merge; o texto já está aprovado. **PR:** (PR da issue #11)

**O que entra.** Qualificação, primeiro contato e um lembrete por WhatsApp (Evolution) e e-mail (Resend), rota `/api/prospector/enviar`, cron `0 11-22 * * 1-5`, migração aditiva das etapas `respondeu` e `encerrado_sem_resposta`. Detalhes e textos finais em [docs/prospector.md](prospector.md).

**Regras.** Até 10 primeiros contatos por dia, segunda a sexta, 8h–20h America (decisão de 24/11/2026)/Sao_Paulo (a rota recusa fora disso). Lembrete único 3 dias depois; depois encerra. Resposta para a cadência; recusa vira `opt_out`. Nenhuma resposta automática nova.

**Chave.** `prospector_envio_ativo` nasce desligada e este PR não a liga. Antes de ligar: rodar a migração no Supabase e conferir o Gmail do Felipe (resposta de e-mail não é lida pelo sistema).

## 14. Porta externa: leitura financeira para o CFO

**Status:** Claude Code. **PR:** o PR da issue #24. Não junta sozinho.

`GET /api/externo?o=financeiro`, só com a chave do CFO (as outras recebem 403). Só leitura: receber, pagar, banco, saldos, gastos, margem e depende. Sem `contraparte_doc` nem `bruto`, e sem dados pessoais de cliente além de nome e valor. Não escreve nada financeiro; a ação `gasto_fixo` segue como está.

## 15. Porta externa: verba do conjunto (ABO) na leitura e no ajuste

**Status:** Claude Code. **Aprovo:** o Felipe liberou ligar, pausar e ajustar verba de campanha existente em 24/11/2026; as mesmas regras valem por conjunto. **PR:** o PR da issue #32. Não junta sozinho.

Os `conjuntos` de `GET ?o=meta_ads` passam a trazer `verbaDiaria` e `verbaTotal` em reais (ou `null`, em CBO). `POST acao=meta_ads` aceita `conjuntoId` no lugar de `campanhaId` (nunca os dois) para ligar, pausar e ajustar a verba diária do conjunto: no máximo 20% e teto de R$ 200 por conjunto (recusa, não corta). Conjunto CBO em `ajustar_verba`: 400, a verba está na campanha, use `campanhaId`. Registro em `metaAdsAcoes` com `conjuntoId` e `conjuntoNome`. Não cria nada e não entrega o aviso de campanha parada (item 1).

## 16. Porta externa: escrita financeira para o CFO

**Status:** Claude Code. **Aprovo:** o Felipe liberou em 24/11/2026, 7h31 ("Libera para o Otávio"). **PR:** o PR da issue #35. Não junta sozinho.

`POST /api/externo` com `acao` = `lancamento` (criar, editar, desativar, estornar; inclui contas a pagar), `conciliacao` (vincular, vincularVarios, atualizar, criar, ignorar e um desfazer lógico) ou `categoria` (criar, editar, desativar; `ativa?: boolean` em `CategoriaFinanceira`), só com a chave do CFO (as outras recebem 403). Cada sucesso grava a conversa e `alteradoPor:"cfo"`/`alteradoEm`.

**Não faz.** Não paga nem cobra, não muda preço, não mexe em chaves, não apaga nada de vez: desativar/estornar marcam `estornadoEm`/`estornadoPor`, e o `desfazer` da conciliação estorna os lançamentos criados em vez de apagá-los (o `desfazer` de `aplicar()` não é exposto). Sem `contraparte_doc` nem `bruto` na resposta.

**Migração (só depois do merge, aditiva).** `supabase/migrations/20261126_lancamento_estorno.sql` acrescenta `estornadoEm` e `estornadoPor` em `LancamentoFinanceiro`. Enquanto não rodar, o estorno grava só a marca em `obs`. A leitura financeira ainda não filtra lançamentos estornados: item a combinar.

## 17. Porta externa: leitura financeira ignora lançamentos estornados

**Status:** Claude Code. **PR:** o PR da issue #41. Não junta sozinho. Sem migração nova (a `20261126_lancamento_estorno.sql` já rodou em 24/11/2026, 8h37).

`GET ?o=financeiro` passa a excluir lançamentos com `estornadoEm` preenchido (desativados e estornados) de resumo, `receber`, `pagar`, `gastos` e `margem`. `&incluirEstornados=1|true|sim` traz todos de volta; outro valor dá 400. A resposta traz `incluirEstornados`. `banco`, `saldos` e `depende` não mudam. A escrita (`estornarLogico`) já grava `estornadoEm`/`estornadoPor` e `obs`, com fallback só em `obs`; `LancamentoFinanceiro` ganhou os dois campos opcionais. Não mexe em chaves nem em pagamento/cobrança.

## 18. Cadastro de parceiros: cenário-exemplo e preço de referência por serviço

**Status:** Claude Code. **Pedido:** o Felipe, em 24/11/2026. **PR:** o PR da issue #36 (#39). Não junta sozinho.

Config editável `cenariosParceiros` no AppConfig (padrão no código; a equipe edita na tela Fornecedores). `/parceiros` mostra o enunciado e pede o preço de cada exemplo; impressão (offset e digital) não tem cenário e pede formato da máquina, acerto e milheiro; laminação tem quatro cenários e arte pede preço por arte e pacote de 3. A tela Fornecedores compara com a referência interna e mostra média, mínimo e máximo dos parceiros por cenário. A referência e esses números nunca vão ao parceiro. Sem migração SQL (tudo no JSON da config). Pendente: o Felipe confirmar a referência da laminação fosca (R$ 765,28) e o preço do Ronaldo para brilho, soft touch e dois lados.

## 19. Porta externa: erro da Meta na escrita (code 100) deixa de virar "não achou"

**Status:** Claude Code. **PR:** o PR da issue #43. Não junta sozinho.

Em `erroGraph`, code 100 na escrita (`POST /{id}`) não vira mais 404 `CAMPANHA_NAO_ENCONTRADA`: com `error_subcode` 33, "Unsupported post request", permissão ou `ads_management` responde 403 (`SEM_ADS_MANAGEMENT`); senão 400 (`PARAMETRO_INVALIDO`). O `erro` e o `motivo` do registro trazem a message e o subcode da Meta, sem o token. Na leitura, code 100 segue 404. Regras (só CMO, 20%, teto R$ 200) e `conjuntoId` inalterados.

## 20. Agente: segurar saudação automática do WhatsApp Business do lead

**Status:** Claude Code. **Aprovo:** aprovado pelo Felipe em 24/11/2026, 8:38. **PR:** #54 (issue #45). Pedido do COO.

**O que muda.** Quando a última mensagem do lead é saudação automática do WhatsApp Business ("agradecemos seu contato", "em breve retornaremos"), o agente não chama a IA, não envia nada ao lead e avisa só o Felipe no formato "Segurei a resposta". Essa mensagem não avança `ultima_recebida_at` e não limpa F1/F2/F3, então o follow-up segue no tempo certo.

**Limite duro.** Só segura ou reduz envios a cliente. Nada novo é enviado. Sem agente, rotina, fila, migração ou mudança de cobrança/chave.

## 21. Referência interna da laminação fosca: R$ 450,00

**Status:** Claude Code. **Aprovo:** não (o Felipe já confirmou o valor em 24/11/2026). **PR:** #63 (issue #62). Não junta sozinho.

Em `CENARIOS_PADRAO`, a referência interna de `laminacao-fosca` (Ronaldo Osasco) passa de R$ 765,28 (calculado, não confirmado) para R$ 450,00, o mesmo do verniz. Nada muda no que o parceiro vê em `/parceiros`. Sem migração.

## 22. Correção: R$ 450 é do verniz UV total; laminação fosca volta a R$ 765,28

**Status:** Claude Code. **Aprovo:** não (o Felipe corrigiu o destino do R$ 450; a fosca veio do cadastro e do motor). **PR:** o PR da issue #66. Não junta sozinho.

O R$ 450,00 confirmado pelo Felipe é do verniz UV total (3.000 folhas 48 × 44 cm), não da fosca; o #63 aplicou na fosca por engano. Verniz segue R$ 450,00. A fosca volta a R$ 765,28, com origem no sistema: `AppConfig.producao.fornecedores`, Ronaldo Osasco, laminação `por_m2`, acerto 100 + Fosca 1,05/m²; `cobrar` (`app/lib/producao.ts`) dá 100 + 1,05 × 633,6 m² = 765,28. Nada muda em `/parceiros`. Sem migração.

## 23. Detectar orçamento enviado pelo Felipe e lead perdido com motivo

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/55 (na main, b590a1f). Pedido do CCO.

**O que faz.** Porta `acao=lead` para o CCO e o COO: detecta orçamento enviado pelo Felipe e marca lead perdido com motivo. O Follow-up só atende leads que já são do agente. É o mesmo pedido do item 2.

## 24. CCO e CMO acionam Atendente, Follow-up e Reativação por lead (só envia com o Aprovo)

**Status:** Claude Code. **Aprovo:** sim (esperando o Aprovo do Felipe). **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/56 (aberto). Pedido do CCO/CMO.

**O que faz.** CCO e CMO acionam Atendente, Follow-up e Reativação por lead. A mensagem só sai com o Aprovo do Felipe. É o mesmo pedido do item 3. Não se junta enquanto o Felipe não aprovar.

## 25. Pedido "aguardando pagamento do cliente"

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/57 (na main, 296d13d). Pedido do COO.

**O que faz.** Marca o pedido como "aguardando pagamento do cliente", o que para o relógio de atraso. Porta `acao=pedido`, COO e CFO. É o mesmo pedido do item 4.

## 26. Dispensar pendência com motivo, sem apagar

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/58 (na main, 3cf9093). Pedido do COO.

**O que faz.** `dispensar_pendencia` e `reabrir_pendencia`: dispensa uma pendência com motivo, sem apagar, e permite reabrir. É o mesmo pedido do item 5.

## 27. Meta Ads: aviso de campanha parada

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/59 (na main, 58c0574). Pedido do CMO.

**O que faz.** Meta Ads: aviso de campanha parada. Não recarrega, não mexe em verba nem em campanha.

## 28. Porta externa: data de entrada em cada etapa da produção

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/60 (na main, 95cc331). Pedido do COO.

**O que faz.** A porta externa passa a trazer a data de entrada em cada etapa da produção.

## 29. Porta externa: funil e custo por MQL por campanha para a CMO

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/61 (na main, 88ad864). Pedido do CMO.

**O que faz.** A porta externa traz o funil e o custo por MQL por campanha para a CMO.

## 30. Porta externa: diretor põe tarefa no "Depende de você" do Felipe

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/65 (na main, 6311505). Pedido do CFO.

**O que faz.** `acao=tarefa_felipe`: o diretor põe uma tarefa no "Depende de você" do Felipe.

## 31. Cadastro de parceiros: experiência guiada por serviço e exemplos no padrão do sistema

**Status:** Claude Code. **Aprovo:** não (o Felipe pediu a correção). **PR:** aberto pela issue #73, não juntar (o Felipe junta em lote).

**O que faz.** Em `/parceiros` o parceiro marca o que faz e só então o preço daquilo aparece e é exigido: laminação (fosca, brilho, soft touch, dois lados), verniz (UV total) e hot stamping (dourado). O que não foi marcado não aparece, não é obrigatório e o preço não é gravado. Preço e nome dos fornecedores nossos seguem só na tela interna. Sem migração, sem preço nem unidade novos.

## Custo de IA (24/11/2026)

Objetivo: reduzir os tokens gastos com IA sem perder eficácia. Os itens 31 a 36 registram os PRs dessa frente.
Os dois scripts de comparação (classificador e follow-up) só rodam com autorização do Felipe, porque gastam tokens.
Nenhuma troca de modelo entra sem o Diego revisar o resultado da comparação.
O Felipe autorizou rodar os dois scripts em 24/11/2026, 8h33 (cerca de R$ 120).
| 43 | Porta externa: ação `mover_card` para avançar etapa de produção (só avança, 1→2..8, motivo obrigatório) | Felipe | — | — | Claude Code | não | (PR da issue #137) |
| 44 | Prospector: teto diário de e-mail (`PROSPECTOR_TETO_EMAIL_DIA`, padrão 80) e respeito à cota da Resend | Felipe (issue #136) | urgente | — | Claude Code | não | (PR da issue #136) |
| 48 | Prospector: gravar o id da Resend, tratar `delivered/bounced/opened/clicked` e link rastreado `/api/prospector/r/[token]` (etapa `abriu`) | Felipe (issue #208) | — | — | Claude Code | não (a CMO revisa a linha do link no PR) | (PR da issue #208) |
| 46 | Despesa em vários lotes: perguntar se o valor é o total (ratear por quantidade ou igual) ou o custo de cada lote, com prévia por lote. Não mexe em lançamentos antigos | Felipe | — | — | Claude Code | não | (PR da issue #161) |
| 48 | Pós-venda acha o WhatsApp de pedido Digital (DIG-xxxx): pedido, cadastro, conversa; erro com motivo (`sem_jid`, `pedido_sem_jid`, `pedido_nao_encontrado`). Não muda o Aprovo | Felipe | — | — | Claude Code | não (correção de erro) | (PR da issue #206) |
| 47 | Prospector: liberar primeiro contato (`PRIMEIRO_CONTATO_PAUSADO = false`, com a linha do link "Cadastrar minha gráfica") e limite de 10 primeiros contatos por dia útil. PR 0 da issue #208; o template novo com link de cadastro (A/B, lembrete, descadastro) vem em PR separado e troca a pausa para `false` | Felipe (issue #208) | urgente | antes do cron de 26/11 | Claude Code | não | (PR da issue #208) |
| 48 | Prospector: limites por canal no AppConfig (WhatsApp 30/dia, e-mail 100/dia), janela 8h–20h e espaçamento sem rajada (WhatsApp 1 a cada 24 min; e-mail no máximo 25 a cada 30 min, cron a cada 2 min). Troca o limite fixo de 10 | Felipe (PR #212, comentário de 26/11/2026) | urgente | — | Claude Code | em andamento (PR aberto) | (PR deste ajuste) |
| 49 | Página `/d/[id]`: datas em pt-BR (previsão de entrega) e fuso de Brasília; parte (a) da issue #205 (a parte (b), helper + doc + CI, vem em outro PR) | Felipe | urgente | — | Claude Code | não (só formatação) | (PR da issue #205) |
| 50 | Orçamentos (Lista): colunas "dias parado" e "última resposta do cliente" e ordenação pelo mais parado (só exibição, sem migração) | CCO (issue #222) | — | — | Claude Code | não | (PR da issue #222) |

## 44. Porta externa: leitura de parceiros

**Status:** Claude Code. **Aprovo:** não. **PR:** issue #144. Só leitura, sem migração.

`GET /api/externo?o=parceiros` e `?o=detalhe&area=parceiros` (mesmo conteúdo; só chaves do CCO e da CMO, as outras recebem 403). `cadastros`: até 100, mais novos primeiro (`id`, `nome`, `empresa`, `data`, `origem` prospector/direto, `status`, `etapaProspector`, e-mail mascarado `ma***@dominio.com`, telefone `***1234`). Nunca documento nem endereço. `respostas`: prospectos na etapa `respondeu` e, se a tabela `prospectos_emails_recebidos` (#132) existir, as últimas 50 respostas com os 300 primeiros caracteres; sem a tabela, só pela etapa, sem erro. `funil`: contagem por etapa. Código em `app/lib/parceirosExterno.ts`; testes em `tests/parceirosExterno.test.ts`.

## 50. Follow-up automático da Digital desligado (issue #232)

**Status:** Claude Code. **Aprovo:** ordem do Felipe, 26/11/2026 9h18. Só tira envio. `FOLLOWUP_DIGITAL_LIGADO = false` em `app/lib/digital.ts`. Fora da fila do follow-up (F1, F2, F3, lembrete e `encerrar`): conversa com pedido Digital pendente e lead Digital sem pedido (critério já existente no `agenteAuto.ts`: etiqueta `Digital` ou último perfil do agente `pequeno`). A rota de reenvio (`varredura`, `acao=reenviar`) responde 409. Offset e demais leads seguem iguais. Código dos lembretes mantido. Teste: `tests/followUpDigitalDesligado.test.ts`.

## 51. Fila: desfazer dispensa (issue #236)

**Status:** Claude Code. **Aprovo:** pedido do Felipe na issue #236 (não envia nada). Aba "Dispensados" na Fila do WhatsApp com "Devolver à Fila" (um ou vários) e `POST /api/externo {acao:'restaurar_fila', ids}` (qualquer diretor, como o dispensar). Grava o mapa `filaDispensados` novo inteiro, sem as chaves devolvidas (por causa do `MANTER_SE_AUSENTE`), e registra autor e data em `filaRestaurados`. Id inexistente é ignorado. O dispensar da tela não guarda autor, então a lista mostra nome e data.

## 55. Cadastro /parceiros: validação e cadastro incompleto (issue #252, acréscimo)

**Status:** Claude Code. **Aprovo:** pedido do Felipe na issue #252. Sem migração. `textoEnchimento` barra nome, responsável, rua, bairro, cidade e "outro serviço" com menos de 3 letras, repetição, só números/símbolos ou palavra de teste. Equipamentos viram opções (`equipamentos`); `maquinas` fica como "outros". Consulta de CNPJ (BrasilAPI, `/api/parceiros/cnpj`) preenche razão social, nome e endereço vazios e mostra a situação; se cair, o cadastro segue. `faltaDoCadastro`/`comFalta` marcam cadastro sem o mínimo como incompleto na leitura (nada é gravado nem apagado); o Atendente do modo parceiro pede só esses itens, sem link, e a etapa só vai a `cadastrou` quando completo. Nunca aprova. Código em `app/lib/parceiros.ts`, `cnpjConsulta.ts`, `atendenteParceiro.ts`; testes em `tests/parceiros.test.ts`, `cnpjConsulta.test.ts`, `atendenteParceiro.test.ts`.

## 56. Parceiros: origem do cadastro e formulário por tipo (issue #252, comentário de 26/11/2026)

**Status:** Claude Code. **Aprovo:** não (pedido do Felipe). **PR:** da issue #252. Sem migração.

**Origem.** O link do Atendente (modo parceiro) e o da ordem direta levam `?o=prospector&p={id do prospecto}`; o link rastreado do e-mail leva `?o=prospector`. Ao gravar um cadastro em `/parceiros`, telefone (sem 55 e sem o 9 extra) ou CNPJ que batem com `prospectos_parceiros` marcam `origem: "prospector"` e `prospectoId`, e a etapa vai para `cadastrou` (passando por `respondeu` se ainda estava antes), com uma linha de `historico_etapas` por etapa e o id do cadastro. O id do link sozinho só marca a origem e liga ao prospecto; não anda a etapa. Opt-out e descartado não mudam. Código em `app/lib/origemCadastroServidor.ts`; testes em `tests/origemCadastro.test.ts`.

**Correção retroativa.** `POST /api/parceiros/origem` (só a equipe, atrás do login), `{ "simular": true }` só conta. Só acrescenta origem e `prospectoId`, anda o funil e não apaga nem troca nada; cadastro recusado ganha a origem mas não move o funil.

**Formulário por tipo.** Primeira etapa "O que vocês fazem?" (impressão, acabamento, manuseio, montagem, outro tipo; mais de um). Formato máximo, acerto e milheiro só para impressão. Acabamento, manuseio e montagem pedem valor por unidade ou por hora, prazo médio e se buscam e entregam; serviços novos `manuseio` e `montagem`. O espaço do exemplo de cadastro fica ao lado dos campos (telas largas); o texto do marketing entra em `app/lib/exemploCadastro.ts`. Testes em `tests/parceirosPorTipo.test.ts`.
## 53. Prospector: cadastro de parceiro pela conversa do WhatsApp (issue #252)

**Status:** Claude Code. **Aprovo:** não (não envia nada novo; só extrai e grava). No modo parceiro, o que a gráfica escreve ou manda (texto, imagem, PDF) vira **rascunho de cadastro** em `cadastrosParceiros` (`origem: "prospector"`, `prospectoId`, `faltando`, `status: "novo"`), um por prospecto, anexos no mesmo bucket do formulário. A resposta confirma o que entendeu e pergunta só 1 a 2 itens do que falta. Completo: aviso ao Felipe, etapa `cadastrou` e linha no `historico_etapas`. A IA nunca aprova (`mudarStatus` é só do Felipe); o rascunho incompleto não conta como "já cadastrou". Preços dos cenários-exemplo e o aceite não bloqueiam a conclusão (o Felipe pede na análise). Código: `app/lib/rascunhoParceiro.ts`, `app/lib/atendenteParceiro.ts`. Teste: `tests/rascunhoParceiro.test.ts`.

## 54. Aprovo desligado: chave `aprovoObrigatorio` (issue #244)

**Status:** Claude Code. **Aprovo:** ordem do Felipe, 26/11/2026 9h44 ("tirem esse negócio de aprovo para tudo"). `AppConfig.aprovoObrigatorio` (padrão `false`): desligada, o que ia para a fila do Aprovo sai direto pelo funcionário indicado (`ordenar_funcionario` para A, B, C e indefinido, funcionários do quadro como a Cobrança). Mantém horário do agente, contato descartado, limite diário por diretor, espaçamento do envio e a trava do orçamento sem link (409 com o motivo, em vez de fila). Trava de valor: todo R$ que fale de saldo ou falta pagar (todos, na Cobrança) tem de bater ao centavo com o "a receber" do pedido lido na hora (o mesmo de `?o=detalhe&area=financeiro`); divergiu: 409 e nada sai. Cada envio direto e cada recusa vão para `aprovoDesligadoLog` (quem mandou, agente, texto completo, data e hora; `destino: 'enviado_direto'`, `motivo: 'aprovo_desligado'`). Ligada (`true`), tudo como antes. Fila e cartões antigos ficam. Testes: `tests/aprovoDesligado.test.ts`, `tests/ordemDiretaLead.test.ts` (chave ligada).

## 52. Parceira sem preço fixo: modo `tabela` / `orcamento_por_pedido` (issue #252)

**Status:** Claude Code. **Aprovo:** decisão do Felipe na issue #252. Só registro e texto; a distribuição e o aviso de pedido às parceiras ficam para um PR seguinte. `modoDaParceira` (`app/lib/parceiros.ts`) grava `modo` no cadastro: `tabela` se todo serviço tem preço e prazo médio; senão `orcamento_por_pedido`. No modo parceiro do Atendente (`atendenteParceiro.ts`), se a gráfica diz que não tem preço fixo, a IA explica a prioridade de quem cadastra preço e prazo, pergunta se ela passa um preço de referência e o prazo médio, e o histórico do prospecto registra `modo_parceira`. Nunca cita valor da ENYLA nem promete volume. Testes em `tests/parceiros.test.ts` e `tests/atendenteParceiro.test.ts`.

## 54. Termos de Parceria (issue #256)

**Status:** Claude Code. **Aprovo:** não. **PR:** da issue #256.

**Feito.** Caixa obrigatória no `/parceiros` (inclui `?o=prospector`); `/parceiros/termos` lê `termos_parceria` (migração aditiva `20261201_termos_parceria.sql`, versão 0.3 RASCUNHO; o item 1 usa a lista de serviços do formulário); aceite gravado no cadastro (`termosVersao`, `termosAceitosEm`, `termosIp`, `termosUserAgent`); cadastro sem aceite é `pendente_termos`; aceite pelo link `/parceiros/termos?aceite=1&t=<token>`. Nenhuma mensagem é enviada.

**Regra para o PR de distribuição de pedidos (#252).** `podeReceberPedido` (`app/lib/termosParceria.ts`): só parceira cadastrada via `/parceiros` sem aceite fica sem pedido novo. Fornecedor em operação e pedido já em produção nunca são bloqueados (só pendência visível).

**Regra para o mesmo PR: ordem de serviço.** A ordem de serviço enviada à parceira NUNCA inclui nome, telefone, e-mail, endereço ou CNPJ do cliente final: só o código do pedido ENYLA e o necessário para o serviço. O PR da distribuição deve ter teste que barra esses campos (lista em `CAMPOS_PROIBIDOS_NA_ORDEM`).
| 55 | Prospector: com o modo parceiro desligado, a 1ª resposta da gráfica recebe uma mensagem fixa (sem IA) com `https://app.enyla.com.br/parceiros` e os termos; uma vez, 8h–20h, sem opt-out, nunca cliente A/B/C | Felipe (26/11/2026) | — | — | Claude Code | não | (PR da issue #242) |
| 56 | Prospector: cron de `/api/prospector/enviar` a cada minuto (`* 11-22 * * 1-5`); espaçamento de 72 s mantido | Felipe (26/11/2026) | — | — | Claude Code | não | (PR da issue #262) |
| 57 | Parceiros: `paraFornecedor` leva cada serviço do cadastro para `servicos` do motor (RegraCobranca) e reprocessa os aprovados (`POST /api/parceiros {acao:"reprocessar_aprovados"}`); transporte nunca vira frete | Felipe (26/11/2026) | — | — | Claude Code | não | (PR da issue #242) |
| 58 | Porta externa: `acao=cadastrar_fornecedor` (só COO): cria fornecedor novo e ativo em `producao.fornecedores`; mesmo celular devolve o existente; não edita, não apaga, não envia | Felipe (issue #269) | urgente | hoje | Claude Code | não | (PR da issue #269) |
| 59 | Porta externa: `mensagem_fornecedor` procura o id em `fornecedores` e depois em `producao.fornecedores`; resto igual, sem migração | Felipe (issue #271) | urgente | antes das 8h | Claude Code | não | (PR da issue #271) |
| 60 | Prospector: envio a cada 30 min (8h–20h, seg–sex), teto por execução configurável (`MAX_EMAILS_POR_EXECUCAO`, padrão 4) e marca no agendador | Felipe (Aprovo agendador, 26/11/2026, 21h09) | — | — | Claude Code | não (aprovado) | (PR da issue #278) |
| 61 | Cartão: trocar InfinitePay por Mercado Pago (aprovação do Offset e pedido Digital) | Felipe (urgente, 27/11/2026) | — | — | Claude Code | não (pedido do Felipe) | (PR checkout-mercadopago) |
| 62 | Orçamento: condição de pagamento (padrão 50/50 ou parcelas em % e dias, da aprovação ou da entrega) no PDF, mensagem, aprovação e A receber | Felipe (27/11/2026) | — | — | Claude Code | não (pedido do Felipe) | (PR condicao-pagamento) |
| 43 | Extrato bancário pela Openi no lugar da Pluggy (chave `bankFeedSource`, padrão `pluggy`; webhook `/api/openi/webhook`) | Felipe | — | — | Claude Code | **NÃO JUNTAR sem o Aprovo do Felipe** (mexe em acesso bancário) | (PR da issue #275) |
| 61 | Relatórios: categorias neutras (Ajuste neutro, Transferência entre contas próprias) fora de receita, despesa e faturamento (marcação `neutra` na categoria; nome como alternativa) | Felipe (issue #280) | — | — | Claude Code | não | (PR da issue #280) |
| 63 | Extrato Itaú pela Openi junto com a Pluggy (Santander): `OPENI_API_KEY` + `OPENI_CONTAS` ligam a Openi sem mexer em `bankFeedSource`; conta de cadastro criada sozinha para banco novo e `contasDoBanco` | Felipe (issue #286) | — | — | Claude Code | não (envs e webhook novo na Openi ficam com o Felipe) | (PR da issue #286) |
| 64 | Pluggy: item do MeuPluggy que recusa o PATCH ("cant be updated") não marca banco parado; vale só a idade de `lastUpdatedAt` (36 h). Outros erros seguem marcando parado | Felipe (issue #293) | — | — | Claude Code | não | (PR da issue #293) |
| 70 | Social 2/3: travas compartilhadas do atendimento (`travasAtendimento.ts`): assina como Felipe, contato pessoal, preço de Offset/fora da tabela, valor de saldo ao centavo, bloqueio duro por nome/telefone/handle (Jacauna, Alan/Alanno Nóbrega, Terceiriza), exclusão em todos os canais. Não muda tom, prompt, janela nem espaçamento | Felipe (28/11/2026) | — | — | Claude Code | **NÃO JUNTAR sem o Aprovo do Felipe** (mexe em mensagem a cliente) | (PR da issue #301) |
| 65 | DRE e recebido do mês excluem `entrada-nao-receita` (aporte); caixa e saldo seguem contando; linha "Aportes / entradas que não são receita" na DRE. Sem mudar dados | Felipe (issue #296) | — | — | Claude Code | não | (PR da issue #296) |
| 66 | Motor: preço próprio de impressão frente e verso por fornecedor (`servicos.impressaoFrenteVerso`; sem a chave, dobro) | Felipe (issue #273) | — | — | Claude Code | não | (PR da issue #273) |
| 68 | Vídeos do Felipe → conhecimento vivo (chave `videosConhecimento.ativo`, desligada por padrão; migração aditiva `videos_felipe`) | Felipe (ordem de 25/11/2026, 20h10) | — | — | Claude Code | não (nasce desligado; não fala com cliente, não publica) | (PR da issue #153) |
| 69 | Reativação automática deixa de pegar lead do Digital (Offset segue; `reativacaoAuto.linhas`, padrão `["offset"]`; GET devolve `foraDigital`). Só filtra, nada novo é enviado | Felipe (issue #304, 30/11/2026 9h54) | — | — | Claude Code | não | (PR da issue #304) |

## 71. Campanha digital v2 (pergunta primeiro)

**Status:** Diego. **Aprovo:** o Felipe aprovou em 1/12/2026 às 8h16 (horário de Brasília), no chat com a Bianca (CCO), a proposta: campanha desligada até a v2 estar pronta e testada; primeira mensagem só pergunta quantidade e medida, sem orçamento nem link; orçamento só depois da resposta; só lead novo (não reenviar aos 160 da campanha de 13 a 30/11 nem aos jids com final 0414 e 0141); teste de uns 7 dias medindo sinal pago, não resposta; se não entrar sinal, desativa de vez. Mantém as travas do #307 e o filtro da Reativação (#305). A regra salva em 30/11 (o que os C-levels pedirem já vem aprovado, inclusive mensagem a cliente) cobre o merge deste item, que manda mensagem a cliente quando ligada.

**Regra de lead novo.** Nunca recebeu envio desta campanha (nem no jid apelido @lid / telefone), não termina em 0414 ou 0141, nunca recebeu oferta Digital (etiqueta Digital, pedido DIG- ou mensagem nossa com a palavra "digital"), e passa os filtros já existentes (pequeno/descartado, parado de 3 a 180 dias, etc.) e as travas do #307. Não exige que a primeira mensagem do lead seja depois do corte (isso esvaziaria a fila no começo, por causa dos 3 dias parados).

**O que faz.** `AppConfig.campanhaDigital.modo` (padrão `pergunta`) e `corte` (`2026-12-01`). Cada envio v2 grava `versao: "v2"` em `enviados`. A janela continua 9h–19h (Brasília), seg a sáb, com espaçamento de 20 a 40 min e `porDia` 20. Leitura `GET /api/externo?o=campanha_digital` (CMO, CCO, CTO), só leitura, jid mascarado: dry-run da fila e medição por dia (enviados, responderam, orçamentos DIG- com valor, sinal pago com valor do sinal). O #305 (Reativação fora do Digital) não é alterado.

**Como testar.** Testes em `tests/campanhaDigital.test.ts` e `tests/campanhaDigitalExterno.test.ts`. Dry-run em produção com a campanha ainda desligada: `GET ?o=campanha_digital`. Só ligar se a fila não trouxer nenhum envio anterior nem os finais 0414/0141 e as travas barrarem quem devem.

## 72. Campanha digital v2: a rodada não trava no topo da fila

**Status:** Diego. **Aprovo:** o mesmo do item 71 (Felipe, 1/12/2026 8h16). Sem enfraquecer as travas do #307 nem o filtro da Reativação (#305).

**O que faz.** `MAX_CONFERIR` passa de 25 para 100: a rodada percorre a fila até achar um lead que passe das travas, ou até o teto. Quem é barrado (estrela, mensagem do Felipe, promessa, oferta Digital, conversa ilegível) continua de fora. `?o=campanha_digital` aceita `conferir=` até 150, para o dry-run ver a fila toda. O webhook do WhatsApp tem `maxDuration` 120s, para a conferência caber. Janela 9h–19h, `porDia` e o espaçamento não mudam.

**Como testar.** `tests/campanhaDigital.test.ts`: os 25 primeiros barrados, o 26º é escolhido; ninguém barrado por trava entra. `lerConferir` aceita até 150.
| 73 | Tarefas do Todoist num botão acima da Forma: anota (quick add), lista abertas (atrasadas e hoje primeiro) e conclui. Token pessoal em `dados_sistema/todoist` (ou `TODOIST_TOKEN`), nunca volta para a tela | Felipe (03/12/2026) | — | — | Claude Code | não (pedido do Felipe) | (PR tarefas-todoist) |
| 74 | Telas do sistema (/api/data e assistente) deixam de fora o lançamento estornado/desativado (`estornadoEm`), como o CFO já faz: estorno não conta mais como pago (MAU-009 sumia do A receber) | Felipe (04/12/2026) | — | — | Claude Code | não (correção) | (PR estornados-fora) |
| 75 | Testes rodam com `ASAAS_API_KEY` vazia (vitest `env`): no build da Vercel a sincronização do banco ia ao Asaas de verdade e o `openiJunto` estourava 5 s, derrubando o deploy de produção (#324, #325) | Felipe (04/12/2026) | urgente | hoje | Claude Code | não (correção de build) | (PR teste-sem-asaas-real) |
| 76 | Banco: conta de cadastro desativada vira conta histórica (sai do sync Pluggy/Openi, do aviso de "parado" e da pendência "Banco conectado"; histórico segue visível). Santander → Itaú (#329) | CFO (Otávio, a mando do Felipe) | — | — | Claude Code | não | (PR da issue #329) |
| 77 | Pendência "Banco conectado": feita com banco não histórico da Pluggy ou da Openi (sinal `bancosConectados`, mesmo `id: "pluggy"`) | Felipe (issue #334) | — | — | Claude Code | não | (PR da issue #334) |
| 79 | Financeiro > Contas: "Saldo atual" preenchido sozinho com o saldo do banco (Openi, Pluggy, Asaas), em `saldosDoBanco`; edição manual vale até a próxima sincronização (`saldosManuaisEm`) | CFO (Otávio, 08/12/2026) | — | — | Claude Code | não | (PR da issue #338) |
| 78 | Porta `conciliacao/desvincular`: tira só o vínculo de um lançamento estornado de uma transação já conciliada (sem estornar os demais; sem sobra volta a pendente; registra `desvinculado` no historico) (#337) | CFO (Otávio, aprovado pelo Felipe) | — | — | Claude Code | não (pedido de C-level, regra de 30/11) | (PR da issue #337) |
| 79 | Pix e cobrança: dados de recebimento numa fonte única (`AppConfig.recebimento`, editável em Configurações) lida pela página `/pix`, pela reserva do Digital e pelo Atendente (nunca copia banco/agência/conta do histórico). Em branco: chave de antes (`financeiro@enyla.com.br`). Chave/agência/conta do Itaú · 07f6 a informar | Felipe/Otávio (issue #330, 08/12/2026) | — | — | Claude Code | **NÃO JUNTAR sem o Aprovo do Felipe** (mexe em cobrança e em mensagem a cliente) | (PR da issue #330) |
| 80 | WhatsApp, Fila: "Enviar mesmo assim" (fora da janela de envio) abre confirmação com destinatário e texto; foco em Cancelar; nada sai sem "Confirmar envio". Não muda envio, fila nem `aprovoObrigatorio` (#225, substitui #226) | Felipe (issue #225; Aprovo 08/12/2026) | — | — | Claude Code | não (Aprovo dado) | (PR confirmar-envio-fila) |
| 81 | Porta externa: `ordenar_fornecedor` e `?o=fornecedor_conversa` (número do cadastro de fornecedores, recusa cliente e lead com 409; segue a chave `aprovoObrigatorio`: ligada vai à fila do Aprovo, desligada sai direto 8h–20h com log). Substitui o PR #182 | CCO/COO (issue #180) | — | — | Claude Code | liberado pelo Felipe em 08/12/2026, 9h24 ("Libero tudo") | (PR novo, "Substitui #182") |
| 82 | Porta: `lancamento/editar` volta à chave do CFO (e segue na do CTO); CMO, CCO e COO com 403. Registro por campo do #194 continua, autor `cfo` ou `cto`. Tira a trava do #194 | Felipe (issue #343, 08/12/2026, 9h51: "Pode tirar essa trava") | — | — | Claude Code | não (ordem do Felipe) | (PR da issue #343) |
| 84 | Porta `conciliacao/dividir`: divide um lançamento em partes mantendo o vínculo com o Pix (soma igual ao original ±R$ 0,01; original estornado, não apagado; registro no historico da transação e em `edicoesLancamento`); CFO e CTO (#355) | CFO (Otávio, 08/12/2026) | — | — | Claude Code | não (pedido de C-level, regra de 30/11) | (PR da issue #355) |
| 83 | A receber nunca maior que o saldo do pedido: pedido todo perdido estorna sozinho (lógico, autor sistema) as receitas pendentes; lote com card ganho só avisa; link Pix não cria a receber sem pedido fechado e segue reconhecido pela descrição/marca `[link-pix]`; teto pelo saldo em `caixaDoPeriodo`, `aConferir` e `isReceitaPendenteDentroDoTeto`. Sem estorno retroativo | CFO (Otávio), a pedido do Felipe (issue #361, 08/12/2026 15h32) | — | — | Claude Code | não | (PR da issue #361) |
| 84 | Auditor: estornados fora do duplicado e do vencido; duplicado considera o lote; alertas novos de a receber por lote (maior que o saldo, pedido perdido só se todos os cards do lote perdidos); banco×financeiro volta como na main. Só leitura | CFO (Otávio, 08/12/2026) | — | — | Claude Code | não | (PR da issue #362) |
| 85 | Foto financeira da diretoria (`?o=detalhe&area=financeiro`) deixa de fora o lançamento estornado (`estornadoEm`), como `?o=financeiro`: a receber e recebido batem com a porta (MAU-009 e MAU-010, R$ 1.031,25). Só leitura | CFO (Otávio; issue #365) | — | — | Claude Code | não | (PR da issue #365) |
| 86 | Atendente (sugestão no WhatsApp) e cadastro de parceiro voltam a responder: a Anthropic passou a recusar os esquemas ("compiled grammar is too large"; limite de 16 campos com união). Texto-ou-null vai como texto (vazio = null) e volta null (`esquemaCompacto.ts`); o resto do sistema vê o mesmo formato | Felipe (09/12/2026) | urgente | hoje | Claude Code | não (correção) | (PR esquema-atendente-compacto) |
| 87 | Calendário: visão Agenda (padrão) com atrasados no topo e dia a dia, resumo de 7 dias clicável, baixa (Recebido/Pago) e Remarcar no item, valores e totais do dia na grade, mini-mês, atalhos A/S/M/T/← → | Felipe (09/12/2026) | — | — | Claude Code | não (pedido do Felipe) | (PR calendario-agenda) |
| 88 | Interruptor próprio do Follow-up (`followupAuto.ligado`, ausente = ligado), separado do Atendente: `talvezFollowUps` devolve "follow-up desligado" e `ordenar_funcionario` com `followup` devolve 409; rótulo "Follow-up automático" na tela do agente. Não muda Atendente, Reativação, Cobrança nem `aprovoObrigatorio` | CTO (Diego, 14/12/2026, grupo C-LEVELS), a pedido do Felipe | — | — | Claude Code | não (reversível, comportamento de hoje não muda) | (PR da issue #374) |
| 89 | Atendente: abertura sem "Luiz Felipe" e sem "Jerograf" (textos padrão A/B/filtro; limpeza do texto salvo em `aberturaTeste.b`, filtro e `guiaAtendimento` na hora de montar, sem reescrever o banco; trava SOU_FELIPE pega "Aqui é o Luiz Felipe"). Teste A/B, outras travas e envio intactos | Felipe (issue #378, 14/12/2026) | — | — | Claude Code | não (regra do Felipe de 28/11) | (PR da issue #378) |
| 90 | Atendente: a abertura volta a ter "Luiz Felipe, da Jerograf" (ordem do Felipe, 15/12/2026; desfaz o #378/#379 só na primeira mensagem). Texto antigo exato, faixas "Umas 500" intactas. Limpeza do nome e trava SOU_FELIPE não valem na abertura; no resto da conversa seguem. Desfazer: `git revert` do commit | Felipe (issue #386) | — | — | Claude Code | não (ordem do Felipe) | (PR da issue #386) |
| 91 | Estrela "Perto de você" nos pop-ups de conversa (lateral do Painel/Calendário e espiar na lista do WhatsApp). Lê e grava pela mesma `/api/perto`; o card Perto de você do Painel atualiza na hora | Felipe (15/12/2026) | — | — | Claude Code | não | (este PR) |
| 92 | WhatsApp: Vigia religa sozinho a instância da Evolution (restart, nunca logout; fora do ar 5+ min ou "conectado mas mudo" 60 min entre 8h e 22h; 1 a cada 15 min; aviso de QR no ntfy depois de 3 tentativas). Interruptor `religarWhatsAppAuto.ligado` (ausente = ligado). Não mexe em envio, cobrança nem dados | Felipe (issue #392, 15/12/2026) | urgente | — | Claude Code | não (ordem do Felipe) | (PR da issue #392) |
| 94 | WhatsApp: histórico das últimas 200 mudanças de estado em `whatsappHistorico` (webhook). O aviso de entrada ficou com o PR do #93; `verificarSaudeWhatsApp` não é chamada pelo Vigia. Só lê e avisa; sem logout, sem envio a cliente. A recuperação de mensagens atrasadas (`findMessages`) vem em outro PR | Felipe (issue #395, 16/12/2026, 3h41) | urgente | — | Claude Code | não (ordem do Felipe) | (PR da issue #395) |
| 93 | WhatsApp (#395): restart por POST (reserva PUT em 404/405), registro com status e resposta, webhook conferido e reaplicado no "mudo", "mudo" 24 h (1 a cada 60 min, 6 em 24 h) e saúde da entrada (parada/atrasada/caiu/reconectando) no aviso, painel e porta. Nunca logout, nada a cliente. Falta (PRs separados): recuperar mensagens atrasadas (findMessages) e histórico de 200 mudanças de estado. | Felipe | — | — | Claude Code | não (correção de erro) | (PR da issue #395) |
| 96 | Atendente: a frase de apresentação da saudação aprovada ("Aqui é o Luiz Felipe, da Jerograf / ENYLA") não segura mais o envio, nem em resposta atrasada gerada pela IA (`assinaComoFelipe`); assinatura no fim e "sou o Felipe" fora da saudação seguem segurando. Mensagens seguradas por esse motivo ganham uma nova tentativa. Recuperação: conversa sem `ultima_recebida_at` (caso ...0427) e consulta ordenada. Desfazer: `git revert`. Não mexe em cobrança nem envia nada por fora do fluxo do agente | Felipe (16/12/2026) | — | — | Claude Code | não | (este PR) |
| 94 | Atendente: responder quem escreveu nunca é barrado por fila de envio cheia nem teto por hora (só o espaçamento mínimo; teto segue só no que a ENYLA puxa); "contato antigo" não segura mais conversa de lead (cliente cadastrado, fornecedor, não-lead e as 24 h do Felipe seguem); recuperação do vigia responde cada conversa uma vez, com a conversa completa | Felipe (issue #396, 16/12/2026, 3h46) | — | — | Claude Code | não (ordem do Felipe) | (PR da issue #396, PRs 1 a 3 da ordem) |
| 95 | Atendente: trava de cliente fechado (PR 1 da issue #396). Conversa ligada a card com `dataFechamento` ou lote, ou contato nível A/B/C: nenhum caminho automático (resposta, atrasada/"Ninguém sem resposta", follow-up, retomada) gera mensagem, só aviso no registro. Resposta atrasada em conversa em que o Felipe escreveu nas últimas 24 h só entra se o cliente fez pergunta. Teste do caso Claudeson. Não mexe em cobrança nem apaga dados; não envia nada a cliente. PR 2 (lições fixas `felipe-…`) e PR 3 (revisão da noite) seguem em PRs separados | Felipe (issue #396, 16/12/2026) | urgente | — | Claude Code | não (ordem do Felipe; só segura envio) | (PR da issue #396) |
| 96 | Agente não responde com a conversa incompleta (issue #396, PR 4): `enviar`/`enviarArquivo` do agente não saem se a Evolution não está `open` ou se as mensagens gravadas há pouco entraram com atraso grande (`criado_em` − `ts`), nunca por `ultima_recebida_at`; sem janela de horário; mensagem do lead que chega atrasada (ts 10 min+ antes da gravação, até 48 h) depois de resposta do agente vai para `conversasParaRevisar` e avisa o Felipe (ntfy), sem mandar nada ao lead. Casos Douglas e claudeson em teste | Felipe (issue #396) | — | — | Claude Code | não | (PR da issue #396) |
| 97 | Lição fixa `felipe-nao-repetir-pergunta` corrigida (v21, mesmo id): quantidade já dita em qualquer mensagem nunca é perguntada de novo, responde o preço pelas faixas existentes (caso Douglas 559981834164); teste de regressão. Só texto do conhecimento do agente | Felipe (issue #396) | — | — | Claude Code | **NÃO JUNTAR sem o Aprovo do Felipe** (mexe na fala do Atendente com cliente) | (PR da issue #396) |
| 98 | Agente: tira só o bloqueio de envio por atraso da entrada (`entradaImpedeEnvio`); segue bloqueando se a Evolution não está `open` e segue marcando para revisão a mensagem atrasada que chega depois da resposta do agente. Desfazer: `git revert` do commit | Felipe (issue #396, 17/12/2026; ordem de 16/12, 3h46) | — | — | Claude Code | não (ordem do Felipe) | (PR da issue #396) |
| 99 | Etiquetar no WhatsApp volta a funcionar: páginas de 8 conversas (antes 30 estouravam os 60 s da Vercel), até 400 páginas, erro do WhatsApp aparece na tela em vez de "Pronto" falso, número só com dígitos (ou jid @lid) | Felipe (18/12/2026) | — | — | Claude Code | não | (este PR) |
| 100 | Gravar o anúncio e o conjunto da Meta em cada conversa de lead: do `referral` do Click-to-WhatsApp (`source_id`, `source_url`, `headline`, `ctwa_clid`, mídia) para `whatsapp_conversas.campanha` (`adId`, `adNome`, `conjuntoId`, `conjuntoNome`, campanha; `provavel: false`), resolvido pela leitura da Meta (só leitura). A classificação do dia não sobrescreve a origem exata. Porta: `?o=detalhe&area=marketing` traz `testeAB` (leads, MQL, orçamentos e pedidos por conjunto e por anúncio; `de`/`ate`, padrão 7 dias). Sem escrita na Meta, sem mudar o Atendente, sem mensagem, sem migração (#368) | CMO (teste A/B) | alta | antes da campanha voltar a gastar | Claude Code | não | https://github.com/felipeonobrega2-jpg/enyla/pull/407 |
| 101 | Custo de IA: classificador em Haiku (com cache no prompt fixo), aprendizado em Sonnet 1x/dia, diretoria e marketing em Sonnet; modelo por função (`modeloDe`, reversível por `MODELO_<FUNÇÃO>`); medidor grava o modelo e cache lido do Sonnet a US$ 0,10. Atendente, atrasados, follow-up, retomada, funcionários e parceiros seguem no Opus | CFO (issue #410) | — | — | Claude Code | não, mas **NÃO JUNTAR** sem a concordância do classificador ≥ 95% (`scripts/concordancia-classificador.mts`) | (PR da issue #410) |

## 100. Anúncio e conjunto da Meta na conversa do lead (issue #368)

**Status:** Claude Code. **Aprovo:** não. **PR:** https://github.com/felipeonobrega2-jpg/enyla/pull/407

Quando a conversa chega de anúncio Click-to-WhatsApp, o webhook grava no JSON `campanha` o referral (`adId`, `source_url`, `headline`, `ctwa_clid`, mídia) e, pela leitura da Meta (só GET), `adNome`, `conjuntoId`, `conjuntoNome`, `campanhaId` e `campanhaNome`, com `provavel: false`. A classificação do dia não sobrescreve origem com `adId`. A porta `?o=detalhe&area=marketing` traz `testeAB`. Sem migração (o JSON `campanha` já existe). Sem escrita na Meta, sem mensagem a cliente, sem mexer na Evolution. Desfazer: reverter o PR.
