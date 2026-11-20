import { randomBytes } from "node:crypto";
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import Institution, { INSTITUTION_TYPES } from "../models/Institution";
import User from "../models/User";
import GateConfig from "../models/GateConfig";
import { authMiddleware } from "../middleware/auth";
import { JWT_SECRET } from "../config/env";
import { runWithInstitutionScope } from "../tenancy/tenantScope";

const router = express.Router();

function makeInstitutionCode(name: string): string {
  const prefix =
    name
      .normalize("NFKD")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toUpperCase()
      .slice(0, 18) || "CAMPUS";
  return prefix + "-" + randomBytes(3).toString("hex").toUpperCase();
}

function makeStaffInviteCode(): string {
  return randomBytes(5).toString("hex").toUpperCase();
}

function makeUserPayload(user: any, institution: any) {
  return {
    id: String(user._id),
    registerId: user.registerId,
    name: user.name,
    phone: user.phone,
    role: "admin",
    hostelBlock: user.hostelBlock,
    institutionId: String(institution._id),
    institutionName: institution.name,
    institutionCode: institution.code,
    institutionType: institution.type,
    gatekeeperInviteCode: institution.gatekeeperInviteCode,
  };
}

function makeToken(user: any, institution: any): string {
  return jwt.sign(
    {
      id: user._id,
      role: "admin",
      institutionId: String(institution._id),
      institutionCode: institution.code,
      institutionName: institution.name,
      hostelBlock: user.hostelBlock,
    },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

router.get("/lookup/:code", async (req, res) => {
  try {
    const code = String(req.params.code || "").trim().toUpperCase();
    const institution = await Institution.findOne({
      code,
      isActive: true,
    }).select("name code type");

    if (!institution) {
      return res.status(404).json({ error: "Institution code was not found." });
    }
    return res.json({
      success: true,
      institution: {
        name: institution.name,
        code: institution.code,
        type: institution.type,
      },
    });
  } catch {
    return res.status(500).json({ error: "Institution could not be looked up." });
  }
});

router.get("/workspace", authMiddleware, async (req: any, res) => {
  try {
    const institution = await Institution.findById(req.user.institutionId).select(
      "+gatekeeperInviteCode"
    );
    if (!institution) {
      return res.status(404).json({ error: "Institution was not found." });
    }
    return res.json({
      success: true,
      institution: {
        id: String(institution._id),
        name: institution.name,
        code: institution.code,
        type: institution.type,
        geofence: institution.geofence || null,
        ...(req.user.role === "admin"
          ? { gatekeeperInviteCode: institution.gatekeeperInviteCode }
          : {}),
      },
    });
  } catch {
    return res.status(500).json({ error: "Institution workspace could not be loaded." });
  }
});

router.post("/register", async (req, res) => {
  try {
    const {
      name,
      type,
      address,
      contactEmail,
      adminName,
      adminRegisterId,
      adminPassword,
      adminPhone,
    } = req.body;

    const institutionName = typeof name === "string" ? name.trim() : "";
    const administratorName =
      typeof adminName === "string" ? adminName.trim() : "";
    const registerId =
      typeof adminRegisterId === "string" ? adminRegisterId.trim() : "";
    const password = typeof adminPassword === "string" ? adminPassword : "";
    const institutionType =
      typeof type === "string" ? type.trim().toLowerCase() : "college";

    if (!institutionName || !administratorName || !registerId || !password) {
      return res.status(400).json({
        error: "Institution name and first administrator details are required.",
      });
    }
    if (institutionName.length > 120 || administratorName.length > 120) {
      return res.status(400).json({ error: "Names must be 120 characters or fewer." });
    }
    if (!INSTITUTION_TYPES.includes(institutionType as any)) {
      return res.status(400).json({
        error: "Choose school, college, university, hostel, or other.",
      });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const institution = await Institution.create({
      name: institutionName,
      type: institutionType,
      code: makeInstitutionCode(institutionName),
      address: typeof address === "string" ? address.trim() : undefined,
      contactEmail:
        typeof contactEmail === "string" ? contactEmail.trim().toLowerCase() : undefined,
      gatekeeperInviteCode: makeStaffInviteCode(),
    });

    try {
      const hashedPassword = await bcrypt.hash(password, 10);
      const administrator = await User.create({
        institutionId: institution._id,
        name: administratorName,
        registerId,
        password: hashedPassword,
        phone: typeof adminPhone === "string" ? adminPhone.trim() : undefined,
        role: "admin",
        hostelBlock: "Main Campus",
      });

      await GateConfig.insertMany(
        Array.from({ length: 11 }, (_, index) => ({
          institutionId: institution._id,
          gateNumber: index + 1,
          gateCode: institution.gatekeeperInviteCode,
          assigned: false,
        }))
      );

      return res.status(201).json({
        success: true,
        institution: {
          id: String(institution._id),
          name: institution.name,
          code: institution.code,
          type: institution.type,
          gatekeeperInviteCode: institution.gatekeeperInviteCode,
        },
        user: makeUserPayload(administrator, institution),
        token: makeToken(administrator, institution),
      });
    } catch (error) {
      await runWithInstitutionScope(institution._id, async () => {
        await Promise.all([User.deleteMany({}), GateConfig.deleteMany({})]);
      });
      await Institution.deleteOne({ _id: institution._id });
      throw error;
    }
  } catch (error: any) {
    if (error?.code === 11000) {
      return res.status(409).json({
        error: "That staff ID already exists for this institution.",
      });
    }
    console.error("Institution registration failed:", error?.message || "Unknown error");
    return res.status(500).json({
      error: "Institution setup could not be completed.",
    });
  }
});

router.get("/me", authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Administrator access is required." });
    }
    const institution = await Institution.findById(req.user.institutionId).select(
      "+gatekeeperInviteCode"
    );
    if (!institution || String(institution._id) !== String(req.user.institutionId)) {
      return res.status(404).json({ error: "Institution was not found." });
    }
    return res.json({
      success: true,
      institution: {
        id: String(institution._id),
        name: institution.name,
        code: institution.code,
        type: institution.type,
        gatekeeperInviteCode: institution.gatekeeperInviteCode,
      },
    });
  } catch {
    return res.status(500).json({ error: "Institution details could not be loaded." });
  }
});

router.put("/me/gatekeeper-invite-code", authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Administrator access is required." });
    }
    const institution = await Institution.findById(req.user.institutionId).select(
      "+gatekeeperInviteCode"
    );
    if (!institution || String(institution._id) !== String(req.user.institutionId)) {
      return res.status(404).json({ error: "Institution was not found." });
    }

    institution.gatekeeperInviteCode = makeStaffInviteCode();
    await institution.save();
    await GateConfig.updateMany(
      {},
      { $set: { gateCode: institution.gatekeeperInviteCode } }
    );

    return res.json({
      success: true,
      gatekeeperInviteCode: institution.gatekeeperInviteCode,
    });
  } catch {
    return res.status(500).json({ error: "Staff invite code could not be rotated." });
  }
});

router.put("/me/geofence", authMiddleware, async (req: any, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Administrator access is required." });
    }

    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    const radiusMeters = Number(req.body?.radiusMeters ?? 300);
    if (
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180 ||
      !Number.isFinite(radiusMeters) ||
      radiusMeters < 25 ||
      radiusMeters > 5000
    ) {
      return res.status(400).json({
        error: "Enter valid coordinates and a radius from 25 to 5,000 meters.",
      });
    }

    const institution = await Institution.findById(req.user.institutionId);
    if (!institution) {
      return res.status(404).json({ error: "Institution was not found." });
    }
    institution.geofence = { latitude, longitude, radiusMeters };
    await institution.save();
    return res.json({
      success: true,
      geofence: institution.geofence,
    });
  } catch {
    return res.status(500).json({ error: "Campus location could not be saved." });
  }
});

export default router;
