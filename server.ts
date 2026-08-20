import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini Client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

// Health Check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", hasAiKey: !!process.env.GEMINI_API_KEY });
});

// AI Explanation Endpoint (Why is this wrong / Grammar note)
app.post("/api/ai/explain", async (req, res) => {
  try {
    const { question, userAnswer, correctAnswer, language, context } = req.body;
    const ai = getGeminiClient();

    if (!ai) {
      return res.json({
        explanation: `정답은 "${correctAnswer}"입니다! "${userAnswer}"(으)로 작성하셨네요. 문맥과 시제, 또는 관용적 표현을 유의해 보세요.`,
        tip: "오답 노트를 통해 반복 학습하면 실력이 빠르게 향상됩니다!",
        breakdown: [
          { word: correctAnswer, meaning: "정답 표현", usage: "자연스러운 표준 표현" },
        ],
      });
    }

    const prompt = `You are a friendly, encouraging Duolingo-style language tutor mascot.
Explain why the user's answer was incorrect or how to improve it, in Korean (한국어로 친절하고 재미있게 설명).
Target Learning Language: ${language || "English"}
Question / Prompt: ${question}
User's Answer: ${userAnswer}
Correct Answer: ${correctAnswer}
Extra Context: ${context || "None"}

Provide response in JSON format with:
- "explanation": (string, 2-3 friendly Korean sentences explaining the grammar/vocabulary difference clearly)
- "tip": (string, a catchy mnemonic or key rule to remember)
- "culturalNote": (optional string, nuance or real-world usage tip)
- "breakdown": (array of objects with { word, meaning, usage })`;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            explanation: { type: Type.STRING },
            tip: { type: Type.STRING },
            culturalNote: { type: Type.STRING },
            breakdown: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  meaning: { type: Type.STRING },
                  usage: { type: Type.STRING },
                },
                required: ["word", "meaning"],
              },
            },
          },
          required: ["explanation", "tip"],
        },
      },
    });

    const result = JSON.parse(response.text || "{}");
    res.json(result);
  } catch (error) {
    console.error("AI Explain Error:", error);
    res.status(500).json({
      explanation: "AI 튜터 해설을 생성하는 중 일시적인 오류가 발생했습니다. 정답을 다시 한번 확인해 보세요!",
      tip: "오답을 복습 목록에 추가해 두세요.",
    });
  }
});

// AI Roleplay & Conversation Partner
app.post("/api/ai/roleplay", async (req, res) => {
  try {
    const { scenario, targetLanguage, userMessage, conversationHistory } = req.body;
    const ai = getGeminiClient();

    if (!ai) {
      return res.json({
        reply: `That's great! Tell me more about your experience with ${scenario || "this topic"}.`,
        replyKorean: "좋네요! 이 주제에 대해 조금 더 말씀해 주시겠어요?",
        corrections: [],
        suggestedReplies: [
          { text: "I'd love to!", korean: "좋아요, 그러고 싶어요!" },
          { text: "Can you explain that again?", korean: "다시 한번 설명해 주실 수 있나요?" },
        ],
        pronunciationGuide: "댓츠 그레이트! 텔 미 모어 어바웃 댓",
      });
    }

    const historyFormatted = (conversationHistory || [])
      .map((msg: { role: string; text: string }) => `${msg.role === "user" ? "User" : "Partner"}: ${msg.text}`)
      .join("\n");

    const prompt = `You are a conversational roleplay partner helping someone learn ${targetLanguage || "English"}.
Current Scenario: ${scenario || "Casual Conversation"}
Conversation History:
${historyFormatted}

User just said: "${userMessage}"

Respond in ${targetLanguage}. Keep response natural, conversational, and appropriate for an A2-B2 language learner (1-3 sentences).
Also analyze the user's message for grammar or vocabulary mistakes, and provide friendly feedback in Korean.

Return JSON:
- "reply": (string, your character's response in target language)
- "replyKorean": (string, Korean translation of your response)
- "pronunciationGuide": (string, phonetic reading in Hangul or romanization)
- "feedback": (string, encouraging feedback in Korean about user's sentence)
- "corrections": (array of string, any grammar or naturalness improvements for user's input, or empty if perfect)
- "suggestedReplies": (array of 3 objects { text: string in target language, korean: string translation })`;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            replyKorean: { type: Type.STRING },
            pronunciationGuide: { type: Type.STRING },
            feedback: { type: Type.STRING },
            corrections: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            suggestedReplies: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING },
                  korean: { type: Type.STRING },
                },
                required: ["text", "korean"],
              },
            },
          },
          required: ["reply", "replyKorean", "suggestedReplies"],
        },
      },
    });

    const result = JSON.parse(response.text || "{}");
    res.json(result);
  } catch (error) {
    console.error("AI Roleplay Error:", error);
    res.status(500).json({
      reply: "I understand! Let's continue our practice.",
      replyKorean: "이해했습니다! 계속해서 대화를 이어가 보아요.",
      suggestedReplies: [
        { text: "Sounds good!", korean: "좋아요!" },
        { text: "What should we talk about next?", korean: "다음엔 무엇에 대해 이야기할까요?" },
      ],
    });
  }
});

// AI Dynamic Custom Lesson Generator
app.post("/api/ai/generate-lesson", async (req, res) => {
  try {
    const { topic, targetLanguage, level } = req.body;
    const ai = getGeminiClient();

    if (!ai) {
      // Fallback predefined lesson generator
      return res.json({
        title: `${topic || "Daily Life"} 마스터`,
        description: `${targetLanguage || "영어"} 실전 표현 학습`,
        xpReward: 30,
        questions: [
          {
            id: "q1",
            type: "translate_word_bank",
            prompt: "다음 문장을 번역하세요",
            sentenceKorean: "저는 새로운 언어를 배우는 것을 좋아해요.",
            targetSentence: "I like learning new languages.",
            words: ["I", "like", "learning", "new", "languages.", "hate", "coffee", "easy"],
            correctOrder: ["I", "like", "learning", "new", "languages."],
            hint: "like + -ing 형태를 사용해보세요.",
          },
          {
            id: "q2",
            type: "multiple_choice",
            prompt: "알맞은 표현을 고르세요",
            sentenceKorean: "오늘 날씨가 정말 좋네요!",
            options: [
              "The weather is so nice today!",
              "The weather is very cold today.",
              "I don't like the weather.",
              "Tomorrow will rain heavily.",
            ],
            correctIndex: 0,
            hint: "'nice'는 기분 좋은 날씨를 나타냅니다.",
          },
          {
            id: "q3",
            type: "speaking",
            prompt: "소리 내어 읽어보세요",
            sentenceKorean: "만나서 반갑습니다!",
            targetSentence: "Nice to meet you!",
            hint: "발음을 또박또박 말해보세요.",
          },
        ],
      });
    }

    const prompt = `Create an engaging 4-5 question Duolingo-style language lesson for:
Topic: ${topic}
Target Language: ${targetLanguage || "English"}
Level: ${level || "Beginner"}

Generate a JSON object with:
- "title": (string, catchy lesson title in Korean)
- "description": (string, short description in Korean)
- "xpReward": (number, e.g. 25-40)
- "questions": array of 4-5 interactive questions containing a mix of types:
  1. "translate_word_bank":
     {
       "id": "q1",
       "type": "translate_word_bank",
       "prompt": "다음 문장을 번역하세요",
       "sentenceKorean": "한국어 문장",
       "targetSentence": "Full sentence in target language",
       "words": ["array", "of", "words", "including", "distractors"],
       "correctOrder": ["array", "of", "words", "in", "correct", "order"],
       "hint": "Korean hint"
     }
  2. "multiple_choice":
     {
       "id": "q2",
       "type": "multiple_choice",
       "prompt": "알맞은 번역이나 빈칸을 고르세요",
       "sentenceKorean": "한국어 질문/문장",
       "targetSentence": "Target language reference",
       "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
       "correctIndex": 0,
       "hint": "Korean hint"
     }
  3. "match_pairs":
     {
       "id": "q3",
       "type": "match_pairs",
       "prompt": "짝이 맞는 단어를 연결하세요",
       "pairs": [
         { "left": "한국어1", "right": "Target1" },
         { "left": "한국어2", "right": "Target2" },
         { "left": "한국어3", "right": "Target3" },
         { "left": "한국어4", "right": "Target4" }
       ]
     }
  4. "speaking":
     {
       "id": "q4",
       "type": "speaking",
       "prompt": "문장을 듣고 소리 내어 말해보세요",
       "sentenceKorean": "한국어 의미",
       "targetSentence": "Sentence to speak in target language",
       "hint": "Pronunciation tip"
     }
  5. "fill_blank":
     {
       "id": "q5",
       "type": "fill_blank",
       "prompt": "빈칸에 들어갈 알맞은 단어를 채우세요",
       "sentenceWithBlank": "Sentence with ___ blank",
       "sentenceKorean": "한국어 해석",
       "targetSentence": "Full correct sentence",
       "options": ["word1", "word2", "word3", "word4"],
       "correctAnswer": "word1",
       "hint": "Hint"
     }`;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const result = JSON.parse(response.text || "{}");
    res.json(result);
  } catch (error) {
    console.error("AI Lesson Generator Error:", error);
    res.status(500).json({ error: "Failed to generate lesson" });
  }
});

// AI Pronunciation Assessment
app.post("/api/ai/pronunciation-feedback", async (req, res) => {
  try {
    const { targetText, spokenText, language } = req.body;
    const ai = getGeminiClient();

    if (!ai) {
      const match =
        targetText.trim().toLowerCase().replace(/[.,!?]/g, "") ===
        spokenText.trim().toLowerCase().replace(/[.,!?]/g, "");
      return res.json({
        score: match ? 100 : 75,
        feedback: match
          ? "완벽한 발음입니다! 억양과 발음이 아주 자연스럽습니다."
          : "잘 하셨습니다! 단어 끝 맺음과 강세에 조금 더 신경 써보세요.",
        accuracy: match ? "Excellent" : "Good",
        tips: ["입 모양을 조금 더 크게 벌리고 말해보세요.", "자연스러운 리듬감을 유지하세요."],
      });
    }

    const prompt = `Analyze pronunciation attempt:
Target Sentence: "${targetText}"
Transcribed Spoken Text: "${spokenText}"
Language: ${language || "English"}

Provide assessment in Korean:
- "score": (number from 0 to 100)
- "feedback": (string, 1-2 constructive sentences in Korean)
- "accuracy": ("Perfect" | "Excellent" | "Good" | "Needs Practice")
- "tips": (array of strings, specific pronunciation tips in Korean)`;

    const response = await ai.models.generateContent({
      model: "gemini-3.7-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const result = JSON.parse(response.text || "{}");
    res.json(result);
  } catch (error) {
    console.error("AI Pronunciation Error:", error);
    res.status(500).json({
      score: 80,
      feedback: "훌륭한 시도였습니다! 꾸준히 연습해 보세요.",
      accuracy: "Good",
      tips: ["원어민 오디오를 다시 듣고 따라해 보세요."],
    });
  }
});

// Vite middleware setup
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`DuoLingo AI Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
