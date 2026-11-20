import express from 'express';
import MessMenu from '../models/MessMenu';
import { authMiddleware } from '../middleware/auth';

const router = express.Router();

// Admins can select one block or review menus across their institution.
router.get('/', authMiddleware, async (req: any, res) => {
  try {
    const requestedBlock = typeof req.query.hostelBlock === 'string' ? req.query.hostelBlock.trim() : '';
    const hostelBlock = requestedBlock || (req.user.role?.toLowerCase() === 'admin' ? undefined : req.user.hostelBlock);
    const query = hostelBlock ? { hostelBlock } : {};
    const menus = await MessMenu.find(query).sort({ date: 1 });
    res.json(menus);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Get menu by date (Scoped by Block)
router.get('/:date', authMiddleware, async (req: any, res) => {
  try {
    const date = new Date(req.params.date);
    const requestedBlock = typeof req.query.hostelBlock === 'string' ? req.query.hostelBlock.trim() : '';
    const hostelBlock = requestedBlock || (req.user.role?.toLowerCase() === 'admin' ? undefined : req.user.hostelBlock);
    if (!hostelBlock && req.user.role?.toLowerCase() !== 'admin') {
      return res.status(400).json({ error: 'Your account is not assigned to a campus block' });
    }
    const blockFilter = hostelBlock ? { hostelBlock } : {};

    // 1. Fetch specific menus for this date
    const specificMenus = await MessMenu.find({
      date: {
        $gte: new Date(date.setHours(0, 0, 0, 0)),
        $lte: new Date(date.setHours(23, 59, 59, 999))
      },
      ...blockFilter
    });

    const allMealTypes: ('breakfast' | 'lunch' | 'dinner')[] = ['breakfast', 'lunch', 'dinner'];
    let finalMenus = [...specificMenus];

    // 2. Fill missing block/meal slots with defaults.
    if (allMealTypes.length > 0) {
      const dayOfWeek = new Date(req.params.date).getDay();
      const defaultMenus = await MessMenu.find({
        isDefault: true,
        dayOfWeek,
        ...blockFilter,
        mealType: { $in: allMealTypes }
      });
      const foundSlots = new Set(specificMenus.map(menu => `${menu.hostelBlock}|${menu.mealType}`));
      finalMenus = [...finalMenus, ...defaultMenus.filter(menu => !foundSlots.has(`${menu.hostelBlock}|${menu.mealType}`))];
    }

    // Sort to maintain consistency
    finalMenus.sort((a, b) => {
      const order: Record<string, number> = { breakfast: 0, lunch: 1, dinner: 2 };
      return (order[a.mealType] ?? 0) - (order[b.mealType] ?? 0);
    });

    res.json(finalMenus);
  } catch (error) {
    console.error("Fetch menu error:", error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Create mess menu (Admin Only - Scoped)
router.post('/', authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role?.toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }

    const requestedBlock = typeof req.body.hostelBlock === 'string' ? req.body.hostelBlock.trim() : '';
    const hostelBlock = requestedBlock || req.user.hostelBlock;
    if (!hostelBlock) return res.status(400).json({ error: 'A campus block is required' });

    // Force specific fields for security
    const menuData = {
      ...req.body,
      hostelBlock
    };

    const menu = new MessMenu(menuData);
    await menu.save();
    res.status(201).json(menu);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Update mess menu (Admin Only - Scoped)
router.put('/:id', authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role?.toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }

    const menu = await MessMenu.findOneAndUpdate(
      { _id: req.params.id },
      req.body,
      { new: true }
    );

    if (!menu) {
      return res.status(404).json({ error: 'Menu not found or unauthorized' });
    }
    res.json(menu);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Delete mess menu (Admin Only - Scoped)
router.delete('/:id', authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role?.toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }

    const menu = await MessMenu.findOneAndDelete({
      _id: req.params.id
    });

    if (!menu) {
      return res.status(404).json({ error: 'Menu not found or unauthorized' });
    }
    res.json({ message: 'Menu deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
