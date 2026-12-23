import {test} from "node:test";
import assert from "node:assert/strict";
import {abrirBanco,criarAdm,cadastrar,idDe} from "./ajuda.js";
import {faixas,lerValor,premioTotal} from "../docs/painel.js";
test("combinações de 8 dezenas com seis acertos",()=>{
  assert.deepEqual(faixas([{dezenas:[1,2,3,4,5,6,7,8]}],[1,2,3,4,5,6]),[1,12,15]);
});
test("lê valores em reais do jeito que a pessoa escrever",()=>{
  for(const [t,v] of [["R$ 1.234.567,89",1234567.89],["1500",1500],["1.500",1500],["1022.54",1022.54],["",null],["0",0]])assert.equal(lerValor(t),v,t);
  assert.ok(Number.isNaN(lerValor("mil reais")));
  assert.ok(Number.isNaN(lerValor("1.23.4,5,6")));
});
test("soma o prêmio do bolão e só diz o valor quando sabe todos",()=>{
  assert.equal(premioTotal([0,1,2],[null,40000,1000.5]),42001);
  assert.equal(premioTotal([1,0,0],[null,40000,1000]),null);
  assert.equal(premioTotal([1,0,0],[0,40000,1000]),null);
  assert.equal(premioTotal([0,0,1],null),null);
});
test("convite, aprovação, recuperação, bloqueio e arquivo",async t=>{
  const b=await abrirBanco();
  t.after(()=>b.fechar());
  const token=await criarAdm(b);
  const call=(fn,args={})=>b.chamar("bolao_"+fn,{token,...args});
  const gerir=(acao,args={})=>call("gerir",{acao,...args});
  const config={numero:4001,data_nova:"2090-12-31T20:00:00-03:00"};
  assert.deepEqual(await gerir("configurar",config),{});
  await gerir("convite");
  assert.equal(await cadastrar(b),undefined);
  const codigo=(await call("ver")).edicao.convite;
  const ana=(await b.chamar("bolao_cadastrar",{usuario:"ana",nome:"Ana Silva",senha:"senha123",telefone:"85999991234",codigo})).token;
  await call("aprovar_lote",{ids:[await idDe(b,token,"ana")]});
  assert.equal((await call("ver",{token:ana})).eu.situacao,"aprovado");
  assert.ok((await call("arquivo",{token:ana})).erro);
  const rec=await call("codigo",{token:ana});
  const redefinir=()=>b.chamar("bolao_recuperar",{codigo:rec.codigo,senha:"outrasenha"});
  assert.deepEqual(await redefinir(),{});
  assert.ok((await redefinir()).erro);
  assert.ok((await call("ver",{token:ana})).sair);
  const dezenas=[1,2,3,4,5,6], jogos=JSON.stringify([dezenas]);
  assert.equal((await call("lancar",{jogos})).salvos,1);
  const id=(await call("ver")).jogos[0].id;
  await call("foto_salvar",{dados:"data:image/jpeg;base64,abcd",ids:[id]});
  assert.deepEqual((await call("ver")).vinculos[1],[id]);
  await call("resultado",{dezenas});
  await call("resultado",{dezenas:null});
  for(const [fn,args] of [["lancar",{jogos}],["corrigir",{id,dezenas}],["apagar_jogo",{id}],["foto_apagar",{id:1}]]){
    assert.match((await call(fn,args)).erro,/encerrada/);
  }
  assert.ok((await gerir("configurar",config)).erro);
  await call("resultado",{dezenas});
  assert.deepEqual(await gerir("nova",{...config,numero:4002}),{});
  assert.equal((await call("ver")).jogos.length,0);
  assert.equal((await call("arquivo")).lista.length,1);
  assert.deepEqual((await call("arquivo",{edicao:1})).jogos[0].dezenas,dezenas);
  assert.ok((await gerir("historico")).itens.length);
  await b.db.exec("update bolao.config set data_hora=now()-interval '1 minute'");
  assert.match((await call("lancar",{jogos})).erro,/encerrada/);
});
