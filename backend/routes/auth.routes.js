import express from 'express';
import { signup, login, refresh, logout, updateMe } from '../controllers/auth.controller.js';
import { protect } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { authSignupSchema, authLoginSchema, authUpdateProfileSchema } from '../validators/schemas.js';

const router = express.Router();

router.post('/signup', validate(authSignupSchema), signup);
router.post('/login', validate(authLoginSchema), login);
router.post('/refresh', refresh);
router.post('/logout', logout);

router.get('/me', protect, (req, res) => {
  res.status(200).json({ user: req.user });
});
router.patch('/me', protect, validate(authUpdateProfileSchema), updateMe);

export default router;
