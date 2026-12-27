# 🐉 Távola

**Versão:** `2.4.0` — o que mudou está em [`O-QUE-FOI-FEITO.txt`](O-QUE-FOI-FEITO.txt)

Aplicativo modular de mesa virtual (VTT) para D&D 5e / 2024 e **Modo Discord (Grupos, Canais de Texto/Voz, Transmissão de Tela e YouTube Watch Together)** com comunicação **100% P2P (WebRTC / PeerJS)** sem servidor pago, pronto para rodar como **aplicativo desktop portátil no Windows (Electron)** ou diretamente no **navegador**.

## 📥 Baixar e usar

### 👉 [Baixar a versão mais recente](https://github.com/andersongsilva789/Tavola/releases/latest)

Na página que abrir, vá até **Assets** e escolha o arquivo do seu aparelho:

| Seu aparelho | Arquivo |
|---|---|
| 💻 Windows 10 ou 11 (64 bits) | `Tavola-…-Portatil.exe` |
| 📱 Android 8 ou mais novo | `Tavola-…-Android.apk` |

Os arquivos *Source code* são só para programadores.

### 💻 No Windows
1. Baixe o `.exe` e guarde em uma pasta fácil de achar. Não há instalação.
2. Dê **dois cliques** no arquivo. A primeira abertura pode demorar alguns segundos.
3. Se aparecer **"O Windows protegeu o computador"**, clique em **Mais informações** e depois em **Executar assim mesmo**. O aviso aparece porque o app não tem assinatura digital paga. Só faça isso com o arquivo baixado desta página.

### 📱 No Android
1. Abra esta página **pelo celular** e baixe o `.apk`.
2. Toque no arquivo baixado. Se o Android pedir, permita **instalar apps desta fonte**.
3. Toque em **Instalar** e abra o Távola.

> **Para atualizar no Android:** talvez seja preciso desinstalar a versão antiga, e isso apaga os dados salvos no celular. Antes, exporte sua ficha pelo app.

### 🎧 Primeira conversa com os amigos
1. Crie seu **perfil** (nome e avatar). O PIN é opcional.
2. **Uma pessoa** clica em **Criar grupo** e depois em **Copiar convite**, e manda o código para os amigos.
3. **Os outros** colam o código em **Código do convite** e clicam em **Entrar**.
4. Todos clicam em **Entrar na voz** e permitem o uso do **microfone**.

### 🎲 Jogar RPG
1. Quem criou o grupo clica em **Ativar Modo RPG**.
2. Os outros clicam em **Entrar na mesa**. A chamada continua normalmente.
3. **Imagem no token:** clique no token e depois em **🎭 Galeria** (elfo, anão, goblin, lobo e outras).
4. **Hexágonos:** na barra do tabuleiro, o Mestre troca **⬜ Quadrado** por **⬡ Hexagonal**. Cada mapa lembra a sua escolha.
5. **Monstros:** no **Escudo do Mestre**, busque em português ou inglês (precisa de internet).

### 🆘 Problemas comuns

| Problema | O que fazer |
|---|---|
| Não consigo entrar no grupo | O app de quem criou o grupo precisa estar **aberto**. Confira também o código e a senha. |
| A conexão falha ou some gente | Todos precisam estar na **mesma versão** do app. |
| Ninguém me ouve | No Windows: **Configurações → Privacidade e segurança → Microfone** e libere os aplicativos da área de trabalho. No Android: permita o microfone nas configurações do app. |
| A transmissão de tela trava | Use a qualidade **720p 30fps**. |
| Eco durante a transmissão | Desligue **Transmitir também o som do computador**. |

---

## Recursos incluídos
- **🚀 Tela Inicial (Launcher) & Perfil Local Seguro:** Escolha entre **👑 Mestre**, **🛡️ Jogador** ou **🎧 Modo Discord** ao abrir. Perfil local (nome, `@usuário`, avatar e PIN opcional) e grupos salvos com criptografia local (`safeStorage` do Electron / Web Crypto `AES-GCM`) e senhas protegidas por **PBKDF2-SHA256 (120.000 iterações)** + desafio com `nonce` (sem trafegar senhas em texto puro no P2P).
- **🎧 Grupos (Modo Discord), a tela principal:** Grupos com código (`RPG-XXXX`), senha opcional, canais de texto com histórico salvo, canais de voz isolados, **várias transmissões de tela ao mesmo tempo** (720p 30fps, 720p 60fps e 1080p 60fps, com som do computador opcional) e **YouTube sincronizado** por canal. Quem não tem microfone entra só ouvindo.
- **🎲 Modo RPG dentro do grupo:** Quem criou o grupo clica em **Ativar Modo RPG** quando quiser jogar. A mesa abre para todos, e a chamada e as telas continuam.
- **🗺️ Tabuleiro Virtual (VTT):** Galeria com 5 terrenos dark fantasy 100% offline + biblioteca local **"Meus Mapas"** (IndexedDB), pan/zoom, **grid quadrado ou hexagonal** (`1 espaço = 1,5m`, lembrado em cada mapa), tokens arrastáveis com **galeria de 43 imagens prontas** ou retratos comprimidos em chunks de 16KB (ou DiceBear), barra de HP, escala por tamanho (`1x1` até `4x4`), régua de distância, **Medidores de Área de Magia** (Cone, Esfera, Cubo e Linha), **Ping no Mapa** (`Alt+Clique` ou clique longo), Névoa de Guerra e Handouts sincronizados.
- **✨ Condições Visuais & Combate Tático:** 14 condições de D&D 5e/2024 com ícones nos tokens e na faixa de Iniciativa, efeito de Invisibilidade e tooltip de regras; **Faixa de Iniciativa** recolhível no topo do VTT com anel pulsante no turno ativo e alerta sonoro `"É o seu turno!"`; **Barra de Ações de Combate** para iniciantes com economia do turno integrada ao **Modo Batalha** (preview fantasma e fila de aprovação do Mestre).
- **🎲 Dados 3D Offline Sincronizados:** Overlay transparente (`@3d-dice/dice-box` embutido offline em `assets/dice-box/`) com física primeiro → resultado idêntico no chat/P2P, fallback 2D/CSS, destaque para 20 Natural / 1 Natural, sigilo para `/gm` e toggle **🎲 3D: ON/OFF**.
- **🔊 Canal de Voz P2P & Configurações de Áudio (⚙️):** Voz estilo Discord via WebRTC com **Voz Aberta ou Push-to-Talk** (atalho configurável de teclado ou botões extras do mouse), seleção ao vivo de **Entrada (Microfone via `replaceTrack`)** e **Saída (Fone/Alto-falante via `setSinkId`)**, **volume individual por participante de 0% a 200%** (`GainNode`), indicador de **latência (`ms`)** via heartbeat e **reconexão automática com backoff**.
- **🎵 Trilha Sonora P2P:** Sincronizada por timestamp usando **YouTube IFrame Player API** (com playlist local) ou **Áudio Local** (MP3/OGG/WAV enviado em chunks de 16KB em faixa Web Audio separada da voz), com **controle de volume individual para cada jogador**.
- **📜 Ficha D&D 2024 & Assistentes:** Atributos, salvaguardas, 18 perícias e ataques clicáveis, **Assistente de Criação** (com teste de 5 perguntas + distribuição guiada), **🎲 Ficha Aleatória**, **Level Up guiado** exclusivo do Mestre (com histórico de snapshots e campo de nível travado para jogadores) e **Exportar/Importar Ficha (`.json`)**.
- **📚 Compêndio 100% Offline:** 344 magias e truques (0º ao 9º círculo) em cartões ilustrados, 440 habilidades de classe, 11 Raças/Espécies e 16 Classes (12 oficiais + 4 Homebrews) com busca instantânea e filtros.
- **🛡️ Escudo do Mestre:** **Gerador de NPC Instantâneo** (100% offline, segredos privados do Mestre, invocação direta no VTT/Iniciativa e lista "NPCs Salvos"), **Bestiário Open5e v2 (SRD 2024 + SRD 5.1)** com busca em português ou inglês, Controle de Nível da Mesa, **Backup & Restauração da Campanha (`.json`)** completo ou leve, geradores do Guia do Mestre e Caderno de Campanha.
- **❓ Tutorial Interativo:** Onboarding guiado em 5 etapas na primeira abertura (revisável a qualquer momento pelo botão `?`).

---

## Para programadores: rodar o código no Windows (Electron)

### 1. Pré-requisito
Instale o **Node.js LTS** (versão 18 ou superior):
- Baixe em: https://nodejs.org
- Durante a instalação, mantenha as opções padrão marcadas (incluindo **Add to PATH**).

### 2. Abrir a pasta do projeto
Copie ou clone o projeto para uma pasta de sua preferência.

### 3. Instalar as dependências
1. Abra a pasta do projeto no Explorador de Arquivos.
2. Clique na barra de endereço da pasta, digite `powershell` e pressione **Enter**.
3. Execute:

```powershell
npm install
```

*(A primeira instalação baixa o Electron, `electron-builder` e `@3d-dice/dice-box` — pode levar 1 a 2 minutos.)*

### 4. Abrir o aplicativo em modo de desenvolvimento
```powershell
npm start
```

### 5. Gerar o executável portátil (`.exe`) para enviar aos jogadores
```powershell
npm run build:win
```

Ao terminar, o executável portátil será gerado em:
```text
dist\Tavola-2.4.0-Portatil.exe
```

> **Dica:** Você pode encaminhar **apenas esse arquivo `.exe`** para seus jogadores no Windows — eles **não** precisarão instalar Node.js nem configurar nada, basta dar dois cliques no `.exe`!

### Atalhos úteis no App Desktop
- `F11` — Alternar tela cheia.
- `F12` ou `Ctrl + Shift + I` — Abrir/fechar console de depuração (DevTools).

> **Permissão de Microfone no Windows:** O app já solicita e libera automaticamente o microfone para o canal de voz WebRTC. Caso não capture áudio, verifique em **Configurações do Windows → Privacidade e segurança → Microfone** se o acesso a microfone para aplicativos da área de trabalho está ativado.

---

## Para programadores: publicar uma versão nova

1. Mude a versão em `package.json` e em `android/app/build.gradle` (`versionName` e `versionCode`).
2. Envie para a branch `main`.

O workflow `.github/workflows/publicar-release.yml` compila o `.exe` e o APK e publica os dois em [Releases](https://github.com/andersongsilva789/Tavola/releases). O `build-android-apk.yml` gera um APK de teste a cada envio, na aba **Actions**.

> **Nota para celulares Android:** O layout adapta automaticamente para tela estreita (com barras de navegação inferiores no Modo RPG e no Modo Discord, botão grande **"🎙️ Segurar para Falar"** no Push-to-Talk e gestos de toque no Tabuleiro VTT). A transmissão de tela fica disponível para quem está no PC, mas jogadores no Android podem **assistir** às transmissões normalmente.

---

## Como rodar no Navegador (sem instalar Node.js)

### Opção A — Servidor local com Python (recomendado para microfone e Dados 3D)
Abra um terminal dentro da pasta `mesa-rpg-online` e execute:

```powershell
cd mesa-rpg-online
python -m http.server 8000
```

Depois abra **http://localhost:8000** no Chrome, Edge ou Firefox.

*(Alternativamente, use a extensão **Live Server** do VS Code no arquivo `mesa-rpg-online/index.html`.)*

### Opção B — Colocar online grátis com HTTPS (Netlify Drop)
1. Acesse https://app.netlify.com/drop
2. Arraste apenas a subpasta **`mesa-rpg-online`** para a área indicada.
3. Abra o link `https://...netlify.app` gerado e clique em **🔗 Convite** para enviar o link direto da sala (`?sala=ID`) aos jogadores.

---

## Como usar com o seu grupo
1. Na tela inicial, clique em **➕ Criar Grupo**. Envie o **Convite** (código) para os amigos, que digitam o código em **Entrar**.
2. Clique em um canal de voz para conversar e em **🖥️ Transmitir Tela** para mostrar a tela.
3. Para jogar, quem criou o grupo clica em **🎲 Ativar Modo RPG**, e os outros clicam em **Entrar na mesa**. **🎧 Voltar ao Discord** troca de tela sem sair da mesa, e **⏹ Encerrar RPG** desliga a mesa para todos.

> O grupo fica no ar enquanto o aplicativo de quem o criou estiver aberto. Se essa pessoa sair, quem já está em chamada continua se ouvindo, e o grupo volta sozinho quando ela reabrir.

## Como conectar em uma mesa avulsa (sem grupo)
1. **Mestre (Host):** Abra o app, digite seu nome no campo superior direito e clique em **🔗 Convite** para copiar o **ID da Sala** (ou link de convite, na versão web).
2. **Jogadores:** Abram o app, digitem seu nome, colem o ID do Mestre no campo **"Cole o ID do Mestre..."** e cliquem em **Entrar**.
3. **Voz e Áudio:** Cada participante clica em **🎙️ Entrar** no bloco *Canal de Voz P2P* e pode clicar em **⚙️** para configurar **Voz Aberta / Push-to-Talk**, Microfone e Saída de Áudio.
4. **Trilha Sonora:** O Mestre clica em **⚙️ Fonte** no bloco *Trilha Sonora* para carregar um vídeo do YouTube ou um arquivo MP3/OGG/WAV (até 8 MB). Cada jogador ajusta seu próprio volume no slider individual.

### Comandos do Chat
- `/r 2d20+5`, `/r 4d6kh3` ou `/rolar 3d6` — Rolagem pública (com Dados 3D) para toda a mesa.
- `/gm 1d20+3` — Rolagem secreta enviada apenas para o Mestre.
- `/acao <descrição>` — Solicita uma ação no Modo Batalha (ou registra no chat).

---

## Testes
```powershell
npm test
```

## Estrutura de pastas
```text
├── README.md                  # Este guia
├── O-QUE-FOI-FEITO.txt        # Mudanças da versão 2.4.0
├── package.json               # Versão e comandos (start, test, build:win)
├── electron/                  # Janela do Windows, captura de tela e ícone
├── android/                   # Projeto Android (Capacitor)
├── scripts/                   # Coleta offline do Compêndio SRD
├── tests/                     # Testes das regras de jogo
├── dist/                      # Executável gerado (fora do Git)
└── mesa-rpg-online/           # O aplicativo
    ├── index.html
    ├── css/styles.css
    ├── assets/                # Cartões de magia, imagens dos tokens e dados 3D offline
    ├── data/                  # Raças, classes, magias, mapas, condições e NPCs
    └── js/
        ├── nucleo/            # Estado, segurança, perfil, rede P2P e inicialização
        ├── grupo/             # Grupos, transmissão de tela, YouTube, trilha e ajustes de voz
        ├── rpg/               # Tabuleiro, ficha, combate, iniciativa, dados, monstros e compêndio
        ├── interface/         # Tela inicial e tutorial
        └── vendor/            # PeerJS
```
