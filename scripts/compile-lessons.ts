import fs from 'fs';
import path from 'path';
import { parseMarkdown, LessonZodSchema } from './md-to-json';

function getMarkdownFiles(dir: string): string[] {
  let results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  const list = fs.readdirSync(dir);
  for (const file of list) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getMarkdownFiles(filePath));
    } else if (filePath.endsWith('.md')) {
      results.push(filePath);
    }
  }
  return results;
}

function compile() {
  console.log('=====================================================================');
  console.log('🎓 SLAY THE BEAR - MULTILINGUAL LESSON COMPILER');
  console.log('=====================================================================');

  const contentDir = path.resolve(__dirname, '../content');
  const enDir = path.join(contentDir, 'en');
  const esDir = path.join(contentDir, 'es');

  const markdownFiles = [
    ...getMarkdownFiles(enDir),
    ...getMarkdownFiles(esDir)
  ];

  console.log(`🔍 Found ${markdownFiles.length} markdown lesson file(s) to compile.`);

  const compiledLessons: any[] = [];

  for (const file of markdownFiles) {
    try {
      const relativePath = path.relative(contentDir, file);
      const content = fs.readFileSync(file, 'utf8');
      const parsed = parseMarkdown(content);
      
      // Validate schema
      const validated = LessonZodSchema.parse(parsed);
      compiledLessons.push(validated);
      
      console.log(`✅ Compiled: ${relativePath} -> [${validated.language.toUpperCase()}] "${validated.title}" (slug: ${validated.slug})`);
    } catch (err: any) {
      console.error(`❌ Error compiling file: ${file}`);
      console.error(err);
      process.exit(1);
    }
  }

  const outputFilePath = path.join(contentDir, 'seed/seed-lessons.json');
  fs.writeFileSync(outputFilePath, JSON.stringify(compiledLessons, null, 2), 'utf8');

  console.log('---------------------------------------------------------------------');
  console.log(`🏆 SUCCESS: Compiled and aggregated ${compiledLessons.length} lessons.`);
  console.log(`📁 Output file: ${outputFilePath}`);
  console.log('=====================================================================');
}

compile();
