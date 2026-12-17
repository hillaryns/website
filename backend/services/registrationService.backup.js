const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const { resolvePlacement } = require('./placementService');
const { validatePlacementData } = require('./treeService');
const { awardDirectReferral, evaluateCommissionsForNewMember } = require('./commissionEngine');

const createDirectReferralCommissionForRegistration = async ({
  sponsor,
  member,
  session,
  awardCommission = awardDirectReferral
}) => {
  if (!sponsor) return null;
  return awardCommission({
    recruiterId: sponsor._id,
    recruitedMemberId: member._id,
    idempotencyKey: `direct-referral-${member._id.toString()}`,
    session
  });
};

const registrationError = (message, status = 400, code = null) => {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
};

const normalizeRegistrationInput = (input = {}) => ({
  name: input.name?.trim(),
  email: input.email?.trim().toLowerCase(),
  phone: input.phone?.trim(),
  username: input.username?.trim().toLowerCase(),
  password: input.password,
  confirmPassword: input.confirmPassword,
  referralCode: input.referralCode?.trim().toUpperCase()
});

const validateRegistrationInput = (input = {}, options = {}) => {
  if (input.role && input.role !== 'member') {
    throw registrationError('Public registration can only create member accounts.');
  }
  const normalized = normalizeRegistrationInput(input);
  const required = ['name', 'email', 'phone', 'username', 'password', 'confirmPassword'];
  if (!options.allowRoot) required.push('referralCode');
  if (required.some((field) => !normalized[field])) {
    throw registrationError(
      options.allowRoot
        ? 'Name, email, phone, username and password are required.'
        : 'Name, email, phone, username, password and referral code are required.'
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) {
    throw registrationError('A valid email address is required.');
  }
  if (!/^[a-z0-9_.-]{3,30}$/i.test(normalized.username)) {
    throw registrationError('Username must be 3-30 characters using letters, numbers, dots, underscores or hyphens.');
  }
  if (!/^[0-9+()\-\s]{7,20}$/.test(normalized.phone)) {
    throw registrationError('A valid phone number is required.');
  }
  if (normalized.password.length < 8) {
    throw registrationError('Password must contain at least 8 characters.');
  }
  if (normalized.password !== normalized.confirmPassword) {
    throw registrationError('Passwords do not match.');
  }
  return normalized;
};

const validateSponsor = (sponsor) => {
  if (!sponsor) {
    throw registrationError('Referral code is invalid.', 400, 'INVALID_REFERRAL');
  }
  if (sponsor.role !== 'member') {
    throw registrationError('Admin accounts cannot sponsor members.', 403, 'INVALID_SPONSOR');
  }
  if (sponsor.status !== 'active') {
    throw registrationError('The sponsoring member account is not active.', 403, 'INACTIVE_SPONSOR');
  }
  return sponsor;
};

const validateSelfReferral = ({ sponsor, email, username }) => {
  if (
    sponsor.email?.toLowerCase() === email ||
    sponsor.username?.toLowerCase() === username
  ) {
    throw registrationError('A member cannot use their own referral information.', 400, 'SELF_REFERRAL');
  }
};

const validateUniqueRegistrationFields = async ({
  email,
  username,
  findEmail,
  findUsername
}) => {
  const [emailMatch, usernameMatch] = await Promise.all([
    findEmail(email),
    findUsername(username)
  ]);
  if (emailMatch) {
    throw registrationError('An account with this email already exists.', 409, 'DUPLICATE_EMAIL');
  }
  if (usernameMatch) {
    throw registrationError('An account with this username already exists.', 409, 'DUPLICATE_USERNAME');
  }
};

const makeCode = (prefix, bytes) =>
  `${prefix}${crypto.randomBytes(bytes).toString('hex').toUpperCase()}`;

const generateUniqueCode = async ({
  field,
  prefix,
  bytes,
  session
}) => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = makeCode(prefix, bytes);
    const existing = await User.findOne({ [field]: code })
      .session(session)
      .select('_id')
      .lean();
    if (!existing) return code;
  }
  throw registrationError(`Unable to generate a unique ${field}.`, 500);
};

const registerMember = async (input, options = {}) => {
  const normalized = validateRegistrationInput(input, options);
  let session = await mongoose.startSession();
  let useTransactions = true;
  let createdMember;

  try {
    let attempt = 0;
    while (attempt < 5) {
      attempt += 1;
      try {
        const operation = async () => {
          let sponsor = null;
          if (options.sponsorId) {
            const sponsorFilter = mongoose.isValidObjectId(options.sponsorId)
              ? { _id: options.sponsorId }
              : { memberId: options.sponsorId };
            sponsor = await User.findOne({ ...sponsorFilter, role: 'member' })
              .session(session)
              .select('_id name email username role status referralCode memberId')
              .lean();
          } else if (normalized.referralCode) {
            sponsor = await User.findOne({
              referralCode: normalized.referralCode,
              role: 'member'
            })
              .session(session)
              .select('_id name email username role status referralCode memberId')
              .lean();
          }

          if (options.sponsorId || normalized.referralCode) {
            validateSponsor(sponsor);
            validateSelfReferral({
              sponsor,
              email: normalized.email,
              username: normalized.username
            });
          } else if (!options.allowRoot) {
            throw registrationError('Referral code is invalid.', 400, 'INVALID_REFERRAL');
          }

          await validateUniqueRegistrationFields({
            email: normalized.email,
            username: normalized.username,
            findEmail: (email) =>
              User.findOne({ email }).session(session).select('_id').lean(),
            findUsername: (username) =>
              User.findOne({ username }).session(session).select('_id').lean()
          });

          let placement = {
            sequence: null,
            placementParentId: null,
            placementSide: null
          };
          const placementParentId = options.placementParentId || null;
          const placementSide = options.placementSide || null;

          if (placementParentId && !placementSide) {
            throw registrationError('Placement side is required when placement parent is provided.');
          }
          if (!placementParentId && placementSide) {
            throw registrationError('Placement parent is required when placement side is provided.');
          }
          if (placementSide && !['left', 'right'].includes(placementSide)) {
            throw registrationError('Placement side must be left or right.');
          }

          if (placementParentId) {
            const parentFilter = mongoose.isValidObjectId(placementParentId)
              ? { _id: placementParentId }
              : { memberId: placementParentId };
            const parent = await User.findOne({ ...parentFilter, role: 'member' })
              .session(session)
              .select('_id')
              .lean();
            if (!parent) {
              throw registrationError('Placement parent must be an existing member.');
            }
            const records = await User.find({ role: 'member' })
              .session(session)
              .select('_id placementParent placementSide')
              .lean();
            const memberIdForValidation = new mongoose.Types.ObjectId();
            validatePlacementData({
              memberId: memberIdForValidation,
              placementParentId: parent._id,
              placementSide,
              records
            });
            placement = {
              sequence: null,
              placementParentId: parent._id,
              placementSide
            };
          } else if (sponsor) {
            placement = await resolvePlacement({
              sponsorId: sponsor._id,
              session
            });
          }
          const memberId = await generateUniqueCode({
            field: 'memberId',
            prefix: 'BCM',
            bytes: 5,
            session
          });
          const referralCode = await generateUniqueCode({
            field: 'referralCode',
            prefix: 'BCREF',
            bytes: 4,
            session
          });
          const password = await bcrypt.hash(normalized.password, 12);

          const [member] = await User.create([{
            name: normalized.name,
            email: normalized.email,
            phone: normalized.phone,
            username: normalized.username,
            password,
            role: 'member',
            memberId,
            referralCode,
            sponsor: sponsor?._id || null,
            sponsorSequence: placement.sequence || null,
            placementParent: placement.placementParentId,
            placementSide: placement.placementSide,
            status: 'active'
          }], { session });
          createdMember = member;
          await createDirectReferralCommissionForRegistration({
            sponsor,
            member,
            session
          });
          await evaluateCommissionsForNewMember({
            member,
            sponsor,
            session
          });
          if (options.onCreated) {
            await options.onCreated({ member, session });
          }
        };
        if (useTransactions) {
          await session.withTransaction(operation);
        } else {
          await operation();
        }
        break;
      } catch (error) {
        const transactionUnsupported =
          /Only servers in a sharded cluster|does not support transactions/i.test(error.message);
        if (transactionUnsupported && useTransactions) {
          await session.endSession();
          session = null;
          useTransactions = false;
          attempt = 0;
          continue;
        }
        const retryable = error.code === 11000 ||
          error.code === 112 ||
          error.hasErrorLabel?.('TransientTransactionError') ||
          /placement parent|placement position/i.test(error.message);
        if (!retryable || attempt >= 5) throw error;
      }
    }
  } finally {
    if (session) await session.endSession();
  }

  return createdMember;
};

module.exports = {
  generateUniqueCode,
  normalizeRegistrationInput,
  registerMember,
  registrationError,
  validateRegistrationInput,
  createDirectReferralCommissionForRegistration,
  validateSelfReferral,
  validateSponsor,
  validateUniqueRegistrationFields
};
