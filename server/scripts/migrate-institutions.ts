import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import connectToDatabase from "../db";
import Institution from "../models/Institution";
import Announcement from "../models/Announcement";
import Attendance from "../models/Attendance";
import AttendanceLocationLog from "../models/AttendanceLocationLog";
import Complaint from "../models/Complaint";
import CurfewConfig from "../models/CurfewConfig";
import FoodPoll from "../models/FoodPoll";
import GateConfig from "../models/GateConfig";
import GateLog from "../models/GateLog";
import GatePass from "../models/GatePass";
import GatePassExtension from "../models/GatePassExtension";
import GateScanRecord from "../models/GateScanRecord";
import HostelSettings from "../models/HostelSettings";
import LeaveRequest from "../models/LeaveRequest";
import MealRating from "../models/MealRating";
import MessMenu from "../models/MessMenu";
import MenuSuggestion from "../models/MenuSuggestion";
import Notification from "../models/Notification";
import QRTokenLog from "../models/QRTokenLog";
import Room from "../models/Room";
import RoomChangeRequest from "../models/RoomChangeRequest";
import StudentGateState from "../models/StudentGateState";
import User from "../models/User";
import UserFeedback from "../models/UserFeedback";

const tenantModels = [
  Announcement,
  Attendance,
  AttendanceLocationLog,
  Complaint,
  CurfewConfig,
  FoodPoll,
  GateConfig,
  GateLog,
  GatePass,
  GatePassExtension,
  GateScanRecord,
  HostelSettings,
  LeaveRequest,
  MealRating,
  MessMenu,
  MenuSuggestion,
  Notification,
  QRTokenLog,
  Room,
  RoomChangeRequest,
  StudentGateState,
  User,
  UserFeedback,
];

async function main() {
  await connectToDatabase();
  const database = mongoose.connection.db;
  if (!database) throw new Error("MongoDB is not connected.");

  const collections = await database.listCollections().toArray();
  const collectionNames = new Set(collections.map((collection) => collection.name));
  const tenantCollections = tenantModels
    .map((model) => model.collection.collectionName)
    .filter((name) => collectionNames.has(name));

  let orphanCount = 0;
  for (const collectionName of tenantCollections) {
    const collection = database.collection(collectionName);
    orphanCount += await collection.countDocuments({
      $or: [{ institutionId: { $exists: false } }, { institutionId: null }],
    });
  }

  let legacyInstitution: any = null;
  if (orphanCount > 0) {
    const legacyCode = (process.env.LEGACY_INSTITUTION_CODE || "LEGACY-HOSTEASE")
      .trim()
      .toUpperCase();
    legacyInstitution = await Institution.findOne({ code: legacyCode }).select(
      "+gatekeeperInviteCode"
    );

    if (!legacyInstitution) {
      legacyInstitution = await Institution.create({
        name: process.env.LEGACY_INSTITUTION_NAME || "Existing HostelEase Campus",
        code: legacyCode,
        type: "college",
        gatekeeperInviteCode: randomBytes(5).toString("hex").toUpperCase(),
      });
    }

    for (const collectionName of tenantCollections) {
      const collection = database.collection(collectionName);
      const result = await collection.updateMany(
        { $or: [{ institutionId: { $exists: false } }, { institutionId: null }] },
        { $set: { institutionId: legacyInstitution._id } }
      );
      if (result.modifiedCount > 0) {
        console.log(
          "Assigned " + result.modifiedCount + " existing record(s) in " +
          collectionName + " to " + legacyInstitution.code + "."
        );
      }
    }

    if (collectionNames.has(GateConfig.collection.collectionName)) {
      await database.collection(GateConfig.collection.collectionName).updateMany(
        { institutionId: legacyInstitution._id },
        { $set: { gateCode: legacyInstitution.gatekeeperInviteCode } }
      );
    }
  }

  const indexesToReplace = [
    { model: User, name: "registerId_1" },
    { model: GateConfig, name: "gateNumber_1" },
    { model: HostelSettings, name: "hostelBlock_1" },
    { model: CurfewConfig, name: "key_1" },
  ];

  for (const { model, name } of indexesToReplace) {
    const collectionName = model.collection.collectionName;
    if (!collectionNames.has(collectionName)) continue;
    const indexes = await model.collection.indexes();
    if (indexes.some((index) => index.name === name && index.unique)) {
      await model.collection.dropIndex(name);
      console.log("Replaced the cross-institution unique index on " + collectionName + ".");
    }
  }

  if (collectionNames.has(QRTokenLog.collection.collectionName)) {
    const collection = QRTokenLog.collection;
    const indexes = await collection.indexes();
    const oldExpiryIndex = indexes.find(
      (index) =>
        index.name === "expiresAt_1" && index.expireAfterSeconds === undefined
    );
    if (oldExpiryIndex?.name) {
      await collection.dropIndex(oldExpiryIndex.name);
      console.log("Replaced the QR token expiry index with its TTL index.");
    }
  }

  await Promise.all(tenantModels.map((model) => model.createIndexes()));

  console.log(
    orphanCount > 0
      ? "Institution migration complete. Existing accounts use institution code " +
          legacyInstitution.code + "."
      : "Institution indexes are ready. No unassigned records were found."
  );
}

main()
  .catch((error) => {
    console.error("Institution migration failed:", error?.message || "Unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
