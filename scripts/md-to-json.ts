import fs from 'fs';
import path from 'path';
import { z } from 'zod';

export const LessonZodSchema = z.object({
  slug: z.string().min(1),
  module_slug: z.string().min(1),
  level: z.string().min(1),
  title: z.string().min(1),
  order: z.number().int().positive(),
  topics: z.array(z.string()),
  xp_reward: z.number().int().positive(),
  estimated_minutes: z.number().int().positive(),
  version: z.string(),
  sources: z.object({
    primary: z.string(),
    secondary: z.string().optional(),
    reference: z.string().optional(),
  }),
  content: z.object({
    introduction: z.string(),
    key_concepts: z.array(
      z.object({
        title: z.string(),
        body: z.string(),
      })
    ),
    did_you_know: z.string().optional(),
    finley_quote: z.string().optional(),
    summary: z.string(),
  }),
  language: z.string().default('en'),
});

export function parseMarkdown(mdContent: string): any {
  // Normalize line endings
  const lines = mdContent.replace(/\r\n/g, '\n').split('\n');
  
  // 1. Parse Frontmatter
  let inFrontmatter = false;
  const frontmatterLines: string[] = [];
  let bodyStartIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === '---') {
      if (!inFrontmatter) {
        inFrontmatter = true;
      } else {
        bodyStartIndex = i + 1;
        break;
      }
    } else if (inFrontmatter) {
      frontmatterLines.push(lines[i]);
    }
  }

  const frontmatter: any = {};
  let currentKey = '';
  let inSourcesBlock = false;

  for (const line of frontmatterLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Detect sources hierarchy
    if (trimmed === 'sources:') {
      frontmatter.sources = {};
      inSourcesBlock = true;
      continue;
    }

    if (inSourcesBlock && (trimmed.startsWith('primary:') || trimmed.startsWith('secondary:') || trimmed.startsWith('reference:'))) {
      const parts = trimmed.split(':');
      const key = parts[0].trim();
      let value = parts.slice(1).join(':').trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      frontmatter.sources[key] = value;
      continue;
    }

    if (!trimmed.startsWith('  ') && !trimmed.startsWith('	')) {
      inSourcesBlock = false;
    }

    const colonIndex = trimmed.indexOf(':');
    if (colonIndex !== -1) {
      const key = trimmed.slice(0, colonIndex).trim();
      let valStr = trimmed.slice(colonIndex + 1).trim();

      // Handle simple arrays e.g. topics: [budgeting, income]
      if (valStr.startsWith('[') && valStr.endsWith(']')) {
        const arr = valStr.slice(1, -1).split(',').map(s => s.trim().replace(/^['"]|['"]$/g, ''));
        frontmatter[key] = arr;
      } else {
        // Strip quotes if present
        if ((valStr.startsWith('"') && valStr.endsWith('"')) || (valStr.startsWith("'") && valStr.endsWith("'"))) {
          valStr = valStr.slice(1, -1);
        }
        
        // Cast numerical values
        if (!isNaN(valStr as any) && valStr !== '') {
          frontmatter[key] = Number(valStr);
        } else {
          frontmatter[key] = valStr;
        }
      }
    }
  }

  // 2. Parse Body Sections
  const bodyText = lines.slice(bodyStartIndex).join('\n');
  const sections = bodyText.split(/(?=^##\s+)/m);

  let introduction = '';
  const key_concepts: Array<{ title: string; body: string }> = [];
  let did_you_know = '';
  let finley_quote = '';
  let summary = '';

  // Scan for any Finley quotes first
  const finleyQuoteRegex = /Mr\.\s+Finley:\s*[\r\n]*["']([\s\S]*?)["']/i;
  const finleyMatch = bodyText.match(finleyQuoteRegex);
  if (finleyMatch) {
    finley_quote = finleyMatch[1].trim();
  }

  for (const sec of sections) {
    const trimmedSec = sec.trim();
    if (!trimmedSec) continue;

    const firstLineEnd = trimmedSec.indexOf('\n');
    const header = trimmedSec.slice(0, firstLineEnd).replace('##', '').trim();
    const content = trimmedSec.slice(firstLineEnd).trim();

    if (header.toUpperCase() === 'HOOK') {
      introduction = content;
    } else if (header.toUpperCase().startsWith('KEY CONCEPT')) {
      // Concept title could contain details like "KEY CONCEPT 1: Income vs Expenses"
      const titleParts = header.split(':');
      const conceptTitle = titleParts.length > 1 ? titleParts[1].trim() : header;
      key_concepts.push({
        title: conceptTitle,
        body: content,
      });
    } else if (header.toUpperCase() === 'DID YOU KNOW') {
      did_you_know = content;
    } else if (header.toUpperCase() === 'KEY TAKEAWAY') {
      summary = content;
    }
  }

  return {
    slug: frontmatter.slug,
    module_slug: frontmatter.module,
    level: frontmatter.level,
    title: frontmatter.title,
    order: frontmatter.order,
    topics: frontmatter.topics || [],
    xp_reward: frontmatter.xp_reward || 50,
    estimated_minutes: frontmatter.estimated_minutes || 5,
    version: String(frontmatter.version || "1.0"),
    sources: frontmatter.sources || { primary: "General Reference" },
    content: {
      introduction,
      key_concepts,
      did_you_know: did_you_know || undefined,
      finley_quote: finley_quote || undefined,
      summary,
    },
    language: frontmatter.language || 'en',
  };
}

function runConverter() {
  const args = process.argv;
  const inputArgIndex = args.indexOf('--input');
  const outputArgIndex = args.indexOf('--output');

  if (inputArgIndex === -1 || outputArgIndex === -1) {
    console.error('❌ Missing arguments! Usage: ts-node scripts/md-to-json.ts --input <file.md> --output <dir>');
    process.exit(1);
  }

  const inputPath = path.resolve(args[inputArgIndex + 1]);
  const outputDir = path.resolve(args[outputArgIndex + 1]);

  if (!fs.existsSync(inputPath)) {
    console.error(`❌ Input markdown file not found: ${inputPath}`);
    process.exit(1);
  }

  try {
    const mdContent = fs.readFileSync(inputPath, 'utf8');
    const parsedData = parseMarkdown(mdContent);

    // Validate using Zod schema
    const validatedData = LessonZodSchema.parse(parsedData);

    // Ensure output dir exists
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const outputFilePath = path.join(outputDir, `${validatedData.slug}.json`);
    fs.writeFileSync(outputFilePath, JSON.stringify(validatedData, null, 2), 'utf8');

    console.log('=====================================================================');
    console.log('🎓 SLAY THE BEAR - MARKDOWN TO JSON CONVERTER');
    console.log('=====================================================================');
    console.log(`📝 Parsed Markdown: "${validatedData.title}"`);
    console.log(`✅ Validated Zod Schema for level: "${validatedData.level}"`);
    console.log(`📁 Saved JSON lesson to: ${outputFilePath}`);
    console.log('=====================================================================');

  } catch (err: any) {
    if (err instanceof z.ZodError) {
      console.error('❌ Validation Error in Lesson Zod Schema:');
      console.error(JSON.stringify(err.issues, null, 2));
    } else {
      console.error('❌ Conversion process failed with error:', err);
    }
    process.exit(1);
  }
}

if (require.main === module) {
  runConverter();
}
