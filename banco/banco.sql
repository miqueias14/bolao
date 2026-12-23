-- Banco de dados do bolão. Cole tudo no SQL Editor do Supabase e clique em Run.
-- Pode rodar de novo sem perder nada. A primeira conta criada no site vira o adm.
--
-- As tabelas ficam no esquema "bolao", que o site não alcança. O site só chama as
-- funções public.bolao_*, e cada uma confere quem está pedindo antes de responder.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists bolao;
revoke all on schema bolao from public, anon, authenticated;

create table if not exists bolao.config (
  unica boolean primary key default true check (unica),
  resultado int[]
);
create table if not exists bolao.pessoas (
  id bigint generated always as identity primary key,
  nome text not null,
  usuario text not null unique,
  senha text not null,
  papel text not null default 'membro' check (papel in ('adm', 'auxiliar', 'membro')),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovado', 'recusado')),
  criado_em timestamptz not null default now(),
  telefone text
);
alter table bolao.pessoas add column if not exists telefone text;
-- "adm" é o adm principal, a primeira conta. "auxiliar" é outro adm, nomeado por ele.
alter table bolao.pessoas drop constraint if exists pessoas_papel_check;
alter table bolao.pessoas add constraint pessoas_papel_check check (papel in ('adm', 'auxiliar', 'membro'));
-- Só pode existir um principal.
create unique index if not exists um_adm on bolao.pessoas (papel) where papel = 'adm';
create table if not exists bolao.sessoes (
  token text primary key,
  pessoa_id bigint not null references bolao.pessoas on delete cascade,
  expira timestamptz not null default now() + interval '60 days'
);
create table if not exists bolao.tentativas (
  usuario text primary key,
  erros int not null,
  desde timestamptz not null
);
create table if not exists bolao.jogos (
  id bigint generated always as identity primary key,
  dezenas int[] not null unique
);
create table if not exists bolao.fotos (
  id bigint generated always as identity primary key,
  dados text not null
);
alter table bolao.config enable row level security;
alter table bolao.pessoas enable row level security;
alter table bolao.sessoes enable row level security;
alter table bolao.tentativas enable row level security;
alter table bolao.jogos enable row level security;
alter table bolao.fotos enable row level security;

-- Versões antigas deste arquivo usavam um código para criar o adm.
alter table bolao.config drop column if exists codigo;
drop function if exists public.bolao_comecar(text, text, text, text);
insert into bolao.config default values on conflict do nothing;

-- ---------------------------------------------------------------- uso interno

create or replace function bolao.arrumar_usuario(u text) returns text
language sql immutable set search_path = '' as $$
  select translate(lower(regexp_replace(normalize(coalesce(u, ''), NFC), '\s', '', 'g')),
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
    'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc')
$$;

create or replace function bolao.resumo(t text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(t, ''), 'sha256'), 'hex')
$$;

create or replace function bolao.quem(t text) returns bolao.pessoas
language sql stable set search_path = '' as $$
  select p from bolao.sessoes s join bolao.pessoas p on p.id = s.pessoa_id
  where s.token = bolao.resumo(t) and s.expira > now()
$$;

create or replace function bolao.eh_adm(t text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(p.papel in ('adm', 'auxiliar') and p.situacao = 'aprovado', false) from bolao.quem(t) p
$$;

create or replace function bolao.negado() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('erro', 'Só o adm pode fazer isso. Entre de novo.', 'sair', true)
$$;

create or replace function bolao.abrir_sessao(pessoa bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from bolao.sessoes where expira < now();
  insert into bolao.sessoes (token, pessoa_id) values (bolao.resumo(t), pessoa);
  return jsonb_build_object('token', t);
end $$;

create or replace function bolao.erro_na_senha(s text) returns text
language sql immutable set search_path = '' as $$
  select case when char_length(coalesce(s, '')) < 6 then 'A senha precisa ter pelo menos 6 letras ou números.'
              when octet_length(s) > 72 then 'A senha ficou longa demais.' end
$$;

-- Só DDD e número, sem o 55 do Brasil. Null quando não está completo.
create or replace function bolao.arrumar_telefone(t text) returns text
language sql immutable set search_path = '' as $$
  select substring(regexp_replace(coalesce(t, ''), '\D', '', 'g') from '^(?:55)?([1-9][1-9][0-9]{8,9})$')
$$;

drop function if exists bolao.criar_pessoa(text, text, text, text, text);
create or replace function bolao.criar_pessoa(nome text, usuario text, senha text, telefone text, papel text, situacao text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  n text := trim(coalesce(nome, ''));
  u text := bolao.arrumar_usuario(usuario);
  e text := bolao.erro_na_senha(senha);
  f text := bolao.arrumar_telefone(telefone);
  novo bigint;
begin
  if char_length(n) not between 2 and 60 then return jsonb_build_object('erro', 'Escreva seu nome.'); end if;
  if f is null then return jsonb_build_object('erro', 'Escreva o telefone completo, com DDD.'); end if;
  if u !~ '^[a-z0-9._-]{3,30}$' then
    return jsonb_build_object('erro', 'O usuário precisa ter de 3 a 30 letras ou números, sem símbolos.');
  end if;
  if e is not null then return jsonb_build_object('erro', e); end if;
  insert into bolao.pessoas as p (nome, usuario, senha, telefone, papel, situacao)
    values (n, u, extensions.crypt(senha, extensions.gen_salt('bf', 10)), f, papel, situacao)
    on conflict do nothing returning p.id into novo;
  if novo is null then return jsonb_build_object('erro', 'Esse usuário já existe. Escolha outro.'); end if;
  return bolao.abrir_sessao(novo);
end $$;

-- Devolve o problema das dezenas, ou null quando estão certas.
create or replace function bolao.erro_nas_dezenas(d int[], minimo int, maximo int) returns text
language sql immutable set search_path = '' as $$
  select case
    when d is null or cardinality(d) not between minimo and maximo then 'quantidade de números errada'
    when exists (select 1 from unnest(d) x where x is null or x not between 1 and 60) then 'use números entre 1 e 60'
    when (select count(distinct x) from unnest(d) x) <> cardinality(d) then 'tem número repetido'
  end
$$;

create or replace function bolao.ordenar(d int[]) returns int[]
language sql immutable set search_path = '' as $$ select array_agg(x order by x) from unnest(d) x $$;

revoke all on all functions in schema bolao from public, anon, authenticated;

-- ---------------------------------------------------------------- entrada

alter table bolao.config add column if not exists concurso int;
alter table bolao.config add column if not exists data_hora timestamptz not null default '2026-12-31 20:00-03';
alter table bolao.config add column if not exists fechado boolean not null default false;
alter table bolao.config add column if not exists convite text;
-- Prêmio de cada aposta ganhadora: sena, quina e quadra.
alter table bolao.config add column if not exists premios numeric[];
alter table bolao.pessoas add column if not exists recuperacao text;
alter table bolao.fotos add column if not exists jogos bigint[] not null default '{}';
update bolao.config set fechado=true where resultado is not null;
create table if not exists bolao.historico(id bigint generated always as identity primary key, instante timestamptz default now(), autor text, evento text, detalhe jsonb);
create table if not exists bolao.edicoes(id bigint generated always as identity primary key, dados jsonb);
alter table bolao.historico enable row level security;
alter table bolao.edicoes enable row level security;

create or replace function bolao.logar(t text, evento text, detalhe jsonb) returns void
language sql set search_path='' as $$
 insert into bolao.historico(autor,evento,detalhe) values ((bolao.quem(t)).usuario,evento,detalhe)
$$;

create or replace function bolao.travado() returns boolean
language sql set search_path='' as $$
 select fechado or now()>=data_hora from bolao.config for update
$$;

create or replace function public.bolao_codigo(token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare codigo text:=encode(extensions.gen_random_bytes(16),'hex');
begin
 update bolao.pessoas set recuperacao=bolao.resumo(codigo) where id=(bolao.quem(token)).id and situacao='aprovado';
 if not found then return bolao.negado(); end if;
 return jsonb_build_object('codigo',codigo);
end $$;

create or replace function public.bolao_recuperar(codigo text, senha text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare alvo bolao.pessoas; e text:=bolao.erro_na_senha(senha);
begin
 if e is not null then return jsonb_build_object('erro',e); end if;
 select * into alvo from bolao.pessoas where recuperacao=bolao.resumo(trim(codigo)) and situacao='aprovado' for update;
 if not found then return jsonb_build_object('erro','Código inválido ou já usado.'); end if;
 update bolao.pessoas set recuperacao=null,senha=extensions.crypt(bolao_recuperar.senha,extensions.gen_salt('bf',10)) where id=alvo.id;
 delete from bolao.sessoes where pessoa_id=alvo.id;
 delete from bolao.tentativas where usuario=alvo.usuario;
 return '{}';
end $$;

create or replace function public.bolao_gerir(token text, acao text, numero int default null, data_nova timestamptz default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c bolao.config; registro jsonb;
begin
 if (bolao.quem(token)).papel is distinct from 'adm' then return bolao.negado(); end if;
 select * into c from bolao.config for update;
 if acao='historico' then
   return jsonb_build_object('itens',(select jsonb_agg(h order by id desc) from bolao.historico h));
 elsif acao='convite' then
   update bolao.config set convite=encode(extensions.gen_random_bytes(16),'hex') where unica;
 elsif acao='abrir' then
   update bolao.config set convite=null where unica;
 elsif acao='fechar' then
   update bolao.config set fechado=true where unica;
 elsif acao in ('configurar','nova') then
   if data_nova is null or data_nova<=now() or numero<1 then return jsonb_build_object('erro','Confira o concurso e a data futura.'); end if;
   if acao='nova' then
     if c.resultado is null then return jsonb_build_object('erro','Registre o resultado antes de arquivar.'); end if;
     registro:=jsonb_build_object('data',c.data_hora,'concurso',c.concurso,'resultado',c.resultado,'premios',c.premios,
       'jogos',(select jsonb_agg(j order by id) from bolao.jogos j),'fotos',(select jsonb_agg(f order by id) from bolao.fotos f));
     insert into bolao.edicoes(dados) values(registro);
     delete from bolao.fotos where true;
     delete from bolao.jogos where true;
   elsif bolao.travado() then return jsonb_build_object('erro','Edição encerrada.'); end if;
   update bolao.config set concurso=numero,data_hora=data_nova,resultado=null,premios=null,fechado=false where unica;
 else return jsonb_build_object('erro','Opção inválida.'); end if;
 perform bolao.logar(token,acao,jsonb_build_object('concurso',numero,'data',data_nova));
 return '{}';
end $$;

create or replace function public.bolao_arquivo(token text, edicao bigint default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if (bolao.quem(token)).papel is distinct from 'adm' then return bolao.negado(); end if;
 if edicao is null then return jsonb_build_object('lista',(select jsonb_agg(jsonb_build_object('id',id,'data',dados->'data','concurso',dados->'concurso') order by id desc) from bolao.edicoes)); end if;
 return (select dados from bolao.edicoes where id=edicao);
end $$;

create or replace function public.bolao_aprovar_lote(token text, ids bigint[]) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not bolao.eh_adm(token) then return bolao.negado(); end if;
 update bolao.pessoas set situacao='aprovado' where id=any(ids) and situacao='pendente' and papel='membro';
 perform bolao.logar(token,'aprovar em grupo',to_jsonb(ids));
 return '{}';
end $$;

create or replace function public.bolao_estado() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('data',(select data_hora from bolao.config),'restrito',(select convite is not null from bolao.config),'tem_adm', exists (select 1 from bolao.pessoas where papel = 'adm'))
$$;

-- A primeira conta de todas vira o adm. As outras esperam a aprovação dele.
drop function if exists public.bolao_cadastrar(text, text, text);
drop function if exists public.bolao_cadastrar(text,text,text,text);
create or replace function public.bolao_cadastrar(nome text, usuario text, senha text, telefone text, codigo text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  -- Um cadastro por vez, para dois ao mesmo tempo não virarem adm.
  perform 1 from bolao.config for update;
  if not exists (select 1 from bolao.pessoas where papel = 'adm') then
    return bolao.criar_pessoa(nome, usuario, senha, telefone, 'adm', 'aprovado');
  end if;
  if exists(select 1 from bolao.config where convite is not null and convite is distinct from codigo) then return jsonb_build_object('erro','Peça o link de convite atualizado ao adm.'); end if;
  if (select count(*) from bolao.pessoas where situacao = 'pendente') >= 200 then
    return jsonb_build_object('erro', 'Há cadastros demais esperando. Fale com o adm.');
  end if;
  return bolao.criar_pessoa(nome, usuario, senha, telefone, 'membro', 'pendente');
end $$;

create or replace function public.bolao_entrar(usuario text, senha text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u text := left(bolao.arrumar_usuario(usuario), 60);
  p bolao.pessoas;
  n int;
begin
  delete from bolao.tentativas where desde < now() - interval '15 minutes';
  insert into bolao.tentativas as t values (u, 1, now())
    on conflict on constraint tentativas_pkey do update set erros = t.erros + 1 returning erros into n;
  if n > 10 then return jsonb_build_object('erro', 'Muitas senhas erradas. Espere 15 minutos e tente de novo.'); end if;
  select * into p from bolao.pessoas x where x.usuario = u;
  -- Sem a pessoa, gasta o mesmo tempo, para não revelar quem tem cadastro.
  if extensions.crypt(coalesce(senha, ''), coalesce(p.senha, extensions.gen_salt('bf', 10))) is distinct from p.senha then
    return jsonb_build_object('erro', 'Usuário ou senha errados.');
  end if;
  delete from bolao.tentativas t where t.usuario = u;
  return bolao.abrir_sessao(p.id);
end $$;

create or replace function public.bolao_sair(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from bolao.sessoes s where s.token = bolao.resumo(bolao_sair.token);
  return '{}';
end $$;

-- ---------------------------------------------------------------- o que cada um vê

create or replace function public.bolao_ver(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p bolao.pessoas := bolao.quem(token); r jsonb;
begin
  if p.id is null then return jsonb_build_object('sair', true); end if;
  r := jsonb_build_object('eu', jsonb_build_object('nome', p.nome, 'usuario', p.usuario, 'situacao', p.situacao,
    'papel', case when p.papel = 'membro' then 'membro' else 'adm' end));
  if p.papel = 'adm' then r := jsonb_set(r, '{eu,principal}', 'true'); end if;
  if p.situacao <> 'aprovado' then return r; end if;
  r := r || jsonb_build_object(
    'edicao',(select jsonb_build_object('concurso',concurso,'data',data_hora,'fechado',fechado or now()>=data_hora,'convite',case when p.papel<>'membro' then convite end) from bolao.config),
    -- O principal não entra na contagem, para ninguém descobrir pela soma.
    'participantes',(select count(*) from bolao.pessoas where situacao='aprovado' and papel<>'adm'),
    'vinculos',(select jsonb_object_agg(id,jogos) from bolao.fotos),
    'jogos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'dezenas', dezenas) order by id), '[]') from bolao.jogos),
    'resultado', (select to_jsonb(resultado) from bolao.config),
    'premios', (select to_jsonb(premios) from bolao.config),
    'fotos', (select coalesce(jsonb_agg(id order by id), '[]') from bolao.fotos));
  if p.papel <> 'membro' then
    -- O auxiliar não vê o principal, nem indiretamente pela soma.
    r := r || (select jsonb_build_object(
      'pendentes', count(*) filter (where x.situacao = 'pendente'))
      from bolao.pessoas x where p.papel = 'adm' or x.papel <> 'adm');
  end if;
  return r;
end $$;

create or replace function public.bolao_foto(token text, id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if (bolao.quem(token)).situacao is distinct from 'aprovado' then return jsonb_build_object('erro', 'Foto não disponível.'); end if;
  return jsonb_build_object('dados', (select f.dados from bolao.fotos f where f.id = bolao_foto.id));
end $$;

-- ---------------------------------------------------------------- só o adm

create or replace function public.bolao_membros(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eu bolao.pessoas := bolao.quem(token);
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  return jsonb_build_object('membros', (select jsonb_agg(jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'usuario', p.usuario, 'situacao', p.situacao, 'telefone', p.telefone,
    'papel', case when p.papel = 'membro' then 'membro' else 'adm' end, 'sou_eu', p.id = eu.id) order by p.nome, p.id)
    from bolao.pessoas p where eu.papel = 'adm' or p.papel <> 'adm'));
end $$;

drop function if exists public.bolao_membro(text, bigint, text, text, int);
create or replace function public.bolao_membro(token text, id bigint, acao text, senha text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eu bolao.pessoas := bolao.quem(token); alvo bolao.pessoas; e text; proprio boolean;
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  select * into alvo from bolao.pessoas p where p.id = bolao_membro.id;
  -- Para o auxiliar, o principal não existe.
  if alvo.id is null or (alvo.papel = 'adm' and eu.papel <> 'adm') then
    return jsonb_build_object('erro', 'Essa pessoa não está mais na lista.');
  end if;
  proprio := alvo.id = eu.id and acao = 'senha';
  if eu.papel <> 'adm' and not proprio and (alvo.papel = 'auxiliar' or acao in ('promover', 'rebaixar')) then
    return jsonb_build_object('erro', 'Você não pode fazer isso.');
  end if;
  if alvo.papel = 'adm' and not proprio then return jsonb_build_object('erro', 'O adm principal não pode ser alterado aqui.'); end if;
  case acao
    when 'aprovar' then update bolao.pessoas p set situacao = 'aprovado' where p.id = alvo.id;
    when 'recusar' then update bolao.pessoas p set situacao = 'recusado', papel = 'membro', recuperacao = null where p.id = alvo.id;
    when 'remover' then delete from bolao.pessoas p where p.id = alvo.id;
    when 'promover' then
      if alvo.situacao <> 'aprovado' then return jsonb_build_object('erro', 'Aprove a pessoa antes de tornar adm.'); end if;
      update bolao.pessoas p set papel = 'auxiliar' where p.id = alvo.id;
    when 'rebaixar' then update bolao.pessoas p set papel = 'membro' where p.id = alvo.id;
    when 'senha' then
      e := bolao.erro_na_senha(senha);
      if e is not null then return jsonb_build_object('erro', e); end if;
      update bolao.pessoas p set recuperacao=null, senha = extensions.crypt(bolao_membro.senha, extensions.gen_salt('bf', 10)) where p.id = alvo.id;
      delete from bolao.sessoes s where s.pessoa_id = alvo.id and s.token <> bolao.resumo(bolao_membro.token);
      delete from bolao.tentativas t where t.usuario = alvo.usuario;
    else return jsonb_build_object('erro', 'Ação desconhecida.');
  end case;
  perform bolao.logar(token,acao,jsonb_build_object('usuario',alvo.usuario));
  return '{}';
end $$;

create or replace function public.bolao_lancar(token text, jogos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j jsonb; d int[]; e text; i int := 0;
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  if bolao.travado() then return jsonb_build_object('erro','Edição encerrada.'); end if;
  -- O bloco desfaz a leva inteira se um jogo estiver errado.
  begin
    for j in select value from jsonb_array_elements(jogos) loop
      i := i + 1;
      d := array(select x::int from jsonb_array_elements_text(j) x);
      e := bolao.erro_nas_dezenas(d, 6, 20);
      if e is null then
        insert into bolao.jogos (dezenas) values (bolao.ordenar(d)) on conflict do nothing;
        if not found then e := 'já está na lista'; end if;
      end if;
      if e is not null then raise exception using errcode = 'BO001', message = format('Jogo %s: %s. Nada foi salvo.', i, e); end if;
    end loop;
  exception when sqlstate 'BO001' then return jsonb_build_object('erro', sqlerrm);
  end;
  perform bolao.logar(token,'lançar',jogos);
  return jsonb_build_object('salvos', i);
end $$;

create or replace function public.bolao_corrigir(token text, id bigint, dezenas int[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text := bolao.erro_nas_dezenas(dezenas, 6, 20);
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  if bolao.travado() then return jsonb_build_object('erro','Edição encerrada.'); end if;
  if e is not null then return jsonb_build_object('erro', 'Não deu para salvar: ' || e || '.'); end if;
  perform bolao.logar(token,'corrigir',jsonb_build_object('id',id,'antes',(select j.dezenas from bolao.jogos j where j.id=bolao_corrigir.id),'depois',dezenas));
  update bolao.jogos j set dezenas = bolao.ordenar(bolao_corrigir.dezenas) where j.id = bolao_corrigir.id;
  return '{}';
exception when unique_violation then return jsonb_build_object('erro', 'Esse jogo já está na lista.');
end $$;

create or replace function public.bolao_apagar_jogo(token text, id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  if bolao.travado() then return jsonb_build_object('erro','Edição encerrada.'); end if;
  perform bolao.logar(token,'apagar',(select to_jsonb(j) from bolao.jogos j where j.id=bolao_apagar_jogo.id));
  update bolao.fotos set jogos=array_remove(jogos,bolao_apagar_jogo.id) where bolao_apagar_jogo.id=any(jogos);
  delete from bolao.jogos j where j.id = bolao_apagar_jogo.id;
  return '{}';
end $$;

drop function if exists public.bolao_resultado(text, int[]);
create or replace function public.bolao_resultado(token text, dezenas int[], premios numeric[] default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e text;
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  if dezenas is not null then e := bolao.erro_nas_dezenas(dezenas, 6, 6); end if;
  if e is not null then return jsonb_build_object('erro', 'Não deu para salvar: ' || e || '.'); end if;
  if premios is not null and (cardinality(premios) <> 3 or exists (select 1 from unnest(premios) x where x < 0 or x >= 1e11 or x = 'NaN')) then
    return jsonb_build_object('erro', 'Confira o valor dos prêmios.');
  end if;
  perform bolao.logar(token,'resultado',to_jsonb(dezenas));
  update bolao.config set fechado=true, resultado = bolao.ordenar(dezenas),
    premios = case when dezenas is not null then bolao_resultado.premios end where unica;
  return '{}';
end $$;

drop function if exists public.bolao_foto_salvar(text,text);
create or replace function public.bolao_foto_salvar(token text, dados text, ids bigint[] default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  if bolao.travado() then return jsonb_build_object('erro','Edição encerrada.'); end if;
  if dados is null or left(dados, 23) <> 'data:image/jpeg;base64,' or substr(dados, 24) !~ '^[A-Za-z0-9+/]+=*$' then
    return jsonb_build_object('erro', 'Esse arquivo não é uma foto.');
  end if;
  if length(dados) > 3000000 then return jsonb_build_object('erro', 'A foto ficou grande demais.'); end if;
  if (select count(*) from bolao.fotos) >= 20 then return jsonb_build_object('erro', 'Já tem 20 fotos. Apague uma antes.'); end if;
  if exists(select unnest(ids) except select id from bolao.jogos) then return jsonb_build_object('erro','Jogo inválido.'); end if;
  insert into bolao.fotos (dados,jogos) values (bolao_foto_salvar.dados,ids);
  perform bolao.logar(token,'comprovante',to_jsonb(ids));
  return '{}';
end $$;

create or replace function public.bolao_foto_apagar(token text, id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not bolao.eh_adm(token) then return bolao.negado(); end if;
  if bolao.travado() then return jsonb_build_object('erro','Edição encerrada.'); end if;
  perform bolao.logar(token,'apagar foto',to_jsonb(id));
  delete from bolao.fotos f where f.id = bolao_foto_apagar.id;
  return '{}';
end $$;

-- ---------------------------------------------------------------- permissões

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'bolao\_%' loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';

select 'Pronto! Agora abra o site e crie a sua conta: a primeira vira o adm.' as resultado;
