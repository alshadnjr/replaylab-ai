import { REPOSITORY_URL } from './links';

export const INSTALL = `git clone ${REPOSITORY_URL}.git
cd replaylab-ai
npm install
npm run build
npm start`;

export type AgentLanguage = 'node' | 'python' | 'other';

/** The one change an agent needs, in the language it is written in. */
export function connectSnippet(language: AgentLanguage, baseUrl: string): string {
  if (language === 'python') {
    return `client = OpenAI(
    base_url="${baseUrl}",
    api_key=os.environ["OPENAI_API_KEY"],
)`;
  }
  if (language === 'other') {
    return `# The official OpenAI libraries read this variable
export OPENAI_BASE_URL="${baseUrl}"`;
  }
  return `const client = new OpenAI({
  baseURL: '${baseUrl}',
  apiKey: process.env.OPENAI_API_KEY,
});`;
}
