import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { UserProgress } from '../models/UserProgress';
import { ModuleModel } from '../models/Module';

export const createOnboarding = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user_id = req.user_id;
    const { language = 'en', display_name } = res.locals?.cleanBody || req.body;

    if (!user_id) {
      res.status(401).json({ error: 'Unauthorized user context.' });
      return;
    }

    let progress = await UserProgress.findOne({ user_id });

    const firstModule = await ModuleModel.findOne({ level_slug: 'beginner' }).sort({ order: 1 });
    const fallbackModuleSlug = firstModule ? firstModule.slug : 'money-management-fundamentals';

    if (progress) {
      res.status(200).json({ 
        already_onboarded: true, 
        current_level: progress.current_level, 
        current_module: progress.current_module,
        xp: progress.xp,
      });
      return;
    }

    try {
      progress = await UserProgress.create({
        user_id,
        xp: 0,
        streak: 0,
        badges: [],
        completed_lessons: [],
        current_module: fallbackModuleSlug,
        current_level: 'Beginner',
        language,
        last_active: new Date(),
      });
    } catch (createErr: any) {
      if (createErr?.code === 11000) {
        const existing = await UserProgress.findOne({ user_id });
        res.status(200).json({
          already_onboarded: true,
          current_level: existing?.current_level,
          current_module: existing?.current_module,
          xp: existing?.xp,
        });
        return;
      }
      throw createErr;
    }

    res.status(201).json({
      success: true,
      user_id,
      current_level: progress.current_level,
      first_module: { 
        slug: fallbackModuleSlug, 
        title: firstModule ? firstModule.title : 'Money Management',
        lesson_count: 5 
      },
      xp: 0,
      language: progress.language
    });
  } catch (error: any) {
    console.error('Failed to create onboarding profile:', error);
    res.status(500).json({
      error: 'Failed to complete onboarding.',
    });
  }
};

export default { createOnboarding };
