import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ICalendarOAuthState extends Document {
  userId: Types.ObjectId;
  stateHash: string;
  expiresAt: Date;
}

const schema = new Schema<ICalendarOAuthState>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  stateHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true, expires: 0 },
});

export const CalendarOAuthState = mongoose.model<ICalendarOAuthState>('CalendarOAuthState', schema);
