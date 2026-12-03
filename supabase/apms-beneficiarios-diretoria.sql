-- Identificação por função no resumo existente; sem novos grants ou acesso aos contratos.
alter table public.apms_diretoria_resumo add column if not exists beneficiarios jsonb not null default '[]'::jsonb;
create or replace function fat_private.apms_recalcular_resumo_diretoria()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
 perform pg_catalog.pg_advisory_xact_lock(102734,271126);
 delete from public.apms_diretoria_resumo where competencia is not null;
 insert into public.apms_diretoria_resumo
 (competencia,apm,apm_nome,filial_id,filial_nome,uf,contratos,valor_apm,valor_vendedor,valor_gerente,data_inicio,atualizado_em,beneficiarios)
 with base as (
 select c.*,coalesce(c.branch_id,'nao-identificada') fid,coalesce(b.name,'Filial não identificada') fname,coalesce(b.state,c.state,'') estado,
 case c.consultant when 'RENAN' then 'Renan' when 'DANIELA' then 'Daniela' when 'LUANA' then 'Luana' when 'CAROLINY' then 'Caroliny' else c.consultant end anome
 from public.apms_campaign_claims c left join public.apms_campaign_branches b on b.id=c.branch_id
 ), pessoas as (
 select competence,consultant,fid,fname,estado,v.cargo,v.nome,sum(v.valor) valor
 from base cross join lateral (values ('APM',nullif(trim(anome),''),apm_amount),('Vendedor',nullif(trim(seller),''),seller_amount),('Gerente',nullif(trim(manager),''),manager_amount)) v(cargo,nome,valor)
 group by competence,consultant,fid,fname,estado,v.cargo,v.nome
 ), detalhes as (
 select competence,consultant,fid,fname,estado,jsonb_agg(jsonb_build_object('cargo',cargo,'nome',nome,'valor',valor) order by cargo,nome) beneficiarios
 from pessoas group by competence,consultant,fid,fname,estado
 )
 select b.competence,b.consultant,b.anome,b.fid,b.fname,b.estado,count(*)::integer,sum(b.apm_amount),sum(b.seller_amount),sum(b.manager_amount),min((b.created_at at time zone 'America/Sao_Paulo')::date),now(),d.beneficiarios
 from base b join detalhes d on d.competence=b.competence and d.consultant=b.consultant and d.fid=b.fid and d.fname=b.fname and d.estado=b.estado
 group by b.competence,b.consultant,b.anome,b.fid,b.fname,b.estado,d.beneficiarios;
 return null;
end;
$function$;
-- Atualiza somente a identificação nos resumos já publicados, preservando valores e contratos.
with pessoas as (
 select c.competence,c.consultant,coalesce(c.branch_id,'nao-identificada') fid,coalesce(b.state,c.state,'') estado,v.cargo,v.nome,sum(v.valor) valor
 from public.apms_campaign_claims c left join public.apms_campaign_branches b on b.id=c.branch_id
 cross join lateral (values ('APM',nullif(trim(case c.consultant when 'CAROLINY' then 'Caroliny' when 'RENAN' then 'Renan' when 'DANIELA' then 'Daniela' when 'LUANA' then 'Luana' else c.consultant end),''),c.apm_amount),('Vendedor',nullif(trim(c.seller),''),c.seller_amount),('Gerente',nullif(trim(c.manager),''),c.manager_amount)) v(cargo,nome,valor)
 group by c.competence,c.consultant,coalesce(c.branch_id,'nao-identificada'),coalesce(b.state,c.state,''),v.cargo,v.nome
), detalhes as (
 select competence,consultant,fid,estado,jsonb_agg(jsonb_build_object('cargo',cargo,'nome',nome,'valor',valor) order by cargo,nome) beneficiarios
 from pessoas group by competence,consultant,fid,estado
)
update public.apms_diretoria_resumo r set beneficiarios=d.beneficiarios from detalhes d where r.competencia=d.competence and r.apm=d.consultant and r.filial_id=d.fid and r.uf=d.estado;
