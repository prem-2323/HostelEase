import mongoose, { Document, Schema } from "mongoose";

export const INSTITUTION_TYPES = [
  "school",
  "college",
  "university",
  "hostel",
  "other",
] as const;

export type InstitutionType = (typeof INSTITUTION_TYPES)[number];

export interface IInstitution extends Document {
  name: string;
  code: string;
  type: InstitutionType;
  address?: string;
  contactEmail?: string;
  geofence?: {
    latitude: number;
    longitude: number;
    radiusMeters: number;
  };
  gatekeeperInviteCode: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const InstitutionSchema = new Schema<IInstitution>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    type: {
      type: String,
      enum: INSTITUTION_TYPES,
      default: "college",
      required: true,
    },
    address: { type: String, trim: true, maxlength: 240 },
    contactEmail: { type: String, trim: true, lowercase: true },
    geofence: {
      type: new Schema(
        {
          latitude: { type: Number, min: -90, max: 90, required: true },
          longitude: { type: Number, min: -180, max: 180, required: true },
          radiusMeters: { type: Number, min: 25, max: 5000, default: 300, required: true },
        },
        { _id: false }
      ),
      default: undefined,
    },
    gatekeeperInviteCode: { type: String, required: true, select: false },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: "institutions" }
);

export default mongoose.models.Institution ||
  mongoose.model<IInstitution>("Institution", InstitutionSchema);
