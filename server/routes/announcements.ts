import express from 'express';
import Announcement from '../models/Announcement';
import { authMiddleware } from '../middleware/auth';

const router = express.Router();

// Admins can manage the institution's announcements; students see their block and institution-wide posts.
router.get('/', authMiddleware, async (req: any, res) => {
  try {
    const oneWeekAgo = new Date();
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    const query: any = { createdAt: { $gte: oneWeekAgo } };
    const requestedBlock = typeof req.query.hostelBlock === 'string' ? req.query.hostelBlock.trim() : '';

    if (req.user.role?.toLowerCase() === 'admin') {
      if (requestedBlock) query.hostelBlock = requestedBlock;
    } else {
      query.$or = [
        { hostelBlock: req.user.hostelBlock },
        { hostelBlock: null },
        { hostelBlock: { $exists: false } }
      ];
    }

    const announcements = await Announcement.find(query).sort({ createdAt: -1 });

    res.json(announcements);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Create an institution-wide or block-specific announcement.
router.post('/', authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role?.toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }

    const { title, content, isEmergency, isHoliday, isGlobal } = req.body;
    const requestedBlock = typeof req.body.hostelBlock === 'string' ? req.body.hostelBlock.trim() : '';
    const hostelBlock = isGlobal ? undefined : requestedBlock || req.user.hostelBlock;

    const announcement = new Announcement({
      title,
      content,
      isEmergency,
      isHoliday,
      hostelBlock
    });

    await announcement.save();
    res.status(201).json(announcement);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Update announcement
router.put('/:id', authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role?.toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }

    const announcement = await Announcement.findOne({ _id: req.params.id });
    if (!announcement) return res.status(404).json({ error: 'Not found' });

    const updated = await Announcement.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Delete announcement
router.delete('/:id', authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role?.toLowerCase() !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }

    const announcement = await Announcement.findOne({ _id: req.params.id });
    if (!announcement) return res.status(404).json({ error: 'Not found' });

    await Announcement.findByIdAndDelete(req.params.id);
    res.json({ message: 'Announcement deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
