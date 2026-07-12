import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import path from "path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("MONGODB_URI not set in .env");
  process.exit(1);
}

async function seed() {
  await mongoose.connect(MONGODB_URI);
  const db = mongoose.connection.db!;

  const hashedPW = await bcrypt.hash("password123", 10);

  // Upsert GateConfig for gate 1
  await db.collection("gateconfigs").updateOne(
    { gateNumber: 1 },
    { $setOnInsert: { gateNumber: 1, gateCode: "gate1code", assigned: false, createdAt: new Date(), updatedAt: new Date() } },
    { upsert: true }
  );
  console.log("✅ GateConfig for gate 1 ready");

  // Upsert a Room in Valluvar Mens Hostel
  await db.collection("rooms").updateOne(
    { roomNumber: "V101", hostelBlock: "Valluvar Mens Hostel" },
    { $setOnInsert: { roomNumber: "V101", hostelBlock: "Valluvar Mens Hostel", block: "V", capacity: 4, currentOccupancy: 0 } },
    { upsert: true }
  );
  console.log("✅ Room V101 (Valluvar Mens Hostel) ready");

  // Seed users
  const users = [
    {
      registerId: "STU001",
      password: hashedPW,
      name: "Test Student",
      role: "student",
      hostelBlock: "Valluvar Mens Hostel",
      roomNumber: "V101",
      phone: "9876543210",
    },
    {
      registerId: "ADM001",
      password: hashedPW,
      name: "Test Admin",
      role: "admin",
      hostelBlock: "Valluvar Mens Hostel",
      phone: "9876543211",
    },
    {
      registerId: "GTK001",
      password: hashedPW,
      name: "Test Gatekeeper",
      role: "gatekeeper",
      hostelBlock: "Gate 1",
      gateNumber: 1,
      phone: "9876543212",
    },
  ];

  for (const u of users) {
    await db.collection("users").updateOne(
      { registerId: u.registerId },
      { $set: u },
      { upsert: true }
    );
    console.log(`✅ User ${u.registerId} (${u.role}) created/updated`);
  }

  // Mark gate 1 as assigned
  await db.collection("gateconfigs").updateOne(
    { gateNumber: 1 },
    { $set: { assigned: true } }
  );

  console.log("\n🎉 Seed complete! You can now log in with:");
  console.log("   Student    → STU001 / password123");
  console.log("   Admin      → ADM001 / password123");
  console.log("   Gatekeeper → GTK001 / password123");

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
