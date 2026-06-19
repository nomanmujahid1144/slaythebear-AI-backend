import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

async function cleanTestData() {
  const mongoUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear';

  try {
    await mongoose.connect(mongoUrl);
    console.log('[CLEAN] Connected to MongoDB.');

    const db = mongoose.connection.db;
    if (!db) {
      console.error('[CLEAN] Failed to get database handle.');
      process.exit(1);
    }

    // Collections to wipe (user-generated data)
    const userCollections: { name: string; label: string }[] = [
      { name: 'userprogresses', label: 'user profiles' },
      { name: 'auditlogs', label: 'audit logs' },
      { name: 'disclosureacceptances', label: 'disclosure acceptances' },
      { name: 'dailychallenges', label: 'daily challenges' },
    ];

    for (const { name, label } of userCollections) {
      const activeCollections = (await db.listCollections().toArray()).map(c => c.name);
      if (!activeCollections.includes(name)) {
        console.log(`[CLEAN] Skipped ${name}: collection does not exist.`);
        continue;
      }
      const count = await db.collection(name).countDocuments();
      await db.collection(name).deleteMany({});
      console.log(`[CLEAN] Deleted ${count} ${label} from ${name}.`);
    }

    await mongoose.disconnect();
    console.log('[CLEAN] Done.');
    process.exit(0);
  } catch (err) {
    console.error('[CLEAN] Error:', err);
    process.exit(1);
  }
}

cleanTestData();
