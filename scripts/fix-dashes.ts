import fs from 'fs';
import path from 'path';

function fixDashesInDir(dirPath: string) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    
    if (entry.isDirectory()) {
      fixDashesInDir(fullPath);
    } else if (entry.isFile() && fullPath.endsWith('.md')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      
      if (content.includes('—')) {
        // Replace em-dash with space-hyphen-space
        content = content.replace(/—/g, ' - ');
        fs.writeFileSync(fullPath, content, 'utf8');
        console.log(`✅ Fixed dashes in: ${fullPath}`);
      }
    }
  }
}

console.log("🧹 Scanning for and fixing em-dashes across all lessons...");
fixDashesInDir(path.join(__dirname, '..', 'content'));
console.log("🎉 All em-dashes have been replaced with standard hyphens.");
