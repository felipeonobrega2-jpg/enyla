# Prospector de Parceiros

A ENYLA fica em Barueri-SP. O prospector acha gráficas paulistas, dá uma nota e acompanha o funil até o cadastro em [/parceiros](https://app.enyla.com.br/parceiros). A base, a nota e o importador não mandam mensagem; o envio automático é a última seção e começa desligado.

## Esta parte — base, nota e funil

É o que este pull request entrega.

**Base.** A tabela `prospectos_parceiros` guarda o CNPJ (único), a razão social, o nome fantasia, o CNAE principal e os secundários, os serviços inferidos, a situação cadastral, a data de abertura, o porte, o município, a UF, o CEP, o endereço, latitude e longitude opcionais, o e-mail e o telefone do cadastro, a fonte, a data da coleta, a nota, a etapa e o histórico de etapas. O campo "não quero receber" é `opt_out`, com data em `opt_out_em`.

A migração é só aditiva: `supabase/migrations/20261124_prospectos_parceiros.sql`. Neste repositório o SQL não sobe sozinho. O Felipe roda o arquivo uma vez no SQL Editor do Supabase. Pode rodar de novo sem duplicar. A tabela já foi criada em produção (RLS ligado). Se ela sumir, a tela avisa e a aprovação de parceiro segue como está.

**Nota.** Função pura `notaDoProspect`, de 0 a 100. Os pesos ficam num lugar só: `PESOS_NOTA` em `app/lib/prospector.ts`.

| Fatia | Teto | Como entra |
| --- | --- | --- |
| Distância até Barueri | 40 | O maior peso, por causa do frete. Ao lado vale 40. Cai com meia-vida de 80 km e não desce de 20% (8 pontos) dentro de SP. |
| Serviços | 35 | Cartonagem 12, corte e vinco 9, colagem 8, offset 8, acabamento 4, hot stamping 3, digital 3. Os quatro primeiros, juntos, já enchem os 35. |
| Tempo de empresa | 15 | 10 anos ou mais = 15; 5 anos = 12; 2 anos = 8; menos de 2 = 2; sem data = 5. |
| Porte | 10 | Demais 10, EPP 8, ME 5, MEI 2, sem porte = 4. Código da Receita: 05, 03, 01. |

Fora de SP a nota é 0. Situação diferente de ativa (palavra "ativa" ou código 02) também zera. O estado de SP inteiro entra: o interior pontua menos, não some.

A distância usa a coordenada do prospecto quando existe. Sem ela, usa a sede do município, numa tabela embutida dos 645 municípios de SP (`app/lib/municipiosSp.ts`). A fonte é pública e gratuita: a compilação [kelvins/Municipios-Brasileiros](https://github.com/kelvins/Municipios-Brasileiros), a partir dos códigos e coordenadas do IBGE. Não chama API paga. Sem coordenada e sem município na tabela, a fatia de frete fica no piso.

**CNAE.** Mapeamento em `CNAES_PROSPECTO`. Fonte: IBGE, CNAE-Subclasses 2.3, conferida em 24/11/2026 na API `https://servicodados.ibge.gov.br/api/v2/cnae/subclasses/{codigo}`.

| Código | Atividade | Serviço inferido |
| --- | --- | --- |
| 1813-0/01 | Impressão de material para uso publicitário | offset |
| 1813-0/99 | Impressão de material para outros usos | offset |
| 1821-1/00 | Serviços de pré-impressão | nenhum (entra na busca, não pontua serviço) |
| 1822-9/01 | Serviços de encadernação e plastificação | acabamento |
| 1822-9/99 | Serviços de acabamentos gráficos, exceto encadernação e plastificação | acabamento |
| 1731-1/00 | Fabricação de embalagens de papel | cartonagem |
| 1732-0/00 | Fabricação de embalagens de cartolina e papel-cartão | cartonagem |
| 1733-8/00 | Fabricação de chapas e de embalagens de papelão ondulado | cartonagem |

Na CNAE 2.2, "impressão de material para outros usos" era 1813-0/02. Na 2.3 o código oficial é 1813-0/99. O 1813-0/02 ainda é aceito para não perder um extrato antigo. Digital não tem subclasse própria, então 1813 entra como offset. A nota explicativa do 1822-9/99 cita corte e vinco, colagem e hot stamping, mas a subclasse não diz qual a empresa faz: esses três só pontuam quando vierem indicados.

**Funil.** Na tela Fornecedores, embaixo da aprovação, o bloco "Prospector de Parceiros" mostra a contagem (encontrados, qualificados, abordados, abriram, cadastraram) e a lista das qualificadas, da maior nota para a menor. É só leitura. A aprovação de quem se cadastrou continua no bloco de cima, com o Felipe.

A etapa anda para frente: encontrado → qualificado → abordado → abriu → cadastrou. Pode pular, porque o cadastro pode chegar antes da abordagem. Descartado sai de qualquer etapa e não volta. "Não quero receber" marca descartado, grava a data e trava: nenhuma transição devolve à fila.

**Ligação com o cadastro.** São dois momentos, e só o segundo muda a etapa.

1. Cadastro público em `/parceiros` (`/api/parceiros/cadastro`) com o mesmo CNPJ: o prospecto **não muda de etapa**. O histórico ganha uma linha com a etapa atual, a data, o id do cadastro (`cadastroId`) e o texto `cadastro recebido (aguardando aprovação do Felipe)`. O mesmo cadastro não é registrado duas vezes.
2. O Felipe aprova o cadastro na tela Fornecedores (`mudarStatus` em `app/lib/parceirosServidor.ts`, status `aprovado`): a etapa vai para `cadastrou`, com a data, o id do cadastro e o texto `cadastro aprovado pelo Felipe`. Recusar não mexe no prospecto.

A gravação usa trava otimista: o update só vale se a etapa ainda é a lida no select. Se mudou no meio, não grava. O cadastro em si não muda. Se o prospecto está descartado ou marcou que não quer receber, nada acontece. Se a tabela ainda não existe, o cadastro e a aprovação seguem e o gancho falha em silêncio (há teste de servidor para isso em `tests/prospectorServidor.test.ts`).

A lista das qualificadas vem do banco já ordenada por `nota desc` antes do limite, e a tela reordena pela nota recalculada com os pesos atuais.

## Importador

É código: `app/lib/prospectorImportador.ts` (filtro, CSV, linha e regra de gravação, tudo puro), `app/lib/prospectorImportadorServidor.ts` (leitura, cursor e Supabase) e a rota `GET /api/prospector/importar`. Só lê e grava dados. Não manda mensagem de nenhum canal e não usa chave paga.

**Fonte.** Dados abertos de CNPJ da Receita Federal (`Estabelecimentos0..9.zip`, pasta do mês no compartilhamento público do Nextcloud da Receita, <https://arquivos.receitafederal.gov.br/index.php/s/YggdBLfdninEJX9>. O importador lê pelo WebDAV público: `GET https://arquivos.receitafederal.gov.br/public.php/webdav/{AAAA-MM}/Estabelecimentos{n}.zip`, com `Authorization: Basic base64("YggdBLfdninEJX9:")`, ou seja, o token do compartilhamento como usuário e senha vazia. O token é público, não é segredo. O endereço antigo `/dados/cnpj/dados_abertos_cnpj/` passou a responder 404 em 24/11/2026. Se o mês atual ainda não existir, cai para o mês anterior). O zip é lido em fluxo (cabeçalho local + deflate), linha a linha, sem guardar o arquivo. Razão social e porte ficam nos arquivos `Empresas*`, que são outro conjunto grande. Por isso, só para quem passa no filtro, o importador completa com a [BrasilAPI](https://brasilapi.com.br) (`/api/cnpj/v1/{cnpj}`), gratuita e sem chave. Nem a BrasilAPI nem a minhareceita listam por CNAE, então não servem sozinhas para descobrir os CNPJs.

**Filtro.** UF = SP, situação 02 (ativa) e CNAE principal ou secundário em `CNAES_PROSPECTO` (inclui o 1813-0/02).

**Gravação.** Upsert idempotente por CNPJ. Linha nova entra em `encontrado` com a nota de `notaDoProspect` e uma linha no histórico. Quem já existe só ganha dados cadastrais e nota: etapa e histórico não mudam. `descartado` e `opt_out` não são tocados. Nada é apagado. Não há regra documentada que mande a nota para `qualificado`, então o importador não faz isso: promover é decisão à parte.

**Volume e cursor.** No máximo 400 CNPJs e 240 s por execução (`maxDuration` da rota: 300 s). O cursor `{ mes, arquivo, offset }` fica no campo `prospectorImportador` do AppConfig. A execução seguinte reabre o arquivo, descarta `offset` bytes e continua; ao fim do arquivo passa ao próximo, e ao fim do arquivo 9 marca `concluido` até a Receita publicar o mês seguinte. **Falha da BrasilAPI (24/11/2026).** A chamada manda `user-agent` e repete até 3 vezes, com pausa curta, em 429, 5xx e erro de rede; 403 e outros 4xx não repetem. Se ainda assim falhar (qualquer status que não seja 404), o prospecto é gravado com o que já vem na linha do Estabelecimentos (nome fantasia, DDD+telefone, e-mail, CEP/endereço, UF, CNAEs, abertura), com a razão social vazia para completar depois; município e porte ficam vazios (o arquivo traz só o código do município). Numa linha que já existe, a razão social e os campos vazios não são sobrescritos. O cursor avança normalmente. A resposta traz `falhasCadastro` (quantos CNPJs caíram nisso) e, se havia falha e nenhum CNPJ foi gravado nem ignorado, `ok: false` com `erro` (status da primeira falha da BrasilAPI) e a rota responde 502. 404 continua sendo `semCadastro` (não grava). Se a pasta do mês ainda não existe, usa o mês anterior.

**Agendamento e acesso.** Entrada em `vercel.json` (uma vez por dia, 13h UTC) e rota liberada em `proxy.ts`. Autenticação igual a `/api/whatsapp/verificar`: com `CRON_SECRET` exige `Authorization: Bearer`; sem ele, só o `User-Agent` `vercel-cron/`. O `CRON_SECRET` é o que a Vercel já usa nos crons do projeto; não há secret novo. Para andar mais rápido que um lote por dia, chame a rota à mão com o Bearer ou aumente a frequência do cron (planos Pro).

**Rodar o importador à mão (uma vez, em produção).** Não espera o cron e não envia nada. A rota é a mesma do cron, com o mesmo Bearer:

```
curl -sS -m 300 -H "Authorization: Bearer $CRON_SECRET" https://<dominio-de-producao>/api/prospector/importar
```

`$CRON_SECRET` é o valor da variável de ambiente do projeto na Vercel. Resposta esperada: `{"ok":true,"lidos":...,"inseridos":N,"cursor":{...}}` (HTTP 200). Cada chamada trata até 400 CNPJs e avança o cursor; repita até `inseridos` aparecer em `prospectos_parceiros`. Leituras do resultado: 401 = segredo errado; 502 com `Receita respondeu NNN` = a fonte recusou ou o mês ainda não existe (nada é gravado, o cursor não anda); 500 = erro de banco, ver `erro`. Não liga `prospector_envio_ativo`.

**Diagnóstico de 24/11/2026.** O cron das 10h (13h UTC) não gravou nada porque a rota e a entrada do `vercel.json` só entraram na `main` às 10h38 (BRT), depois do horário; o primeiro disparo agendado é o de 25/11. A rota, o `vercel.json` (`0 13 * * *`) e a liberação em `proxy.ts` estão corretos na `main`. Se a chamada manual falhar, o `erro` devolvido indica a causa.

## Envio automático (primeiro contato e lembrete)

Código: `app/lib/prospectorEnvio.ts` (textos, horário, canais e recusa, tudo puro), `app/lib/prospectorEnvioServidor.ts` (Supabase, Evolution, Resend) e a rota `GET /api/prospector/enviar`. O texto está aprovado. **A chave `prospector_envio_ativo` (AppConfig) começa desligada** e nenhuma migração, seed ou teste a liga. Desligada, a rota devolve `{ ativo: false }` e não lê a base nem envia. Quem liga é o Felipe.

**Agendamento e acesso.** `vercel.json`: duas entradas no mesmo path, `0,30 11-22 * * 1-5` (8h00 a 19h30 em Brasília) e `0 23 * * 1-5` (20h00 em ponto; não se usa `*/30 11-23`, que dispararia 20h30). A rota confere o horário de verdade, em minutos no relógio de São Paulo: só segunda a sexta, das 8h00 às 20h00 em ponto (20h01 em diante é recusado), e recusa fora disso mesmo que o cron dispare. Autenticação igual às outras rotas de cron (`CRON_SECRET` em Bearer, ou só o `User-Agent` `vercel-cron/`); liberada em `proxy.ts`. Sem secret novo.

**Canais.** E-mail pela Resend (`enviarEmail`), de `ENYLA Embalagens <parceiros@enyla.com.br>` e com Reply-To `felipeonobrega2@gmail.com`. O Reply-To vale só para o Prospector (parâmetro opcional `opcoes` de `enviarEmail`); as outras mensagens seguem com `EMAIL_RESPONDER_PARA`. WhatsApp pela instância Evolution que já existe (o número do atendimento), só para celular brasileiro com 9 dígitos depois do DDD. Quem tem os dois canais recebe os dois no mesmo dia, com o mesmo passo.

**Qualificação.** `encontrado` com nota maior ou igual a `prospector_nota_minima` (AppConfig, padrão 1) e celular ou e-mail válido vira `qualificado`, com linha no histórico. `descartado` e `opt_out` nunca são reabertos. A cada execução olha os 1000 de maior nota que têm telefone ou e-mail preenchido.

**Filtro de público (issue #128).** Todos os CNAEs de `CNAES_PROSPECTO` continuam (pré-impressão 1821 e acabamentos 1822-9/99 são fornecedores que a operação precisa). Regras, em `app/lib/prospectorEnvio.ts`, aplicadas na qualificação/envio (vale para quem já está na base) e no importador (novos):
- **Encadernação/plastificação (1822-9/01) como único CNAE da lista**: não qualifica e o importador não importa.
- **CNAE da lista só como secundário** (principal fora da lista): não é cortado, mas exige nota mínima `max(prospector_nota_minima, NOTA_MINIMA_SO_SECUNDARIO)`; a constante vale 2. Principal na lista segue `prospector_nota_minima`. Sem CNAE principal registrado, segue o mínimo configurado.
- **Nome fora do ramo**: razão social ou nome fantasia com algum termo de `TERMOS_FORA_DO_RAMO` (inflável, balão, figurinha, brinquedo, festa…), sem acento e sem maiúsculas, por trecho. Para mudar a lista, edite o array. O importador não grava prospecto novo com esse nome (`ignorar`, motivo `fora do ramo`); quem já existe só tem os dados atualizados.

Nada é apagado: quem não serve fica na base em `encontrado`, não vira `qualificado` e não é abordado. O motivo não é gravado no histórico (a tabela não tem campo de motivo e gravar a cada execução repetiria a linha); `motivoNaoQualifica` devolve o texto para quem quiser consultar. Quem já estava `qualificado` e cai numa regra também sai da fila de primeiro contato. Sem mensagem nova, cobrança ou chave.

**Fila.** `qualificado`, em ordem de nota decrescente. Cota por canal (decisão do Felipe, 25/11/2026): **WhatsApp, no máximo 10 primeiros contatos por dia** (dia de São Paulo em que o envio saiu); **e-mail tem teto diário** (próximo parágrafo). Quem tem os dois canais: o e-mail sai mesmo com a cota do WhatsApp cheia; o WhatsApp só sai se ainda houver vaga (senão fica pendente para o próximo dia com vaga). Lembretes não entram na cota, mas só saem no mesmo horário.

**Limites por canal e espaçamento (26/11/2026, substitui o limite fixo de 10 por dia, o teto por env e o "e-mail sem teto" abaixo).** Os limites vivem no AppConfig: `prospector_limite_whatsapp_dia` (padrão **30** primeiros contatos por dia no WhatsApp; ausente, inválido ou 0 = padrão) e `prospector_limite_email_dia` (padrão **100** e-mails por dia, primeiro contato + lembrete; 0 = sem teto). A env `PROSPECTOR_TETO_EMAIL_DIA` deixou de valer. Com a Resend Free (100/dia, dividida com o transacional), baixe o valor do e-mail. Valem sempre: janela de 8h às 20h em dia útil, lista de exclusão (`opt_out`) e a trava contra envio duplicado. **Espaçamento, nunca em rajada:** cada canal só envia se já passou o espaçamento desde o último envio dele, lido do histórico do dia (vale entre execuções e dentro da mesma, e conta qualquer prospecto). WhatsApp: janela dividida pelo limite, ou seja, 1 a cada 24 minutos com 30 por dia. E-mail: no máximo 25 a cada 30 minutos, ou seja, 1 a cada 72 segundos. Para isso o cron de `/api/prospector/enviar` passou de hora em hora para a cada 2 minutos e depois para a cada minuto (`* 11-22 * * 1-5`, UTC): o espaçamento de 72 segundos segue valendo e impede rajada (no máximo 25 e-mails a cada 30 minutos).

**Teto diário de e-mail (25/11/2026, valor e env substituídos pelo parágrafo acima).** A Resend Free dá 100 e-mails por dia (dia UTC) por time, e o transacional a cliente (proposta, aprovação, sinal, arte, rastreio) usa a mesma cota. O Prospector manda no máximo `PROSPECTOR_TETO_EMAIL_DIA` e-mails por dia (env da Vercel): vazio ou inválido = **80**; `0` = sem teto (plano pago). A conta é feita no banco a cada execução, somando em `historico_etapas` de todos os prospectos os envios de e-mail do Prospector (primeiro contato e lembrete, `enviado` ou `reservado`) do dia de São Paulo; a execução para quando `feitosHoje + nestaExecucao >= teto`. O cron roda das 11h às 22h UTC (8h às 19h em SP), janela em que o dia de SP e o dia UTC da Resend coincidem. **A reserva de 20 por dia é para o que não é prospecção:** e-mail transacional a cliente e respostas da diretoria a quem respondeu ao Prospector não contam no teto. Se a Resend responder 429 de cota (`daily_quota_exceeded` ou `monthly_quota_exceeded`), `enviarEmail` não retenta e devolve `cota: true`; o Prospector para o e-mail pelo resto do dia, e essa falha (inclusive as já gravadas com a mensagem de cota) **não conta** para `MAX_FALHAS_POR_CANAL`: o lead volta para a fila sem penalidade. 429 de rate limit continua sendo retentado. A resposta de `executarEnvio` traz `emailHoje`, `tetoEmailDia` e `motivoParada` (`teto_diario`, `cota_resend` ou `limite_execucao`).

**Limite técnico por execução.** Sem teto diário não é um disparo só: cada execução manda no máximo `MAX_EMAILS_POR_EXECUCAO` e-mails (env `MAX_EMAILS_POR_EXECUCAO`; vazio, inválido ou 0 = padrão 4; 0 não é ilimitado) (primeiro contato e lembrete somados) e para depois de `ORCAMENTO_MS_POR_EXECUCAO` (90 s) dentro dos 120 s da rota (`maxDuration`). O restante sai no próximo cron (a cada 30 min). Toda execução (envio, teto, fora do horário, desligado, erro) marca a rotina `prospectorEnvio` no agendador, só com contagens e motivo de parada, nunca destinatário nem nome de gráfica.

**Limite da Resend.** A API aceita, por padrão, 10 requisições por segundo por time (compartilhado entre todas as chaves). `enviarEmail` (`app/lib/email.ts`) espera 350 ms entre chamadas (~3 por segundo, para sobrar para o resto do sistema) e, em resposta 429, respeita o `Retry-After` (mínimo 0,5 s, máximo 10 s) e tenta de novo até 3 vezes no total. O teto diário do Prospector está no parágrafo acima.

**Cadência.**

1. Primeiro contato. Pelo menos um canal com sucesso: etapa `abordado`, e o histórico guarda passo, canal, data e o texto.
2. Lembrete, 3 dias depois do primeiro contato, só se não houve resposta e só nos canais em que o primeiro contato saiu. Um só.
3. 3 dias depois do lembrete, sem resposta: etapa `encerrado_sem_resposta`. Nunca mais sai nada para aquele CNPJ. Não existe terceira mensagem.

**Idempotência.** Antes de enviar, a execução grava no histórico uma linha `reservado` (passo + canal), com trava otimista em `atualizado_em`. Só envia quem conseguiu gravar; um segundo disparo (retry, duas instâncias) enxerga a reserva. Depois do envio a linha vira `enviado` ou `falhou`. `reservado` sem desfecho (processo morreu no meio) conta como enviado: prefere-se perder um envio a mandar duas vezes. Só `falhou` libera nova tentativa, e só do canal que faltou, como o mesmo passo (até 3 falhas por canal). O mesmo telefone ou e-mail não recebe o mesmo passo por dois CNPJs, e contato de quem pediu para sair (`opt_out`) nunca recebe, por nenhum CNPJ.

**Resposta.** O que chega pela Evolution fica em `whatsapp_mensagens`. A cada execução (dentro do horário), mensagem recebida (`from_me = false`) depois do primeiro contato, de um `jid` `...@s.whatsapp.net` cujo número casa com o telefone do prospecto (com ou sem o 9 extra), marca `respondeu` e para a cadência. Se o texto é recusa clara ("não quero receber", "pare de enviar", "sem interesse", "não"...), marca `opt_out` (`descartado` + `opt_out_em`) e nunca mais envia. A resposta segue para o atendimento que já existe. **Este envio não cria resposta automática nova e não manda a frase de despedida.**

**Limitações.**

- Resposta de e-mail: **entra no sistema quando a entrada está ligada**. O Resend recebe em `respostas.enyla.com.br` (inbound) e chama o webhook `POST /api/prospector/inbound` (evento `email.received`, assinatura Svix com `RESEND_WEBHOOK_SECRET`; o corpo vem de `GET /emails/receiving/{email_id}`). O remetente é casado com `prospectos_parceiros.email`; o texto fica em `prospectos_emails_recebidos` (único por `email_id`, então o retry não repete nada); recusa clara vira `descartado` + `opt_out`, senão `abordado` vira `respondeu` ("respondeu por e-mail"), e a cadência para. Não envia nada. Remetente sem prospecto só é registrado. **Ligar:** (1) rodar `supabase/migrations/20261126_prospectos_emails_recebidos.sql`; (2) no painel da Resend, criar o webhook para `https://app.enyla.com.br/api/prospector/inbound` (`email.received`) e gravar o signing secret na Vercel (Production) em `RESEND_WEBHOOK_SECRET`; (3) acrescentar o MX de `respostas` na Cloudflare, com o valor do painel da Resend; (4) só com a entrada verificada, preencher `PROSPECTOR_REPLY_TO` com `parceiros@respostas.enyla.com.br`. **Enquanto `PROSPECTOR_REPLY_TO` estiver vazia**, o Reply-To continua o Gmail do Felipe e a resposta de e-mail **não para a cadência sozinha**. Por isso o lembrete e o encerramento por falta de resposta continuam suspensos para quem recebeu o primeiro contato por e-mail (`LEMBRETE_EMAIL_ATIVO = false` em `app/lib/prospectorEnvio.ts`; o prospecto não vai para `encerrado_sem_resposta`). Quem foi abordado só por WhatsApp segue a cadência normal. Enquanto isso, o Felipe olha o Gmail e marca à mão (`respondeu` ou `opt_out`). A flag só deve voltar a `true` com a entrada verificada.
- Resposta por WhatsApp de um contato que chega com `jid` `@lid` (sem o número) não é casada com o prospecto.
- A tela do funil conta só as etapas antigas; `respondeu` e `encerrado_sem_resposta` ainda não aparecem nela.
- O agente de atendimento que já existe continua tratando as conversas que entram. Este PR não muda isso.

**Migração.** `supabase/migrations/20261125_prospectos_envio_etapas.sql`: solta e recria a constraint de etapa com `respondeu` e `encerrado_sem_resposta`. Só aditiva, sem apagar nem alterar dado. O Felipe roda uma vez no SQL Editor **antes** de ligar a chave.

### Textos finais
Primeiro contato (texto fixo, sem IA, igual em qualquer horário):

```
Oi, tudo bem? Sou da ENYLA. A gente recebe pedidos de embalagens e impressos do Brasil todo e passa para gráficas parceiras os serviços que elas fazem. Se vocês pegam serviço de terceiro, o cadastro é gratuito e leva uns 5 minutos: https://app.enyla.com.br/parceiros?utm_source={email|whatsapp}&utm_medium=prospector
```
Assunto do e-mail: `Parceria ENYLA: serviços para gráficas`. No e-mail, o link do texto é trocado pelo link rastreado `/api/prospector/r/[token]` (o HTML leva também o pixel de abertura `/api/prospector/o/[token]`), que registra o clique e encaminha (302) a `/parceiros?utm_source=email&utm_medium=prospector`. No WhatsApp o link leva `utm_source=whatsapp`. O primeiro contato está liberado (`PRIMEIRO_CONTATO_PAUSADO = false`), com o limite de 10 por dia útil.

Lembrete único, 3 dias depois, sem resposta:

```
Oi, tudo bem? Sou da ENYLA, falei com vocês há pouco. Só para saber se vocês pegam serviço de terceiro de outras gráficas.
```

### Textos de referência (só para o atendimento humano; nada disto sai sozinho)

Sim, Como funciona, Tipo de serviço, Quanto paga, Qual volume, Quem são vocês, Como pegaram meu contato, Tem contrato, resposta ao "não" e a passagem para o Felipe estão no texto do pedido (issue #11). Regras: pagamento é 50% na entrada e 50% na retirada, valor e forma combinados antes de cada pedido; não afirmar Pix nem transferência; não prometer volume, ganho fixo nem citar os valores ilustrativos da página; não citar Jerograf nem Villa.

Resposta ao "não" (não é enviada automaticamente; o Prospector só marca o opt-out):

```
Obrigado pelo retorno. Não vamos voltar a escrever. Um abraço, ENYLA.
```

## Resposta dos diretores aos e-mails (porta externa)

A CCO e a CMO respondem aos prospectos pela porta (`app/api/externo/route.ts`), sem depender do Gmail do Felipe. Código em `app/lib/respostaProspecto.ts`.

**Ação** `POST {acao:"responder_prospecto", prospecto_id, texto, assunto?}`, só chaves do CCO e da CMO (outras: 403).
- Destinatário = `prospectos_parceiros.email` do prospecto. O corpo nunca escolhe o endereço.
- Recusa com 409 se `opt_out` ou etapa `descartado`. Sem e-mail válido: 422.
- Se o e-mail ou o CNPJ casar com um cliente de nível A, B, C ou indefinido (`nivelCliente`), não envia: 409 com `destino: "fila_aprovo"`; o caminho é `ordenar_funcionario`, que segue no Aprovo do Felipe. Falha ao ler o cadastro de clientes conta como cliente.
- Remetente `parceiros@enyla.com.br`. `reply_to` = `PROSPECTOR_REPLY_TO` se preenchida, senão o atual (`REMETENTE_REPLY_TO`). Assunto padrão `Re: ` + `ASSUNTO_EMAIL`.
- Enviado: 200 `{ ok, enviado, id }` e o `historico_etapas` do prospecto ganha `{ resposta: { canal: "email", diretor, em } }`, sem mudar a etapa e sem contar como envio do Prospector.

**Fila.** Migração só aditiva `supabase/migrations/20261128_emails_saida_fila.sql` (tabela `emails_saida_fila`, RLS ligada e sem políticas; o app usa a service key). O Felipe roda uma vez no SQL Editor. A ação grava `na_fila` antes de enviar, para nada se perder. Cota da Resend esgotada (429 diária ou mensal; Free: 100/dia, dia UTC, volta às 21h de Brasília) ou 5xx: fica `na_fila` e a resposta é 202 `{ fila: true, tentaDe: "21:00 de Brasília" }`. O cron `/api/prospector/fila-respostas` (a cada 15 minutos, `CRON_SECRET` como os outros, sem janela de horário) envia os mais antigos primeiro, só os que estão na fila há mais de 2 minutos. Cota esgotada não conta tentativa e encerra a rodada; outro erro conta, e na 3ª vira `falhou`. Prospecto que pediu para sair depois de entrar na fila não recebe (vira `falhou`).

**Cota separada.** Estes envios não entram no teto do Prospector (#136): vivem em outra tabela e não deixam `envio` no histórico. Teto próprio de `RESPOSTAS_TETO_EMAIL_DIA` (padrão 20) por dia de São Paulo, somando ação e cron; acima disso fica `na_fila` para o dia seguinte (202 com `tentaDe`).

**Leitura** `GET ?o=respostas_prospector` (CCO e CMO): teto, enviados hoje, restante, a fila (`naFila`), `falhou` e `enviadosHojeLista`, com status, tentativas e último erro, sem o corpo do e-mail.

Não mexe em chave, DNS, cobrança nem nos textos do Prospector, e não apaga dado.

## Funil de e-mail: abriu, entrega e bounce (issue #208)

Antes, nada gravava a etapa `abriu`. Agora:

- **Id da Resend.** Ao marcar o e-mail `enviado`, o `envio` no `historico_etapas` guarda `resendId` (o `id` devolvido pela Resend) e, no primeiro contato, um `token` aleatório do link. Nenhum dado do prospecto vai em log nem no token. Quem já está `enviado` não é reenviado; os 219 de 25/11 não têm `resendId` (os eventos deles não casam, e tudo bem).
- **Eventos.** `POST /api/prospector/inbound` (mesmo endereço e mesma assinatura Svix do `email.received`) também trata `email.delivered`, `email.bounced`, `email.opened` e `email.clicked`, casando por `data.email_id` = `resendId` (`app/lib/prospectorEventosServidor.ts`). `delivered`/`bounced` gravam `entrega` (`entregue`/`bounce`) no envio e **não** mudam `status` nem etapa (bounce não reenvia nem descarta). `opened`/`clicked` gravam `abriuEm`/`cliqueEm` e levam `abordado` (ou `encerrado_sem_resposta`) a `abriu`; quem já respondeu ou cadastrou não anda para trás. Repetição do mesmo evento não grava de novo. E-mail que não é do Prospector (proposta, aprovação etc.) também dispara esses eventos e é ignorado com 200.
- **Redirect.** `GET /api/prospector/r/[token]` (fora do login) marca clique + `abriu` e responde 302 para `/parceiros`. Token inválido ou desconhecido redireciona do mesmo jeito. Não usa `/api/d/`. Aviso: filtros de segurança de e-mail às vezes abrem links sozinhos, então `abriu` por clique pode ter falso positivo; o pixel de abertura também é impreciso (proxy de imagem). Leia `abriu` como sinal, não como certeza.

**O que precisa estar ligado na Resend** (nada disto é feito pelo código; chaves e envs ficam com o Felipe):

1. **Webhook** para `https://app.enyla.com.br/api/prospector/inbound` com os eventos `email.received`, `email.delivered`, `email.bounced`, `email.opened` e `email.clicked`, e o signing secret em `RESEND_WEBHOOK_SECRET` (Vercel, Production). Sem o secret a rota recusa com 503.
2. **Rastreio no domínio.** No painel da Resend, em Domains → o domínio de envio, ligar **Open tracking** e **Click tracking** (sem isso `email.opened`/`email.clicked` não disparam; o link rastreado da ENYLA continua funcionando sozinho como sinal de clique).
3. **Inbound/MX** de `respostas.enyla.com.br` na Cloudflare, com o valor do painel da Resend, e a migração `supabase/migrations/20261126_prospectos_emails_recebidos.sql` rodada.
4. **`PROSPECTOR_REPLY_TO`** = `parceiros@respostas.enyla.com.br`, só depois de o inbound estar verificado. Enquanto estiver vazia o Reply-To é o Gmail e a resposta não entra no sistema (`respondeu` fica em 0).

## Abertura do e-mail ("Abriram")

O `abriu` vem de três fontes: o evento `email.opened` do webhook da Resend (`/api/prospector/inbound`, exige `RESEND_WEBHOOK_SECRET`), o clique no link rastreado (`/api/prospector/r/[token]`) e o pixel próprio de abertura (`/api/prospector/o/[token]`, GIF 1x1 no HTML do primeiro contato, sem depender do webhook). Quando falta o segredo, o painel mostra um aviso. O pixel só vale para e-mails enviados depois desta mudança. Clientes que bloqueiam imagens não contam; o Apple Mail com proteção de privacidade pode contar abertura sem o leitor abrir.
