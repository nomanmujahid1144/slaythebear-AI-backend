import fs from 'fs';
import path from 'path';
import { LLMService } from '../src/services/llmService';

// Basic regex to extract frontmatter and content
const frontmatterRegex = /---\n([\s\S]*?)\n---/;

async function checkCopyright() {
  console.log("🛡️ Starting Copyright & Plagiarism Audit...");
  
  const contentDir = path.join(__dirname, '..', 'content', 'en');
  const files: string[] = [];

  // Recursively find all english markdown files
  function findFiles(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        findFiles(fullPath);
      } else if (entry.isFile() && fullPath.endsWith('.md')) {
        files.push(fullPath);
      }
    }
  }

  findFiles(contentDir);
  console.log(`🔍 Found ${files.length} English lessons to audit.\n`);

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    const match = frontmatterRegex.exec(content);
    
    if (match) {
      const frontmatter = match[1];
      const sourceMatch = frontmatter.match(/primary:\s*"([^"]+)"/);
      const titleMatch = frontmatter.match(/title:\s*"([^"]+)"/);
      
      const source = sourceMatch ? sourceMatch[1] : 'Unknown';
      const title = titleMatch ? titleMatch[1] : path.basename(filePath);
      
      if (source !== 'Unknown') {
        console.log(`\n======================================================`);
        console.log(`📄 Checking: ${title}`);
        console.log(`📚 Source: ${source}`);
        
        const systemPrompt = `You are an expert copyright attorney and plagiarism detection system.
Your job is to analyze the provided educational lesson and determine if it heavily plagiarizes or directly copies verbatim text from its primary source material.
The text should be original, in the voice of a character named "Mr. Finley".

Output ONLY a JSON response in the following format:
{
  "plagiarism_score": [0 to 100, where 0 is completely original, and 100 is direct plagiarism],
  "verdict": "[SAFE | WARNING | DANGER]",
  "analysis": "[Short 1-2 sentence explanation of why you gave this score]"
}`;

        const userPrompt = `
Primary Source Material to check against: ${source}

Lesson Text:
${content}
`;

        try {
          const response = await LLMService.executeChat(systemPrompt, [], userPrompt, { skipCache: true });
          
          let resultJson = response.content;
          // Strip any markdown json wrapper
          resultJson = resultJson.replace(/^```json\n/, '').replace(/\n```$/, '');
          
          const result = JSON.parse(resultJson);
          
          const icon = result.verdict === 'SAFE' ? '✅' : (result.verdict === 'WARNING' ? '⚠️' : '🚨');
          console.log(`Score: ${result.plagiarism_score}/100 | Verdict: ${icon} ${result.verdict}`);
          console.log(`Analysis: ${result.analysis}`);
          
          // Brief pause to respect API rate limits
          await new Promise(res => setTimeout(res, 1000));
        } catch (e) {
          console.error(`❌ Failed to analyze ${title}.`);
        }
      }
    }
  }
  
  console.log("\n🛡️ Copyright Audit Complete.");
  process.exit(0);
}

checkCopyright();
