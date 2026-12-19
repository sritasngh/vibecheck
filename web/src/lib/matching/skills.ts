// Skill-name normalization so "React.js" matches "React", "Postgres" matches "PostgreSQL", etc.

const ALIASES: Record<string, string> = {
  "react.js": "react",
  reactjs: "react",
  "node.js": "node",
  nodejs: "node",
  "next.js": "next",
  nextjs: "next",
  "vue.js": "vue",
  vuejs: "vue",
  "angular.js": "angular",
  angularjs: "angular",
  golang: "go",
  postgres: "postgresql",
  mongo: "mongodb",
  k8s: "kubernetes",
  "amazon web services": "aws",
  "google cloud": "gcp",
  "google cloud platform": "gcp",
  "microsoft azure": "azure",
  "apache kafka": "kafka",
  "apache spark": "spark",
  pyspark: "spark",
  "apache airflow": "airflow",
  "rest apis": "rest api",
  restful: "rest api",
  "restful apis": "rest api",
  "machine learning": "ml",
  "artificial intelligence": "ai",
  "large language models": "llm",
  llms: "llm",
  "gen ai": "generative ai",
  genai: "generative ai",
  "ci/cd": "cicd",
  "ci cd": "cicd",
  js: "javascript",
  ts: "typescript",
};

export function normSkill(s: string): string {
  const k = s.toLowerCase().replace(/\s+/g, " ").trim();
  return ALIASES[k] ?? k;
}

export function skillSet(skills: string[]): Set<string> {
  return new Set(skills.map(normSkill));
}
