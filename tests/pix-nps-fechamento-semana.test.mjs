import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {interpretarOcrNps,vincularNps,aplicarNpsImportacao} from '../pix-importacao-nps-core.js';import {prepararLotePix} from '../pix-importacao-lote.js';
const f=JSON.parse(fs.readFileSync(new URL('./fixtures/nps-ocr-tesseract6.json',import.meta.url),'utf8'));
const doc=interpretarOcrNps(f.individualHead,f.individualBody,'2026-11','print emitido dezembro.jpeg');
const p={id:'c1',nome:doc.linhas[0].nome,filial:'ANANINDEUA',dn:'4700',cargo:'Consultor Técnico',usaNps:true};
const linha={...p,funcionarioId:p.id,inicio:'2026-11-23',fim:'2026-11-23',dataImportacao:'2026-11-23',meta:100,realizado:120,ticket:8000,origem:'Individual',completo:true,osAbertaPercentual:0};
test('print emitido em dezembro: grava NPS da semana 4 de novembro, sem alterar outras semanas',()=>{
 const vinculado=vincularNps([{...doc,linhas:[doc.linhas[0]]}],[p]);const [l]=aplicarNpsImportacao([linha],vinculado,[p],{semana:4});assert.equal(l.npsImportado.competencia,'2026-11');assert.equal(l.npsImportado.semana,4);assert.equal(l.npsImportado.mesCabecalho,'DEZEMBRO');
 const anteriores=[1,2,3].map(s=>({id:'anterior'+s,funcionarioId:p.id,nome:p.nome,competencia:'2026-11',semana:s,datasAvaliadas:[`2026-11-${String(s).padStart(2,'0')}`],metaNps:90,realizadoNps:80}));const copia=structuredClone(anteriores);const r=prepararLotePix([l],4,[p],anteriores);assert.equal(r.lote.length,1);const dados=r.lote[0].dados;assert.equal(dados.competencia,'2026-11');assert.equal(dados.semana,4);assert.equal(dados.metaNps,86.8);assert.equal(dados.realizadoNps,100);assert.equal(dados.importacaoSemanal.nps.mesCabecalho,'DEZEMBRO');assert.deepEqual(anteriores,copia);
});
test('semana do seletor define o NPS individual em todas as quatro semanas',()=>{for(const semana of [1,2,3,4]){const n=vincularNps([{...doc,linhas:[doc.linhas[0]]}],[p]);const [l]=aplicarNpsImportacao([linha],n,[p],{semana});assert.equal(l.npsImportado.semana,semana);const r=prepararLotePix([{...l,osAbertaPercentual:semana===4?0:undefined}],semana,[p],[]);assert.equal(r.lote[0].dados.semana,semana);assert.equal(r.lote[0].dados.realizadoNps,100);}});
test('ausência de cabeçalho continua exigindo revisão; não adivinha colunas históricas',()=>{assert.throws(()=>interpretarOcrNps(f.individualHead.filter(w=>!w.text.includes('META')),f.individualBody,'2026-11'),/único par META/);});

