import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ICalendarIntegration extends Document {
  userId: Types.ObjectId;
  provider: 'google';
  refreshTokenEncrypted: string;
  oauthStateHash?: string;
  oauthStateExpiresAt?: Date;
  connectedAt: Date;
  lastSyncedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const calendarIntegrationSchema = new Schema<ICalendarIntegration>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  provider: { type: String, enum: ['google'], default: 'google', required: true },
  refreshTokenEncrypted: { type: String, required: true, select: false },
  oauthStateHash: { type: String, select: false },
  oauthStateExpiresAt: { type: Date, select: false },
  connectedAt: { type: Date, required: true, default: Date.now },
  lastSyncedAt: { type: Date },
}, { timestamps: true });

export const CalendarIntegration = mongoose.model<ICalendarIntegration>('CalendarIntegration', calendarIntegrationSchema);
