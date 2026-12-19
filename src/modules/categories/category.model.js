import mongoose from "mongoose";

const { Schema } = mongoose;

const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, trim: true },
    image: { type: String },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "categories" },
);

// Unique name, case-insensitive ("Books" and "books" are the same)
categorySchema.index(
  { name: 1 },
  { unique: true, collation: { locale: "en", strength: 2 } },
);
categorySchema.index({ isActive: 1 });
categorySchema.index({ slug: 1 }, { unique: true });

export default mongoose.model("Category", categorySchema);
