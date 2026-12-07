export function casaDieselCarro(casa){const n=String(typeof casa==='string'?casa:casa?.unidade||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();return /^(?:D\.\s*|DIESEL\s)/.test(n);}
// Percentuais em pontos percentuais: 30 significa 30%, nunca 0,30.
export function lerCarroParado(valor){if(valor==null||typeof valor==='boolean'||String(valor).trim()==='')return null;const s=String(valor).trim().replace(/%$/,'').trim().replace(',','.');if(!/^\d+(?:\.\d+)?$/.test(s))return null;const n=Number(s);return Number.isFinite(n)&&n>=0&&n<=100?n:null;}
export function avaliarCarroParado(casas=[]){
 // O denominador é fixo: todas as casas Diesel cadastradas, sem redistribuir ausências.
 const chave=c=>String(c.unidade||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
 casas=[...new Map(casas.filter(casaDieselCarro).map(c=>[chave(c),c])).values()];
 if(!casas.length)return{aplicavel:false,media:null,completo:true,informadas:0,esperadas:0,penalizadas:0,penalidade:0,detalhes:[]};
 const base=Math.floor(15000/casas.length),resto=15000%casas.length;
 const detalhes=casas.map((c,i)=>{const percentual=lerCarroParado(c.carroParadoPercentual),parcela=(base+Number(i<resto))/100,acimaLimite=percentual!==null&&percentual>30;return{unidade:c.unidade,percentual,informado:percentual!==null,parcela,acimaLimite,penalidade:acimaLimite?parcela:0};});
 const informadas=detalhes.filter(c=>c.informado),completo=informadas.length===casas.length,media=completo?informadas.reduce((n,c)=>n+c.percentual,0)/casas.length:null;
 return{aplicavel:true,media,completo,informadas:informadas.length,esperadas:casas.length,penalizadas:detalhes.filter(c=>c.acimaLimite).length,penalidade:Math.round(detalhes.reduce((n,c)=>n+Math.round(c.penalidade*100),0))/100,detalhes};
}
export function aplicarCarroParado(total,avaliacao){const bruto=Math.max(0,Number(total)||0),desconto=avaliacao.penalidade||0;return{bonusAntesCarroParado:bruto,penalidadeCarroParado:desconto,descontoCarroParadoAplicado:Math.min(bruto,desconto),bonusTotal:Math.round(Math.max(0,bruto-desconto)*100)/100};}
