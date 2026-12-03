create table if not exists public.funilaria_participantes (
 id uuid primary key default gen_random_uuid(), nome text not null check(length(trim(nome)) between 3 and 160), filial text not null,
 ativo boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index if not exists funilaria_participante_nome_filial on public.funilaria_participantes (lower(trim(nome)),filial);
create table if not exists public.funilaria_lancamentos (
 id uuid primary key default gen_random_uuid(), participante_id uuid not null references public.funilaria_participantes(id),
 competencia text not null check(competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'), nome text not null, filial text not null,
 cargo text not null default 'Consultor de Funilaria', faturamento numeric(18,2) not null check(faturamento between 0 and 1000000000000),
 "margemPecas" numeric(7,3) not null check("margemPecas" between -100 and 100), "osAcima70" integer not null check("osAcima70">=0),
 observacao text not null default '' check(length(observacao)<=1000), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(participante_id,competencia)
);
create index if not exists funilaria_lancamentos_competencia_filial on public.funilaria_lancamentos(competencia,filial);
create or replace function public.preparar_registro_funilaria() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.updated_at=clock_timestamp();
 if TG_TABLE_NAME='funilaria_lancamentos' then
  select p.nome,p.filial into new.nome,new.filial from public.funilaria_participantes p where p.id=new.participante_id;
  if new.nome is null then raise exception 'Participante não encontrado'; end if;
 end if;
 return new;
end $$;
drop trigger if exists funilaria_participantes_atualizar on public.funilaria_participantes;
create trigger funilaria_participantes_atualizar before insert or update on public.funilaria_participantes for each row execute function public.preparar_registro_funilaria();
drop trigger if exists funilaria_lancamentos_atualizar on public.funilaria_lancamentos;
create trigger funilaria_lancamentos_atualizar before insert or update on public.funilaria_lancamentos for each row execute function public.preparar_registro_funilaria();
alter table public.funilaria_participantes enable row level security;
alter table public.funilaria_lancamentos enable row level security;
-- Mesmo modelo operacional dos módulos públicos Pix/CRM, sem credenciais privilegiadas no cliente.
grant select,insert,update on public.funilaria_participantes,public.funilaria_lancamentos to anon,authenticated;
create policy funilaria_participantes_leitura on public.funilaria_participantes for select to anon,authenticated using(true);
create policy funilaria_participantes_insercao on public.funilaria_participantes for insert to anon,authenticated with check(true);
create policy funilaria_participantes_edicao on public.funilaria_participantes for update to anon,authenticated using(true) with check(true);
create policy funilaria_lancamentos_leitura on public.funilaria_lancamentos for select to anon,authenticated using(true);
create policy funilaria_lancamentos_insercao on public.funilaria_lancamentos for insert to anon,authenticated with check(true);
create policy funilaria_lancamentos_edicao on public.funilaria_lancamentos for update to anon,authenticated using(true) with check(true);
revoke all on function public.preparar_registro_funilaria() from public;
