window.RPG = window.RPG || {};

window.RPG.groups = (function () {
  const STORAGE_KEY = 'rpg_v2_groups_enc';
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  let grupos = [];
  let grupoAtivoId = null;
  let canalTextoAtivoId = 'txt_geral';
  let canalVozAtivoId = '';
  let mensagensPorGrupo = {}; // { [groupId]: { [channelId]: [...] } }
  let naoLidasPorGrupo = {};  // { [groupId]: { [channelId]: count } }
  const MSGS_KEY = 'rpg_v2_group_msgs_enc';
  const MAX_MSGS_CANAL = 200;
  const MAX_MSGS_HISTORICO = 60; // por canal, enviado a quem entra
  const senhasSessao = new Map(); // groupId -> senha digitada (só na memória, some ao fechar o app)
  let senhaEmTeste = '';
  let erroSenha = '';
  let ultimoCanalVozId = '';
  let statusConexao = { tipo: '', texto: '' };
  let salvarMsgsTimer = null;
  let tipoNovoCanal = 'text';
  let audioPanelOrigParent = null;
  let audioPanelOrigNext = null;

  function canaisPadrao() {
    return [
      { id: 'txt_geral', name: 'geral', type: 'text' },
      { id: 'txt_clipes', name: 'clipes', type: 'text' },
      { id: 'txt_offtopic', name: 'off-topic', type: 'text' },
      { id: 'voz_geral', name: 'Geral', type: 'voice' },
      { id: 'voz_sala2', name: 'Sala 2', type: 'voice' }
    ];
  }

  function gerarCodigoAmigavel() {
    const bytes = new Uint8Array(4);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 4; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let sufixo = '';
    for (let i = 0; i < 4; i++) {
      sufixo += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return `RPG-${sufixo}`;
  }

  function codigoParaHostPeerId(codigo) {
    const limpo = String(codigo || '').trim();
    const upper = limpo.toUpperCase();
    if (/^[A-Z]{2,6}-[A-Z0-9]{4,8}$/.test(upper)) {
      return 'mesa-v2-' + upper.toLowerCase();
    }
    return limpo;
  }

  function normalizarEntradaCodigo(raw) {
    const txt = String(raw || '').trim();
    if (!txt) return '';
    try {
      if (txt.includes('?')) {
        const u = new URL(txt.startsWith('http') ? txt : 'https://mesa.local/' + txt);
        const g = u.searchParams.get('grupo') || u.searchParams.get('sala');
        if (g) return g.trim();
      }
    } catch (e) {}
    return txt;
  }

  async function carregar() {
    let salvo = null;
    if (RPG.security && RPG.security.loadEncryptedStorage) {
      salvo = await RPG.security.loadEncryptedStorage(STORAGE_KEY);
    }
    if (Array.isArray(salvo)) {
      grupos = salvo.filter((g) => g && g.id && g.code).map((g) => ({
        id: g.id,
        code: String(g.code).trim(),
        hostPeerId: g.hostPeerId || codigoParaHostPeerId(g.code),
        name: String(g.name || 'Grupo RPG').slice(0, 40),
        icon: String(g.icon || '🐉').slice(0, 4),
        isOwner: !!g.isOwner,
        hasPassword: !!g.hasPassword,
        passwordRecord: g.passwordRecord || null,
        channels: Array.isArray(g.channels) && g.channels.length ? g.channels : canaisPadrao(),
        createdAt: Number(g.createdAt) || Date.now()
      }));
    } else {
      grupos = [];
    }
    await carregarMensagens();
    return grupos;
  }

  async function salvar() {
    if (RPG.security && RPG.security.saveEncryptedStorage) {
      await RPG.security.saveEncryptedStorage(STORAGE_KEY, grupos);
    }
    if (RPG.launcher && RPG.launcher.renderListaGruposLauncher) {
      RPG.launcher.renderListaGruposLauncher();
    }
    renderListaIconesGrupos();
  }

  // Histórico do chat fica salvo (criptografado) neste computador
  async function carregarMensagens() {
    const salvo = RPG.security && RPG.security.loadEncryptedStorage ? await RPG.security.loadEncryptedStorage(MSGS_KEY) : null;
    if (!salvo || typeof salvo !== 'object') return;
    grupos.forEach((g) => {
      if (salvo[g.id] && typeof salvo[g.id] === 'object') mensagensPorGrupo[g.id] = salvo[g.id];
    });
  }

  function agendarSalvarMensagens() {
    if (salvarMsgsTimer || !RPG.security || !RPG.security.saveEncryptedStorage) return;
    salvarMsgsTimer = setTimeout(() => {
      salvarMsgsTimer = null;
      const paraSalvar = {};
      grupos.forEach((g) => {
        const canais = mensagensPorGrupo[g.id];
        if (!canais) return;
        paraSalvar[g.id] = {};
        g.channels.filter((c) => c.type === 'text').forEach((c) => {
          const msgs = (canais[c.id] || []).filter((m) => !m.sistema).slice(-100);
          if (msgs.length) paraSalvar[g.id][c.id] = msgs;
        });
      });
      RPG.security.saveEncryptedStorage(MSGS_KEY, paraSalvar);
    }, 1200);
  }

  function obterGrupoAtivo() {
    return grupos.find((g) => g.id === grupoAtivoId) || null;
  }

  function garantirBuffersGrupo(groupId) {
    if (!mensagensPorGrupo[groupId]) mensagensPorGrupo[groupId] = {};
    if (!naoLidasPorGrupo[groupId]) naoLidasPorGrupo[groupId] = {};
  }

  function garantirCanaisAtivosValidos(grupo) {
    if (!grupo) return;
    const textos = grupo.channels.filter((c) => c.type === 'text');
    if (textos.length && !textos.some((c) => c.id === canalTextoAtivoId)) {
      canalTextoAtivoId = textos[0].id;
    }
    const vozes = grupo.channels.filter((c) => c.type === 'voice');
    if (canalVozAtivoId && !vozes.some((c) => c.id === canalVozAtivoId)) {
      sairCanalVoz();
      avisoSistema('O canal de voz em que você estava foi removido.');
    }
  }

  async function criarGrupo({ name, icon = '🐉', password = '', code = '' }) {
    const nomeLimpo = String(name || '').trim().slice(0, 40) || 'Mesa dos Amigos';
    const iconeLimpo = String(icon || '🐉').trim().slice(0, 4) || '🐉';
    const cod = String(code || gerarCodigoAmigavel()).trim().toUpperCase();
    let passwordRecord = null;
    const senhaLimpa = String(password || '').trim();
    if (senhaLimpa && RPG.security && RPG.security.hashSecret) {
      passwordRecord = await RPG.security.hashSecret(senhaLimpa);
    }

    const novo = {
      id: 'grp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      code: cod,
      hostPeerId: codigoParaHostPeerId(cod),
      name: nomeLimpo,
      icon: iconeLimpo,
      isOwner: true,
      hasPassword: !!passwordRecord,
      passwordRecord,
      channels: canaisPadrao(),
      createdAt: Date.now()
    };

    grupos.push(novo);
    await salvar();
    return novo;
  }

  async function entrarEmGrupoPorCodigo(codigoRaw, senha = '') {
    const codigo = normalizarEntradaCodigo(codigoRaw);
    if (!codigo) return null;
    const upper = codigo.toUpperCase();
    const codigoFmt = /^[A-Z]{2,6}-[A-Z0-9]{4,8}$/.test(upper) ? upper : codigo;
    const hostPeerId = codigoParaHostPeerId(codigoFmt);
    const senhaLimpa = String(senha || '').trim();

    let existente = grupos.find((g) => g.code.toUpperCase() === codigoFmt.toUpperCase() || g.hostPeerId === hostPeerId);
    if (!existente) {
      existente = {
        id: 'grp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        code: codigoFmt,
        hostPeerId,
        name: `Grupo ${codigoFmt}`,
        icon: '🎧',
        isOwner: false,
        hasPassword: !!senhaLimpa,
        passwordRecord: null,
        channels: canaisPadrao(),
        createdAt: Date.now()
      };
      grupos.push(existente);
      await salvar();
    }

    await abrirGrupo(existente.id, senhaLimpa);
    return existente;
  }

  async function removerGrupoLocal(groupId) {
    const eraAtivo = grupoAtivoId === groupId;
    if (eraAtivo && RPG.emGrupo()) await sairDoGrupo();
    grupos = grupos.filter((g) => g.id !== groupId);
    delete mensagensPorGrupo[groupId];
    delete naoLidasPorGrupo[groupId];
    senhasSessao.delete(groupId);
    if (eraAtivo) grupoAtivoId = null;
    agendarSalvarMensagens();
    await salvar();
    renderTudoDiscord();
    if (eraAtivo && RPG.launcher) RPG.launcher.abrirLauncher();
  }

  function moverAudioPanelParaDiscord(paraDiscord) {
    const panel = document.getElementById('audio-panel');
    const slot = document.getElementById('discord-audio-slot');
    if (!panel || !slot) return;
    if (paraDiscord) {
      if (!audioPanelOrigParent) {
        audioPanelOrigParent = panel.parentNode;
        audioPanelOrigNext = panel.nextSibling;
      }
      if (panel.parentNode !== slot) {
        slot.appendChild(panel);
      }
    } else if (audioPanelOrigParent && panel.parentNode !== audioPanelOrigParent) {
      if (audioPanelOrigNext && audioPanelOrigNext.parentNode === audioPanelOrigParent) {
        audioPanelOrigParent.insertBefore(panel, audioPanelOrigNext);
      } else {
        audioPanelOrigParent.appendChild(panel);
      }
    }
  }

  async function abrirGrupo(groupId, senhaEntrada = '') {
    let grupo = grupos.find((g) => g.id === groupId);
    if (!grupo) {
      if (!grupos.length) {
        grupo = await criarGrupo({ name: 'Meu Grupo RPG', icon: '🐉' });
      } else {
        grupo = grupos[0];
      }
    }

    // Clicar no grupo que já está aberto só mostra a tela dele, sem reiniciar a conexão
    const mesmoGrupo = RPG.emGrupo() && grupoAtivoId === grupo.id;
    if (!mesmoGrupo) {
      if (RPG.emGrupo()) await sairCanalVoz();
      else if (RPG.net && RPG.net.estaNaVoz()) RPG.net.sairVoz();
      if (RPG.screenshare && RPG.screenshare.estaTransmitindo()) RPG.screenshare.pararTransmissao(true);
      if (RPG.watchYt) RPG.watchYt.reiniciar();
      RPG.state.modoRpgGrupo = false;
      ultimoCanalVozId = '';
    }

    grupoAtivoId = grupo.id;
    RPG.state.activeGroupId = grupo.id;
    RPG.state.sessao = 'grupo';
    document.body.classList.add('sessao-grupo');
    garantirBuffersGrupo(grupo.id);
    garantirCanaisAtivosValidos(grupo);
    if (senhaEntrada) senhasSessao.set(grupo.id, String(senhaEntrada));

    ativarLayoutDiscord(true);
    if (!mesmoGrupo && RPG.profile) RPG.profile.definirPreferenciasLauncher({ lastGroupId: grupo.id });

    // Conecta ou hospeda via PeerJS usando o código amigável do grupo
    if (RPG.net) {
      if (grupo.isOwner) RPG.net.hospedarGrupo(grupo);
      else RPG.net.conectarEmGrupo(grupo.hostPeerId);
    }
    renderTudoDiscord();
  }

  // Encerra a sessão do grupo e devolve o app para a mesa avulsa
  async function sairDoGrupo() {
    if (!RPG.emGrupo()) return;
    await sairCanalVoz();
    if (RPG.watchYt) RPG.watchYt.reiniciar();
    RPG.state.sessao = 'mesa';
    RPG.state.modoRpgGrupo = false;
    RPG.state.activeGroupId = null;
    document.body.classList.remove('sessao-grupo');
    if (RPG.net) RPG.net.encerrarSessaoGrupo();
    definirStatusConexao('', '');
  }

  // ===== MODO RPG DENTRO DO GRUPO (LIGA E DESLIGA SEM CAIR A CHAMADA) =====
  // O dono liga para todo mundo; depois cada um entra e volta da mesa quando quiser.
  function ativarModoRpg() {
    const grupo = obterGrupoAtivo();
    if (!RPG.emGrupo() || !grupo) return;
    if (grupo.isOwner && !RPG.state.modoRpgGrupo) {
      RPG.state.modoRpgGrupo = true;
      if (RPG.net) {
        RPG.net.enviarParaTodos({ tipo: 'RPG_MODE', ativo: true });
        RPG.net.enviarMesaParaTodos();
      }
      avisoSistema('Modo RPG ativado para o grupo. A voz e as transmissões continuam.', '🎲 Modo RPG');
    }
    if (!RPG.state.modoRpgGrupo) {
      avisoSistema('O Modo RPG ainda não foi ativado pelo dono do grupo.', '🎲 Modo RPG');
      return;
    }
    ativarLayoutDiscord(false);
    if (RPG.permissions) RPG.permissions.aplicarPermissoesUI();
    if (RPG.tutorial && RPG.tutorial.abrirSePrimeiraVezNoRpg) RPG.tutorial.abrirSePrimeiraVezNoRpg();
  }

  function encerrarModoRpg() {
    const grupo = obterGrupoAtivo();
    if (!RPG.emGrupo() || !grupo || !grupo.isOwner) return;
    RPG.salvarMesaLocal();
    RPG.state.modoRpgGrupo = false;
    if (RPG.net) RPG.net.enviarParaTodos({ tipo: 'RPG_MODE', ativo: false });
    ativarLayoutDiscord(true);
    avisoSistema('Modo RPG encerrado. A mesa ficou salva para a próxima vez.', '🎲 Modo RPG');
  }

  function voltarAoDiscord() {
    if (RPG.emGrupo()) ativarLayoutDiscord(true);
  }

  function receberModoRpg(ativo) {
    const mudou = RPG.state.modoRpgGrupo !== ativo;
    RPG.state.modoRpgGrupo = ativo;
    if (mudou && ativo) {
      avisoSistema('O Mestre ativou o Modo RPG. Clique em "Entrar na mesa" quando quiser jogar.', '🎲 Modo RPG');
    } else if (mudou && !ativo) {
      if (RPG.state.appMode === 'rpg') ativarLayoutDiscord(true);
      avisoSistema('O Mestre encerrou o Modo RPG.', '🎲 Modo RPG');
    }
    renderControlesRpg();
  }

  function renderControlesRpg() {
    const grupo = obterGrupoAtivo();
    const dono = !!(grupo && grupo.isOwner);
    const ativo = !!RPG.state.modoRpgGrupo;
    const btn = document.getElementById('dc-btn-rpg');
    const btnFim = document.getElementById('dc-btn-rpg-encerrar');
    const btnFimMesa = document.getElementById('btn-encerrar-rpg');
    const aviso = document.getElementById('dc-rpg-banner');
    if (btn) {
      RPG.porIcone(btn, 'dado', ativo ? 'Abrir mesa de RPG' : 'Ativar Modo RPG');
      btn.className = ativo ? 'btn-green btn-xs' : 'btn-sec btn-xs';
      btn.classList.toggle('hidden', !grupo || (!dono && !ativo));
      btn.title = dono
        ? 'Abre o tabuleiro, as fichas e os dados para o grupo inteiro, sem sair da chamada'
        : 'Entrar na mesa de RPG do grupo, sem sair da chamada';
    }
    if (btnFim) btnFim.classList.toggle('hidden', !(dono && ativo));
    if (btnFimMesa) btnFimMesa.classList.toggle('hidden', !(dono && ativo));
    if (aviso) aviso.classList.toggle('hidden', !(ativo && !dono));
  }

  // ===== SITUAÇÃO DA CONEXÃO (FAIXA NO TOPO) =====
  function definirStatusConexao(tipo, texto) {
    statusConexao = { tipo: tipo || '', texto: texto || '' };
    const faixa = document.getElementById('dc-conn-banner');
    const txt = document.getElementById('dc-conn-text');
    const btn = document.getElementById('dc-conn-retry');
    const ponto = document.getElementById('dc-conn-dot');
    const mostrar = tipo === 'conectando' || tipo === 'reconectando' || tipo === 'erro';
    if (faixa) {
      faixa.classList.toggle('hidden', !mostrar);
      faixa.classList.toggle('erro', tipo === 'erro');
    }
    if (txt) txt.textContent = texto || '';
    if (btn) btn.classList.toggle('hidden', tipo === 'conectando');
    if (ponto) {
      ponto.className = 'dc-conn-dot ' + (tipo === 'online' ? 'on' : tipo === 'erro' ? 'off' : 'wait');
      ponto.title = tipo === 'online' ? 'Conectado' : (texto || 'Conectando...');
    }
  }

  // Aviso local no chat do grupo (não é enviado a ninguém)
  function avisoSistema(texto, autor = 'Sistema') {
    if (!obterGrupoAtivo()) return;
    registrarMensagemCanal({ channelId: canalTextoAtivoId, autor, texto, sistema: true }, false);
  }

  function ativarLayoutDiscord(ativo) {
    RPG.state.appMode = ativo ? 'discord' : 'rpg';
    document.body.classList.toggle('mode-discord', !!ativo);
    const shell = document.getElementById('discord-shell');
    if (shell) shell.classList.toggle('hidden', !ativo);
    moverAudioPanelParaDiscord(!!ativo);

    if (ativo) {
      if (!grupoAtivoId && grupos.length) grupoAtivoId = grupos[0].id;
      if (naoLidasPorGrupo[grupoAtivoId]) naoLidasPorGrupo[grupoAtivoId][canalTextoAtivoId] = 0;
      renderTudoDiscord();
    } else {
      renderBotaoVoltar();
      if (RPG.vtt) RPG.vtt.redimensionar();
      if (RPG.net) RPG.net.renderizarParticipantes();
    }
    renderControlesRpg();
    if (RPG.screenshare && RPG.screenshare.renderPalcoVideo) {
      RPG.screenshare.renderPalcoVideo();
    }
    if (RPG.watchYt && RPG.watchYt.aoMudarModoApp) {
      RPG.watchYt.aoMudarModoApp(ativo ? 'discord' : 'rpg');
    }
  }

  // ===== CANAIS DE TEXTO E VOZ (CRIAÇÃO/REMOÇÃO PELO DONO + P2P) =====
  function adicionarCanal(type, nomeRaw) {
    const grupo = obterGrupoAtivo();
    if (!grupo || !grupo.isOwner) return null;
    const limpo = type === 'text'
      ? String(nomeRaw || '').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-_áàâãéêíóôõúç]/gi, '').slice(0, 24)
      : String(nomeRaw || '').trim().slice(0, 28);
    if (!limpo) return null;

    const novo = {
      id: (type === 'text' ? 'txt_' : 'voz_') + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      name: limpo,
      type: type === 'voice' ? 'voice' : 'text'
    };
    grupo.channels.push(novo);
    salvar();
    if (RPG.net && RPG.net.enviarParaTodos) {
      RPG.net.enviarParaTodos({ tipo: 'GROUP_CHANNELS_SYNC', groupCode: grupo.code, channels: grupo.channels });
    }
    if (novo.type === 'text') selecionarCanalTexto(novo.id);
    else renderCanais();
    return novo;
  }

  function removerCanal(channelId) {
    const grupo = obterGrupoAtivo();
    if (!grupo || !grupo.isOwner) return false;
    const alvo = grupo.channels.find((c) => c.id === channelId);
    if (!alvo) return false;
    const mesmoTipo = grupo.channels.filter((c) => c.type === alvo.type);
    if (mesmoTipo.length <= 1) return false; // Sempre mantém ao menos 1 canal de cada tipo

    grupo.channels = grupo.channels.filter((c) => c.id !== channelId);
    garantirCanaisAtivosValidos(grupo);
    salvar();
    if (RPG.net && RPG.net.enviarParaTodos) {
      RPG.net.enviarParaTodos({ tipo: 'GROUP_CHANNELS_SYNC', groupCode: grupo.code, channels: grupo.channels });
    }
    renderTudoDiscord();
    return true;
  }

  function selecionarCanalTexto(channelId) {
    const grupo = obterGrupoAtivo();
    if (!grupo) return;
    if (!grupo.channels.some((c) => c.id === channelId && c.type === 'text')) return;
    canalTextoAtivoId = channelId;
    garantirBuffersGrupo(grupo.id);
    naoLidasPorGrupo[grupo.id][channelId] = 0;
    renderCanais();
    renderChatCanal();
  }

  async function entrarCanalVoz(channelId) {
    const grupo = obterGrupoAtivo();
    if (!grupo) return;
    // Sem canal escolhido: volta ao último usado ou ao primeiro da lista
    const vozes = grupo.channels.filter((c) => c.type === 'voice');
    const alvo = vozes.find((c) => c.id === channelId)
      || (!channelId && (vozes.find((c) => c.id === ultimoCanalVozId) || vozes[0]));
    if (!alvo || !RPG.net) return;
    if (alvo.id === canalVozAtivoId && RPG.net.estaNaVoz()) return;

    const entrou = await RPG.net.entrarVoz();
    // O usuário pode ter trocado de grupo enquanto o Windows pedia o microfone
    if (!entrou || obterGrupoAtivo() !== grupo) return;

    canalVozAtivoId = alvo.id;
    ultimoCanalVozId = alvo.id;
    RPG.net.definirCanalVoz(alvo.id);
    renderCanais();
    renderPalcoParticipantes();
    renderFooterPerfil();
  }

  async function sairCanalVoz() {
    canalVozAtivoId = '';
    if (RPG.net) {
      RPG.net.sairVoz();
      RPG.net.definirCanalVoz('');
    }
    renderCanais();
    renderPalcoParticipantes();
    renderFooterPerfil();
  }

  // ===== MENSAGENS ISOLADAS POR CHANNELID =====
  function registrarMensagemCanal(msg, propagar = false) {
    const grupo = obterGrupoAtivo();
    if (!grupo || !msg) return;
    const chId = msg.channelId || canalTextoAtivoId || 'txt_geral';
    garantirBuffersGrupo(grupo.id);
    if (!mensagensPorGrupo[grupo.id][chId]) mensagensPorGrupo[grupo.id][chId] = [];

    const prof = RPG.profile ? RPG.profile.getProfile() : null;
    const entrada = {
      id: msg.id || ('msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)),
      channelId: chId,
      autor: String(msg.autor || (prof && prof.displayName) || RPG.getNome()).slice(0, 40),
      username: String(msg.username || (prof && prof.username) || '').slice(0, 28),
      avatar: msg.avatar || '',
      texto: String(msg.texto || '').slice(0, 1000),
      ts: Number(msg.ts) || Date.now(),
      sistema: !!msg.sistema
    };

    const lista = mensagensPorGrupo[grupo.id][chId];
    if (lista.some((m) => m.id === entrada.id)) return;
    lista.push(entrada);
    if (lista.length > MAX_MSGS_CANAL) lista.splice(0, lista.length - MAX_MSGS_CANAL);
    if (!entrada.sistema) agendarSalvarMensagens();

    if (chId !== canalTextoAtivoId || RPG.state.appMode !== 'discord') {
      if (!entrada.sistema) naoLidasPorGrupo[grupo.id][chId] = (naoLidasPorGrupo[grupo.id][chId] || 0) + 1;
      renderCanais();
      renderBotaoVoltar();
    } else {
      renderChatCanal();
    }

    if (propagar && RPG.net && RPG.net.enviarParaTodos) {
      RPG.net.enviarParaTodos({ tipo: 'GROUP_CHAT', msg: entrada });
    }
  }

  // Na mesa de RPG, o botão de volta mostra quantas mensagens chegaram no grupo
  function renderBotaoVoltar() {
    const btn = document.getElementById('btn-voltar-discord');
    if (!btn) return;
    const total = Object.values(naoLidasPorGrupo[grupoAtivoId] || {}).reduce((a, b) => a + b, 0);
    btn.textContent = total ? `🎧 Voltar ao Discord (${total > 99 ? '99+' : total})` : '🎧 Voltar ao Discord';
  }

  function obterHistoricoMensagens() {
    const grupo = obterGrupoAtivo();
    if (!grupo) return [];
    const canais = mensagensPorGrupo[grupo.id] || {};
    const todas = [];
    grupo.channels.filter((c) => c.type === 'text').forEach((c) => {
      todas.push(...(canais[c.id] || []).filter((m) => !m.sistema).slice(-MAX_MSGS_HISTORICO));
    });
    return todas;
  }

  // Junta o histórico do dono com o que já tenho, em ordem e sem repetir
  function receberHistoricoMensagens(msgs) {
    const grupo = obterGrupoAtivo();
    if (!grupo) return;
    garantirBuffersGrupo(grupo.id);
    const canais = mensagensPorGrupo[grupo.id];
    msgs.slice(0, 2000).forEach((m) => {
      if (!m || typeof m !== 'object' || !m.id || !grupo.channels.some((c) => c.id === m.channelId && c.type === 'text')) return;
      const lista = canais[m.channelId] || (canais[m.channelId] = []);
      if (lista.some((x) => x.id === m.id)) return;
      lista.push({
        id: String(m.id).slice(0, 60),
        channelId: m.channelId,
        autor: String(m.autor || 'Membro').slice(0, 40),
        username: String(m.username || '').slice(0, 28),
        avatar: '',
        texto: String(m.texto || '').slice(0, 1000),
        ts: Number(m.ts) || Date.now(),
        sistema: false
      });
    });
    Object.values(canais).forEach((lista) => {
      lista.sort((a, b) => a.ts - b.ts);
      if (lista.length > MAX_MSGS_CANAL) lista.splice(0, lista.length - MAX_MSGS_CANAL);
    });
    agendarSalvarMensagens();
    renderChatCanal();
  }

  function enviarMensagemChatDiscord() {
    const inp = document.getElementById('dc-chat-input');
    if (!inp) return;
    const txt = inp.value.trim();
    if (!txt) return;
    inp.value = '';

    const prof = RPG.profile ? RPG.profile.getProfile() : null;
    // Suporte rápido a /r também no chat do Modo Discord
    if (/^\/(r|rolar)\s+/i.test(txt)) {
      const expr = txt.replace(/^\/(r|rolar)\s+/i, '');
      const res = RPG.rolarExpressao(expr);
      if (!res) {
        registrarMensagemCanal({ channelId: canalTextoAtivoId, autor: 'Sistema', texto: 'Formato inválido. Exemplo: /r 2d20+5', sistema: true }, false);
        return;
      }
      registrarMensagemCanal({
        channelId: canalTextoAtivoId,
        autor: (prof && prof.displayName) || RPG.getNome(),
        username: (prof && prof.username) || '',
        texto: `🎲 Rolou ${res.texto}`
      }, true);
      return;
    }

    registrarMensagemCanal({
      channelId: canalTextoAtivoId,
      autor: (prof && prof.displayName) || RPG.getNome(),
      username: (prof && prof.username) || '',
      texto: txt
    }, true);
  }

  // ===== SINCRONIZAÇÃO P2P DE GRUPO =====
  function obterSnapshotGrupo() {
    const grupo = obterGrupoAtivo();
    if (!grupo) return null;
    return {
      code: grupo.code,
      name: grupo.name,
      icon: grupo.icon,
      hasPassword: !!grupo.hasPassword,
      channels: grupo.channels
    };
  }

  function aplicarSnapshotGrupo(snap) {
    if (!snap || !snap.code) return;
    const grupo = obterGrupoAtivo();
    if (!grupo || grupo.isOwner || grupo.code.toUpperCase() !== String(snap.code).toUpperCase()) return;
    grupo.name = String(snap.name || grupo.name).slice(0, 40);
    grupo.icon = String(snap.icon || grupo.icon).slice(0, 4);
    grupo.hasPassword = !!snap.hasPassword;
    if (Array.isArray(snap.channels) && snap.channels.length) {
      grupo.channels = snap.channels.map((c) => ({
        id: String(c.id),
        name: String(c.name || 'canal').slice(0, 28),
        type: c.type === 'voice' ? 'voice' : 'text'
      }));
    }
    garantirCanaisAtivosValidos(grupo);
    salvar();
    renderTudoDiscord();
  }

  function aplicarCanaisRemotos(channels) {
    const grupo = obterGrupoAtivo();
    if (!grupo || !Array.isArray(channels) || !channels.length) return;
    grupo.channels = channels.map((c) => ({
      id: String(c.id),
      name: String(c.name || 'canal').slice(0, 28),
      type: c.type === 'voice' ? 'voice' : 'text'
    }));
    garantirCanaisAtivosValidos(grupo);
    salvar();
    renderTudoDiscord();
  }

  function solicitarSenhaGrupoChallenge(info, onResponder) {
    // Se a senha já foi digitada nesta sessão (ao entrar ou antes de uma queda), responde direto
    const grupo = obterGrupoAtivo();
    const guardada = grupo ? senhasSessao.get(grupo.id) : '';
    if (guardada) {
      senhaEmTeste = guardada;
      onResponder(guardada);
      return;
    }

    const modal = document.getElementById('group-password-modal');
    const title = document.getElementById('gp-auth-title');
    const inp = document.getElementById('gp-auth-input');
    const err = document.getElementById('gp-auth-error');
    const btnOk = document.getElementById('gp-auth-confirm');
    const btnCancel = document.getElementById('gp-auth-cancel');
    if (!modal || !inp || !btnOk) {
      onResponder('');
      return;
    }

    if (title) title.textContent = `🔒 Senha do grupo ${info.groupIcon || '🎧'} ${info.groupName || ''}`;
    inp.value = '';
    if (err) {
      err.textContent = erroSenha ? '❌ ' + erroSenha : '';
      err.classList.toggle('hidden', !erroSenha);
    }
    erroSenha = '';
    modal.classList.remove('hidden');
    setTimeout(() => inp.focus(), 50);

    const finalizar = (val) => {
      modal.classList.add('hidden');
      btnOk.onclick = null;
      if (btnCancel) btnCancel.onclick = null;
      inp.onkeydown = null;
      if (val && grupo) {
        senhaEmTeste = val;
        senhasSessao.set(grupo.id, val);
      }
      onResponder(val);
    };

    btnOk.onclick = () => finalizar(inp.value.trim());
    if (btnCancel) btnCancel.onclick = () => finalizar(null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') finalizar(inp.value.trim()); };
  }

  // A próxima pergunta de senha já abre mostrando o motivo da recusa
  function notificarErroAuthGrupo(motivo) {
    const grupo = obterGrupoAtivo();
    if (grupo && senhasSessao.get(grupo.id) === senhaEmTeste) senhasSessao.delete(grupo.id);
    erroSenha = motivo || 'Senha incorreta.';
  }

  function confirmarSenhaAceita() {
    erroSenha = '';
    const modal = document.getElementById('group-password-modal');
    if (modal) modal.classList.add('hidden');
  }

  // ===== RENDERIZAÇÃO DO MODO DISCORD (4 ÁREAS) =====
  function renderListaIconesGrupos() {
    const rail = document.getElementById('dc-groups-rail-list');
    if (!rail) return;
    rail.innerHTML = '';
    grupos.forEach((g) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dc-group-pill' + (g.id === grupoAtivoId ? ' ativo' : '');
      btn.title = `${g.name} (${g.code})${g.hasPassword ? ' 🔒' : ''}`;
      btn.textContent = g.icon || (g.name[0] || '?').toUpperCase();
      btn.onclick = () => abrirGrupo(g.id);
      rail.appendChild(btn);
    });
  }

  function renderCanais() {
    if (RPG.net && RPG.net.adiarRenderSeArrastando && RPG.net.adiarRenderSeArrastando()) return;
    const grupo = obterGrupoAtivo();
    const nomeEl = document.getElementById('dc-group-name');
    const codeEl = document.getElementById('dc-group-code');
    const listTxt = document.getElementById('dc-text-channels');
    const listVoz = document.getElementById('dc-voice-channels');
    const btnAddTxt = document.getElementById('dc-btn-add-text');
    const btnAddVoz = document.getElementById('dc-btn-add-voice');

    if (!grupo) {
      if (nomeEl) nomeEl.textContent = 'Nenhum grupo';
      if (codeEl) codeEl.textContent = '—';
      if (listTxt) listTxt.innerHTML = '';
      if (listVoz) listVoz.innerHTML = '';
      return;
    }

    if (nomeEl) nomeEl.textContent = `${grupo.icon} ${grupo.name}${grupo.hasPassword ? ' 🔒' : ''}`;
    if (nomeEl) nomeEl.title = grupo.name;
    if (codeEl) codeEl.textContent = grupo.code;
    const codVazio = document.getElementById('dc-vazio-codigo');
    if (codVazio) codVazio.textContent = grupo.code;
    if (btnAddTxt) btnAddTxt.classList.toggle('hidden', !grupo.isOwner);
    if (btnAddVoz) btnAddVoz.classList.toggle('hidden', !grupo.isOwner);

    garantirBuffersGrupo(grupo.id);
    const textos = grupo.channels.filter((c) => c.type === 'text');
    const vozes = grupo.channels.filter((c) => c.type === 'voice');

    if (listTxt) {
      listTxt.innerHTML = '';
      textos.forEach((ch) => {
        const unread = naoLidasPorGrupo[grupo.id][ch.id] || 0;
        const item = document.createElement('div');
        item.className = 'dc-channel-item' + (ch.id === canalTextoAtivoId ? ' ativo' : '') + (unread > 0 ? ' nao-lido' : '');
        item.dataset.channelId = ch.id;

        const btnMain = document.createElement('button');
        btnMain.type = 'button';
        btnMain.className = 'dc-channel-btn';
        btnMain.innerHTML = `<span class="dc-ch-hash">#</span><span class="dc-ch-name">${RPG.esc(ch.name)}</span>`;
        if (unread > 0) {
          const badge = document.createElement('span');
          badge.className = 'dc-unread-badge';
          badge.textContent = unread > 99 ? '99+' : String(unread);
          btnMain.appendChild(badge);
        }
        btnMain.onclick = () => selecionarCanalTexto(ch.id);
        item.appendChild(btnMain);

        if (grupo.isOwner && textos.length > 1) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'dc-ch-del';
          del.title = 'Remover canal de texto';
          RPG.porIcone(del, 'lixo');
          del.onclick = (e) => { e.stopPropagation(); removerCanal(ch.id); };
          item.appendChild(del);
        }
        listTxt.appendChild(item);
      });
    }

    if (listVoz) {
      listVoz.innerHTML = '';
      const participantes = RPG.state.participantes || {};
      const meuId = RPG.state.peerId;

      vozes.forEach((ch) => {
        const wrap = document.createElement('div');
        wrap.className = 'dc-voice-group';

        const item = document.createElement('div');
        item.className = 'dc-channel-item' + (ch.id === canalVozAtivoId ? ' ativo' : '');
        item.dataset.voiceChannelId = ch.id;

        const btnMain = document.createElement('button');
        btnMain.type = 'button';
        btnMain.className = 'dc-channel-btn';
        btnMain.innerHTML = `<span class="dc-ch-hash">${RPG.icone('som')}</span><span class="dc-ch-name">${RPG.esc(ch.name)}</span>`;
        btnMain.onclick = () => entrarCanalVoz(ch.id);
        item.appendChild(btnMain);

        if (grupo.isOwner && vozes.length > 1) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'dc-ch-del';
          del.title = 'Remover canal de voz';
          RPG.porIcone(del, 'lixo');
          del.onclick = (e) => { e.stopPropagation(); removerCanal(ch.id); };
          item.appendChild(del);
        }
        wrap.appendChild(item);

        // Participantes conectados neste canal de voz (com volume individual 0-200%, latência ms e selo AO VIVO)
        const membros = Object.entries(participantes).filter(([, info]) => info && (info.naVoz || info.transmitindoTela) && info.voiceChannelId === ch.id);
        if (membros.length) {
          const memWrap = document.createElement('div');
          memWrap.className = 'dc-voice-members';
          membros.forEach(([pid, info]) => {
            const ehLocal = meuId && pid === meuId;
            const row = document.createElement('div');
            row.className = 'dc-voice-member';
            row.dataset.voicePeerId = pid;

            const top = document.createElement('div');
            top.className = 'dc-vm-top';

            const av = document.createElement('div');
            av.className = 'avatar dc-vm-avatar';
            if (RPG.profile) RPG.profile.renderAvatarEmElemento(av, info.nome, ehLocal ? RPG.profile.getProfile().avatarDataUrl : (info.avatar || ''));
            top.appendChild(av);

            const nm = document.createElement('span');
            nm.className = 'dc-vm-name';
            nm.textContent = (info.nome || 'Participante') + (ehLocal ? ' (você)' : '');
            top.appendChild(nm);

            if (info.transmitindoTela) {
              const live = document.createElement('span');
              live.className = 'live-badge';
              live.textContent = 'AO VIVO';
              live.title = `Transmitindo tela (${info.telaQualidade || 'ao vivo'})`;
              top.appendChild(live);
            }

            if (!ehLocal && RPG.net && RPG.net.calcularInfoLatencia) {
              const lat = RPG.net.calcularInfoLatencia(pid);
              if (lat) {
                const b = document.createElement('span');
                b.className = `ping-badge ${lat.classe}`;
                b.textContent = lat.texto;
                b.title = lat.titulo;
                top.appendChild(b);
              }
            }

            const ico = document.createElement('span');
            RPG.porIcone(ico, iconeVoz(info));
            ico.title = textoVoz(info);
            top.appendChild(ico);
            row.appendChild(top);

            // Volume individual 0% a 200% + mute local no Modo Discord
            if (!ehLocal && RPG.net && RPG.net.obterPrefVolumePeer) {
              const pref = RPG.net.obterPrefVolumePeer(pid, info.nome);
              const volRow = document.createElement('div');
              volRow.className = 'participante-vol-row';

              const btnM = document.createElement('button');
              btnM.type = 'button';
              btnM.className = 'btn-peer-mute' + (pref.muted || pref.volume === 0 ? ' mutado' : '');
              btnM.textContent = pref.muted || pref.volume === 0 ? '🔇' : '🔊';
              btnM.onclick = () => {
                RPG.net.alternarMuteLocalPeer(pid);
                renderCanais();
              };

              const sl = document.createElement('input');
              sl.type = 'range';
              sl.min = '0';
              sl.max = '200';
              sl.step = '5';
              sl.value = String(pref.volume);
              sl.className = 'peer-vol-slider' + (pref.volume > 100 ? ' boost' : '');
              sl.oninput = () => {
                const v = Number(sl.value);
                RPG.net.definirVolumePeer(pid, v, v === 0);
                lbl.textContent = v === 0 ? 'Mudo' : `${v}%`;
                lbl.classList.toggle('boost', v > 100);
                sl.classList.toggle('boost', v > 100);
                btnM.textContent = v === 0 ? '🔇' : '🔊';
                btnM.classList.toggle('mutado', v === 0);
              };

              const lbl = document.createElement('span');
              lbl.className = 'peer-vol-label' + (!pref.muted && pref.volume > 100 ? ' boost' : '');
              lbl.textContent = pref.muted ? 'Mudo' : `${pref.volume}%`;

              volRow.appendChild(btnM);
              volRow.appendChild(sl);
              volRow.appendChild(lbl);
              row.appendChild(volRow);
            }

            memWrap.appendChild(row);
          });
          wrap.appendChild(memWrap);
        }

        listVoz.appendChild(wrap);
      });
    }
  }

  function iconeVoz(info) {
    return info.ensurdecido ? 'foneOff' : info.semMicrofone ? 'ouvir' : info.mutado ? 'micOff' : 'mic';
  }

  function textoVoz(info) {
    return info.ensurdecido ? 'Áudio desligado' : info.semMicrofone ? 'Só ouvindo' : info.mutado ? 'Mutado' : 'Na voz';
  }

  function renderPalcoParticipantes() {
    const grid = document.getElementById('dc-voice-stage-grid');
    const title = document.getElementById('dc-stage-channel-label');
    const grupo = obterGrupoAtivo();
    if (!grid) return;

    const chVoz = grupo && grupo.channels.find((c) => c.id === canalVozAtivoId && c.type === 'voice');
    const shell = document.getElementById('discord-shell');
    if (shell) shell.classList.toggle('em-voz', !!chVoz);
    if (title) {
      RPG.porIcone(title, chVoz ? 'som' : 'somOff', chVoz ? chVoz.name : 'Fora da voz');
    }

    const participantes = RPG.state.participantes || {};
    const meuId = RPG.state.peerId;
    const membros = canalVozAtivoId
      ? Object.entries(participantes).filter(([, info]) => info && (info.naVoz || info.transmitindoTela) && info.voiceChannelId === canalVozAtivoId)
      : [];

    grid.innerHTML = '';
    if (!membros.length) {
      grid.innerHTML = '<div class="dc-stage-empty">Nenhum participante no canal de voz selecionado ainda.</div>';
      return;
    }

    membros.forEach(([pid, info]) => {
      const ehLocal = meuId && pid === meuId;
      const card = document.createElement('div');
      card.className = 'dc-stage-card';
      card.dataset.stagePeerId = pid;

      const av = document.createElement('div');
      av.className = 'dc-stage-avatar';
      if (RPG.profile) {
        RPG.profile.renderAvatarEmElemento(av, info.nome, ehLocal ? RPG.profile.getProfile().avatarDataUrl : (info.avatar || ''));
      }
      card.appendChild(av);

      const nm = document.createElement('div');
      nm.className = 'dc-stage-name';
      nm.textContent = (info.nome || 'Participante') + (ehLocal ? ' (você)' : '');
      card.appendChild(nm);

      const meta = document.createElement('div');
      meta.className = 'dc-stage-meta';
      if (info.transmitindoTela) {
        const live = document.createElement('span');
        live.className = 'live-badge';
        live.textContent = 'AO VIVO';
        meta.appendChild(live);
      }
      const st = document.createElement('span');
      RPG.porIcone(st, iconeVoz(info));
      st.title = textoVoz(info);
      meta.appendChild(st);
      if (!ehLocal && RPG.net && RPG.net.calcularInfoLatencia) {
        const lat = RPG.net.calcularInfoLatencia(pid);
        if (lat) {
          const b = document.createElement('span');
          b.className = `ping-badge ${lat.classe}`;
          b.textContent = lat.texto;
          meta.appendChild(b);
        }
      }
      card.appendChild(meta);
      grid.appendChild(card);
    });
  }

  function renderChatCanal() {
    const grupo = obterGrupoAtivo();
    const header = document.getElementById('dc-chat-channel-title');
    const feed = document.getElementById('dc-chat-feed');
    if (!feed) return;

    const ch = grupo && grupo.channels.find((c) => c.id === canalTextoAtivoId && c.type === 'text');
    if (header) header.textContent = ch ? `# ${ch.name}` : '# geral';

    feed.innerHTML = '';
    if (!grupo || !ch) return;
    garantirBuffersGrupo(grupo.id);
    const msgs = mensagensPorGrupo[grupo.id][ch.id] || [];
    if (!msgs.length) {
      feed.innerHTML = `<div class="dc-chat-empty"><strong>#${RPG.esc(ch.name)}</strong>Ninguém escreveu aqui ainda. Mande a primeira mensagem.</div>`;
      return;
    }

    msgs.forEach((m) => {
      const div = document.createElement('div');
      div.className = 'dc-msg' + (m.sistema ? ' sistema' : '');
      const hora = new Date(m.ts || Date.now()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const userTag = m.username ? `<span class="dc-msg-user">@${RPG.esc(m.username)}</span>` : '';
      div.innerHTML = `
        <div class="dc-msg-head">
          <strong>${RPG.esc(m.autor)}</strong> ${userTag} <span class="dc-msg-time">${hora}</span>
        </div>
        <div class="dc-msg-body">${RPG.esc(m.texto)}</div>
      `;
      feed.appendChild(div);
    });
    feed.scrollTop = feed.scrollHeight;
  }

  function renderFooterPerfil() {
    const prof = RPG.profile ? RPG.profile.getProfile() : { displayName: 'Aventureiro', username: 'aventureiro', avatarDataUrl: '' };
    const av = document.getElementById('dc-footer-avatar');
    const nm = document.getElementById('dc-footer-name');
    const us = document.getElementById('dc-footer-user');
    const btnMute = document.getElementById('dc-btn-mute');
    const btnLeave = document.getElementById('dc-btn-leave-voice');
    const pttBadge = document.getElementById('dc-footer-ptt');

    if (RPG.profile) RPG.profile.renderAvatarEmElemento(av, prof.displayName, prof.avatarDataUrl);
    if (nm) nm.textContent = prof.displayName;
    if (us) us.textContent = '@' + prof.username;

    const naVoz = !!(RPG.net && RPG.net.estaNaVoz && RPG.net.estaNaVoz());
    const mutado = !!(RPG.net && RPG.net.estaMutadoVoz && RPG.net.estaMutadoVoz());
    const surdo = !!(RPG.net && RPG.net.estaEnsurdecido && RPG.net.estaEnsurdecido());
    const btnSurdo = document.getElementById('dc-btn-deafen');
    if (btnSurdo) {
      btnSurdo.disabled = !naVoz;
      RPG.porIcone(btnSurdo, surdo ? 'foneOff' : 'fone');
      btnSurdo.className = surdo ? 'btn-red btn-xs' : 'btn-sec btn-xs';
      btnSurdo.title = surdo ? 'Voltar a ouvir a chamada' : 'Desligar o áudio da chamada (e o seu microfone)';
    }
    if (btnMute) {
      btnMute.disabled = !naVoz;
      RPG.porIcone(btnMute, mutado ? 'micOff' : 'mic');
      btnMute.className = mutado ? 'btn-red btn-xs' : 'btn-sec btn-xs';
      btnMute.title = mutado ? 'Desmutar microfone' : 'Mutar microfone';
    }
    if (btnLeave) {
      btnLeave.disabled = !naVoz;
    }
    if (pttBadge && RPG.voiceSettings) {
      const modo = RPG.voiceSettings.getMode();
      pttBadge.textContent = modo === 'ptt' ? `PTT [${RPG.voiceSettings.getPrefs().pttBinding.label}]` : 'Voz Aberta';
    }
  }

  function atualizarIndicadorFalando(peerId, falando) {
    document.querySelectorAll(`[data-voice-peer-id="${CSS.escape(peerId)}"], [data-stage-peer-id="${CSS.escape(peerId)}"]`).forEach((el) => {
      el.classList.toggle('falando', !!falando);
    });
  }

  function renderTudoDiscord() {
    renderListaIconesGrupos();
    renderCanais();
    renderPalcoParticipantes();
    renderChatCanal();
    renderFooterPerfil();
    renderControlesRpg();
  }

  // ===== MODAIS DE CRIAR/ENTRAR EM GRUPO E CRIAR CANAL =====
  const ICONES_GRUPO = ['🐉', '⚔️', '🏰', '🔮', '🎲', '🛡️', '🍻', '🎮', '🔥', '🌙', '👑', '💀', '🐺', '🦉', '🚀', '🎧'];

  function escolherIconeGrupo(icone) {
    document.getElementById('grp-create-icon').value = icone;
    document.getElementById('grp-previa').textContent = icone;
    const caixa = document.getElementById('grp-icones');
    caixa.innerHTML = '';
    ICONES_GRUPO.forEach((i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = i;
      b.className = i === icone ? 'ativo' : '';
      b.setAttribute('aria-pressed', i === icone ? 'true' : 'false');
      b.setAttribute('aria-label', `Ícone ${i}`);
      b.onclick = () => escolherIconeGrupo(i);
      caixa.appendChild(b);
    });
  }

  function abrirModalGrupo(abaInicial = 'criar') {
    const modal = document.getElementById('group-modal');
    if (!modal) return;
    alternarAbaModalGrupo(abaInicial);
    const inpNome = document.getElementById('grp-create-name');
    const inpPass = document.getElementById('grp-create-pass');
    const inpCode = document.getElementById('grp-join-code');
    const inpJoinPass = document.getElementById('grp-join-pass');
    const err = document.getElementById('grp-modal-error');
    if (inpNome) inpNome.value = '';
    escolherIconeGrupo('🐉');
    if (inpPass) inpPass.value = '';
    if (inpCode) inpCode.value = '';
    if (inpJoinPass) inpJoinPass.value = '';
    if (err) { err.textContent = ''; err.classList.add('hidden'); }
    modal.classList.remove('hidden');
    const foco = abaInicial === 'entrar' ? inpCode : inpNome;
    if (foco) setTimeout(() => foco.focus(), 50);
  }

  function fecharModalGrupo() {
    const modal = document.getElementById('group-modal');
    if (modal) modal.classList.add('hidden');
  }

  function alternarAbaModalGrupo(aba) {
    const pCriar = document.getElementById('grp-pane-create');
    const pEntrar = document.getElementById('grp-pane-join');
    const bCriar = document.getElementById('grp-tab-create');
    const bEntrar = document.getElementById('grp-tab-join');
    const ehCriar = aba !== 'entrar';
    if (pCriar) pCriar.classList.toggle('hidden', !ehCriar);
    if (pEntrar) pEntrar.classList.toggle('hidden', ehCriar);
    if (bCriar) bCriar.setAttribute('aria-selected', String(ehCriar));
    if (bEntrar) bEntrar.setAttribute('aria-selected', String(!ehCriar));
    document.getElementById('grp-modal-title').textContent = ehCriar ? 'Criar grupo' : 'Entrar em um grupo';
    document.getElementById('grp-modal-sub').textContent = ehCriar
      ? 'O grupo já vem com canais de texto e de voz. Depois é só enviar o código aos amigos.'
      : 'Use o código que você recebeu de quem criou o grupo.';
    document.getElementById('grp-modal-error').classList.add('hidden');
  }

  function abrirModalNovoCanal(type) {
    const grupo = obterGrupoAtivo();
    if (!grupo || !grupo.isOwner) return;
    tipoNovoCanal = type === 'voice' ? 'voice' : 'text';
    const modal = document.getElementById('channel-modal');
    const titulo = document.getElementById('ch-modal-title');
    const inp = document.getElementById('ch-modal-name');
    if (!modal || !inp) return;
    if (titulo) titulo.textContent = tipoNovoCanal === 'voice' ? 'Novo canal de voz' : 'Novo canal de texto';
    inp.value = '';
    inp.placeholder = tipoNovoCanal === 'voice' ? 'Ex.: Taverna, Sala VIP' : 'Ex.: memes, lore, notas';
    modal.classList.remove('hidden');
    setTimeout(() => inp.focus(), 50);
  }

  function fecharModalNovoCanal() {
    const modal = document.getElementById('channel-modal');
    if (modal) modal.classList.add('hidden');
  }

  async function copiarConviteGrupo(botao = null) {
    const grupo = obterGrupoAtivo();
    if (!grupo) return;
    const isWeb = location.protocol.startsWith('http');
    const texto = isWeb ? `${location.origin}${location.pathname}?grupo=${grupo.code}` : grupo.code;
    const btn = botao || document.getElementById('dc-btn-copy-invite');
    const ok = !!(RPG.net && await RPG.net.copiarTexto(texto));
    if (!btn) return;
    const rotulo = btn.id === 'dc-vazio-copiar' ? 'Copiar convite' : 'Convite';
    btn.classList.add('com-aviso');
    RPG.porIcone(btn, 'convite', ok ? 'Copiado!' : grupo.code);
    clearTimeout(btn._voltar);
    btn._voltar = setTimeout(() => {
      btn.classList.remove('com-aviso');
      RPG.porIcone(btn, 'convite', rotulo);
    }, ok ? 1600 : 6000);
  }

  function init() {
    const btnAddGrp = document.getElementById('dc-btn-add-group');
    if (btnAddGrp) btnAddGrp.onclick = () => abrirModalGrupo('criar');

    const btnCopy = document.getElementById('dc-btn-copy-invite');
    if (btnCopy) btnCopy.onclick = () => copiarConviteGrupo();

    const ligar = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    ligar('dc-btn-rpg', ativarModoRpg);
    ligar('dc-vazio-entrar', () => entrarCanalVoz(''));
    ligar('dc-vazio-copiar', () => copiarConviteGrupo(document.getElementById('dc-vazio-copiar')));
    ligar('dc-vazio-tela', () => document.getElementById('dc-stage-btn-screenshare').click());
    ligar('dc-vazio-yt', () => document.getElementById('dc-stage-btn-youtube').click());

    // Enter confirma e Esc fecha as janelas de grupo
    const modalGrupo = document.getElementById('group-modal');
    if (modalGrupo) {
      modalGrupo.addEventListener('input', () => document.getElementById('grp-modal-error').classList.add('hidden'));
      modalGrupo.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') fecharModalGrupo();
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        const criando = !document.getElementById('grp-pane-create').classList.contains('hidden');
        document.getElementById(criando ? 'grp-btn-confirm-create' : 'grp-btn-confirm-join').click();
      });
    }
    ligar('dc-rpg-banner-entrar', ativarModoRpg);
    ligar('dc-btn-rpg-encerrar', encerrarModoRpg);
    ligar('btn-encerrar-rpg', encerrarModoRpg);
    ligar('btn-voltar-discord', voltarAoDiscord);
    ligar('dc-btn-deafen', () => { if (RPG.net) RPG.net.alternarEnsurdecer(); });
    ligar('dc-conn-retry', () => { if (RPG.net) RPG.net.reconectarAgora(); });

    const btnAddTxt = document.getElementById('dc-btn-add-text');
    const btnAddVoz = document.getElementById('dc-btn-add-voice');
    if (btnAddTxt) btnAddTxt.onclick = () => abrirModalNovoCanal('text');
    if (btnAddVoz) btnAddVoz.onclick = () => abrirModalNovoCanal('voice');

    const btnSend = document.getElementById('dc-chat-send');
    const inpChat = document.getElementById('dc-chat-input');
    if (btnSend) btnSend.onclick = enviarMensagemChatDiscord;
    if (inpChat) inpChat.addEventListener('keydown', (e) => { if (e.key === 'Enter') enviarMensagemChatDiscord(); });

    const btnMute = document.getElementById('dc-btn-mute');
    const btnCfg = document.getElementById('dc-btn-audio-cfg');
    const btnLeave = document.getElementById('dc-btn-leave-voice');
    const btnEditProf = document.getElementById('dc-btn-edit-profile');

    if (btnMute) btnMute.onclick = () => { if (RPG.net) RPG.net.alternarMute(); renderFooterPerfil(); };
    if (btnCfg) btnCfg.onclick = () => { if (RPG.voiceSettings) RPG.voiceSettings.abrirModal(); };
    if (btnLeave) btnLeave.onclick = () => { sairCanalVoz(); };
    if (btnEditProf) btnEditProf.onclick = () => { if (RPG.profile) RPG.profile.abrirModal(false); };

    // Modal de Grupo
    const btnGrpClose = document.getElementById('grp-modal-close');
    const btnTabC = document.getElementById('grp-tab-create');
    const btnTabJ = document.getElementById('grp-tab-join');
    const btnConfirmC = document.getElementById('grp-btn-confirm-create');
    const btnConfirmJ = document.getElementById('grp-btn-confirm-join');

    if (btnGrpClose) btnGrpClose.onclick = fecharModalGrupo;
    if (btnTabC) btnTabC.onclick = () => alternarAbaModalGrupo('criar');
    if (btnTabJ) btnTabJ.onclick = () => alternarAbaModalGrupo('entrar');

    if (btnConfirmC) {
      btnConfirmC.onclick = async () => {
        const nome = (document.getElementById('grp-create-name') || {}).value || '';
        const icon = (document.getElementById('grp-create-icon') || {}).value || '🐉';
        const pass = (document.getElementById('grp-create-pass') || {}).value || '';
        const err = document.getElementById('grp-modal-error');
        if (!nome.trim()) {
          if (err) { err.textContent = 'Informe um nome para o grupo.'; err.classList.remove('hidden'); }
          return;
        }
        if (btnConfirmC.disabled) return;
        btnConfirmC.disabled = true; // clique duplo não cria dois grupos
        try {
          const g = await criarGrupo({ name: nome, icon, password: pass });
          fecharModalGrupo();
          if (RPG.launcher) RPG.launcher.fecharLauncher();
          await abrirGrupo(g.id);
        } catch (e) {
          if (err) { err.textContent = 'Não consegui criar o grupo. Tente de novo.'; err.classList.remove('hidden'); }
        } finally {
          btnConfirmC.disabled = false;
        }
      };
    }

    if (btnConfirmJ) {
      btnConfirmJ.onclick = async () => {
        const cod = (document.getElementById('grp-join-code') || {}).value || '';
        const pass = (document.getElementById('grp-join-pass') || {}).value || '';
        const err = document.getElementById('grp-modal-error');
        if (!cod.trim()) {
          if (err) { err.textContent = 'Cole o código de convite do grupo (ex.: RPG-7K2M).'; err.classList.remove('hidden'); }
          return;
        }
        fecharModalGrupo();
        if (RPG.launcher) RPG.launcher.fecharLauncher();
        await entrarEmGrupoPorCodigo(cod, pass);
      };
    }

    // Modal de Novo Canal
    const btnChClose = document.getElementById('ch-modal-close');
    const btnChConfirm = document.getElementById('ch-modal-confirm');
    const inpChName = document.getElementById('ch-modal-name');
    if (btnChClose) btnChClose.onclick = fecharModalNovoCanal;
    const criarDoModal = () => {
      const val = inpChName ? inpChName.value.trim() : '';
      if (!val) return;
      adicionarCanal(tipoNovoCanal, val);
      fecharModalNovoCanal();
    };
    if (btnChConfirm) btnChConfirm.onclick = criarDoModal;
    if (inpChName) inpChName.addEventListener('keydown', (e) => { if (e.key === 'Enter') criarDoModal(); });
  }

  return {
    init,
    carregar,
    salvar,
    criarGrupo,
    entrarEmGrupoPorCodigo,
    removerGrupoLocal,
    abrirGrupo,
    sairDoGrupo,
    ativarLayoutDiscord,
    ativarModoRpg,
    encerrarModoRpg,
    voltarAoDiscord,
    receberModoRpg,
    definirStatusConexao,
    avisoSistema,
    obterHistoricoMensagens,
    receberHistoricoMensagens,
    confirmarSenhaAceita,
    copiarConviteGrupo,
    adicionarCanal,
    removerCanal,
    selecionarCanalTexto,
    entrarCanalVoz,
    sairCanalVoz,
    registrarMensagemCanal,
    obterSnapshotGrupo,
    aplicarSnapshotGrupo,
    aplicarCanaisRemotos,
    solicitarSenhaGrupoChallenge,
    notificarErroAuthGrupo,
    renderTudoDiscord,
    renderCanais,
    renderPalcoParticipantes,
    renderFooterPerfil,
    atualizarIndicadorFalando,
    abrirModalGrupo,
    gerarCodigoAmigavel,
    codigoParaHostPeerId,
    getGrupos: () => grupos.slice(),
    getGrupoAtivo: obterGrupoAtivo,
    getStatusConexao: () => Object.assign({}, statusConexao),
    getCanalTextoAtivoId: () => canalTextoAtivoId,
    getCanalVozAtivoId: () => canalVozAtivoId,
    getMensagensCanal: (gid, cid) => ((mensagensPorGrupo[gid] && mensagensPorGrupo[gid][cid]) || []).slice(),
    getNaoLidasCanal: (gid, cid) => (naoLidasPorGrupo[gid] && naoLidasPorGrupo[gid][cid]) || 0
  };
})();
