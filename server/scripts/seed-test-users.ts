import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import connectToDatabase from "../db";
import Institution from "../models/Institution";
import User from "../models/User";
import GateConfig from "../models/GateConfig";
import Room from "../models/Room";
import Attendance from "../models/Attendance";
import LeaveRequest from "../models/LeaveRequest";
import Complaint from "../models/Complaint";
import Announcement from "../models/Announcement";
import MessMenu from "../models/MessMenu";
import HostelSettings from "../models/HostelSettings";
import FoodPoll from "../models/FoodPoll";
import MenuSuggestion from "../models/MenuSuggestion";
import MealRating from "../models/MealRating";
import GatePass from "../models/GatePass";
import GateScanRecord from "../models/GateScanRecord";
import StudentGateState from "../models/StudentGateState";
import { runWithInstitutionScope } from "../tenancy/tenantScope";

// This is a deliberately public demo tenant; never use these credentials for a live institution.
export const DEMO_INSTITUTION_CODE = "CAMPUSDEMO";
export const DEMO_INSTITUTION_NAME = "CampusEase Demo College";
export const DEMO_PASSWORD = "CampusDemo2026!";
const DEMO_BLOCK = "Main Campus";
const DEMO_ROOM = "A-101";

function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function getIsoWeek(date: Date) {
  const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - (utcDate.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  return {
    week: Math.ceil((((utcDate.getTime() - yearStart.getTime()) / 86400000) + 1) / 7),
    year: utcDate.getUTCFullYear(),
  };
}

async function getDemoInstitution() {
  let institution = await Institution.findOne({ code: DEMO_INSTITUTION_CODE }).select(
    "+gatekeeperInviteCode"
  );

  if (institution && institution.name !== DEMO_INSTITUTION_NAME) {
    throw new Error(
      `The reserved demo code ${DEMO_INSTITUTION_CODE} already belongs to a different institution; no data was changed.`
    );
  }

  if (!institution) {
    institution = await Institution.create({
      name: DEMO_INSTITUTION_NAME,
      code: DEMO_INSTITUTION_CODE,
      type: "college",
      address: "Sample campus for product walkthroughs",
      gatekeeperInviteCode: randomBytes(5).toString("hex").toUpperCase(),
      isActive: true,
    });
  }

  return institution;
}

async function seed() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The demo database seeder is disabled in production.");
  }

  await connectToDatabase();
  const institution = await getDemoInstitution();

  await runWithInstitutionScope(institution._id, async () => {
    const password = await bcrypt.hash(DEMO_PASSWORD, 10);
    const admin = await User.findOneAndUpdate(
      { registerId: "DEMO-ADMIN" },
      {
        $set: {
          name: "Dr. Arjun Mehta",
          registerId: "DEMO-ADMIN",
          password,
          role: "admin",
          hostelBlock: DEMO_BLOCK,
          phone: "9000000001",
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    const student = await User.findOneAndUpdate(
      { registerId: "DEMO-STUDENT" },
      {
        $set: {
          name: "Aanya Sharma",
          registerId: "DEMO-STUDENT",
          password,
          role: "student",
          hostelBlock: DEMO_BLOCK,
          roomNumber: DEMO_ROOM,
          phone: "9000000002",
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    const gatekeeper = await User.findOneAndUpdate(
      { registerId: "DEMO-GATEKEEPER" },
      {
        $set: {
          name: "Ravi Kumar",
          registerId: "DEMO-GATEKEEPER",
          password,
          role: "gatekeeper",
          hostelBlock: DEMO_BLOCK,
          gateNumber: 1,
          phone: "9000000003",
        },
      },
      { upsert: true, new: true, runValidators: true }
    );

    await Room.findOneAndUpdate(
      { roomNumber: DEMO_ROOM, hostelBlock: DEMO_BLOCK },
      {
        $set: { capacity: 4, block: "A" },
        $setOnInsert: { roomNumber: DEMO_ROOM, hostelBlock: DEMO_BLOCK, currentOccupancy: 0 },
      },
      { upsert: true, new: true }
    );
    await GateConfig.findOneAndUpdate(
      { gateNumber: 1 },
      {
        $set: { gateCode: institution.gatekeeperInviteCode, assigned: true },
        $setOnInsert: { gateNumber: 1 },
      },
      { upsert: true, new: true }
    );

    const today = startOfDay(new Date());
    const sessions = [
      { name: "morning", hour: 8 },
      { name: "afternoon", hour: 13 },
    ] as const;
    for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
      const date = new Date(today);
      date.setDate(date.getDate() - daysAgo);
      for (const session of sessions) {
        const markedAt = new Date(date);
        markedAt.setHours(session.hour, 0, 0, 0);
        await Attendance.findOneAndUpdate(
          { userId: student._id, date, session: session.name },
          {
            $set: { isPresent: true, status: "present", markedAt },
            $setOnInsert: { userId: student._id, date, session: session.name },
          },
          { upsert: true, new: true }
        );
      }
    }

    const leaveFrom = new Date(today);
    leaveFrom.setDate(leaveFrom.getDate() + 5);
    const leaveTo = new Date(leaveFrom);
    leaveTo.setDate(leaveTo.getDate() + 2);
    await LeaveRequest.findOneAndUpdate(
      { userId: student._id, reason: "Family visit (demo request)" },
      {
        $set: {
          hostelBlock: DEMO_BLOCK,
          fromDate: leaveFrom,
          toDate: leaveTo,
          reason: "Family visit (demo request)",
          isEmergency: false,
          status: "pending",
        },
        $setOnInsert: { userId: student._id },
      },
      { upsert: true, new: true }
    );

    await Complaint.findOneAndUpdate(
      { userId: student._id, description: "Bathroom tap needs repair (demo)" },
      {
        $set: {
          hostelBlock: DEMO_BLOCK,
          category: "water",
          description: "Bathroom tap needs repair (demo)",
          isAnonymous: false,
          status: "in_progress",
          adminRemarks: "Maintenance team has been notified.",
        },
        $setOnInsert: { userId: student._id },
      },
      { upsert: true, new: true }
    );

    const announcements = [
      {
        title: "Welcome to the demo campus",
        content: "This sample workspace shows how students, campus administrators, and gate staff work together.",
        hostelBlock: undefined,
      },
      {
        title: "Library hours extended this week",
        content: "The central library is open until 9:00 PM for the midterm study period.",
        hostelBlock: DEMO_BLOCK,
      },
    ];
    for (const item of announcements) {
      const announcementFilter = item.hostelBlock
        ? { title: item.title, hostelBlock: item.hostelBlock }
        : { title: item.title, hostelBlock: null };
      await Announcement.findOneAndUpdate(
        announcementFilter,
        {
          $set: { content: item.content, isEmergency: false, isHoliday: false },
          $setOnInsert: { title: item.title, hostelBlock: item.hostelBlock },
        },
        { upsert: true, new: true }
      );
    }

    const menus = [
      { mealType: "breakfast", items: "Idli, sambar, fruit, tea" },
      { mealType: "lunch", items: "Vegetable biryani, raita, salad" },
      { mealType: "dinner", items: "Chapati, paneer curry, rice" },
    ] as const;
    let breakfastMenuId: mongoose.Types.ObjectId | undefined;
    for (const menu of menus) {
      const savedMenu = await MessMenu.findOneAndUpdate(
        { date: today, hostelBlock: DEMO_BLOCK, mealType: menu.mealType },
        {
          $set: {
            items: menu.items,
            menuItems: menu.items.split(", ").map((name) => ({ name })),
            isDefault: false,
            isSpecial: false,
          },
          $setOnInsert: { date: today, hostelBlock: DEMO_BLOCK, mealType: menu.mealType },
        },
        { upsert: true, new: true }
      );
      if (menu.mealType === "breakfast") breakfastMenuId = savedMenu._id;
    }

    await HostelSettings.findOneAndUpdate(
      { hostelBlock: DEMO_BLOCK },
      {
        $setOnInsert: {
          hostelBlock: DEMO_BLOCK,
          leaveWindowFrom: null,
          leaveWindowTo: null,
          leaveWindowLabel: "",
          updatedBy: admin._id,
        },
      },
      { upsert: true, new: true }
    );

    const { week, year } = getIsoWeek(today);
    const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
    await MenuSuggestion.findOneAndUpdate(
      {
        hostelBlock: DEMO_BLOCK,
        normalizedName: "masala dosa",
        weekNumber: week,
        year,
        dayOfWeek: dayNames[today.getDay()],
      },
      {
        $set: {
          dishName: "Masala dosa",
          category: "breakfast",
          type: "veg",
          frequency: "weekly",
          description: "Popular student choice for a filling breakfast.",
          suggestedBy: [{ userId: student._id, name: student.name, roomNumber: DEMO_ROOM }],
          votes: [student._id],
          voteCount: 1,
          status: "pending",
        },
        $setOnInsert: {
          hostelBlock: DEMO_BLOCK,
          normalizedName: "masala dosa",
          weekNumber: week,
          year,
          dayOfWeek: dayNames[today.getDay()],
        },
      },
      { upsert: true, new: true }
    );

    const poll = await FoodPoll.findOneAndUpdate(
      { hostelBlock: DEMO_BLOCK, title: "Choose Friday's special" },
      {
        $setOnInsert: {
          hostelBlock: DEMO_BLOCK,
          title: "Choose Friday's special",
          description: "Vote for the next campus lunch special.",
          foods: [
            { name: "Paneer tikka wrap", votes: [student._id] },
            { name: "Veg pulao", votes: [] },
            { name: "Chole bhature", votes: [] },
          ],
          createdBy: admin._id,
          isActive: true,
        },
      },
      { upsert: true, new: true }
    );
    await Announcement.findOneAndUpdate(
      { title: "📊 New Food Poll: Choose Friday's special", hostelBlock: DEMO_BLOCK },
      {
        $set: {
          content: "Vote for your favorite Friday lunch special in the Food Poll.",
          pollId: poll._id.toString(),
          isEmergency: false,
          isHoliday: false,
        },
        $setOnInsert: {
          title: "📊 New Food Poll: Choose Friday's special",
          hostelBlock: DEMO_BLOCK,
        },
      },
      { upsert: true, new: true }
    );

    if (breakfastMenuId) {
      await MealRating.findOneAndUpdate(
        { userId: student._id, menuItemId: breakfastMenuId },
        {
          $set: {
            hostelBlock: DEMO_BLOCK,
            rating: 5,
            feedback: "Fresh and filling (demo review).",
            mealType: "breakfast",
            date: today,
          },
          $setOnInsert: { userId: student._id, menuItemId: breakfastMenuId },
        },
        { upsert: true, new: true }
      );
    }

    const demoPassId = `DEMO-${String(institution._id)}-GP001`;
    const expectedReturnTime = new Date();
    expectedReturnTime.setHours(expectedReturnTime.getHours() + 4);
    const pass = await GatePass.findOneAndUpdate(
      { gatePassId: demoPassId },
      {
        $set: {
          userId: student._id,
          category: "ACADEMIC",
          reason: "Collect research materials (demo)",
          destination: "Campus library",
          expectedReturnTime,
          approvedReturnTime: expectedReturnTime,
          status: "APPROVED",
          approvedBy: admin._id,
          approvalTimestamp: new Date(),
        },
        $setOnInsert: { gatePassId: demoPassId },
      },
      { upsert: true, new: true }
    );
    await GateScanRecord.findOneAndUpdate(
      { gatePassId: demoPassId, stage: "EXIT", result: "SUCCESS" },
      {
        $setOnInsert: {
          scannedBy: gatekeeper._id,
          studentUserId: student._id,
          gatePassId: demoPassId,
          stage: "EXIT",
          result: "SUCCESS",
          message: "Demo scan record; not a real campus scan.",
          metadata: { demo: true },
        },
      },
      { upsert: true, new: true }
    );
    await StudentGateState.findOneAndUpdate(
      { userId: student._id },
      { $setOnInsert: { userId: student._id, currentState: "INSIDE_HOSTEL", attendanceLocked: false } },
      { upsert: true, new: true }
    );

    console.log(`Demo tenant ${institution.code} seeded with sample students, attendance, leave, complaints, menus, polls, and gate records.`);
    console.log("Demo account IDs: DEMO-STUDENT, DEMO-ADMIN, DEMO-GATEKEEPER.");
    console.log("The common public demo password is configured in the login screen.");
  });
}

seed()
  .catch((error) => {
    console.error("Demo seed failed:", error?.message || "Unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
