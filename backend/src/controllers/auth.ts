import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { signToken } from '../middleware/auth.js';
import { UserModel } from '../models.js';
import { toApi, type User } from '../types.js';
import { HttpError } from '../utils/errors.js';

const publicUser = ({ passwordHash: _omit, ...rest }: User) => toApi(rest);

// Pre-computed hash so login takes similar time whether or not the email exists (prevents user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

export async function register(req: Request, res: Response) {
  const { name, email, password, phone } = req.body as { name: string; email: string; password: string; phone: string };
  if (await UserModel.exists({ email })) throw HttpError.conflict('An account with this email already exists');

  let user: User;
  try {
    // role is never accepted from the client
    user = (await UserModel.create({ name, email, phone, passwordHash: await bcrypt.hash(password, 12), role: 'user' })).toObject();
  } catch (e) {
    // the unique index catches two simultaneous sign-ups with the same email
    if ((e as { code?: number }).code === 11000) throw HttpError.conflict('An account with this email already exists');
    throw e;
  }
  res.status(201).json({ user: publicUser(user), token: signToken(user._id, user.role) });
}

export async function login(req: Request, res: Response) {
  const { email, password } = req.body as { email: string; password: string };
  const user = await UserModel.findOne({ email }).lean<User>();
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw HttpError.unauthorized('Invalid email or password');
  res.json({ user: publicUser(user), token: signToken(user._id, user.role) });
}

export async function me(req: Request, res: Response) {
  const user = await UserModel.findById(req.auth!.userId).lean<User>();
  if (!user) throw HttpError.unauthorized('Account no longer exists');
  res.json({ user: publicUser(user) });
}
