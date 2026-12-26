window.RPG = window.RPG || {};

// Ícones de traço usados nos grupos e na tela inicial. No HTML: <button data-ico="mic">Texto</button>
(function () {
  const T = {
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    micOff: '<path d="M15 9.5V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.8 3.2M12 18v3M4 3l16 17"/>',
    fone: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="5" height="7" rx="2"/><rect x="16" y="14" width="5" height="7" rx="2"/>',
    foneOff: '<path d="M4 15v-3a8 8 0 0 1 2-5.3M9 4.6A8 8 0 0 1 20 12v3M4 3l16 17"/><rect x="3" y="14" width="5" height="7" rx="2"/><path d="M16 16v3a2 2 0 0 0 2 2"/>',
    sair: '<path d="M3 14c5-5 13-5 18 0l-2.5 3-4-1.5v-2.7a10 10 0 0 0-5 0v2.7L5.500 17z"/>',
    tela: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    parar: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="4"/><path d="M10 9l5 3-5 3z"/>',
    dado: '<path d="M12 2.500l8.500 5v9L12 21.500l-8.500-5v-9z"/><path d="M12 7l5 8.500H7zM12 2.500V7M3.500 7.500L7 15.500M20.500 7.500L17 15.500"/>',
    ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    lapis: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
    casa: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    lixo: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    som: '<path d="M4 9.500v5h3.500L12 19V5L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
    somOff: '<path d="M4 9.500v5h3.500L12 19V5L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
    convite: '<circle cx="9" cy="8" r="4"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0M19 8v6M16 11h6"/>',
    enviar: '<path d="M4 4l17 8-17 8 3-8zM7 12h7"/>',
    seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    ouvir: '<path d="M7 9a5 5 0 0 1 10 0c0 4-4 4.500-4 8a3 3 0 0 1-5.500 1.500M10 9.500a2 2 0 0 1 4 0c0 1.500-1.500 2-2 3"/>'
  };

  RPG.icone = (nome) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${T[nome] || ''}</svg>`;

  // Troca o conteúdo de um botão por ícone + texto (o texto nunca é lido como HTML)
  RPG.porIcone = function (el, nome, texto) {
    if (!el) return;
    el.innerHTML = RPG.icone(nome);
    if (texto) {
      const s = document.createElement('span');
      s.textContent = texto;
      el.appendChild(s);
    }
  };

  document.querySelectorAll('[data-ico]').forEach((el) => RPG.porIcone(el, el.dataset.ico, el.textContent.trim()));
})();
