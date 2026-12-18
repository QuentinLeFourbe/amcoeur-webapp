import type { CampaignBlockSnapshot, CampaignStatus } from "@amcoeur/types";
import mongoose from "mongoose";

export interface CampaignRecord {
  subject: string;
  preheader?: string;
  blocks: CampaignBlockSnapshot[];
  target: string;
  isTest: boolean;
  status: CampaignStatus;
  errorMessage?: string;
  recipientCountSnapshot?: number;
  sentBy?: string;
  sentAt: Date;
}

const campaignSchema = new mongoose.Schema<CampaignRecord>({
  subject: {
    type: String,
    required: true,
    trim: true,
  },
  preheader: {
    type: String,
    trim: true,
  },
  blocks: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
    default: [],
  },
  target: {
    type: String,
    required: true,
    trim: true,
  },
  isTest: {
    type: Boolean,
    required: true,
    default: false,
  },
  status: {
    type: String,
    enum: ["sent", "failed"],
    required: true,
  },
  errorMessage: {
    type: String,
  },
  recipientCountSnapshot: {
    type: Number,
  },
  sentBy: {
    type: String,
    trim: true,
  },
  sentAt: {
    type: Date,
    required: true,
    default: Date.now,
    index: true,
  },
});

const Campaign = mongoose.model<CampaignRecord>("Campaign", campaignSchema);

export default Campaign;
