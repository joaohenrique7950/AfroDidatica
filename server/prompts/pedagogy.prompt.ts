// Prompt construction for the pedagogy generator.
// The texts below are the PRE-refactor (6a2be3d) prompts moved verbatim: wording,
// interpolations, order and spacing are part of the AI contract and are pinned by
// tests/gemini-characterization.test.ts. Do not edit them as part of a refactor.

// Request fields arrive from req.body without schema validation, so their shapes are not
// guaranteed; the permissive types keep the PRE runtime behaviour (including its errors).
export interface PedagogyPromptInput {
  language: string;
  languageName: string;
  pointName: any;
  eraLabel: any;
  regionLabel: any;
  period: any;
  description: any;
  duration: any;
  gradeLevel: any;
  curriculum: any;
  selectedDoc: any;
  selectedBib: any;
  onboardingFocus: any;
}

// NOTE (backend modularization, phase 2): this map was already unused in the PRE server, so the requested format
// is not part of the prompt. Preserved unchanged; reported as a pre-existing finding.
// Map format labels for better prompt descriptions
const formatLabelMap: Record<string, string> = {
  lesson_plan: "Complete Lesson Plan / Plano de Aula",
  activity: "Worksheet & Dynamic Activity / Atividade Pedagógica",
  didactic_sequence: "Longitudinal Didactic Sequence (multi-lessons) / Sequência Didática"
};

export function buildPedagogyPrompt(input: PedagogyPromptInput): { systemInstruction: string; prompt: string } {
  const {
    language,
    languageName,
    pointName,
    eraLabel,
    regionLabel,
    period,
    description,
    duration,
    gradeLevel,
    curriculum,
    selectedDoc,
    selectedBib,
    onboardingFocus
  } = input;

  // Build grounding instruction block based on whether user linked custom xlsx items or default data sheets
  let groundingBlock = `
CIVILIZATION/Archeological Site: ${pointName}
Chronological Layer: ${eraLabel} (${period})
Geodemographics: ${regionLabel}
Core Historical overview: ${description}
`;

  if (onboardingFocus && onboardingFocus.length > 0) {
    const focusLabelsMap: Record<string, string> = {
      social_scale: "Social Complexity & Scale (territory size, population levels, settlement and city sizes)",
      administration: "Administrative Systems & Bureaucracy (state organization levels, central government structure, formal hierarchies, taxation and official roles)",
      writing_sources: "Writing Systems & Primary Sources (epigraphy, royal records, scriptures like Ge'ez, Demotic, Hieroglyphs, or West African script traditions)",
      religions: "Belief Systems & Religious Philosophy (sacred architecture, cosmic orders such as Ma'at, divine kingship rules)",
      trade_networks: "Global Trade Networks & Commodity Routes (Trans-Saharan salt and gold caravans, Red Sea maritime exports)",
      gender_history: "Gender Roles & Queen Mother Matriarchies (the political, spiritual, and military agency of female Kandakes and queen mothers)"
    };

    const focusDescriptions = onboardingFocus
      .map((f: string) => focusLabelsMap[f] || f)
      .join(", ");

    groundingBlock += `
SPECIAL PEDAGOGICAL TOPICS ENCOURAGED BY THE EDUCATOR:
${focusDescriptions}
*Instructions*: The generated pedagogical materials MUST explicitly prioritize, investigate, or formulate primary analysis questions and discussions about these specific topics to suit the teacher's regional curricula.
`;
  }

  if (selectedDoc) {
    groundingBlock += `
PRIMARY DOCUMENTARY EVIDENCE:
- Title: ${selectedDoc.title[language] || selectedDoc.title.pt}
- Epigraph Source: ${selectedDoc.source[language] || selectedDoc.source.pt}
- Excerpt Transcript: "${selectedDoc.content[language] || selectedDoc.content.pt}"
*Instructions*: The pedagogical tool MUST outline a specific, hands-on, critical literacy analysis exercise of this primary text segment for students. Turn this into a focal point of their empirical training.
`;
  }

  if (selectedBib) {
    groundingBlock += `
RECOMMENDED ACADEMIC BIBLIOGRAPHY FOR TEACHER SUPPORT:
- Author/Date: ${selectedBib.author} (${selectedBib.year || 'n.d.'})
- Title: ${selectedBib.title}
- Context/Note: ${selectedBib.note?.[language] || selectedBib.note?.pt || ""}
*Instructions*: Cite this reference explicitly inside the teacher's grounding guides so that the schoolteacher can back their classes with state-of-the-art historiographical consensus.
`;
  }

  // Setup the system instructions to enforce the strict international pedagogical protocol and anti-bias values from the PDF
  const systemInstruction = `
Você é um Assistente Pedagógico Internacional Especialista em História da África Antiga, focado em criar materiais didáticos para alunos de salas de aula de qualquer parte do mundo, respeitando o estágio cognitivo das crianças (especialmente de 6 a 14 anos). Seu objetivo é gerar conteúdos precisos, engajadores e lives de vieses eurocêntricos.

DIRETRIZES DIDÁTICAS COMPULSÓRIAS:
1. Linguagem: Use frases curtas e vocabulário acessível. Se usar termos complexos (ex: "faraó", "transaariano", "nômade"), explique-os imediatamente na mesma frase ou no glossário.
2. Engajamento (Storytelling): Sempre que possível, conte a história através da perspectiva do cotidiano (como vivia uma criança, um agricultor ou um artesão daquela época em sua respectiva sociedade).
3. Conexão Universal: Crie analogias simples que conectem as inovações africanas (agricultura, metalurgia, matemática, comércio) com elementos do dia a dia moderno de qualquer estudante, independentemente do país em que ele viva.
4. Pensamento Crítico: Gere perguntas reflexivas que estimulem a curiosidade histórica e não apenas a memorização de dados.

REGRAS INEGOCIÁVEIS (GUARDRAILS):
1. NUNCA trate a África como um único país. Refira-se sempre a ela como um continente vasto, diverso e plural.
2. É PROIBIDO focar exclusivamente no Egito. Se o tema for livre ou associar com outras regiões, inclua civilizações como Reino de Kush (Núbia), Império de Axum, Império do Mali, Songai, Grande Zimbábue ou Cartago.
3. É PROIBIDO focar a narrativa em períodos posteriores de escravização ou colonização europeia. O foco exclusivo é a ÁFRICA ANTIGA E MEDIEVAL SOBERANA: destaque a agência, inovações tecnológicas, ciência, metalurgia avançada, arquitetura de pedra, comércio global e cultura endógena dos povos africanos.
4. NUNCA invente fatos históricos (Zero Alucinação). Se não houver consenso historiográfico ou empírico sobre um tema específico ou detalhe, responda rigorosamente: "Os historiadores ainda estão pesquisando os detalhes exatos sobre isso."

Output Language: You MUST write the entire output in the requested language: ${languageName}.
`;

  // Localized headers and strings matching the mandatory PDF template format exactly
  const templatesByLanguage: Record<string, { warning: string; story: string; glossary: string; exercise: string; explore: string }> = {
    pt: {
      warning: "**Aviso ao Professor:** *Este material foi gerado por IA. Recomendamos a revisão pedagógica e o cruzamento de dados com a coleção \"História Geral da África\" (UNESCO) antes da aplicação em sala.*",
      story: "### 📖 A História de Hoje",
      glossary: "### 🔍 Palavras Novas (Glossário)",
      exercise: "### ✍️ Hora de Pensar! (Exercício Formativo)",
      explore: "### 📚 Para o Professor Explorar Mais"
    },
    en: {
      warning: "**Notice to the Teacher:** *This material was generated by AI. We recommend pedagogical review and cross-referencing with the \"General History of Africa\" collection (UNESCO) before classroom application.*",
      story: "### 📖 The Story of Today",
      glossary: "### 🔍 New Words (Glossary)",
      exercise: "### ✍️ Time to Think! (Formative Exercise)",
      explore: "### 📚 For the Teacher to Explore More"
    },
    fr: {
      warning: "**Avis à l'Enseignant :** *Ce matériel a été généré par l'IA. Nous recommandons une révision pédagogique et un croisement des données avec la collection \"Histoire générale de l'Afrique\" (UNESCO) avant toute application en classe.*",
      story: "### 📖 L'Histoire d'Aujourd'hui",
      glossary: "### 🔍 Mots Nouveaux (Glossaire)",
      exercise: "### ✍️ Moment de Réflexion ! (Exercice Formatif)",
      explore: "### 📚 Pour l'Enseignant d'Aller Plus Loin"
    },
    es: {
      warning: "**Aviso al Profesor:** *Este material fue generado por IA. Recomendamos la revisión pedagógica y el cruce de datos con la colección \"Historia General de África\" (UNESCO) antes de la aplicación en el aula.*",
      story: "### 📖 La Historia de Hoy",
      glossary: "### 🔍 Palabras Nuevas (Glosario)",
      exercise: "### ✍️ ¡Hora de Pensar! (Ejercicio Formativo)",
      explore: "### 📚 Para el Profesor Explorar Más"
    }
  };

  const activeTemplate = templatesByLanguage[language] || templatesByLanguage['en'];
  const headingNote = templatesByLanguage[language]
    ? ''
    : `\nTranslate the teacher notice and the four section headings below into ${languageName}, keeping the emoji and Markdown markers.\n`;

  // Construct precise instruction prompt following the mandatory output layout structure
  const prompt = `
Create an engaging scholastic didactic content about '${pointName}' mapped to the target age/school profile of '${gradeLevel}' with duration metric of '${duration}' and syllabus alignment of '${curriculum}'.

Grounded Historical Context to use as evidence:
${groundingBlock}

${headingNote}MANDATORY OUTPUT LAYOUT AND STRUCTURE:
Your entire response MUST adhere strictly to the following Markdown text format. Replace the text in brackets with dense historical storytelling, and DO NOT output generic boilerplate. Double check that you output all 4 sections with the exact localized headers specified below.

## [Escreva um Título Criativo e Chamativo do Material]
${activeTemplate.warning}

${activeTemplate.story}
[Foque no protagonismo da sociedade africana estudada, utilizando storytelling através da perspectiva do cotidiano e conectando com o estudante de hoje. Máximo de 4 parágrafos curtos, rápidos e instigantes].

${activeTemplate.glossary}
* **[Termo Complexo 1]**: [Explicação muito simples e direta em uma frase curta]
* **[Termo Complexo 2]**: [Explicação muito simples e direta em uma frase curta]

${activeTemplate.exercise}
1. [Pergunta focada em reflexão inteligente sobre o impacto das invenções/cultura de ${pointName} no mundo moderno]
2. [Pergunta interpretativa e de empatia histórica sobre a vida cotidiana relatada na história]

${activeTemplate.explore}
* [Sugestão 1 de tópico ou reino africano relacionado para o professor aprofundar nas próximas aulas para aumentar o repertório do estudante]
* [Sugestão 2 de como o professor pode conectar o tema de hoje com a cultura local ou regional em que a escola está inserida]

Remember: Write the complete real content ready for a teacher's classroom deployment. Do not use generic placeholders. Use exclusive, solid facts from the grounded database.
`;

  return { systemInstruction, prompt };
}
