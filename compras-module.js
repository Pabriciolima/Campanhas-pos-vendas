import {montarLoteOs,historicosLoteOs} from './compras-os-lote.js?v=20261207-os10';
import {limitarPrevencao,planejarExclusaoImportacao} from './compras-importacoes-core.js?v=20261207-os8';
import {renderizarBiCompras} from './compras-bi.js?v=20261207-os10';
import {ehHistoricoPrevencao,lerHistoricoPrevencao,calcularPrevencaoCasa} from './compras-prevencao-core.js?v=20261207-prevencao5';
import {avaliarCarroParado,aplicarCarroParado,casaDieselCarro} from './compras-carro-parado.js?v=20261207-rateio4';
import {instalarCarroParadoCompras} from './compras-carro-parado-ui.js?v=20261207-rateio4';
import {autenticarModulo} from './modulos-edge.js';
import {fatorLideranca,calcularLiderancaCompras} from "./compras-lideranca.js?v=20261109-ricardo-x2";
import {calcularCoberturaCasa,metaCoberturaCasa,lerCoberturaEstoque,ehPlanilhaCobertura,formatarCobertura} from "./compras-cobertura.js?v=20261030-metas";
import {POLITICA_ANALISTA, POLITICA_ASSISTENTE, politicaCompras} from "./compras-politicas.js?v=20261030-cobertura-todos";
/* Campanha Central de Compras — base de analistas aprovada em 28/10/2026.
 * Jéssica: Diesel MT/RO; Gabriel: Diesel PA/AP/MA/PI; Mykaela: Fiat PA/MT/GO e Jeep RAM Barra do Garça.
 * Os demais cadastros ficam arquivados. Indicadores, fontes e importações permanecem preservados.
 * A política vigente de Compras é aplicada aos analistas sem alteração de metas ou valores.
 */

import {EQUIPE_COMPRAS, CASAS_EQUIPE_COMPRAS, casaEquipeCompras, planejarBaseCompras, recebeCasaEquipeCompras} from "./compras-equipe.js?v=20261030-fiat-os";
import {lerPrintsABC, consolidarPrintsABC, CASAS_ABC} from "./compras-imagens.js?v=20261029-apenas-ab";

import {bancoCompras,collection,getDocs,doc,setDoc,deleteDoc,writeBatch,serverTimestamp} from "./compras-supabase.js?v=20261028-supabase";

import {calcularObsolescenciaCasa,consolidarMetricasCasas,prepararSubstituicaoMetrica,lerPercentualObsoleto} from "./compras-obsolescencia.js?v=20261207-prevencao5";
import {calcularDisponibilidadeCasa,parcelaCasa} from "./compras-apuracao.js?v=20261028-rateio";

import {analisarOsCompras,escopoOsCompras,calcularOsResponsavel,rankingMotivosOs} from "./compras-os.js?v=20261207-os10";

import {htmlApuracaoVisual,configurarApuracaoVisual,filtrarApuracaoVisual} from "./compras-apuracao-ui.js?v=20261207-os10";

const VERSAO = "2026.07.23-15";
const TAMANHO_LOTE = 400;
const TIMEOUT_BANCO = 90000;

const COLECOES = {
  responsaveis: "compras_campanha_responsaveis",
  indicadores: "compras_campanha_indicadores",
  importacoes: "compras_campanha_importacoes",
  ajustes: "compras_campanha_ajustes_apuracao"
};

const POLITICA = POLITICA_ANALISTA;
const RESPONSAVEIS_PADRAO = EQUIPE_COMPRAS;

const FILIAIS_SUGERIDAS = [
  "ANANINDEUA",
  "BELÉM",
  "BR",
  "DOCA",
  "ALTAMIRA",
  "SÃO LUÍS",
  "BACABAL",
  "TERESINA",
  "MACAPÁ",
  "CUIABÁ",
  "SINOP",
  "ÁGUA BOA",
  "RONDONÓPOLIS",
  "PRIMAVERA DO LESTE",
  "BARRA DO GARÇAS",
  "JATAÍ",
  "MINEIROS",
  "JEEP RAM",
  "PORTO VELHO",
  "VILHENA",
  "JI-PARANÁ"
];

const state = {
  view: "visao-geral",
  competencia: new Date().toISOString().slice(0, 7),
  responsaveis: [],
  indicadores: [],
  importacoes: [],
  ajustes: [],
  apuracao: [],
  importacao: {
    arquivo: null,
    workbook: null,
    aba: "",
    tipo: "auto",
    competencia: new Date().toISOString().slice(0, 7),
    headers: [],
    rows: [],
    registros: [],
    erros: [],
    avisos: [],
    formatoEspecial: "",
    processando: false
  },
  carregando: false,
  erroNuvem: "",
  ultimaLeituraConfirmada: "",
  menuConfigurado: false,
  observerMenu: null,
  inicializado: false,
  exportacaoFiltro: "todos"
};

const $ = seletor => document.querySelector(seletor);
const $$ = seletor => [...document.querySelectorAll(seletor)];

/*
 * Preserva o display inline de cada tela externa enquanto Compras
 * estiver aberto. Assim a navegação consegue restaurar exatamente
 * o estado anterior ao retornar para qualquer outro módulo.
 */
const displaysOriginaisViewsExternas = new Map();

function texto(valor) {
  return String(valor ?? "").trim();
}

function normalizar(valor) {
  return texto(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slug(valor) {
  return normalizar(valor)
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 700);
}

function escapar(valor) {
  return String(valor ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function numero(valor) {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? valor : 0;
  }

  let resultado = texto(valor)
    .replace(/\s/g, "")
    .replace(/R\$/gi, "")
    .replace(/%/g, "");

  if (!resultado) return 0;

  if (resultado.includes(",")) {
    resultado = resultado
      .replace(/\./g, "")
      .replace(",", ".");
  }

  const convertido = Number(
    resultado.replace(/[^\d.-]/g, "")
  );

  return Number.isFinite(convertido)
    ? convertido
    : 0;
}

function percentualNormalizado(valor) {
  const convertido = numero(valor);
  // Um percentual explícito (ex.: 1%) não é uma fração de planilha.
  if (typeof valor === "string" && valor.includes("%")) return convertido;

  if (
    convertido > 0 &&
    convertido <= 1
  ) {
    return convertido * 100;
  }

  return convertido;
}

function moeda(valor) {
  return Number(valor || 0)
    .toLocaleString(
      "pt-BR",
      {
        style: "currency",
        currency: "BRL"
      }
    );
}

function percentual(valor) {
  if (
    valor === null ||
    valor === undefined ||
    Number.isNaN(Number(valor))
  ) {
    return "—";
  }

  return `${Number(valor)
    .toLocaleString(
      "pt-BR",
      {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }
    )}%`;
}

function competenciaBr(valor) {
  const correspondencia =
    texto(valor).match(
      /^(\d{4})-(\d{2})$/
    );

  if (!correspondencia) {
    return texto(valor);
  }

  const data = new Date(
    Number(correspondencia[1]),
    Number(correspondencia[2]) - 1,
    1
  );

  return data.toLocaleDateString(
    "pt-BR",
    {
      month: "long",
      year: "numeric"
    }
  );
}

function competenciaAnterior(valor) {
  const correspondencia =
    texto(valor).match(
      /^(\d{4})-(\d{2})$/
    );

  if (!correspondencia) return "";

  const data = new Date(
    Number(correspondencia[1]),
    Number(correspondencia[2]) - 2,
    1
  );

  return [
    data.getFullYear(),
    String(
      data.getMonth() + 1
    ).padStart(2, "0")
  ].join("-");
}

function deslocarCompetencia(
  competencia,
  quantidade
) {
  const correspondencia =
    texto(competencia).match(
      /^(\d{4})-(\d{2})$/
    );

  if (!correspondencia) {
    return competencia;
  }

  const data = new Date(
    Number(correspondencia[1]),
    Number(correspondencia[2]) - 1 +
      quantidade,
    1
  );

  return [
    data.getFullYear(),
    String(
      data.getMonth() + 1
    ).padStart(2, "0")
  ].join("-");
}

function media(valores) {
  const validos =
    valores.filter(valor =>
      valor !== null &&
      valor !== undefined &&
      Number.isFinite(Number(valor))
    );

  if (!validos.length) {
    return null;
  }

  return validos.reduce(
    (soma, valor) =>
      soma + Number(valor),
    0
  ) / validos.length;
}

function somar(valores) {
  return valores.reduce(
    (soma, valor) =>
      soma + Number(valor || 0),
    0
  );
}

function comTimeout(
  promessa,
  tempo,
  mensagem
) {
  return Promise.race([
    promessa,
    new Promise((_, rejeitar) => {
      window.setTimeout(() => {
        rejeitar(
          new Error(
            mensagem ||
            "A operação demorou mais do que o esperado."
          )
        );
      }, tempo);
    })
  ]);
}

function dividirEmLotes(
  lista,
  tamanho
) {
  const lotes = [];

  for (
    let indice = 0;
    indice < lista.length;
    indice += tamanho
  ) {
    lotes.push(
      lista.slice(
        indice,
        indice + tamanho
      )
    );
  }

  return lotes;
}

function alerta(mensagem) {
  if (window.CampanhaUI?.alert) {
    return window.CampanhaUI.alert(
      mensagem
    );
  }

  window.alert(mensagem);
  return Promise.resolve();
}

function toast(mensagem) {
  if (window.CampanhaUI?.toast) {
    window.CampanhaUI.toast(
      mensagem
    );

    return;
  }

  const elemento =
    $("#toast");

  if (!elemento) return;

  elemento.textContent =
    mensagem;

  elemento.classList.add(
    "show"
  );

  window.setTimeout(() => {
    elemento.classList.remove(
      "show"
    );
  }, 3500);
}

/* ==========================================================================
   SUPABASE
========================================================================== */

async function lerColecao(nome) {
  const snapshot =
    await comTimeout(
      getDocs(
        collection(
          bancoCompras,
          nome
        )
      ),
      TIMEOUT_BANCO,
      `Não foi possível carregar ${nome}.`
    );

  return snapshot.docs.map(documento => ({
    ...documento.data(),

    /*
    O ID real do documento precisa vir por último.
    Algumas versões antigas salvaram um campo "id" incorreto
    dentro do documento. Esse campo estava sobrescrevendo
    documento.id e fazia a edição criar outro cadastro em vez
    de atualizar o cadastro exibido na tabela.
    */
    id: documento.id
  }));
}


async function lerColecaoOpcional(
  nome,
  valorPadrao = []
) {
  try {
    return await lerColecao(nome);
  } catch (erro) {
    console.warn(
      `[CAMPANHA COMPRAS] Coleção opcional indisponível: ${nome}`,
      erro
    );

    return valorPadrao;
  }
}

async function garantirResponsaveisPadrao() {
  const existentes=await lerColecao(COLECOES.responsaveis);
  const alteracoes=planejarBaseCompras(existentes);
  if(!alteracoes.length)return existentes.filter(p=>p.foraDaBase!==true);
  if(alteracoes.length){
    // Uma transação em lote troca a base inteira sem apagar indicadores ou importações.
    const batch=writeBatch(bancoCompras);
    for(const {id,dados} of alteracoes)batch.set(doc(bancoCompras,COLECOES.responsaveis,id),{...dados,atualizadoEm:serverTimestamp()},{merge:true});
    await comTimeout(batch.commit(),TIMEOUT_BANCO,"Não foi possível atualizar a equipe de Compras.");
  }
  return (await lerColecao(COLECOES.responsaveis)).filter(p=>p.foraDaBase!==true);
}

async function salvarResponsavel(
  responsavel
) {
  const idDocumento =
    texto(responsavel.id) ||
    slug(responsavel.nome);

  const nomeNormalizado =
    normalizar(
      responsavel.nome
    );

  const dados = {
    ...responsavel,
    id:
      idDocumento,
    nome:
      nomeNormalizado,
    regioes:
      Array.isArray(
        responsavel.regioes
      )
        ? [
            ...new Set(
              responsavel.regioes
                .map(normalizar)
                .filter(Boolean)
            )
          ]
        : [],
    unidades:
      Array.isArray(
        responsavel.unidades
      )
        ? [
            ...new Set(
              responsavel.unidades
                .map(normalizar)
                .filter(Boolean)
            )
          ]
        : [],
    ativo:
      responsavel.ativo !== false,
    atualizadoEm:
      serverTimestamp()
  };

  await comTimeout(
    setDoc(
      doc(
        bancoCompras,
        COLECOES.responsaveis,
        idDocumento
      ),
      dados,
      {
        merge: true
      }
    ),
    TIMEOUT_BANCO,
    "Não foi possível salvar as atribuições do responsável."
  );

  /*
  Limpa documentos duplicados do mesmo colaborador que possam
  ter sido criados pelas versões anteriores, quando o campo id
  interno sobrescrevia o ID real do Firestore.
  */
  const todos =
    await lerColecao(
      COLECOES.responsaveis
    );

  const duplicados =
    todos.filter(item =>
      item.id !== idDocumento &&
      normalizar(item.nome) ===
        nomeNormalizado
    );

  if (duplicados.length) {
    const lotes =
      dividirEmLotes(
        duplicados,
        TAMANHO_LOTE
      );

    for (const lote of lotes) {
      const batch =
        writeBatch(bancoCompras);

      lote.forEach(item => {
        batch.delete(
          doc(
            bancoCompras,
            COLECOES.responsaveis,
            item.id
          )
        );
      });

      await comTimeout(
        batch.commit(),
        TIMEOUT_BANCO,
        "As atribuições foram salvas, mas não foi possível remover cadastros duplicados."
      );
    }
  }

  const atualizados =
    await lerColecao(
      COLECOES.responsaveis
    );

  const salvo =
    atualizados.find(item =>
      item.id === idDocumento
    );

  if (!salvo) {
    throw new Error(
      "O Supabase não confirmou a atualização do responsável."
    );
  }

  state.responsaveis =
    atualizados;

  return salvo;
}


async function restaurarResponsaveisPadrao() {
  const confirmou =
    await confirmarPremium({
      titulo:
        "Restaurar atribuições padrão?",
      mensagem:
        "As regiões e casas de Jéssica, Gabriel e Mykaela voltarão para a base de analistas aprovada em 28/10/2026.",
      destaque:
        "As alterações personalizadas atuais serão substituídas.",
      textoConfirmar:
        "Restaurar padrões",
      textoCancelar:
        "Cancelar",
      tipo:
        "warning"
    });

  if (!confirmou) return;

  const batch =
    writeBatch(bancoCompras);

  RESPONSAVEIS_PADRAO.forEach(item => {
    batch.set(
      doc(
        bancoCompras,
        COLECOES.responsaveis,
        item.id
      ),
      {
        ...item,
        atualizadoEm:
          serverTimestamp()
      },
      {
        merge: true
      }
    );
  });

  await comTimeout(
    batch.commit(),
    TIMEOUT_BANCO,
    "Não foi possível restaurar as atribuições padrão."
  );

  await carregarDados();

  toast(
    "Atribuições padrão restauradas."
  );
}

async function excluirResponsavel(id) {
  await comTimeout(
    deleteDoc(
      doc(
        bancoCompras,
        COLECOES.responsaveis,
        id
      )
    ),
    TIMEOUT_BANCO,
    "Não foi possível excluir o responsável."
  );
}

function chaveIndicador(
  competencia,
  unidade
) {
  return [
    competencia,
    slug(unidade)
  ].join("__");
}

async function salvarIndicadoresEmLote(registros,historicoImportacao) {
  const cp=historicoImportacao.competencia,tipo=registros[0]?.tipoImportacao||historicoImportacao.tipo||'consolidado';
  const existentes=await lerColecao(COLECOES.indicadores);
  const escopo=tipo==='os'?escopoOsCompras(registros):'';
  const chaveOs=r=>normalizar(casaEquipeCompras(r)?.unidade||r.unidade);
  const casasOs=new Set(registros.map(chaveOs));
  const batch=writeBatch(bancoCompras),preservados=new Map();
  for(const {id,restante} of prepararSubstituicaoMetrica(existentes,cp,tipo,r=>tipo!=='os'||casasOs.has(chaveOs(r)))){
    batch.delete(doc(bancoCompras,COLECOES.indicadores,id));
    if(restante){preservados.set(id,restante);batch.set(doc(bancoCompras,COLECOES.indicadores,id),restante);}
  }
  registros.forEach(r=>{
    const unidade=casaEquipeCompras(r)?.unidade||r.unidade;
    const id=chaveIndicador(r.competencia,unidade)+'__'+slug(tipo);
    batch.set(doc(bancoCompras,COLECOES.indicadores,id),{...(preservados.get(id)||{}),...r,atualizadoEm:serverTimestamp()});
  });
  const id=[cp,slug(tipo),...(tipo==='os'?[escopo]:[])].join('__');
  if(tipo==='os'){
   const registrosLimpos=registros.map(r=>{const c={...r};delete c.atualizadoEm;delete c.criadoEm;return c;});
   const historicos=historicosLoteOs(state.importacoes,registrosLimpos,cp,chaveOs);
   for(const anterior of historicos.excluir)batch.delete(doc(bancoCompras,COLECOES.importacoes,anterior));
   for(const h of historicos.historicos)batch.set(doc(bancoCompras,COLECOES.importacoes,h.id),{...h,atualizadoEm:serverTimestamp()});
  }else batch.set(doc(bancoCompras,COLECOES.importacoes,id),{id,...historicoImportacao,tipoEfetivo:tipo,registros:registros.map(r=>{const c={...r};delete c.atualizadoEm;delete c.criadoEm;return c;}),substituiImportacaoAnterior:true,atualizadoEm:serverTimestamp()});
  state.ajustes.filter(r=>tipo!=='carro_parado'&&r.competencia===cp&&(tipo!=='os'||(state.responsaveis.find(p=>p.id===r.responsavelId)?.unidades||[]).some(unidade=>casasOs.has(chaveOs({unidade}))))).forEach(r=>batch.delete(doc(bancoCompras,COLECOES.ajustes,r.id||chaveAjusteApuracao(r.competencia,r.responsavelId))));
  await comTimeout(batch.commit(),TIMEOUT_BANCO,'O Supabase não confirmou a importação. Nenhum dado foi substituído.');
}


/* ==========================================================================
   APURAÇÃO
========================================================================== */

function indicadorEhGlobal(
  indicador
) {
  return (
    indicador.aplicacaoGlobal === true ||
    indicador.aplicacaoGlobal === "true" ||
    [
      "GLOBAL",
      "GERAL",
      "TODAS",
      "TODAS AS UNIDADES",
      "__GLOBAL__"
    ].includes(
      normalizar(
        indicador.unidade ||
        indicador.nucleo
      )
    )
  );
}

function nomeUnidadeIndicador(
  indicador
) {
  return normalizar(
    indicador.unidade ||
    indicador.nucleo
  );
}

function indicadorInvalidoParaApuracao(
  indicador
) {
  const unidade =
    nomeUnidadeIndicador(
      indicador
    );

  if (!unidade) {
    return true;
  }

  const marcadoresInvalidos = [
    "FILTROS APLICADOS",
    "FILTRO APLICADO",
    "CLASS ABC",
    "QTD CONTABIL",
    "VALOR DINAMICO",
    "PERCENT PROJECAO",
    "TEM VALOR E SIM",
    "ANO MAIOR QUE",
    "EM BRANCO",
    "DES NUCLEO NAO E"
  ];

  return marcadoresInvalidos.some(
    marcador =>
      unidade.includes(marcador)
  );
}

function pontuacaoVinculoUnidade(
  unidade,
  alvo
) {
  const unidadeNormalizada =
    normalizar(unidade);

  const alvoNormalizado =
    normalizar(alvo);

  if (
    !unidadeNormalizada ||
    !alvoNormalizado
  ) {
    return 0;
  }

  if (
    unidadeNormalizada ===
    alvoNormalizado
  ) {
    return 10000 +
      alvoNormalizado.length;
  }

  /*
  Evita que siglas curtas como PA, PI, MA, AP, MT e RO
  sejam encontradas dentro de palavras como MATO, AMAPA,
  MARANHAO ou LEAPMOTOR.
  */
  if (alvoNormalizado.length <= 3) {
    return 0;
  }

  const tokensUnidade =
    unidadeNormalizada.split(" ");

  const tokensAlvo =
    alvoNormalizado.split(" ");

  const alvoComoSequencia =
    unidadeNormalizada.includes(
      alvoNormalizado
    );

  const todosTokensPresentes =
    tokensAlvo.every(token =>
      tokensUnidade.includes(token)
    );

  if (
    alvoComoSequencia ||
    todosTokensPresentes
  ) {
    return 1000 +
      alvoNormalizado.length;
  }

  return 0;
}

function unidadeCombinaComAlvo(
  unidade,
  alvo
) {
  return (
    pontuacaoVinculoUnidade(
      unidade,
      alvo
    ) > 0
  );
}

function responsaveisEspecificosDaUnidade(
  indicador
) {
  const unidade =
    nomeUnidadeIndicador(
      indicador
    );

  if (
    !unidade ||
    indicadorEhGlobal(indicador)
  ) {
    return [];
  }

  const candidatos =
    state.responsaveis
      .filter(responsavel =>
        responsavel.ativo !== false
      )
      .map(responsavel => {
        const pontuacao =
          Math.max(
            0,
            ...(responsavel.unidades || [])
              .map(alvo =>
                pontuacaoVinculoUnidade(
                  unidade,
                  alvo
                )
              )
          );

        return {
          responsavel,
          pontuacao
        };
      })
      .filter(item =>
        item.pontuacao > 0
      );

  if (!candidatos.length) {
    return [];
  }

  /*
  Somente o vínculo mais específico prevalece.

  Exemplo:
  - Gabriel possui "BELÉM".
  - Juliana possui "MÔNACO LEAPMOTOR BELÉM".
  Para a unidade "MÔNACO LEAPMOTOR - BELÉM", Juliana vence
  porque o alvo dela é mais específico.
  */
  const maiorPontuacao =
    Math.max(
      ...candidatos.map(item =>
        item.pontuacao
      )
    );

  return candidatos
    .filter(item =>
      item.pontuacao ===
        maiorPontuacao
    )
    .map(item =>
      item.responsavel
    );
}

function unidadeCorresponde(
  responsavel,
  indicador
) {
  if (
    indicadorInvalidoParaApuracao(
      indicador
    )
  ) {
    return false;
  }

  if (indicadorEhGlobal(indicador)) {
    return true;
  }

  // A lista aprovada distingue Diesel de Fiat mesmo quando a cidade é a mesma.
  const vinculoAprovado=recebeCasaEquipeCompras(responsavel,indicador);
  if(vinculoAprovado!==null)return vinculoAprovado;

  const unidade =
    nomeUnidadeIndicador(
      indicador
    );

  const regiao =
    normalizar(
      indicador.regiao
    );

  const unidadesResponsavel =
    (responsavel.unidades || [])
      .map(normalizar)
      .filter(Boolean);

  const regioesResponsavel =
    (responsavel.regioes || [])
      .map(normalizar)
      .filter(Boolean);

  /*
  CASAS ESPECÍFICAS TÊM PRIORIDADE ABSOLUTA.
  Somente os responsáveis com o vínculo específico de maior
  pontuação recebem a unidade.
  */
  const responsaveisEspecificos =
    responsaveisEspecificosDaUnidade(
      indicador
    );

  if (responsaveisEspecificos.length) {
    return responsaveisEspecificos.some(
      item =>
        item.id === responsavel.id ||
        normalizar(item.nome) ===
          normalizar(responsavel.nome)
    );
  }

  const correspondeUnidade =
    unidadesResponsavel.some(alvo =>
      unidadeCombinaComAlvo(
        unidade,
        alvo
      )
    );

  if (correspondeUnidade) {
    return true;
  }

  if (!regiao) {
    return false;
  }

  /*
  CORREÇÃO PRINCIPAL:
  região agora é comparada de forma exata.

  Antes:
  "D MATO GROSSO".includes("MA") === true

  Isso fazia Gabriel/RODRIGO receberem Mato Grosso por terem
  a sigla MA na lista. Também podia misturar AP com AMAPÁ,
  PA com palavras e outros casos semelhantes.
  */
  return regioesResponsavel.some(alvo =>
    regiao === alvo
  );
}

function obterValoresIndicador(
  responsavel,
  competencia,
  campo
) {
  if (campo === "controleOs") {
    const globais =
      state.indicadores.filter(
        indicador =>
          indicador.competencia ===
            competencia &&
          indicadorEhGlobal(indicador) &&
          indicador[campo] !== null &&
          indicador[campo] !== undefined
      );

    if (globais.length) {
      return globais.map(item =>
        item[campo]
      );
    }
  }

  return state.indicadores
    .filter(
      indicador =>
        indicador.competencia ===
          competencia &&
        !indicadorEhGlobal(indicador) &&
        !indicadorInvalidoParaApuracao(indicador) &&
        unidadeCorresponde(
          responsavel,
          indicador
        ) &&
        indicador[campo] !== null &&
        indicador[campo] !== undefined
    )
    .map(item => item[campo]);
}

function obterIndicadoresResponsavel(
  responsavel,
  competencia
) {
  const globais =
    state.indicadores.filter(
      indicador =>
        indicador.competencia ===
          competencia &&
        indicadorEhGlobal(indicador)
    );

  const regionais =
    state.indicadores.filter(
      indicador =>
        indicador.competencia ===
          competencia &&
        !indicadorEhGlobal(indicador) &&
        !indicadorInvalidoParaApuracao(indicador) &&
        unidadeCorresponde(
          responsavel,
          indicador
        )
    );

  return [
    ...globais,
    ...regionais
  ];
}


function calcularApuracaoResponsavel(
  responsavel,
  competencia,
  indicadores = state.indicadores
) {
  const POLITICA = politicaCompras(responsavel, competencia);
  const anteriorCompetencia =
    competenciaAnterior(
      competencia
    );

  const atuais =
    indicadores.filter(
      indicador =>
        indicador.competencia ===
          competencia &&
        !indicadorEhGlobal(indicador) &&
        !indicadorInvalidoParaApuracao(
          indicador
        ) &&
        unidadeCorresponde(
          responsavel,
          indicador
        )
    );

  const anteriores =
    indicadores.filter(
      indicador =>
        indicador.competencia ===
          anteriorCompetencia &&
        !indicadorEhGlobal(indicador) &&
        !indicadorInvalidoParaApuracao(
          indicador
        ) &&
        unidadeCorresponde(
          responsavel,
          indicador
        )
    );

  const chaveCasa = item => normalizar(casaEquipeCompras(item)?.unidade || item.unidade);
  const mapaAnterior = consolidarMetricasCasas(anteriores,chaveCasa);
  const mapaAtual = consolidarMetricasCasas(atuais,chaveCasa);
  const casasCadastradas = [...new Map((responsavel.unidades || []).map(unidade => [chaveCasa({unidade}),unidade])).values()];
  const quantidadeCasasRateio = casasCadastradas.length;
  // Exibe também as casas sem arquivo, sem redistribuir suas parcelas às que possuem dados.
  const casasParaExibir = casasCadastradas.map(unidade => mapaAtual.get(chaveCasa({unidade})) || {unidade});

  /*
  DETALHAMENTO DE OBSOLESCÊNCIA POR CASA
  Mantém a regra mensal de redução acima de 365 dias.
  */
  const detalhesUnidades =
    casasParaExibir.map((item,indiceCasa) => {
      const anterior = mapaAnterior.get(chaveCasa(item));
      const parcelaObsolescencia = parcelaCasa(Math.min(300,POLITICA.obsolescencia.bonusMaximo),quantidadeCasasRateio,indiceCasa);
      const parcelaCobertura=parcelaCasa(POLITICA.cobertura.bonusMaximo,quantidadeCasasRateio,indiceCasa);
      const calculoCobertura=calcularCoberturaCasa(item.competenciaAnteriorFonte===anteriorCompetencia?item.coberturaAnteriorFonte:anterior?.coberturaEstoque,item.coberturaEstoque,parcelaCobertura,{...POLITICA.cobertura,meta:metaCoberturaCasa(item)});
      const prevencao=item.prevencaoOrigem==='ULTIMA_COMPRA_H_VALOR_ESTOQUE_N'?calcularPrevencaoCasa(item.prevencaoCompetenciaAnterior===anteriorCompetencia?item.prevencaoValorAnterior:anterior?.prevencaoOrigem===item.prevencaoOrigem?anterior.prevencaoValorAtual:null,item.prevencaoValorAtual,parcelaObsolescencia):null;
      const calculoObsolescencia = prevencao?{reducao:prevencao.reducaoValor,reducaoBonificada:Math.max(0,prevencao.reducaoValor||0),bonus:prevencao.bonus,status:prevencao.status,possuiHistorico:prevencao.anterior!==null}:calcularObsolescenciaCasa(anterior?.indiceObsolescencia,item.indiceObsolescencia,parcelaObsolescencia);

      return {
        unidade:
          item.unidade ||
          item.nucleo,
        nucleo:
          item.nucleo ||
          item.regiao ||
          item.unidade,
        regiao:
          item.regiao || "",
        metaCobertura:metaCoberturaCasa(item), coberturaAtual:calculoCobertura.atual, coberturaAnterior:calculoCobertura.anterior, variacaoCobertura:calculoCobertura.variacao, atingiuCobertura:calculoCobertura.atingiu, bonusCobertura:calculoCobertura.bonus, parcelaCobertura, statusCobertura:calculoCobertura.status, origemCobertura:item.origemCobertura||"",
        prevencao,
        prevencaoSerieMensal:item.prevencaoSerieMensal||[],
        carroParadoPercentual:item.carroParadoPercentual ?? null,
        controleOs:item.controleOs ?? null,
        totalOs:item.totalOs ?? null,
        aguardandoCompras:item.aguardandoCompras ?? null,

        ...calcularDisponibilidadeCasa(item, POLITICA, quantidadeCasasRateio, indiceCasa),
        disponibilidadeA:
          item.disponibilidadeA,
        disponibilidadeB:
          item.disponibilidadeB,
        disponibilidadeC:
          item.disponibilidadeC,
        disponibilidadeTotal:
          item.disponibilidadeTotal,

        obsolescenciaAtual:
          prevencao?prevencao.atual:item.indiceObsolescencia,
        obsolescenciaAnterior:
          prevencao?prevencao.anterior:(anterior?.indiceObsolescencia ?? null),
        reducaoObsolescencia:
          calculoObsolescencia.reducao,
        reducaoBonificada:
          calculoObsolescencia
            .reducaoBonificada,
        statusObsolescencia:
          calculoObsolescencia.status,
        possuiHistoricoObsolescencia:
          calculoObsolescencia
            .possuiHistorico,
        reduziuObsolescencia:
          calculoObsolescencia.reducao !==
            null &&
          calculoObsolescencia.reducao > 0,
        parcelaObsolescencia,
        bonusObsolescencia:
          calculoObsolescencia.bonus
      };
    });

  // Cada casa gera seus próprios bônus A e B. O total é a soma das casas vinculadas.
  const registrosDisponibilidade = detalhesUnidades.filter(item =>
    item.disponibilidadeA != null || item.disponibilidadeB != null
  );
  const detalhesCasasDisponibilidade = detalhesUnidades;
  const casasAtingiramA = registrosDisponibilidade.filter(item => item.atingiuA).length;
  const casasAtingiramB = registrosDisponibilidade.filter(item => item.atingiuB).length;
  const atingiuA = casasAtingiramA > 0;
  const atingiuB = casasAtingiramB > 0;
  const bonusA = Math.round(somar(registrosDisponibilidade.map(item => item.bonusA))*100)/100;
  const bonusB = Math.round(somar(registrosDisponibilidade.map(item => item.bonusB))*100)/100;

  const bonusObsolescencia = Math.min(300,Math.max(0,Math.round(somar(detalhesUnidades.map(item=>item.bonusObsolescencia))*100)/100));

  const avaliacaoOs=calcularOsResponsavel(detalhesUnidades,POLITICA.controleOs.meta);
  const controleOs=avaliacaoOs.media;
  const atingiuOs=avaliacaoOs.atingiu;

  const bonusOs =
    atingiuOs
      ? POLITICA.controleOs.bonus
      : 0;

  const bonusCobertura=Math.round(somar(detalhesUnidades.map(c=>c.bonusCobertura))*100)/100;
  const carroParado=avaliarCarroParado(detalhesUnidades);
  const fechamentoCarro=aplicarCarroParado(bonusA + bonusB + bonusObsolescencia + bonusOs + bonusCobertura,carroParado);
  const bonusTotal = fechamentoCarro.bonusTotal;

  const unidadesComObsolescencia =
    detalhesUnidades.filter(item =>
      item.obsolescenciaAtual !==
        null &&
      item.obsolescenciaAtual !==
        undefined
    );

  const reducoesObsolescencia =
    unidadesComObsolescencia.filter(
      item =>
        item.reduziuObsolescencia
    ).length;

  const indicadoresAtingidos = casasAtingiramA + casasAtingiramB + reducoesObsolescencia + Number(atingiuOs) + (POLITICA.cobertura.bonusMaximo>0?detalhesUnidades.filter(c=>c.atingiuCobertura).length:0);
  const totalMetasPossiveis = quantidadeCasasRateio * 2 + unidadesComObsolescencia.length + Number(controleOs !== null) + (POLITICA.cobertura.bonusMaximo>0?quantidadeCasasRateio:0);

  const status =
    totalMetasPossiveis > 0 &&
    indicadoresAtingidos ===
      totalMetasPossiveis
      ? "COMPLETO"
      : indicadoresAtingidos > 0
        ? "PARCIAL"
        : "NÃO ATINGIU";

  const obsolescenciaAtual =
    media(
      unidadesComObsolescencia.map(
        item =>
          item.obsolescenciaAtual
      )
    );

  const obsolescenciaAnterior =
    media(
      unidadesComObsolescencia.map(
        item =>
          item.obsolescenciaAnterior
      )
    );

  return {
    responsavelId:
      responsavel.id,
    nome:
      responsavel.nome,
    cargo: responsavel.cargo || "Analista de Compras",
    politica: responsavel.politica || "analista",
    limites: POLITICA,
    bonusCobertura,
    carroParado,
    ...fechamentoCarro,
    coberturaPendente: POLITICA.cobertura.bonusMaximo>0&&(POLITICA.cobertura.pendente||detalhesUnidades.some(c=>c.coberturaAtual==null)),
    statusCobertura: POLITICA.cobertura.bonusMaximo===0 ? "Não prevista nesta competência" : POLITICA.cobertura.pendente?"Pendente: regra de cobertura para analistas não definida": detalhesUnidades.some(c=>c.coberturaAtual==null)?"Pendente: faltam dados de cobertura":"Apurada · meta conforme a casa",
    competencia,
    competenciaAnterior:
      anteriorCompetencia,

    unidadesAvaliadas:
      detalhesUnidades.map(item =>
        item.unidade
      ),

    quantidadeUnidades:
      [...mapaAtual.keys()].length,

    detalhesUnidades,
    detalhesCasasDisponibilidade,

    quantidadeCasasRateio,
    casasAtingiramA,
    casasAtingiramB,
    obsolescenciaAtual,
    obsolescenciaAnterior,

    diferencaObsolescencia:
      obsolescenciaAtual !== null &&
      obsolescenciaAnterior !== null
        ? obsolescenciaAnterior -
          obsolescenciaAtual
        : null,

    controleOs,
    osCompleto:avaliacaoOs.completo,
    osAvaliado:avaliacaoOs.filiaisInformadas>0,
    osFiliaisInformadas:avaliacaoOs.filiaisInformadas,
    osFiliaisEsperadas:avaliacaoOs.filiaisEsperadas,
    atingiuA,
    atingiuB,
    reduziuObsolescencia:
      reducoesObsolescencia > 0,
    atingiuOs,

    bonusA,
    bonusB,
    bonusObsolescencia,
    bonusOs,
    bonusTotal,

    indicadoresAtingidos,
    totalMetasPossiveis,
    status
  };
}


function chaveAjusteApuracao(
  competencia,
  responsavelId
) {
  return [
    competencia,
    responsavelId
  ].join("__");
}

function obterAjusteApuracao(
  competencia,
  responsavelId
) {
  return state.ajustes.find(item =>
    item.competencia === competencia &&
    item.responsavelId === responsavelId
  ) || null;
}

function aplicarAjusteApuracao(
  apuracao
) {
  const ajuste =
    obterAjusteApuracao(
      apuracao.competencia,
      apuracao.responsavelId
    );

  if (!ajuste) {
    return apuracao;
  }

  if (
    ajuste.excluida === true ||
    ajuste.excluida === "true"
  ) {
    return {
      ...apuracao,
      excluida: true,
      ajusteManual: true,
      observacaoAjuste:
        ajuste.observacao || ""
    };
  }

  const bonusA =
    ajuste.bonusA !== undefined
      ? Number(ajuste.bonusA || 0)
      : apuracao.bonusA;

  const bonusB =
    ajuste.bonusB !== undefined
      ? Number(ajuste.bonusB || 0)
      : apuracao.bonusB;

  const valorPrevencao=Number(ajuste.bonusObsolescencia !== undefined ? ajuste.bonusObsolescencia : apuracao.bonusObsolescencia);
  const bonusObsolescencia = Number.isFinite(valorPrevencao)?Math.min(300,Math.max(0,Math.round(valorPrevencao*100)/100)):0;

  const bonusOs =
    ajuste.bonusOs !== undefined
      ? Number(ajuste.bonusOs || 0)
      : apuracao.bonusOs;

  return {
    ...apuracao,
    bonusA,
    bonusB,
    bonusObsolescencia,
    bonusOs,
    ...aplicarCarroParado(bonusA+bonusB+bonusObsolescencia+bonusOs+Number(apuracao.bonusCobertura||0),apuracao.carroParado||{penalidade:0}),
    status:
      ajuste.status ||
      "AJUSTADO",
    ajusteManual: true,
    observacaoAjuste:
      ajuste.observacao || ""
  };
}

async function salvarAjusteApuracao(
  dados
) {
  const id =
    chaveAjusteApuracao(
      dados.competencia,
      dados.responsavelId
    );

  await comTimeout(
    setDoc(
      doc(
        bancoCompras,
        COLECOES.ajustes,
        id
      ),
      {
        ...dados,
        id,
        atualizadoEm:
          serverTimestamp()
      },
      {
        merge: true
      }
    ),
    TIMEOUT_BANCO,
    "Não foi possível salvar a correção da apuração."
  );
}

async function excluirApuracaoResponsavel(
  apuracao
) {
  await salvarAjusteApuracao({
    competencia:
      apuracao.competencia,
    responsavelId:
      apuracao.responsavelId,
    nome:
      apuracao.nome,
    excluida:
      true,
    observacao:
      "Apuração excluída manualmente."
  });
}

async function limparAjustesCompetencia(
  competencia
) {
  const ajustes =
    state.ajustes.filter(item =>
      item.competencia === competencia
    );

  if (!ajustes.length) return;

  const lotes =
    dividirEmLotes(
      ajustes,
      TAMANHO_LOTE
    );

  for (const lote of lotes) {
    const batch =
      writeBatch(bancoCompras);

    lote.forEach(item => {
      batch.delete(
        doc(
          bancoCompras,
          COLECOES.ajustes,
          item.id ||
            chaveAjusteApuracao(
              item.competencia,
              item.responsavelId
            )
        )
      );
    });

    await comTimeout(
      batch.commit(),
      TIMEOUT_BANCO,
      "Não foi possível limpar os ajustes do mês."
    );
  }

  state.ajustes =
    state.ajustes.filter(item =>
      item.competencia !== competencia
    );
}


function auditarVinculosApuracao() {
  const competencia =
    state.competencia;

  const conflitos = [];

  state.indicadores
    .filter(indicador =>
      indicador.competencia ===
        competencia &&
      !indicadorEhGlobal(indicador) &&
      !indicadorInvalidoParaApuracao(
        indicador
      )
    )
    .forEach(indicador => {
      const vinculados =
        state.responsaveis
          .filter(responsavel =>
            responsavel.ativo !== false &&
            unidadeCorresponde(
              responsavel,
              indicador
            )
          )
          .map(item =>
            item.nome
          );

      if (!vinculados.length) {
        conflitos.push({
          tipo:
            "SEM_RESPONSAVEL",
          unidade:
            indicador.unidade ||
            indicador.nucleo,
          regiao:
            indicador.regiao || ""
        });
      }
    });

  if (conflitos.length) {
    console.warn(
      "[CAMPANHA COMPRAS] Auditoria de vínculos:",
      conflitos
    );
  }

  return conflitos;
}

function recalcularApuracao() {
 const ativos=state.responsaveis.filter(p=>p.ativo!==false&&(!p.competenciaInicio||state.competencia>=p.competenciaInicio));
 const base=ativos.filter(p=>!fatorLideranca(p)).map(p=>calcularApuracaoResponsavel(p,state.competencia)).map(aplicarAjusteApuracao).filter(p=>!p.excluida);
 const lideranca=ativos.filter(p=>fatorLideranca(p)).map(p=>({...calcularApuracaoResponsavel({...p,unidades:[]},state.competencia,[]),...calcularLiderancaCompras(p,base,state.competencia),coberturaPendente:false,osCompleto:true}));
 state.apuracao=[...base,...lideranca];
 auditarVinculosApuracao();
}

/* ==========================================================================
   IMPORTAÇÃO
========================================================================== */

function localizarColuna(
  aliases
) {
  const headers =
    state.importacao.headers
      .map(normalizar);

  for (const alias of aliases) {
    const alvo =
      normalizar(alias);

    let indice =
      headers.findIndex(
        cabecalho =>
          cabecalho === alvo
      );

    if (indice >= 0) {
      return indice;
    }

    indice =
      headers.findIndex(
        cabecalho =>
          cabecalho.includes(alvo) ||
          alvo.includes(cabecalho)
      );

    if (indice >= 0) {
      return indice;
    }
  }

  return -1;
}

function valorLinha(
  linha,
  indice
) {
  return indice >= 0
    ? linha[indice] ?? ""
    : "";
}

function mapaImportacao() {
  return {
    competencia:
      localizarColuna([
        "Competencia",
        "Competência",
        "Mes",
        "Mês",
        "Periodo",
        "Período"
      ]),

    nucleo:
      localizarColuna([
        "Nucleo",
        "Núcleo",
        "Grupo",
        "Empresa"
      ]),

    unidade:
      localizarColuna([
        "Unidade",
        "Filial",
        "Loja",
        "Casa",
        "Nucleo",
        "Núcleo"
      ]),

    regiao:
      localizarColuna([
        "Regiao",
        "Região",
        "UF",
        "Estado"
      ]),

    disponibilidadeA:
      localizarColuna([
        "Disponibilidade A",
        "% Disponibilidade A",
        "Curva A",
        "A"
      ]),

    disponibilidadeB:
      localizarColuna([
        "Disponibilidade B",
        "% Disponibilidade B",
        "Curva B",
        "B"
      ]),

    indiceObsolescencia:
      localizarColuna([
        "Indice Obsolescencia",
        "Índice Prevenção à Obsolescência",
        "Indice de Obsolescencia",
        "Obsolescencia",
        "Prevenção à Obsolescência",
        "Classificacao D",
        "Classificação D",
        "% D"
      ]),

    controleOs:
      localizarColuna([
        "Controle OS",
        "Controle de OS",
        "OS Compras",
        "Aguardando Pecas Depto Compras",
        "Aguardando Peças Depto Compras",
        "% OS",
        "Percentual OS"
      ]),

    valorEstoque:
      localizarColuna([
        "Valor Estoque",
        "Estoque Atual Val",
        "Valor do Estoque"
      ]),

    observacao:
      localizarColuna([
        "Observacao",
        "Observação",
        "Justificativa"
      ])
  };
}

function detectarTipoArquivo(
  mapa
) {
  const possuiDisponibilidade =
    mapa.disponibilidadeA >= 0 ||
    mapa.disponibilidadeB >= 0;

  const possuiObsolescencia =
    mapa.indiceObsolescencia >= 0;

  const possuiOs =
    mapa.controleOs >= 0;

  const quantidade = [
    possuiDisponibilidade,
    possuiObsolescencia,
    possuiOs
  ].filter(Boolean).length;

  if (quantidade >= 2) {
    return "consolidado";
  }

  if (possuiDisponibilidade) {
    return "disponibilidade";
  }

  if (possuiObsolescencia) {
    return "obsolescencia";
  }

  if (possuiOs) {
    return "os";
  }

  return "";
}

function inferirRegiao(
  unidade,
  regiaoArquivo
) {
  if (texto(regiaoArquivo)) {
    return normalizar(
      regiaoArquivo
    );
  }

  const valor =
    normalizar(unidade);

  const regras = [
    {
      alvos: [
        "D MATO GROSSO",
        "M MATO GROSSO",
        "FIAT CENTRO OESTE",
        "CUIABA",
        "SINOP",
        "AGUA BOA"
      ],
      regiao: "MT"
    },
    {
      alvos: [
        "D RONDONIA",
        "PORTO VELHO",
        "VILHENA",
        "JI PARANA",
        "JIPARANA"
      ],
      regiao: "RO"
    },
    {
      alvos: [
        "D PARA",
        "M PARA",
        "FIAT PARA",
        "ANANINDEUA",
        "BELEM"
      ],
      regiao: "PA"
    },
    {
      alvos: ["D PIAUI", "TERESINA"],
      regiao: "PI"
    },
    {
      alvos: [
        "D MARANHAO",
        "SAO LUIS",
        "BACABAL"
      ],
      regiao: "MA"
    },
    {
      alvos: ["M AMAPA", "MACAPA"],
      regiao: "AP"
    },
    {
      alvos: ["JATAI", "MINEIROS"],
      regiao: "GO"
    }
  ];

  for (const regra of regras) {
    if (
      regra.alvos.some(alvo =>
        valor === alvo ||
        valor.includes(alvo) ||
        alvo.includes(valor)
      )
    ) {
      return regra.regiao;
    }
  }

  return "";
}

function detectarFormatoEspecial(
  matriz
) {
  if(matriz.slice(0,8).some(r=>normalizar(r[0])==='EMPRESA'&&normalizar(r[2])==='NRO OS'&&['JUSTIFICATIVA','DES JUSTIFICATIVA'].includes(normalizar(r[9]))))return 'os_detalhadas';
  const primeirasLinhas =
    matriz.slice(0, 8);

  const possuiClassAbc =
    primeirasLinhas.some(linha =>
      linha.some(celula =>
        normalizar(celula) ===
          "CLASS ABC"
      )
    );

  const possuiNucleo =
    primeirasLinhas.some(linha =>
      linha.some(celula =>
        normalizar(celula) ===
          "NUCLEO"
      )
    );

  const possuiCabecalhosCurva =
    primeirasLinhas.some(linha => {
      const valores =
        linha.map(normalizar);

      return (
        valores.includes("A") &&
        valores.includes("B") &&
        valores.includes("C") &&
        valores.includes("TOTAL")
      );
    });

  if (
    possuiClassAbc &&
    possuiNucleo &&
    possuiCabecalhosCurva
  ) {
    return "disponibilidade_curvas";
  }

  const possuiJustificativa =
    primeirasLinhas.some(linha =>
      linha.some(celula =>
        [
          "DES JUSTIFICATIVA",
          "DES JUSTIFICATIVA "
        ].includes(
          normalizar(celula)
        )
      )
    );

  const possuiPercentualOs =
    primeirasLinhas.some(linha =>
      linha.some(celula =>
        [
          "OS S",
          "% OS S",
          "PERCENTUAL OS"
        ].includes(
          normalizar(celula)
        ) ||
        normalizar(celula)
          .includes("OS")
      )
    );

  if (
    possuiJustificativa &&
    possuiPercentualOs
  ) {
    return "os_justificativas";
  }

  const possuiClassificacaoDias =
    primeirasLinhas.some(linha =>
      linha.some(celula => {
        const valor =
          normalizar(celula);

        return (
          valor.includes(
            "CLASSIFICACAO DIAS"
          ) ||
          valor.includes(
            "CLASSIFICACAO DIAS MO"
          )
        );
      })
    );

  const possuiMaior365 =
    primeirasLinhas.some(linha =>
      linha.some(celula => {
        const valor =
          normalizar(celula);

        return (
          valor.includes(
            "MAIOR QUE 365"
          ) ||
          valor.includes(
            "ACIMA DE 365"
          )
        );
      })
    );

  const possuiEmpresa =
    primeirasLinhas.some(linha =>
      linha.some(celula =>
        normalizar(celula) ===
          "EMPRESA"
      )
    );

  if (
    possuiClassificacaoDias &&
    possuiMaior365 &&
    possuiEmpresa
  ) {
    return "obsolescencia_365";
  }

  return "";
}

function prepararMatrizEspecial(
  matriz,
  formato
) {
  if(formato==='os_detalhadas')return {headers:['Empresa','Categoria','NRO_OS','','','','','','','Justificativa'],rows:matriz};
  if (
    formato ===
    "disponibilidade_curvas"
  ) {
    const indiceCabecalho =
      matriz.findIndex(linha => {
        const valores =
          linha.map(normalizar);

        return (
          valores.includes("NUCLEO") &&
          (
            valores.includes(
              "EMPRESA ABREVIADO"
            ) ||
            valores.includes(
              "EMPRESA"
            )
          ) &&
          valores.includes(
            "% DISPONIBILIDADE"
          )
        );
      });

    if (indiceCabecalho >= 0) {
      const cabecalho =
        matriz[indiceCabecalho]
          .map(normalizar);

      const indiceNucleo =
        cabecalho.findIndex(item =>
          item === "NUCLEO"
        );

      const indiceEmpresa =
        cabecalho.findIndex(item =>
          item ===
            "EMPRESA ABREVIADO" ||
          item === "EMPRESA"
        );

      /*
      No relatório real existem quatro colunas com o mesmo
      título "% Disponibilidade", correspondentes a A, B, C e Total.
      Elas aparecem imediatamente após Empresa_Abreviado.
      */
      const indicesPercentuais =
        cabecalho
          .map((item, indice) => ({
            item,
            indice
          }))
          .filter(item =>
            item.item ===
              "% DISPONIBILIDADE"
          )
          .map(item =>
            item.indice
          );

      if (
        indiceNucleo >= 0 &&
        indiceEmpresa >= 0 &&
        indicesPercentuais.length >= 4
      ) {
        let nucleoAtual = "";

        const rows =
          matriz
            .slice(
              indiceCabecalho + 1
            )
            .map(linha => {
              const nucleoLinha =
                texto(
                  linha[indiceNucleo]
                );

              if (nucleoLinha) {
                nucleoAtual =
                  nucleoLinha;
              }

              return [
                nucleoAtual,
                linha[indiceEmpresa] ??
                  "",
                linha[
                  indicesPercentuais[0]
                ] ?? "",
                linha[
                  indicesPercentuais[1]
                ] ?? "",
                linha[
                  indicesPercentuais[2]
                ] ?? "",
                linha[
                  indicesPercentuais[3]
                ] ?? ""
              ];
            });

        return {
          headers: [
            "Nucleo",
            "Empresa",
            "Disponibilidade A",
            "Disponibilidade B",
            "Disponibilidade C",
            "Disponibilidade Total"
          ],
          rows
        };
      }
    }

    /*
    Compatibilidade com o modelo antigo:
    Núcleo | A | B | C | Total
    */
    const indiceLinhaCurvas =
      matriz.findIndex(linha => {
        const valores =
          linha.map(normalizar);

        return (
          valores.includes("A") &&
          valores.includes("B") &&
          valores.includes("C") &&
          valores.includes("TOTAL")
        );
      });

    const indiceLinhaNucleo =
      matriz.findIndex(
        (linha, indice) =>
          indice >= indiceLinhaCurvas &&
          linha.some(celula =>
            normalizar(celula) ===
              "NUCLEO"
          )
      );

    const inicioDados =
      Math.max(
        indiceLinhaCurvas,
        indiceLinhaNucleo
      ) + 1;

    return {
      headers: [
        "Nucleo",
        "Empresa",
        "Disponibilidade A",
        "Disponibilidade B",
        "Disponibilidade C",
        "Disponibilidade Total"
      ],
      rows:
        matriz
          .slice(inicioDados)
          .map(linha => [
            linha[0] ?? "",
            linha[0] ?? "",
            linha[1] ?? "",
            linha[2] ?? "",
            linha[3] ?? "",
            linha[4] ?? ""
          ])
    };
  }

  if (
    formato ===
    "obsolescencia_365"
  ) {
    const indiceLinhaFaixas =
      matriz.findIndex(linha =>
        linha.some(celula =>
          normalizar(celula)
            .includes(
              "MAIOR QUE 365"
            )
        )
      );

    const indiceLinhaEmpresa =
      matriz.findIndex(
        (linha, indice) =>
          indice >= indiceLinhaFaixas &&
          linha.some(celula =>
            normalizar(celula) ===
              "EMPRESA"
          )
      );

    if (
      indiceLinhaFaixas < 0 ||
      indiceLinhaEmpresa < 0
    ) {
      return null;
    }

    const linhaFaixas =
      matriz[indiceLinhaFaixas] ||
      [];

    const linhaCabecalho =
      matriz[indiceLinhaEmpresa] ||
      [];

    const indiceInicio365 =
      linhaFaixas.findIndex(celula =>
        normalizar(celula)
          .includes(
            "MAIOR QUE 365"
          )
      );

    let indiceValor365 =
      indiceInicio365;

    let indicePercentual365 =
      -1;

    for (
      let indice = indiceInicio365;
      indice <
        Math.min(
          linhaCabecalho.length,
          indiceInicio365 + 4
        );
      indice += 1
    ) {
      const cabecalho =
        normalizar(
          linhaCabecalho[indice]
        );

      if (
        cabecalho === "VALOR" &&
        indiceValor365 <
          indiceInicio365
      ) {
        indiceValor365 =
          indice;
      }

      if (
        cabecalho === "%" ||
        cabecalho.includes(
          "PERCENTUAL"
        )
      ) {
        indicePercentual365 =
          indice;
        break;
      }
    }

    /*
    No modelo apresentado:
    H = Valor maior que 365
    I = Percentual maior que 365
    */
    if (indicePercentual365 < 0) {
      indicePercentual365 =
        indiceInicio365 + 1;
    }

    if (indiceValor365 < 0) {
      indiceValor365 =
        indiceInicio365;
    }

    return {
      headers: [
        "Empresa",
        "Valor Maior que 365",
        "Indice Obsolescencia"
      ],
      rows:
        matriz
          .slice(
            indiceLinhaEmpresa + 1
          )
          .map((linha,indice) => [
            linha[0] ?? "",
            linha[indiceValor365] ?? "",
            linha[indicePercentual365] ?? "",
            indice + indiceLinhaEmpresa + 2
          ])
    };
  }

  if (
    formato ===
    "os_justificativas"
  ) {
    const indiceCabecalho =
      matriz.findIndex(linha =>
        linha.some(celula =>
          normalizar(celula) ===
            "DES JUSTIFICATIVA"
        )
      );

    const cabecalho =
      matriz[indiceCabecalho] || [];

    let indiceDescricao =
      cabecalho.findIndex(celula =>
        normalizar(celula) ===
          "DES JUSTIFICATIVA"
      );

    let indicePercentual =
      cabecalho.findIndex(celula => {
        const valor =
          normalizar(celula);

        return (
          valor.includes("OS") ||
          valor.includes("PERCENTUAL")
        );
      });

    if (indiceDescricao < 0) {
      indiceDescricao = 0;
    }

    if (indicePercentual < 0) {
      indicePercentual = 1;
    }

    return {
      headers: [
        "DES_JUSTIFICATIVA",
        "Controle OS"
      ],
      rows:
        matriz
          .slice(indiceCabecalho + 1)
          .map(linha => [
            linha[indiceDescricao] ?? "",
            linha[indicePercentual] ?? ""
          ])
    };
  }

  return null;
}

function processarDisponibilidadeCurvas() {
  const importacao =
    state.importacao;

  const marcadoresProibidos = [
    "FILTROS APLICADOS",
    "FILTRO APLICADO",
    "CLASS ABC",
    "QTD CONTABIL",
    "VALOR DINAMICO",
    "PERCENT PROJECAO",
    "TEM VALOR E SIM",
    "ANO MAIOR QUE",
    "EM BRANCO",
    "DES NUCLEO NAO E"
  ];

  const linhasValidas =
    importacao.rows.filter(linha => {
      const nucleo =
        normalizar(linha[0]);

      const empresa =
        normalizar(linha[1]);

      if (
        !nucleo ||
        !empresa ||
        empresa === "TOTAL"
      ) {
        return false;
      }

      if (
        marcadoresProibidos.some(
          marcador =>
            nucleo.includes(marcador) ||
            empresa.includes(marcador)
        )
      ) {
        return false;
      }

      const percentuais = [
        linha[2],
        linha[3],
        linha[4],
        linha[5]
      ].map(
        percentualNormalizado
      );

      return percentuais.some(valor =>
        Number.isFinite(
          Number(valor)
        ) &&
        Number(valor) >= 0 &&
        Number(valor) <= 100
      );
    });

  if (!linhasValidas.length) {
    importacao.erros.push(
      "Nenhuma casa válida foi encontrada no relatório ABC."
    );

    return;
  }

  importacao.registros =
    linhasValidas.map(
      (linha, indice) => {
        const nucleo =
          texto(linha[0]);

        const empresa =
          texto(linha[1]);

        return {
          competencia:
            importacao.competencia,

          /*
          Núcleo é usado para agrupar as casas.
          Unidade é a casa efetivamente atendida pelo colaborador.
          */
          nucleo,
          unidade:
            empresa,
          empresaAbreviado:
            empresa,
          regiao:
            inferirRegiao(
              empresa,
              inferirRegiao(
                nucleo,
                ""
              )
            ),
          aplicacaoGlobal:
            false,

          disponibilidadeA:
            percentualNormalizado(
              linha[2]
            ),
          disponibilidadeB:
            percentualNormalizado(
              linha[3]
            ),
          disponibilidadeC:
            percentualNormalizado(
              linha[4]
            ),
          disponibilidadeTotal:
            percentualNormalizado(
              linha[5]
            ),

          tipoImportacao:
            "disponibilidade",
          modeloImportacao:
            "ABC_POR_NUCLEO_E_CASA",
          arquivoOrigem:
            importacao.arquivo?.name ||
            "",
          abaOrigem:
            importacao.aba ||
            "",
          linhaOrigem:
            indice + 1,

          observacao:
            "Disponibilidade A/B calculada individualmente por casa, somando os bônus das casas que atingiram a meta."
        };
      }
    );

  importacao.registros.forEach(registro=>{
    registro.responsaveisVinculados=state.responsaveis.filter(p=>p.ativo!==false&&unidadeCorresponde(p,registro)).map(p=>p.nome).join(", ");
    if(!registro.responsaveisVinculados)importacao.avisos.push("Sem responsável vinculado: "+registro.unidade+". Confira a base de responsáveis.");
  });
  const nucleos =
    new Set(
      importacao.registros.map(item =>
        normalizar(item.nucleo)
      )
    );

  importacao.avisos.push(
    `${importacao.registros.length} casa(s) de ${nucleos.size} núcleo(s) serão avaliadas individualmente, conforme os vínculos de cada colaborador.`
  );

  importacao.avisos.push(
    "A verba de cada curva, conforme cargo e competência, é dividida entre todas as casas cadastradas do colaborador. Cada casa recebe sua parcela somente quando atingir a respectiva meta. Casas sem dados não redistribuem sua parcela."
  );
}


function processarObsolescencia365() {
  const importacao =
    state.importacao;

  const marcadoresProibidos = [
    "FILTROS APLICADOS",
    "FILTRO APLICADO",
    "CLASSIFICACAO DIAS",
    "ATE 90",
    "ENTRE 91 E 180",
    "ENTRE 181 E 365",
    "MAIOR QUE 365",
    "EMPRESA",
    "TOTAL"
  ];

  const linhasValidas =
    importacao.rows.filter(linha => {
      const unidade =
        normalizar(linha[0]);

      if (!unidade) {
        return false;
      }

      if (
        marcadoresProibidos.some(
          marcador =>
            unidade === marcador ||
            unidade.includes(
              marcador
            )
        )
      ) {
        return false;
      }

      const indice =
        lerPercentualObsoleto(
          linha[2]
        );

      if(indice === null)importacao.avisos.push(`Sem percentual na coluna I para ${texto(linha[0])}. Esta casa não será bonificada sem medição.`);
      return (
        indice !== null && indice !== undefined && Number.isFinite(Number(indice)) &&
        Number(indice) >= 0 &&
        Number(indice) <= 100
      );
    });

  if (!linhasValidas.length) {
    importacao.erros.push(
      "Nenhuma unidade válida foi encontrada na planilha de prevenção à obsolescência."
    );

    return;
  }

  importacao.registros =
    linhasValidas.map(
      (linha, indiceLinha) => {
        const unidade =
          texto(linha[0]);

        return {
          competencia:
            importacao.competencia,
          nucleo:
            unidade,
          unidade,
          regiao:
            inferirRegiao(
              unidade,
              ""
            ),
          aplicacaoGlobal:
            false,

          valorObsoleto365:
            numero(
              linha[1]
            ),

          indiceObsolescencia:
            lerPercentualObsoleto(
              linha[2]
            ),

          tipoImportacao:
            "obsolescencia",
          arquivoOrigem:
            importacao.arquivo?.name ||
            "",
          abaOrigem:
            importacao.aba ||
            "",
          linhaOrigem:
            linha[3] || indiceLinha + 1,
          colunaPercentualOrigem: "I",
          colunaValorOrigem: "H",

          observacao:
            "Formato legado de estoque acima de 365 dias; comparar com a mesma casa no mês imediatamente anterior."
        };
      }
    );

  importacao.avisos.push(
    `${importacao.registros.length} unidade(s) de prevenção à obsolescência serão comparadas com o mês anterior.`
  );

  if (
    !state.indicadores.some(item =>
      item.competencia ===
        competenciaAnterior(
          importacao.competencia
        ) &&
      item.indiceObsolescencia !==
        undefined
    )
  ) {
    importacao.avisos.push(
      "Não existe planilha do mês anterior. Esta competência será tratada como primeira medição e não gerará bônus de prevenção à obsolescência."
    );
  }
}

function processarOsDetalhadas(){
 const imp=state.importacao;
 try{
  const resultado=imp.planilhasOs?.length?montarLoteOs(imp.planilhasOs):analisarOsCompras(imp.rows);
  const escopo=escopoOsCompras(resultado.registros);
  imp.registros=resultado.registros.map(r=>({...r,competencia:imp.competencia,nucleo:r.unidade,aplicacaoGlobal:false,tipoImportacao:'os',arquivoOrigem:r.arquivoOrigem||imp.arquivo?.name||'',abaOrigem:r.abaOrigem||imp.aba,colunaFilialOrigem:'A',colunaMotivoOrigem:'J',modeloImportacao:'OS_DETALHADAS_POR_FILIAL',escopoOs:r.escopoOs||escopo,responsaveisVinculados:state.responsaveis.filter(p=>p.ativo!==false&&unidadeCorresponde(p,r)).map(p=>p.nome).join(', ')}));
  imp.avisos.push(`${resultado.totalOs} O.S. em ${imp.registros.length} filiais. ${resultado.aguardandoCompras} aguardando Compras. Percentual da filial = O.S. aguardando Compras / total de O.S. abertas da filial. Bônus conforme cargo e competência pela média simples das filiais informadas do colaborador, até 10%.`);
  imp.avisos.push('Escopo: '+escopo+'. Somente as casas presentes neste conjunto terão suas O.S. substituídas; as demais casas e indicadores serão preservados.');
  for(const p of state.responsaveis.filter(p=>p.ativo!==false&&!fatorLideranca(p))){const casas=p.unidades||[];const doGrupo=casas.filter(unidade=>escopo==='misto'||escopoOsCompras([{unidade}])===escopo);const faltam=doGrupo.filter(unidade=>!imp.registros.some(r=>casaEquipeCompras(r)?.unidade===casaEquipeCompras({unidade})?.unidade));if(faltam.length)imp.avisos.push(p.nome+': casas sem informação neste arquivo: '+faltam.join(', ')+'. Não serão consideradas como 0%.');}
  if(resultado.duplicadas)imp.avisos.push(`${resultado.duplicadas} linha(s) duplicada(s) da mesma O.S. e filial foram contadas uma única vez.`);
  for(const r of imp.registros)if(!r.responsaveisVinculados)imp.avisos.push('Sem responsável vinculado: '+r.unidade+'.');
 }catch(e){imp.erros.push(e.message);}
}

function processarOsJustificativas(){state.importacao.erros.push('O resumo global não permite apurar por filial. Importe ANÁLISE DE O.S. com EMPRESA (A), NRO_OS (C) e JUSTIFICATIVA (J).');}


function processarImportacao() {
  const importacao =
    state.importacao;

  importacao.registros = [];
  importacao.erros = [];
  importacao.avisos = [];
  if(importacao.formatoEspecial==='prevencao_historico'){
   try{const dados=lerHistoricoPrevencao(importacao.matrizPrevencao,importacao.competencia,u=>casaEquipeCompras({unidade:u})?.unidade||null);importacao.registros=dados.registros.map(r=>({...r,arquivoOrigem:importacao.arquivo?.name||'',abaOrigem:importacao.aba,responsaveisVinculados:state.responsaveis.filter(p=>p.ativo!==false&&unidadeCorresponde(p,r)).map(p=>p.nome).join(', ')}));importacao.avisos=dados.avisos;}catch(e){importacao.erros.push(e.message);}renderizarImportacao();return;
  }
  if(importacao.formatoEspecial==='cobertura_estoque'){const dados=lerCoberturaEstoque(importacao.matrizCobertura,importacao.competencia);Object.assign(importacao,dados,{tipo:"cobertura"});renderizarImportacao();return;}
  if(importacao.competenciaImagens && importacao.competenciaImagens !== importacao.competencia){
    importacao.erros.push("A competência dos prints mudou. Abra Conferir prints do conjunto e confirme novamente o mês.");
    renderizarImportacao();return;
  }

  if (
    importacao.formatoEspecial ===
    "disponibilidade_curvas"
  ) {
    processarDisponibilidadeCurvas();
    renderizarImportacao();
    return;
  }

  if (
    importacao.formatoEspecial ===
    "os_justificativas"
  ) {
    processarOsJustificativas();
    renderizarImportacao();
    return;
  }

  if (
    importacao.formatoEspecial ===
    "obsolescencia_365"
  ) {
    processarObsolescencia365();
    renderizarImportacao();
    return;
  }

  if(importacao.formatoEspecial==='os_detalhadas'){processarOsDetalhadas();renderizarImportacao();return;}

  const mapa =
    mapaImportacao();

  const tipoDetectado =
    detectarTipoArquivo(
      mapa
    );

  const tipo =
    importacao.tipo === "auto"
      ? tipoDetectado
      : importacao.tipo;

  if (!tipo) {
    importacao.erros.push(
      "Não foi possível identificar as colunas de disponibilidade, prevenção à obsolescência ou controle de O.S."
    );

    renderizarImportacao();
    return;
  }

  if (mapa.unidade < 0) {
    importacao.erros.push(
      "A coluna Unidade, Filial ou Núcleo não foi encontrada."
    );
  }

  if (
    tipo === "disponibilidade" &&
    mapa.disponibilidadeA < 0 &&
    mapa.disponibilidadeB < 0
  ) {
    importacao.erros.push(
      "As colunas de Disponibilidade A/B não foram encontradas."
    );
  }

  if (
    tipo === "obsolescencia" &&
    mapa.indiceObsolescencia < 0
  ) {
    importacao.erros.push(
      "A coluna de Índice de Prevenção à Obsolescência não foi encontrada."
    );
  }

  if (
    tipo === "os" &&
    mapa.controleOs < 0
  ) {
    importacao.erros.push(
      "A coluna de Controle de O.S. não foi encontrada."
    );
  }

  if (importacao.erros.length) {
    renderizarImportacao();
    return;
  }

  importacao.rows.forEach(
    (linha, indice) => {
      if (
        !linha.some(valor =>
          texto(valor)
        )
      ) {
        return;
      }

      const unidade =
        texto(
          valorLinha(
            linha,
            mapa.unidade
          )
        );

      if (
        !unidade ||
        normalizar(unidade) ===
          "TOTAL"
      ) {
        return;
      }

      const competenciaArquivo =
        competenciaNormalizada(
          valorLinha(
            linha,
            mapa.competencia
          )
        );

      const competencia =
        competenciaArquivo ||
        importacao.competencia;

      const regiao =
        inferirRegiao(
          unidade,
          valorLinha(
            linha,
            mapa.regiao
          )
        );

      const registro = {
        competencia,
        nucleo: texto(
          valorLinha(
            linha,
            mapa.nucleo
          )
        ) || unidade,
        unidade,
        regiao,

        disponibilidadeA:
          mapa.disponibilidadeA >= 0
            ? percentualNormalizado(
                valorLinha(
                  linha,
                  mapa.disponibilidadeA
                )
              )
            : null,

        disponibilidadeB:
          mapa.disponibilidadeB >= 0
            ? percentualNormalizado(
                valorLinha(
                  linha,
                  mapa.disponibilidadeB
                )
              )
            : null,

        indiceObsolescencia:
          mapa.indiceObsolescencia >= 0
            ? percentualNormalizado(
                valorLinha(
                  linha,
                  mapa.indiceObsolescencia
                )
              )
            : null,

        controleOs:
          mapa.controleOs >= 0
            ? percentualNormalizado(
                valorLinha(
                  linha,
                  mapa.controleOs
                )
              )
            : null,

        valorEstoque:
          mapa.valorEstoque >= 0
            ? numero(
                valorLinha(
                  linha,
                  mapa.valorEstoque
                )
              )
            : null,

        observacao:
          texto(
            valorLinha(
              linha,
              mapa.observacao
            )
          ),

        tipoImportacao:
          tipo,
        arquivoOrigem:
          importacao.arquivo?.name ||
          "",
        linhaOrigem:
          indice + 2
      };

      importacao.registros.push(
        registro
      );
    }
  );

  if (!importacao.registros.length) {
    importacao.erros.push(
      "Nenhum registro válido foi encontrado."
    );
  }

  renderizarImportacao();
}

let imagensABC = [], arquivosABC = [], lendoImagensABC = false;

// Os prints são reunidos e revisados antes de gerar os indicadores oficiais.
function conferirImagensABC() {
  const anterior = $("#comprasRevisaoImagens");
  anterior?.remove();
  const dialog = document.createElement("dialog");
  dialog.id = "comprasRevisaoImagens";
  dialog.className = "compras-modal compras-revisao-imagens";
  const competencia = state.importacao.competencia;
  dialog.innerHTML = `<header class="compras-modal-header"><div><small>DISPONIBILIDADE A/B</small><h3>Conferir prints por unidade</h3></div><button type="button" data-fechar class="compras-btn compras-btn-danger">Fechar</button></header>
    <div class="compras-revisao-body"><p>A leitura separa cada célula e confere os percentuais em mais de uma passagem. Confira nomes e valores nas imagens originais; campos pendentes precisam ser revisados. Linhas de resumo dos núcleos não devem ser incluídas como casas. Repetições idênticas serão unificadas; divergências precisam ser corrigidas.</p>
    <div class="compras-prints-originais"></div>
    <div class="compras-table-wrap"><table class="compras-table"><thead><tr><th>Print / leitura</th><th>Unidade / núcleo</th><th>A %</th><th>B %</th><th>Ação</th></tr></thead><tbody></tbody></table></div>
    <p><label><input type="checkbox" data-mes> Confirmo que todos os prints pertencem à competência <strong>${escapar(competenciaBr(competencia))}</strong> e revisei as unidades e percentuais.</label></p>
    <p>Os prints compõem uma única importação ABC do mês. Ao confirmar a importação, este conjunto substituirá a disponibilidade anterior desta competência. Inclua todas as casas necessárias; os responsáveis serão apurados conforme seus vínculos cadastrados.</p>
    <p role="alert" data-erro></p><button type="button" data-aplicar class="compras-btn compras-btn-primary">Usar percentuais conferidos</button></div>`;
  const urls=[];
  arquivosABC.forEach(f=>{const u=URL.createObjectURL(f);urls.push(u);const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent=f.name;const img=document.createElement('img');img.src=u;img.alt='Print original '+f.name;details.append(summary,img);dialog.querySelector('.compras-prints-originais').append(details);});
  const tbody=dialog.querySelector('tbody');
  imagensABC.forEach(r=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${escapar(r.arquivo)}<br><small>${escapar(r.nomeLido)}</small></td><td><select aria-label="Unidade"><option value="">Selecione a unidade</option>${CASAS_ABC.map(c=>`<option value="${escapar(c.unidade)}">${escapar(c.nucleo+' · '+c.unidade)}</option>`).join('')}</select></td>${r.valores.slice(0,2).map((v,i)=>`<td><input aria-label="${['A','B','C','Total'][i]} %" type="number" min="0" max="100" step="0.01" aria-invalid="${v===null}" value="${v===null?'':v}"></td>`).join('')}<td><button type="button" class="compras-btn compras-btn-danger" data-remover>Remover linha</button></td>`;
    tr.querySelector('select').value=r.unidade;
    tr.querySelector('select').onchange=e=>{r.unidade=e.target.value;};
    tr.querySelectorAll('input').forEach((input,i)=>input.oninput=()=>{r.valores[i]=input.value.trim()===''?null:Number(input.value);input.setAttribute('aria-invalid',String(r.valores[i]===null||r.valores[i]<0||r.valores[i]>100));});
    tr.querySelector('[data-remover]').onclick=()=>{imagensABC=imagensABC.filter(item=>item!==r);tr.remove();};
    tbody.append(tr);
  });
  dialog.querySelector('[data-fechar]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{urls.forEach(URL.revokeObjectURL);dialog.remove();},{once:true});
  dialog.querySelector('[data-aplicar]').onclick=()=>{
    try{
      if(state.importacao.competencia!==competencia)throw Error('A competência mudou. Reabra a conferência.');
      if(!dialog.querySelector('[data-mes]').checked)throw Error('Confirme o mês dos prints e a conferência dos percentuais.');
      const rows=consolidarPrintsABC(imagensABC,[0,1]),imp=state.importacao;
      imp.arquivo={name:arquivosABC.map(f=>f.name).join(' + ')};
      imp.competenciaImagens=competencia;imp.workbook=null;imp.aba='Prints ABC conferidos';imp.tipo='disponibilidade';imp.formatoEspecial='disponibilidade_curvas';
      imp.headers=['Nucleo','Empresa','Disponibilidade A','Disponibilidade B','Disponibilidade C','Disponibilidade Total'];
      imp.rows=rows.map(r=>[r.nucleo,r.unidade,...r.valores.map(v=>v==null?"":v+"%")]);
      $('#comprasImportTipo').value='disponibilidade';
      $('#comprasImportAba').innerHTML='<option>Prints ABC conferidos</option>';
      processarImportacao();
      imp.registros.forEach((r,i)=>{r.arquivosOrigem=[...new Set(rows[i].fontes)];r.arquivoOrigem=r.arquivosOrigem.join(' + ');r.conferenciaImagem=true;});
      imp.avisos.push('Prints conferidos pelo usuário. Apenas as casas listadas serão avaliadas; resumos não são duplicados. Confirme que o conjunto do mês está completo.');
      renderizarImportacao();dialog.close();
    }catch(e){dialog.querySelector('[data-erro]').textContent=e.message;}
  };
  document.body.append(dialog);dialog.showModal();
}

async function selecionarArquivosCompras(files) {
  if(lendoImagensABC||state.importacao.lendoPlanilhas||state.importacao.processando)return;
  files=Array.from(files);
  const imagens=files.filter(f=>/^image\//.test(f.type));
  if(!imagens.length){imagensABC=[];arquivosABC=[];return selecionarPlanilhasOsCompras(files);}
  if(state.importacao.planilhasOs?.length)throw Error('Descarte o conjunto de O.S. antes de importar prints de outro indicador.');
  if(imagens.length!==files.length)throw Error('Selecione apenas prints para compor o ABC. Importe planilhas separadamente.');
  if(arquivosABC.length+files.length>8)throw Error('O conjunto aceita até 8 prints. Use Limpar para começar outro conjunto.');
  lendoImagensABC=true;
  const input=$('#comprasImportArquivo'),status=$('#comprasLeituraStatus');input.disabled=true;
  $('#btnConfirmarImportacaoCompras').disabled=true;
  try{
    const lidos=await lerPrintsABC(files,m=>status.textContent=m);
    imagensABC.push(...lidos);arquivosABC.push(...files);
    // Uma seleção adicional invalida a prévia anterior até a nova conferência.
    state.importacao.registros=[];
    renderizarImportacao();conferirImagensABC();
    const pendencias=imagensABC.reduce((n,r)=>n+r.valores.slice(0,2).filter(v=>v===null).length+(!r.unidade?1:0),0);
    status.textContent=arquivosABC.length+' print(s) · '+imagensABC.length+' linhas lidas · '+(pendencias?pendencias+' campo(s) para conferir.':'Todos os campos reconhecidos.')+' Você pode adicionar outros prints antes de confirmar.';
  }finally{lendoImagensABC=false;input.disabled=false;input.value='';renderizarImportacao();}
}

async function selecionarPlanilhasOsCompras(files){
 if(!files.length)return;
 if(!window.XLSX)throw Error('A biblioteca XLSX não foi carregada.');
 if(files.length>8)throw Error('Selecione até 8 planilhas de O.S. por conjunto.');
 const imp=state.importacao;imp.lendoPlanilhas=true;renderizarImportacao();
 try{
  const novas=[];
  for(const arquivo of files){
   if(!/\.(xlsx|xls|csv)$/i.test(arquivo.name))throw Error('Use planilhas XLSX, XLS ou CSV.');
   const wb=XLSX.read(await arquivo.arrayBuffer(),{type:'array',cellDates:true});
   let planilha;
   for(const aba of wb.SheetNames){const matriz=XLSX.utils.sheet_to_json(wb.Sheets[aba],{header:1,defval:'',raw:true});if(detectarFormatoEspecial(matriz)==='os_detalhadas'){planilha={nome:arquivo.name,aba,matriz,arquivo};break;}}
   if(!planilha){if(files.length===1&&!imp.planilhasOs?.length){imp.planilhasOs=[];return await lerArquivoImportacao(arquivo);}throw Error(arquivo.name+': não é uma planilha detalhada de O.S. Selecione somente os relatórios de Fiat e Diesel.');}
   novas.push(planilha);
  }
  const mapa=new Map((imp.planilhasOs||[]).map(p=>[p.nome,p]));for(const p of novas)mapa.set(p.nome,p);
  const conjunto=[...mapa.values()];if(conjunto.length>8)throw Error('O conjunto aceita até 8 planilhas. Descarte a seleção para começar outro conjunto.');
  montarLoteOs(conjunto); // valida todo o conjunto antes de trocar a prévia
  imp.planilhasOs=conjunto;imp.arquivo={name:conjunto.map(p=>p.nome).join(' + ')};imp.workbook=null;
  imp.aba=conjunto.map(p=>p.aba).join(' + ');imp.formatoEspecial='os_detalhadas';imp.tipo='os';
  $('#comprasImportTipo').value='os';$('#comprasImportAba').innerHTML='<option>Conjunto de '+conjunto.length+' planilha(s) de O.S.</option>';
  processarImportacao();$('#comprasLeituraStatus').textContent=conjunto.length+' planilha(s) lida(s): '+conjunto.map(p=>p.nome).join(' + ')+'. Confira as casas antes de salvar. Você pode adicionar a planilha da outra rede.';
 }finally{imp.lendoPlanilhas=false;$('#comprasImportArquivo').value='';renderizarImportacao();}
}

async function lerArquivoImportacao(
  arquivo
) {
  if (!window.XLSX) {
    throw new Error(
      "A biblioteca XLSX não foi carregada."
    );
  }

  if (!arquivo) return;

  const extensao =
    arquivo.name
      .split(".")
      .pop()
      .toLowerCase();

  if (
    !["xlsx", "xls", "csv"]
      .includes(extensao)
  ) {
    throw new Error(
      "Utilize XLSX, XLS ou CSV."
    );
  }

  const importacao =
    state.importacao;

  delete importacao.competenciaImagens;
  importacao.arquivo =
    arquivo;

  const buffer =
    await arquivo.arrayBuffer();

  importacao.workbook =
    XLSX.read(
      buffer,
      {
        type: "array",
        cellDates: true
      }
    );

  importacao.aba =
    importacao.workbook
      .SheetNames[0];

  const select =
    $("#comprasImportAba");

  select.innerHTML =
    importacao.workbook
      .SheetNames
      .map(nome => `
        <option value="${escapar(nome)}">
          ${escapar(nome)}
        </option>
      `)
      .join("");

  carregarAbaImportacao(
    importacao.aba
  );
}

function carregarAbaImportacao(
  nome
) {
  const importacao =
    state.importacao;

  const planilha =
    importacao.workbook
      ?.Sheets[nome];

  if (!planilha) return;

  importacao.aba =
    nome;

  const matriz =
    XLSX.utils.sheet_to_json(
      planilha,
      {
        header: 1,
        defval: "",
        raw: true
      }
    );

  if(ehHistoricoPrevencao(matriz)){importacao.formatoEspecial='prevencao_historico';importacao.matrizPrevencao=matriz;importacao.headers=matriz[0];importacao.rows=matriz.slice(1);importacao.tipo='obsolescencia';$('#comprasImportTipo').value='obsolescencia';processarImportacao();return;}
  importacao.matrizPrevencao=null;
  if(ehPlanilhaCobertura(matriz)){importacao.formatoEspecial="cobertura_estoque";importacao.matrizCobertura=matriz;importacao.headers=matriz[1]||[];importacao.rows=matriz;importacao.tipo="cobertura";$("#comprasImportTipo").value="cobertura";processarImportacao();return;}
  importacao.matrizCobertura=null;
  importacao.formatoEspecial =
    detectarFormatoEspecial(
      matriz
    );

  const especial =
    prepararMatrizEspecial(
      matriz,
      importacao.formatoEspecial
    );

  if (especial) {
    importacao.headers =
      especial.headers;

    importacao.rows =
      especial.rows;

    if (
      importacao.formatoEspecial ===
      "disponibilidade_curvas"
    ) {
      importacao.tipo =
        "disponibilidade";

      const selectTipo =
        $("#comprasImportTipo");

      if (selectTipo) {
        selectTipo.value =
          "disponibilidade";
      }
    }

    if (
      importacao.formatoEspecial ===
      "os_justificativas" || importacao.formatoEspecial === "os_detalhadas"
    ) {
      importacao.tipo =
        "os";

      const selectTipo =
        $("#comprasImportTipo");

      if (selectTipo) {
        selectTipo.value =
          "os";
      }
    }

    if (
      importacao.formatoEspecial ===
      "obsolescencia_365"
    ) {
      importacao.tipo =
        "obsolescencia";

      const selectTipo =
        $("#comprasImportTipo");

      if (selectTipo) {
        selectTipo.value =
          "obsolescencia";
      }
    }

    processarImportacao();
    return;
  }

  let indiceCabecalho =
    matriz.findIndex(linha =>
      linha.some(celula => {
        const valor =
          normalizar(celula);

        return [
          "NUCLEO",
          "UNIDADE",
          "FILIAL",
          "REGIAO",
          "DISPONIBILIDADE A",
          "INDICE OBSOLESCENCIA",
          "CONTROLE OS"
        ].includes(valor);
      })
    );

  if (indiceCabecalho < 0) {
    indiceCabecalho = 0;
  }

  importacao.headers =
    (matriz[indiceCabecalho] || [])
      .map(texto);

  importacao.rows =
    matriz.slice(
      indiceCabecalho + 1
    );

  processarImportacao();
}

async function confirmarImportacao() {
  const importacao =
    state.importacao;

  if (
    importacao.processando || importacao.lendoPlanilhas || state.carroParadoSalvando ||
    importacao.erros.length ||
    !importacao.registros.length
  ) {
    return;
  }

  importacao.processando = true;
  renderizarImportacao();

  try {
    /*
    Uma nova importação no mesmo mês passa a ser a fonte oficial.
    Por isso, correções/exclusões manuais daquele mês são removidas.
    */
    await salvarIndicadoresEmLote(
      importacao.registros,
      {
        competencia:
          importacao.competencia,
        arquivo:
          importacao.arquivo?.name ||
          "",
        aba:
          importacao.aba,
        tipo:
          importacao.tipo,
        quantidade:
          importacao.registros.length
      }
    );

    const leituraConfirmada=await carregarDados();
    if(!leituraConfirmada){
      await alerta('A gravação do arquivo foi confirmada, mas o banco não permitiu reler a base. A prévia foi mantida. Use Tentar carregar novamente antes de realizar outra importação.');
      return;
    }

    limparImportacao();

    await alerta(
      "Importação concluída com sucesso."
    );

    abrirView(
      "apuracao"
    );
  } catch (erro) {
    console.error(
      "[CAMPANHA COMPRAS]",
      erro
    );

    state.erroNuvem=mensagemErroCompras(erro);
    renderizarStatusNuvemCompras();
    await alerta(state.erroNuvem);
  } finally {
    importacao.processando = false;
    renderizarImportacao();
  }
}

function limparImportacao() {
  const importacao =
    state.importacao;

  delete importacao.competenciaImagens;
  imagensABC=[];arquivosABC=[];
  importacao.planilhasOs=[];
  $("#comprasLeituraStatus").textContent="";
  importacao.arquivo = null;
  importacao.workbook = null;
  importacao.aba = "";
  importacao.headers = [];
  importacao.rows = [];
  importacao.registros = [];
  importacao.erros = [];
  importacao.avisos = [];
  importacao.formatoEspecial = "";
  importacao.matrizPrevencao=null;
  importacao.processando = false;

  const input =
    $("#comprasImportArquivo");

  if (input) {
    input.value = "";
  }

  const aba =
    $("#comprasImportAba");

  if (aba) {
    aba.innerHTML =
      "<option>Aguardando arquivo</option>";
  }

  renderizarImportacao();
}

/* ==========================================================================
   DOWNLOAD DO MODELO
========================================================================== */

function baixarModelo() {
  if (!window.XLSX) {
    alerta(
      "A biblioteca XLSX não foi carregada."
    );

    return;
  }

  const cabecalhos = [
    "Competencia",
    "Nucleo",
    "Unidade",
    "Regiao",
    "Disponibilidade A",
    "Disponibilidade B",
    "Disponibilidade C",
    "Disponibilidade Total",
    "Indice Obsolescencia",
    "Controle OS",
    "Valor Estoque",
    "Observacao"
  ];

  const linhas = [
    [
      state.competencia,
      "M. Mato Grosso",
      "CUIABÁ",
      "MT",
      90.74,
      73.29,
      43.08,
      71.95,
      34.05,
      12.93,
      1022236,
      ""
    ],
    [
      state.competencia,
      "D. Rondônia",
      "PORTO VELHO",
      "RO",
      95,
      90,
      64.29,
      77.48,
      30,
      9.5,
      4012652,
      ""
    ]
  ];

  const planilha =
    XLSX.utils.aoa_to_sheet([
      cabecalhos,
      ...linhas
    ]);

  const livro =
    XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    livro,
    planilha,
    "IMPORTACAO_COMPRAS"
  );

  XLSX.writeFile(
    livro,
    "modelo-importacao-campanha-compras.xlsx"
  );
}

/* ==========================================================================
   UI — ESTRUTURA
========================================================================== */

function estilos() {
  if ($("#comprasModuleCss")) {
    return;
  }

  document.head.insertAdjacentHTML(
    "beforeend",
    `
    <style id="comprasModuleCss">
      /* O menu reutiliza a estrutura e os estados visuais das outras campanhas. */
      #comprasModuleWrapper .module-icon-compras{
        background:linear-gradient(135deg,#ffd666,#efad16);
        color:#593900;
      }
      #comprasModuleWrapper .compras-menu-btn{
        display:flex;
        align-items:center;
        gap:10px;
        font-family:inherit;
        text-align:left;
      }
      #comprasModuleWrapper .compras-menu-btn svg{
        width:18px;height:18px;flex:0 0 18px;
        stroke:currentColor;fill:none;stroke-width:1.7;
        stroke-linecap:round;stroke-linejoin:round;
      }
      #comprasModuleWrapper .compras-menu-btn.active{
        position:relative;
      }
      #comprasModuleWrapper .compras-menu-btn.active::before{
        content:"";position:absolute;left:0;top:8px;bottom:8px;
        width:3px;border-radius:3px;background:#13b8a6;
      }
      #comprasModuleWrapper .module-toggle:focus-visible,
      #comprasModuleWrapper .compras-menu-btn:focus-visible{
        outline:2px solid #ffd666;outline-offset:2px;
      }

      .compras-revisao-imagens{width:min(1150px,calc(100vw - 24px));max-width:1150px;max-height:90vh;overflow:auto;}
      .compras-revisao-body{padding:20px;line-height:1.5;}
      .compras-revisao-body input[type=number]{width:90px;min-height:36px;}
      .compras-revisao-body input[aria-invalid="true"]{border:2px solid #b42318;background:#fff3f2;color:#8b1b13;}
      .compras-revisao-body select{min-width:230px;max-width:340px;}
      .compras-prints-originais{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0;}
      .compras-prints-originais details{max-width:100%;}
      .compras-prints-originais img{display:block;max-width:100%;max-height:600px;object-fit:contain;}
      .compras-revisao-body [data-erro]{color:#b42318;font-weight:700;}
      .compras-casas-picker{border:1px solid #d3e0e7;border-radius:12px;background:#fff;color:#173a50;overflow:hidden;}
      .compras-casas-picker>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;cursor:pointer;font-family:inherit;font-size:13px;font-weight:600;}
      .compras-casas-picker>summary::-webkit-details-marker{display:none;}
      .compras-casas-picker>summary svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;transition:transform .18s;}
      .compras-casas-picker[open]>summary svg{transform:rotate(180deg);}
      .compras-casas-picker[open]>summary{border-bottom:1px solid #e5edf2;}
      .compras-casas-dropdown{padding:12px;animation:comprasCasasEntrada .16s ease;}
      #comprasResponsavelModal .compras-casas-busca{width:100%;min-width:0;border:1px solid #d6e2e9;border-radius:8px;padding:9px 11px;font:inherit;font-size:13px;}
      .compras-casas-acoes{display:flex;justify-content:space-between;gap:12px;padding:9px 2px;}
      .compras-casas-acoes button{border:0;background:none;color:#08765a;cursor:pointer;font-family:inherit;font-size:11px;font-weight:600;padding:4px;}
      .compras-casas-lista{max-height:230px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;}
      .compras-casas-lista fieldset{border:0;padding:0;margin:8px 0;min-width:0;}
      .compras-casas-lista legend{padding:4px 6px;font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#748591;}
      #comprasResponsavelModal .compras-casa-opcao{display:flex;align-items:center;gap:9px;padding:8px;border-radius:7px;cursor:pointer;margin:0;font-size:12px;}
      #comprasResponsavelModal .compras-casa-opcao:hover{background:#f1f7f6;}
      #comprasResponsavelModal .compras-casa-opcao:has(input:checked){background:#edf8f3;}
      #comprasResponsavelModal .compras-casa-opcao input{width:15px;height:15px;min-height:0;margin:0;flex:0 0 15px;accent-color:#09855f;}
      #comprasResponsavelModal .compras-casa-opcao span{font:inherit;color:inherit;text-transform:none;letter-spacing:0;}
      .compras-casas-ajuda,.compras-casas-vazio{font-size:11px;color:#72838d;margin:9px 2px 0;}
      .compras-casas-picker :focus-visible{outline:2px solid #0b9672;outline-offset:2px;}
      #comprasResponsavelModal .compras-casa-opcao[hidden],.compras-casas-lista fieldset[hidden],.compras-casas-vazio[hidden]{display:none;}
      @keyframes comprasCasasEntrada{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:translateY(0)}}
      .compras-casa-resultado{margin:6px 0;padding:10px 12px;border:1px solid #d8e5eb;border-radius:9px;background:#f7fafb;color:#18334b;font-size:13px;line-height:1.55;}
      .compras-casas-total{padding:9px 12px;border-radius:8px;background:#eef6f2;color:#173f34;font-size:13px;line-height:1.5;}
      @media(prefers-reduced-motion:reduce){.compras-casas-dropdown{animation:none}.compras-casas-picker>summary svg{transition:none}}
      @media(max-width:600px){.compras-casas-lista{max-height:210px}.compras-casas-picker>summary{padding:11px 12px}}
      /* A largura mínima global das tabelas não deve expandir os cartões de Compras. */
      .compras-page,.compras-grid,.compras-grid>.compras-panel,.compras-panel{
        min-width:0;max-width:100%;box-sizing:border-box;
      }
      .compras-page .compras-table-wrap,.compras-modal .compras-table-wrap{
        display:block;width:100%;max-width:100%;min-width:0;
        overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;
      }
      .compras-page .compras-table,.compras-modal .compras-table{
        min-width:0;width:100%;max-width:none;
      }
      .compras-page .compras-table-resumo .compras-table{min-width:400px;}
      .compras-page .compras-table-resumo th{white-space:normal;}
      .compras-page .compras-table-resumo:focus-visible{outline:2px solid #17a589;outline-offset:3px;border-radius:6px;}
      .compras-panel-header>div{min-width:0;}
      .compras-sync-status{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin:12px 0;line-height:1.5;}
      .compras-sync-status span{flex:1 1 300px;}
      .compras-sync-status details{flex-basis:100%;text-align:left;font-size:12px;}
      .compras-sync-status summary{cursor:pointer;}
      .compras-sync-status.compras-ok{padding:10px 14px;font-size:12px;}
      #comprasImportPorResponsavel{margin:18px 0;padding:16px;border:1px solid #90b9aa;border-radius:12px;}
      #comprasImportPorResponsavel p{font-size:12px;line-height:1.5;}
      .compras-page{
        display:none;
        color:#12283a
      }

      .compras-page.active{
        display:block
      }

      .compras-page *{
        box-sizing:border-box
      }

      .compras-topbar{
        display:flex;
        justify-content:space-between;
        gap:15px;
        align-items:flex-end;
        margin-bottom:17px
      }

      .compras-topbar small{
        color:#087354;
        font-weight:900;
        letter-spacing:.08em
      }

      .compras-topbar h1{
        margin:5px 0 0;
        font-size:1.75rem
      }

      .compras-history{
        display:flex;
        align-items:center;
        gap:8px
      }

      .compras-history button,
      .compras-history input{
        min-height:42px;
        border:1px solid #d3e0e7;
        border-radius:11px;
        background:#fff
      }

      .compras-history button{
        width:44px;
        color:#0b3154;
        font-size:1.2rem;
        font-weight:900;
        cursor:pointer
      }

      .compras-history input{
        padding:8px 12px;
        font-weight:800;
        text-align:center
      }

      .compras-hero{
        position:relative;
        overflow:hidden;
        padding:24px;
        border-radius:20px;
        color:#fff;
        background:
          linear-gradient(
            135deg,
            #0b3154,
            #5d4b12
          )
      }

      .compras-hero::after{
        content:"COMPRAS";
        position:absolute;
        right:18px;
        bottom:-17px;
        font-size:5rem;
        font-weight:900;
        color:rgba(255,255,255,.05)
      }

      .compras-hero small{
        color:#f1d565;
        font-weight:900;
        letter-spacing:.08em
      }

      .compras-hero h2{
        margin:7px 0;
        font-size:1.6rem
      }

      .compras-hero p{
        max-width:720px;
        margin:0;
        color:#dceaf2
      }

      .compras-kpis{
        display:grid;
        grid-template-columns:
          repeat(4,minmax(0,1fr));
        gap:13px;
        margin-top:16px
      }

      .compras-kpi{
        padding:18px;
        border:1px solid #dce6ec;
        border-radius:15px;
        background:#fff;
        box-shadow:0 7px 22px rgba(25,54,72,.05)
      }

      .compras-kpi span{
        display:block;
        color:#687c8b;
        font-size:.72rem;
        font-weight:800;
        text-transform:uppercase
      }

      .compras-kpi strong{
        display:block;
        margin-top:7px;
        color:#0b3154;
        font-size:1.45rem
      }

      .compras-grid{
        display:grid;
        grid-template-columns:
          repeat(2,minmax(0,1fr));
        gap:14px;
        margin-top:15px
      }

      .compras-panel{
        margin-top:15px;
        padding:18px;
        border:1px solid #dce6ec;
        border-radius:16px;
        background:#fff;
        box-shadow:0 7px 22px rgba(25,54,72,.04)
      }

      .compras-grid .compras-panel{
        margin-top:0
      }

      .compras-panel-header{
        display:flex;
        justify-content:space-between;
        align-items:center;
        gap:12px;
        margin-bottom:14px
      }

      .compras-panel-header small{
        color:#087354;
        font-weight:900;
        letter-spacing:.08em
      }

      .compras-panel-header h3{
        margin:4px 0 0
      }

      .compras-actions{
        display:flex;
        gap:8px;
        flex-wrap:wrap
      }

      .compras-btn{
        min-height:40px;
        padding:9px 13px;
        border-radius:10px;
        font-weight:800;
        cursor:pointer
      }

      .compras-btn-primary{
        border:0;
        background:#087354;
        color:#fff
      }

      .compras-btn-dark{
        border:0;
        background:#0b3154;
        color:#fff
      }

      .compras-btn-light{
        border:1px solid #d4e1e7;
        background:#fff;
        color:#0b3154
      }

      .compras-btn-danger{
        border:1px solid #efc7c7;
        background:#fff;
        color:#b42323
      }

      .compras-table-wrap{
        overflow:auto
      }

      .compras-table{
        width:100%;
        border-collapse:collapse
      }

      .compras-table th,
      .compras-table td{
        padding:10px;
        border-bottom:1px solid #e1e9ed;
        text-align:left;
        vertical-align:middle
      }

      .compras-table th{
        color:#587083;
        font-size:.68rem;
        text-transform:uppercase;
        white-space:nowrap
      }

      .compras-table td{
        font-size:.78rem
      }

      .compras-table td strong{
        color:#0b3154
      }

      .compras-badge{
        display:inline-flex;
        align-items:center;
        justify-content:center;
        min-height:27px;
        padding:5px 9px;
        border-radius:999px;
        font-size:.65rem;
        font-weight:900
      }

      .compras-success{
        background:#dff5e9;
        color:#087344
      }

      .compras-danger{
        background:#fde1e1;
        color:#b42323
      }

      .compras-warning{
        background:#fff0c7;
        color:#865d00
      }

      .compras-neutral{
        background:#edf3f6;
        color:#486274
      }

      .compras-metric{
        display:grid;
        gap:3px;
        min-width:115px
      }

      .compras-metric strong{
        font-size:.8rem
      }

      .compras-metric small{
        color:#6b7d8a
      }

      .compras-delta-positive{
        color:#087344!important
      }

      .compras-delta-negative{
        color:#b42323!important
      }

      .compras-empty{
        padding:28px;
        border:1px dashed #cddde5;
        border-radius:12px;
        color:#6b7d8a;
        text-align:center
      }

      .compras-form-grid{
        display:grid;
        grid-template-columns:
          repeat(2,minmax(180px,1fr));
        gap:11px
      }

      .compras-field{
        display:grid;
        gap:6px
      }

      .compras-field span{
        color:#657b89;
        font-size:.7rem;
        font-weight:900;
        text-transform:uppercase
      }

      .compras-field input,
      .compras-field select,
      .compras-field textarea{
        width:100%;
        min-height:41px;
        padding:9px 10px;
        border:1px solid #d5e1e7;
        border-radius:9px;
        background:#fff
      }

      .compras-field textarea{
        min-height:82px;
        resize:vertical
      }

      .compras-import-drop{
        display:block;
        margin-top:12px;
        padding:26px;
        border:2px dashed #9eb3c0;
        border-radius:14px;
        text-align:center;
        cursor:pointer
      }

      .compras-import-drop strong{
        display:block
      }

      .compras-import-drop small{
        display:block;
        margin-top:5px;
        color:#687c8b
      }

      .compras-import-summary{
        display:grid;
        grid-template-columns:
          repeat(4,minmax(0,1fr));
        gap:9px;
        margin-top:12px
      }

      .compras-import-summary article{
        padding:12px;
        border:1px solid #dce6ec;
        border-radius:11px
      }

      .compras-import-summary span{
        display:block;
        color:#687c8b;
        font-size:.68rem;
        font-weight:900;
        text-transform:uppercase
      }

      .compras-import-summary strong{
        display:block;
        margin-top:6px;
        color:#0b3154
      }

      .compras-validation{
        display:grid;
        gap:7px;
        margin-top:12px;
        max-height:230px;
        overflow:auto
      }

      .compras-error,
      .compras-alert,
      .compras-ok{
        padding:10px;
        border-radius:9px
      }

      .compras-error{
        background:#fdeaea;
        color:#9a2828
      }

      .compras-alert{
        background:#fff3d4;
        color:#805b00
      }

      .compras-ok{
        border:1px dashed #d2e0e7;
        color:#687c8b;
        text-align:center
      }

      .compras-policy-grid{
        display:grid;
        grid-template-columns:
          repeat(4,minmax(0,1fr));
        gap:12px
      }

      .compras-policy-card{
        padding:17px;
        border:1px solid #dce6ec;
        border-radius:14px;
        background:#fff
      }

      .compras-policy-card span{
        display:block;
        color:#687c8b;
        font-size:.7rem;
        font-weight:900;
        text-transform:uppercase
      }

      .compras-policy-card strong{
        display:block;
        margin-top:8px;
        color:#0b3154;
        font-size:1.05rem
      }

      .compras-policy-card b{
        display:block;
        margin-top:7px;
        color:#087344
      }

      .compras-modal{
        width:min(760px,calc(100vw - 30px));
        padding:0;
        border:0;
        border-radius:18px;
        overflow:hidden
      }

      .compras-modal::backdrop{
        background:rgba(8,25,38,.68);
        backdrop-filter:blur(3px)
      }

      .compras-modal-header{
        display:flex;
        justify-content:space-between;
        padding:18px 20px;
        color:#fff;
        background:linear-gradient(135deg,#0b3154,#087354)
      }

      .compras-modal-header h3{
        margin:4px 0 0
      }

      .compras-modal-close{
        width:38px;
        height:38px;
        border:1px solid #ffffff55;
        border-radius:10px;
        background:#ffffff18;
        color:#fff;
        font-size:1.2rem;
        cursor:pointer
      }

      .compras-modal-body{
        padding:20px
      }

      .compras-modal-footer{
        display:flex;
        justify-content:flex-end;
        gap:9px;
        padding:14px 20px;
        border-top:1px solid #dce6ec;
        background:#f7f9fa
      }

      @media(max-width:1000px){
        .compras-kpis,
        .compras-policy-grid{
          grid-template-columns:
            repeat(2,1fr)
        }

        .compras-grid{
          grid-template-columns:1fr
        }
      }

      @media(max-width:650px){
        .compras-topbar{
          align-items:stretch;
          flex-direction:column
        }

        .compras-history{
          width:100%
        }

        .compras-history input{
          flex:1
        }

        .compras-kpis,
        .compras-policy-grid,
        .compras-form-grid,
        .compras-import-summary{
          grid-template-columns:1fr
        }
      }
    </style>
    `
  );
}

function htmlPaginas() {
  return `
    <section
      id="compras-visao-geral"
      class="compras-page"
      data-compras-view="visao-geral"
    >
      ${htmlTopbar("Visão geral de Compras", true)}
      <p class="cmp-overview-intro">Acompanhe os ganhos do mês e o desempenho da equipe em cada indicador.</p>
      <div id="comprasBiDashboard"></div>
      <div class="cmp-overview-analysis"><h2>Análises complementares</h2><p>Abra somente a informação que deseja conferir.</p>
      <details class="cmp-analysis"><summary>Evolução da prevenção à obsolescência por casa</summary>${htmlAcompanhamentoObsolescencia()}</details>
      <details class="cmp-analysis"><summary>O.S. em aberto e ranking de justificativas</summary>${htmlRankingOsCompras()}</details></div>
    </section>

    <section
      id="compras-responsaveis"
      class="compras-page"
      data-compras-view="responsaveis"
    >
      ${htmlTopbar("Base de responsáveis")}

      <section class="compras-panel">
        <header class="compras-panel-header">
          <div>
            <small>COLABORADORES</small>
            <h3>Responsáveis por região e unidade</h3>
          </div>

          <button
            type="button"
            id="btnNovoResponsavelCompras"
            class="compras-btn compras-btn-primary"
          >
            + Novo responsável
          </button>
        </header>

        <div
          id="comprasResponsaveisTabela"
        ></div>
      </section>
    </section>

    <section id="compras-importacao" class="compras-page" data-compras-view="importacao">
      ${htmlTopbar("Importar indicadores")}
      <p class="cmp-import-intro">Envie os arquivos da campanha e confira a leitura antes de salvar. As informações são organizadas por casa e colaborador.</p>
      <section class="compras-panel cmp-import-setup">
        <header class="cmp-import-section-head"><div><span class="cmp-import-step">01</span><h2>Qual indicador você vai atualizar?</h2></div><label class="compras-field"><span>Mês dos dados</span><input type="month" id="comprasImportCompetencia" aria-describedby="cmpImportMesAjuda"></label></header>
        <p id="cmpImportMesAjuda" class="cmp-import-help">Confira a competência: o arquivo será aplicado somente ao mês selecionado.</p>
        <div class="cmp-import-indicators" role="group" aria-label="Indicador para importar">
          <button type="button" class="cmp-import-indicator" data-cmp-import-tipo="disponibilidade" aria-pressed="false"><span class="cmp-import-icon" aria-hidden="true">A/B</span><span><strong>Disponibilidade A/B</strong><small>Planilha ou prints das casas</small><span class="cmp-import-state" data-cmp-import-estado>Pendente</span></span></button>
          <button type="button" class="cmp-import-indicator" data-cmp-import-tipo="obsolescencia" aria-pressed="false"><span class="cmp-import-icon" aria-hidden="true">H/N</span><span><strong>Prevenção à Obsolescência</strong><small>Última compra H · Valor Estoque N · Empresa X</small><span class="cmp-import-state" data-cmp-import-estado>Pendente</span></span></button>
          <button type="button" class="cmp-import-indicator" data-cmp-import-tipo="os" aria-pressed="false"><span class="cmp-import-icon" aria-hidden="true">O.S.</span><span><strong>O.S. aguardando Compras</strong><small>Filial na coluna A · motivo na J</small><span class="cmp-import-state" data-cmp-import-estado>Pendente</span></span></button>
        <button type="button" class="cmp-import-indicator" data-cmp-import-tipo="cobertura" aria-pressed="false"><span class="cmp-import-icon" aria-hidden="true">≤5/4</span><span><strong>Cobertura de estoque</strong><small>Fiat ≤ 5 · Diesel ≤ 4</small><span class="cmp-import-state" data-cmp-import-estado>Pendente</span></span></button></div>
        <p class="cmp-import-detection" data-cmp-import-deteccao role="status">Identificação automática ativada.</p>
      </section>
      <section class="compras-panel cmp-import-upload">
        <header class="cmp-import-section-head"><div><span class="cmp-import-step">02</span><h2>Envie o arquivo</h2></div><button type="button" id="btnVerApuracaoCompras" class="compras-btn compras-btn-light">Ver apuração</button></header>
        <label class="compras-import-drop cmp-import-drop" role="button" tabindex="0" aria-label="Selecionar arquivo dos indicadores" aria-describedby="cmpImportFormatos">
          <svg class="cmp-upload-icon" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 16V3m-4 4 4-4 4 4M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/></svg>
          <strong data-cmp-import-chamada>Arraste suas planilhas ou clique para selecionar</strong>
          <small id="cmpImportFormatos">XLSX, XLS ou CSV. O.S.: selecione Fiat e Diesel juntas ou adicione uma após a outra. Para disponibilidade A/B, selecione até 8 prints PNG, JPG ou WebP por conjunto.</small>
          <span class="cmp-import-file-action">Selecionar arquivo</span>
          <input type="file" id="comprasImportArquivo" accept=".xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp" multiple hidden>
        </label>
        <p id="comprasLeituraStatus" role="status" aria-live="polite"></p>
        <button type="button" id="comprasReverPrints" class="compras-btn compras-btn-light" hidden>Conferir prints do conjunto</button>
        <details class="cmp-import-options"><summary>Configurações do arquivo e modelo</summary><div class="cmp-import-options-grid"><label class="compras-field"><span>Identificação do indicador</span><select id="comprasImportTipo"><option value="auto">Identificar automaticamente</option><option value="consolidado">Arquivo consolidado</option><option value="disponibilidade">Disponibilidade A/B</option><option value="obsolescencia">Prevenção à Obsolescência</option><option value="os">Controle de O.S.</option><option value="cobertura">Cobertura de estoque</option></select></label><label class="compras-field"><span>Aba da planilha</span><select id="comprasImportAba"><option>Aguardando arquivo</option></select></label><button type="button" id="btnModeloCompras" class="compras-btn compras-btn-light">Baixar modelo</button></div></details>
      </section>
      <section class="compras-panel cmp-import-review" data-cmp-import-review hidden>
        <header class="cmp-import-section-head"><div><span class="cmp-import-step">03</span><h2>Confira antes de salvar</h2></div><span class="cmp-import-unsaved" data-cmp-import-status>Nada foi salvo ainda</span></header>
        <div class="cmp-import-file-summary"><div><span>Arquivo selecionado</span><strong id="comprasImportNome">Nenhum</strong><small data-cmp-import-contexto></small></div><div><strong id="comprasImportValidos">0</strong><span>registros válidos</span></div><div><strong id="comprasImportErros">0</strong><span>erros</span></div><div><strong id="comprasImportAvisos">0</strong><span>avisos</span></div></div>
        <div id="comprasImportValidacao" class="compras-validation" aria-live="polite"></div>
        <section id="comprasImportPorResponsavel" hidden></section>
        <details class="cmp-import-os-panel" data-cmp-import-os hidden><summary>Conferir ranking dos motivos das O.S.</summary>${htmlRankingOsCompras(true)}</details>
        <details class="cmp-import-preview"><summary>Conferir todos os registros por casa</summary><div id="comprasImportPreview" class="compras-table-wrap"></div></details>
        <footer class="cmp-import-actions"><p data-cmp-import-confirmacao>Confira os dados. A confirmação salva no banco e atualiza a apuração.</p><button type="button" id="btnLimparImportacaoCompras" class="compras-btn compras-btn-light">Descartar seleção</button><button type="button" id="btnConfirmarImportacaoCompras" class="compras-btn compras-btn-primary" disabled>Salvar e atualizar apuração</button></footer>
      </section>
      <section class="compras-panel"><h2>Histórico de importações</h2><p>Consulte os arquivos de qualquer competência. Excluir remove as medições do arquivo e recalcula os resultados.</p><div id="comprasHistoricoImportacoes"></div></section>
    </section>

    <section id="compras-apuracao" class="compras-page" data-compras-view="apuracao">
      ${htmlTopbar("Apuração de Compras",true)}
      <p class="cmp-apuracao-intro">Confira o valor de cada colaborador. Abra a conferência para entender o cálculo de cada indicador, casa por casa.</p>
      <div id="comprasApuracaoTabela"></div>
      <details class="cmp-analysis"><summary>Ranking dos motivos das O.S. em aberto</summary>${htmlRankingOsCompras()}</details>
      <details class="cmp-analysis"><summary>Acompanhar evolução da prevenção à obsolescência</summary>${htmlAcompanhamentoObsolescencia()}</details>
      <details class="cmp-analysis"><summary>Histórico de importações · todas as datas</summary><section class="compras-panel"><div id="comprasEvidenciasTabela"></div></section></details>
    </section>

    <section
      id="compras-politicas"
      class="compras-page"
      data-compras-view="politicas"
    >
      ${htmlTopbar("Políticas de Compras")}
      <div class="cmp-policy-export-actions" role="group" aria-label="Exportar políticas de Compras"><button type="button" data-cmp-export-policy="excel" class="cmp-policy-export cmp-policy-export-excel">↓ Exportar Excel</button><button type="button" data-cmp-export-policy="pdf" class="cmp-policy-export cmp-policy-export-pdf">↓ Exportar PDF</button></div>
      <div id="comprasPoliticasConteudo">${htmlConteudoPoliticas()}</div>
    </section>
  `;
}

function htmlTopbar(
  titulo,
  mostrarExportacao = false
) {
  return `
    <header class="compras-topbar">
      <div>
        <small>CENTRAL DE COMPRAS</small>
        <h1>${escapar(titulo)}</h1>
      </div>

      <div
        style="
          display:flex;
          align-items:flex-end;
          gap:12px;
          flex-wrap:wrap;
          justify-content:flex-end;
        "
      >
        <div class="compras-history">
          <button
            type="button"
            data-compras-mes="-1"
            title="Mês anterior"
          >
            ‹
          </button>

          <input
            type="month"
            class="compras-competencia-input"
            value="${escapar(state.competencia)}"
          >

          <button
            type="button"
            data-compras-mes="1"
            title="Próximo mês"
          >
            ›
          </button>
        </div>

        ${
          mostrarExportacao
            ? `
              <div
                class="compras-export-box"
                style="
                  display:flex;
                  align-items:flex-end;
                  gap:8px;
                  flex-wrap:wrap;
                "
              >
                <label class="compras-field">
                  <span>Exportar</span>
                  <select
                    class="compras-export-filter"
                    style="min-width:185px"
                  >
                    <option value="todos">
                      Todos os responsáveis
                    </option>

                    <option value="atingiram">
                      Somente quem atingiu meta
                    </option>
                  </select>
                </label>

                <button
                  type="button"
                  class="compras-btn compras-btn-primary"
                  data-compras-exportar="excel"
                >
                  Exportar Excel
                </button>

                <button
                  type="button"
                  class="compras-btn compras-btn-danger"
                  data-compras-exportar="pdf"
                  style="
                    background:#c92d36;
                    border-color:#c92d36;
                    color:#fff;
                  "
                >
                  Exportar PDF
                </button>
              </div>
            `
            : ""
        }
      </div>
    </header>
  `;
}

function htmlConteudoPoliticas(){
 const a=politicaCompras({politica:'analista'},state.competencia),b=politicaCompras({politica:'assistente'},state.competencia),nova=a.cobertura.bonusMaximo>0;
 const total=p=>p.disponibilidadeA.bonus+p.disponibilidadeB.bonus+p.obsolescencia.bonusMaximo+p.controleOs.bonus+p.cobertura.bonusMaximo;
 return `<p class="cmp-policy-intro">Regras de ${competenciaBr(state.competencia)}. ${nova?'Nova distribuição vigente desde outubro/2026.':'Política anterior a outubro/2026 preservada.'}</p>
 <section class="cmp-policy-benefit"><div><span class="cmp-policy-eyebrow">ANALISTAS E ASSISTENTES · CAMPANHA MENSAL</span><h2>Bonificação conforme a atuação</h2><p>${nova?'Quatro indicadores: disponibilidade A/B, O.S., prevenção à obsolescência e redução de cobertura.':'Disponibilidade A e B, prevenção à obsolescência e O.S.'}</p>${nova?'<p><strong>Analistas e assistentes: cobertura atual até 5,0 na Fiat e até 4,0 na Diesel bonifica a casa. R$ 300 por pessoa divididos entre todas as suas casas.</strong></p>':''}</div><div class="cmp-policy-ceiling"><span>Potencial mensal · Analista</span><strong>${moeda(total(a))}</strong><span>Potencial mensal · Assistente</span><strong>${moeda(total(b))}</strong><small>${nova?'Potencial de R$ 1.200 por pessoa ao atingir todas as metas. Orçamento máximo dos sete: R$ 8.400.':'Ao atingir todas as condições da política.'}</small></div></section>
 ${nova?`<section class="compras-panel cmp-policy-budget" aria-labelledby="cmpPolicyBudgetTitulo"><header class="compras-panel-header"><div><small>DISTRIBUIÇÃO APROVADA · 7 COLABORADORES</small><h3 id="cmpPolicyBudgetTitulo">Pesos e orçamento por indicador</h3></div></header><div class="compras-table-wrap" role="region" aria-label="Distribuição da bonificação por cargo" tabindex="0"><table class="compras-table"><thead><tr><th scope="col">Indicador</th><th scope="col">Analista · por pessoa</th><th scope="col">Assistente · por pessoa</th><th scope="col">Equipe · 3 analistas + 4 assistentes</th></tr></thead><tbody>${[['Disponibilidade A/B',a.disponibilidadeA.bonus+a.disponibilidadeB.bonus,b.disponibilidadeA.bonus+b.disponibilidadeB.bonus],['O.S. aguardando Compras',a.controleOs.bonus,b.controleOs.bonus],['Prevenção à Obsolescência',a.obsolescencia.bonusMaximo,b.obsolescencia.bonusMaximo],['Cobertura · Fiat ≤ 5 / Diesel ≤ 4',a.cobertura.bonusMaximo,b.cobertura.bonusMaximo]].map(([nome,va,vb])=>`<tr><th scope="row">${nome}</th><td>${moeda(va)}</td><td>${moeda(vb)}</td><td>${moeda(va*3+vb*4)}</td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">Potencial mensal</th><td><strong>${moeda(total(a))}</strong></td><td><strong>${moeda(total(b))}</strong></td><td><strong>${moeda(total(a)*3+total(b)*4)}</strong></td></tr></tfoot></table></div><p class="cmp-policy-budget-note">A/B: ${moeda(a.disponibilidadeA.bonus)} para A + ${moeda(a.disponibilidadeB.bonus)} para B por analista; ${moeda(b.disponibilidadeA.bonus)} para cada curva por assistente. Valores máximos condicionados às metas, sem pagamento garantido.</p></section>`:''}
 ${nova?'<section class="compras-panel"><header class="compras-panel-header"><div><small>LIDERANÇA · ADICIONAL À BASE DE SETE</small><h3>Bruno e Ricardo: bonificação pela média da equipe</h3></div></header><p><strong>BRUNO VITOR DA PAZ SILVA:</strong> média dos ganhos × 1,30 (acréscimo de 30%). <strong>RICARDO WENDELL PEREIRA:</strong> média dos ganhos × 2.</p><p>A média considera os ganhos efetivamente apurados dos sete participantes da base, incluindo valores zerados e ajustes manuais identificados. Bruno e Ricardo não entram no denominador, nem no cálculo um do outro. O valor final é arredondado para centavos, sem arredondar a média antes de multiplicar.</p><p>Com a base inteira ganhando R$ 1.200 por pessoa: Bruno recebe R$ 1.560 e Ricardo R$ 2.400. Orçamento potencial da base: R$ 8.400; liderança: R$ 3.960; <strong>total geral: R$ 12.360 para nove colaboradores.</strong></p></section>':''}
 <div class="cmp-policy-section-title"><h2>Como conquistar cada bônus</h2><p>Valores máximos por colaborador. Disponibilidade A e B têm verbas separadas.</p></div><div class="cmp-policy-cards">${htmlPoliticas()}</div>
 ${nova?'<aside class="cmp-policy-warning"><span class="cmp-policy-warning-icon" aria-hidden="true">!</span><div><h2>Redução de cobertura · R$ 300 por colaborador</h2><p>Analistas e assistentes: cobertura atual: Fiat ≤ 5,0; Diesel ≤ 4,0, usando o índice completo, sem arredondar. R$ 300 divididos entre todas as casas cadastradas. Acima da meta da casa ou sem dado atual, a casa não recebe sua parcela. O mês anterior serve para acompanhar a evolução; uma redução que continue acima da meta da casa não bonifica. Este indicador é distinto da cobertura de filiais de O.S.</p></div></aside>':''}
 <aside class="cmp-policy-warning"><span class="cmp-policy-warning-icon" aria-hidden="true">!</span><div><h2>Penalidades e bloqueios de bonificação</h2><p>Não cumprir uma condição impede somente a parcela ou o bônus do respectivo indicador.</p><ul><li><strong>A/B:</strong> casa abaixo de 95% em A ou 90% em B, ou sem percentual, não recebe a parcela correspondente. Não há redistribuição.</li><li><strong>Prevenção à Obsolescência:</strong> percentual igual, maior ou sem comparação válida com o mês imediatamente anterior não bonifica a casa.</li><li><strong>O.S.:</strong> média acima de 10% ou qualquer casa sem dados impede o bônus do cargo: analista ${moeda(a.controleOs.bonus)}; assistente ${moeda(b.controleOs.bonus)}.</li>${nova?'<li><strong>Cobertura, para todos:</strong> índice atual acima da meta da casa ou sem dado válido não paga a parcela da casa. Reduzir e continuar acima da meta da casa não é suficiente.</li>':''}</ul></div></aside>
 <section class="cmp-policy-reference"><h2>Exemplos e critérios de conferência</h2><p>Abra os detalhes para conferir o rateio e as fontes.</p>
 <details class="cmp-analysis"><summary>Exemplos de rateio e metas</summary><div class="cmp-policy-detail"><dl class="cmp-policy-examples"><div><dt>Disponibilidade A/B</dt><dd>Analista: ${moeda(a.disponibilidadeA.bonus)} para A + ${moeda(a.disponibilidadeB.bonus)} para B. Assistente: ${moeda(b.disponibilidadeA.bonus)} para A + ${moeda(b.disponibilidadeB.bonus)} para B. Cada verba é dividida entre todas as casas cadastradas; A e B são conquistadas independentemente.</dd></div><div><dt>Exemplo · seis casas</dt><dd>Uma casa de assistente que atinge A recebe ${moeda(parcelaCasa(b.disponibilidadeA.bonus,6,0))}. Com todas atingindo A, recebe ${moeda(b.disponibilidadeA.bonus)}. Na prevenção à obsolescência, o teto mensal é R$ 300,00 por colaborador, dividido entre todas as casas de atuação. Sem redistribuir parcelas não atingidas. Neste exemplo, cada casa que reduz recebe ${moeda(parcelaCasa(b.obsolescencia.bonusMaximo,6,0))}.</dd></div><div><dt>O.S. aguardando Compras</dt><dd>Média simples de todas as casas até 10%, considerando apenas as casas informadas, paga ${moeda(a.controleOs.bonus)} para analista ou ${moeda(b.controleOs.bonus)} para assistente, uma única vez.</dd></div>${nova?'<div><dt>Cobertura · exemplos</dt><dd>Com seis casas, cada casa na meta recebe R$ 50,00. Fiat: 5 atende e 5,000001 não atende. Diesel: 4 atende e 4,000569 não atende. Reduzir e continuar acima da meta não bonifica. O mês anterior serve ao acompanhamento. São índices da planilha, sem conversão para 0,04 ou 0,05. Jeep RAM mantém a meta anterior de 4,0, pois não foi incluída nesta alteração.</dd></div>':''}</dl></div></details>
 <details class="cmp-analysis"><summary>Casas consideradas e critérios de cálculo</summary><div class="cmp-policy-detail"><ul><li>Somente as casas vinculadas ao colaborador participam. Diesel, Fiat e Jeep RAM são separados mesmo na mesma cidade.</li><li>O rateio considera todas as casas cadastradas. Parcelas não conquistadas não são transferidas. Centavos residuais garantem o fechamento exato da verba do cargo.</li><li>Curva C não é avaliada nem bonifica.</li><li>O.S. usa os percentuais completos, sem arredondar para decidir. Justificativa vazia participa do total como não informada.</li></ul></div></details>
 <details class="cmp-analysis"><summary>De onde vêm os dados importados</summary><div class="cmp-policy-detail"><dl class="cmp-policy-examples"><div><dt>Disponibilidade</dt><dd>Planilha ou prints de Disponibilidade por Curva ABC, percentuais A e B por casa.</dd></div><div><dt>Prevenção à Obsolescência</dt><dd>Histórico de itens: Data da Última Compra (H), Valor Estoque (N) e Empresa (X) (maior que 365 dias), contra a mesma casa no mês imediatamente anterior.</dd></div><div><dt>O.S.</dt><dd>ANÁLISE DE O.S.: filial na coluna A, justificativa na J. Percentual da filial = aguardando Compras ÷ total de O.S. abertas × 100. Depois, média simples das casas do colaborador.</dd></div>${nova?'<div><dt>Redução de cobertura</dt><dd>COBERTURA DE ESTOQUE: coluna Empresa e coluna Cobertura do mês selecionado. Em outubro/2026: AD (atual) e AA (setembro). Totais dos núcleos não são importados. As colunas são identificadas pelos cabeçalhos do arquivo.</dd></div>':''}</dl></div></details></section>`;
}
function htmlPoliticas(){
 const a=politicaCompras({politica:'analista'},state.competencia),b=politicaCompras({politica:'assistente'},state.competencia);
 const regras=[
 ['01','Disponibilidade · Curva A',a.disponibilidadeA.bonus,b.disponibilidadeA.bonus,'Divididos entre todas as casas','Disponibilidade de pelo menos 95% em cada casa.','Cada casa que atinge a meta recebe sua parcela de A.','Abaixo de 95% ou sem percentual: a casa não recebe A.'],
 ['02','Disponibilidade · Curva B',a.disponibilidadeB.bonus,b.disponibilidadeB.bonus,'Divididos entre todas as casas','Disponibilidade de pelo menos 90% em cada casa.','Cada casa que atinge a meta recebe sua parcela de B, independentemente de A.','Abaixo de 90% ou sem percentual: a casa não recebe B.'],
 ['03','Prevenção à Obsolescência',a.obsolescencia.bonusMaximo,b.obsolescencia.bonusMaximo,'Divididos entre todas as casas','Reduzir o Valor Estoque dos itens agrupados pelo mês da última compra (H), por casa (X), em relação ao mês imediatamente anterior. Valores em N; evolução exibida em R$ e %.','Qualquer redução paga a parcela da casa.','Valor igual, maior ou sem mês anterior válido: não bonifica a casa.'],
 ['04','O.S. aguardando Compras',a.controleOs.bonus,b.controleOs.bonus,'Bônus único · sem rateio por casa','Média simples das casas informadas menor ou igual a 10%.','Com pelo menos uma casa informada e meta atingida, recebe o bônus do cargo.','Média acima de 10% ou nenhuma casa informada: sem bônus neste indicador.']
 ];
 return `<article class="cmp-policy-card"><h3>Carro Parado · desconto mensal</h3><p>Exclusivo Diesel: R$ 150 divididos entre todas as casas Diesel vinculadas. Cada casa acima de 30% desconta sua parcela do total mensal do colaborador (duas casas: R$ 75 por casa). Em 30% exatos não desconta. Campo vazio fica pendente e não redistribui sua parcela. O total mínimo é R$ 0. Lideranças mantêm o cálculo por média dos resultados líquidos da equipe, sem repetir o desconto.</p></article>`+regras.map(([n,nome,va,vb,modo,meta,ganho,bloqueio])=>`<article class="cmp-policy-card"><header><span class="cmp-policy-number" aria-hidden="true">${n}</span><h3>${nome}</h3></header><div class="cmp-policy-value"><span>Analista</span><strong>${moeda(va)}</strong><span>Assistente</span><strong>${moeda(vb)}</strong><span>${modo}</span></div><dl><div><dt>Meta para receber</dt><dd>${meta}</dd></div><div class="cmp-policy-positive"><dt>Benefício</dt><dd>${ganho}</dd></div><div class="cmp-policy-negative"><dt>Quando não bonifica</dt><dd>${bloqueio}</dd></div></dl></article>`).join('');
}

function garantirPaginas() {
  if ($("#compras-visao-geral")) {
    return;
  }

  const container =
    $("#app-content") ||
    $("#main-content") ||
    $(".main-content") ||
    $("main") ||
    document.body;

  container.insertAdjacentHTML(
    "beforeend",
    htmlPaginas()
  );

  configurarEventosPaginas();
  instalarCarroParadoCompras({host:$('#compras-importacao'),casas:CASAS_EQUIPE_COMPRAS.filter(c=>c.categoria==='diesel').map(c=>c.unidade),competencia:()=>state.competencia,responsaveis:()=>state.responsaveis.length?state.responsaveis:EQUIPE_COMPRAS,salvar:async(linhas,competencia,evidencia)=>{
    if(state.carroParadoSalvando||state.importacao.processando)throw Error('Outra importação está em andamento. Aguarde.');
    if(linhas.some(r=>!casaDieselCarro(r)))throw Error('Carro Parado é exclusivo das filiais Diesel.');
    state.carroParadoSalvando=true;
    try{await salvarIndicadoresEmLote(linhas.map(r=>({...r,competencia,tipoImportacao:'carro_parado'})),{competencia,tipo:'carro_parado',arquivo:evidencia.nome,quantidade:linhas.length,evidenciaCarroParado:evidencia,regraCarroParado:{limite:30,desconto:150,metodo:'rateio_150_por_casa_diesel'}});
      if(!await carregarDados())throw Error('Gravação confirmada; não foi possível reler a apuração. Atualize a página antes de reenviar.');
    }finally{state.carroParadoSalvando=false;}
  }});
}

function localizarSidebar() {
  return (
    $(".sidebar-nav") ||
    $(".sidebar-menu") ||
    $(".menu-lateral") ||
    $("aside nav") ||
    $("aside") ||
    $(".sidebar")
  );
}

function garantirMenu() {
  if ($("#comprasModuleWrapper")) {
    return true;
  }

  const sidebar =
    localizarSidebar();

  if (!sidebar) {
    return false;
  }

  const wrapper =
    document.createElement("div");

  wrapper.id =
    "comprasModuleWrapper";

  wrapper.className =
    "campaign-module-group";

  wrapper.dataset.moduleGroup = "compras";

  wrapper.innerHTML = `
    <button
      type="button"
      id="comprasModuleBtn"
      class="module-toggle"
      aria-expanded="false" aria-controls="comprasSubmenu"
    >
      <span class="module-icon module-icon-compras">
        CMP
      </span>

      <span class="module-toggle-text">
        <strong>
          Campanha de Compras
        </strong>
        <small>
          Central de compras
        </small>
      </span>

      <span id="comprasModuleArrow" class="module-chevron" aria-hidden="true">
        ⌄
      </span>
    </button>

    <div
      id="comprasSubmenu"
      class="module-dropdown"
    >
      <button type="button" class="nav-btn compras-menu-btn" data-compras-nav="visao-geral">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="18"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>
        Visão geral
      </button>

      <button type="button" class="nav-btn compras-menu-btn" data-compras-nav="responsaveis">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M21 21v-3a6 6 0 0 0-4-5"/></svg>
        Base de responsáveis
      </button>

      <button type="button" class="nav-btn compras-menu-btn" data-compras-nav="importacao">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/></svg>
        Importação
      </button>

      <button type="button" class="nav-btn compras-menu-btn" data-compras-nav="apuracao">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18M7 15l4-5 4 3 5-8"/></svg>
        Apuração
      </button>

      <button type="button" class="nav-btn compras-menu-btn" data-compras-nav="politicas">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 4v6c0 5-9 9-9 9s-9-4-9-9V7l9-4Z"/><path d="m8 12 3 3 5-6"/></svg>
        Políticas
      </button>
    </div>
  `;

  /*
  Insere antes do rodapé da sidebar quando possível.
  Isso evita que o menu seja colocado dentro de áreas que
  outros scripts limpam ou recriam.
  */
  const rodape =
    sidebar.querySelector(
      ".sidebar-footer, .sidebar-status, [data-sidebar-footer]"
    );

  if (rodape) {
    rodape.insertAdjacentElement(
      "beforebegin",
      wrapper
    );
  } else {
    sidebar.appendChild(wrapper);
  }

  $("#comprasModuleBtn")
    ?.addEventListener(
      "click",
      evento => {
        // O clique é tratado aqui; não deve acionar o módulo Oficina no menu compartilhado.
        evento.stopPropagation();
        const grupo = $("#comprasModuleWrapper");
        if (grupo?.classList.contains("open")) {
          grupo.classList.remove("open");
          evento.currentTarget.setAttribute("aria-expanded", "false");
          localStorage.removeItem("modulo_dropdown_aberto");
          return;
        }
        abrirView("visao-geral");
      }
    );

  $$("[data-compras-nav]")
    .forEach(botao => {
      botao.addEventListener(
        "click",
        () => {
          abrirView(
            botao.dataset.comprasNav
          );
        }
      );
    });

  return true;
}

function observarMenuCompras() {
  if (state.observerMenu) {
    return;
  }

  const alvo =
    document.body;

  state.observerMenu =
    new MutationObserver(() => {
      if (!$("#comprasModuleWrapper")) {
        garantirMenu();
      }
    });

  state.observerMenu.observe(
    alvo,
    {
      childList: true,
      subtree: true
    }
  );
}

function ocultarViewsExternas() {
  const nossas =
    new Set(
      $$("[data-compras-view]")
    );

  $$(
    "main > section, .main-content > section, #app-content > section"
  ).forEach(section => {
    if (!nossas.has(section)) {
      if (!displaysOriginaisViewsExternas.has(section)) {
        displaysOriginaisViewsExternas.set(
          section,
          section.style.display
        );
      }

      section.style.display =
        "none";
    }
  });
}

function restaurarViewsExternas() {
  displaysOriginaisViewsExternas.forEach(
    (displayOriginal, section) => {
      if (section?.isConnected) {
        section.style.display =
          displayOriginal;
      }
    }
  );

  displaysOriginaisViewsExternas.clear();
}

function ocultarCompras() {
  restaurarViewsExternas();

  $$("[data-compras-view]")
    .forEach(section => {
      section.classList.remove(
        "active"
      );
    });

  $("#comprasModuleBtn")?.classList.remove("active");
  $("#comprasModuleWrapper")?.classList.remove("open");
  $("#comprasModuleBtn")?.setAttribute("aria-expanded", "false");
  $$("[data-compras-nav]").forEach(botao => {
    botao.classList.remove("active");
    botao.removeAttribute("aria-current");
  });
}

async function abrirView(view) {
  state.view = view;
  // Cancela uma transição anterior ainda agendada de outra campanha.
  document.body.dataset.campanhasTroca = `compras-${Date.now()}`;

  // Somente o módulo atual permanece expandido, como nas demais campanhas.
  $$(".campaign-module-group").forEach(grupo => {
    const atual = grupo.id === "comprasModuleWrapper";
    grupo.classList.toggle("open", atual);
    grupo.querySelector(".module-toggle")?.setAttribute("aria-expanded", String(atual));
  });
  $$(".nav-btn, .pix-menu-btn, .crm-menu-btn, .garantia-menu-btn").forEach(botao => botao.classList.remove("active"));
  $$(".view.active, .pix-subview.active").forEach(tela => tela.classList.remove("active"));
  localStorage.setItem("modulo_campanha_ativo", "compras");
  localStorage.setItem("modulo_dropdown_aberto", "compras");
  ocultarViewsExternas();

  $$("[data-compras-view]")
    .forEach(section => {
      section.classList.toggle(
        "active",
        section.dataset.comprasView ===
          view
      );
    });

  $$("[data-compras-nav]")
    .forEach(botao => {
      botao.classList.toggle(
        "active",
        botao.dataset.comprasNav ===
          view
      );
    });

  $("#comprasModuleBtn")
    ?.classList.add(
      "active"
    );

  $$("[data-compras-nav]").forEach(botao => {
    if (botao.classList.contains("active")) botao.setAttribute("aria-current", "page");
    else botao.removeAttribute("aria-current");
  });
  window.dispatchEvent(new CustomEvent("campanhas:viewready", {detail:{modulo:"compras",pagina:view}}));
  try{await autenticarModulo('compras',{interativo:true});await carregarDados();}catch(e){state.erroNuvem=e.message;renderizarStatusNuvemCompras();}
  await renderizarTudo();
}

function configurarOcultacaoExterna() {
  if (state.menuConfigurado) {
    return;
  }

  const sidebar =
    localizarSidebar();

  if (!sidebar) return;

  state.menuConfigurado = true;

  sidebar.addEventListener(
    "click",
    evento => {
      if (
        evento.target.closest(
          "#comprasModuleWrapper"
        )
      ) {
        return;
      }

      ocultarCompras();
    }
  );
}

/*
 * Também restaura as telas quando a troca de módulo for disparada
 * por código, teclado ou restauração do estado salvo, sem depender
 * exclusivamente de um clique dentro da sidebar.
 */
window.addEventListener(
  "campanhas:viewready",
  evento => {
    if (evento.detail?.modulo !== "compras") {
      ocultarCompras();
    }
  }
);


/* ==========================================================================
   ALERTAS E CONFIRMAÇÕES PREMIUM
========================================================================== */

function garantirConfirmacaoPremium() {
  if ($("#comprasConfirmacaoPremium")) {
    return;
  }

  document.head.insertAdjacentHTML(
    "beforeend",
    `
    <style id="comprasConfirmacaoPremiumCss">
      .compras-confirm-dialog{
        width:min(470px,calc(100vw - 30px));
        padding:0;
        border:0;
        border-radius:22px;
        overflow:hidden;
        background:#fff;
        box-shadow:
          0 30px 90px rgba(5,22,34,.36),
          0 8px 26px rgba(5,22,34,.18);
        animation:comprasConfirmEntrada .2s ease-out
      }

      .compras-confirm-dialog::backdrop{
        background:rgba(5,22,34,.68);
        backdrop-filter:blur(5px);
        animation:comprasConfirmFundo .18s ease-out
      }

      .compras-confirm-shell{
        position:relative;
        padding:26px
      }

      .compras-confirm-close{
        position:absolute;
        top:15px;
        right:15px;
        width:35px;
        height:35px;
        display:grid;
        place-items:center;
        border:0;
        border-radius:50%;
        background:#eef3f6;
        color:#496477;
        font-size:1.2rem;
        cursor:pointer;
        transition:.18s ease
      }

      .compras-confirm-close:hover{
        background:#e2e9ee;
        color:#173044;
        transform:rotate(5deg)
      }

      .compras-confirm-icon{
        width:58px;
        height:58px;
        display:grid;
        place-items:center;
        margin-bottom:18px;
        border-radius:18px;
        font-size:1.65rem;
        box-shadow:0 10px 28px rgba(180,35,35,.15)
      }

      .compras-confirm-icon.danger{
        background:linear-gradient(145deg,#fff0f0,#ffe2e2);
        color:#c62828
      }

      .compras-confirm-icon.warning{
        background:linear-gradient(145deg,#fff8e5,#ffedbd);
        color:#9a6700
      }

      .compras-confirm-eyebrow{
        display:block;
        margin-bottom:7px;
        color:#087354;
        font-size:.68rem;
        font-weight:900;
        letter-spacing:.12em;
        text-transform:uppercase
      }

      .compras-confirm-title{
        margin:0;
        color:#10293b;
        font-size:1.35rem;
        line-height:1.25
      }

      .compras-confirm-message{
        margin:12px 0 0;
        color:#526c7d;
        font-size:.92rem;
        line-height:1.55;
        white-space:pre-line
      }

      .compras-confirm-highlight{
        margin-top:16px;
        padding:13px 14px;
        border:1px solid #ead6d6;
        border-radius:12px;
        background:#fff8f8;
        color:#7f2929;
        font-size:.82rem;
        line-height:1.45
      }

      .compras-confirm-actions{
        display:flex;
        justify-content:flex-end;
        gap:10px;
        margin-top:23px
      }

      .compras-confirm-btn{
        min-height:43px;
        padding:10px 16px;
        border-radius:11px;
        font-weight:900;
        cursor:pointer;
        transition:.18s ease
      }

      .compras-confirm-cancel{
        border:1px solid #d5e0e6;
        background:#fff;
        color:#173044
      }

      .compras-confirm-cancel:hover{
        background:#f4f7f9;
        transform:translateY(-1px)
      }

      .compras-confirm-submit{
        border:0;
        background:linear-gradient(135deg,#d12d2d,#ad1f1f);
        color:#fff;
        box-shadow:0 9px 22px rgba(190,35,35,.24)
      }

      .compras-confirm-submit:hover{
        transform:translateY(-1px);
        box-shadow:0 12px 28px rgba(190,35,35,.32)
      }

      .compras-confirm-submit:active,
      .compras-confirm-cancel:active{
        transform:translateY(0)
      }

      @keyframes comprasConfirmEntrada{
        from{
          opacity:0;
          transform:translateY(12px) scale(.97)
        }
        to{
          opacity:1;
          transform:translateY(0) scale(1)
        }
      }

      @keyframes comprasConfirmFundo{
        from{opacity:0}
        to{opacity:1}
      }

      @media(max-width:520px){
        .compras-confirm-shell{
          padding:22px 18px 18px
        }

        .compras-confirm-actions{
          flex-direction:column-reverse
        }

        .compras-confirm-btn{
          width:100%
        }
      }
    </style>
    `
  );

  document.body.insertAdjacentHTML(
    "beforeend",
    `
    <dialog
      id="comprasConfirmacaoPremium"
      class="compras-confirm-dialog"
    >
      <div class="compras-confirm-shell">
        <button
          type="button"
          id="comprasConfirmacaoFechar"
          class="compras-confirm-close"
          aria-label="Fechar"
        >
          ×
        </button>

        <div
          id="comprasConfirmacaoIcone"
          class="compras-confirm-icon danger"
        >
          🗑
        </div>

        <small class="compras-confirm-eyebrow">
          CAMPANHA CENTRAL DE COMPRAS
        </small>

        <h3
          id="comprasConfirmacaoTitulo"
          class="compras-confirm-title"
        >
          Confirmar ação
        </h3>

        <p
          id="comprasConfirmacaoMensagem"
          class="compras-confirm-message"
        ></p>

        <div
          id="comprasConfirmacaoDestaque"
          class="compras-confirm-highlight"
          hidden
        ></div>

        <div class="compras-confirm-actions">
          <button
            type="button"
            id="comprasConfirmacaoCancelar"
            class="compras-confirm-btn compras-confirm-cancel"
          >
            Cancelar
          </button>

          <button
            type="button"
            id="comprasConfirmacaoConfirmar"
            class="compras-confirm-btn compras-confirm-submit"
          >
            Confirmar
          </button>
        </div>
      </div>
    </dialog>
    `
  );
}

function confirmarPremium({
  titulo = "Confirmar ação",
  mensagem = "",
  destaque = "",
  textoConfirmar = "Confirmar",
  textoCancelar = "Cancelar",
  tipo = "danger"
} = {}) {
  garantirConfirmacaoPremium();

  const dialog =
    $("#comprasConfirmacaoPremium");

  const tituloElemento =
    $("#comprasConfirmacaoTitulo");

  const mensagemElemento =
    $("#comprasConfirmacaoMensagem");

  const destaqueElemento =
    $("#comprasConfirmacaoDestaque");

  const botaoConfirmar =
    $("#comprasConfirmacaoConfirmar");

  const botaoCancelar =
    $("#comprasConfirmacaoCancelar");

  const botaoFechar =
    $("#comprasConfirmacaoFechar");

  const icone =
    $("#comprasConfirmacaoIcone");

  tituloElemento.textContent =
    titulo;

  mensagemElemento.textContent =
    mensagem;

  botaoConfirmar.textContent =
    textoConfirmar;

  botaoCancelar.textContent =
    textoCancelar;

  icone.className =
    `compras-confirm-icon ${tipo}`;

  icone.textContent =
    tipo === "warning"
      ? "⚠"
      : "🗑";

  if (destaque) {
    destaqueElemento.hidden =
      false;

    destaqueElemento.textContent =
      destaque;
  } else {
    destaqueElemento.hidden =
      true;

    destaqueElemento.textContent =
      "";
  }

  return new Promise(resolve => {
    let finalizado = false;

    const finalizar = resultado => {
      if (finalizado) return;

      finalizado = true;

      removerEventos();

      if (dialog.open) {
        dialog.close();
      }

      resolve(resultado);
    };

    const confirmar = () =>
      finalizar(true);

    const cancelar = () =>
      finalizar(false);

    const aoCancelarDialog = evento => {
      evento.preventDefault();
      cancelar();
    };

    const aoClicarFora = evento => {
      const caixa =
        dialog.getBoundingClientRect();

      const fora =
        evento.clientX < caixa.left ||
        evento.clientX > caixa.right ||
        evento.clientY < caixa.top ||
        evento.clientY > caixa.bottom;

      if (fora) {
        cancelar();
      }
    };

    const removerEventos = () => {
      botaoConfirmar.removeEventListener(
        "click",
        confirmar
      );

      botaoCancelar.removeEventListener(
        "click",
        cancelar
      );

      botaoFechar.removeEventListener(
        "click",
        cancelar
      );

      dialog.removeEventListener(
        "cancel",
        aoCancelarDialog
      );

      dialog.removeEventListener(
        "click",
        aoClicarFora
      );
    };

    botaoConfirmar.addEventListener(
      "click",
      confirmar
    );

    botaoCancelar.addEventListener(
      "click",
      cancelar
    );

    botaoFechar.addEventListener(
      "click",
      cancelar
    );

    dialog.addEventListener(
      "cancel",
      aoCancelarDialog
    );

    dialog.addEventListener(
      "click",
      aoClicarFora
    );

    dialog.showModal();

    window.setTimeout(() => {
      botaoCancelar.focus();
    }, 60);
  });
}

/* ==========================================================================
   RENDERIZAÇÃO
========================================================================== */

function statusBadge(status) {
  if (status === "COMPLETO") {
    return `
      <span class="compras-badge compras-success">
        COMPLETO
      </span>
    `;
  }

  if (status === "PARCIAL") {
    return `
      <span class="compras-badge compras-warning">
        PARCIAL
      </span>
    `;
  }

  return `
    <span class="compras-badge compras-danger">
      NÃO ATINGIU
    </span>
  `;
}

function badgeIndicador(
  atingiu,
  textoAtingiu = "ATINGIU",
  textoNao = "NÃO"
) {
  return atingiu
    ? `
      <span class="compras-badge compras-success">
        ${textoAtingiu}
      </span>
    `
    : `
      <span class="compras-badge compras-danger">
        ${textoNao}
      </span>
    `;
}

function renderizarDashboard() {
 renderizarBiCompras($('#comprasBiDashboard'),{apuracao:state.apuracao,indicadores:state.indicadores,importacoes:state.importacoes,competencia:state.competencia,normalizarCasa:u=>casaEquipeCompras({unidade:u})?.unidade||u});
}


function htmlTabelaApuracao(dados,detalhada=true){
 return htmlApuracaoVisual(dados,{detalhada,escapar,moeda,percentual,competenciaBr,statusBadge});
}


function renderizarEvidenciasCompras() {
  if(state.historicoCompetencia&&!state.importacoes.some(i=>i.competencia===state.historicoCompetencia))state.historicoCompetencia="";
  for(const container of [$("#comprasEvidenciasTabela"),$("#comprasHistoricoImportacoes")].filter(Boolean)) {

  const evidencias =
    state.importacoes
      .filter(item =>
        ( !state.historicoCompetencia || item.competencia === state.historicoCompetencia )
      )
      .sort((a, b) => b.competencia.localeCompare(a.competencia) ||
        texto(a.tipoEfetivo)
          .localeCompare(
            texto(b.tipoEfetivo),
            "pt-BR"
          )
      );

  container.innerHTML = `<label class="compras-field"><span>Competência do histórico</span><select data-compras-historico-mes><option value="">Todas as datas</option>${[...new Set(state.importacoes.map(i=>i.competencia))].sort().reverse().map(cp=>`<option value="${escapar(cp)}" ${cp===state.historicoCompetencia?"selected":""}>${escapar(competenciaBr(cp))}</option>`).join("")}</select></label>` + (
    evidencias.length
      ? `
        <div class="compras-table-wrap">
          <table class="compras-table">
            <thead>
              <tr>
                <th>Competência</th>
                <th>Tipo</th>
                <th>Arquivo</th>
                <th>Aba</th>
                <th>Registros</th>
                <th>Ação</th>
              </tr>
            </thead>

            <tbody>
              ${
                evidencias
                  .map(item => `
                    <tr>
                      <td>${escapar(item.competencia)}</td>
                      <td>
                        <strong>
                          ${escapar(item.tipoEfetivo || item.tipo)}
                        </strong>
                      </td>
                      <td>${escapar(item.arquivo || "—")}</td>
                      <td>${escapar(item.aba || "—")}</td>
                      <td>
                        ${
                          Array.isArray(item.registros)
                            ? item.registros.length
                            : Number(item.quantidade || 0)
                        }
                      </td>
                      <td>
                        <button
                          type="button"
                          class="compras-btn compras-btn-light"
                          data-compras-baixar-evidencia="${escapar(item.id)}"
                        >
                          Baixar evidência
                        </button>
                        <button type="button" class="compras-btn compras-btn-danger" data-compras-excluir-importacao="${escapar(item.id)}">Excluir importação</button>
                      </td>
                    </tr>
                  `)
                  .join("")
              }
            </tbody>
          </table>
        </div>
      `
      : `
        <div class="compras-empty">
          Nenhuma importação encontrada para o filtro selecionado.
        </div>
      `);
  container.querySelector("[data-compras-historico-mes]").onchange=e=>{state.historicoCompetencia=e.target.value;renderizarEvidenciasCompras();};

  for(const item of evidencias.filter(i=>/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(i.evidenciaCarroParado?.dados||''))){const detalhe=document.createElement('details'),titulo=document.createElement('summary'),img=document.createElement('img');titulo.textContent='Print Carro Parado · '+item.competencia+' · '+item.evidenciaCarroParado.nome;img.src=item.evidenciaCarroParado.dados;img.alt='Evidência de Carro Parado de '+item.competencia;img.style.cssText='max-width:100%;height:auto';detalhe.append(titulo,img);container.append(detalhe);}
  container.querySelectorAll("[data-compras-baixar-evidencia]")
    .forEach(botao => {
      botao.onclick =
        () => {
          const evidencia =
            state.importacoes.find(item =>
              item.id ===
                botao.dataset.comprasBaixarEvidencia
            );

          baixarEvidenciaImportacao(
            evidencia
          );
        };
    });
  container.querySelectorAll("[data-compras-excluir-importacao]").forEach(botao=>{botao.onclick=()=>excluirImportacaoCompras(botao.dataset.comprasExcluirImportacao,botao);});
  }
}

async function excluirImportacaoCompras(id,botao){
 if(state.excluindoImportacao||state.importacao.processando||state.importacao.lendoPlanilhas||state.carroParadoSalvando)return;
 const item=state.importacoes.find(i=>i.id===id);if(!item)return;
 const confirmou=await confirmarPremium({titulo:"Excluir importação?",mensagem:`${item.arquivo||"Arquivo importado"} · ${competenciaBr(item.competencia)} · ${item.tipoEfetivo||item.tipo}`,destaque:"O arquivo e suas medições serão removidos. A apuração será recalculada; outros indicadores e meses serão preservados. Para recuperar, será necessário importar o arquivo novamente.",textoConfirmar:"Excluir importação",textoCancelar:"Manter arquivo",tipo:"danger"});
 if(!confirmou||state.excluindoImportacao)return;
 state.excluindoImportacao=true;botao.disabled=true;botao.textContent="Excluindo…";
 try{
  await bancoCompras.sincronizar();
  const [indicadores,importacoes,ajustes]=await Promise.all([lerColecao(COLECOES.indicadores),lerColecao(COLECOES.importacoes),lerColecao(COLECOES.ajustes)]);
  const atual=importacoes.find(i=>i.id===id);if(!atual)throw Error("Este arquivo já foi excluído. Atualize a base.");
  const plano=planejarExclusaoImportacao(atual,indicadores,u=>normalizar(casaEquipeCompras({unidade:u})?.unidade||u));
  const batch=writeBatch(bancoCompras);
  for(const op of plano.alteracoes){batch.delete(doc(bancoCompras,COLECOES.indicadores,op.id));if(op.restante)batch.set(doc(bancoCompras,COLECOES.indicadores,op.id),op.restante);}
  const campos={disponibilidade:["bonusA","bonusB"],obsolescencia:["bonusObsolescencia"],os:["bonusOs"],cobertura:["bonusCobertura"]};
  const casasAfetadas=new Set(indicadores.filter(r=>plano.alteracoes.some(op=>op.id===r.id)).map(r=>normalizar(casaEquipeCompras(r)?.unidade||r.unidade)));
  if(plano.alteracoes.length)for(const ajuste of ajustes.filter(a=>a.competencia===plano.competencia&&(state.responsaveis.find(p=>p.id===a.responsavelId)?.unidades||[]).some(u=>casasAfetadas.has(normalizar(casaEquipeCompras({unidade:u})?.unidade||u))))){const restante={...ajuste};for(const tipo of plano.tipos)for(const campo of campos[tipo]||[])delete restante[campo];batch.set(doc(bancoCompras,COLECOES.ajustes,ajuste.id),restante);}
  batch.delete(doc(bancoCompras,COLECOES.importacoes,id));
  await comTimeout(batch.commit(),TIMEOUT_BANCO,"Não foi possível confirmar a exclusão. Atualize a base antes de tentar novamente.");
  await carregarDados();toast("Importação excluída. Indicadores e apuração atualizados.");
 }catch(e){toast(mensagemErroCompras(e));}finally{state.excluindoImportacao=false;renderizarEvidenciasCompras();}
}

function baixarEvidenciaImportacao(
  evidencia
) {
  if (!evidencia) return;

  if (!window.XLSX) {
    alerta(
      "A biblioteca XLSX não foi carregada."
    );

    return;
  }

  const registros =
    Array.isArray(evidencia.registros)
      ? evidencia.registros
      : [];

  if (!registros.length) {
    alerta(
      "Esta evidência não possui registros disponíveis para download."
    );

    return;
  }

  const planilha =
    XLSX.utils.json_to_sheet(
      registros
    );

  const livro =
    XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    livro,
    planilha,
    "EVIDENCIA"
  );

  XLSX.writeFile(
    livro,
    [
      "evidencia-compras",
      evidencia.competencia,
      slug(
        evidencia.tipoEfetivo ||
        evidencia.tipo ||
        "importacao"
      )
    ].join("-") + ".xlsx"
  );
}

function configurarEventosApuracao() {
  $$("[data-compras-editar-apuracao]")
    .forEach(botao => {
      botao.onclick =
        () => {
          const apuracao =
            state.apuracao.find(item =>
              item.responsavelId ===
                botao.dataset.comprasEditarApuracao
            );

          if (apuracao) {
            abrirModalApuracao(
              apuracao
            );
          }
        };
    });

  $$("[data-compras-excluir-apuracao]")
    .forEach(botao => {
      botao.onclick =
        async () => {
          const apuracao =
            state.apuracao.find(item =>
              item.responsavelId ===
                botao.dataset.comprasExcluirApuracao
            );

          if (!apuracao) return;

          const confirmou =
            await confirmarPremium({
              titulo:
                "Excluir apuração mensal?",
              mensagem:
                `Você está prestes a excluir a apuração de ${apuracao.nome} na competência ${state.competencia}.`,
              destaque:
                "A planilha importada continuará salva como evidência. Uma nova importação no mesmo mês recriará automaticamente esta apuração.",
              textoConfirmar:
                "Excluir apuração",
              textoCancelar:
                "Manter apuração",
              tipo:
                "danger"
            });

          if (!confirmou) return;

          await excluirApuracaoResponsavel(
            apuracao
          );

          await carregarDados();

          toast(
            "Apuração excluída."
          );
        };
    });
}

// O acompanhamento usa as medições, mesmo sem histórico, bônus ou apuração habilitada.
function htmlRankingOsCompras(previa=false){
 return `<section class="compras-panel" data-ranking-os="${previa?'previa':'mensal'}" ${previa?'hidden':''}><header class="compras-panel-header"><div><small>${previa?'PRÉVIA ANTES DE SALVAR':'TERCEIRO INDICADOR'}</small><h3>Ranking dos motivos das O.S. em aberto</h3></div><div class="compras-actions"><label class="compras-field"><span>Colaborador</span><select data-os-colaborador aria-label="Colaborador do ranking de O.S."></select></label><label class="compras-field"><span>Filial</span><select data-os-filial aria-label="Filial do ranking de O.S."></select></label></div></header><p>Coluna J: quantidade e percentual de cada motivo. O bônus usa a média simples dos percentuais das filiais do colaborador, até 10%, com todas as suas filiais informadas.</p><div data-os-resumo></div><div class="compras-table-wrap" style="max-height:420px;overflow:auto" data-os-ranking></div><details><summary>Percentual por filial</summary><div class="compras-table-wrap" data-os-casas></div></details></section>`;
}
function renderizarRankingOsCompras(){
 $$('[data-ranking-os]').forEach(painel=>{
  const previa=painel.dataset.rankingOs==='previa',cp=previa?state.importacao.competencia:state.competencia;
  const fonte=previa?state.importacao.registros:state.indicadores;
  const registros=[...consolidarMetricasCasas(fonte.filter(r=>r.competencia===cp&&Array.isArray(r.osRankingJustificativas)),r=>normalizar(casaEquipeCompras(r)?.unidade||r.unidade)).values()];
  painel.hidden=previa&&!registros.length;
  const pessoa=painel.querySelector('[data-os-colaborador]'),filial=painel.querySelector('[data-os-filial]'),pAnt=pessoa.value,fAnt=filial.value;
  pessoa.innerHTML='<option value="">Todos os colaboradores</option>'+state.responsaveis.filter(p=>p.ativo!==false).map(p=>`<option value="${escapar(p.id)}">${escapar(p.nome)}</option>`).join('');
  if([...pessoa.options].some(o=>o.value===pAnt))pessoa.value=pAnt;
  const desenhar=()=>{
   const responsavel=state.responsaveis.find(p=>p.id===pessoa.value);
   const permitidos=registros.filter(r=>!responsavel||unidadeCorresponde(responsavel,r));
   const itens=permitidos.filter(r=>!filial.value||r.unidade===filial.value);
   const ranking=rankingMotivosOs(itens),total=itens.reduce((n,r)=>n+r.totalOs,0),central=itens.reduce((n,r)=>n+r.aguardandoCompras,0);
   const calculo=responsavel?calcularApuracaoResponsavel(responsavel,cp,fonte):null;
   painel.querySelector('[data-os-resumo]').innerHTML=`<p><strong>${total} O.S. abertas · ${central} aguardando Compras · ${percentual(total?central/total*100:null)} no conjunto selecionado</strong></p>${calculo?`<p>Média do colaborador: <strong>${percentual(calculo.controleOs)}</strong> · ${calculo.osFiliaisInformadas}/${calculo.osFiliaisEsperadas} filiais · ${calculo.osFiliaisInformadas>0?(calculo.atingiuOs?`Meta atingida · bônus ${moeda(calculo.bonusOs)}`:'Acima de 10% · sem bônus'):'Sem O.S. informadas · sem apuração'}${previa?' · Prévia não salva':''}</p>`:''}`;
   painel.querySelector('[data-os-ranking]').innerHTML=ranking.length?`<table class="compras-table"><thead><tr><th>Posição</th><th>Justificativa (J)</th><th>Quantidade</th><th>% das O.S. abertas</th></tr></thead><tbody>${ranking.map(r=>`<tr><td>${r.posicao}</td><td>${escapar(r.motivo)} ${r.compras?'<span class="compras-badge compras-warning">Central de Compras</span>':''}</td><td>${r.quantidade}</td><td>${percentual(r.percentual)}</td></tr>`).join('')}</tbody></table>`:'<div class="compras-empty">Sem planilha detalhada de O.S. para esta seleção. Importe ANÁLISE DE O.S. na competência correta.</div>';
   painel.querySelector('[data-os-casas]').innerHTML=`<table class="compras-table"><thead><tr><th>Filial (A)</th><th>O.S. abertas</th><th>Aguardando Compras</th><th>% da filial</th></tr></thead><tbody>${itens.map(r=>`<tr><td>${escapar(r.unidade)}</td><td>${r.totalOs}</td><td>${r.aguardandoCompras}</td><td>${percentual(r.controleOs)}</td></tr>`).join('')}</tbody></table>`;
  };
  const atualizarFiliais=valor=>{const p=state.responsaveis.find(p=>p.id===pessoa.value);filial.innerHTML='<option value="">Todas as filiais</option>'+registros.filter(r=>!p||unidadeCorresponde(p,r)).map(r=>`<option value="${escapar(r.unidade)}">${escapar(r.unidade)}</option>`).join('');if([...filial.options].some(o=>o.value===valor))filial.value=valor;desenhar();};
  pessoa.onchange=()=>atualizarFiliais('');filial.onchange=desenhar;atualizarFiliais(fAnt);
 });
}

function htmlAcompanhamentoObsolescencia(){
 return `<section class="compras-panel" data-compras-evolucao><header class="compras-panel-header"><div><small>ACOMPANHAMENTO POR CASA</small><h3>Evolução da prevenção à obsolescência</h3></div><label class="compras-field"><span>Colaborador</span><select data-evolucao-colaborador aria-label="Colaborador para acompanhar prevenção à obsolescência"></select></label></header><p>O percentual atual aparece mesmo sem bônus. A comparação usa o mês imediatamente anterior; sem esse histórico, a redução fica pendente de comparação.</p><div class="compras-table-wrap" style="max-height:420px;overflow:auto" role="region" aria-label="Evolução da prevenção à obsolescência por casa" tabindex="0" data-evolucao-tabela></div></section>`;
}
function renderizarAcompanhamentoObsolescencia(){
 const pessoas=state.responsaveis.filter(p=>p.ativo!==false&&!fatorLideranca(p));
 const dados=pessoas.map(p=>calcularApuracaoResponsavel(p,state.competencia));
 $$('[data-compras-evolucao]').forEach(painel=>{
  const select=painel.querySelector('[data-evolucao-colaborador]'),anterior=select.value;
  select.innerHTML='<option value="">Todos os colaboradores</option>'+pessoas.map(p=>`<option value="${escapar(p.id)}">${escapar(p.nome)}</option>`).join('');
  if(pessoas.some(p=>p.id===anterior))select.value=anterior;
  const exibir=()=>{
   const linhas=dados.filter(p=>!select.value||p.responsavelId===select.value).flatMap(p=>p.detalhesUnidades.map(casa=>{
    const variacao=casa.reducaoObsolescencia;
    const mensagem=variacao===null?'Sem comparação':variacao>0?'Reduziu':variacao<0?'Aumentou':'Sem alteração';
    const classe=variacao>0?'compras-success':variacao<0?'compras-danger':'compras-neutral';
    const diferenca=variacao===null?'—':Math.abs(variacao).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:4})+' p.p.';
    const situacao=casa.obsolescenciaAtual==null?'Sem planilha/medição atual':casa.obsolescenciaAnterior==null?'Sem planilha/medição do mês anterior':mensagem;
    return `<tr><td><strong>${escapar(p.nome)}</strong></td><td>${escapar(casa.unidade)}</td><td>${percentual(casa.obsolescenciaAnterior)}</td><td><strong>${percentual(casa.obsolescenciaAtual)}</strong></td><td><span class="compras-badge ${classe}">${mensagem}</span> ${diferenca}</td><td>${escapar(situacao)}</td></tr>`;
   }));
   painel.querySelector('[data-evolucao-tabela]').innerHTML=linhas.length?`<table class="compras-table"><thead><tr><th>Colaborador</th><th>Casa</th><th>${escapar(competenciaBr(competenciaAnterior(state.competencia)))}</th><th>${escapar(competenciaBr(state.competencia))}</th><th>Evolução</th><th>Situação</th></tr></thead><tbody>${linhas.join('')}</tbody></table>`:'<div class="compras-empty">Nenhuma casa cadastrada para acompanhar.</div>';
  };
  select.onchange=exibir;exibir();
 });
}

function renderizarApuracao() {
  $("#comprasApuracaoTabela")
    .innerHTML =
      htmlTabelaApuracao(
        state.apuracao,
        true
      );

  configurarApuracaoVisual($("#comprasApuracaoTabela"));

  configurarEventosApuracao();
  renderizarEvidenciasCompras();
}

function renderizarResponsaveis() {
  const container =
    $("#comprasResponsaveisTabela");

  container.innerHTML =
    state.responsaveis.length
      ? `
        <div class="compras-table-wrap">
          <table class="compras-table">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Regiões</th>
                <th>Unidades específicas</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>

            <tbody>
              ${
                state.responsaveis
                  .map(item => `
                    <tr>
                      <td>
                        <strong>${escapar(item.nome)}</strong><br><small>${escapar(item.cargo || "Analista de Compras")}</small>
                      </td>

                      <td>
                        ${escapar((item.regioes || []).join(", ") || "—")}
                      </td>

                      <td>
                        ${escapar((item.unidades || []).join(", ") || "—")}
                      </td>

                      <td>
                        ${
                          item.ativo !== false
                            ? '<span class="compras-badge compras-success">ATIVO</span>'
                            : '<span class="compras-badge compras-neutral">INATIVO</span>'
                        }
                      </td>

                      <td>
                        <div class="compras-actions">
                          <button
                            type="button"
                            class="compras-btn compras-btn-light"
                            data-compras-editar="${escapar(item.id)}"
                          >
                            Editar
                          </button>

                          <button
                            type="button"
                            class="compras-btn compras-btn-danger"
                            data-compras-excluir="${escapar(item.id)}"
                          >
                            Excluir
                          </button>
                        </div>
                      </td>
                    </tr>
                  `)
                  .join("")
              }
            </tbody>
          </table>
        </div>
      `
      : `
        <div class="compras-empty">
          Nenhum responsável cadastrado.
        </div>
      `;

  $$("[data-compras-editar]")
    .forEach(botao => {
      botao.onclick = () => {
        const responsavel =
          state.responsaveis
            .find(item =>
              item.id ===
              botao.dataset.comprasEditar
            );

        abrirModalResponsavel(
          responsavel
        );
      };
    });

  $$("[data-compras-excluir]")
    .forEach(botao => {
      botao.onclick = async () => {
        const responsavel =
          state.responsaveis.find(item =>
            item.id ===
              botao.dataset.comprasExcluir
          );

        const confirmou =
          await confirmarPremium({
            titulo:
              "Excluir responsável?",
            mensagem:
              `O cadastro de ${responsavel?.nome || "este responsável"} será removido da base da Campanha Central de Compras.`,
            destaque:
              "As apurações históricas e evidências importadas não serão apagadas, mas o responsável deixará de participar das próximas apurações.",
            textoConfirmar:
              "Excluir responsável",
            textoCancelar:
              "Cancelar",
            tipo:
              "danger"
          });

        if (!confirmou) {
          return;
        }

        await excluirResponsavel(
          botao.dataset.comprasExcluir
        );

        await carregarDados();

        toast(
          "Responsável excluído."
        );
      };
    });
}

function mensagemErroCompras(erro) {
  if(erro?.status===409)return erro.message;
  return "Não foi possível atualizar a base de Compras no Supabase. "+(erro?.message||"Verifique a conexão e tente novamente.");
}

function renderizarStatusNuvemCompras() {
  const migracao=bancoCompras.migracao();
  $$("[data-compras-view]").forEach(view=>{
    let aviso=view.querySelector('.compras-sync-status');
    if(!aviso){aviso=document.createElement('div');aviso.className='compras-ok compras-sync-status';aviso.setAttribute('role','status');view.querySelector('.compras-topbar')?.after(aviso);}
    aviso.classList.toggle('compras-alert',!!state.erroNuvem);aviso.classList.toggle('compras-ok',!state.erroNuvem);
    aviso.replaceChildren();const texto=document.createElement('span');
    texto.textContent=state.erroNuvem||(state.ultimaLeituraConfirmada?'Supabase online · Dados compartilhados entre os computadores.':'Conectando Compras ao Supabase…');
    const btn=document.createElement('button');btn.type='button';btn.className='compras-btn compras-btn-light';btn.textContent='Atualizar base';btn.disabled=state.carregando;btn.onclick=()=>carregarDados();aviso.append(texto,btn);
    if(migracao?.status==='pendente'){const detalhe=document.createElement('details');const sum=document.createElement('summary');sum.textContent='Histórico anterior: recuperação pendente';const p=document.createElement('p');p.textContent=migracao.erro||'A cópia histórica disponível foi preservada. A verificação dos registros mais recentes do Firebase ainda está pendente; novos lançamentos já usam o Supabase.';const retry=document.createElement('button');retry.type='button';retry.className='compras-btn compras-btn-light';retry.textContent='Recuperar histórico anterior';retry.onclick=async()=>{retry.disabled=true;try{await bancoCompras.recuperar();await carregarDados();}catch(e){state.erroNuvem=mensagemErroCompras(e);renderizarStatusNuvemCompras();}finally{retry.disabled=false;}};detalhe.append(sum,p,retry);aviso.append(detalhe);}
  });
}

function renderizarPreviaResponsaveisCompras(){
 const alvo=$('#comprasImportPorResponsavel'),imp=state.importacao,tipo=imp.registros[0]?.tipoImportacao;
 if(!alvo)return;
 alvo.hidden=!['disponibilidade','obsolescencia','os','cobertura'].includes(tipo)||imp.erros.length>0;
 if(alvo.hidden){alvo.replaceChildren();return;}
 const pessoas=(state.responsaveis.length?state.responsaveis:EQUIPE_COMPRAS).filter(p=>p.ativo!==false&&!fatorLideranca(p));
 if(tipo==='cobertura'){const calculos=pessoas.map(p=>({p,r:calcularApuracaoResponsavel(p,imp.competencia,imp.registros)}));alvo.innerHTML='<h3>Prévia da cobertura · metas por casa</h3><p>R$ 300 por colaborador divididos entre todas as suas casas. A evolução mensal é informativa; o pagamento depende do índice atual dentro da meta da casa (Fiat ≤ 5; Diesel ≤ 4).</p><div class="compras-table-wrap"><table class="compras-table"><thead><tr><th>Colaborador</th><th>Casas na meta</th><th>Bônus de cobertura</th></tr></thead><tbody>'+calculos.map(({p,r})=>`<tr><td>${escapar(p.nome)}</td><td>${r.limites.cobertura.pendente?"Regra pendente":r.detalhesUnidades.filter(c=>c.atingiuCobertura).length+" / "+p.unidades.length}</td><td>${moeda(r.bonusCobertura)}</td></tr>`).join('')+'</tbody></table></div>';return;}
 if(tipo==='obsolescencia'&&imp.registros.some(r=>r.prevencaoOrigem)){
 const linhas=imp.registros.map(r=>{const c=calcularPrevencaoCasa(r.prevencaoValorAnterior,r.prevencaoValorAtual);return `<tr><th>${escapar(r.unidade)}</th><td>${escapar(r.responsaveisVinculados||'Sem responsável cadastrado')}</td><td>${c.anterior===null?'Sem mês anterior':moeda(c.anterior)}</td><td>${moeda(c.atual)}</td><td>${c.variacaoValor===null?'—':moeda(c.variacaoValor)}</td><td>${c.reducaoPercentual===null?'Sem base percentual':percentual(c.reducaoPercentual)}</td><td>${escapar(c.status)}</td></tr>`;}).join('');
 const serie=imp.registros.flatMap(r=>(r.prevencaoSerieMensal||[]).map((m,i,a)=>{const anterior=a.find(x=>x.competencia===competenciaAnterior(m.competencia)),c=calcularPrevencaoCasa(anterior?.valor,m.valor);return `<tr><td>${escapar(r.unidade)}</td><td>${escapar(m.competencia)}</td><td>${moeda(m.valor)}</td><td>${c.reducaoPercentual===null?'—':percentual(c.reducaoPercentual)}</td><td>${escapar(c.status)}</td></tr>`;})).join('');
 alvo.innerHTML='<h3>Prevenção à Obsolescência · evolução por casa</h3><p>Itens agrupados pelo mês da última compra (H), somando Valor Estoque (N) por Empresa (X). Confira o mês selecionado. Redução % = (valor anterior − atual) ÷ anterior × 100; negativo indica aumento. Este arquivo fornece a comparação entre meses.</p><div class="compras-table-wrap"><table class="compras-table"><thead><tr><th>Casa</th><th>Responsáveis</th><th>Mês anterior</th><th>Mês selecionado</th><th>Variação R$ (atual − anterior)</th><th>Redução %</th><th>Evolução</th></tr></thead><tbody>'+linhas+'</tbody></table></div><details><summary>Conferir histórico mensal de todas as casas</summary><div class="compras-table-wrap"><table class="compras-table"><thead><tr><th>Casa</th><th>Mês da última compra</th><th>Valor Estoque</th><th>Redução %</th><th>Evolução</th></tr></thead><tbody>'+serie+'</tbody></table></div></details>';return;
 }
 const anteriores=tipo==='obsolescencia'?state.indicadores.filter(r=>r.competencia===competenciaAnterior(imp.competencia)):[];
 const preservados=tipo==='os'?state.indicadores.filter(r=>r.competencia===imp.competencia&&(r.controleOs!=null||r.totalOs!=null)&&escopoOsCompras([r])!==escopoOsCompras(imp.registros)):[];
 const calculos=pessoas.map(p=>({p,r:calcularApuracaoResponsavel(p,imp.competencia,[...anteriores,...preservados,...imp.registros])}));
 const titulos={disponibilidade:'Prévia da disponibilidade A/B',obsolescencia:'Prévia da redução dos obsoletos',os:'Prévia de O.S. por colaborador'};
 const cab=tipo==='disponibilidade'?['Colaborador','Casas encontradas / cadastradas','Curva A','Curva B','Bônus A/B']:tipo==='obsolescencia'?['Colaborador','Casas com comparação','Casas que reduziram','Bônus de prevenção à obsolescência']:['Colaborador','Filiais informadas','Média aguardando Compras','Bônus de O.S.'];
 alvo.innerHTML=`<h3>${titulos[tipo]}</h3><p>Conferência do arquivo para ${escapar(competenciaBr(imp.competencia))}. Valores previstos, ainda não salvos.${state.responsaveis.length?'':' Base online não carregada: esta prévia usa a base padrão aprovada; confira os vínculos antes de salvar.'}${tipo==='obsolescencia'?' Usa o histórico do mês anterior; sem comparação, não bonifica.':''}${tipo==='os'?' A média considera somente as casas informadas; casas sem arquivo não bloqueiam o bônus.':''}</p><div class="compras-table-wrap"><table class="compras-table"><thead><tr>${cab.map(c=>`<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${calculos.map(({p,r})=>`<tr><td><strong>${escapar(p.nome)}</strong></td>${tipo==='disponibilidade'?`<td>${r.quantidadeUnidades} / ${p.unidades.length}</td><td>${moeda(r.bonusA)}</td><td>${moeda(r.bonusB)}</td><td><strong>${moeda(r.bonusA+r.bonusB)}</strong></td>`:tipo==='obsolescencia'?`<td>${r.detalhesUnidades.filter(c=>c.obsolescenciaAtual!=null&&c.obsolescenciaAnterior!=null).length} / ${p.unidades.length}</td><td>${r.detalhesUnidades.filter(c=>c.reducaoObsolescencia>0).length}</td><td><strong>${moeda(r.bonusObsolescencia)}</strong></td>`:`<td>${r.osFiliaisInformadas} / ${r.osFiliaisEsperadas}${r.osFiliaisInformadas>0?' · calculado com os dados disponíveis':' · sem dados'}</td><td>${percentual(r.controleOs)}</td><td><strong>${moeda(r.bonusOs)}</strong></td>`}</tr>`).join('')}</tbody></table></div>`;
}

function atualizarImportacaoVisual(){
 const imp=state.importacao,carregado=!!imp.arquivo,ocupado=!!imp.processando||!!imp.lendoPlanilhas||lendoImagensABC;
 const nomes={auto:'Identificação automática',consolidado:'Arquivo consolidado',disponibilidade:'Disponibilidade A/B',obsolescencia:'Prevenção à Obsolescência',os:'O.S. aguardando Compras',cobertura:'Cobertura de estoque'};
 $('[data-cmp-import-review]').hidden=!carregado;
 $('[data-cmp-import-os]').hidden=!(carregado&&imp.registros.some(r=>r.tipoImportacao==='os'));
 $('#comprasImportArquivo').disabled=ocupado;
 $$('[data-cmp-import-tipo]').forEach(botao=>{
  const tipo=botao.dataset.cmpImportTipo,ativo=imp.tipo===tipo;
  botao.setAttribute('aria-pressed',String(ativo));botao.disabled=carregado||ocupado;
  const lancado=state.importacoes.some(x=>x.competencia===imp.competencia&&(x.tipoEfetivo||x.tipo)===tipo);
  const selo=botao.querySelector('[data-cmp-import-estado]');selo.textContent=lancado?'Já lançado neste mês':'Pendente de envio';selo.classList.toggle('cmp-import-state-done',lancado);
 });
 $('[data-cmp-import-deteccao]').textContent=carregado?`${nomes[imp.tipo]||'Indicador'} reconhecido. Para trocar de indicador, descarte a seleção atual.`:imp.tipo==='auto'?'Identificação automática ativada: escolha um indicador ou envie o arquivo diretamente.':`${nomes[imp.tipo]} selecionado. A estrutura do arquivo também será conferida.`;
 $('[data-cmp-import-contexto]').textContent=`${nomes[imp.tipo]||'Indicador'} · ${competenciaBr(imp.competencia)}${imp.aba?' · Aba '+imp.aba:''}`;
 $('[data-cmp-import-status]').textContent=imp.lendoPlanilhas?'Lendo planilhas de O.S.…':ocupado?'Salvando no banco…':imp.erros.length?'Corrija os erros para continuar':'Prévia · ainda não salva';
 $('[data-cmp-import-chamada]').textContent=imp.planilhasOs?.length?'Adicionar planilhas de O.S. ao conjunto':carregado?'Selecionar outro arquivo':'Arraste suas planilhas ou clique para selecionar';
 $('[data-cmp-import-confirmacao]').textContent=imp.erros.length?'A importação está bloqueada até corrigir os erros.':`Ao confirmar, ${imp.registros.length} registros serão aplicados a ${competenciaBr(imp.competencia)}. ${imp.tipo==='os'?'Somente as casas presentes nas planilhas serão atualizadas; outras casas, redes e indicadores serão mantidos.':'O mesmo indicador deste mês será substituído; os demais meses e indicadores serão preservados.'}`;
 $('#btnLimparImportacaoCompras').disabled=ocupado;
 $('#comprasImportCompetencia').disabled=ocupado;
 $('#comprasImportTipo').disabled=ocupado;
 $('#comprasImportAba').disabled=ocupado||!imp.workbook;
}
function configurarImportacaoVisual(){
 $$('[data-cmp-import-tipo]').forEach(botao=>botao.onclick=()=>{state.importacao.tipo=botao.dataset.cmpImportTipo;$('#comprasImportTipo').value=state.importacao.tipo;renderizarImportacao();});
 const zona=$('#compras-importacao .cmp-import-drop'),input=$('#comprasImportArquivo');
 zona.onkeydown=evento=>{if((evento.key==='Enter'||evento.key===' ')&&!input.disabled&&!state.importacao.processando){evento.preventDefault();input.click();}};
 zona.ondragover=evento=>{evento.preventDefault();if(!input.disabled&&!state.importacao.processando)zona.classList.add('cmp-drag-over');};
 zona.ondragleave=()=>zona.classList.remove('cmp-drag-over');
 zona.ondrop=evento=>{evento.preventDefault();zona.classList.remove('cmp-drag-over');if(input.disabled||state.importacao.processando)return;const arquivos=evento.dataTransfer?.files;if(arquivos?.length){input.files=arquivos;input.dispatchEvent(new Event('change',{bubbles:true}));}};
}

function renderizarImportacao() {
  renderizarRankingOsCompras();
  const importacao =
    state.importacao;

  const nome =
    $("#comprasImportNome");

  if (!nome) return;
  atualizarImportacaoVisual();
  $("#comprasReverPrints").hidden = !imagensABC.length;
  $("#comprasReverPrints").onclick = conferirImagensABC;

  nome.textContent =
    importacao.arquivo?.name ||
    "Nenhum";

  $("#comprasImportValidos")
    .textContent =
      importacao.registros.length;

  $("#comprasImportErros")
    .textContent =
      importacao.erros.length;

  $("#comprasImportAvisos")
    .textContent =
      importacao.avisos.length;

  const tipo=importacao.registros[0]?.tipoImportacao||importacao.tipo;
  const campos=tipo==='disponibilidade'?['unidade','responsaveisVinculados','disponibilidadeA','disponibilidadeB']:tipo==='obsolescencia'?(importacao.registros.some(r=>r.prevencaoOrigem)?['unidade','responsaveisVinculados','prevencaoValorAnterior','prevencaoValorAtual','prevencaoItensAtual']:['unidade','indiceObsolescencia','valorObsoleto365']):tipo==='cobertura'?['unidade','coberturaAnteriorFonte','coberturaEstoque','origemCobertura']:tipo==='os'?['unidade','arquivoOrigem','totalOs','aguardandoCompras','controleOs']:['unidade','responsaveisVinculados','disponibilidadeA','disponibilidadeB','indiceObsolescencia','controleOs'];
  const titulos={arquivoOrigem:'Arquivo de origem',prevencaoValorAnterior:'Valor do mês anterior',prevencaoValorAtual:'Valor do mês selecionado',prevencaoItensAtual:'Itens do mês',coberturaAnteriorFonte:'Cobertura mês anterior',coberturaEstoque:'Cobertura mês atual',origemCobertura:'Origem / colunas',unidade:'Casa / filial',responsaveisVinculados:'Colaboradores vinculados',disponibilidadeA:'Curva A',disponibilidadeB:'Curva B',indiceObsolescencia:'Obsoletos > 365 dias',valorObsoleto365:'Valor obsoleto',totalOs:'O.S. abertas',aguardandoCompras:'Aguardando Compras',controleOs:'% aguardando Compras'};

  $("#comprasImportPreview")
    .innerHTML =
      importacao.registros.length
        ? `
          <table class="compras-table">
            <thead>
              <tr>
                ${
                  campos.map(campo =>
                    `<th scope="col">${escapar(titulos[campo]||campo)}</th>`
                  ).join("")
                }
              </tr>
            </thead>

            <tbody>
              ${
                importacao.registros
                  .map(item => `
                    <tr>
                      ${
                        campos.map(campo => `
                          <td>
                            ${
                              [
                                "disponibilidadeA",
                                "disponibilidadeB",
                                                                                        "indiceObsolescencia",
                                "controleOs"
                              ].includes(campo)
                                ? percentual(item[campo])
                                : ['valorObsoleto365','prevencaoValorAnterior','prevencaoValorAtual'].includes(campo)?(item[campo]==null?'Sem mês anterior':moeda(item[campo])):['coberturaEstoque','coberturaAnteriorFonte'].includes(campo)?formatarCobertura(item[campo]):escapar(item[campo])
                            }
                          </td>
                        `).join("")
                      }
                    </tr>
                  `)
                  .join("")
              }
            </tbody>
          </table>
        `
        : `
          <div class="compras-empty">
            Selecione um arquivo para visualizar os dados.
          </div>
        `;

  renderizarPreviaResponsaveisCompras();

  const erros=importacao.erros,avisos=importacao.avisos;
  $('#comprasImportValidacao').innerHTML=erros.length?`<div class="compras-error" role="alert"><strong>Precisamos corrigir ${erros.length} ${erros.length===1?'problema':'problemas'} antes de salvar</strong><ul>${erros.map(x=>`<li>${escapar(x)}</li>`).join('')}</ul></div>`:importacao.arquivo&&importacao.registros.length?'<p class="cmp-import-ready">Leitura concluída. Confira os dados antes de confirmar.</p>':'';
  if(avisos.length)$('#comprasImportValidacao').innerHTML+=`<details class="cmp-import-notes"><summary>Orientações e avisos da leitura (${avisos.length})</summary><ul>${avisos.map(x=>`<li>${escapar(x)}</li>`).join('')}</ul></details>`;

  const confirmar =
    $("#btnConfirmarImportacaoCompras");

  confirmar.disabled =
    lendoImagensABC || importacao.lendoPlanilhas || importacao.processando ||
    importacao.erros.length > 0 ||
    importacao.registros.length === 0;

  confirmar.textContent =
    importacao.processando
      ? "Importando..."
      : "Salvar e atualizar apuração";
}

function renderizarCompetencias() {
  if ($("#comprasPoliticasConteudo")) $("#comprasPoliticasConteudo").innerHTML = htmlConteudoPoliticas();
  $$(".compras-competencia-input")
    .forEach(input => {
      input.value =
        state.competencia;
    });

  if ($("#comprasImportCompetencia")) {
    $("#comprasImportCompetencia")
      .value =
        state.importacao.competencia;
  }

  $$(".compras-export-filter")
    .forEach(select => {
      select.value =
        state.exportacaoFiltro;
    });
}

async function renderizarTudo() {
  recalcularApuracao();
  renderizarCompetencias();
  renderizarDashboard();
  renderizarApuracao();
  renderizarAcompanhamentoObsolescencia();
  renderizarResponsaveis();
  renderizarImportacao();
  renderizarStatusNuvemCompras();
}


/* ==========================================================================
   MODAL DE AJUSTE DA APURAÇÃO
========================================================================== */

function garantirModalApuracao() {
  if ($("#comprasApuracaoModal")) {
    return;
  }

  document.body.insertAdjacentHTML(
    "beforeend",
    `
    <dialog
      id="comprasApuracaoModal"
      class="compras-modal"
    >
      <form method="dialog">
        <header class="compras-modal-header">
          <div>
            <small>CORREÇÃO MANUAL</small>
            <h3 id="comprasApuracaoModalTitulo">
              Editar apuração
            </h3>
          </div>

          <button
            type="button"
            id="comprasApuracaoModalFechar"
            class="compras-modal-close"
          >
            ×
          </button>
        </header>

        <div class="compras-modal-body">
          <input
            type="hidden"
            id="comprasApuracaoResponsavelId"
          >

          <div class="compras-form-grid">
            <label class="compras-field">
              <span>Bônus Curva A</span>
              <input
                type="number"
                min="0"
                step="0.01"
                id="comprasAjusteBonusA"
              >
            </label>

            <label class="compras-field">
              <span>Bônus Curva B</span>
              <input
                type="number"
                min="0"
                step="0.01"
                id="comprasAjusteBonusB"
              >
            </label>

            <label class="compras-field">
              <span>Prevenção à Obsolescência · teto R$ 300,00</span>
              <input
                type="number"
                min="0"
                step="0.01"
                max="300"
                id="comprasAjusteBonusObsolescencia"
              >
            </label>

            <label class="compras-field">
              <span>Bônus Controle O.S.</span>
              <input
                type="number"
                min="0"
                step="0.01"
                id="comprasAjusteBonusOs"
              >
            </label>

            <label class="compras-field">
              <span>Status</span>
              <select id="comprasAjusteStatus">
                <option value="AJUSTADO">AJUSTADO</option>
                <option value="COMPLETO">COMPLETO</option>
                <option value="PARCIAL">PARCIAL</option>
                <option value="NÃO ATINGIU">NÃO ATINGIU</option>
              </select>
            </label>
          </div>

          <label
            class="compras-field"
            style="margin-top:11px"
          >
            <span>Motivo da correção</span>
            <textarea
              id="comprasAjusteObservacao"
              placeholder="Explique por que a apuração foi corrigida."
            ></textarea>
          </label>
        </div>

        <footer class="compras-modal-footer">
          <button
            type="button"
            id="comprasApuracaoModalCancelar"
            class="compras-btn compras-btn-light"
          >
            Cancelar
          </button>

          <button
            type="button"
            id="comprasApuracaoModalSalvar"
            class="compras-btn compras-btn-primary"
          >
            Salvar correção
          </button>
        </footer>
      </form>
    </dialog>
    `
  );

  $("#comprasApuracaoModalFechar")
    .onclick =
      fecharModalApuracao;

  $("#comprasApuracaoModalCancelar")
    .onclick =
      fecharModalApuracao;

  $("#comprasApuracaoModalSalvar")
    .onclick =
      salvarModalApuracao;
}

function abrirModalApuracao(
  apuracao
) {
  garantirModalApuracao();

  $("#comprasApuracaoResponsavelId")
    .value =
      apuracao.responsavelId;

  $("#comprasApuracaoModalTitulo")
    .textContent =
      `Editar apuração — ${apuracao.nome}`;

  $("#comprasAjusteBonusA")
    .value =
      Number(apuracao.bonusA || 0);

  $("#comprasAjusteBonusB")
    .value =
      Number(apuracao.bonusB || 0);

  $("#comprasAjusteBonusObsolescencia")
    .value =
      Number(
        apuracao.bonusObsolescencia || 0
      );

  $("#comprasAjusteBonusOs")
    .value =
      Number(apuracao.bonusOs || 0);

  $("#comprasAjusteStatus")
    .value =
      apuracao.status === "AJUSTADO"
        ? "AJUSTADO"
        : apuracao.status;

  $("#comprasAjusteObservacao")
    .value =
      apuracao.observacaoAjuste || "";

  $("#comprasApuracaoModal")
    .showModal();
}

function fecharModalApuracao() {
  $("#comprasApuracaoModal")
    ?.close();
}

async function salvarModalApuracao() {
  const responsavelId =
    texto(
      $("#comprasApuracaoResponsavelId")
        .value
    );

  const apuracao =
    state.apuracao.find(item =>
      item.responsavelId ===
        responsavelId
    );

  if (!apuracao) {
    await alerta(
      "A apuração selecionada não foi encontrada."
    );

    return;
  }

  const valorPrevencao=numero($("#comprasAjusteBonusObsolescencia").value);
  if(!Number.isFinite(valorPrevencao)||valorPrevencao<0||valorPrevencao>300){await alerta("A Prevenção à Obsolescência deve ficar entre R$ 0,00 e R$ 300,00 por colaborador.");return;}
  await salvarAjusteApuracao({
    competencia:
      state.competencia,
    responsavelId,
    nome:
      apuracao.nome,
    bonusA:
      numero(
        $("#comprasAjusteBonusA")
          .value
      ),
    bonusB:
      numero(
        $("#comprasAjusteBonusB")
          .value
      ),
    bonusObsolescencia: limitarPrevencao(numero($("#comprasAjusteBonusObsolescencia").value)),
    bonusOs:
      numero(
        $("#comprasAjusteBonusOs")
          .value
      ),
    status:
      $("#comprasAjusteStatus")
        .value,
    observacao:
      texto(
        $("#comprasAjusteObservacao")
          .value
      ),
    excluida:
      false
  });

  fecharModalApuracao();

  await carregarDados();

  toast(
    "Apuração corrigida com sucesso."
  );
}

/* ==========================================================================
   MODAL RESPONSÁVEL
========================================================================== */

function garantirModalResponsavel() {
  if ($("#comprasResponsavelModal")) {
    return;
  }

  document.body.insertAdjacentHTML(
    "beforeend",
    `
    <dialog
      id="comprasResponsavelModal"
      class="compras-modal"
    >
      <form method="dialog">
        <header class="compras-modal-header">
          <div>
            <small>BASE DE RESPONSÁVEIS</small>
            <h3 id="comprasResponsavelTitulo">
              Novo responsável
            </h3>
          </div>

          <button
            type="button"
            id="comprasResponsavelFechar"
            class="compras-modal-close"
          >
            ×
          </button>
        </header>

        <div class="compras-modal-body">
          <input
            type="hidden"
            id="comprasResponsavelId"
          >

          <div class="compras-form-grid">
            <label class="compras-field">
              <span>Nome</span>
              <input
                type="text"
                id="comprasResponsavelNome"
                required
              >
            </label>

            <label class="compras-field">
              <span>Cargo e política</span><select id="comprasResponsavelPolitica"><option value="analista">Analista de Compras</option><option value="assistente">Assistente de Compras</option><option value="senior">Analista Sênior · média × 1,30</option><option value="supervisor">Supervisor · média × 3</option></select></label><label class="compras-field"><span>Status</span>
              <select id="comprasResponsavelAtivo">
                <option value="true">Ativo</option>
                <option value="false">Inativo</option>
              </select>
            </label>
          </div>

          <label
            class="compras-field"
            style="margin-top:11px"
          >
            <span>Regiões, separadas por vírgula</span>
            <input
              type="text"
              id="comprasResponsavelRegioes"
              placeholder="MT, RO"
            >
          </label>

          <div class="compras-field" style="margin-top:11px">
            <span id="comprasCasasLabel">Casas atendidas</span>
            <input type="hidden" id="comprasResponsavelUnidades">
            <div id="comprasCasasSeletor"></div>
          </div>
        </div>

        <footer class="compras-modal-footer">
          <button
            type="button"
            id="comprasResponsavelCancelar"
            class="compras-btn compras-btn-light"
          >
            Cancelar
          </button>

          <button
            type="button"
            id="comprasResponsavelSalvar"
            class="compras-btn compras-btn-primary"
          >
            Salvar
          </button>
        </footer>
      </form>
    </dialog>
    `
  );

  $("#comprasResponsavelFechar")
    .onclick =
      fecharModalResponsavel;

  $("#comprasResponsavelCancelar")
    .onclick =
      fecharModalResponsavel;

  $("#comprasResponsavelSalvar")
    .onclick =
      salvarModalResponsavel;
}

// A seleção fica no formulário até Salvar; cancelar não altera a base online.
function renderSeletorCasasCompras(unidades) {
  const selecionadas=new Set(unidades.map(u=>normalizar(casaEquipeCompras({unidade:u})?.unidade || u)));
  const grupos=[
    {nome:"Diesel",casas:CASAS_EQUIPE_COMPRAS.filter(c=>c.categoria==='diesel').map(c=>c.unidade)},
    {nome:"Fiat",casas:CASAS_EQUIPE_COMPRAS.filter(c=>c.categoria==='fiat').map(c=>c.unidade)},
    {nome:"Jeep RAM",casas:CASAS_EQUIPE_COMPRAS.filter(c=>c.categoria==='jeep').map(c=>c.unidade)}
  ];
  const conhecidas=new Set(grupos.flatMap(g=>g.casas).map(normalizar));
  const extras=[...new Set(unidades.filter(u=>!conhecidas.has(normalizar(casaEquipeCompras({unidade:u})?.unidade || u))))];
  if(extras.length)grupos.push({nome:"Outras casas já cadastradas",casas:extras});
  const root=$("#comprasCasasSeletor");
  root.innerHTML=`<details class="compras-casas-picker"><summary aria-labelledby="comprasCasasLabel comprasCasasContador"><span id="comprasCasasContador"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
    <div class="compras-casas-dropdown"><input type="search" class="compras-casas-busca" placeholder="Buscar casa…" aria-label="Buscar casas">
    <div class="compras-casas-acoes"><button type="button" data-casas-todas>Marcar visíveis</button><button type="button" data-casas-limpar>Limpar seleção</button></div>
    <div class="compras-casas-lista">${grupos.map(g=>`<fieldset><legend>${escapar(g.nome)}</legend>${g.casas.map(c=>`<label class="compras-casa-opcao"><input type="checkbox" value="${escapar(c)}" ${selecionadas.has(normalizar(c))?'checked':''}><span>${escapar(c)}</span></label>`).join('')}</fieldset>`).join('')}<p class="compras-casas-vazio" hidden>Nenhuma casa encontrada.</p></div>
    <p class="compras-casas-ajuda">A alteração será aplicada ao clicar em Salvar.</p></div></details>`;
  const boxes=[...root.querySelectorAll('input[type=checkbox]')];
  function sincronizar(){const marcadas=boxes.filter(b=>b.checked);$("#comprasResponsavelUnidades").value=marcadas.map(b=>b.value).join(', ');$("#comprasCasasContador").textContent=marcadas.length?marcadas.length+' casa'+(marcadas.length===1?' selecionada':'s selecionadas'):'Selecionar casas';}
  boxes.forEach(box=>box.onchange=sincronizar);
  root.querySelector('[data-casas-todas]').onclick=()=>{boxes.filter(b=>!b.closest('label').hidden).forEach(b=>b.checked=true);sincronizar();};
  root.querySelector('[data-casas-limpar]').onclick=()=>{boxes.forEach(b=>b.checked=false);sincronizar();};
  root.querySelector('input[type=search]').oninput=e=>{const termo=normalizar(e.target.value);boxes.forEach(b=>b.closest('label').hidden=!normalizar(b.value).includes(termo));root.querySelectorAll('fieldset').forEach(g=>g.hidden=![...g.querySelectorAll('label')].some(l=>!l.hidden));root.querySelector('.compras-casas-vazio').hidden=boxes.some(b=>!b.closest('label').hidden);};
  root.querySelector('details').onkeydown=e=>{if(e.key==='Escape'&&e.currentTarget.open){e.preventDefault();e.stopPropagation();e.currentTarget.open=false;e.currentTarget.querySelector('summary').focus();}};
  sincronizar();
}

function abrirModalResponsavel(
  responsavel = null
) {
  garantirModalResponsavel();

  $("#comprasResponsavelTitulo")
    .textContent =
      responsavel
        ? "Editar responsável"
        : "Novo responsável";

  $("#comprasResponsavelId")
    .value =
      responsavel?.id || "";

  $("#comprasResponsavelNome")
    .value =
      responsavel?.nome || "";

  $("#comprasResponsavelPolitica").value = ["assistente","senior","supervisor"].includes(responsavel?.politica)?responsavel.politica:"analista";

  $("#comprasResponsavelAtivo")
    .value =
      responsavel?.ativo === false
        ? "false"
        : "true";

  $("#comprasResponsavelRegioes")
    .value =
      (responsavel?.regioes || [])
        .join(", ");

  renderSeletorCasasCompras(responsavel?.unidades || []);

  $("#comprasResponsavelModal")
    .showModal();
}

function fecharModalResponsavel() {
  $("#comprasResponsavelModal")
    ?.close();
}

function listaSeparada(valor) {
  return texto(valor)
    .split(",")
    .map(item =>
      normalizar(item)
    )
    .filter(Boolean);
}

async function salvarModalResponsavel() {
  const botaoSalvar =
    $("#comprasResponsavelSalvar");

  if (botaoSalvar?.disabled) {
    return;
  }

  const nome =
    texto(
      $("#comprasResponsavelNome")
        .value
    );

  if (!nome) {
    await alerta(
      "Informe o nome do responsável."
    );

    return;
  }

  const idAtual =
    texto(
      $("#comprasResponsavelId")
        .value
    );

  const responsavelAnterior =
    state.responsaveis.find(item =>
      item.id === idAtual
    );

  const regioes =
    listaSeparada(
      $("#comprasResponsavelRegioes")
        .value
    );

  const unidades =
    listaSeparada(
      $("#comprasResponsavelUnidades")
        .value
    );

  const responsavel = {
    ...(
      responsavelAnterior ||
      {}
    ),
    id:
      idAtual ||
      slug(nome),
    nome,
    politica: $("#comprasResponsavelPolitica").value,
    cargo: ({analista:"Analista de Compras",assistente:"Assistente de Compras",senior:"Analista Sênior de Compras",supervisor:"Supervisor de Compras"})[$("#comprasResponsavelPolitica").value],
    escopoRestrito: true,
    regioes: fatorLideranca({politica:$("#comprasResponsavelPolitica").value})?[]:regioes,
    unidades: fatorLideranca({politica:$("#comprasResponsavelPolitica").value})?[]:unidades,
    ativo:
      $("#comprasResponsavelAtivo")
        .value === "true"
  };

  try {
    if (botaoSalvar) {
      botaoSalvar.disabled =
        true;

      botaoSalvar.textContent =
        "Salvando...";
    }

    const salvo =
      await salvarResponsavel(
        responsavel
      );

    /*
    Confere os arrays retornados pelo Firestore antes de fechar.
    */
    const regioesSalvas =
      (salvo.regioes || [])
        .map(normalizar);

    const unidadesSalvas =
      (salvo.unidades || [])
        .map(normalizar);

    const regioesCorretas =
      JSON.stringify(regioesSalvas) ===
      JSON.stringify(regioes);

    const unidadesCorretas =
      JSON.stringify(unidadesSalvas) ===
      JSON.stringify(unidades);

    if (
      !regioesCorretas ||
      !unidadesCorretas
    ) {
      throw new Error(
        "O Supabase respondeu, mas as atribuições salvas não correspondem ao que foi informado."
      );
    }

    fecharModalResponsavel();

    recalcularApuracao();
    await renderizarTudo();

    toast(
      "Atribuições atualizadas com sucesso."
    );
  } catch (erro) {
    console.error(
      "[CAMPANHA COMPRAS] Erro ao editar responsável:",
      erro
    );

    await alerta(
      erro.message ||
      "Não foi possível atualizar as atribuições."
    );
  } finally {
    if (botaoSalvar) {
      botaoSalvar.disabled =
        false;

      botaoSalvar.textContent =
        "Salvar";
    }
  }
}

/* ==========================================================================
   EXPORTAÇÃO
========================================================================== */

function obterApuracaoParaExportacao() {
  const dados =
    state.exportacaoFiltro ===
      "atingiram"
      ? state.apuracao.filter(item =>
          Number(item.bonusTotal || 0) > 0
        )
      : [...state.apuracao];

  return $("#compras-apuracao.active") ? filtrarApuracaoVisual(dados) : dados;
}

function linhaApuracaoExportacao(
  item
) {
  return {
    Competencia:
      item.competencia,
    Colaborador:
      item.nome,
    Cargo: item.cargo,
    Bonus_Lideranca: item.bonusLideranca||0,
    Media_Base_Lideranca: item.mediaBase,
    Multiplicador_Lideranca: item.multiplicador,
    Soma_Base_Lideranca: item.somaBase,
    Politica: item.politica,
    Unidades:
      item.unidadesAvaliadas.join(", "),
    Casas_Cadastradas_Rateio: item.quantidadeCasasRateio,
    Casas_Atingiram_A:
      item.casasAtingiramA,
    Atingiu_A:
      item.atingiuA
        ? "SIM"
        : "NÃO",
    Bonus_A:
      item.bonusA,
    Casas_Atingiram_B:
      item.casasAtingiramB,
    Atingiu_B:
      item.atingiuB
        ? "SIM"
        : "NÃO",
    Bonus_B:
      item.bonusB,
    Prevencao_Modelo: item.detalhesUnidades.some(c=>c.prevencao)?"Mês da última compra H / Valor Estoque N":"Legado percentual",
    Prevencao_Valor_Total_Atual: item.detalhesUnidades.some(c=>c.prevencao)?somar(item.detalhesUnidades.map(c=>c.prevencao?.atual||0)):null,
    Prevencao_Valor_Total_Anterior: item.detalhesUnidades.some(c=>c.prevencao)&&item.detalhesUnidades.every(c=>c.prevencao?.anterior!=null)?somar(item.detalhesUnidades.map(c=>c.prevencao.anterior)):null,
    Obsolescencia_Atual_Legado_Percentual:
      item.detalhesUnidades.some(c=>c.prevencao)?null:item.obsolescenciaAtual,
    Obsolescencia_Anterior_Legado_Percentual:
      item.detalhesUnidades.some(c=>c.prevencao)?null:item.obsolescenciaAnterior,
    Diferenca_Obsolescencia:
      item.diferencaObsolescencia,
    Reduziu_Obsolescencia:
      item.reduziuObsolescencia
        ? "SIM"
        : "NÃO",
    Bonus_Obsolescencia:
      item.bonusObsolescencia,
    Media_OS_Aguardando_Compras:
      item.controleOs,
    Filiais_OS_Informadas:item.osFiliaisInformadas,
    Filiais_OS_Esperadas:item.osFiliaisEsperadas,
    Cobertura_OS_Completa:item.osCompleto?'SIM':'NÃO',
    Atingiu_OS:
      item.atingiuOs
        ? "SIM"
        : "NÃO",
    Bonus_OS:
      item.bonusOs,
    Indicadores_Atingidos:
      item.indicadoresAtingidos,
    Bonus_Cobertura: item.bonusCobertura,
    Status_Reducao_Cobertura: item.statusCobertura,
    Carro_Parado_Aplicavel: item.carroParado?.aplicavel?"DIESEL":"NÃO APLICÁVEL",
    Carro_Parado_Casas_Penalizadas: item.carroParado?.penalizadas||0,
    Carro_Parado_Rateio: (item.carroParado?.detalhes||[]).map(c=>c.unidade+": "+(c.percentual??"pendente")+"% | parcela "+c.parcela+" | desconto "+c.penalidade).join("; "),
    Carro_Parado_Media_Informativa: item.carroParado?.media??null,
    Carro_Parado_Filiais: (item.carroParado?.informadas??0)+"/"+(item.carroParado?.esperadas??0),
    Desconto_Carro_Parado: item.descontoCarroParadoAplicado||0,
    Bonus_Antes_Carro_Parado: item.bonusAntesCarroParado??item.bonusTotal,
    Prevencao_Evolucao_Por_Casa: (item.detalhesUnidades||[]).filter(c=>c.prevencao).map(c=>c.unidade+' | anterior '+c.prevencao.anterior+' | atual '+c.prevencao.atual+' | redução % '+(c.prevencao.reducaoPercentual??'sem base')+' | '+c.prevencao.status).join('; '),
    Bonus_Total:
      item.bonusTotal,
    Status:
      item.status,
    Detalhamento_Disponibilidade_AB:
      (item.detalhesCasasDisponibilidade || [])
        .map(nucleo => [
          `Núcleo ${nucleo.nucleo}`,
          `Casa ${nucleo.unidade}`,
          `Curva A ${percentual(nucleo.disponibilidadeA)} (${nucleo.atingiuA ? "ATINGIU" : "NÃO ATINGIU"})`,
          `Curva B ${percentual(nucleo.disponibilidadeB)} (${nucleo.atingiuB ? "ATINGIU" : "NÃO ATINGIU"})`,
          `Parcela A ${moeda(nucleo.parcelaA)}`,
          `Parcela B ${moeda(nucleo.parcelaB)}`,
          `Bônus A ${moeda(nucleo.bonusA)}`,
          `Bônus B ${moeda(nucleo.bonusB)}`,
          `Bônus da casa ${moeda(nucleo.bonusDisponibilidade)}`
        ].join(" | "))
        .join(" ; "),
    Detalhamento_Obsolescencia:
      item.detalhesUnidades
        .map(unidade => [
          unidade.unidade,
          `Prevenção à Obsolescência anterior ${unidade.prevencao?moeda(unidade.prevencao.anterior):percentual(unidade.obsolescenciaAnterior)}`,
          `Prevenção à Obsolescência atual ${unidade.prevencao?moeda(unidade.prevencao.atual):percentual(unidade.obsolescenciaAtual)}`,
          `Redução ${unidade.prevencao?(unidade.prevencao.reducaoPercentual==null?"Sem base percentual":percentual(unidade.prevencao.reducaoPercentual)):percentual(unidade.reducaoObsolescencia)}`,
          `Parcela prevenção à obsolescência ${moeda(unidade.parcelaObsolescencia)}`,
          `Status ${unidade.statusObsolescencia}`,
          `Bônus prevenção à obsolescência ${moeda(unidade.bonusObsolescencia)}`
        ].join(" | "))
        .join(" ; ")
  };
}

function evidenciasDaCompetencia() {
  return state.importacoes
    .filter(item =>
      item.competencia ===
        state.competencia
    )
    .sort((a, b) =>
      texto(
        a.tipoEfetivo ||
        a.tipo
      ).localeCompare(
        texto(
          b.tipoEfetivo ||
          b.tipo
        ),
        "pt-BR"
      )
    );
}

function nomeAbaExcel(
  valor,
  indice
) {
  const base =
    texto(valor)
      .replace(/[\\/?*\[\]:]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 24) ||
    `EVIDENCIA ${indice + 1}`;

  return `${indice + 1}-${base}`
    .slice(0, 31);
}

function exportarApuracaoExcel() {
  if (!window.XLSX) {
    alerta(
      "A biblioteca XLSX não foi carregada."
    );

    return;
  }

  const apuracao =
    obterApuracaoParaExportacao();

  if (!apuracao.length) {
    alerta(
      "Nenhum responsável corresponde ao filtro selecionado."
    );

    return;
  }

  const livro =
    XLSX.utils.book_new();

  const dadosApuracao =
    apuracao.map(
      linhaApuracaoExportacao
    );

  const planilhaApuracao =
    XLSX.utils.json_to_sheet(
      dadosApuracao
    );

  XLSX.utils.book_append_sheet(
    livro,
    planilhaApuracao,
    "APURACAO COMPRAS"
  );

  const dadosOs=state.indicadores.filter(r=>r.competencia===state.competencia&&Array.isArray(r.osRankingJustificativas)&&apuracao.some(p=>{const responsavel=state.responsaveis.find(x=>x.id===p.responsavelId);return responsavel&&unidadeCorresponde(responsavel,r);}));
  if(dadosOs.length){
    XLSX.utils.book_append_sheet(livro,XLSX.utils.json_to_sheet(rankingMotivosOs(dadosOs).map(r=>({Posicao:r.posicao,Justificativa:r.motivo,Quantidade:r.quantidade,Percentual:r.percentual,Central_Compras:r.compras?'SIM':'NÃO'}))),'RANKING JUSTIFICATIVAS');
    XLSX.utils.book_append_sheet(livro,XLSX.utils.json_to_sheet(dadosOs.map(r=>({Filial:r.unidade,OS_Abertas:r.totalOs,Aguardando_Compras:r.aguardandoCompras,Percentual:r.controleOs}))),'OS POR FILIAL');
  }

  const coberturaPorCasa=apuracao.flatMap(p=>p.detalhesUnidades.map(c=>({Competencia:p.competencia,Colaborador:p.nome,Casa:c.unidade,Cobertura_Anterior:c.coberturaAnterior,Cobertura_Atual:c.coberturaAtual,Variacao:c.variacaoCobertura,Meta:c.metaCobertura,Regra:"Índice atual ≤ "+c.metaCobertura,Parcela:c.parcelaCobertura,Bonus:c.bonusCobertura,Status:c.statusCobertura,Origem:c.origemCobertura})));
  if(coberturaPorCasa.length)XLSX.utils.book_append_sheet(livro,XLSX.utils.json_to_sheet(coberturaPorCasa),'COBERTURA POR CASA');
  const obsPorCasa=apuracao.flatMap(item=>item.detalhesUnidades.map(casa=>({Competencia:item.competencia,Mes_Anterior:item.competenciaAnterior,Colaborador:item.nome,Casa:casa.unidade,Percentual_Anterior:casa.obsolescenciaAnterior,Percentual_Atual:casa.obsolescenciaAtual,Reducao_PP:casa.reducaoObsolescencia,Parcela:casa.parcelaObsolescencia,Bonus:casa.bonusObsolescencia,Status:casa.statusObsolescencia})));
  if(obsPorCasa.length)XLSX.utils.book_append_sheet(livro,XLSX.utils.json_to_sheet(obsPorCasa),'OBSOLESCENCIA POR CASA');

  const bonusPorCasa = apuracao.flatMap(item => item.detalhesCasasDisponibilidade.map(casa => ({
    Competencia:item.competencia, Colaborador:item.nome, Casa:casa.unidade, Nucleo:casa.nucleo,
    Casas_Cadastradas_Rateio:item.quantidadeCasasRateio, Parcela_A:casa.parcelaA, Parcela_B:casa.parcelaB,
    Curva_A:casa.disponibilidadeA, Atingiu_A:casa.atingiuA?'SIM':'NÃO', Bonus_A:casa.bonusA,
    Curva_B:casa.disponibilidadeB, Atingiu_B:casa.atingiuB?'SIM':'NÃO', Bonus_B:casa.bonusB,
    Bonus_ABC_Casa:casa.bonusDisponibilidade
  })));
  if(bonusPorCasa.length) XLSX.utils.book_append_sheet(livro,XLSX.utils.json_to_sheet(bonusPorCasa),'BONUS POR CASA');

  /*
  Cada planilha usada na importação é incluída como uma aba
  de evidência no mesmo arquivo Excel exportado.
  */
  evidenciasDaCompetencia()
    .forEach((evidencia, indice) => {
      const registros =
        Array.isArray(
          evidencia.registros
        )
          ? evidencia.registros
          : [];

      const dados =
        registros.length
          ? registros
          : [
              {
                Competencia:
                  evidencia.competencia,
                Tipo:
                  evidencia.tipoEfetivo ||
                  evidencia.tipo,
                Arquivo:
                  evidencia.arquivo ||
                  "—",
                Aba:
                  evidencia.aba ||
                  "—",
                Quantidade:
                  evidencia.quantidade ||
                  0,
                Observacao:
                  "Os dados completos desta evidência não estavam armazenados nesta versão."
              }
            ];

      const planilhaEvidencia =
        XLSX.utils.json_to_sheet(
          dados
        );

      XLSX.utils.book_append_sheet(
        livro,
        planilhaEvidencia,
        nomeAbaExcel(
          evidencia.tipoEfetivo ||
          evidencia.tipo ||
          "EVIDENCIA",
          indice
        )
      );
    });

  const sufixo =
    state.exportacaoFiltro ===
      "atingiram"
      ? "atingiram-meta"
      : "todos";

  XLSX.writeFile(
    livro,
    `campanha-compras-${state.competencia}-${sufixo}.xlsx`
  );

  toast(
    "Excel exportado com apuração e evidências."
  );
}

function htmlEvidenciasParaImpressao() {
  const evidencias =
    evidenciasDaCompetencia();

  if (!evidencias.length) {
    return `
      <section class="print-section">
        <h2>Evidências das importações</h2>
        <p class="print-empty">
          Nenhuma evidência registrada para esta competência.
        </p>
      </section>
    `;
  }

  return `
    <section class="print-section print-page-break">
      <h2>Evidências das importações</h2>

      ${
        evidencias.map(
          (evidencia, indice) => {
            const registros =
              Array.isArray(
                evidencia.registros
              )
                ? evidencia.registros
                : [];

            const colunas =
              registros.length
                ? Object.keys(
                    registros[0]
                  ).filter(chave =>
                    ![
                      "arquivoOrigem",
                      "linhaOrigem",
                      "tipoImportacao",
                      "aplicacaoGlobal"
                    ].includes(chave)
                  )
                : [];

            return `
              <article class="evidence-block">
                <h3>
                  Evidência ${indice + 1} —
                  ${escapar(
                    evidencia.tipoEfetivo ||
                    evidencia.tipo ||
                    "Importação"
                  )}
                </h3>

                <div class="evidence-meta">
                  <b>Arquivo:</b>
                  ${escapar(evidencia.arquivo || "—")}
                  &nbsp; | &nbsp;
                  <b>Aba:</b>
                  ${escapar(evidencia.aba || "—")}
                  &nbsp; | &nbsp;
                  <b>Registros:</b>
                  ${
                    registros.length ||
                    Number(
                      evidencia.quantidade ||
                      0
                    )
                  }
                </div>

                ${
                  registros.length
                    ? `
                      <table>
                        <thead>
                          <tr>
                            ${
                              colunas
                                .map(coluna =>
                                  `<th>${escapar(coluna)}</th>`
                                )
                                .join("")
                            }
                          </tr>
                        </thead>

                        <tbody>
                          ${
                            registros
                              .map(registro => `
                                <tr>
                                  ${
                                    colunas
                                      .map(coluna =>
                                        `<td>${escapar(
                                          registro[coluna] ??
                                          ""
                                        )}</td>`
                                      )
                                      .join("")
                                  }
                                </tr>
                              `)
                              .join("")
                          }
                        </tbody>
                      </table>
                    `
                    : `
                      <p class="print-empty">
                        Metadados da evidência preservados, mas os registros completos não estavam disponíveis.
                      </p>
                    `
                }
              </article>
            `;
          }
        ).join("")
      }
    </section>
  `;
}

function exportarApuracaoPdf() {
  const apuracao =
    obterApuracaoParaExportacao();

  if (!apuracao.length) {
    alerta(
      "Nenhum responsável corresponde ao filtro selecionado."
    );

    return;
  }

  const janela =
    window.open(
      "",
      "_blank",
      "width=1200,height=850"
    );

  if (!janela) {
    alerta(
      "O navegador bloqueou a janela de impressão. Autorize pop-ups para este site."
    );

    return;
  }

  const totalInvestido =
    somar(
      apuracao.map(item =>
        item.bonusTotal
      )
    );

  const filtroDescricao =
    state.exportacaoFiltro ===
      "atingiram"
      ? "Somente responsáveis que atingiram pelo menos uma meta"
      : "Todos os responsáveis";

  janela.document.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8">
        <title>
          Campanha Central de Compras —
          ${escapar(state.competencia)}
        </title>

        <style>
          *{
            box-sizing:border-box
          }

          body{
            margin:0;
            padding:24px;
            color:#132b3c;
            font-family:Arial,Helvetica,sans-serif;
            font-size:10px
          }

          .report-header{
            padding:22px;
            border-radius:14px;
            color:#fff;
            background:linear-gradient(135deg,#0b3154,#4d4517)
          }

          .report-header small{
            font-weight:bold;
            letter-spacing:.12em
          }

          .report-header h1{
            margin:7px 0 5px;
            font-size:24px
          }

          .report-header p{
            margin:0;
            color:#e6edf2
          }

          .summary{
            display:grid;
            grid-template-columns:repeat(3,1fr);
            gap:10px;
            margin:14px 0
          }

          .summary article{
            padding:12px;
            border:1px solid #dce6ec;
            border-radius:9px
          }

          .summary span{
            display:block;
            color:#647987;
            font-size:9px;
            text-transform:uppercase
          }

          .summary strong{
            display:block;
            margin-top:5px;
            font-size:16px
          }

          .print-section{
            margin-top:18px
          }

          h2{
            margin:0 0 9px;
            font-size:17px
          }

          h3{
            margin:0 0 7px;
            font-size:13px
          }

          table{
            width:100%;
            margin-bottom:14px;
            border-collapse:collapse;
            page-break-inside:auto
          }

          th,
          td{
            padding:6px;
            border:1px solid #cfdbe2;
            text-align:left;
            vertical-align:top
          }

          th{
            background:#eef3f6;
            font-size:8px;
            text-transform:uppercase
          }

          tr{
            page-break-inside:avoid
          }

          .money{
            white-space:nowrap;
            font-weight:bold
          }

          .evidence-block{
            margin:0 0 18px;
            padding:12px;
            border:1px solid #d5e1e7;
            border-radius:9px;
            page-break-inside:avoid
          }

          .evidence-meta{
            margin-bottom:9px;
            color:#526c7d
          }

          .print-empty{
            padding:14px;
            border:1px dashed #cbd8df;
            border-radius:8px;
            color:#657a88
          }

          .print-page-break{
            break-before:page;
            page-break-before:always
          }

          @page{
            size:landscape;
            margin:10mm
          }

          @media print{
            body{
              padding:0
            }
          }
        </style>
      </head>

      <body>
        <header class="report-header">
          <small>RELATÓRIO MENSAL</small>
          <h1>Campanha Central de Compras</h1>
          <p>
            Competência:
            ${escapar(competenciaBr(state.competencia))}
            · Filtro:
            ${escapar(filtroDescricao)}
          </p>
        </header>

        <section class="summary">
          <article>
            <span>Responsáveis exportados</span>
            <strong>${apuracao.length}</strong>
          </article>

          <article>
            <span>Total investido</span>
            <strong>${moeda(totalInvestido)}</strong>
          </article>

          <article>
            <span>Evidências anexadas</span>
            <strong>${evidenciasDaCompetencia().length}</strong>
          </article>
        </section>

        <section class="print-section">
          <h2>Apuração mensal</h2>

          <table>
            <thead>
              <tr>
                <th>Colaborador</th>
                <th>Casas vinculadas</th>
                <th>Metas</th>
                <th>Bônus A</th>
                <th>Bônus B</th>
                <th>Bônus Prevenção à Obsolescência</th>
                <th>Bônus O.S.</th>
                <th>Carro Parado / desconto</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              ${
                apuracao.map(item => `
                  <tr>
                    <td><b>${escapar(item.nome)}</b></td>
                    <td>
                      ${escapar(
                        item.unidadesAvaliadas.join(", ") ||
                        "—"
                      )}
                    </td>
                    <td>
                      ${item.indicadoresAtingidos}/
                      ${item.totalMetasPossiveis}
                    </td>
                    <td class="money">${moeda(item.bonusA)}</td>
                    <td class="money">${moeda(item.bonusB)}</td>
                    <td class="money">${moeda(item.bonusObsolescencia)}</td>
                    <td class="money">${moeda(item.bonusOs)}</td>
                    <td>${!item.carroParado?.aplicavel?"Não aplicável":(item.carroParado.penalizadas||0)+"/"+item.carroParado.esperadas+" casas acima de 30%"+(item.carroParado.completo?"":" · pendente")} · −${moeda(item.descontoCarroParadoAplicado||0)}</td><td class="money">${moeda(item.bonusTotal)}</td>
                    <td>${escapar(item.status)}</td>
                  </tr>
                `).join("")
              }
            </tbody>
          </table>
        </section>

        <section class="print-section">
          <h2>Disponibilidade A/B — bônus por casa</h2>
          <p>Cada casa é avaliada individualmente. A verba de cada curva, conforme cargo e competência, é dividida entre todas as casas cadastradas do colaborador. Cada casa recebe sua parcela se atingir A ≥ 95% ou B ≥ 90%, conforme a curva. Casas sem medição não geram bônus.</p>
          <table><thead><tr><th>Colaborador</th><th>Casa</th><th>Parcela A / B</th><th>Curva A</th><th>Bônus A</th><th>Curva B</th><th>Bônus B</th><th>Bônus A/B da casa</th></tr></thead><tbody>
            ${apuracao.flatMap(item=>item.detalhesCasasDisponibilidade.map(casa=>`<tr><td>${escapar(item.nome)}</td><td>${escapar(casa.unidade)}</td><td>${moeda(casa.parcelaA)} / ${moeda(casa.parcelaB)}</td><td>${percentual(casa.disponibilidadeA)}</td><td class="money">${moeda(casa.bonusA)}</td><td>${percentual(casa.disponibilidadeB)}</td><td class="money">${moeda(casa.bonusB)}</td><td class="money">${moeda(casa.bonusDisponibilidade)}</td></tr>`)).join('')}
          </tbody></table>
        </section>

        <section class="print-section"><h2>Redução dos obsoletos — por casa</h2>
        <p>Coluna I comparada com o mês imediatamente anterior. Verba do cargo e competência, dividida entre todas as casas cadastradas. Sem histórico, não bonifica.</p>
        <table><thead><tr><th>Colaborador</th><th>Casa</th><th>Mês anterior</th><th>Atual</th><th>Parcela</th><th>Bônus</th><th>Situação</th></tr></thead><tbody>
        ${apuracao.flatMap(item=>item.detalhesUnidades.map(casa=>`<tr><td>${escapar(item.nome)}</td><td>${escapar(casa.unidade)}</td><td>${percentual(casa.obsolescenciaAnterior)}</td><td>${percentual(casa.obsolescenciaAtual)}</td><td>${moeda(casa.parcelaObsolescencia)}</td><td>${moeda(casa.bonusObsolescencia)}</td><td>${escapar(casa.statusObsolescencia)}</td></tr>`)).join('')}
        </tbody></table></section>
        ${apuracao.some(p=>p.derivada)?`<section class="print-section"><h2>Bonificação da liderança</h2><p>Média dos ganhos dos sete participantes da base, incluindo zeros. Liderança não entra na própria média.</p><table><thead><tr><th>Colaborador</th><th>Soma da base</th><th>Média / 7</th><th>Multiplicador</th><th>Bônus</th></tr></thead><tbody>${apuracao.filter(p=>p.derivada).map(p=>`<tr><td>${escapar(p.nome)}</td><td>${moeda(p.somaBase)}</td><td>${moeda(p.mediaBase)}</td><td>${p.multiplicador}</td><td>${moeda(p.bonusLideranca)}</td></tr>`).join('')}</tbody></table></section>`:''}${state.competencia>='2026-10'?`<section class="print-section"><h2>Redução de cobertura</h2><p>Analistas e assistentes: cobertura atual: Fiat ≤ 5,0; Diesel ≤ 4,0. R$ 300 por colaborador divididos entre todas as suas casas. Acima da meta da casa ou sem dados, não recebe a parcela. Comparação com o mês anterior para acompanhamento.</p><table><thead><tr><th>Colaborador</th><th>Casa</th><th>Anterior</th><th>Atual</th><th>Meta da casa</th><th>Ganho</th></tr></thead><tbody>${apuracao.flatMap(p=>p.detalhesUnidades.map(c=>`<tr><td>${escapar(p.nome)}</td><td>${escapar(c.unidade)}</td><td>${formatarCobertura(c.coberturaAnterior)}</td><td>${formatarCobertura(c.coberturaAtual)}</td><td>${c.metaCobertura}</td><td>${moeda(c.bonusCobertura)}</td></tr>`)).join('')}</tbody></table></section>`:''}<section class="print-section"><h2>O.S. aguardando Central de Compras</h2><p>Média simples das filiais cadastradas, até 10% paga o bônus do cargo e competência. Filiais ausentes deixam a bonificação pendente.</p><table><thead><tr><th>Colaborador</th><th>Filial</th><th>O.S. abertas</th><th>Aguardando Compras</th><th>% da filial</th></tr></thead><tbody>${apuracao.flatMap(p=>p.detalhesUnidades.map(c=>`<tr><td>${escapar(p.nome)}</td><td>${escapar(c.unidade)}</td><td>${c.totalOs??'—'}</td><td>${c.aguardandoCompras??'—'}</td><td>${percentual(c.controleOs)}</td></tr>`)).join('')}</tbody></table><h3>Ranking das justificativas</h3><table><thead><tr><th>Posição</th><th>Motivo</th><th>Quantidade</th><th>%</th></tr></thead><tbody>${rankingMotivosOs(state.indicadores.filter(r=>r.competencia===state.competencia&&Array.isArray(r.osRankingJustificativas)&&apuracao.some(p=>{const responsavel=state.responsaveis.find(x=>x.id===p.responsavelId);return responsavel&&unidadeCorresponde(responsavel,r);}))).map(r=>`<tr><td>${r.posicao}</td><td>${escapar(r.motivo)}</td><td>${r.quantidade}</td><td>${percentual(r.percentual)}</td></tr>`).join('')}</tbody></table></section>
        ${htmlEvidenciasParaImpressao()}
      </body>
    </html>
  `);

  janela.document.close();

  janela.addEventListener(
    "load",
    () => {
      window.setTimeout(() => {
        janela.focus();
        janela.print();
      }, 350);
    },
    {
      once: true
    }
  );
}

/* ==========================================================================
   EVENTOS
========================================================================== */

function configurarEventosPaginas() {
  document.addEventListener(
    "click",
    evento => {
      const botaoMes =
        evento.target.closest(
          "[data-compras-mes]"
        );

      if (!botaoMes) return;

      state.competencia =
        deslocarCompetencia(
          state.competencia,
          Number(
            botaoMes.dataset.comprasMes
          )
        );

      state.importacao.competencia =
        state.competencia;

      renderizarTudo();
    }
  );

  document.addEventListener(
    "change",
    evento => {
      if (
        evento.target.matches(
          ".compras-competencia-input"
        )
      ) {
        state.competencia =
          evento.target.value;

        state.importacao.competencia =
          state.competencia;

        renderizarTudo();
      }
    }
  );

  $("#btnNovoResponsavelCompras")
    .onclick =
      () =>
        abrirModalResponsavel();

  $("#btnModeloCompras")
    .onclick =
      baixarModelo;

  $("#btnVerApuracaoCompras")
    .onclick =
      () =>
        abrirView("apuracao");

  $("#comprasImportCompetencia")
    .onchange =
      evento => {
        state.importacao.competencia =
          evento.target.value;

        processarImportacao();
      };

  $("#comprasImportTipo")
    .onchange =
      evento => {
        state.importacao.tipo =
          evento.target.value;

        processarImportacao();
      };

  $("#comprasImportAba")
    .onchange =
      evento => {
        carregarAbaImportacao(
          evento.target.value
        );
      };

  $("#comprasImportArquivo")
    .onchange =
      async evento => {
        try {
          await selecionarArquivosCompras([...evento.target.files]);
        } catch (erro) {
          await alerta(
            erro.message
          );
        }
      };

  configurarImportacaoVisual();

  $("#btnLimparImportacaoCompras")
    .onclick =
      limparImportacao;

  $("#btnConfirmarImportacaoCompras")
    .onclick =
      confirmarImportacao;

  document.addEventListener(
    "change",
    evento => {
      if (
        !evento.target.matches(
          ".compras-export-filter"
        )
      ) {
        return;
      }

      state.exportacaoFiltro =
        evento.target.value;

      $$(".compras-export-filter")
        .forEach(select => {
          select.value =
            state.exportacaoFiltro;
        });
    }
  );

  document.addEventListener(
    "click",
    evento => {
      const botao =
        evento.target.closest(
          "[data-compras-exportar]"
        );

      if (!botao) return;

      const tipo =
        botao.dataset.comprasExportar;

      if (tipo === "excel") {
        exportarApuracaoExcel();
      }

      if (tipo === "pdf") {
        exportarApuracaoPdf();
      }
    }
  );
}

/* ==========================================================================
   CARREGAMENTO
========================================================================== */

async function carregarDados() {
  if(state.carregando)return false;
  state.carregando=true;
  renderizarStatusNuvemCompras();
  try{
    await bancoCompras.sincronizar();
    const responsaveis=await garantirResponsaveisPadrao();
    // Falha de leitura não significa coleção vazia. Só troca a base quando todas as consultas terminarem.
    const [indicadores,importacoes,ajustes]=await Promise.all([
      lerColecao(COLECOES.indicadores),lerColecao(COLECOES.importacoes),lerColecao(COLECOES.ajustes)
    ]);
    Object.assign(state,{responsaveis,indicadores,importacoes,ajustes,erroNuvem:'',ultimaLeituraConfirmada:new Date().toISOString()});
    await renderizarTudo();return true;
  }catch(erro){
    console.error('[CAMPANHA COMPRAS]',erro);
    state.erroNuvem=mensagemErroCompras(erro);
    renderizarPreviaResponsaveisCompras();
    toast(state.erroNuvem);return false;
  }finally{state.carregando=false;renderizarStatusNuvemCompras();}
}

async function verificarAtualizacaoCompras(){
  if(document.hidden||!$("[data-compras-view].active")||state.carregando||bancoCompras.ocupado()||$("dialog[open]")||state.importacao.arquivo||lendoImagensABC)return;
  try{const resultado=await bancoCompras.sincronizar();if(!resultado.unchanged)await carregarDados();}
  catch(e){state.erroNuvem=mensagemErroCompras(e);renderizarStatusNuvemCompras();}
}

async function iniciar() {
  if (state.inicializado) {
    garantirMenu();
    return;
  }

  state.inicializado = true;

  try {
    estilos();
  } catch (erro) {
    console.error(
      "[CAMPANHA COMPRAS] Erro ao carregar estilos:",
      erro
    );
  }

  try {
    garantirPaginas();
    garantirModalResponsavel();
    garantirModalApuracao();
    garantirConfirmacaoPremium();
  } catch (erro) {
    console.error(
      "[CAMPANHA COMPRAS] Erro ao criar páginas:",
      erro
    );
  }

  /*
  O menu é criado antes de qualquer consulta ao Supabase.
  Assim ele não desaparece por erro de permissão ou rede.
  */
  garantirMenu();
  observarMenuCompras();

  let tentativas = 0;

  const timer =
    window.setInterval(() => {
      tentativas += 1;

      const encontrou =
        garantirMenu();

      if (encontrou) {
        configurarOcultacaoExterna();
      }

      if (
        encontrou ||
        tentativas >= 60
      ) {
        window.clearInterval(timer);
      }
    }, 250);

  try {
    if($("[data-compras-view].active"))await carregarDados();
  } catch (erro) {
    console.error(
      "[CAMPANHA COMPRAS] Falha não bloqueante ao carregar dados:",
      erro
    );
  }

  /*
  Revalida o menu depois do carregamento porque module-switcher
  ou outros scripts podem reconstruir a sidebar.
  */
  garantirMenu();
  configurarOcultacaoExterna();

  window.setInterval(verificarAtualizacaoCompras,15000);
  window.addEventListener('focus',verificarAtualizacaoCompras);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)verificarAtualizacaoCompras();});
  const legado=bancoCompras.migracao();
  if(legado?.status==='pendente'&&Date.now()-Date.parse(legado.tentativaEm||0)>=900000){
    bancoCompras.recuperar().then(()=>carregarDados()).catch(e=>console.warn('[COMPRAS] Recuperação pendente:',e.message));
  }
  window.comprasModule = {
    abrir(view = "visao-geral") {
      garantirMenu();
      return abrirView(view);
    },

    recarregar:
      carregarDados,

    restaurarMenu() {
      return garantirMenu();
    },

    restaurarResponsaveisPadrao,

    obterEstado() {
      return {
        ...state,
        responsaveis:
          [...state.responsaveis],
        indicadores:
          [...state.indicadores],
        apuracao:
          [...state.apuracao]
      };
    },

    banco: "supabase",
    versao:
      VERSAO
  };

  console.info(
    `[CAMPANHA COMPRAS] ${VERSAO} carregado`
  );
}

if (
  document.readyState === "loading"
) {
  document.addEventListener(
    "DOMContentLoaded",
    iniciar,
    {
      once: true
    }
  );
} else {
  iniciar();
}

if(typeof document!=='undefined'&&!document.getElementById('cmpPolicyExportStyle')){const style=document.createElement('style');style.id='cmpPolicyExportStyle';style.textContent=`
.cmp-policy-export-actions{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin:14px 0 16px}
.cmp-policy-export{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 18px;border-radius:11px;border:1px solid transparent;color:#fff;font:700 13px system-ui,sans-serif;cursor:pointer;transition:transform .2s,filter .2s,box-shadow .2s}
.cmp-policy-export:hover{transform:translateY(-2px);filter:brightness(1.13);box-shadow:0 8px 20px rgba(0,0,0,.2)}
.cmp-policy-export:focus-visible{outline:3px solid #b5a1ff;outline-offset:3px}
.cmp-policy-export-excel{background:#087c53;border-color:#22a577}
.cmp-policy-export-pdf{background:#be3345;border-color:#ef6070}
@media(max-width:600px){.cmp-policy-export-actions{justify-content:stretch}.cmp-policy-export{flex:1}}
@media(prefers-reduced-motion:reduce){.cmp-policy-export{transition:none}}
`;document.head.appendChild(style);}
/* Exportação executiva da política vigente: utiliza conteúdo já renderizado da competência. */
if(typeof document!=='undefined'&&!window.__cmpPolicyExportBound){
 window.__cmpPolicyExportBound=true;
 document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-cmp-export-policy]');
  if(!btn)return;
  const root=document.getElementById('comprasPoliticasConteudo');
  if(!root)return;
  const modo=btn.dataset.cmpExportPolicy;
  const titulo='Política de Compras — '+(document.querySelector('#compras-politicas .cmp-policy-intro')?.textContent?.match(/Regras de ([^.]+)/)?.[1]||state.competencia);
  if(modo==='excel'){
   if(!window.XLSX){alert('Biblioteca Excel indisponível. Atualize a página e tente novamente.');return;}
   const rows=[[titulo],['Relatório executivo · Campanhas Pós-Vendas'],[],['SEÇÃO','ITEM','DESCRIÇÃO / VALOR']];
   const add=(sec,item,detail)=>rows.push([sec,item,detail]);
   root.querySelectorAll('.cmp-policy-benefit,.cmp-policy-budget,.compras-panel,.cmp-policy-cards,.cmp-policy-warning,.cmp-policy-reference').forEach((section,index)=>{
    const nome=section.querySelector('h2,h3')?.textContent?.trim()||('Seção '+(index+1));
    const table=section.querySelector('table');
    if(table){
     rows.push([], [nome]);
     for(const tr of table.querySelectorAll('tr'))rows.push(Array.from(tr.querySelectorAll('th,td')).map(c=>c.innerText.trim()));
    }
    const details=section.querySelectorAll('h2,h3,h4,p,li,dt,dd,summary');
    for(const el of details){
     if(el.closest('table'))continue;
     const value=el.innerText?.trim();
     if(value)add(nome,el.tagName.match(/^H[234]$/)?'Tópico':el.tagName==='LI'?'Condição':'Detalhe',value);
    }
   });
   const sheet=XLSX.utils.aoa_to_sheet(rows);
   sheet['!cols']=[{wch:33},{wch:28},{wch:100},{wch:26}];
   sheet['!autofilter']={ref:'A4:C4'};
   const book=XLSX.utils.book_new();
   XLSX.utils.book_append_sheet(book,sheet,'Política de Compras');
   XLSX.writeFile(book,'politica-compras-'+state.competencia+'.xlsx');
  }else if(modo==='pdf'){
   const printable=root.cloneNode(true);
   printable.querySelectorAll('details').forEach(el=>el.open=true);
   const popup=window.open('','_blank');
   if(!popup){alert('Permita pop-ups para abrir a impressão em PDF.');return;}
   const styles=`@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#172336;background:white;font-size:10pt;line-height:1.5}header{border-bottom:3px solid #087e6d;margin-bottom:18px;padding-bottom:12px}header small{color:#087e6d;font-weight:bold;letter-spacing:1px}h1{font-size:22pt;margin:5px 0}h2{font-size:15pt;margin:15px 0 7px}h3{font-size:12pt;margin:12px 0 6px}section,aside,article{break-inside:avoid;margin:12px 0;padding:10px 0;border-bottom:1px solid #dde4eb}p,li,dd{color:#293749}table{border-collapse:collapse;width:100%;font-size:8pt;margin:12px 0}th,td{padding:8px;border:1px solid #cfd9e2;text-align:left}th{background:#e8f3f1}tr:nth-child(even){background:#f5f8fa}.cmp-policy-ceiling{display:flex;gap:14px;flex-wrap:wrap}.cmp-policy-ceiling strong{font-size:14pt;color:#087e6d}.cmp-policy-cards{display:block}.cmp-policy-warning{border-left:3px solid #bf7d19;padding-left:12px}summary{font-weight:bold}details{display:block}button,input{display:none!important}`;
   popup.document.open();
   popup.document.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+titulo.replaceAll('<','&lt;')+'</title><style>'+styles+'</style></head><body><header><small>GRUPO MÔNACO · CAMPANHAS PÓS-VENDAS</small><h1>'+titulo.replaceAll('<','&lt;')+'</h1><p>Relatório de políticas e critérios de bonificação</p></header>'+printable.innerHTML+'</body></html>');
   popup.document.close();
   popup.focus();
   setTimeout(()=>popup.print(),450);
  }
 });
}

window.obterHistoricoDiretoriaCompras = async () => {
 await bancoCompras.sincronizar();
 const [responsaveis,indicadores,ajustes] = await Promise.all(Object.values(COLECOES).filter(c=>c!==COLECOES.importacoes).map(c=>getDocs(c)));
 const anteriores={responsaveis:state.responsaveis,indicadores:state.indicadores,ajustes:state.ajustes};
 try{
  state.responsaveis=responsaveis.docs.map(d=>({...d.data(),id:d.id}));
  state.indicadores=indicadores.docs.map(d=>({...d.data(),id:d.id}));
  state.ajustes=ajustes.docs.map(d=>({...d.data(),id:d.id}));
  const meses=[...new Set(state.indicadores.map(i=>i.competencia).filter(Boolean))],rows=[];
  for(const competencia of meses)for(const p of state.responsaveis){
   const r=aplicarAjusteApuracao(calcularApuracaoResponsavel(p,competencia));
   if(r.quantidadeUnidades>0&&r.status!=='EXCLUÍDO'&&r.status!=='EXCLUIDO')rows.push({...r,id:competencia+'|'+p.id});
  }
  return rows;
 }finally{Object.assign(state,anteriores);}
};

