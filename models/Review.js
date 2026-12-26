import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    crop: { type: mongoose.Schema.Types.ObjectId, ref: 'Crop', required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, default: '', trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

reviewSchema.index({ crop: 1, user: 1 }, { unique: true });

export default mongoose.model('Review', reviewSchema);
