/* O.S. em aberto: somente Consultor Técnico na Semana 4. */

(() => {
  "use strict";

  const VERSAO = "2026.12.04-npsnoturno26";

  const SELETORES = {
    raiz: "#pix-lancamentos",
    tabela:
      "#pix-lancamentos table",
    painel:
      "#pix-lancamentos"
  };

  const normalizar = valor =>
    String(valor ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toUpperCase();

  /*
   * Regras conhecidas da campanha.
   *
   * NÃO tratamos valor zero como falta.
   * A pendência é indicada quando o campo/indicador nem aparece
   * no bloco de indicadores daquele lançamento.
   */
  function camposEsperadosPorCargo(cargo, semana, competencia="") {
    const c =
      normalizar(
        cargo
      );

    const s =
      normalizar(
        semana
      ).replace(
        /\s+/g,
        ""
      );

    const ehS4 =
      s === "S4" ||
      s === "4" ||
      s === "SEMANA4";

    const ticket = {
      chave: "ticket",
      rotulo: "Ticket médio não lançado",
      detectar: texto =>
        /TICKET\s+MEDIO\s*:/.test(
          texto
        )
    };

    const nps = {
      chave: "nps",
      rotulo: "NPS não lançado",
      detectar: texto =>
        /\bNPS\s*:|META\/REALIZADO\s+NPS/.test(
          texto
        )
    };

    const os = {
      chave: "os",
      rotulo: "O.S. em aberto não lançada",
      detectar: texto =>
        /O\.?\s*S\.?\s+EM\s+ABERTO/.test(
          texto
        )
    };

    const margem = {
      chave: "margem",
      rotulo: "Margem não lançada",
      detectar: texto =>
        /\bMARGEM\s*:/.test(
          texto
        )
    };

    if (
      c.includes(
        "CONSULTOR TECNICO"
      )
    ) {
      return ehS4
        ? [
            ticket,
            nps,
            os
          ]
        : [
            ticket
          ];
    }

    if (
      c.includes(
        "CONSULTOR PECAS BALCAO"
      ) ||
      c.includes(
        "CONSULTOR DE PECAS BALCAO"
      ) ||
      c.includes(
        "SUPERVISOR PECAS"
      )
    ) {
      return [
        margem
      ];
    }

    if (
      c.includes(
        "ORCAMENTISTA"
      ) ||
      c.includes(
        "FACILITADOR DE NEGOC"
      )
    ) {
      return [
        ticket
      ];
    }

    const cargoGestao = /SUPERVISOR (?:DE )?ASSISTENCIA|SUPERVISOR POS.?VENDAS|COORDENADOR|GERENTE/.test(c);

    if (cargoGestao && (!competencia || competencia >= '2026-11')) {
      const geral={chave:'nps-geral',rotulo:'NPS geral da unidade/núcleo não informado',detectar:texto=>/NPS MENSAL DA UNIDADE|NPS GERAL DA FILIAL/.test(texto)};
      return ehS4?[ticket,geral]:[ticket];
    }
    if (
      cargoGestao
    ) {
      return ehS4
        ? [
            ticket,
            nps
          ]
        : [
            ticket
          ];
    }

    return [];
  }

  function descobrirIndices(tabela) {
    const cabecalho =
      tabela.querySelector("thead tr") ||
      tabela.querySelector("tr");

    if (!cabecalho) {
      return {
        semana: -1,
        cargo: -1,
        indicadores: -1
      };
    }

    const celulas =
      [...cabecalho.children];

    let semana = -1;
    let cargo = -1;
    let indicadores = -1;

    celulas.forEach((celula, indice) => {
      const titulo =
        normalizar(celula.textContent);

      if (
        titulo === "SEMANA" ||
        titulo.includes("SEMANA")
      ) {
        semana = indice;
      }

      if (
        titulo === "CARGO" ||
        titulo.includes("CARGO")
      ) {
        cargo = indice;
      }

      if (
        titulo.includes("INDICADORES")
      ) {
        indicadores = indice;
      }
    });

    return {
      semana,
      cargo,
      indicadores
    };
  }

  function linhasDados(tabela) {
    const todas =
      [...tabela.querySelectorAll("tr")];

    return todas.filter(linha => {
      if (
        linha.closest("thead")
      ) {
        return false;
      }

      return (
        linha.children.length >= 5 &&
        !linha.classList.contains(
          "guia-pendencias-resumo"
        )
      );
    });
  }

  function removerAvisosDaLinha(linha) {
    linha
      .querySelectorAll(
        ".guia-pendencia-aviso"
      )
      .forEach(
        elemento =>
          elemento.remove()
      );

    linha.classList.remove(
      "guia-tem-pendencia"
    );

    linha.removeAttribute(
      "data-pendencias"
    );
  }

  function detectarSemanaDaLinha(
    linha,
    indices,
    celulas
  ) {
    /*
     * Primeiro tenta a coluna identificada pelo cabeçalho.
     */
    if (
      indices.semana >= 0 &&
      celulas[
        indices.semana
      ]
    ) {
      const valor =
        normalizar(
          celulas[
            indices.semana
          ].textContent
        ).replace(
          /\s+/g,
          ""
        );

      if (
        /^(S[1-4]|[1-4]|SEMANA[1-4])$/.test(
          valor
        )
      ) {
        return valor;
      }
    }

    /*
     * Fallback seguro:
     * procura S1/S2/S3/S4 nas primeiras células da linha.
     * Isso evita erro quando o cabeçalho visual estiver compactado.
     */
    for (
      let i = 0;
      i < Math.min(
        4,
        celulas.length
      );
      i += 1
    ) {
      const valor =
        normalizar(
          celulas[i].textContent
        ).replace(
          /\s+/g,
          ""
        );

      if (
        /^(S[1-4]|SEMANA[1-4])$/.test(
          valor
        )
      ) {
        return valor;
      }
    }

    return "";
  }

  function analisarLinha(
    linha,
    indices
  ) {

    const celulas =
      [...linha.children];

    if (
      indices.cargo < 0 ||
      indices.indicadores < 0 ||
      !celulas[
        indices.cargo
      ] ||
      !celulas[
        indices.indicadores
      ]
    ) {
      return [];
    }

    const cargo =
      celulas[
        indices.cargo
      ].textContent || "";

    const semana =
      detectarSemanaDaLinha(
        linha,
        indices,
        celulas
      );

    const indicadoresCelula =
      celulas[
        indices.indicadores
      ];

    const textoIndicadores =
      normalizar(
        indicadoresCelula.textContent
      );

    const regras =
      camposEsperadosPorCargo(
        cargo,
        semana,
        (celulas[0]?.textContent||'').match(/\d{4}-\d{2}/)?.[0]||''
      );

    const pendencias =
      regras.filter(
        regra =>
          regra.chave==='nps-geral' && indicadoresCelula.querySelector('[data-pix-nps-mensal-status]')
            ? ['PENDENTE','ERRO','CARREGANDO'].includes(indicadoresCelula.querySelector('[data-pix-nps-mensal-status]').dataset.pixNpsMensalStatus)
            : !regra.detectar(textoIndicadores)
      );

    const mensal=indicadoresCelula.querySelector('[data-pix-nps-mensal-status]');
    const pendenciaGeral=pendencias.find(p=>p.chave==='nps-geral');
    if(pendenciaGeral&&mensal){const faltantes=mensal.dataset.pixNpsPendentes||'';pendenciaGeral.rotulo=mensal.dataset.pixNpsMensalStatus==='PENDENTE'?'NPS geral pendente'+(faltantes?' · '+faltantes:''):'Conferir NPS geral da unidade/núcleo';}
    if (!pendencias.length) {
      removerAvisosDaLinha(linha);
      return [];
    }

    const assinatura =
      pendencias.map(item => item.chave+":"+item.rotulo).join("|");

    linha.classList.add(
      "guia-tem-pendencia"
    );

    linha.dataset.pendencias =
      pendencias
        .map(item => item.rotulo)
        .join(" • ");

    let box =
      linha.querySelector(
        ".guia-pendencia-aviso"
      );

    if (
      box &&
      box.dataset.assinatura === assinatura
    ) {
      return pendencias;
    }

    if (box) {
      box.remove();
    }

    box =
      document.createElement(
        "div"
      );

    box.className =
      "guia-pendencia-aviso";
    box.dataset.assinatura = assinatura;
    box.dataset.semana =
      String(
        semana || ""
      );
    box.dataset.cargo =
      String(
        cargo || ""
      );

    box.innerHTML = `
      <span
        class="guia-pendencia-icone"
        aria-hidden="true"
      >!</span>

      <span
        class="guia-pendencia-texto"
      >
        <strong>
          Informação pendente
        </strong>

        <small>
          ${pendencias
            .map(
              item =>
                item.rotulo
            )
            .join(" • ")}
        </small>
      </span>
      <span
        class="guia-pendencia-status"
      >
        PENDENTE
      </span>
    `;

    indicadoresCelula.appendChild(
      box
    );

    return pendencias;
  }

  function criarEstilos() {
    if (
      document.getElementById(
        "guiaPendenciasPixStyles"
      )
    ) {
      return;
    }

    const style =
      document.createElement(
        "style"
      );

    style.id =
      "guiaPendenciasPixStyles";

    style.textContent = `
      #pix-lancamentos .guia-pendencias-toolbar{display:flex;align-items:center;justify-content:space-between;gap:14px;margin:0 0 14px;padding:15px 17px;border:1px solid #e9a6a6;border-radius:14px;background:#fff2f2!important;color:#7f1d1d!important;box-shadow:inset 3px 0 #d93b4d;}
      #pix-lancamentos .guia-pendencias-toolbar[hidden]{display:none!important}
      #pix-lancamentos .guia-pendencias-info{display:flex;align-items:center;gap:12px;min-width:0}
      #pix-lancamentos .guia-pendencias-alerta{display:grid;place-items:center;width:32px;height:32px;flex:0 0 32px;border-radius:9px;background:#b91c38!important;color:#fff!important;font-size:18px;font-weight:800}
      #pix-lancamentos #guiaPendenciasPixToolbar strong{display:block;color:#7f1d1d!important;font-size:13px!important;line-height:1.5}
      #pix-lancamentos #guiaPendenciasPixToolbar small{display:block;margin-top:3px;color:#873f49!important;font-size:12px!important;line-height:1.5}
      #pix-lancamentos .guia-pendencias-filtro{min-height:38px;padding:8px 12px;border:1px solid #b94d60;border-radius:9px;background:#fff!important;color:#8d1830!important;font:inherit;font-size:12px!important;font-weight:650;cursor:pointer;white-space:normal}
      #pix-lancamentos .guia-pendencias-filtro.ativo{background:#b91c38!important;color:#fff!important}
      #pix-lancamentos .guia-pendencias-filtro:focus-visible{outline:3px solid #e55c75;outline-offset:3px}
      #pix-lancamentos .guia-pendencia-aviso{display:flex;align-items:start;gap:8px;width:fit-content;max-width:100%;margin-top:10px;padding:10px 12px;border:1px solid #dda0ac;border-radius:10px;background:#fff2f2!important;color:#7f1d1d!important;white-space:normal!important}
      #pix-lancamentos .guia-pendencia-icone{display:grid;place-items:center;width:20px;height:20px;flex:0 0 20px;border-radius:50%;background:#b91c38!important;color:#fff!important;font-size:12px;font-weight:800}
      #pix-lancamentos .guia-pendencia-texto{min-width:0}
      #pix-lancamentos .guia-pendencia-texto strong{display:block;color:#7f1d1d!important;font-size:12px!important;line-height:1.5}
      #pix-lancamentos .guia-pendencia-texto small{display:block;color:#873f49!important;font-size:12px!important;line-height:1.5;overflow-wrap:anywhere}
      #pix-lancamentos .guia-pendencia-status{align-self:center;margin-left:auto;padding:4px 7px;border-radius:6px;background:#fce0e6!important;color:#86142a!important;font-size:10px!important;font-weight:700}
      #pix-lancamentos tr.guia-tem-pendencia{box-shadow:inset 3px 0 #d94b62}
      #pix-lancamentos.guia-pendencias-filtrar table tbody tr:not(.guia-tem-pendencia){display:none!important}
      #pix-lancamentos.guia-pendencias-filtrar table>tr:not(.guia-tem-pendencia):not(:first-child){display:none!important}
      #pix-lancamentos .pix-indicator-detail{white-space:normal!important;min-width:280px;max-width:580px;line-height:1.65!important;font-size:12px!important}
      #pix-lancamentos .pix-indicator-detail>span{display:block;white-space:normal!important;overflow-wrap:anywhere;margin-top:4px}
      html[data-theme="dark"] #pix-lancamentos #guiaPendenciasPixToolbar,html[data-theme="dark"] #pix-lancamentos .guia-pendencia-aviso{background:#302333!important;border-color:#a8546b!important;color:#fff1f4!important;box-shadow:inset 3px 0 #f07491}
      html[data-theme="dark"] #pix-lancamentos #guiaPendenciasPixToolbar strong,html[data-theme="dark"] #pix-lancamentos .guia-pendencia-texto strong{color:#fff1f4!important}
      html[data-theme="dark"] #pix-lancamentos #guiaPendenciasPixToolbar small,html[data-theme="dark"] #pix-lancamentos .guia-pendencia-texto small{color:#f1becb!important}
      html[data-theme="dark"] #pix-lancamentos .guia-pendencias-filtro{background:#452b3c!important;border-color:#bb6d85!important;color:#fff1f4!important}
      html[data-theme="dark"] #pix-lancamentos .guia-pendencias-filtro.ativo{background:#9d2949!important}
      html[data-theme="dark"] #pix-lancamentos .guia-pendencia-status{background:#583144!important;color:#ffe9ef!important}
      html[data-theme="dark"] #pix-lancamentos .pix-indicator-detail{color:#dce8f3!important}html[data-theme="dark"] #pix-lancamentos .pix-indicator-detail>span{color:#dce8f3!important}html[data-theme="dark"] #pix-lancamentos .pix-indicator-detail b{color:#f3f7fb!important}
      @media(max-width:720px){#pix-lancamentos .guia-pendencias-toolbar{align-items:stretch;flex-direction:column}#pix-lancamentos .guia-pendencias-filtro{width:100%}#pix-lancamentos .guia-pendencia-aviso{width:100%;flex-wrap:wrap}#pix-lancamentos .pix-indicator-detail{min-width:240px;max-width:90vw}}
      @media print{#pix-lancamentos .guia-pendencias-toolbar{display:none!important}}
    `;

    document.head.appendChild(
      style
    );
  }

  function encontrarLocalToolbar(
    raiz
  ) {
    const filtros =
      raiz.querySelector(
        "select"
      );

    const painel =
      filtros?.closest(
        ".card, .panel, section"
      );

    if (painel) {
      const tabela =
        painel.querySelector(
          "table"
        );

      if (tabela) {
        return tabela;
      }
    }

    return raiz.querySelector(
      "table"
    );
  }

  function garantirToolbar(
    raiz
  ) {
    let toolbar =
      raiz.querySelector(
        "#guiaPendenciasPixToolbar"
      );

    if (toolbar) {
      return toolbar;
    }

    const tabela =
      encontrarLocalToolbar(
        raiz
      );

    if (!tabela) {
      return null;
    }

    toolbar =
      document.createElement(
        "div"
      );

    toolbar.id =
      "guiaPendenciasPixToolbar";

    toolbar.className =
      "guia-pendencias-toolbar";

    toolbar.hidden =
      true;

    toolbar.innerHTML = `
      <div
        class="guia-pendencias-info"
      >
        <span
          class="guia-pendencias-alerta"
          aria-hidden="true"
        >!</span>

        <span>
          <strong
            data-guia-pendencias-contador
          >
            Informações pendentes
          </strong>

          <small>
            Confira os campos destacados antes do fechamento.
          </small>
        </span>
      </div>

      <button
        type="button"
        class="guia-pendencias-filtro"
        data-guia-filtrar-pendencias
      >
        Mostrar somente pendentes
      </button>
    `;

    tabela.parentElement.insertBefore(
      toolbar,
      tabela
    );

    toolbar
      .querySelector(
        "[data-guia-filtrar-pendencias]"
      )
      .addEventListener(
        "click",
        () => {
          const ativo =
            raiz.classList.toggle(
              "guia-pendencias-filtrar"
            );

          const botao =
            toolbar.querySelector(
              "[data-guia-filtrar-pendencias]"
            );

          botao.classList.toggle(
            "ativo",
            ativo
          );

          botao.textContent =
            ativo
              ? "Mostrar todos"
              : "Mostrar somente pendentes";
        }
      );

    return toolbar;
  }

  function atualizarToolbar(
    raiz,
    quantidadeLinhas,
    quantidadeCampos
  ) {
    const toolbar =
      garantirToolbar(
        raiz
      );

    if (!toolbar) {
      return;
    }

    toolbar.hidden =
      quantidadeLinhas === 0;
    if(quantidadeLinhas===0){raiz.classList.remove('guia-pendencias-filtrar');const botao=toolbar.querySelector('[data-guia-filtrar-pendencias]');if(botao){botao.classList.remove('ativo');botao.textContent='Mostrar somente pendentes';}}


    const contador =
      toolbar.querySelector(
        "[data-guia-pendencias-contador]"
      );

    if (!contador) {
      return;
    }

    contador.textContent =
      quantidadeLinhas === 1
        ? `1 lançamento com informação pendente (${quantidadeCampos} campo${quantidadeCampos === 1 ? "" : "s"})`
        : `${quantidadeLinhas} lançamentos com informações pendentes (${quantidadeCampos} campos)`;
  }

  let processando = false;
  let ultimaAssinaturaTabela = "";

  function assinaturaTabelaOriginal(tabela) {
    /*
     * IMPORTANTE:
     * clonamos a tabela e removemos TUDO que foi criado por este guia
     * antes de comparar o conteúdo.
     *
     * Assim o próprio alerta vermelho nunca é interpretado como
     * "mudança da tabela" e não gera um novo render.
     */
    const clone =
      tabela.cloneNode(true);

    clone
      .querySelectorAll(
        ".guia-pendencia-aviso, #guiaPendenciasPixToolbar"
      )
      .forEach(
        elemento =>
          elemento.remove()
      );

    return [...clone.querySelectorAll("tr")]
      .map(
        linha =>
          [...linha.children]
            .map(
              celula =>
                normalizar(
                  celula.textContent
                )
            )
            .join("|")
      )
      .join("||");
  }

  function processar(forcar = false) {
    if (processando) {
      return;
    }

    processando = true;

    try {
      const raiz =
        document.querySelector(
          SELETORES.raiz
        );

      if (!raiz) {
        return;
      }

      const tabela =
        raiz.querySelector(
          "table"
        );

      if (!tabela) {
        return;
      }

      criarEstilos();

      const assinaturaAtual =
        assinaturaTabelaOriginal(
          tabela
        );

      if (
        !forcar &&
        assinaturaAtual ===
          ultimaAssinaturaTabela
      ) {
        return;
      }

      ultimaAssinaturaTabela =
        assinaturaAtual;

      const indices =
        descobrirIndices(
          tabela
        );

      if (
        indices.cargo < 0 ||
        indices.indicadores < 0
      ) {
        return;
      }

      let linhasPendentes = 0;
      let camposPendentes = 0;

      linhasDados(
        tabela
      ).forEach(
        linha => {
          const pendencias =
            analisarLinha(
              linha,
              indices
            );

          if (
            pendencias.length
          ) {
            linhasPendentes += 1;
            camposPendentes +=
              pendencias.length;
          }
        }
      );

      atualizarToolbar(
        raiz,
        linhasPendentes,
        camposPendentes
      );
    } finally {
      processando = false;
    }
  }

  function iniciar() {
    criarEstilos();

    /*
     * Primeira leitura.
     */
    processar(true);

    /*
     * NÃO usamos MutationObserver.
     *
     * O módulo Pix reconstrói trechos da tabela com frequência.
     * Um MutationObserver acabava reagindo também ao alerta criado
     * pelo próprio guia, o que gerava o "pisca-pisca".
     *
     * Agora fazemos uma checagem passiva do conteúdo ORIGINAL.
     * Se os dados não mudaram, não tocamos no DOM.
     */
    window.setInterval(
      () => {
        const raiz =
          document.querySelector(
            SELETORES.raiz
          );

        const tabela =
          raiz?.querySelector(
            "table"
          );

        if (!tabela) {
          return;
        }

        const assinaturaAtual =
          assinaturaTabelaOriginal(
            tabela
          );

        if (
          assinaturaAtual !==
          ultimaAssinaturaTabela
        ) {
          processar(true);
        }
      },
      1000
    );

    /*
     * Filtros do Pix.
     */
    document.addEventListener(
      "change",
      evento => {
        if (
          evento.target.closest(
            "#pix-lancamentos"
          )
        ) {
          window.setTimeout(
            () =>
              processar(true),
            120
          );
        }
      },
      true
    );

    /*
     * Botões que podem trocar semana, filtro, editar ou carregar dados.
     * Uma única checagem após o clique, sem qualquer animação.
     */
    document.addEventListener(
      "click",
      evento => {
        if (
          evento.target.closest(
            "#pix-lancamentos button, #pix-lancamentos [role='button']"
          )
        ) {
          window.setTimeout(
            () =>
              processar(true),
            220
          );
        }
      },
      true
    );

    window.guiaPendenciasPix = {
      versao:
        VERSAO,

      atualizar:
        () =>
          processar(true)
    };

    console.info(
      `[GUIA PENDÊNCIAS PIX] v${VERSAO} — premium estático, sem MutationObserver.`
    );
  }

  if (
    document.readyState ===
    "loading"
  ) {
    document.addEventListener(
      "DOMContentLoaded",
      iniciar,
      {
        once:true
      }
    );
  } else {
    iniciar();
  }
})();

