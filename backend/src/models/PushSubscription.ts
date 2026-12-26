import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IPushSubscription extends Document {
  userId: Types.ObjectId;
  endpoint: string;
  p256dh: string;
  auth: string;
  expirationTime?: number;
  lastUsedAt?: Date;
  createdAt: Date;
}

const pushSubscriptionSchema = new Schema<IPushSubscription>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  p256dh: { type: String, required: true },
  auth: { type: String, required: true },
  expirationTime: { type: Number },
  lastUsedAt: { type: Date },
}, { timestamps: true });

export const PushSubscription = mongoose.model<IPushSubscription>('PushSubscription', pushSubscriptionSchema);
