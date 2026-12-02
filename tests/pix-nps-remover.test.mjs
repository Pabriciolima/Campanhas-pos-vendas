import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {vincularNps,aplicarNpsImportacao} from '../pix-importacao-nps-core.js';
const participantes=['Ana','Bia','Cris'].map((nome,i)=>({id:String(i),nome,filial:'ANANINDEUA',dn:'4700',usaNps:true}));
const docs=()=>[{linhas:participantes.map(p=>({nome:p.nome,dn:p.dn,meta:90,realizado:100,competencia:'2026-11',arquivo:'nps.jpeg'}))}];
test('remove NPS sem remover o lançamento financeiro; mantém índices e vínculos das outras linhas',()=>{
 const d=docs();d[0].linhas[1].excluidoImportacao=true;const n=vincularNps(d,participantes);assert.deepEqual(n.map(r=>r.key),['0:0','0:2']);assert.deepEqual(n.map(r=>r.funcionarioId),['0','2']);
 const linhas=participantes.map(p=>({funcionarioId:p.id,inicio:'2026-11-23',origem:'Individual',meta:1000,realizado:1200,metaNps:80,realizadoNps:85}));const r=aplicarNpsImportacao(linhas,n,participantes,{semana:4});assert.equal(r.length,3);assert.equal(r[1].npsImportado,undefined);assert.equal(r[1].realizado,1200);assert.equal(r[1].metaNps,80);assert.equal(r[1].realizadoNps,85);assert.equal(r[0].npsImportado.realizado,100);assert.equal(r[2].npsImportado.realizado,100);
 d[0].linhas[1].excluidoImportacao=false;assert.equal(vincularNps(d,participantes)[1].key,'0:1');assert.equal(vincularNps(d,participantes).length,3);
});
test('tabela oferece Remover e mantém Desfazer mesmo quando todas as linhas são removidas',()=>{
 const source=fs.readFileSync(new URL('../pix-importacao.js',import.meta.url),'utf8');const fn=source.slice(source.indexOf('function renderNps(){'),source.indexOf('function iniciar(){'));const d=docs(),target={};d[0].linhas.forEach(r=>r.excluidoImportacao=true);
 const $=s=>s==='#pin-nps-previa'?target:{value:s==='#pin-semana'?'4':'2026-11-23'};
 const render=new Function('$','npsDocs','npsLidos','base','resultado','esc',fn+';return renderNps;')($,d,[],{participantes},{},s=>String(s??''));render();assert.match(target.innerHTML,/3 NPS removido/);assert.equal((target.innerHTML.match(/data-pin-nps-restaurar=/g)||[]).length,3);assert.match(target.innerHTML,/Os valores já salvos serão mantidos/);
 d[0].linhas[0].excluidoImportacao=false;const renderAtivo=new Function('$','npsDocs','npsLidos','base','resultado','esc',fn+';return renderNps;')($,d,vincularNps(d,participantes),{participantes},{},s=>String(s??''));renderAtivo();assert.match(target.innerHTML,/data-pin-nps-remover="0:0"/);assert.match(target.innerHTML,/<th>Ações<\/th>/);
});
