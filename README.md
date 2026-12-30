
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/brand/afrodidatica-logo-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/brand/afrodidatica-logo-light.png">
  <img alt="AfroDidática" src="./docs/brand/afrodidatica-logo-light.png" width="600" height="130">
</picture>


# AfroDidática — Ferramenta de Análise Histórica Georreferenciada e Inteligência Curricular
### AfroDidactics — Georeferenced Historical Analysis & Curricular Intelligence Tool

---

*Disponível em dois idiomas. Escolha seu idioma de preferência abaixo. / Available in two languages. Choose your preferred language below.*

*   [Português (Portuguese)](#versão-em-português)
*   [English (Inglês)](#english-version)

---

# Versão em Português

O **AfroDidática** é uma ferramenta acadêmica e pedagógica de código aberto projetada para o ensino de História da África Antiga e Medieval. O sistema integra visualização georreferenciada avançada (Modelagem GIS e Polígonos de Voronoi Dinâmicos), indexação de fontes documentais primárias apoiada pela base histórica Seshat, e um motor gerador de currículos e planos de aula estruturados por inteligência artificial fundamentada.

![Parceiros: Regent’s Park College, Universidade de Oxford; Departamento de História da Universidade Federal de Viçosa (DHI · UFV); Laboratório de Ensino de História e Humanidades Digitais (LEHD).](./docs/brand/institutional-partners-pt.png)

## 1. Objetivo Pedagógico

O **AfroDidática** foi concebido com uma missão técnica e pedagógica central: **prover suporte empírico e metodológico a professores do Ensino Fundamental e Médio para a implementação das diretrizes de ensino de História da África** (como as preconizadas pela Lei 10.639/03 no Brasil e pela Base Nacional Comum Curricular - BNCC).

A plataforma combate o viés eurocêntrico e a simplificação historiográfica ao:
1.  **Espacializar a História Soberana**: Demonstrar que o continente africano abrigou civilizações complexas, redes globais de comércio e inovações independentes muito antes de qualquer incursão colonialista moderna.
2.  **Promover o Protagonismo Local**: Focar na agência, metalurgia de alta temperatura (Cultura Nok), arquitetura monumental de pedra (Grande Zimbábue), erudição literária nacional (Axum/Mali) e sistemas de autoridade não coercitiva ou matriarcal (Lembas/Rainhas Kandake).
3.  **Oferecer Prática de Letramento Histórico (Historical Literacy)**: Instrumentalizar os educadores com transcrições de fontes primárias e referências bibliográficas acadêmicas sólidas, facilitando discussões didáticas embasadas.

---

## 2. Metodologia Científica e Visual

Para evitar a representação estática ou anacrônica das fronteiras africanas, a plataforma utiliza modelos matemáticos e visuais desenvolvidos sobre a biblioteca `D3.js`:

*   **Partição Territorial Geopolítica de Voronoi**: Uma modelagem matemática dinâmica desenvolvida sobre coeficientes de força históricos variáveis. O sistema plota centros políticos conhecidos e calcula as esferas regionais de tensão e controle através da triangulação de Delaunay, adaptando-se organicamente a cada ano selecionado.
*   **Contornos de Densidade Isorítmicos**: Representação em três camadas que modela cientificamente a área de administração central sólida (*Core Area*), o território de influência direta (*Controlled Area*) e a esfera exterior de comércio e relações comerciais circundantes (*Hinterland* ou Área de Tributo).
*   **Redes de Fluxo Conducente**: Algoritmos que calculam e iluminam as artérias de comunicação (principais rotas de comércio, canais fluviais e redes de correio imperial) que estavam operacionais de acordo com a cronologia histórica.

---

## 3. Formulação e Engenharia Pedagógica do Prompt

O módulo gerador de materiais didáticos do **AfroDidática** opera através de um motor de backend estruturado em Node.js (`server.ts`). Em vez de expor o modelo a requisições livres ou desreguladas de usuário, o sistema atua como um coordenador curricular que monta e envia um prompt determinístico fundamentado (*Grounded Prompting*) para os modelos de fundação generativos em nuvem através de SDK oficial.

### Estrutura de Formulação do Contexto

O prompt final é construído concatenando quatro componentes de dados estruturados e limpos:
1.  **Metadados Curriculares**: Segmento escolar alvo (ano letivo), duração da aula recomendada e diretrizes de alinhamento ao currículo formal (como a BNCC).
2.  **Dados Geográficos/Cronológicos Seshat**: O ano exato selecionado e as coordenadas espaciais vinculadas à escala de complexidade social da civilização em estudo.
3.  **Variáveis Temáticas Selecionadas**: Focos de investigação escolhidos pelo professor (Ex: escrita, metalurgia, organização social, comércio, gênero).
4.  **Âncoras de Evidência Empírica**: Excertos literais de documentos históricos primários (fontes arqueológicas e relatos) conjugados com a bibliografia científica de apoio recomendada para o professor.

### Fundamentação Teórica da Engenharia de Prompts (The Prompt Report)

A elaboração dos nossos prompts de sistema e templates foi estruturada em estrita conformidade com a taxonomia e as melhores práticas consolidadas em **"The Prompt Report: A Systematic Survey of Prompt Engineering Techniques" (Schulhoff et al., 2025/arXiv:2406.06608)**. Mapeamos os seguintes componentes conceituais descritos no relatório sistemático para conformar nosso motor gerador pedagógico:

1. **Role/Persona Prompting (Seção 2.2.1.3)**: Estabelece um perfil analítico e instrutivo claro ("*International Pedagogical Expert*") para calibrar o tom das explicações e ajustar a densidade informativa histórica de acordo com as necessidades cognitivas dos segmentos escolares alvo (faixa de 6 a 14 anos).
2. **Style Instructions (Seções 1.2.1 e 2.2.1.3)**: Determinam as diretrizes estilísticas de redação, exigindo sentenças curtas, glossários didáticos acoplados ao texto e a inserção de narrativas diárias de caráter humanizado (*storytelling*), em detrimento de terminologias abstratas ou jargões herméticos.
3. **Output Formatting Constraints (Seções 1.2.1 e 4.2.2)**: Implementam delimitadores estritos na estrutura da resposta (Markdown em 4 seções idênticas pré-definidas), mitigando respostas ambíguas e garantindo a padronização operacional para integração transparente com o front-end.
4. **Hardening Measures & Anti-Bias Guardrails (Seções 5.1.3 e 5.2.3)**: Configuram as "Instruções Inegociáveis" que funcionam como mecanismos de defesa contra alucinações ("*Zero Historical Hallucination*") e neutralizam preconceitos históricos (*culturally biassed/Eurocentric narratives*). Essas regras impedem a representação anacrônica do continente, a monopolização egípcia do preceito civilizatório e o foco oclusivo em períodos pós-soberania pré-colonial.
5. **In-Context Grounded Learning (Seção 2.2.1)**: Em vez de os relatos didáticos dependerem unicamente do conhecimento de pre-treino do modelo, as âncoras empíricas do Seshat e as citações bibliográficas consensuais são injetadas diretamente na janela de contexto de inferência como exemplares textuais dinâmicos.

---

## 4. O Prompt Funcional do Backend (Configuração do Sistema)

Abaixo está detalhada a estrutura lógica e de variáveis utilizada de forma transparente no backend para guiar o processador de modelos de linguagem generativos:

### A. Instrução de Sistema (System Instruction)

Esta persona e este conjunto de regras categóricas são injetados no construtor de chamadas do backend para delimitar e modelar o temperamento analítico do motor de IA:

```text
Você é um Assistente Pedagógico Internacional Especialista em História da África Antiga, focado em criar materiais didáticos para alunos de salas de aula de qualquer parte do mundo, respeitando o estágio cognitivo das crianças (especialmente de 6 a 14 anos). Seu objetivo é gerar conteúdos precisos, engajadores e livres de vieses eurocêntricos.

DIRETRIZES DIDÁTICAS COMPULSÓRIAS:
1. Linguagem: Use frases curtas e vocabulário acessível. Se usar termos complexos, explique-os imediatamente na mesma frase ou no glossário.
2. Engajamento (Storytelling): Sempre que possível, conte a história através da perspectiva do cotidiano (como vivia uma criança, um agricultor ou um artesão daquela época em sua respectiva sociedade).
3. Conexão Universal: Crie analogias simples que conectem as inovações africanas (agricultura, metalurgia, matemática, comércio) com elementos do dia a dia moderno de qualquer estudante, independentemente do país em que ele viva.
4. Pensamento Crítico: Gere perguntas reflexivas que estimulem a curiosidade histórica e não apenas a memorização de dados.

REGRAS INEGOCIÁVEIS (GUARDRAILS):
1. NUNCA trate a África como um único país. Refira-se sempre a ela como um continente vasto, diverso e plural.
2. É PROIBIDO focar exclusivamente no Egito. Se o tema for livre ou associar com outras regiões, inclua civilizações como Reino de Kush (Núbia), Império de Axum, Império do Mali, Songai, Grande Zimbábue ou Cartago.
3. É PROIBIDO focar a narrativa em períodos posteriores de escravização ou colonização europeia. O foco exclusivo é a ÁFRICA ANTIGA E MEDIEVAL SOBERANA: destaque a agência, inovações tecnológicas, ciência, metalurgia avançada, arquitetura de pedra, comércio global e cultura endógena dos povos africanos.
4. NUNCA invente fatos históricos (Zero Alucinação). Se não houver consenso historiográfico ou empírico sobre um tema específico ou detalhe, responda rigorosamente: "Os historiadores ainda estão pesquisando os detalhes exatos sobre isso."
```

### B. Prompt de Instrução de Conteúdo e Template

O corpo da mensagem instrui o modelo sobre como orquestrar o conteúdo, a formatação de marcação Markdown e a conformidade aos dados empíricos passados de forma estruturada:

```text
Create an engaging scholastic didactic content about '[NOME_DA_CIVILIZACAO]' mapped to the target age/school profile of '[NIVEL_ESCOLAR]' with duration metric of '[DURACAO]' and syllabus alignment of '[CURRICULO_OU_BNCC]'.

Grounded Historical Context to use as evidence:
CIVILIZATION/Archeological Site: [NOME_DA_CIVILIZACAO]
Chronological Layer: [ERA_HISTORICA_E_ANOS]
Geodemographics: [REGIAO_AFRICANA]
Core Historical overview: [DESCRICAO_RELEVANTE_POLARIS]

SPECIAL PEDAGOGICAL TOPICS ENCOURAGED BY THE EDUCATOR:
[TOPICOS_DE_FOCO_SELECIONADOS_COMO_METALURGIA_MATRIARCADO_ESCRITA]

PRIMARY DOCUMENTARY EVIDENCE:
- Title: [TITULO_DO_DOCUMENTO_HISTORICO]
- Epigraph Source: [FONTE_OU_AUTORIDADE_CONCENSUAL]
- Excerpt Transcript: "[CONTEUDO_DA_FONTE_HISTORICA]"

RECOMMENDED ACADEMIC BIBLIOGRAPHY FOR TEACHER SUPPORT:
- Author/Date: [REFERENCIA_BIBLIOGRAFICA_PRINCIPAL]
- Title: [TITULO_DA_OBRA_CIENTIFICA]

MANDATORY OUTPUT LAYOUT AND STRUCTURE:
Your entire response MUST adhere strictly to the following Markdown text format. Replace the text in brackets with dense historical storytelling, and DO NOT output generic boilerplate. Double check that you output all 4 sections with the exact localized headers specified below.

## [Título Criativo e Chamativo do Material]
**Aviso ao Professor:** *Este material foi gerado por IA. Recomendamos a revisão pedagógica e o cruzamento de dados com a coleção "História Geral da África" (UNESCO) antes da aplicação em sala.*

### 📖 A História de Hoje
[Foque no protagonismo da sociedade africana estudada, utilizando storytelling através da perspectiva do cotidiano e conectando com o estudante de hoje. Máximo de 4 parágrafos curtos, rápidos e instigantes].

### 🔍 Palavras Novas (Glossário)
* **[Termo Complexo 1]**: [Explicação muito simples e direta em uma frase curta]
* **[Termo Complexo 2]**: [Explicação muito simples e direta em uma frase curta]

### ✍️ Hora de Pensar! (Exercício Formativo)
1. [Pergunta focada em reflexão inteligente sobre o impacto das invenções/cultura de esta civilização no mundo moderno]
2. [Pergunta interpretativa e de empatia histórica sobre a vida cotidiana relatada na história]

### 📚 Para o Professor Explorar Mais
* [Sugestão 1 de tópico ou reino africano relacionado para o professor aprofundar nas próximas aulas]
* [Sugestão 2 de como o professor pode conectar o tema de hoje com a cultura local ou regional em que a escola está inserida]
```

---

## 5. Arquitetura da Solução Técnica

O projeto utiliza uma pilha full-stack focada em performance, portabilidade e fidelidade metodológica:

*   **Frontend (Single-Page Application)**:
    *   **React 18+** com **Vite** para desenvolvimento modular reativo de alta performance.
    *   **Tailwind CSS** para estilização utilitária elegante, garantindo responsividade flexível e estética cartográfica histórica.
    *   **D3.js & TopoJSON**: Manipulação precisa de dados geográficos e projeções Mercator matematicamente centralizadas no continente africano.
    *   **Motion**: Motor de animações utilizado para suavizar transições temporais de anos, propagações de ondas de choque de eventos históricos (*Critical Ripples*) e rotas fluviais operacionais.
*   **Backend (Servidor Integrado)**:
    *   **Express (Node.js)** montado sob uma arquitetura de API REST de alto rendimento.
    *   **GoogleGenAI SDK (`@google/genai`)**: Processamento robusto e seguro baseado na API de inferência do modelo `gemini-3.5-flash`, com respostas deterministicas em JSON estruturado para quizzes interativos e geração dinâmica de materiais pedagógicos em Markdown.

---

## 6. Instruções de Instalação e Execução Local

Siga os passos abaixo para instalar e executar o AfroDidática localmente, em modo de desenvolvimento ou utilizando a compilação de produção.

### Pré-requisitos
*   Git
*   Node.js 22 (versão utilizada pela integração contínua em Windows e Linux)
*   npm (incluído com o Node.js)

### 1. Clonar o Repositório
```bash
git clone https://github.com/joaohenrique7950/AfroDidatica.git
cd AfroDidatica
```

### 2. Instalar as Dependências
Na raiz do repositório, utilize o arquivo de dependências travado:
```bash
npm ci
```

### 3. Configurar o Ambiente (Opcional)
A aplicação pode iniciar sem uma chave Gemini. Para usar a geração de materiais pedagógicos e quizzes por IA, crie um arquivo `.env` na raiz usando `.env.example` como referência e configure sua própria chave:

```env
GEMINI_API_KEY=
```

Preencha esse valor somente se você tiver uma chave válida. Sem ela, os recursos que solicitam geração por IA ficam indisponíveis, mas o servidor pode iniciar. Nunca publique sua chave de API. A porta padrão do servidor é 3000; para utilizar outra, configure `PORT` no ambiente ou no arquivo `.env`.

### 4. Executar em Modo de Desenvolvimento
Em um terminal sem `NODE_ENV=production`, execute:
```bash
npm run dev
```
Abra **http://localhost:3000** no navegador (ou a porta configurada).

### 5. Compilar e Executar em Modo de Produção
Primeiro, compile o frontend e o servidor:
```bash
npm run build
```
O build gera os artefatos em `dist/`, incluindo o servidor `dist/server.cjs`. Para servir os artefatos compilados, use explicitamente o modo de produção.

**Linux/macOS (Bash):**
```bash
NODE_ENV=production npm start
```

**Windows (PowerShell):**
```powershell
$env:NODE_ENV = "production"
npm start
```

Acesse **http://localhost:3000** (ou a porta configurada). Use um terminal separado para o modo de produção; ao terminar, feche-o antes de voltar ao desenvolvimento.

O modo de produção descrito aqui é uma execução local do build, não um guia de implantação pública.

---

## 7. Licença e Consenso Historiográfico

Este projeto é licenciado sob [Creative Commons Atribuição-NãoComercial-CompartilhaIgual 4.0 Internacional (CC BY-NC-SA 4.0)](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.pt_BR), acompanhando a licença do conjunto de dados do Seshat Global History Databank sobre o qual o projeto é construído. Você pode compartilhar e adaptar este material apenas para fins não comerciais, desde que dê o devido crédito e distribua qualquer obra derivada sob esta mesma licença.

As bases informacionais e os documentos probatórios foram mapeados a partir de conjuntos de dados oficiais publicados pela **UNESCO** em sua coleção **História Geral da África** (CC BY-SA 4.0) e de registros verificados armazenados no **Seshat Global History Databank** (CC BY-NC-SA 4.0, seshatdatabank.info).


---
---

# English Version

# AfroDidactics — Georeferenced Historical Analysis & Curricular Intelligence Tool

**AfroDidactics** is an open-source academic and pedagogical tool designed for teaching Ancient and Medieval African History. The system integrates advanced georeferenced visualization (GIS Modeling & Dynamic Voronoi Polygons), primary documentary source indexing supported by the Seshat historical database, and a dynamic curriculum and lesson plan generator structured by grounded generative artificial intelligence.

![Partners: Regent’s Park College, University of Oxford; Department of History, Federal University of Viçosa (DHI · UFV); Laboratory for History Teaching and Digital Humanities (LEHD).](./docs/brand/institutional-partners-en.png)

## 1. Pedagogical Objective

**AfroDidactics** was conceived with a core technical and pedagogical mission: **to provide empirical and methodological support to primary and secondary school teachers to implement guidelines on African History teaching** (such as Brazil's Law 10.639/03 and national curriculum standards).

The platform counters eurocentric bias and oversimplified historiographical narratives by:
1.  **Spatializing Sovereign History**: Demonstrating that the African continent was home to complex civilizations, global trade networks, and independent innovations long before modern colonial incursions.
2.  **Promoting Local Agency**: Focusing on agency, high-temperature metallurgy (Nok Culture), monumental stone architecture (Great Zimbabwe), national literary scholarship (Aksum/Mali), and non-coercitive or matriarchal structures of authority (Lembas/Kandake Queens).
3.  **Fostering Historical Literacy**: Empowering educators with verbatim transcriptions of primary sources and authoritative academic reference material, facilitating solid classroom discussions.

---

## 2. Scientific & Animated GIS Methodology

To bypass anachronistic boundary lines and static country representations, the platform features math-driven spatial models calculated via `D3.js`:

*   **Geopolitical Voronoi Partitions**: A dynamic territorial division model calculated using historical state power coefficients. The system plots recorded geopolitical centers and projects regional spheres of influence through Delaunay triangulation, adjusting organically as the timeline progresses.
*   **Isorhythmic Density Outlines**: A three-tiered administrative density visualizer modeling Core sovereign administration (*Core Area*), adjacent borderland control (*Controlled Area*), and distant tribute/trade regions (*Hinterland*).
*   **Conducive Flow Networks**: Algorithmic routes mapping active historical highways (trans-Saharan routes, river communication channels, and imperial road networks) operational at any selected year.

---

## 3. Grounded Prompt Engineering and Curricular Formulation

The curriculum generator module in **AfroDidactics** runs on an Express backend (`server.ts`). Instead of allowing unstructured user requests to the model, the system acts as a curricular orchestrator that structures and sends a strict, grounded prompt (*Grounded Prompting*) to foundation models via their official SDK.

### Content Context Structuring

The final prompt is formulated dynamically by concatenating four clean, structured datasets:
1.  **Curricular Metadata**: Targeted school/student profile, recommended class duration, and official syllabus standards alignment guidelines.
2.  **Geodemographic & Temporal Context**: The exact chronological point selected on the map paired with corresponding social complexity indicators.
3.  **Selected Curricular Topics**: Educational lenses checked by the teacher (e.g., writing, smelting technology, social organization, commerce, gender systems).
4.  **Empirical Grounding Anchors**: Transcriptions of primary sources, archaeological findings, and consensus academic bibliography for teacher backup.

### Theoretical Foundation of Prompt Engineering (The Prompt Report)

Our prompt construction methodology and system instructions are formulated scientifically under the taxonomy and best practices detailed in **"The Prompt Report: A Systematic Survey of Prompt Engineering Techniques" (Schulhoff et al., 2025/arXiv:2406.06608)**. The design utilizes specific conceptual modules analyzed in the systematic survey:

1. **Role/Persona Prompting (Section 2.2.1.3)**: Assumes a highly configured pedagogical avatar ("*International Pedagogical Expert*") to calibrate vocabulary thresholds and align explanations of historical phenomena to the cognitive baselines of K-12 students (ages 6 to 14).
2. **Style Instructions (Sections 1.2.1 and 2.2.1.3)**: Explicitly govern linguistic tone and narrative delivery, demanding short sentences, embedded contextual glossaries, and empathy-based storytelling surrounding daily-life scenarios.
3. **Output Formatting Constraints (Sections 1.2.1 and 4.2.2)**: Enforce a strict structural target using a layout-constrained Markdown envelope in 4 key sections. This prevents raw textual drift, boilerplate outputs, or system prompt leaking, ensuring reliable UI rendering.
4. **Hardening Measures & Anti-Bias Guardrails (Sections 5.1.3 and 5.2.3)**: Act as "unnegotiable guidelines" to prevent hallucination (forcing a strict fallback message for uncorroborated facts) and correct common biases. They disable generic eurocentric simplifications, single-country African descriptions, Aksum/Kush exclusion, and late-era slave/colonization anchors.
5. **In-Context Grounded Learning (Section 2.2.1)**: Replaces default pre-training weights and generic answers by injecting clean datasets (empirical Seshat coordinates and primary historical fragments) directly inside the model's active inference window as a dynamic context layer.

---

## 4. The Functional Backend Prompt (System Configuration)

Below is the logical structural setup of variables and instruction texts deployed securely in the backend server:

### A. System Instruction

This persona and categorical guardrails are passed directly to the generator client config during initialization to define the AI engine's analytical parameters:

```text
You are an International Pedagogical Expert in Ancient and Medieval African History, focused on creating educational resources for K-12 students anywhere globally, respecting cognitive development thresholds (especially ages 6 to 14). Your goal is to produce highly precise, engaging, and non-eurocentric curricular assets.

COMPULSORY DIDACTIC DIRECTIVES:
1. Language: Use short sentences and simple, direct vocabulary. If complex terminology is necessary, define it immediately inside the same sentence or in the dedicated glossary.
2. Storytelling & Empathy: Whenever possible, tell the story from a daily-life perspective (how a child, trader, or bricklayer lived at that time in their respective African society).
3. Universal Anchors: Draw quick, simple analogies connecting historical African innovations (agriculture, metallurgy, mathematics, seafaring) to concepts relevant to the daily lives of modern students worldwide.
4. Critical Inquiry: Formulate reflective, open questions prompting historical thinking instead of passive factual repetition.

STRICT GUARDRAILS:
1. NEVER speak of Africa as a single country. Always define it as a vast, highly diverse, and plural continent.
2. Egypt must NOT be the sole focus. If open topics are requested, actively include other kingdoms such as Kush (Nubia), Aksum, Mali, Songhai, Great Zimbabwe, or Carthage.
3. NARRATIVES MUST REMAIN ON SOBER PRE-COLONIAL ERAS. It is strictly forbidden to anchor Pre-Colonial history in late slave trades or colonial invasions. Highlight pre-colonial agency, metallurgy, engineering, trade networks, and cultural complexity.
4. ZERO Historical Hallucination: If academic consensus is missing on an exact topic, respond strictly: "Historians and archaeologists are still researching the exact details of this event."
```

### B. Prompt Template

The message payload instructs the model on data integration, Markdown form, and pedagogical output requirements:

```text
Create an engaging scholastic didactic content about '[NOME_DA_CIVILIZACAO]' mapped to the target age/school profile of '[NIVEL_ESCOLAR]' with duration metric of '[DURACAO]' and syllabus alignment of '[CURRICULO_OU_BNCC]'.

Grounded Historical Context to use as evidence:
CIVILIZATION/Archeological Site: [NOME_DA_CIVILIZACAO]
Chronological Layer: [ERA_HISTORICA_E_ANOS]
Geodemographics: [REGIAO_AFRICANA]
Core Historical overview: [DESCRICAO_RELEVANTE_POLARIS]

SPECIAL PEDAGOGICAL TOPICS ENCOURAGED BY THE EDUCATOR:
[TOPICOS_DE_FOCO_SELECIONADOS_COMO_METALURGIA_MATRIARCADO_ESCRITA]

PRIMARY DOCUMENTARY EVIDENCE:
- Title: [TITULO_DO_DOCUMENTO_HISTORICO]
- Epigraph Source: [FONTE_OU_AUTORIDADE_CONCENSUAL]
- Excerpt Transcript: "[CONTEUDO_DA_FONTE_HISTORICA]"

RECOMMENDED ACADEMIC BIBLIOGRAPHY FOR TEACHER SUPPORT:
- Author/Date: [REFERENCIA_BIBLIOGRAFICA_PRINCIPAL]
- Title: [TITULO_DA_OBRA_CIENTIFICA]

MANDATORY OUTPUT LAYOUT AND STRUCTURE:
Your entire response MUST adhere strictly to the following Markdown text format. Replace the text in brackets with dense historical storytelling, and DO NOT output generic boilerplate. Double check that you output all 4 sections with the exact localized headers specified below.

## [Título Criativo e Chamativo do Material]
**Aviso ao Professor:** *Este material foi gerado por IA. Recomendamos a revisão pedagógica e o cruzamento de dados com a coleção "História Geral da África" (UNESCO) antes da aplicação em sala.*

### 📖 A História de Hoje
[Foque no protagonismo da sociedade africana estudada, utilizando storytelling através da perspectiva do cotidiano e conectando com o estudante de hoje. Máximo de 4 parágrafos curtos, rápidos e instigantes].

### 🔍 Palavras Novas (Glossário)
* **[Termo Complexo 1]**: [Explicação muito simples e direta em uma frase curta]
* **[Termo Complexo 2]**: [Explicação muito simples e direta em uma frase curta]

### ✍️ Hora de Pensar! (Exercício Formativo)
1. [Pergunta focada em reflexão inteligente sobre o impacto das invenções/cultura de esta civilização no mundo moderno]
2. [Pergunta interpretativa e de empatia histórica sobre a vida cotidiana relatada na história]

### 📚 Para o Professor Explorar Mais
* [Sugestão 1 de tópico ou reino africano relacionado para o professor aprofundar nas próximas aulas]
* [Sugestão 2 de como o professor pode conectar o tema de hoje com a cultura local ou regional em que a escola está inserida]
```

---

## 5. Technical Stack and Architecture

The platform architecture focuses on performance, portability, and robust implementation:

*   **Frontend (Single-Page Application)**:
    *   **React 18+** with **Vite** as a fast and lightweight component framework.
    *   **Tailwind CSS** for elegant styling, ensuring high fluid design density and accurate historical parchment appearance.
    *   **D3.js & TopoJSON**: High-precision rendering of custom GeoJSON structures with centered Mercator projections for Africa.
    *   **Motion**: Dynamic layout animations animating timeline changes, archaeological impact ripples (*Critical Ripples*), and navigable trade path flows.
*   **Backend (Custom Server)**:
    *   **Express (Node.js)** designed as a secure, fast API layer.
    *   **GoogleGenAI SDK (`@google/genai`)**: Reliable server-side inference on pre-colonial metadata using `gemini-3.5-flash`, returning structured JSON for quizzes and highly structured Markdown for lesson plans.

---

## 6. Installation and Local Execution

Follow these steps to install and run AfroDidática locally, in development mode or using the production build.

### Prerequisites
*   Git
*   Node.js 22 (the version used by continuous integration on Windows and Linux)
*   npm (included with Node.js)

### 1. Clone the Repository
```bash
git clone https://github.com/joaohenrique7950/AfroDidatica.git
cd AfroDidatica
```

### 2. Install Dependencies
From the repository root, install the locked dependencies:
```bash
npm ci
```

### 3. Configure the Environment (Optional)
The application can start without a Gemini API key. To enable AI-generated teaching materials and quizzes, create a `.env` file in the repository root using `.env.example` as a reference and configure your own key:

```env
GEMINI_API_KEY=
```

Fill in this value only if you have a valid key. Without it, features that request AI generation are unavailable, but the server can start. Never publish your API key. The default server port is 3000; to use another port, configure `PORT` in the environment or in the `.env` file.

### 4. Run in Development Mode
In a terminal without `NODE_ENV=production`, run:
```bash
npm run dev
```
Open **http://localhost:3000** in your browser (or the configured port).

### 5. Build and Run in Production Mode
First, build the frontend and server:
```bash
npm run build
```
The build generates artifacts in `dist/`, including the server at `dist/server.cjs`. To serve the built artifacts, explicitly use production mode.

**Linux/macOS (Bash):**
```bash
NODE_ENV=production npm start
```

**Windows (PowerShell):**
```powershell
$env:NODE_ENV = "production"
npm start
```

Open **http://localhost:3000** (or the configured port). Use a separate terminal for production mode; close it when finished before returning to development.

The production mode described here is a local execution of the build, not a public deployment guide.

---

## 7. License & Historiographical Consensus

This project is licensed under [Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)](https://creativecommons.org/licenses/by-nc-sa/4.0/), matching the license of the Seshat Global History Databank dataset it builds on. You may share and adapt this material for non-commercial purposes only, provided you give appropriate credit and distribute any derivative work under this same license.

Information grounds and evidentiary documents were mapped using official datasets published by **UNESCO** in their **General History of Africa** collection (CC BY-SA 4.0) and verified registers stored in the **Seshat Global History Databank** (CC BY-NC-SA 4.0, seshatdatabank.info).
