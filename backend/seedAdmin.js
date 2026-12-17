
require('dotenv').config();

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const readline = require('readline');
const User = require('./models/User');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = (question) =>
  new Promise((resolve) => {
    rl.question(question, resolve);
  });

const seedAdmin = async () => {
  try {
    if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
      throw new Error('MONGO_URI or JWT_SECRET is missing in .env');
    }

    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB connected.');

    const name = (await ask('Admin name: ')).trim();
    const email = (await ask('Admin email: ')).trim().toLowerCase();
    const password = await ask('Admin password: ');

    if (!name || !email || password.length < 12) {
      throw new Error('Name and email are required. Password must be at least 12 characters.');
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      throw new Error('An account with this email already exists.');
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const admin = await User.create({
      name,
      email,
      password: hashedPassword,
      role: 'admin',
      status: 'active'
    });

    console.log('\nAdmin account created successfully!');
    console.log('Name:', admin.name);
    console.log('Email:', admin.email);
    console.log('Role:', admin.role);

  } catch (error) {
    console.error('\nAdmin creation failed:', error.message);
    process.exitCode = 1;
  } finally {
    rl.close();
    await mongoose.disconnect();
  }
};

seedAdmin();
