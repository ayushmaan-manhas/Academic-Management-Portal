import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

// One item of study material in a course: notes, links and photos of worksheets.
export interface Material {
  courseId: Types.ObjectId;
  title: string;
  // Plain text. Never HTML: it is shown as text, with line breaks kept.
  description: string;
  links: Array<{ label: string; url: string }>;
  // Photos live in private storage. `key` is the path there, e.g. "materials/3f6c.webp".
  images: Array<{ key: string; width: number; height: number }>;
  pinned: boolean;
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const materialSchema = new Schema<Material>(
  {
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    links: {
      type: [
        {
          _id: false,
          label: { type: String, required: true },
          url: { type: String, required: true },
        },
      ],
      default: [],
    },
    images: {
      type: [
        {
          _id: false,
          key: { type: String, required: true },
          width: { type: Number, required: true },
          height: { type: Number, required: true },
        },
      ],
      default: [],
    },
    pinned: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

// A course's list: pinned items first, then the newest.
materialSchema.index({ courseId: 1, pinned: -1, createdAt: -1 });

export type MaterialDocument = HydratedDocument<Material>;
export const MaterialModel = model<Material>('Material', materialSchema);
