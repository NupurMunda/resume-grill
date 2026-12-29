/**
 * MOCK_LLM mode: scripted replies, so the whole app can be tried without calling any model.
 * On Vercel previews it is on unless MOCK_LLM=0.
 */
export function isMock(env: Record<string, string | undefined> = process.env): boolean {
  return env.MOCK_LLM === "1" || (env.VERCEL_ENV === "preview" && env.MOCK_LLM !== "0");
}

const QUESTIONS: Record<string, string> = {
  built: "Walk me through {topic}. What did you build, and which part was yours?",
  why: "In {topic}, why did you choose that design over the obvious alternative?",
  claim: "You quote a number for {topic}. How did you measure it, and what was your own part?",
  broke: "What broke in {topic}, and how did you find the cause?",
  change: "If you rebuilt {topic} today, what would you change and why?",
  concept: "How does {topic} work? Explain it as you would to a new teammate.",
  applied: "Tell me how you applied {topic} to a real problem.",
  tradeoff: "When would {topic} be the wrong choice? Describe a failure you would expect.",
};

/** Fixed pattern, chosen to move difficulty both up and down. */
const SCORES = [3, 4, 4, 2, 2, 3, 5, 4, 2, 3, 4, 3];

const TECH = ["Java", "Python", "TypeScript", "JavaScript", "Go", "C++", "Kafka", "Redis", "React", "Node.js", "PostgreSQL", "MySQL",
  "MongoDB", "Docker", "Kubernetes", "AWS", "Azure", "Spring Boot", "PyTorch", "TensorFlow", "LangChain", "RAG", "LLM", "SQL"];

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function mockReply(purpose: string, input: any): unknown {
  if (purpose === "parse") {
    const text: string = input.resumeText;
    const found = TECH.filter((t) => new RegExp(`(?<![\\w+])${escapeRegExp(t)}(?![\\w+])`, "i").test(text)).slice(0, 8);
    return {
      skills: found.map((name) => ({ name, evidence: "Listed on your resume (test mode)" })),
      projects: [
        { name: "Sample order pipeline", summary: "A made-up project used in test mode", tech: found.slice(0, 2), claims: ["cut latency 40%"] },
        { name: "Sample chat app", summary: "A second made-up project", tech: [], claims: [] },
      ],
      experience: [],
    };
  }
  if (purpose === "question") {
    const lead = input.gap ? "Let's go a bit deeper. " : "";
    return {
      question: lead + QUESTIONS[input.questionType].replace("{topic}", input.topic),
      expected_points: ["A concrete example", "The trade-off involved", "Your own contribution"],
    };
  }
  if (purpose === "score") {
    const score = SCORES[(input.number - 1) % SCORES.length];
    return {
      score,
      covered: score >= 3 ? ["A concrete example"] : [],
      missed: score >= 5 ? [] : ["The trade-off involved", "Your own contribution"],
      feedback: "Scripted feedback (test mode): the score does not reflect what you said.",
      better_answer: "Scripted better answer (test mode): state the problem, your choice, the alternative you rejected, how you measured the result and your own part.",
    };
  }
  if (purpose === "report") {
    return {
      strengths: ["Gave concrete examples (scripted)", "Explained the basics clearly (scripted)", "Stayed on topic (scripted)"],
      gaps: ["Trade-offs were thin (scripted)", "Own contribution was unclear (scripted)", "Numbers lacked a method (scripted)"],
      plan: [
        { day: 1, tasks: ["Write down the trade-off behind each project choice"] },
        { day: 2, tasks: ["Note how every number on your resume was measured"] },
        { day: 3, tasks: ["Practise two-minute answers aloud"] },
      ],
      skipped_answers: input.turns.filter((t: any) => t.skipped).map((t: any) => ({ number: t.number, better_answer: "Scripted better answer for a skipped question (test mode)." })),
    };
  }
  throw new Error(`No scripted reply for ${purpose}`);
}

export const MOCK_TRANSCRIPT =
  "This is a test transcript. I built the service with a queue between the API and the workers, measured latency before and after, and owned the caching layer.";
