"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";

export async function generateQuiz() {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Please login first");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
      select: {
        industry: true,
        name: true,
        email: true,
      },
    });

    if (!user) throw new Error("Complete your profile first");

    console.debug(`Searching Google for ${user.industry} interview questions...`);

    // ✅ Google से directly questions fetch करें
    const questions = await fetchQuestionsFromGoogle(user.industry);
    
    console.debug(`Found ${questions.length} questions from Google`);
    return questions.slice(0, 10); // Return max 10 questions
    
  } catch (error) {
    console.error("❌ Error:", error.message);
    // If Google fails, use public APIs
    return fetchFromPublicAPIs();
  }
}

// ✅ Google से directly questions fetch करने का function
async function fetchQuestionsFromGoogle(industry) {
  console.debug("Fetching from Google search...");
  
  const allQuestions = [];
  
  try {
    // ✅ Method 1: Google Search API (Custom Search)
    const googleResults = await searchGoogleCustom(industry);
    allQuestions.push(...googleResults);
    
    // ✅ Method 2: Scrape educational websites
    if (allQuestions.length < 5) {
      const scrapedQuestions = await scrapeEducationalSites(industry);
      allQuestions.push(...scrapedQuestions);
    }
    
    // ✅ Method 3: Public question databases
    if (allQuestions.length < 5) {
      const publicQuestions = await fetchPublicQuestionDBs(industry);
      allQuestions.push(...publicQuestions);
    }
    
  } catch (error) {
    console.error("Google fetch failed:", error.message);
  }
  
  return allQuestions;
}

// ✅ Google Custom Search API use करें
async function searchGoogleCustom(industry) {
  const questions = [];
  
  try {
    // यहाँ आपको Google Custom Search API key और Search Engine ID चाहिए
    const apiKey = process.env.GOOGLE_SEARCH_API_KEY;
    const searchEngineId = process.env.GOOGLE_SEARCH_ENGINE_ID;
    
    if (!apiKey || !searchEngineId) {
      console.warn("Google Search API not configured");
      return [];
    }
    
    const query = encodeURIComponent(`${industry} interview questions multiple choice site:.edu OR site:.org`);
    const url = `https://www.googleapis.com/customsearch/v1?key=${apiKey}&cx=${searchEngineId}&q=${query}&num=10`;
    
    const response = await fetch(url);
    
    if (response.ok) {
      const data = await response.json();
      
      if (data.items && data.items.length > 0) {
        // Process each search result
        for (const item of data.items.slice(0, 5)) {
          if (item.snippet) {
            // Extract potential questions from snippet
            const extracted = extractQuestionsFromText(item.snippet, industry, item.link);
            questions.push(...extracted);
          }
        }
      }
    }
    
  } catch (error) {
    console.error("Google Custom Search failed:", error.message);
  }
  
  return questions;
}

// ✅ Educational websites से scrape करें
async function scrapeEducationalSites(industry) {
  const questions = [];
  
  // Popular educational sites for interview questions
  const sites = [
    `https://www.geeksforgeeks.org/${industry.toLowerCase().replace(/\s+/g, '-')}-interview-questions/`,
    `https://www.interviewbit.com/${industry.toLowerCase().replace(/\s+/g, '-')}-interview-questions/`,
    `https://www.javatpoint.com/${industry.toLowerCase().replace(/\s+/g, '-')}-interview-questions`,
    `https://www.tutorialspoint.com/${industry.toLowerCase().replace(/\s+/g, '-')}-interview-questions.htm`
  ];
  
  for (const site of sites) {
    try {
      const response = await fetch(site, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(5000)
      });
      
      if (response.ok) {
        const html = await response.text();
        const extracted = extractQuestionsFromHTML(html, industry, site);
        questions.push(...extracted.slice(0, 2)); // Take max 2 questions per site
        
        if (questions.length >= 5) break; // Stop if we have enough questions
      }
    } catch (error) {
      console.debug(`Failed to scrape ${site}:`, error.message);
      continue;
    }
  }
  
  return questions;
}

// ✅ Public question databases
async function fetchPublicQuestionDBs(industry) {
  const questions = [];
  
  try {
    // OpenTrivia Database
    const triviaResponse = await fetch(
      `https://opentdb.com/api.php?amount=10&category=18&type=multiple`,
      { cache: 'no-store' }
    );
    
    if (triviaResponse.ok) {
      const triviaData = await triviaResponse.json();
      if (triviaData.results && triviaData.results.length > 0) {
        const converted = triviaData.results.map(q => ({
          question: decodeHTML(q.question),
          options: shuffleArray([
            decodeHTML(q.correct_answer),
            ...q.incorrect_answers.map(a => decodeHTML(a))
          ]),
          correctAnswer: decodeHTML(q.correct_answer),
          explanation: `From OpenTriviaDB: ${decodeHTML(q.category)}`,
          source: "OpenTrivia Database",
          category: industry
        }));
        questions.push(...converted);
      }
    }
    
  } catch (error) {
    console.error("Public DBs failed:", error.message);
  }
  
  return questions;
}

// ✅ Text से questions extract करें
function extractQuestionsFromText(text, industry, source) {
  const questions = [];
  
  // Question patterns to look for
  const patterns = [
    /(\d+\.\s+[^.?]*\?)/g,                    // 1. Question?
    /(Q\d*[:.]?\s*[^.?]*\?)/gi,               // Q1: Question?
    /(Question\s*\d*[:.]?\s*[^.?]*\?)/gi,     // Question 1: Text?
    /([A-Z][^.!?]{10,100}\?)/g                // Sentence ending with ?
  ];
  
  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches) {
      matches.forEach(match => {
        if (match.length > 20 && match.length < 200) {
          const cleanQuestion = match
            .replace(/^\d+\.\s*/, '')
            .replace(/^Q\d*[:.]?\s*/i, '')
            .replace(/^Question\s*\d*[:.]?\s*/i, '')
            .trim();
          
          if (cleanQuestion.length > 10) {
            questions.push({
              question: cleanQuestion,
              options: generateMCQOptions(cleanQuestion, industry),
              correctAnswer: "Research to find correct answer",
              explanation: `From: ${source || "Google search result"}`,
              source: "Google Search",
              category: industry
            });
          }
        }
      });
      break; // Stop after first pattern match
    }
  }
  
  return questions.slice(0, 3); // Return max 3 questions per text
}

// ✅ HTML से questions extract करें
function extractQuestionsFromHTML(html, industry, source) {
  const questions = [];
  
  try {
    // Remove scripts and styles
    const cleanHTML = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
    
    // Extract text content
    const text = cleanHTML
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    
    // Look for interview questions section
    const lowerText = text.toLowerCase();
    const interviewSection = text.substring(
      Math.max(0, lowerText.indexOf('interview questions') - 500),
      Math.min(text.length, lowerText.indexOf('interview questions') + 2000)
    );
    
    if (interviewSection.length > 100) {
      const extracted = extractQuestionsFromText(interviewSection, industry, source);
      questions.push(...extracted);
    }
    
  } catch (error) {
    console.error("HTML extraction failed:", error.message);
  }
  
  return questions;
}

// ✅ Generate MCQ options
function generateMCQOptions(question, industry) {
  const options = [];
  
  if (question.toLowerCase().includes("what is")) {
    options.push("A definition or explanation");
    options.push("A process or methodology");
    options.push("A tool or technology");
    options.push("A concept or principle");
  } 
  else if (question.toLowerCase().includes("which of")) {
    options.push("Option A is correct");
    options.push("Option B is correct");
    options.push("Both A and B");
    options.push("None of the above");
  }
  else if (question.toLowerCase().includes("how ")) {
    options.push("Through a specific process");
    options.push("Using certain tools");
    options.push("Following best practices");
    options.push("All of the methods");
  }
  else {
    options.push("True");
    options.push("False");
    options.push("Partially true");
    options.push("Cannot be determined");
  }
  
  return shuffleArray(options);
}

// ✅ Fallback: Public APIs
async function fetchFromPublicAPIs() {
  const questions = [];
  
  try {
    // Jeopardy API
    const jeopardyResponse = await fetch(
      `https://jservice.io/api/random?count=10`,
      { cache: 'no-store' }
    );
    
    if (jeopardyResponse.ok) {
      const jeopardyData = await jeopardyResponse.json();
      jeopardyData.forEach(item => {
        if (item.question && item.answer) {
          questions.push({
            question: item.question,
            options: shuffleArray([
              item.answer,
              "Similar concept",
              "Related term",
              "Alternative answer"
            ]),
            correctAnswer: item.answer,
            explanation: `Jeopardy clue • Category: ${item.category?.title || 'General'}`,
            source: "Jeopardy API",
            category: "General Knowledge"
          });
        }
      });
    }
    
  } catch (error) {
    console.error("Public APIs fallback failed:", error.message);
  }
  
  return questions.length > 0 ? questions : [{
    question: "What is the purpose of continuous learning in professional fields?",
    options: ["Stay updated", "Improve skills", "Adapt to changes", "All reasons"],
    correctAnswer: "All reasons",
    explanation: "Continuous learning helps professionals stay relevant and effective.",
    source: "Generated",
    category: "Professional Development"
  }];
}

// ✅ Helper functions
function decodeHTML(text) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function shuffleArray(array) {
  return [...array].sort(() => Math.random() - 0.5);
}

// ✅ Save and get functions (same as before)
export async function saveQuizResult(questions, answers, score) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found");

    const questionResults = questions.map((q, index) => ({
      question: q.question,
      answer: q.correctAnswer,
      userAnswer: answers[index],
      isCorrect: q.correctAnswer === answers[index],
      explanation: q.explanation,
    }));

    const assessment = await db.assessment.create({
      data: {
        userId: user.id,
        quizScore: score,
        questions: questionResults,
        category: user.industry || "Technical",
        improvementTip: `Score: ${score}% - Review explanations to improve.`,
      },
    });

    // Return the created assessment data to the client so the UI can display results
    return {
      id: assessment.id,
      quizScore: assessment.quizScore,
      questions: assessment.questions,
      improvementTip: assessment.improvementTip,
      category: assessment.category,
      createdAt: assessment.createdAt,
      timestamp: assessment.createdAt.toISOString(),
    };
    
  } catch (error) {
    console.error("Save error:", error);
    throw new Error("Failed to save quiz result");
  }
}

export async function getAssessments() {
  try {
    const { userId } = await auth();
    if (!userId) return [];

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) return [];

    const assessments = await db.assessment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    return assessments.map(a => ({
      id: a.id,
      score: a.quizScore,
      quizScore: a.quizScore,
      correctAnswers: Array.isArray(a.questions) 
        ? a.questions.filter(q => q.isCorrect).length 
        : 0,
      totalQuestions: Array.isArray(a.questions) ? a.questions.length : 0,
      category: a.category,
      improvementTip: a.improvementTip,
      createdAt: a.createdAt,
      timestamp: a.createdAt.toISOString(),
    }));
    
  } catch (error) {
    console.error("Error fetching assessments:", error);
    return [];
  }
}