import Crop from '../models/Crops.js';
import Order from '../models/Order.js';
import mongoose from 'mongoose';


export const addCrop = async (req, res) => {

  console.log('Incoming crop data:', req.body);
  if (
    
  !req.body.location ||
    typeof req.body.location.latitude !== 'number' ||
    typeof req.body.location.longitude !== 'number'
) {
  return res.status(400).json({ message: 'Invalid or missing coordinates' });
}

try {
  const crop = await Crop.create({ ...req.body, farmer: req.user._id });
  res.json(crop);
} catch (error) {
  res.status(500).json({ message: 'Failed to add crop', error: error.message });
}
};


export const getMyCrops = async (req, res) => {
  try {
    const crops = await Crop.find({ farmer: req.user._id });
    res.json(crops);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch crops', error: error.message });
  }
};


export const getMyOrders = async (req, res) => {
  try {

    const orders = await Order.find({
      'items.farmerId': req.user._id,
    }).populate('userId', 'name email');
    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch orders', error: error.message });
  }
};

export const deleteCrop = async (req, res) => {
  try {
    const crop = await Crop.findById(req.params.id);

    if (!crop) {
      return res.status(404).json({ message: 'Crop not found' });
    }

    if (crop.farmer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized to delete this crop' });
    }

    await crop.deleteOne();
    res.json({ message: 'Crop deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error deleting crop', error: error.message });
  }
};


export const getFarmerAnalytics = async (req, res) => {
  const farmerId = req.user?._id;

  if (!farmerId) {
    return res.status(401).json({ message: 'Unauthorized: farmerId missing' });
  }

  try {
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);


    const allOrders = await Order.aggregate([
      {
        $match: {
          'items.farmerId': new mongoose.Types.ObjectId(farmerId),
          createdAt: { $gte: startOfYear },
        },
      },
      { $unwind: '$items' },
      {
        $match: {
          'items.farmerId': new mongoose.Types.ObjectId(farmerId),
        },
      },
      {
        $group: {
          _id: { $month: '$createdAt' },
          totalEarnings: {
            $sum: {
              $multiply: [
                { $multiply: ['$items.price', { $toDouble: '$items.quantityInCart' }] },
                1.18
              ]
            }
          },

          totalOrders: { $addToSet: '$_id' },
        },
      },
      {
        $project: {
          totalEarnings: 1,
          totalOrders: { $size: '$totalOrders' },
        },
      },
      { $sort: { '_id': 1 } },
    ]);


    const currentMonthOrders = await Order.aggregate([
      {
        $match: {
          'items.farmerId': new mongoose.Types.ObjectId(farmerId),
          createdAt: { $gte: currentMonthStart, $lte: currentMonthEnd },
        },
      },
      { $unwind: '$items' },
      {
        $match: {
          'items.farmerId': new mongoose.Types.ObjectId(farmerId),
        },
      },
      {
        $group: {
          _id: null,
          totalEarnings: {
            $sum: {
              $multiply: [
                { $multiply: ['$items.price', { $toDouble: '$items.quantityInCart' }] },
                1.18
              ]
            }
          },
          totalOrders: { $addToSet: '$_id' },
        },
      },
      {
        $project: {
          totalEarnings: 1,
          totalOrders: { $size: '$totalOrders' },
        },
      },
    ]);


    const monthlyEarnings = Array(12).fill(0);
    const monthlyOrders = Array(12).fill(0);

    allOrders.forEach((entry) => {
      monthlyEarnings[entry._id - 1] = entry.totalEarnings;
      monthlyOrders[entry._id - 1] = entry.totalOrders;
    });

    const currentMonthSummary = currentMonthOrders[0] || { totalEarnings: 0, totalOrders: 0 };


    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - 6);

    const weeklyData = await Order.aggregate([
      {
        $match: {
          'items.farmerId': new mongoose.Types.ObjectId(farmerId),
          createdAt: { $gte: startOfWeek },
        },
      },
      { $unwind: '$items' },
      {
        $match: {
          'items.farmerId': new mongoose.Types.ObjectId(farmerId),
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          },
          totalEarnings: {
            $sum: {
              $multiply: [
                { $multiply: ['$items.price', { $toDouble: '$items.quantityInCart' }] },
                1.18
              ]
            }
          },

          totalOrders: { $addToSet: '$_id' },
        },
      },
      {
        $project: {
          totalEarnings: 1,
          totalOrders: { $size: '$totalOrders' },
        },
      },
      { $sort: { '_id': 1 } },
    ]);


    const weeklyLabels = [];
    const weeklyEarnings = [];
    const weeklyOrders = [];

    for (let i = 6; i >= 0; i--) {
      const day = new Date(now);
      day.setDate(now.getDate() - i);
      const label = day.toISOString().split('T')[0];
      weeklyLabels.push(label);

      const entry = weeklyData.find((e) => e._id === label);
      weeklyEarnings.push(entry?.totalEarnings || 0);
      weeklyOrders.push(entry?.totalOrders || 0);
    }


    const mostSoldCrop = await Order.aggregate([
      { $unwind: '$items' },
      { $match: { 'items.farmerId': new mongoose.Types.ObjectId(farmerId) } },
      {
        $group: {
          _id: '$items.cropId',
          cropName: { $first: '$items.name' },
          totalSold: { $sum: { $toDouble: '$items.quantityInCart' } },
        },
      },
      { $sort: { totalSold: -1 } },
      { $limit: 1 },
    ]);

    res.json({
      currentMonthEarnings: currentMonthSummary.totalEarnings,
      currentMonthOrders: currentMonthSummary.totalOrders,
      monthlyEarnings,
      monthlyOrders,
      weeklyLabels,
      weeklyEarnings,
      weeklyOrders,
      mostSoldCrop: mostSoldCrop[0] || null,
    });
  } catch (error) {
    console.error('Dashboard error:', error);
    res.status(500).json({ message: 'Failed to load dashboard data', error: error.message });
  }
};

export const updateCrop = async (req, res) => {
  try {
    const crop = await Crop.findById(req.params.id);
    if (!crop) {
      return res.status(404).json({ message: 'Crop not found' });
    }

    if (crop.farmer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Unauthorized to update this crop' });
    }

    const updatableFields = [
      'name',
      'price',
      'availability',
      'image',
      'regionPincodes',
      'type',
      'quantity',
      'location'
    ];

    updatableFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        crop[field] = req.body[field];
      }
    });

    const updatedCrop = await crop.save();
    res.json(updatedCrop);
  } catch (error) {
    res.status(500).json({ message: 'Failed to update crop', error: error.message });
  }
};

export const fulfillFarmerOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: 'Order not found' });
    }

    const hasItemsForFarmer = order.items.some(
      (item) => item.farmerId.toString() === req.user._id.toString()
    );

    if (!hasItemsForFarmer) {
      return res.status(403).json({ message: 'Unauthorized to fulfill this order' });
    }

    if (order.fulfilled) {
      return res.status(400).json({ message: 'Order already fulfilled' });
    }

    if (!order.deliveryTime) {
      order.deliveryTime = 30;
    }

    const deliveryMilliseconds = order.deliveryTime * 60 * 1000;
    const estimatedFulfillmentDate = new Date(order.createdAt.getTime() + deliveryMilliseconds);

    order.fulfilled = true;
    order.fulfilledAt = estimatedFulfillmentDate;

    const updatedOrder = await order.save();
    res.status(200).json(updatedOrder);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fulfill order', error: error.message });
  }
};
