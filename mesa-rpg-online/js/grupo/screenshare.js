window.RPG = window.RPG || {};

window.RPG.screenshare = (function () {
  const STORAGE_KEY = 'rpg_screenshare_prefs';

  const PRESETS = {
    '720p30': {
      id: '720p30',
      label: '720p · 30fps',
      desc: 'Leve / Recomendado',
      width: 1280,
      height: 720,
      fps: 30,
      maxBitrate: 2500000
    },
    '720p60': {
      id: '720p60',
      label: '720p · 60fps',
      desc: 'Fluido para jogos',
      width: 1280,
      height: 720,
      fps: 60,
      maxBitrate: 4000000
    },
    '1080p60': {
      id: '1080p60',
      label: '1080p · 60fps',
      desc: 'Alta qualidade',
      width: 1920,
      height: 1080,
      fps: 60,
      maxBitrate: 6500000
    }
  };

  let prefs = {
    quality: '720p30',
    includeAudio: false,
    viewerVolume: 80,
    viewerMuted: false
  };

  let sourcesCache = [];
  let selectedSourceId = '';
  let localStream = null;
  let localMeta = null;

  // Todas as transmissões que chegam até mim, inclusive a minha. Várias pessoas podem transmitir ao mesmo tempo
  const streams = new Map(); // peerId -> { peerId, stream, ownerName, qualityLabel, voiceChannelId, isLocal }
  let focoId = ''; // transmissão que está em destaque no palco
  const anuncios = new Map(); // peerId -> { ownerName, qualityLabel } recebidos por SCREEN_START
  const ocultosPeloUsuario = new Set(); // peerIds que o usuário parou de assistir para poupar internet
  const pedidosEm = new Map(); // peerId -> quando pedi a transmissão pela última vez

  function transmissaoEmFoco() {
    return streams.get(focoId) || null;
  }

  // Quem está ao vivo e eu posso assistir (mesmo canal, no grupo), com ou sem vídeo chegando
  function listarTransmissoes() {
    const lista = Array.from(streams.values());
    const meuId = RPG.state.peerId;
    Object.entries(RPG.state.participantes || {}).forEach(([pid, info]) => {
      if (!info || !info.transmitindoTela || pid === meuId || streams.has(pid)) return;
      if (RPG.net && !RPG.net.peerPodeOuvirNoCanal(pid)) return;
      const an = anuncios.get(pid) || {};
      lista.push({
        peerId: pid,
        stream: null,
        ownerName: String(info.nome || an.ownerName || 'Participante'),
        qualityLabel: String(info.telaQualidade || an.qualityLabel || ''),
        isLocal: false,
        oculta: ocultosPeloUsuario.has(pid)
      });
    });
    return lista;
  }

  function removerStream(peerId) {
    streams.delete(peerId);
    if (focoId !== peerId) return;
    // Mostra outra transmissão que já esteja chegando, de preferência a de outra pessoa
    const resto = Array.from(streams.values());
    const prox = resto.find((s) => !s.isLocal) || resto[0];
    focoId = prox ? prox.peerId : '';
  }

  function focarTransmissao(peerId) {
    if (!streams.has(peerId)) { voltarAssistir(peerId); return; }
    focoId = peerId;
    if (RPG.watchYt) RPG.watchYt.selecionarAbaPalco('screen');
    renderPalcoVideo();
  }

  function carregarPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        if (p.quality && PRESETS[p.quality]) prefs.quality = p.quality;
        if (typeof p.includeAudio === 'boolean') prefs.includeAudio = p.includeAudio;
        if (Number.isFinite(Number(p.viewerVolume))) {
          prefs.viewerVolume = Math.max(0, Math.min(100, Math.round(Number(p.viewerVolume))));
        }
        if (typeof p.viewerMuted === 'boolean') prefs.viewerMuted = p.viewerMuted;
      }
    } catch (e) {}
  }

  function salvarPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch (e) {}
  }

  function estaNoElectronComCapturer() {
    return typeof window.mesaDesktop?.getScreenSources === 'function';
  }

  function podeTransmitirNesteDispositivo() {
    if (estaNoElectronComCapturer()) return true;
    const plat = typeof window.Capacitor?.getPlatform === 'function' ? window.Capacitor.getPlatform() : '';
    if (plat === 'android' || plat === 'ios') return false;
    if (/android|iphone|ipad|ipod/i.test(navigator.userAgent || '')) return false;
    return typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  }

  function contarEspectadoresNoCanal() {
    const participantes = RPG.state.participantes || {};
    const meuId = RPG.state.peerId;
    const modoDiscord = RPG.emGrupo();
    const meuCanal = RPG.state.voiceChannelId || '';
    let count = 0;
    Object.entries(participantes).forEach(([pid, info]) => {
      if (!info || (meuId && pid === meuId)) return;
      if (modoDiscord) {
        if (meuCanal && info.naVoz && info.voiceChannelId === meuCanal) count++;
      } else {
        count++;
      }
    });
    return count;
  }

  function atualizarAvisoMesh() {
    const warn = document.getElementById('ss-mesh-warning');
    if (!warn) return;
    const espectadores = contarEspectadoresNoCanal();
    const mostrar = prefs.quality === '1080p60' && espectadores >= 4;
    warn.classList.toggle('hidden', !mostrar);
    if (mostrar) {
      warn.textContent = `⚠️ Atenção: em 1080p · 60fps com ${espectadores} espectadores no canal, o modo P2P Mesh multiplica o uso do seu upload. Considere 720p · 30fps se notar travamentos.`;
    }
  }

  function atualizarBotoesTransmissao() {
    const ativo = !!localStream;
    const suportaEnvio = podeTransmitirNesteDispositivo();
    const avisoMobile = document.getElementById('ss-mobile-viewer-hint');
    if (avisoMobile) avisoMobile.classList.toggle('hidden', suportaEnvio);

    const botoes = [
      document.getElementById('dc-btn-screenshare'),
      document.getElementById('dc-stage-btn-screenshare'),
      document.getElementById('btn-rpg-screenshare')
    ];
    botoes.forEach((btn) => {
      if (!btn) return;
      if (!suportaEnvio && !ativo) {
        btn.disabled = true;
        btn.classList.add('ss-unavailable-mobile');
        btn.title = 'Transmissão disponível no PC; você pode assistir normalmente';
        if (btn.id === 'dc-stage-btn-screenshare') {
          RPG.porIcone(btn, 'tela', 'Só no PC');
          btn.className = 'btn-sec btn-xs ss-unavailable-mobile';
        } else if (btn.id === 'btn-rpg-screenshare') {
          btn.textContent = '🖥️ PC';
          btn.className = 'btn-sec btn-xs ss-unavailable-mobile';
        } else {
          RPG.porIcone(btn, 'tela');
          btn.className = 'btn-sec btn-xs ss-unavailable-mobile';
        }
        return;
      }

      btn.disabled = false;
      btn.classList.remove('ss-unavailable-mobile');
      if (btn.id === 'dc-btn-screenshare') {
        RPG.porIcone(btn, ativo ? 'parar' : 'tela');
        btn.title = ativo ? 'Parar Transmissão de Tela' : 'Transmitir Tela';
        btn.className = ativo ? 'btn-red btn-xs' : 'btn-sec btn-xs';
      } else if (btn.id === 'btn-rpg-screenshare') {
        btn.textContent = ativo ? '⏹️ Parar Tela' : '🖥️ Tela';
        btn.title = ativo ? 'Parar Transmissão de Tela' : 'Transmitir Tela para a mesa';
        btn.className = ativo ? 'btn-red btn-xs' : 'btn-sec btn-xs';
      } else {
        RPG.porIcone(btn, ativo ? 'parar' : 'tela', ativo ? 'Parar transmissão' : 'Transmitir tela');
        btn.className = ativo ? 'btn-red btn-xs' : 'btn-amber btn-xs';
      }
    });
  }

  function renderFontesModal() {
    const gridScreens = document.getElementById('ss-screens-grid');
    const gridWindows = document.getElementById('ss-windows-grid');
    const webNote = document.getElementById('ss-web-note');
    const btnStart = document.getElementById('ss-btn-start');
    if (!gridScreens || !gridWindows) return;

    const temElectron = estaNoElectronComCapturer();
    if (webNote) webNote.classList.toggle('hidden', temElectron);

    if (!temElectron) {
      gridScreens.innerHTML = '<div class="ss-empty">No navegador, clique em "Iniciar Transmissão" para abrir o seletor nativo de telas/janelas.</div>';
      gridWindows.innerHTML = '';
      if (btnStart) btnStart.disabled = false;
      return;
    }

    const telas = sourcesCache.filter((s) => s.kind === 'screen');
    const janelas = sourcesCache.filter((s) => s.kind !== 'screen');

    if (!selectedSourceId && sourcesCache.length) {
      selectedSourceId = (telas[0] || sourcesCache[0]).id;
    } else if (selectedSourceId && !sourcesCache.some((s) => s.id === selectedSourceId)) {
      selectedSourceId = sourcesCache.length ? sourcesCache[0].id : '';
    }

    const renderLista = (container, lista, vazioTxt) => {
      container.innerHTML = '';
      if (!lista.length) {
        container.innerHTML = `<div class="ss-empty">${vazioTxt}</div>`;
        return;
      }
      lista.forEach((src) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'ss-source-card' + (src.id === selectedSourceId ? ' ativo' : '');
        card.dataset.sourceId = src.id;
        card.innerHTML = `
          <div class="ss-thumb-wrap">
            ${src.thumbnail ? `<img src="${src.thumbnail}" alt="${RPG.esc(src.name)}" />` : '<div class="ss-thumb-fallback">🖥️</div>'}
          </div>
          <span class="ss-source-name" title="${RPG.esc(src.name)}">${RPG.esc(src.name)}</span>
        `;
        card.onclick = () => {
          selectedSourceId = src.id;
          renderFontesModal();
        };
        container.appendChild(card);
      });
    };

    renderLista(gridScreens, telas, 'Nenhum monitor encontrado.');
    renderLista(gridWindows, janelas, 'Nenhuma janela aberta disponível.');
    if (btnStart) btnStart.disabled = !selectedSourceId;
  }

  async function atualizarListaFontes() {
    const errEl = document.getElementById('ss-modal-error');
    if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }
    if (!estaNoElectronComCapturer()) {
      sourcesCache = [];
      renderFontesModal();
      return [];
    }
    try {
      const lista = await window.mesaDesktop?.getScreenSources?.();
      sourcesCache = Array.isArray(lista) ? lista : [];
    } catch (e) {
      sourcesCache = [];
    }
    renderFontesModal();
    return sourcesCache;
  }

  function renderPresetsModal() {
    document.querySelectorAll('[data-ss-quality]').forEach((btn) => {
      const ativo = btn.dataset.ssQuality === prefs.quality;
      btn.classList.toggle('ativo', ativo);
      btn.className = (ativo ? 'btn-amber' : 'btn-sec') + ' ss-quality-btn' + (ativo ? ' ativo' : '');
    });
    const chkAudio = document.getElementById('ss-chk-audio');
    if (chkAudio) chkAudio.checked = !!prefs.includeAudio;
    atualizarAvisoMesh();
  }

  async function abrirModal() {
    // Se já estiver transmitindo, clicar no botão encerra imediatamente
    if (localStream) {
      pararTransmissao(true);
      return;
    }

    if (!podeTransmitirNesteDispositivo()) {
      notificarMensagemDiscreta('📱 Transmissão disponível no PC; você pode assistir normalmente.');
      return;
    }

    // No grupo, a transmissão é do canal de voz: entra em um se ainda não estiver em nenhum
    if (RPG.emGrupo() && !RPG.state.voiceChannelId && RPG.groups) {
      await RPG.groups.entrarCanalVoz('');
      if (!RPG.state.voiceChannelId) return;
    }

    const modal = document.getElementById('screenshare-modal');
    if (!modal) return;
    renderPresetsModal();
    modal.classList.remove('hidden');
    await atualizarListaFontes();
  }

  function fecharModal() {
    const modal = document.getElementById('screenshare-modal');
    if (modal) modal.classList.add('hidden');
  }

  async function capturarStreamTela(sourceId, preset, includeAudio) {
    let audioFallbackAviso = false;

    const tentarGetDisplayMedia = async (comAudio) => {
      if (estaNoElectronComCapturer() && typeof window.mesaDesktop?.prepareScreenSource === 'function') {
        await window.mesaDesktop.prepareScreenSource({ sourceId, includeAudio: comAudio });
      }
      if (typeof navigator.mediaDevices?.getDisplayMedia !== 'function') {
        throw new Error('Captura de tela indisponível neste dispositivo.');
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: preset.width, max: preset.width },
          height: { ideal: preset.height, max: preset.height },
          frameRate: { ideal: preset.fps, max: preset.fps }
        },
        // Som do jogo/vídeo: sem os filtros de voz e sem devolver as vozes da própria chamada (eco), quando suportado
        audio: comAudio
          ? { restrictOwnAudio: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
          : false
      });
      return stream;
    };

    const tentarChromeDesktop = async (comAudio) => {
      const constraints = {
        audio: comAudio
          ? {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: sourceId
            }
          }
          : false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
            maxWidth: preset.width,
            maxHeight: preset.height,
            maxFrameRate: preset.fps
          }
        }
      };
      return await navigator.mediaDevices.getUserMedia(constraints);
    };

    const capturarTentativa = async (comAudio) => {
      if (estaNoElectronComCapturer() && sourceId) {
        if (navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
          try {
            return await tentarGetDisplayMedia(comAudio);
          } catch (e) {
            return await tentarChromeDesktop(comAudio);
          }
        }
        return await tentarChromeDesktop(comAudio);
      }
      return await tentarGetDisplayMedia(comAudio);
    };

    let stream = null;
    if (includeAudio) {
      try {
        stream = await capturarTentativa(true);
        audioFallbackAviso = !stream.getAudioTracks().length;
      } catch (e) {
        // Cancelar o seletor do navegador não é falha de áudio: não abre o seletor de novo
        if (!estaNoElectronComCapturer() && e && e.name === 'NotAllowedError') throw e;
        // Fallback automático para vídeo apenas (sem derrubar a transmissão)
        audioFallbackAviso = true;
        stream = await capturarTentativa(false);
      }
    } else {
      stream = await capturarTentativa(false);
    }

    // Aplica constraints de FPS/resolução na track de vídeo quando suportado
    const vTrack = stream && stream.getVideoTracks ? stream.getVideoTracks()[0] : null;
    if (vTrack && typeof vTrack.applyConstraints === 'function') {
      try {
        await vTrack.applyConstraints({
          width: { max: preset.width },
          height: { max: preset.height },
          frameRate: { ideal: preset.fps, max: preset.fps }
        });
      } catch (e) {}
    }

    return { stream, audioFallbackAviso };
  }

  let iniciando = false;
  async function iniciarTransmissao() {
    if (iniciando) return;
    iniciando = true;
    const btnStart = document.getElementById('ss-btn-start');
    if (btnStart) btnStart.disabled = true;
    try {
      await capturarETransmitir();
    } finally {
      iniciando = false;
      if (btnStart) btnStart.disabled = false;
    }
  }

  async function capturarETransmitir() {
    const errEl = document.getElementById('ss-modal-error');
    if (errEl) { errEl.textContent = ''; errEl.classList.add('hidden'); }

    const preset = PRESETS[prefs.quality] || PRESETS['720p30'];
    try {
      const { stream, audioFallbackAviso } = await capturarStreamTela(selectedSourceId, preset, !!prefs.includeAudio);
      if (!stream || !stream.getVideoTracks().length) {
        throw new Error('Nenhuma faixa de vídeo foi capturada.');
      }

      fecharModal();
      // Saiu do canal de voz enquanto escolhia a tela: não transmite para ninguém
      if (RPG.emGrupo() && !RPG.state.voiceChannelId) {
        stream.getTracks().forEach((t) => t.stop());
        notificarMensagemDiscreta('Entre em um canal de voz para transmitir a tela.');
        return;
      }
      ativarStreamLocal(stream, preset);

      if (audioFallbackAviso) {
        notificarMensagemDiscreta('⚠️ Áudio do sistema indisponível nesta captura — transmitindo apenas vídeo.');
      }
    } catch (err) {
      if (err && err.name === 'NotAllowedError' && !estaNoElectronComCapturer()) return; // seletor cancelado
      if (errEl) {
        errEl.textContent = '❌ Não foi possível iniciar a transmissão: ' + (err && err.message ? err.message : err);
        errEl.classList.remove('hidden');
      }
    }
  }

  function ativarStreamLocal(stream, preset) {
    pararTransmissao(false);

    const p = preset || PRESETS[prefs.quality] || PRESETS['720p30'];
    const meuId = RPG.state.peerId || 'local';
    const ownerName = RPG.getNome ? RPG.getNome() : 'Você';

    localStream = stream;
    localMeta = {
      kind: 'screen',
      peerId: meuId,
      ownerName,
      voiceChannelId: RPG.emGrupo() ? (RPG.state.voiceChannelId || '') : '',
      qualityId: p.id,
      qualityLabel: p.label,
      width: p.width,
      height: p.height,
      fps: p.fps,
      maxBitrate: p.maxBitrate
    };

    // Se a janela compartilhada fechar ou o usuário parar pelo sistema, limpa automaticamente
    const vTrack = stream.getVideoTracks()[0];
    if (vTrack) {
      // Até 30fps prioriza nitidez (texto, mapa); a 60fps prioriza fluidez (jogo, vídeo)
      try { vTrack.contentHint = p.fps > 30 ? 'motion' : 'detail'; } catch (e) {}
      vTrack.onended = () => {
        pararTransmissao(true);
      };
    }

    streams.set(meuId, {
      peerId: meuId,
      stream: localStream,
      ownerName,
      qualityLabel: p.label,
      isLocal: true
    });
    if (!transmissaoEmFoco()) focoId = meuId;

    if (RPG.net && RPG.net.iniciarTransmissaoTela) {
      RPG.net.iniciarTransmissaoTela(localStream, localMeta);
    }

    atualizarBotoesTransmissao();
    renderPalcoVideo();
    notificarMensagemDiscreta(`🖥️ Você iniciou uma transmissão de tela (${p.label}).`);
  }

  function pararTransmissao(notificar = true) {
    const estavaAtivo = !!localStream;
    if (localStream) {
      try {
        localStream.getTracks().forEach((t) => {
          t.onended = null;
          t.stop();
        });
      } catch (e) {}
    }
    localStream = null;
    localMeta = null;

    Array.from(streams.values()).filter((s) => s.isLocal).forEach((s) => removerStream(s.peerId));

    if (estavaAtivo && RPG.net && RPG.net.pararTransmissaoTela) {
      RPG.net.pararTransmissaoTela(notificar);
    }

    atualizarBotoesTransmissao();
    renderPalcoVideo();
  }

  // ===== RECEBIMENTO E PALCO DE VÍDEO (ESPECTADORES) =====
  function registrarAnuncioRemoto(peerId, meta) {
    if (!peerId || !meta) return;
    anuncios.set(peerId, {
      ownerName: String(meta.ownerName || 'Participante').slice(0, 48),
      qualityLabel: String(meta.qualityLabel || '').slice(0, 24)
    });
    // Uma transmissão nova sempre aparece, mesmo que a anterior da mesma pessoa tenha sido recolhida
    ocultosPeloUsuario.delete(peerId);
    renderTransmissoes();
  }

  function receberStreamRemota(peerId, stream, meta = {}) {
    if (!peerId || !stream) return;
    if (ocultosPeloUsuario.has(peerId)) return;

    streams.set(peerId, {
      peerId,
      stream,
      ownerName: String((RPG.state.participantes[peerId] && RPG.state.participantes[peerId].nome) || meta.ownerName || 'Participante').slice(0, 48),
      qualityLabel: String(meta.qualityLabel || '').slice(0, 24),
      voiceChannelId: String(meta.voiceChannelId || ''),
      isLocal: false
    });
    pedidosEm.delete(peerId);
    // Só assume o palco se nada estiver sendo assistido (ver a própria tela não conta)
    const foco = transmissaoEmFoco();
    if (!foco || foco.isLocal) focoId = peerId;

    const vTrack = stream.getVideoTracks && stream.getVideoTracks()[0];
    if (vTrack) {
      vTrack.onended = () => {
        const atual = streams.get(peerId);
        if (atual && atual.stream === stream) limparStreamRemota(peerId);
      };
    }
    renderPalcoVideo();
  }

  function limparStreamRemota(peerId) {
    if (!peerId) return;
    const info = RPG.state.participantes[peerId];
    if (!info || !info.transmitindoTela) {
      anuncios.delete(peerId);
      ocultosPeloUsuario.delete(peerId);
    }
    if (streams.has(peerId) && !streams.get(peerId).isLocal) removerStream(peerId);
    renderPalcoVideo();
  }

  function aoTrocarCanalVoz() {
    // No grupo, trocar ou sair do canal de voz encerra a transmissão própria e as que vinham do outro canal
    if (!RPG.emGrupo()) return;
    if (localStream) pararTransmissao(true);
    ocultosPeloUsuario.clear();
    anuncios.clear();
    Array.from(streams.keys()).forEach(removerStream);
    renderPalcoVideo();
  }

  function recolherTransmissaoAtual() {
    const atual = transmissaoEmFoco();
    if (!atual) return;
    if (atual.isLocal) {
      pararTransmissao(true);
      return;
    }
    ocultosPeloUsuario.add(atual.peerId);
    removerStream(atual.peerId);
    if (RPG.net && RPG.net.pararDeAssistirTela) RPG.net.pararDeAssistirTela(atual.peerId);
    renderPalcoVideo();
  }

  function voltarAssistir(peerId) {
    if (!peerId) return;
    ocultosPeloUsuario.delete(peerId);
    focoId = peerId;
    pedidosEm.set(peerId, Date.now());
    if (RPG.net && RPG.net.solicitarAssistirTela) {
      RPG.net.solicitarAssistirTela(peerId);
    }
    renderPalcoVideo();
    setTimeout(renderTransmissoes, 8200);
  }

  function aplicarVolumeNoVideo(videoEl, isLocal) {
    if (!videoEl) return;
    if (isLocal) {
      // Preview local sempre mudo para evitar eco/microfonia
      videoEl.muted = true;
      videoEl.volume = 0;
      return;
    }
    videoEl.muted = !!prefs.viewerMuted || prefs.viewerVolume === 0;
    videoEl.volume = Math.max(0, Math.min(1, prefs.viewerVolume / 100));
    const outId = RPG.voiceSettings ? RPG.voiceSettings.getOutputDeviceId() : '';
    if (outId && typeof videoEl.setSinkId === 'function') {
      videoEl.setSinkId(outId).catch(() => {});
    }
  }

  function aplicarDispositivoSaida(deviceId) {
    [document.getElementById('dc-screen-video'), document.getElementById('rpg-screen-video')].forEach((vid) => {
      if (vid && typeof vid.setSinkId === 'function') {
        vid.setSinkId(deviceId || '').catch(() => {});
      }
    });
  }

  function atualizarControlesVolumeViewer() {
    const pares = [
      { sl: 'dc-screen-volume', lbl: 'dc-screen-vol-label', btn: 'dc-screen-mute', vid: 'dc-screen-video' },
      { sl: 'rpg-screen-volume', lbl: 'rpg-screen-vol-label', btn: 'rpg-screen-mute', vid: 'rpg-screen-video' }
    ];
    pares.forEach(({ sl, lbl, btn, vid }) => {
      const elSl = document.getElementById(sl);
      const elLbl = document.getElementById(lbl);
      const elBtn = document.getElementById(btn);
      const elVid = document.getElementById(vid);
      if (elSl) elSl.value = String(prefs.viewerVolume);
      if (elLbl) elLbl.textContent = prefs.viewerMuted ? 'Mudo' : `${prefs.viewerVolume}%`;
      if (elBtn) elBtn.textContent = (prefs.viewerMuted || prefs.viewerVolume === 0) ? '🔇' : '🔊';
      const emFoco = transmissaoEmFoco();
      if (elVid && emFoco) aplicarVolumeNoVideo(elVid, emFoco.isLocal);
    });
  }

  // Faixa com todas as transmissões ao vivo: miniatura, nome e clique para trocar
  function renderTransmissoes() {
    const lista = listarTransmissoes();
    const emFoco = transmissaoEmFoco();
    ['dc-live-strip', 'rpg-live-strip'].forEach((id) => {
      const faixa = document.getElementById(id);
      if (!faixa) return;
      const visivel = lista.length > (emFoco ? 1 : 0);
      faixa.classList.toggle('hidden', !visivel);
      const usados = new Set();
      if (visivel) {
        lista.forEach((t) => {
          usados.add(t.peerId);
          let card = Array.from(faixa.children).find((c) => c.dataset.livePeer === t.peerId);
          if (!card) {
            card = document.createElement('button');
            card.type = 'button';
            card.className = 'live-card';
            card.dataset.livePeer = t.peerId;
            card.innerHTML = '<span class="live-card-thumb"><video muted autoplay playsinline></video><span class="live-card-ico">🖥️</span></span><span class="live-card-name"></span><span class="live-card-sub"></span>';
            card.onclick = () => focarTransmissao(t.peerId);
            faixa.appendChild(card);
          }
          const vid = card.querySelector('video');
          if (vid.srcObject !== t.stream) {
            vid.srcObject = t.stream;
            vid.muted = true;
            if (t.stream) vid.play().catch(() => {});
          }
          card.classList.toggle('ativo', !!emFoco && emFoco.peerId === t.peerId);
          card.classList.toggle('sem-video', !t.stream);
          card.querySelector('.live-card-name').textContent = t.ownerName + (t.isLocal ? ' (você)' : '');
          const esperando = !t.stream && !t.oculta && Date.now() - (pedidosEm.get(t.peerId) || 0) < 8000;
          card.querySelector('.live-card-sub').textContent = t.stream ? '● AO VIVO' : esperando ? '⏳ Conectando...' : '▶ Assistir';
          card.title = t.stream ? `Ver a tela de ${t.ownerName}` : `Começar a assistir ${t.ownerName}`;
        });
      }
      Array.from(faixa.children).forEach((c) => {
        if (usados.has(c.dataset.livePeer)) return;
        const v = c.querySelector('video');
        if (v) v.srcObject = null;
        c.remove();
      });
    });
  }

  function renderPalcoVideo() {
    const placeholder = document.getElementById('dc-stage-placeholder');
    const stageWrap = document.getElementById('dc-screen-stage');
    const dcVideo = document.getElementById('dc-screen-video');
    const dcOwner = document.getElementById('dc-screen-owner');
    const dcQual = document.getElementById('dc-screen-quality');
    const dcVolWrap = document.getElementById('dc-screen-vol-wrap');
    const dcHideBtn = document.getElementById('dc-screen-hide');

    const rpgViewer = document.getElementById('rpg-screen-viewer');
    const rpgVideo = document.getElementById('rpg-screen-video');
    const rpgOwner = document.getElementById('rpg-screen-owner');
    const rpgQual = document.getElementById('rpg-screen-quality');
    const rpgVolWrap = document.getElementById('rpg-screen-vol-wrap');

    const modoDiscord = RPG.state.appMode === 'discord';
    const activeViewer = transmissaoEmFoco();

    if (activeViewer && activeViewer.stream) {
      // Modo Discord: exibe no palco central
      if (placeholder) placeholder.classList.add('hidden');
      if (stageWrap) stageWrap.classList.remove('hidden');

      if (dcOwner) dcOwner.textContent = activeViewer.ownerName + (activeViewer.isLocal ? ' (sua tela)' : '');
      if (dcQual) dcQual.textContent = activeViewer.qualityLabel;
      if (dcVolWrap) dcVolWrap.classList.toggle('hidden', !!activeViewer.isLocal);
      if (dcHideBtn) {
        dcHideBtn.textContent = activeViewer.isLocal ? '⏹️ Parar' : '👁️ Parar de assistir';
      }

      if (dcVideo && modoDiscord) {
        if (dcVideo.srcObject !== activeViewer.stream) dcVideo.srcObject = activeViewer.stream;
        aplicarVolumeNoVideo(dcVideo, activeViewer.isLocal);
        dcVideo.play().catch(() => {});
      } else if (dcVideo && dcVideo.srcObject) {
        dcVideo.srcObject = null; // a mesma transmissão está no outro visualizador: evita som dobrado
      }

      // Modo RPG: exibe no visualizador compacto flutuante quando não está no Modo Discord
      if (rpgViewer) {
        rpgViewer.classList.toggle('hidden', modoDiscord);
        if (!modoDiscord && rpgVideo) {
          if (rpgVideo.srcObject !== activeViewer.stream) rpgVideo.srcObject = activeViewer.stream;
          aplicarVolumeNoVideo(rpgVideo, activeViewer.isLocal);
          rpgVideo.play().catch(() => {});
        } else if (rpgVideo && rpgVideo.srcObject) {
          rpgVideo.srcObject = null;
        }
      }
      if (rpgOwner) rpgOwner.textContent = activeViewer.ownerName + (activeViewer.isLocal ? ' (sua tela)' : '');
      if (rpgQual) rpgQual.textContent = activeViewer.qualityLabel;
      if (rpgVolWrap) rpgVolWrap.classList.toggle('hidden', !!activeViewer.isLocal);
    } else {
      if (stageWrap) stageWrap.classList.add('hidden');
      if (placeholder) placeholder.classList.remove('hidden');
      if (dcVideo && dcVideo.srcObject) dcVideo.srcObject = null;

      if (rpgViewer) rpgViewer.classList.add('hidden');
      if (rpgVideo && rpgVideo.srcObject) rpgVideo.srcObject = null;

    }

    renderTransmissoes();
    atualizarBotoesTransmissao();
    atualizarControlesVolumeViewer();
    if (RPG.watchYt && RPG.watchYt.sincronizarPalcoCompartilhado) {
      RPG.watchYt.sincronizarPalcoCompartilhado();
    }
  }

  function alternarTelaCheia(elId) {
    const el = document.getElementById(elId);
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (typeof el.requestFullscreen === 'function') {
        el.requestFullscreen().catch(() => {});
      }
    } catch (e) {}
  }

  function notificarMensagemDiscreta(txt) {
    if (RPG.state.appMode === 'discord' && RPG.groups) {
      RPG.groups.avisoSistema(txt, '🖥️ Transmissão');
    } else if (RPG.logSistema) {
      RPG.logSistema(txt);
    }
  }

  function init() {
    carregarPrefs();

    const btnDcFoot = document.getElementById('dc-btn-screenshare');
    const btnDcStage = document.getElementById('dc-stage-btn-screenshare');
    const btnRpg = document.getElementById('btn-rpg-screenshare');
    if (btnDcFoot) btnDcFoot.onclick = () => abrirModal();
    if (btnDcStage) btnDcStage.onclick = () => abrirModal();
    if (btnRpg) btnRpg.onclick = () => abrirModal();

    const btnClose = document.getElementById('ss-modal-close');
    const btnCancel = document.getElementById('ss-btn-cancel');
    const btnRefresh = document.getElementById('ss-btn-refresh');
    const btnStart = document.getElementById('ss-btn-start');
    const chkAudio = document.getElementById('ss-chk-audio');

    if (btnClose) btnClose.onclick = fecharModal;
    if (btnCancel) btnCancel.onclick = fecharModal;
    if (btnRefresh) btnRefresh.onclick = () => atualizarListaFontes();
    if (btnStart) btnStart.onclick = () => iniciarTransmissao();
    if (chkAudio) {
      chkAudio.onchange = () => {
        prefs.includeAudio = !!chkAudio.checked;
        salvarPrefs();
      };
    }

    document.querySelectorAll('[data-ss-quality]').forEach((btn) => {
      btn.onclick = () => {
        const q = btn.dataset.ssQuality;
        if (PRESETS[q]) {
          prefs.quality = q;
          salvarPrefs();
          renderPresetsModal();
        }
      };
    });

    // Controles do palco Discord
    const dcFs = document.getElementById('dc-screen-fullscreen');
    const dcHide = document.getElementById('dc-screen-hide');
    const dcVol = document.getElementById('dc-screen-volume');
    const dcMute = document.getElementById('dc-screen-mute');
    if (dcFs) dcFs.onclick = () => alternarTelaCheia('dc-screen-stage');
    if (dcHide) dcHide.onclick = recolherTransmissaoAtual;
    if (dcVol) {
      dcVol.oninput = () => {
        prefs.viewerVolume = Math.max(0, Math.min(100, Number(dcVol.value) || 0));
        prefs.viewerMuted = prefs.viewerVolume === 0;
        salvarPrefs();
        atualizarControlesVolumeViewer();
      };
    }
    if (dcMute) {
      dcMute.onclick = () => {
        prefs.viewerMuted = !prefs.viewerMuted;
        salvarPrefs();
        atualizarControlesVolumeViewer();
      };
    }

    // Controles do visualizador no Modo RPG
    const rpgFs = document.getElementById('rpg-screen-fullscreen');
    const rpgHide = document.getElementById('rpg-screen-hide');
    const rpgVol = document.getElementById('rpg-screen-volume');
    const rpgMute = document.getElementById('rpg-screen-mute');
    if (rpgFs) rpgFs.onclick = () => alternarTelaCheia('rpg-screen-viewer');
    if (rpgHide) rpgHide.onclick = recolherTransmissaoAtual;
    if (rpgVol) {
      rpgVol.oninput = () => {
        prefs.viewerVolume = Math.max(0, Math.min(100, Number(rpgVol.value) || 0));
        prefs.viewerMuted = prefs.viewerVolume === 0;
        salvarPrefs();
        atualizarControlesVolumeViewer();
      };
    }
    if (rpgMute) {
      rpgMute.onclick = () => {
        prefs.viewerMuted = !prefs.viewerMuted;
        salvarPrefs();
        atualizarControlesVolumeViewer();
      };
    }

    atualizarBotoesTransmissao();
    renderPalcoVideo();
  }

  return {
    init,
    PRESETS,
    abrirModal,
    fecharModal,
    atualizarListaFontes,
    iniciarTransmissao,
    ativarStreamLocal,
    pararTransmissao,
    registrarAnuncioRemoto,
    receberStreamRemota,
    limparStreamRemota,
    aoTrocarCanalVoz,
    recolherTransmissaoAtual,
    focarTransmissao,
    listarTransmissoes,
    renderTransmissoes,
    voltarAssistir,
    aplicarDispositivoSaida,
    renderPalcoVideo,
    atualizarAvisoMesh,
    estaTransmitindo: () => !!localStream,
    podeTransmitirNesteDispositivo,
    getLocalMeta: () => localMeta ? Object.assign({}, localMeta) : null,
    getActiveViewer: () => (transmissaoEmFoco() ? Object.assign({}, transmissaoEmFoco()) : null),
    getPrefs: () => Object.assign({}, prefs),
    setQualityParaTeste: (q) => {
      if (PRESETS[q]) { prefs.quality = q; salvarPrefs(); renderPresetsModal(); }
    }
  };
})();
