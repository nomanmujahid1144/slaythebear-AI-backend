import { UserProgress } from '../models/UserProgress';
import { XPLedger } from '../models/XPLedger';
import { UserLevel } from '../types';

export class XPService {
  public static calculateLevel(xp: number): UserLevel {
    if (xp >= 10000) return 'Expert';
    if (xp >= 5000) return 'Advanced';
    if (xp >= 1000) return 'Intermediate';
    return 'Beginner';
  }

  // Ordering for the level enum. Used to keep current_level monotonic so an
  // XP-based recompute can never pull back a curriculum-driven advancement.
  private static readonly LEVEL_ORDER: Record<string, number> = {
    Beginner: 0, Intermediate: 1, Advanced: 2, Expert: 3,
  };

  public static async awardXP(
    user_id: string,
    amount: number,
    reason: string,
    quiz_id?: string
  ): Promise<{ xp_balance: number; level: UserLevel; streak: number; badgesEarned: string[] }> {
    // Idempotency for quiz awards: if this (user, quiz) already has a ledger
    // entry, do not award again. This explicit check is the reliable guard; the
    // unique (user_id, quiz_id) index is a secondary backstop for races.
    if (quiz_id) {
      const existing = await XPLedger.findOne({ user_id, quiz_id });
      if (existing) {
        const progress = await UserProgress.findOne({ user_id });
        if (progress) {
          return {
            xp_balance: progress.xp,
            level: this.calculateLevel(progress.xp),
            streak: progress.streak,
            badgesEarned: [],
          };
        }
      }
    }

    try {
      const ledgerEntry = new XPLedger({
        user_id,
        amount,
        reason,
        quiz_id,
        timestamp: new Date(),
      });
      await ledgerEntry.save();
    } catch (err: any) {
      if ((err.code === 11000 || err.message?.includes('E11000')) && quiz_id) {
        const progress = await UserProgress.findOne({ user_id });
        if (progress) {
          const xpLevel = this.calculateLevel(progress.xp);
          return {
            xp_balance: progress.xp,
            level: xpLevel,
            streak: progress.streak,
            badgesEarned: [],
          };
        }
      }
      throw err;
    }

    const progress = await UserProgress.findOneAndUpdate(
      { user_id },
      {
        $inc: { xp: amount },
        $setOnInsert: {
          streak: 0,
          last_active: new Date(),
          badges: [],
          completed_lessons: [],
          current_module: 'getting-started',
          current_level: 'Beginner',
        },
      },
      { new: true, upsert: true }
    );

    // current_level is monotonic and always a valid enum value. Normalize any
    // legacy/invalid stored value up to Beginner, then only raise the level from
    // the XP-derived tier — never lower it (curriculum completion may have
    // advanced it past what XP alone implies).
    const storedOrder = XPService.LEVEL_ORDER[progress.current_level] ?? -1;
    const oldLevel: UserLevel = storedOrder >= 0 ? (progress.current_level as UserLevel) : 'Beginner';
    const xpLevel = this.calculateLevel(progress.xp);
    const newLevel: UserLevel =
      XPService.LEVEL_ORDER[xpLevel] > XPService.LEVEL_ORDER[oldLevel] ? xpLevel : oldLevel;

    // Streak counts consecutive calendar days of activity. Comparing whole UTC
    // days (rather than elapsed hours) avoids over-counting multiple same-day
    // awards, and because streak + last_active are written together below, it
    // makes concurrent same-day awards converge on the same value.
    const now = new Date();
    const dayStart = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const dayDiff = Math.round((dayStart(now) - dayStart(progress.last_active)) / 86_400_000);

    let newStreak = progress.streak;
    if (dayDiff === 1) {
      newStreak = progress.streak + 1; // next calendar day: continue the streak
    } else if (dayDiff > 1) {
      newStreak = 1; // a day was missed: reset
    }
    // dayDiff <= 0 (same day, or minor clock skew): unchanged

    const badgesEarned: string[] = [];
    const badgesToAdd: string[] = [];
    if (newLevel !== oldLevel) {
      const badgeName = `${newLevel} Status`;
      if (!progress.badges.includes(badgeName)) badgesToAdd.push(badgeName);
    }
    if (progress.xp >= 1000 && !progress.badges.includes('XP Pioneer')) {
      badgesToAdd.push('XP Pioneer');
    }
    if (newStreak >= 7 && !progress.badges.includes('Weekly Streak')) {
      badgesToAdd.push('Weekly Streak');
    }

    const update: Record<string, unknown> = {
      $set: { current_level: newLevel, streak: newStreak, last_active: now },
    };
    if (badgesToAdd.length > 0) {
      (update as any).$addToSet = { badges: { $each: badgesToAdd } };
      badgesEarned.push(...badgesToAdd);
    }
    const finalDoc = await UserProgress.findOneAndUpdate({ user_id }, update, { new: true });

    return {
      xp_balance: finalDoc ? finalDoc.xp : progress.xp,
      level: newLevel,
      streak: newStreak,
      badgesEarned,
    };
  }
}
