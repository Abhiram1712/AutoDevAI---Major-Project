import { verifyAccessToken } from '../utils/jwt.js';
import User from '../models/User.js';
import { verifyToken, createClerkClient } from '@clerk/backend';

let clerkClient;
const getClerkClient = () => {
  if (!clerkClient && process.env.CLERK_SECRET_KEY) {
    clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  }
  return clerkClient;
};

export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      // Get token from header
      token = req.headers.authorization.split(' ')[1];

      // Verify token
      let currentUser;
      try {
        const activeClerkClient = getClerkClient();
        if (!activeClerkClient) throw new Error('Clerk not configured');
        const clerkPayload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
        const clerkUser = await activeClerkClient.users.getUser(clerkPayload.sub);
        const email = clerkUser.primaryEmailAddress?.emailAddress || clerkUser.emailAddresses?.[0]?.emailAddress;
        if (!email) throw new Error('Clerk account has no email address');
        currentUser = await User.findOneAndUpdate(
          { email: email.toLowerCase() },
          { $set: { name: clerkUser.fullName || clerkUser.firstName || email.split('@')[0] }, $setOnInsert: { email: email.toLowerCase() } },
          { new: true, upsert: true, setDefaultsOnInsert: true }
        ).select('-password');
      } catch (clerkError) {
        const decoded = verifyAccessToken(token);
        currentUser = await User.findById(decoded.id).select('-password');
      }

      // Get user from the token and attach to request, excluding password
      req.user = currentUser;
      
      if (!req.user) {
        return res.status(401).json({ message: 'Not authorized, user not found' });
      }

      next();
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        return res.status(401).json({ message: 'Token expired', code: 'TOKEN_EXPIRED' });
      }
      return res.status(401).json({ message: 'Not authorized, token failed', code: 'AUTH_TOKEN_INVALID' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }
};
