-- Social seller (Instagram), parte 1: conversas recebidas. Só aditiva: cria tabelas novas; nada é apagado nem alterado.
-- Rodar no SQL Editor do Supabase.
create table if not exists social_threads (
  id                  uuid primary key default gen_random_uuid(),
  canal               text not null default 'instagram',
  igsid               text not null,                       -- id do contato no Instagram (escopo do app)
  handle              text,                                -- @usuario
  nome                text,
  ultima_mensagem     text,                                -- última mensagem do lead
  ultima_mensagem_em  timestamptz,
  janela_24h_ate      timestamptz,                         -- última mensagem do lead + 24 horas (resposta livre)
  janela_7d_ate       timestamptz,                         -- última mensagem do lead + 7 dias (tag HUMAN_AGENT)
  estado              text not null default 'novo' check (estado in ('novo','em_conversa','mql','descartado','nao_quer_receber')),
  kanban_card_id      text,                                -- vínculo opcional com o card do Kanban
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  unique (canal, igsid)
);
create index if not exists social_threads_atualizado_idx on social_threads (atualizado_em desc);

create table if not exists social_mensagens (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references social_threads(id),
  canal       text not null default 'instagram',
  tipo        text not null check (tipo in ('dm','comentario','mencao','resposta_story')),
  direcao     text not null default 'recebida' check (direcao in ('recebida','enviada')),
  externo_id  text not null,                               -- mid da DM ou id do comentário (evita gravar duas vezes)
  texto       text,
  midia_id    text,
  enviada_em  timestamptz not null,
  criado_em   timestamptz not null default now(),
  unique (canal, externo_id)
);
create index if not exists social_mensagens_thread_idx on social_mensagens (thread_id, enviada_em desc);

alter table social_threads enable row level security;     -- só o servidor (chave de serviço) acessa
alter table social_mensagens enable row level security;
