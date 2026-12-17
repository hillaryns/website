
const mongoose = require('mongoose');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      autoIndex: false
    });

    console.log(`MongoDB Connected: ${conn.connection.host}`);
    console.log('Automatic index creation disabled.');
    console.log('Using existing MongoDB indexes.');
  } catch (error) {
    console.error(`MongoDB Connection Error: ${error.message}`);
    throw error;
  }
};

module.exports = connectDB;
