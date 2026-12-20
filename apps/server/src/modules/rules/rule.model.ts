import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

// One of the academy's rules and regulations.
export interface Rule {
  title: string;
  body: string;
  // Where the rule comes in the list: lower numbers first. The numbers only need to be
  // in order; they may have gaps after a rule is deleted.
  order: number;
  // A rule that is not active is kept, but students do not see it.
  isActive: boolean;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ruleSchema = new Schema<Rule>(
  {
    title: { type: String, required: true, trim: true },
    body: { type: String, default: '' },
    order: { type: Number, required: true },
    isActive: { type: Boolean, required: true, default: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

ruleSchema.index({ order: 1 });

export type RuleDocument = HydratedDocument<Rule>;
export const RuleModel = model<Rule>('Rule', ruleSchema);
