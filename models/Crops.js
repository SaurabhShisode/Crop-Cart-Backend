import mongoose from 'mongoose';

const cropSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Give the crop a name'], trim: true, maxlength: 80 },
    price: { type: Number, required: [true, 'Set a price'], min: [0.01, 'The price must be more than zero'], max: 1000000 },
    availability: { type: String, required: [true, 'Say when it is available'], trim: true, maxlength: 60 },
    image: { type: String, maxlength: 2000 },
    regionPincodes: [{ type: String, required: true }],
    type: { type: String, required: [true, 'Choose a type'] },
    // What one unit is, for example "1 kg" or "1 bunch".
    quantity: { type: String, required: [true, 'Say how much one unit is'], trim: true, maxlength: 40 },
    // How many units are left. null means the farmer is not counting.
    stock: { type: Number, default: null, min: [0, 'Stock cannot be below zero'], max: 1000000 },
    // Earlier prices, oldest first. `at` is when the price stopped being used.
    priceHistory: [{ _id: false, price: Number, at: Date }],
    farmer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },

    location: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
    },
  },
  { timestamps: true }
);

cropSchema.index({ farmer: 1 });

const Crop = mongoose.model('Crop', cropSchema);
export default Crop;
