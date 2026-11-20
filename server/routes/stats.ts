import express from "express";
import User from "../models/User";
import Attendance from "../models/Attendance";
import LeaveRequest from "../models/LeaveRequest";
import Complaint from "../models/Complaint";
import MenuSuggestion from "../models/MenuSuggestion";
import RoomChangeRequest from "../models/RoomChangeRequest";
import HostelSettings from "../models/HostelSettings";
import Room from "../models/Room";
import { authMiddleware } from "../middleware/auth";

const router = express.Router();

router.get("/admin", authMiddleware, async (req: any, res) => {
    try {
        if (req.user.role?.toLowerCase() !== "admin") {
            return res.status(403).json({ message: "Admins only" });
        }

        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');

        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

        const students = await User.find({ role: "student" }).select("_id name registerId roomNumber phone hostelBlock");
        const studentIds = students.map(s => s._id);

        const [attendancesToday, approvedLeavesToday, hostelSettings, pendingLeaveCount, openComplaintCount, recentSuggestions, pendingRoomChanges, rooms] = await Promise.all([
            Attendance.find({ userId: { $in: studentIds }, date: { $gte: todayStart, $lte: todayEnd }, isPresent: true }),
            LeaveRequest.find({
                status: "approved",
                fromDate: { $lte: todayEnd },
                toDate: { $gte: todayStart }
            }),
            HostelSettings.find({}),
            LeaveRequest.countDocuments({ status: "pending" }),
            Complaint.countDocuments({ status: { $ne: "resolved" } }),
            MenuSuggestion.find({}).sort({ createdAt: -1 }).limit(3),
            RoomChangeRequest.countDocuments({ status: "pending" }),
            Room.find({}).lean()
        ]);

        const activeHolidaySettings = hostelSettings.filter(setting =>
            setting.leaveWindowLabel &&
            setting.leaveWindowFrom &&
            setting.leaveWindowTo &&
            todayEnd >= new Date(new Date(setting.leaveWindowFrom).setHours(0, 0, 0, 0)) &&
            todayStart <= new Date(new Date(setting.leaveWindowTo).setHours(23, 59, 59, 999))
        );
        const holidayBlocks = new Set(activeHolidaySettings.map(setting => setting.hostelBlock));

        const presentIds = new Set(attendancesToday.map(a => a.userId.toString()));
        const isHolidayToday = activeHolidaySettings.length > 0;
        const absentStudents: any[] = [];
        const leaveStudents: any[] = [];

        students.forEach(student => {
            if (!presentIds.has(student._id.toString())) {
                const isOnApprovedLeave = approvedLeavesToday.some(l => l.userId.toString() === student._id.toString());
                if (isOnApprovedLeave || holidayBlocks.has(student.hostelBlock || "")) {
                    leaveStudents.push(student);
                } else {
                    absentStudents.push(student);
                }
            }
        });

        // Calculate room stats
        const roomOccupancyMap = new Map();
        students.forEach(student => {
            if (student.roomNumber) {
                roomOccupancyMap.set(student.roomNumber, (roomOccupancyMap.get(student.roomNumber) || 0) + 1);
            }
        });

        const totalRoomsCount = rooms.length;
        const vacantRoomsCount = rooms.filter(room => (roomOccupancyMap.get(room.roomNumber) || 0) === 0).length;

        res.json({
            studentCount: students.length,
            attendanceCount: presentIds.size,
            leaveCount: leaveStudents.length,
            absentCount: absentStudents.length,
            pendingLeaveCount,
            openComplaintCount,
            pendingRoomChanges,
            absentStudents,
            leaveStudents,
            recentSuggestions,
            totalRoomsCount,
            vacantRoomsCount,
            isHoliday: isHolidayToday,
            holidayLabel: activeHolidaySettings.map(setting => setting.leaveWindowLabel).filter(Boolean).join(", ")
        });
    } catch (error) {
        console.error("Error fetching admin stats:", error);
        res.status(500).json({ error: "Server error" });
    }
});

export default router;
