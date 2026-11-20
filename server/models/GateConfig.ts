import mongoose, { Document, Schema } from 'mongoose';

export interface IGateConfig extends Document {
  institutionId: mongoose.Types.ObjectId;
  gateNumber: number;
  gateCode: string;
  assigned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const GateConfigSchema = new Schema<IGateConfig>(
  {
    gateNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 11,
    },
    gateCode: {
      type: String,
      required: true,
      trim: true,
    },
    assigned: {
      type: Boolean,
      default: false,
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

GateConfigSchema.index({ institutionId: 1, gateNumber: 1 }, { unique: true });

export default mongoose.models.GateConfig || mongoose.model<IGateConfig>('GateConfig', GateConfigSchema);
