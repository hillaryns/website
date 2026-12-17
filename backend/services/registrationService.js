
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const { resolvePlacement } = require('./placementService');
const {
  awardDirectReferral,
  evaluateCommissionsForNewMember
} = require('./commissionEngine');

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
    throw registrationError(
      'Public registration can only create member accounts.'
    );
  }

  const normalized = normalizeRegistrationInput(input);

  const required = [
    'name',
    'email',
    'phone',
    'username',
    'password',
    'confirmPassword'
  ];

  if (!options.allowRoot) {
    required.push('referralCode');
  }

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
    throw registrationError(
      'Username must be 3-30 characters using letters, numbers, dots, underscores or hyphens.'
    );
  }

  if (!/^[0-9+()\-\s]{7,20}$/.test(normalized.phone)) {
    throw registrationError('A valid phone number is required.');
  }

  if (normalized.password.length < 8) {
    throw registrationError(
      'Password must contain at least 8 characters.'
    );
  }

  if (normalized.password !== normalized.confirmPassword) {
    throw registrationError('Passwords do not match.');
  }

  return normalized;
};

const validateSponsor = (sponsor) => {
  if (!sponsor) {
    throw registrationError(
      'Referral code is invalid.',
      400,
      'INVALID_REFERRAL'
    );
  }

  if (sponsor.role !== 'member') {
    throw registrationError(
      'Admin accounts cannot sponsor members.',
      403,
      'INVALID_SPONSOR'
    );
  }

  if (sponsor.status !== 'active') {
    throw registrationError(
      'The sponsoring member account is not active.',
      403,
      'INACTIVE_SPONSOR'
    );
  }

  return sponsor;
};

const validateSelfReferral = ({ sponsor, email, username }) => {
  if (
    sponsor.email?.toLowerCase() === email ||
    sponsor.username?.toLowerCase() === username
  ) {
    throw registrationError(
      'A member cannot use their own referral information.',
      400,
      'SELF_REFERRAL'
    );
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
    throw registrationError(
      'An account with this email already exists.',
      409,
      'DUPLICATE_EMAIL'
    );
  }

  if (usernameMatch) {
    throw registrationError(
      'An account with this username already exists.',
      409,
      'DUPLICATE_USERNAME'
    );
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

    const existing = await User.findOne({
      [field]: code
    })
      .session(session)
      .select('_id')
      .lean();

    if (!existing) return code;
  }

  throw registrationError(
    `Unable to generate a unique ${field}.`,
    500
  );
};

/**
 * Only retry duplicate-key errors that relate to placement.
 *
 * Never retry duplicate email, username, memberId or referralCode
 * conflicts as placement conflicts.
 */
const isPlacementConflict = (error) => {
  if (error.code !== 11000) return false;

  const keys = Object.keys(error.keyPattern || {});

  const placementSlotConflict =
    keys.includes('placementParent') &&
    keys.includes('placementSide');

  const sponsorSequenceConflict =
    keys.includes('sponsor') &&
    keys.includes('sponsorSequence');

  const sponsorCounterConflict =
    keys.length === 1 &&
    keys[0] === 'sponsor';

  return (
    placementSlotConflict ||
    sponsorSequenceConflict ||
    sponsorCounterConflict
  );
};

const registerMember = async (input, options = {}) => {
  const normalized = validateRegistrationInput(input, options);

  const session = await mongoose.startSession();

  let createdMember = null;

  try {
    let attempt = 0;
    const maxAttempts = 5;

    while (attempt < maxAttempts) {
      attempt += 1;

      // This variable belongs to this outer transaction attempt.
      let attemptMember = null;

      try {
        const operation = async () => {
          let sponsor = null;

          // Resolve sponsor.
          if (options.sponsorId) {
            const sponsorFilter = mongoose.isValidObjectId(
              options.sponsorId
            )
              ? { _id: options.sponsorId }
              : { memberId: options.sponsorId };

            sponsor = await User.findOne({
              ...sponsorFilter,
              role: 'member'
            })
              .session(session)
              .select(
                '_id name email username role status referralCode memberId'
              )
              .lean();
          } else if (normalized.referralCode) {
            sponsor = await User.findOne({
              referralCode: normalized.referralCode,
              role: 'member'
            })
              .session(session)
              .select(
                '_id name email username role status referralCode memberId'
              )
              .lean();
          }

          // Validate sponsor.
          if (options.sponsorId || normalized.referralCode) {
            validateSponsor(sponsor);

            validateSelfReferral({
              sponsor,
              email: normalized.email,
              username: normalized.username
            });
          } else if (!options.allowRoot) {
            throw registrationError(
              'Referral code is invalid.',
              400,
              'INVALID_REFERRAL'
            );
          }

          // Validate unique registration fields.
          await validateUniqueRegistrationFields({
            email: normalized.email,
            username: normalized.username,

            findEmail: (email) =>
              User.findOne({ email })
                .session(session)
                .select('_id')
                .lean(),

            findUsername: (username) =>
              User.findOne({ username })
                .session(session)
                .select('_id')
                .lean()
          });

          // Automatic placement only.
          // Every sponsor follows:
          // L -> R -> LL -> RR -> LLL -> RRR -> ...
          let placement = {
            sequence: null,
            placementParentId: null,
            placementSide: null
          };

          if (sponsor) {
            placement = await resolvePlacement({
              sponsorId: sponsor._id,
              session
            });
          }

          // Generate member ID.
          const memberId = await generateUniqueCode({
            field: 'memberId',
            prefix: 'BCM',
            bytes: 5,
            session
          });

          // Generate referral code.
          const referralCode = await generateUniqueCode({
            field: 'referralCode',
            prefix: 'BCREF',
            bytes: 4,
            session
          });

          const password = await bcrypt.hash(
            normalized.password,
            12
          );

          // Create member.
          const [member] = await User.create(
            [{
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
            }],
            { session }
          );

          attemptMember = member;

          // Direct referral commission.
          await createDirectReferralCommissionForRegistration({
            sponsor,
            member,
            session
          });

          // Binary and level commissions.
          await evaluateCommissionsForNewMember({
            member,
            sponsor,
            session
          });

          // IMPORTANT:
          // This callback may execute more than once if MongoDB
          // retries the transaction. It must be transaction-safe
          // and must not perform irreversible external side effects.
          if (options.onCreated) {
            await options.onCreated({
              member,
              session
            });
          }
        };

        // All registration writes must commit together.
        await session.withTransaction(operation);

        // Only expose the member after a successful commit.
        createdMember = attemptMember;

        break;
      } catch (error) {
        const transactionUnsupported =
          /Only servers in a sharded cluster|does not support transactions/i
            .test(error.message);

        if (transactionUnsupported) {
          throw registrationError(
            'Database transactions are required for safe registration. Please contact support.',
            503,
            'TRANSACTION_REQUIRED'
          );
        }

        const retryable =
          error.code === 112 ||
          isPlacementConflict(error) ||
          error.hasErrorLabel?.('TransientTransactionError');

        // Do not retry UnknownTransactionCommitResult here.
        // withTransaction handles commit retries internally.
        if (!retryable || attempt >= maxAttempts) {
          throw error;
        }
      }
    }

    if (!createdMember) {
      throw registrationError(
        'Registration could not be completed. Please try again.',
        503,
        'REGISTRATION_RETRY_EXHAUSTED'
      );
    }

    return createdMember;
  } finally {
    await session.endSession();
  }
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
  validateUniqueRegistrationFields,
  isPlacementConflict
};
