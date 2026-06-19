import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

// Import Mongoose Models
import { Level } from '../src/models/Level';
import { Badge } from '../src/models/Badge';
import { ModuleModel } from '../src/models/Module';
import { Lesson } from '../src/models/Lesson';
import { Quiz } from '../src/models/Quiz';

dotenv.config();

const RESET_FLAG = process.argv.includes('--reset');

async function seedDatabase() {
  console.log('=====================================================================');
  console.log('🌱 SLAY THE BEAR - CURRICULUM SEED PROCESS STARTING');
  console.log('=====================================================================\n');

  const mongoUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear';
  
  try {
    await mongoose.connect(mongoUrl, { maxPoolSize: 10 });
    console.log('🟢 MongoDB connected successfully for seeding.');

    if (RESET_FLAG) {
      console.log('⚠️ --reset flag detected. Dropping curriculum collections...');
      
      const collectionsToDrop = ['levels', 'badges', 'modules', 'lessons', 'quizzes'];
      const db = mongoose.connection.db;
      if (db) {
        const activeCollections = (await db.listCollections().toArray()).map(c => c.name);

        for (const col of collectionsToDrop) {
          if (activeCollections.includes(col)) {
            await db.dropCollection(col);
            console.log(`🗑️ Dropped collection: ${col}`);
          }
        }
      }
      console.log('✅ Collection cleanup completed.\n');
    }

    // Paths to seed JSON files
    const levelsPath = path.join(__dirname, '../content/seed/seed-levels.json');
    const badgesPath = path.join(__dirname, '../content/seed/seed-badges.json');
    const modulesPath = path.join(__dirname, '../content/seed/seed-modules.json');
    const lessonsPath = path.join(__dirname, '../content/seed/seed-lessons.json');
    const quizzesPath = path.join(__dirname, '../content/seed/seed-quizzes.json');

    // 1. Seed Levels
    let levelsCount = 0;
    if (fs.existsSync(levelsPath)) {
      const levelsData = JSON.parse(fs.readFileSync(levelsPath, 'utf8'));
      for (const item of levelsData) {
        await Level.updateOne(
          { slug: item.slug },
          { $set: item },
          { upsert: true }
        );
        levelsCount++;
      }
      console.log(`✅ Seeded Levels: ${levelsCount} entries.`);
    } else {
      console.log('⚠️ levels seed file not found, skipping.');
    }

    // 2. Seed Badges
    let badgesCount = 0;
    if (fs.existsSync(badgesPath)) {
      const badgesData = JSON.parse(fs.readFileSync(badgesPath, 'utf8'));
      for (const item of badgesData) {
        await Badge.updateOne(
          { slug: item.slug },
          { $set: item },
          { upsert: true }
        );
        badgesCount++;
      }
      console.log(`✅ Seeded Badges: ${badgesCount} entries.`);
    } else {
      console.log('⚠️ badges seed file not found, skipping.');
    }

    // 3. Seed Modules
    let modulesCount = 0;
    if (fs.existsSync(modulesPath)) {
      const modulesData = JSON.parse(fs.readFileSync(modulesPath, 'utf8'));
      for (const item of modulesData) {
        await ModuleModel.updateOne(
          { slug: item.slug },
          { $set: item },
          { upsert: true }
        );
        modulesCount++;
      }
      console.log(`✅ Seeded Modules: ${modulesCount} entries.`);
    } else {
      console.log('⚠️ modules seed file not found, skipping.');
    }

    // 4. Seed Lessons
    let lessonsCount = 0;
    if (fs.existsSync(lessonsPath)) {
      const lessonsData = JSON.parse(fs.readFileSync(lessonsPath, 'utf8'));
      for (const item of lessonsData) {
        await Lesson.updateOne(
          { slug: item.slug, language: item.language || 'en' },
          { $set: item },
          { upsert: true }
        );
        lessonsCount++;
      }
      console.log(`✅ Seeded Lessons: ${lessonsCount} entries.`);
    } else {
      console.log('⚠️ lessons seed file not found, skipping.');
    }

    // 5. Seed Quizzes
    let quizzesCount = 0;
    if (fs.existsSync(quizzesPath)) {
      const quizzesData = JSON.parse(fs.readFileSync(quizzesPath, 'utf8'));
      for (const item of quizzesData) {
        // Map the seed quiz schema to the database Quiz model schema.
        // The database schema needs unique quiz_id, created_for, questions structure.
        const dbQuizPayload = {
          quiz_id: item.slug,
          topic: item.module_slug,
          level: item.level,
          difficulty: item.level,
          questions: item.questions,
          created_for: 'SYSTEM_TEMPLATE',
          created_at: new Date()
        };
        await Quiz.updateOne(
          { quiz_id: dbQuizPayload.quiz_id, created_for: 'SYSTEM_TEMPLATE' },
          { $set: dbQuizPayload },
          { upsert: true }
        );
        quizzesCount++;
      }
      console.log(`✅ Seeded Quizzes: ${quizzesCount} entries.`);
    } else {
      console.log('⚠️ quizzes seed file not found, skipping.');
    }

    console.log('\n=====================================================================');
    console.log(`🏆 SUCCESS: Seeded ${levelsCount} levels, ${modulesCount} modules, ${lessonsCount} lessons, ${quizzesCount} quizzes, ${badgesCount} badges`);
    console.log('=====================================================================');

  } catch (error) {
    console.error('❌ Seeding process failed with error:', error);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from database.');
  }
}

seedDatabase();
