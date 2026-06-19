import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { User } from '../src/models/User';
import { hashPassword } from '../src/utils/auth';

dotenv.config();

/**
 * Seeds (or promotes) a single admin user.
 *
 * Production registration always assigns role 'user' — there is no in-app path
 * to create an admin in production. This script is that path: run it once per
 * environment to provision the compliance/admin account.
 *
 * Credentials come from env so they are never hardcoded:
 *   SEED_ADMIN_EMAIL, SEED_ADMIN_USERNAME, SEED_ADMIN_PASSWORD
 *
 * Idempotent: if the user already exists it is promoted to admin (and its
 * password reset to the supplied value); otherwise it is created.
 */
async function seedAdmin(): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const username = process.env.SEED_ADMIN_USERNAME?.trim();
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!email || !username || !password) {
    console.error('Missing credentials. Set SEED_ADMIN_EMAIL, SEED_ADMIN_USERNAME, and SEED_ADMIN_PASSWORD.');
    process.exit(1);
  }

  // Mirror the registration password policy so seeded admins are not weaker.
  const strong =
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password);
  if (!strong) {
    console.error('SEED_ADMIN_PASSWORD must be 8+ chars with upper, lower, digit, and a special character.');
    process.exit(1);
  }

  const mongoUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear';

  try {
    await mongoose.connect(mongoUrl, { maxPoolSize: 5 });
    console.log(`Connected to MongoDB at ${mongoUrl}`);

    const password_hash = hashPassword(password);
    const existing = await User.findOne({ $or: [{ email }, { username }] });

    if (existing) {
      existing.role = 'admin';
      existing.email = email;
      existing.username = username;
      existing.password_hash = password_hash;
      await existing.save();
      console.log(`Promoted existing user "${username}" to admin and reset its password.`);
    } else {
      await User.create({ email, username, password_hash, role: 'admin' });
      console.log(`Created admin user "${username}" <${email}>.`);
    }

    console.log('Admin seed complete.');
  } catch (error: any) {
    console.error('Admin seed failed:', error.message || error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedAdmin();
