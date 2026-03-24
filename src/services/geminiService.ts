import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

const quizSchema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "Título do quiz baseado no conteúdo." },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING, description: "A pergunta ou frase com lacuna (use ___ para lacunas)." },
          options: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Opções para múltipla escolha ou verdadeiro/falso. Deixe vazio para outros tipos." },
          correctAnswer: { type: Type.STRING, description: "A resposta correta ou palavras-chave separadas por vírgula para questões dissertativas." },
          explanation: { type: Type.STRING, description: "Explicação detalhada da resposta." },
          type: { type: Type.STRING, enum: ["multiple-choice", "true-false", "short-answer", "fill-in-the-blanks"] }
        },
        required: ["question", "options", "correctAnswer", "explanation", "type"]
      }
    }
  },
  required: ["title", "questions"]
};

export async function generateQuiz(content: string, questionCount: number = 10) {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Crie um quiz de revisão para o seguinte conteúdo: "${content}". 
    As questões devem ser desafiadoras, semelhantes às cobradas em concursos públicos. 
    Varie os tipos de questões entre:
    - Múltipla escolha (multiple-choice)
    - Verdadeiro ou Falso (true-false): Forneça ["Verdadeiro", "Falso"] nas options.
    - Resposta curta/Dissertativa (short-answer): Forneça palavras-chave na correctAnswer para correção.
    - Preencher lacunas (fill-in-the-blanks): Use "___" na pergunta para indicar a lacuna.
    Inclua exatamente ${questionCount} questões no total.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: quizSchema as any
    }
  });

  return JSON.parse(response.text);
}

export async function generateLesson(content: string, performanceSummary: string) {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `O usuário estudou o seguinte: "${content}". 
    No entanto, ele demonstrou dificuldade: ${performanceSummary}. 
    Crie uma aula resumida e didática ("aulão") para ensinar esses pontos de uma vez por todas. 
    Use Markdown para formatar o conteúdo, com títulos, listas e exemplos claros.`,
  });

  return response.text;
}

export async function analyzeDifficulty(quiz: any, userAnswers: any[]) {
  const performanceSummary = quiz.questions.map((q: any, i: number) => {
    let isCorrect = userAnswers[i] === q.correctAnswer;
    if (q.type === 'short-answer') {
      const keywords = q.correctAnswer.split(',').map((k: string) => k.trim().toLowerCase());
      const userAnswer = (userAnswers[i] || '').toLowerCase();
      isCorrect = keywords.every((k: string) => userAnswer.includes(k));
    }
    return `Questão: ${q.question} | Resposta do usuário: ${userAnswers[i]} | Correto: ${isCorrect ? 'Sim' : 'Não'}`;
  }).join('\n');

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Analise o desempenho do usuário no seguinte quiz:\n${performanceSummary}\n
    Identifique se o usuário realmente aprendeu a matéria ou se ainda sente dificuldade. 
    Retorne um JSON com:
    - difficultyLevel: "easy" | "medium" | "hard"
    - needsLesson: boolean (true se o desempenho for baixo)
    - summary: string (breve resumo do que ele errou e por que)`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          difficultyLevel: { type: Type.STRING, enum: ["easy", "medium", "hard"] },
          needsLesson: { type: Type.BOOLEAN },
          summary: { type: Type.STRING }
        },
        required: ["difficultyLevel", "needsLesson", "summary"]
      } as any
    }
  });

  return JSON.parse(response.text);
}
