export const ROLES = {
  SDE: "Software Development Engineer",
  AI_ENGINEER: "AI Engineer",
  GENAI_ENGINEER: "GenAI / LLM Engineer",
  ML_ENGINEER: "Machine Learning Engineer",
  NLP_ENGINEER: "NLP Engineer",
  CV_ENGINEER: "Computer Vision Engineer",
  MLOPS_ENGINEER: "MLOps Engineer",
  DATA_SCIENTIST: "Data Scientist",
  RESEARCH_ENGINEER: "AI Research Engineer",
} as const;

export const LEVELS = {
  INTERN: "Intern",
  STUDENT: "Student",
  L1: "Level 1 (e.g. SDE1)",
  L2: "Level 2 (e.g. SDE2)",
} as const;

export type Role = keyof typeof ROLES;
export type Level = keyof typeof LEVELS;

/** Difficulty (1-5) that an interview starts at. */
export const START_DIFFICULTY: Record<Level, number> = { INTERN: 1, STUDENT: 1, L1: 2, L2: 3 };

export const isRole = (value: unknown): value is Role => typeof value === "string" && Object.hasOwn(ROLES, value);
export const isLevel = (value: unknown): value is Level => typeof value === "string" && Object.hasOwn(LEVELS, value);
