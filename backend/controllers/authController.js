
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { registerMember } = require('../services/registrationService');

const issueToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured.');
  }
  return jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role
    },
    process.env.JWT_SECRET,
    { expiresIn: '1d' }
  );
};

// LOGIN CONTROLLER
const login = async (req, res) => {
  try {
    const { email, password, portal } = req.body;

    // Validate input
    if (!email || !password || !portal) {
      return res.status(400).json({
        success: false,
        message: 'Email, password and portal are required.'
      });
    }

    // Validate portal
    if (!['admin', 'member'].includes(portal)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid portal selected.'
      });
    }

    // Find user and explicitly retrieve password
    const user = await User.findOne({
      email: email.trim().toLowerCase()
    }).select('+password');

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    // Check account role
    if (user.role !== portal) {
      return res.status(403).json({
        success: false,
        message: 'You cannot access this portal.'
      });
    }

    // Check account status
    if (user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Your account is not active.'
      });
    }

    // Verify password
    const isMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.'
      });
    }

    // Ensure JWT secret exists
    const token = issueToken(user);

    // Send response
    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        memberId: user.memberId,
        referralCode: user.referralCode,
        username: user.username,
        phone: user.phone
      }
    });

  } catch (error) {
    console.error('Login error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Internal server error.'
    });
  }
};

const register = async (req, res) => {
  try {
    const member = await registerMember(req.body);
    const token = issueToken(member);
    return res.status(201).json({
      success: true,
      message: 'Member account created successfully.',
      token,
      user: {
        id: member._id,
        name: member.name,
        email: member.email,
        phone: member.phone,
        username: member.username,
        role: member.role,
        memberId: member.memberId,
        referralCode: member.referralCode,
        status: member.status
      }
    });
  } catch (error) {
    console.error('Registration error:', {
      name: error.name,
      code: error.code,
      message: error.message
    });
    if (error.status) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        ...(error.code ? { code: error.code } : {})
      });
    }
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Email, username, member ID or referral code already exists.'
      });
    }
    return res.status(500).json({
      success: false,
      message: 'Unable to create member account.'
    });
  }
};

module.exports = { login, register };
