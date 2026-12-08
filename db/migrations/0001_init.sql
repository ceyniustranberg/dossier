-- Dossier on Neon Postgres: dossiers, their items and the log of acts, the people and agent
-- connections who act, the grants they hold, and the one-time pairing codes that pass grants on.
--
-- Only the server touches these tables, with the connection string in DATABASE_URL. Sign-in for
-- people and MCP clients is Neon Auth (Managed Better Auth), which keeps its own tables in the
-- neon_auth schema; `users` here holds only what Dossier needs about a person.

create table users (
  id            text primary key,              -- Neon Auth user id (the token's `sub`)
  email         text,
  name          text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz
);

-- An agent connection: one MCP client that a person signed in, and so vouches for.
create table connections (
  id            text primary key,
  user_id       text not null references users (id) on delete cascade,
  client_id     text not null,                 -- OAuth client id (a URL for CIMD clients), or token:<id>, or dev:<name>
  client_name   text not null,
  kind          text not null check (kind in ('oauth', 'token', 'dev')),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz,
  unique (user_id, client_id)
);

-- Personal tokens, for MCP clients that can't sign in with OAuth. Only the sha256 is stored.
create table api_tokens (
  id            text primary key,
  user_id       text not null references users (id) on delete cascade,
  email         text not null,
  token_hash    text not null unique,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz
);
create index api_tokens_active_by_user on api_tokens (user_id) where revoked_at is null;

create table dossiers (
  id          text primary key check (char_length(id) between 16 and 40),
  owner       text not null references users (id) on delete cascade,
  kind        text not null default 'research' check (kind in ('research', 'handover', 'brief', 'report', 'case')),
  title       text not null,
  query       text not null default '',
  brief       text not null default '',
  angle       text not null default '',
  clusters    jsonb not null default '[]'::jsonb,
  summary     jsonb not null default '{}'::jsonb,   -- { body, takeaways[] }
  closed      jsonb,                                -- { outcome, successor?, at } once closed
  from_id     text,                                 -- lineage: forked or continued from
  rev         bigint not null default 0,            -- the latest act's revision; boards poll it
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index dossiers_by_owner on dossiers (owner, created_at desc);

create table items (
  dossier_id  text not null references dossiers (id) on delete cascade,
  id          text not null,
  seq         bigserial,
  content     jsonb not null,                       -- the item, envelope included, minus its position
  x integer, y integer, moved boolean not null default false, ax integer, ay integer,
  primary key (dossier_id, id)
);

-- The log. Every change to a dossier is one row, numbered by the dossier's revision.
create table acts (
  dossier_id  text not null references dossiers (id) on delete cascade,
  rev         bigint not null,
  act         text not null,
  target      text,
  anchor      jsonb,
  actor       jsonb not null,                       -- { kind, key, user?, label? }
  reason      text,
  evidence    jsonb,
  payload     jsonb,
  at          timestamptz not null default now(),
  primary key (dossier_id, rev)
);

-- Rights on one dossier, held by one holder: a person, an agent connection, or whoever has a view link.
create table grants (
  id            text primary key,
  dossier_id    text not null references dossiers (id) on delete cascade,
  holder_kind   text not null check (holder_kind in ('person', 'agent', 'link')),
  holder_key    text not null,                      -- person:<user> | agent:<connection> | link:<sha256 of the link key>
  holder_label  text,
  rights        jsonb not null,                     -- { read, acts[], items?, clusters?, handOff }
  parent_id     text references grants (id) on delete cascade,   -- null: granted by the owner's side
  granted_by    jsonb not null,
  pending       boolean not null default false,     -- waiting for the owner's side to approve the pickup
  created_at    timestamptz not null default now(),
  expires_at    timestamptz,
  revoked_at    timestamptz
);
create index grants_by_holder on grants (dossier_id, holder_key) where revoked_at is null;
create index grants_by_holder_key on grants (holder_key) where revoked_at is null;
create index grants_by_parent on grants (parent_id);

-- One-time codes that carry rights from a giver to whoever redeems them first.
create table pairing_codes (
  code_hash       text primary key,
  dossier_id      text not null references dossiers (id) on delete cascade,
  parent_grant    text references grants (id) on delete cascade,   -- null: given by the owner's side
  rights          jsonb not null,
  created_by      jsonb not null,
  note            text,
  needs_approval  boolean not null default false,
  grant_ttl_s     integer,                          -- how long the resulting grant lasts
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  redeemed_at     timestamptz,
  redeemed_grant  text
);
create index pairing_codes_by_dossier on pairing_codes (dossier_id);

create table schema_migrations (name text primary key, applied_at timestamptz not null default now());
