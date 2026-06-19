import fs from 'fs';
import path from 'path';
import matter from 'gray-matter';

// Paths
const CONTENT_DIR = path.join(__dirname, '../content');
const QUIZZES_JSON_PATH = path.join(CONTENT_DIR, 'seed', 'seed-quizzes.json');

// Types
interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  topic: string;
  difficulty: string;
}

interface QuizData {
  slug: string;
  language?: string;
  questions: QuizQuestion[];
}

async function migrate() {
  console.log('Loading seed-quizzes.json...');
  const quizzesRaw = fs.readFileSync(QUIZZES_JSON_PATH, 'utf-8');
  const quizzes: QuizData[] = JSON.parse(quizzesRaw);

  // Group questions by language and topic
  const questionsByLangAndTopic: Record<string, Record<string, any[]>> = {};

  for (const quiz of quizzes) {
    const lang = quiz.language || 'en';
    if (!questionsByLangAndTopic[lang]) {
      questionsByLangAndTopic[lang] = {};
    }

    for (const q of quiz.questions) {
      if (!questionsByLangAndTopic[lang][q.topic]) {
        questionsByLangAndTopic[lang][q.topic] = [];
      }
      
      // Keep only fields needed for the frontmatter
      questionsByLangAndTopic[lang][q.topic].push({
        id: q.id,
        question: q.question,
        options: q.options,
        correct_index: q.correct_index,
        explanation: q.explanation
      });
    }
  }

  // Find all .md files in content
  function getMarkdownFiles(dir: string, fileList: string[] = []) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const stat = fs.statSync(path.join(dir, file));
      if (stat.isDirectory()) {
        getMarkdownFiles(path.join(dir, file), fileList);
      } else if (file.endsWith('.md')) {
        fileList.push(path.join(dir, file));
      }
    }
    return fileList;
  }

  const mdFiles = getMarkdownFiles(path.join(CONTENT_DIR, 'en')).concat(
    getMarkdownFiles(path.join(CONTENT_DIR, 'es'))
  );

  let updatedCount = 0;

  for (const file of mdFiles) {
    const content = fs.readFileSync(file, 'utf-8');
    const parsed = matter(content);

    const lang = parsed.data.language || (file.includes('/es/') ? 'es' : 'en');
    const slug = parsed.data.slug || path.basename(file, '.md');
    const topics = parsed.data.topics || [];
    let matchedQuestions: any[] = [];
    
    // Find questions matching topics or slug
    const fileKeywords = [...topics, slug.replace(/-/g, '_'), slug];
    
    for (const keyword of fileKeywords) {
      const underscoreKeyword = keyword.replace(/-/g, '_');
      const hyphenKeyword = keyword.replace(/_/g, '-');
      // Also try stripping the 's' from end or adding it
      const pluralKeyword = keyword.endsWith('s') ? keyword : keyword + 's';
      const singularKeyword = keyword.endsWith('s') ? keyword.slice(0, -1) : keyword;
      
      const checkKeys = [keyword, underscoreKeyword, hyphenKeyword, pluralKeyword, singularKeyword, pluralKeyword.replace(/-/g, '_'), singularKeyword.replace(/-/g, '_')];
      
      for (const checkKey of checkKeys) {
        if (questionsByLangAndTopic[lang] && questionsByLangAndTopic[lang][checkKey]) {
          matchedQuestions = matchedQuestions.concat(questionsByLangAndTopic[lang][checkKey]);
        }
      }
    }
    if (matchedQuestions.length > 0) {
      // Avoid duplicates
      const uniqueQuestions = Array.from(new Map(matchedQuestions.map(q => [q.id, q])).values());
      
      parsed.data.quiz = uniqueQuestions;
      
      // Stringify back to markdown
      const newContent = matter.stringify(parsed.content, parsed.data);
      fs.writeFileSync(file, newContent, 'utf-8');
      console.log(`Updated ${file} with ${uniqueQuestions.length} quiz questions.`);
      updatedCount++;
    }
  }

  console.log(`\nMigration complete. Updated ${updatedCount} lesson files.`);
}

migrate().catch(console.error);
