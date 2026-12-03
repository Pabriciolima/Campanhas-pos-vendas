/* =========================================================
   MENU DROPDOWN DAS CAMPANHAS
   PRODUTIVOS + PIX DO PRESIDENTE + CRM + GARANTIA

   Salve este arquivo como:
   module-switcher.js
========================================================= */

(() => {
  "use strict";
  // O cabeçalho compartilhado acompanha a tela ativa, inclusive módulos externos.
  function sincronizarIdentidadeCabecalho() {
    const header = document.querySelector(".topbar");
    if (!header) return;
    const funilaria = document.querySelector('.funilaria-view.active');
    const compras = document.querySelector("[data-compras-view].active");
    const garantia = document.querySelector('.view.active[id^="garantia-"]');
    const crm = document.querySelector("#crmCampanhas.active");
    const pix = document.querySelector("#pixPresidente.active");
    const nome = funilaria ? "FUNILARIA" : compras ? "COMPRAS" : garantia ? "GARANTIA" : crm ? "CRM" : pix ? "PIX" : "OFICINA";
    header.dataset.campanha = nome;
    const title = document.querySelector("#pageTitle");
    if (title && funilaria) {
      const nomes={dashboard:"Visão geral da Funilaria",funcionarios:"Base de participantes da Funilaria",lancamentos:"Lançamentos da Funilaria",apuracao:"Apuração da Funilaria",politicas:"Políticas da Funilaria"};
      const texto=nomes[funilaria.id.replace("funilaria-","")]||"Consultor de Funilaria";
      if(title.textContent!==texto)title.textContent=texto;
    } else if (title && garantia) {
      const pagina = garantia.id.replace("garantia-", "");
      const texto = TITULOS_GARANTIA[pagina] || "Campanhas de Garantia";
      if (title.textContent !== texto) title.textContent = texto;
    } else if (title && compras) {
      const titulos = {"visao-geral":"Campanha de Compras",responsaveis:"Responsáveis de Compras",importacao:"Importação de Compras",apuracao:"Apuração de Compras",politicas:"Políticas de Compras"};
      const texto = titulos[compras.dataset.comprasView] || "Campanha de Compras";
      if (title.textContent !== texto) title.textContent = texto;
    }
  }
  function instalarIdentidadeCabecalho() {
    sincronizarIdentidadeCabecalho();
    const main = document.querySelector("main");
    if (main) new MutationObserver(records => {
      if (records.some(r => r.type === "attributes" && r.target.matches('.view,[data-compras-view]') ||
        r.type === "childList" && [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches('.view,[data-compras-view]') || n.querySelector('.view,[data-compras-view]'))))) sincronizarIdentidadeCabecalho();
    }).observe(main, {subtree:true, childList:true, attributes:true, attributeFilter:["class"]});
    window.addEventListener("campanhas:viewready", sincronizarIdentidadeCabecalho);
  }
  document.addEventListener("DOMContentLoaded", instalarIdentidadeCabecalho, {once:true});
  if (document.readyState !== "loading") instalarIdentidadeCabecalho();


  const STORAGE_MODULO =
    "modulo_campanha_ativo";

  const STORAGE_DROPDOWN =
    "modulo_dropdown_aberto";

  const TITULOS_PRODUTIVOS = {
    dashboard: "Campanha da Oficina",
    funcionarios: "Base de funcionários",
    lancamentos: "Lançamentos",
    apuracao: "Apuração",
    politicas: "Políticas"
  };

  const TITULOS_PIX = {
    dashboard: "Visão geral do Pix",
    funcionarios: "Base de participantes",
    lancamentos: "Lançamentos semanais",
    apuracao: "Apuração do Pix",
    politicas: "Políticas do Pix"
  };

  const TITULOS_CRM = {
    dashboard: "Visão geral do CRM",
    funcionarios: "Base de participantes do CRM",
    lancamentos: "Lançamentos do CRM",
    apuracao: "Apuração do CRM",
    politicas: "Políticas do CRM"
  };

  const TITULOS_GARANTIA = {
    dashboard: "Visão geral da Garantia",
    funcionarios: "Base de participantes da Garantia",
    lancamentos: "Lançamentos da Garantia",
    apuracao: "Apuração da Garantia",
    politicas: "Políticas da Garantia"
  };

  function instalarTransicaoTelas() {
    if (document.querySelector("#campanhasTransicaoTelas")) return;
    const style = document.createElement("style");
    style.id = "campanhasTransicaoTelas";
    style.textContent = `
      .view.active, .pix-subview.active {
        will-change: opacity, transform;
      }
      .campanhas-view-saindo {
        opacity: .72 !important;
        transform: translateY(-3px) !important;
        transition: opacity 90ms ease, transform 90ms ease !important;
        pointer-events: none;
      }
      .campanhas-view-entrando {
        animation: campanhasEntradaSuave 180ms cubic-bezier(.22,.7,.3,1) both;
      }
      @keyframes campanhasEntradaSuave {
        from { opacity: 0; transform: translateY(7px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @media (prefers-reduced-motion: reduce) {
        .campanhas-view-saindo, .campanhas-view-entrando {
          transition: none !important;
          animation: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function trocarTelaSuavemente(aplicar) {
    instalarTransicaoTelas();
    const atuais = selecionarTodos(".view.active, .pix-subview.active");
    if (!atuais.length) {
      aplicar();
      return;
    }

    const token = String(Date.now());
    document.body.dataset.campanhasTroca = token;
    atuais.forEach(view => view.classList.add("campanhas-view-saindo"));

    window.setTimeout(() => {
      if (document.body.dataset.campanhasTroca !== token) return;
      aplicar();
      atuais.forEach(view => view.classList.remove("campanhas-view-saindo"));
      const novas = selecionarTodos(".view.active, .pix-subview.active");
      novas.forEach(view => view.classList.add("campanhas-view-entrando"));
      window.setTimeout(
        () => novas.forEach(view => view.classList.remove("campanhas-view-entrando")),
        200
      );
    }, 90);
  }

  function selecionar(seletor) {
    return document.querySelector(
      seletor
    );
  }

  function selecionarTodos(
    seletor
  ) {
    return [
      ...document.querySelectorAll(
        seletor
      )
    ];
  }

  function grupoDoModulo(
    modulo
  ) {
    return selecionar(
      `[data-module-group="${modulo}"]`
    );
  }

  function atualizarTitulo(
    titulo
  ) {
    const elemento =
      selecionar("#pageTitle");

    if (elemento) {
      elemento.textContent =
        titulo;
    }
  }

  function fecharOutrosDropdowns(
    moduloMantido = ""
  ) {
    selecionarTodos(
      ".campaign-module-group"
    ).forEach(
      grupo => {
        const modulo =
          grupo.dataset.moduleGroup;

        if (
          modulo !== moduloMantido
        ) {
          grupo.classList.remove(
            "open"
          );

          grupo
            .querySelector(
              ".module-toggle"
            )
            ?.setAttribute(
              "aria-expanded",
              "false"
            );
        }
      }
    );
  }

  function definirDropdown(
    modulo,
    abrir
  ) {
    const grupo =
      grupoDoModulo(modulo);

    if (!grupo) {
      console.warn(
        `Módulo não encontrado: ${modulo}`
      );

      return;
    }

    fecharOutrosDropdowns(
      abrir ? modulo : ""
    );

    grupo.classList.toggle(
      "open",
      abrir
    );

    grupo
      .querySelector(
        ".module-toggle"
      )
      ?.setAttribute(
        "aria-expanded",
        String(abrir)
      );

    if (abrir) {
      localStorage.setItem(
        STORAGE_DROPDOWN,
        modulo
      );
    } else {
      localStorage.removeItem(
        STORAGE_DROPDOWN
      );
    }
  }

  function ocultarTodasAsViews() {
    selecionarTodos(
      ".view"
    ).forEach(
      view => {
        view.classList.remove(
          "active"
        );
      }
    );

    selecionarTodos(
      ".pix-subview"
    ).forEach(
      view => {
        view.classList.remove(
          "active"
        );
      }
    );

    selecionarTodos(
      ".nav-btn, .pix-menu-btn, .crm-menu-btn, .garantia-menu-btn"
    ).forEach(
      botao => {
        botao.classList.remove(
          "active"
        );
      }
    );
  }

  function abrirPaginaProdutivos(
    pagina = "dashboard",
    imediato = false
  ) {
    const view =
      selecionar(`#${pagina}`);

    if (!view) {
      console.warn(
        `Página da Campanha da Oficina não encontrada: #${pagina}`
      );

      return;
    }

    if (!imediato && !view.classList.contains("active")) {
      trocarTelaSuavemente(() => abrirPaginaProdutivos(pagina, true));
      return;
    }

    ocultarTodasAsViews();

    document.body.classList.add(
      "modulo-produtivos-ativo"
    );

    document.body.classList.remove(
      "modulo-pix-ativo",
      "modulo-crm-ativo",
      "modulo-garantia-ativo"
    );

    view.classList.add(
      "active"
    );

    selecionar(
      `[data-view="${pagina}"]`
    )?.classList.add(
      "active"
    );

    atualizarTitulo(
      TITULOS_PRODUTIVOS[
        pagina
      ] ||
      "Campanha da Oficina"
    );

    localStorage.setItem(
      STORAGE_MODULO,
      "produtivos"
    );

    definirDropdown(
      "produtivos",
      true
    );

    window.dispatchEvent(new CustomEvent("campanhas:viewready", {
      detail: { modulo: "produtivos", pagina }
    }));
  }

  function abrirPaginaPix(
    pagina = "dashboard",
    imediato = false
  ) {
    const moduloPix =
      selecionar(
        "#pixPresidente"
      );

    const subview =
      selecionar(
        `#pix-${pagina}`
      );

    if (!moduloPix) {
      console.warn(
        "A seção #pixPresidente não foi encontrada no index.html."
      );

      return;
    }

    if (!imediato && !subview?.classList.contains("active")) {
      trocarTelaSuavemente(() => abrirPaginaPix(pagina, true));
      return;
    }

    ocultarTodasAsViews();

    document.body.classList.add(
      "modulo-pix-ativo"
    );

    document.body.classList.remove(
      "modulo-produtivos-ativo",
      "modulo-crm-ativo",
      "modulo-garantia-ativo"
    );

    moduloPix.classList.add(
      "active"
    );

    if (subview) {
      subview.classList.add(
        "active"
      );
    }

    selecionar(
      `[data-pix-view="${pagina}"]`
    )?.classList.add(
      "active"
    );

    atualizarTitulo(
      TITULOS_PIX[pagina] ||
      "Pix do Presidente"
    );

    localStorage.setItem(
      STORAGE_MODULO,
      "pix"
    );

    definirDropdown(
      "pix",
      true
    );

    window.dispatchEvent(new CustomEvent("campanhas:viewready", {
      detail: { modulo: "pix", pagina }
    }));
  }

  function marcarOpcaoEmEstruturacao(
    seletor,
    atributo,
    pagina
  ) {
    selecionarTodos(
      seletor
    ).forEach(
      botao => {
        botao.classList.toggle(
          "active",
          botao.dataset[
            atributo
          ] === pagina
        );
      }
    );
  }

  function abrirPaginaCrm(
    pagina = "dashboard"
  ) {
    marcarOpcaoEmEstruturacao(
      ".crm-menu-btn",
      "crmView",
      pagina
    );

    document.body.classList.add(
      "modulo-crm-ativo"
    );

    document.body.classList.remove(
      "modulo-produtivos-ativo",
      "modulo-pix-ativo",
      "modulo-garantia-ativo"
    );

    atualizarTitulo(
      TITULOS_CRM[pagina] ||
      "Campanhas do CRM"
    );

    localStorage.setItem(
      STORAGE_MODULO,
      "crm"
    );

    definirDropdown(
      "crm",
      true
    );

    alert(
      "O módulo Campanhas do CRM está em estruturação. Esta opção será implementada depois que as políticas forem definidas."
    );
  }

  function abrirPaginaGarantia(
    pagina = "dashboard"
  ) {
    ocultarTodasAsViews();
    const paginaValida = Object.hasOwn(TITULOS_GARANTIA, pagina) ? pagina : "dashboard";
    pagina = paginaValida;
    selecionar(`#garantia-${pagina}`)?.classList.add("active");
    selecionar(`[data-garantia-view="${pagina}"]`)?.classList.add("active");

    document.body.classList.add(
      "modulo-garantia-ativo"
    );

    document.body.classList.remove(
      "modulo-produtivos-ativo",
      "modulo-pix-ativo",
      "modulo-crm-ativo"
    );

    atualizarTitulo(
      TITULOS_GARANTIA[
        pagina
      ] ||
      "Campanhas de Garantia"
    );

    localStorage.setItem(
      STORAGE_MODULO,
      "garantia"
    );

    definirDropdown(
      "garantia",
      true
    );

    window.dispatchEvent(new CustomEvent("campanhas:viewready", {
      detail: { modulo: "garantia", pagina }
    }));
  }

  function alternarModulo(
    modulo
  ) {
    const grupo =
      grupoDoModulo(modulo);

    if (!grupo) {
      return;
    }

    // Recolher o grupo não troca a campanha ou a página em exibição.
    if (grupo.classList.contains("open")) {
      definirDropdown(modulo, false);
      return;
    }
    // Ao expandir um grupo fechado, abre a visão geral da campanha.
    if (modulo === "pix") { abrirPaginaPix("dashboard"); return; }
    if (modulo === "garantia") { abrirPaginaGarantia("dashboard"); return; }
    if (modulo === "crm") {
      definirDropdown("crm", true);
      localStorage.setItem(STORAGE_MODULO, "crm");
      window.CRMModule?.abrir("dashboard");
      return;
    }

    abrirPaginaProdutivos(
      "dashboard"
    );
  }

  function configurarAcessibilidade() {
    selecionarTodos(
      ".module-toggle"
    ).forEach(
      botao => {
        const grupo =
          botao.closest(
            ".campaign-module-group"
          );

        botao.setAttribute(
          "aria-expanded",
          String(
            grupo?.classList.contains(
              "open"
            ) || false
          )
        );
      }
    );
  }

  function tratarClique(
    evento
  ) {
    const botaoModulo =
      evento.target.closest(
        ".module-toggle"
      );

    if (botaoModulo) {
      evento.preventDefault();
      evento.stopPropagation();

      alternarModulo(
        botaoModulo.dataset
          .moduleToggle
      );

      return;
    }

    const botaoPix =
      evento.target.closest(
        ".pix-menu-btn"
      );

    if (botaoPix) {
      evento.preventDefault();
      evento.stopPropagation();

      abrirPaginaPix(
        botaoPix.dataset.pixView
      );

      return;
    }

    const botaoCrm =
      evento.target.closest(
        ".crm-menu-btn"
      );

    if (botaoCrm) {
      evento.preventDefault();
      evento.stopPropagation();

      abrirPaginaCrm(
        botaoCrm.dataset.crmView
      );

      return;
    }

    const botaoGarantia =
      evento.target.closest(
        ".garantia-menu-btn"
      );

    if (botaoGarantia) {
      evento.preventDefault();
      evento.stopPropagation();

      abrirPaginaGarantia(
        botaoGarantia.dataset
          .garantiaView
      );

      return;
    }

    const botaoProdutivos =
      evento.target.closest(
        ".module-dropdown .nav-btn[data-view]"
      );

    if (botaoProdutivos) {
      evento.preventDefault();
      evento.stopPropagation();

      abrirPaginaProdutivos(
        botaoProdutivos.dataset
          .view
      );
    }
  }

  function iniciarMenuCampanhas() {
    if (
      !selecionar(
        ".campaign-modules-nav"
      )
    ) {
      console.error(
        "Menu .campaign-modules-nav não encontrado."
      );

      return;
    }

    document.addEventListener(
      "click",
      tratarClique
    );

    configurarAcessibilidade();

    const moduloSalvo =
      localStorage.getItem(
        STORAGE_MODULO
      );

    if (moduloSalvo === "funilaria") return;

    if (moduloSalvo === "pix") {
      abrirPaginaPix(
        "dashboard"
      );

      return;
    }

    if (moduloSalvo === "garantia") {
      abrirPaginaGarantia("dashboard");
      return;
    }

    /*
     * O CRM é inicializado pelo módulo próprio.
     * Mantemos a página dos Produtivos visível
     * e apenas reabrimos o dropdown salvo.
     */
    if (
      moduloSalvo === "crm"
    ) {
      abrirPaginaProdutivos(
        "dashboard"
      );

      definirDropdown(
        moduloSalvo,
        true
      );

      return;
    }

    abrirPaginaProdutivos(
      "dashboard"
    );
  }

  if (
    document.readyState ===
    "loading"
  ) {
    document.addEventListener(
      "DOMContentLoaded",
      iniciarMenuCampanhas,
      {
        once: true
      }
    );
  } else {
    iniciarMenuCampanhas();
  }

  window.menuCampanhas = {
    abrirProdutivos:
      abrirPaginaProdutivos,

    abrirPix:
      abrirPaginaPix,

    abrirCrm:
      abrirPaginaCrm,

    abrirGarantia:
      abrirPaginaGarantia,

    alternar:
      alternarModulo
  };
})();
